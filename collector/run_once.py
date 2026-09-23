"""
Local CLI for running the collector once.

Usage:
  uv run python -m collector.run_once --channel-url "https://www.youtube.com/@handle" --max-videos 200

Supported URL formats:
  - https://www.youtube.com/watch?v=VIDEO_ID (video URL - collects entire channel)
  - https://youtu.be/VIDEO_ID (short video URL - collects entire channel)
  - https://www.youtube.com/channel/UCxxxx (direct channel ID)
  - https://www.youtube.com/user/username (username)
  - https://www.youtube.com/@handle (YouTube handle)
  - Direct channel ID: UCxxxx
  - Direct handle: @handle
"""

import argparse
import json
import os
import sys
import time
from typing import List
from pathlib import Path

from .channel_registry import load_channel_registry
from .candidates import ROOT, known_video_ids, load_candidate_urls, plan_explicit_videos, video_id_from_url
from .config import get_collector_settings
from .local_db import LocalSingerVideoIndexRepository, LocalVideoRepository, get_store
from .enricher import VideoEnricher
from .gemini_client import GeminiClient
from .openai_text_client import OpenAITextClient
from more_itertools import chunked
from .youtube_client import YouTubeClient


def collect_videos(
    video_urls: List[str],
    youtube_client: YouTubeClient,
    video_repo: LocalVideoRepository,
    enricher: VideoEnricher,
    overwrite: bool = False,
) -> None:
    """Collect and enrich only the explicitly supplied YouTube videos."""
    video_ids = []
    for value in video_urls:
        try:
            video_id = video_id_from_url(value)
        except ValueError as error:
            raise ValueError(f"Not a YouTube video URL: {value}") from error
        if video_id not in video_ids:
            video_ids.append(video_id)

    videos = [video for chunk in chunked(video_ids, 50)
              for video in youtube_client.fetch_videos(list(chunk))]
    found_ids = {video.video_id for video in videos}
    missing_ids = [video_id for video_id in video_ids if video_id not in found_ids]
    if missing_ids:
        raise ValueError(f"Videos not found: {', '.join(missing_ids)}")

    channel_info = {}
    failures = 0
    completed = 0
    for video in videos:
        if getattr(video, "is_active_live_broadcast", False):
            print(
                f"Skipping active/scheduled broadcast: {video.video_id} "
                f"({video.live_broadcast_content})"
            )
            continue
        try:
            if not overwrite and video_repo.get_video(video.channel_id, video.video_id):
                print(f"Skipping stored video: {video.video_id}")
                continue
            if video.channel_id not in channel_info:
                info = youtube_client.fetch_channel_info(video.channel_id)
                channel_info[video.channel_id] = info
                video_repo.upsert_channel_info(
                    video.channel_id,
                    info["channel_name"],
                    info["channel_icon_url"],
                    info["subscriber_count"],
                )
            video_repo.upsert_video(video)
            print(f"Stored: {video.video_id} - {video.title[:50]}")
            result = enricher.enrich_video(
                video.channel_id,
                video.video_id,
                channel_info[video.channel_id]["channel_name"],
            )
            if result:
                completed += 1
            else:
                failures += 1
            time.sleep(1.0)
        except Exception as error:
            failures += 1
            print(f"Failed: {video.video_id} ({type(error).__name__})", file=sys.stderr)

    print(f"\nExplicit video collection complete: {completed} completed, {failures} unresolved/failed")
    if failures:
        raise RuntimeError(f"{failures} videos failed or remain unresolved")


def collect_channel(
    channel_id: str,
    youtube_client: YouTubeClient,
    video_repo: LocalVideoRepository,
    enricher: VideoEnricher,
    max_videos: int = 0,
    max_song_videos: int = 0,
    overwrite: bool = False,
    song_search_results: int = 0,
) -> None:
    """
    Collect videos from a single channel, store them, and enrich them.

    Args:
      channel_id: YouTube channel ID
      youtube_client: YouTube API client
      video_repo: Local JSON repository
      enricher: Video enricher
      max_videos: Maximum number of new videos to fetch (0 = no limit)
      max_song_videos: Maximum number of SONG videos to process (0 = no limit)
      overwrite: Re-process existing videos (default: False)
      song_search_results: Additional channel-search candidates (0 = disabled)
    """
    print(f"Fetching channel info: {channel_id}")

    # Fetch and store channel information
    try:
        channel_info = youtube_client.fetch_channel_info(channel_id)
        video_repo.upsert_channel_info(
            channel_id,
            channel_info["channel_name"],
            channel_info["channel_icon_url"],
            channel_info["subscriber_count"],
        )
        print(f"  ✓ Channel: {channel_info['channel_name']}")
    except Exception as e:
        print(f"  ✗ Failed to fetch channel info: {e}", file=sys.stderr)
        channel_info = {"channel_name": "", "subscriber_count": 0}

    if overwrite:
        existing_video_ids = set()
    else:
        existing_video_ids = video_repo.list_existing_video_ids(channel_id)
        print(f"Already stored: {len(existing_video_ids)} videos")

    print(f"\nFetching video IDs from channel: {channel_id}")

    # Fetch new video IDs from the channel. Stored IDs do not consume the
    # max_videos allowance, so pagination continues until enough new videos
    # are found or the uploads playlist is exhausted.
    all_video_ids = youtube_client.fetch_video_ids_from_channel(
        channel_id,
        max_videos=max_videos,
        exclude_video_ids=existing_video_ids,
    )
    print(f"Found {len(all_video_ids)} videos to consider in channel uploads")
    if song_search_results > 0:
        search_ids = youtube_client.search_song_candidate_ids(
            channel_id, max_results=song_search_results,
        )
        new_search_ids = search_ids - all_video_ids
        all_video_ids.update(search_ids)
        print(
            f"Found {len(search_ids)} song-search candidates "
            f"({len(new_search_ids)} outside the upload window)"
        )

    # Determine which videos to process
    if overwrite:
        # Overwrite mode: process all videos
        videos_to_process = list(all_video_ids)
        print(
            f"Overwrite mode: Processing all {len(videos_to_process)} videos (including existing)"
        )
    else:
        # Normal mode: only new videos
        videos_to_process = list(all_video_ids - existing_video_ids)
        print(f"New videos to collect: {len(videos_to_process)}")

    if not videos_to_process:
        print("No videos to process")
        return

    # Fetch videos in chunks of 50 (YouTube API limit)
    enriched_count = 0
    song_count = 0
    game_count = 0
    unknown_count = 0
    should_stop = False
    error_count = 0

    for i, chunk in enumerate(chunked(videos_to_process, 50)):
        if should_stop:
            break

        chunk_list = list(chunk)
        print(f"\nProcessing chunk {i+1}: {len(chunk_list)} videos")

        videos = youtube_client.fetch_videos(chunk_list)
        print(f"Fetched {len(videos)} video details")

        # Store and enrich each video
        for video in videos:
            if getattr(video, "is_active_live_broadcast", False):
                print(
                    f"  ↷ Skipped active/scheduled broadcast: {video.video_id} "
                    f"({video.live_broadcast_content})"
                )
                # Do not store it as processed. A scheduled Premiere is
                # indistinguishable from a scheduled live stream in the public
                # API and should be reconsidered after it finishes.
                continue
            try:
                video_repo.upsert_video(video)
                print(f"  ✓ Stored: {video.video_id} - {video.title[:50]}")

                # Enrich the video immediately after storing
                try:
                    video_type = enricher.enrich_video(
                        channel_id, video.video_id, channel_info.get("channel_name", "")
                    )

                    if video_type:
                        enriched_count += 1
                        # Count by type
                        if video_type == "SONG":
                            song_count += 1
                            if max_song_videos > 0:
                                print(f"    [SONG {song_count}/{max_song_videos}]")
                            else:
                                print(f"    [SONG {song_count}]")

                            # Check if we reached the SONG limit
                            if max_song_videos > 0 and song_count >= max_song_videos:
                                print(
                                    f"\n  → Reached limit of {max_song_videos} SONG videos"
                                )
                                print(f"  → Skipping remaining videos")
                                should_stop = True
                                break
                        elif video_type == "GAME":
                            game_count += 1
                            print(f"    [GAME]")
                        elif video_type == "UNKNOWN":
                            unknown_count += 1
                            print(f"    [UNKNOWN]")

                    else:
                        error_count += 1

                    # Delay between videos (each video may make multiple API calls)
                    time.sleep(1.0)
                except Exception as enrich_error:
                    error_count += 1
                    print(
                        f"  ✗ Enrichment failed for {video.video_id}: {enrich_error}",
                        file=sys.stderr,
                    )

            except Exception as e:
                error_count += 1
                print(f"  ✗ Failed to store {video.video_id}: {e}", file=sys.stderr)

    print(f"\nCollection complete!")
    print(f"  Total videos processed: {enriched_count}")
    print(f"  SONG videos: {song_count}")
    print(f"  GAME videos: {game_count}")
    print(f"  UNKNOWN videos: {unknown_count}")
    if error_count:
        raise RuntimeError(f"{error_count} videos failed or remain unresolved; retry with vsxp-enrich")


def main(
    channel_urls: List[str],
    video_urls: List[str] | None = None,
    max_videos: int = 0,
    max_song_videos: int = 0,
    overwrite: bool = False,
    metadata_only: bool = False,
    song_search_results: int = 0,
    candidate_files: List[str] | None = None,
    max_youtube_requests: int = 0,
    youtube_retries: int = 2,
) -> int:
    """
    Main entry point for the collector.

    Args:
      channel_urls: List of YouTube channel URLs, handles, or IDs to collect
      max_videos: Maximum new videos per channel (0 = no limit)
      max_song_videos: Maximum SONG videos per channel (0 = no limit)
      overwrite: Re-process existing videos (default: False)
    """
    try:
        explicit_urls = (video_urls or []) + load_candidate_urls(candidate_files or [])
        explicit_plan = plan_explicit_videos(explicit_urls, known_video_ids(), overwrite)
    except (ValueError, OSError, json.JSONDecodeError, KeyError) as error:
        print(f"Invalid collection candidates: {error}", file=sys.stderr)
        return 1
    selected_urls = [f"https://www.youtube.com/watch?v={video_id}"
                     for video_id in explicit_plan["selectedVideoIds"]]
    if not selected_urls and not channel_urls:
        print("No new explicit videos to collect")
        return 0
    settings = get_collector_settings()

    youtube_client = YouTubeClient(settings.youtube_api_key, max_youtube_requests, youtube_retries)
    store = get_store(settings)
    video_repo = LocalVideoRepository(store)
    index_repo = LocalSingerVideoIndexRepository(store)
    try:
        video_repo.verify_access()
        index_repo.verify_access()
    except Exception as error:
        print(
            f"Local data store is not ready: {type(error).__name__}: {error}",
            file=sys.stderr,
        )
        return 1
    if not settings.openai_api_key:
        print("OPENAI_API_KEY is required for collection", file=sys.stderr)
        return 1
    text_client = OpenAITextClient(settings.openai_api_key, settings.openai_text_model)
    gemini_client = GeminiClient(
        settings.gemini_api_key,
        text_client=text_client,
        model=settings.gemini_model,
        catalog_path=settings.original_songs_path,
    )
    enricher = VideoEnricher(
        gemini_client,
        video_repo,
        index_repo,
        youtube_client,
        analyze_features=not metadata_only,
        channel_registry_path=settings.channels_path,
        text_client=text_client,
    )

    failures = 0
    if selected_urls:
        try:
            collect_videos(selected_urls, youtube_client, video_repo, enricher, overwrite)
        except Exception as error:
            failures += 1
            print(f"Error collecting explicit videos: {error}", file=sys.stderr)
    for channel_url in channel_urls:
        try:
            # Resolve URL/handle to canonical channel ID
            print(f"Resolving channel: {channel_url}")
            channel_id = youtube_client.resolve_channel_id(channel_url)
            print(f"  → Channel ID: {channel_id}\n")

            collect_channel(
                channel_id,
                youtube_client,
                video_repo,
                enricher,
                max_videos=max_videos,
                max_song_videos=max_song_videos,
                overwrite=overwrite,
                song_search_results=song_search_results,
            )
        except ValueError as e:
            failures += 1
            # Invalid format or custom URL
            print(f"Error: {e}", file=sys.stderr)
            continue
        except Exception as e:
            failures += 1
            print(f"Error collecting channel {channel_url}: {e}", file=sys.stderr)
            continue

    print(f"YouTube API HTTP requests: {youtube_client.request_count}"
          f"{f' / {max_youtube_requests} limit' if max_youtube_requests else ''}")
    return 1 if failures else 0


def cli():
    parser = argparse.ArgumentParser(description="Collect and enrich YouTube videos")
    parser.add_argument(
        "--channel-url", "--channel-id",
        type=str,
        action="append",
        dest="channel_urls",
        help="YouTube channel or video URL, handle, or ID (can be specified multiple times). "
        "Supports: video URLs (/watch?v=xxx, youtu.be/xxx), channel URLs (/channel/UCxxx, "
        "/user/xxx, /@handle), or direct channel ID/handle",
    )
    parser.add_argument(
        "--video-url",
        action="append",
        dest="video_urls",
        help="Collect only this YouTube video (can be specified multiple times)",
    )
    parser.add_argument("--candidate-file", action="append", default=[],
                        help="JSON array of verified video URLs and selection reasons (repeatable)")
    parser.add_argument("--dry-run", action="store_true",
                        help="Plan locally without API keys or external requests")
    parser.add_argument("--json", action="store_true",
                        help="Print the dry-run plan as JSON")
    parser.add_argument("--max-youtube-requests", type=int, default=0,
                        help="Hard limit on YouTube API HTTP requests including retries (0 = unlimited)")
    parser.add_argument("--youtube-retries", type=int, default=2,
                        help="Retries for transient YouTube HTTP or network errors (default: 2)")
    parser.add_argument(
        "--max-videos",
        type=int,
        default=0,
        help="Maximum number of new videos per channel; already stored videos "
        "do not count toward the limit (default: no limit)",
    )
    parser.add_argument(
        "--max-song-videos",
        type=int,
        default=0,
        help="Maximum number of SONG videos to process per channel. "
        "When set, stops processing after enriching N SONG videos, "
        "skipping remaining videos (default: no limit)",
    )
    parser.add_argument(
        "--song-search-results",
        type=int,
        default=0,
        help="Also search each channel for this many likely song videos (default: disabled)",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        default=False,
        help="Re-process existing videos. Re-fetches from YouTube and re-enriches with Gemini and OpenAI APIs. "
        "Existing videos will count toward --max-song-videos limit. "
        "WARNING: This will consume YouTube, Gemini, and OpenAI API quota for all videos.",
    )
    parser.add_argument(
        "--metadata-only",
        action="store_true",
        help="Collect grounded song identity without comments, AI characteristics, or chorus analysis",
    )

    args = parser.parse_args()
    for name in ("max_videos", "max_song_videos", "song_search_results",
                 "max_youtube_requests", "youtube_retries"):
        if getattr(args, name) < 0:
            parser.error(f"--{name.replace('_', '-')} must be zero or positive")

    if not args.channel_urls and not args.video_urls and not args.candidate_file:
        # Collect every channel registered in the shared channel catalog.
        channels_path = Path(os.environ.get("CHANNELS_PATH", ROOT / "public" / "channels.json"))
        registered_channels = load_channel_registry(channels_path)
        if not registered_channels:
            print("Error: No channels are registered", file=sys.stderr)
            print(
                "Run vsxp-register-channel --channel-url URL first", file=sys.stderr
            )
            sys.exit(1)
        args.channel_urls = list(registered_channels)

    if args.dry_run:
        try:
            urls = (args.video_urls or []) + load_candidate_urls(args.candidate_file)
            plan = plan_explicit_videos(urls, known_video_ids(), args.overwrite)
        except (ValueError, OSError, json.JSONDecodeError, KeyError) as error:
            print(f"Invalid collection candidates: {error}", file=sys.stderr)
            return 1
        report = {"explicit": plan, "channelTargets": args.channel_urls or [],
                  "maxVideosPerChannel": args.max_videos,
                  "maxSongVideosPerChannel": args.max_song_videos,
                  "songSearchResultsPerChannel": args.song_search_results,
                  "metadataOnly": args.metadata_only, "overwrite": args.overwrite,
                  "maxYoutubeRequests": args.max_youtube_requests,
                  "youtubeRetries": args.youtube_retries,
                  "externalRequestsMade": 0,
                  "note": "Channel video counts and AI/API cost need an API-backed run; this offline plan does not estimate them."}
        if args.json:
            print(json.dumps(report, ensure_ascii=False, indent=2))
        else:
            print(f"Explicit videos to collect: {len(plan['selectedVideoIds'])} "
                  f"(duplicates {len(plan['duplicateVideoIds'])}, existing {len(plan['existingVideoIds'])})")
            print(f"Minimum videos.list calls: {plan['minimumVideosListCalls']}")
            print(f"Channel targets: {len(report['channelTargets'])}; max videos/channel: {args.max_videos or 'unlimited'}; "
                  f"max songs/channel: {args.max_song_videos or 'unlimited'}")
            print(f"YouTube HTTP request limit: {args.max_youtube_requests or 'unlimited'}; "
                  f"retries per request: {args.youtube_retries}")
            print("External requests made: 0. Channel counts and AI/API cost require an API-backed run.")
        return 0

    return main(
        args.channel_urls or [],
        args.video_urls or [],
        args.max_videos,
        args.max_song_videos,
        args.overwrite,
        args.metadata_only,
        args.song_search_results,
        args.candidate_file,
        args.max_youtube_requests,
        args.youtube_retries,
    )


if __name__ == "__main__":
    sys.exit(cli())

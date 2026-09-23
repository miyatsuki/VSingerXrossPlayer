"""
Video enricher using GPT-6 Luna for text and Gemini 3.8 Flash for search/video.

Enriches video metadata with:
1. Video type classification (SONG/GAME/UNKNOWN)
2. Song information extraction (title, singers, artists)
3. AI characteristics analysis (cool, cute, energetic, surprising, emotional)
4. Comment keyword extraction
"""

from typing import Optional
from datetime import datetime, timezone

from .channel_registry import register_channel
from .local_db import LocalSingerVideoIndexRepository
from .gemini_client import GeminiClient
from .openai_text_client import OpenAITextClient
from .youtube_client import YouTubeClient

# Duration thresholds (in seconds). The public YouTube Data API has no
# canonical Shorts flag, so short-form videos still need a duration heuristic.
DURATION_MIN = 60
DURATION_MAX = 60 * 20


class VideoEnricher:
    """Enriches video metadata using text, search, and video models."""

    def __init__(
        self,
        gemini_client: GeminiClient,
        video_repo,
        index_repo: Optional[LocalSingerVideoIndexRepository] = None,
        youtube_client: Optional[YouTubeClient] = None,
        analyze_features: bool = True,
        channel_registry_path: Optional[str] = None,
        *,
        text_client: OpenAITextClient,
    ):
        self.gemini = gemini_client
        self.text = text_client
        self.repo = video_repo
        self.index_repo = index_repo
        self.youtube = youtube_client
        self.analyze_features = analyze_features
        self.channel_registry_path = channel_registry_path
        self._collaborator_channels_checked = set()

    def enrich_video(
        self, channel_id: str, video_id: str, channel_name: Optional[str] = None
    ) -> str:
        """
        Enrich a single video with AI-generated metadata.

        Args:
          channel_id: YouTube channel ID
          video_id: YouTube video ID
          channel_name: Optional channel name for better extraction

        Returns:
          Video type string: "SONG", "GAME", or "UNKNOWN". Empty string on error.
        """
        # 1. Get video from local storage
        video = self.repo.get_video(channel_id, video_id)
        if not video:
            print(f"Video not found: {video_id}")
            return ""

        # 2. Filter active and scheduled broadcasts using YouTube's explicit
        # state. Do not reject completed broadcasts here: premiered music
        # videos can have the same public broadcast metadata as live archives.
        if getattr(video, "live_broadcast_content", "none") in {"live", "upcoming"}:
            status = video.live_broadcast_content
            print(f"Skipping {video_id}: YouTube broadcast status is {status}")
            self.repo.update_video_type(channel_id, video_id, "UNKNOWN")
            return "UNKNOWN"

        # 3. Filter by duration
        if video.duration is None:
            print(f"Skipping {video_id}: no duration")
            return ""

        if not (DURATION_MIN <= video.duration <= DURATION_MAX):
            print(
                f"Skipping {video_id}: duration {video.duration}s out of range "
                f"({DURATION_MIN}-{DURATION_MAX}s)"
            )
            # Update with UNKNOWN type to mark as processed
            self.repo.update_video_type(channel_id, video_id, "UNKNOWN")
            return "UNKNOWN"

        # 4. Classify video type
        print(f"Classifying {video_id}: {video.video_title[:50]}...")
        video_type_result = self.text.classify_video_type(
            video.video_title, video.description or ""
        )

        if video_type_result.get('error'):
            self.repo.update_grounding(channel_id, video_id, {
                'status': 'error', 'reason': 'Classification failed',
            })
            return ''

        video_type = video_type_result["type"]
        confidence = video_type_result["confidence"]

        print(
            f"  → Type: {video_type} (confidence: {confidence:.2f}) "
            f"- {video_type_result['reason']}"
        )

        if video_type != "SONG":
            # Not a song video, just update type
            self.repo.update_video_type(channel_id, video_id, video_type)
            return video_type

        # 5. Extract song information
        print(f"Extracting song info for {video_id}...")
        song_info = self.gemini.extract_song_info(
            video.video_title, video.description or "", channel_name or "",
            video_id=video_id, channel_id=channel_id,
        )

        grounding = song_info.get('grounding', {})
        self.repo.update_grounding(channel_id, video_id, {
            **grounding, 'status': 'pending' if song_info.get('song_title') else grounding.get('status', 'unresolved'),
        })
        if not song_info.get("song_title"):
            print(f"  → Failed to extract song title")
            # Mark as SONG but without detailed info
            self.repo.update_video_type(channel_id, video_id, "SONG")
            return ""

        print(f"  → Song: {song_info['song_title']}")
        print(f"  → Singers: {', '.join(song_info['singers'])}")
        print(f"  → Cover: {song_info['is_cover']}")

        # The first singer is the uploader-side performer. Discover only the
        # remaining collaborators, and persist channels only after grounded
        # research and YouTube API resolution both succeed.
        if self.youtube and self.channel_registry_path:
            for collaborator in song_info["singers"][1:]:
                if collaborator in self._collaborator_channels_checked:
                    continue
                self._collaborator_channels_checked.add(collaborator)
                discovery = self.gemini.discover_official_channel(collaborator)
                if discovery.get("status") != "identified":
                    print(f"  → Collaborator channel unresolved: {collaborator}")
                    continue
                try:
                    discovered_id, registration, added = register_channel(
                        discovery["channel_url"],
                        self.youtube,
                        self.channel_registry_path,
                    )
                    if discovered_id == channel_id:
                        continue
                    action = "Registered" if added else "Already registered"
                    print(
                        f"  → {action} collaborator channel: "
                        f"{registration['channel_name']} ({discovered_id})"
                    )
                except Exception as error:
                    print(
                        f"  → Collaborator channel registration failed: "
                        f"{collaborator} ({type(error).__name__})"
                    )

        # 4.5. Analyze AI characteristics and extract comment keywords
        ai_stats = None
        comment_cloud = None
        chorus_info = None
        analysis_provenance = None

        if self.youtube and self.analyze_features:
            model = getattr(self.gemini, 'model', None)
            analysis_provenance = {
                'schema_version': 1,
                'input_kind': 'youtube-video-audio',
                'model': model if isinstance(model, str) and model.strip() else 'unspecified',
                'processor_version': 1,
                'attempted_at': datetime.now(timezone.utc).isoformat(),
                'characteristics': {'status': 'error'},
                'chorus': {'status': 'error'},
            }
            comments = []
            try:
                print(f"  → Fetching comments...")
                comments = self.youtube.fetch_video_comments(video_id, max_results=100)
                print(f"  → Found {len(comments)} comments")
            except Exception as error:
                print(f"  → Comments unavailable ({type(error).__name__}); analyzing video without them")

            # The video/audio is the input for these impressions. Comments are
            # optional context, not a prerequisite for listening analysis.
            try:
                print(f"  → Analyzing AI characteristics...")
                ai_stats = self.gemini.analyze_video_characteristics(video_id, comments)
                if ai_stats is not None:
                    analysis_provenance['characteristics']['status'] = 'success'
                    analysis_provenance['characteristics']['last_success_at'] = analysis_provenance['attempted_at']
                    print(
                        f"  → AI Stats: Cool={ai_stats['cool']}, Cute={ai_stats['cute']}, "
                        f"Energetic={ai_stats['energetic']}, Surprising={ai_stats['surprising']}, "
                        f"Emotional={ai_stats['emotional']}"
                    )
            except Exception as error:
                print(f"  → Video characteristics unavailable ({type(error).__name__})")

            if comments:
                try:
                    print(f"  → Extracting comment keywords...")
                    keywords = self.text.extract_comment_keywords(comments)
                    comment_cloud = [
                        {"word": kw["word"], "importance": kw["importance"]}
                        for kw in keywords
                    ]
                    print(
                        f"  → Extracted {len(comment_cloud)} keywords: "
                        f"{', '.join([kw['word'] for kw in comment_cloud[:5]])}"
                    )
                except Exception as error:
                    print(f"  → Comment keywords unavailable ({type(error).__name__})")

            try:
                print(f"  → Extracting chorus timestamps...")
                chorus_result = self.gemini.extract_chorus_time(video_id)

                if (chorus_result.get("confidence", 0) > 0.5
                        and isinstance(chorus_result.get("chorus_start_time"), int)
                        and not isinstance(chorus_result["chorus_start_time"], bool)
                        and isinstance(chorus_result.get("chorus_end_time"), int)
                        and not isinstance(chorus_result["chorus_end_time"], bool)
                        and 0 <= chorus_result["chorus_start_time"]
                        < chorus_result["chorus_end_time"] <= video.duration):
                    chorus_info = {
                        "start": chorus_result["chorus_start_time"],
                        "end": chorus_result["chorus_end_time"],
                    }
                    analysis_provenance['chorus']['status'] = 'success'
                    analysis_provenance['chorus']['last_success_at'] = analysis_provenance['attempted_at']
                    print(
                        f"  → Chorus: {chorus_info['start']}s - {chorus_info['end']}s "
                        f"(confidence: {chorus_result['confidence']:.2f})"
                    )
                else:
                    print(
                        f"  → Chorus unavailable (confidence or time range invalid)"
                    )

            except Exception as error:
                print(f"  → Chorus unavailable ({type(error).__name__})")

        # 5. Update local storage with enriched information
        self.repo.update_song_info(
            channel_id=channel_id,
            video_id=video_id,
            song_title=song_info["song_title"],
            singers=song_info["singers"],
            is_cover=song_info["is_cover"],
            link=song_info.get("original_url"),
            original_song_id=song_info.get('original_song_id'),
            original_artist_name=' / '.join(song_info.get('original_artists', [])),
            ai_stats=ai_stats,
            comment_cloud=comment_cloud,
            chorus_start_time=chorus_info["start"] if chorus_info else None,
            chorus_end_time=chorus_info["end"] if chorus_info else None,
            analysis_provenance=analysis_provenance,
        )

        # 6. Sync to singer-videos index
        if self.index_repo:
            try:
                # Delete existing index entries for this video
                self.index_repo.delete_singer_video_index(video_id)

                # Preserve all original artists
                original_artists = song_info.get("original_artists", [])
                original_artist_name = " / ".join(original_artists) if original_artists else None

                # Create new index entries
                self.index_repo.upsert_singer_video_index(
                    video_id=video_id,
                    channel_id=channel_id,
                    video_title=video.video_title,
                    song_title=song_info["song_title"],
                    singers=song_info["singers"],
                    published_at=video.published_at,
                    is_cover=song_info["is_cover"],
                    link=song_info.get("original_url"),
                    thumbnail_url=getattr(video, "thumbnail_url", None),
                    original_song_title=song_info[
                        "song_title"
                    ],  # Use song_title as original
                    original_artist_name=original_artist_name,
                    original_song_id=song_info.get("original_song_id"),
                    ai_stats=ai_stats,
                    comment_cloud=comment_cloud,
                    chorus_start_time=chorus_info["start"] if chorus_info else None,
                    chorus_end_time=chorus_info["end"] if chorus_info else None,
                    analysis_provenance=analysis_provenance,
                    view_count=getattr(video, "view_count", 0),
                    like_count=getattr(video, "like_count", 0),
                    comment_count=getattr(video, "comment_count", 0),
                    channel_title=getattr(video, "channel_title", ""),
                    subscriber_count=0,  # TODO: Fetch from channel info
                )
                print(f"  → Synced to singer-video index")
            except Exception as e:
                print(f"  ✗ Index sync failed: {e}")
                self.repo.update_grounding(channel_id, video_id, {**grounding, 'status': 'error', 'reason': 'Index sync failed'})
                return ''

        self.repo.update_grounding(channel_id, video_id, grounding)
        return "SONG"

"""Local JSON persistence and public snapshots for small, read-mostly datasets."""

import json
import hashlib
from datetime import datetime, timezone
from math import isfinite
from pathlib import Path
from threading import RLock
from urllib.parse import urlsplit

from .json_file import write_json_atomic
from .models import VideoRecord


def load_curated_participants(path: Path) -> dict[str, list[dict]]:
    if not path.exists():
        return {}
    rows = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        raise ValueError("Curated participants must be a JSON array")
    result = {}
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("videoId"), str) \
                or not isinstance(row.get("participants"), list) or row["videoId"] in result:
            raise ValueError("Invalid or duplicate curated participant video")
        participants = []
        names = set()
        for participant in row["participants"]:
            if not isinstance(participant, dict) or not isinstance(participant.get("name"), str) \
                    or not participant["name"].strip() or len(participant["name"].strip()) > 150 \
                    or participant["name"].strip() in names \
                    or participant.get("status") not in {"confirmed", "unverified", "unit-expanded"}:
                raise ValueError("Invalid curated participant")
            name = participant["name"].strip()
            names.add(name)
            source = participant.get("sourceUrl")
            reviewed = participant.get("reviewedAt")
            if source is not None:
                try:
                    parsed = urlsplit(source) if isinstance(source, str) else None
                except ValueError:
                    parsed = None
                if not parsed or parsed.scheme != "https" or not parsed.hostname:
                    raise ValueError("Invalid curated participant source URL")
            if reviewed is not None:
                if not isinstance(reviewed, str):
                    raise ValueError("Invalid curated participant review date")
                try:
                    datetime.fromisoformat(reviewed.replace("Z", "+00:00"))
                except ValueError as error:
                    raise ValueError("Invalid curated participant review date") from error
            if participant["status"] == "confirmed" and (not source or not reviewed):
                raise ValueError("Confirmed participant needs a source URL and review date")
            participants.append({"name": name, "status": participant["status"],
                                 **({"sourceUrl": source} if source else {}),
                                 **({"reviewedAt": reviewed} if reviewed else {})})
        result[row["videoId"]] = participants
    return result


def merge_analysis_provenance(previous, current):
    """Record the latest attempt without losing when a retained value succeeded."""
    if current is None:
        return previous
    merged = {**current}
    for section in ('characteristics', 'chorus'):
        status = current.get(section, {})
        old = previous.get(section, {}) if isinstance(previous, dict) else {}
        last_success = status.get('last_success_at') or old.get('last_success_at')
        if not last_success and old.get('status') == 'success':
            last_success = previous.get('attempted_at')
        merged[section] = {**status, **({'last_success_at': last_success} if last_success else {})}
    return merged


class LocalJsonStore:
    def __init__(self, path: str, public_dir: str):
        self.path = Path(path)
        self.public_dir = Path(public_dir)
        self.lock = RLock()
        self.data = self._load()
        self._verified = False

    def _load(self):
        if not self.path.exists():
            return {"channels": {}, "videos": {}, "index": {}}
        value = json.loads(self.path.read_text(encoding="utf-8"))
        if not isinstance(value, dict):
            raise ValueError("Local collector store must be a JSON object")
        return {
            "channels": value.get("channels", {}),
            "videos": value.get("videos", {}),
            "index": value.get("index", {}),
        }

    def save(self, publish=True):
        with self.lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            write_json_atomic(self.path, self.data)
            if publish:
                self._export_public()

    def verify(self):
        if not self._verified:
            self.save()
            self._verified = True

    def _export_public(self):
        metadata_path = self.public_dir.parent / "singer-metadata.json"
        metadata = json.loads(metadata_path.read_text(encoding="utf-8")) if metadata_path.exists() else {}
        aliases = metadata.get("aliases", {})
        units = metadata.get("units", {})
        participant_evidence = load_curated_participants(self.public_dir.parent / "video-participants.json")

        def expand_singers(names):
            return list(dict.fromkeys(
                member
                for name in names
                for canonical in [aliases.get(name.strip(), name.strip())]
                for member in units.get(canonical, [canonical])
                if member
            ))

        videos = []
        singer_counts = {}
        singer_latest = {}
        singer_avatar = {}
        for records in self.data["index"].values():
            if not records:
                continue
            first = records[0]
            singers = expand_singers(record["singer_name"] for record in records)
            stored_video = self.data["videos"].get(first.get("channel_id", ""), {}).get(first["video_id"], {})
            public_video = {
                key: first[key]
                for key in (
                    "video_id", "video_title", "channel_id", "song_title",
                    "original_song_id", "original_song_title", "original_artist_name",
                    "published_at", "thumbnail_url", "ai_stats", "comment_cloud",
                    "chorus_start_time", "chorus_end_time", "view_count",
                    "like_count", "comment_count", "channel_title", "analysis_provenance",
                )
                if first.get(key) is not None
            } | {"singers": singers}
            if first["video_id"] in participant_evidence:
                participants = participant_evidence[first["video_id"]]
                if any(participant["name"] not in singers for participant in participants):
                    raise ValueError(f"Curated participant is not a registered singer: {first['video_id']}")
                public_video["participants"] = participants
            if stored_video.get("first_seen_at"):
                public_video["first_seen_at"] = stored_video["first_seen_at"]
            if stored_video.get("metadata_updated_at"):
                public_video["metadata_updated_at"] = stored_video["metadata_updated_at"]
            source_names = stored_video.get("singers")
            if isinstance(source_names, list) and all(isinstance(name, str) for name in source_names):
                public_video["source_singer_names"] = source_names
            duration = stored_video.get("duration")
            if isinstance(duration, (int, float)) and not isinstance(duration, bool) and isfinite(duration) and duration > 0:
                public_video["duration"] = duration
            videos.append(public_video)
            for singer in singers:
                singer_counts[singer] = singer_counts.get(singer, 0) + 1
                if first.get("published_at", "") >= singer_latest.get(singer, ("", ""))[0]:
                    singer_latest[singer] = (first.get("published_at", ""), first["video_id"])
                channel = self.data["channels"].get(first.get("channel_id", ""), {})
                if channel.get("channel_icon_url"):
                    singer_avatar.setdefault(singer, channel["channel_icon_url"])
        videos.sort(key=lambda video: video.get("published_at", ""), reverse=True)
        published_ids = {video["video_id"] for video in videos}
        if any(video_id not in published_ids for video_id in participant_evidence):
            raise ValueError("Curated participant refers to a video absent from the public catalog")
        singers = [{
            "name": name,
            "video_count": count,
            "latest_video_id": singer_latest.get(name, ("", None))[1],
            "avatar_url": singer_avatar.get(name),
        } for name, count in sorted(singer_counts.items(), key=lambda item: item[0].lower())]
        previous_manifest_path = self.public_dir / "manifest.json"
        previous = (json.loads(previous_manifest_path.read_text(encoding="utf-8"))
                    if previous_manifest_path.exists() else None)
        previous_snapshot = None
        if previous:
            previous_path = self.public_dir / "snapshots" / f"{previous['snapshotId']}.json"
            previous_bytes = previous_path.read_bytes()
            if hashlib.sha256(previous_bytes).hexdigest()[:20] != previous["snapshotId"]:
                raise ValueError("Current catalog snapshot is inconsistent")
            previous_snapshot = json.loads(previous_bytes)
        if (previous_snapshot and previous_snapshot.get("videos") == videos
                and previous_snapshot.get("singers") == singers):
            snapshot = previous_snapshot
            snapshot_id = previous["snapshotId"]
        else:
            snapshot = {"schemaVersion": 1,
                        "generatedAt": datetime.now(timezone.utc).isoformat(),
                        "videos": videos, "singers": singers}
            payload = (json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
            snapshot_id = hashlib.sha256(payload).hexdigest()[:20]
            snapshot_path = self.public_dir / "snapshots" / f"{snapshot_id}.json"
            if snapshot_path.exists():
                if snapshot_path.read_bytes() != payload:
                    raise ValueError(f"Stored catalog snapshot is inconsistent: {snapshot_id}")
            else:
                write_json_atomic(snapshot_path, snapshot)
        # Keep the legacy files for offline reports. The app reads the immutable
        # snapshot selected by the manifest, so it never combines two generations.
        write_json_atomic(self.public_dir / "videos.json", videos)
        write_json_atomic(self.public_dir / "singers.json", singers)
        write_json_atomic(self.public_dir / "manifest.json", {
            "schemaVersion": 1,
            "snapshotId": snapshot_id,
            "generatedAt": snapshot["generatedAt"],
            "videoCount": len(videos),
            "singerCount": len(singers),
        })


_stores = {}


def get_store(settings) -> LocalJsonStore:
    key = (settings.local_store_path, settings.public_data_dir)
    if key not in _stores:
        _stores[key] = LocalJsonStore(*key)
    return _stores[key]


class LocalVideoRepository:
    def __init__(self, store: LocalJsonStore):
        self.store = store

    def verify_access(self):
        self.store.verify()

    def list_existing_video_ids(self, channel_id):
        return set(self.store.data["videos"].get(channel_id, {}))

    def upsert_video(self, video):
        channel = self.store.data["videos"].setdefault(video.channel_id, {})
        existing = channel.get(video.video_id, {})
        observed_at = datetime.now(timezone.utc).isoformat()
        first_seen = {"first_seen_at": observed_at}
        if video.video_id in channel:
            first_seen = {}
        channel[video.video_id] = existing | {
            "video_id": video.video_id,
            "video_title": video.title,
            "channel_id": video.channel_id,
            "description": video.description,
            "duration": video.duration,
            "published_at": video.published_at,
            "thumbnail_url": video.thumbnail_url,
            "view_count": video.view_count,
            "like_count": video.like_count,
            "comment_count": video.comment_count,
            "channel_title": video.channel_title,
            "live_broadcast_content": getattr(
                video, "live_broadcast_content", "none"
            ),
            "has_live_streaming_details": getattr(
                video, "has_live_streaming_details", False
            ),
            "metadata_updated_at": observed_at,
        } | first_seen
        self.store.save(publish=False)

    def upsert_channel_info(self, channel_id, channel_name, channel_icon_url, subscriber_count=0):
        self.store.data["channels"][channel_id] = {
            "channel_name": channel_name,
            "channel_icon_url": channel_icon_url,
            "subscriber_count": subscriber_count,
        }
        self.store.save()

    def get_video(self, channel_id, video_id):
        value = self.store.data["videos"].get(channel_id, {}).get(video_id)
        return VideoRecord(**{
            key: value.get(key, default)
            for key, default in {
                "video_id": "", "video_title": "", "channel_id": "",
                "description": "", "duration": None, "published_at": "",
                "song_title": "", "game_title": "", "view_count": 0,
                "like_count": 0, "comment_count": 0, "channel_title": "",
                "original_song_id": "", "grounding_status": "", "video_type": "",
                "thumbnail_url": "",
                "live_broadcast_content": "none",
                "has_live_streaming_details": False,
            }.items()
        }) if value else None

    def list_videos_by_channel(self, channel_id):
        return [self.get_video(channel_id, video_id)
                for video_id in self.store.data["videos"].get(channel_id, {})]

    def update_video_type(self, channel_id, video_id, video_type):
        self.store.data["videos"][channel_id][video_id]["video_type"] = video_type
        self.store.save(publish=False)

    def update_grounding(self, channel_id, video_id, grounding):
        video = self.store.data["videos"][channel_id][video_id]
        video["grounding_status"] = grounding.get("status", "unresolved")
        video["grounding"] = grounding
        self.store.save(publish=False)

    def update_song_info(self, channel_id, video_id, song_title, singers, is_cover,
                         link=None, ai_stats=None, comment_cloud=None,
                         chorus_start_time=None, chorus_end_time=None,
                         original_song_id=None, original_artist_name=None,
                         analysis_provenance=None):
        video = self.store.data["videos"][channel_id][video_id]
        video.update({
            "video_type": "SONG", "song_title": song_title, "singers": singers,
            "is_cover": is_cover, "original_song_title": song_title,
            "original_song_id": original_song_id,
            "original_artist_name": original_artist_name,
        })
        for key, value in {
            "link": link, "ai_stats": ai_stats, "comment_cloud": comment_cloud,
            "chorus_start_time": chorus_start_time, "chorus_end_time": chorus_end_time,
        }.items():
            if value is not None:
                video[key] = value
        if analysis_provenance is not None:
            video['analysis_provenance'] = merge_analysis_provenance(
                video.get('analysis_provenance'), analysis_provenance)
        self.store.save(publish=False)


class LocalSingerVideoIndexRepository:
    def __init__(self, store: LocalJsonStore):
        self.store = store

    def verify_access(self):
        self.store.verify()

    def delete_singer_video_index(self, video_id):
        # A local upsert replaces every singer record for this video at once.
        # Keep the previous records until the replacement is ready.
        pass

    def upsert_singer_video_index(self, **values):
        previous = self.store.data["index"].get(values["video_id"], [])
        # Optional analysis can fail independently of grounded song identity.
        # Keep the last successful result until a new valid one replaces it.
        if previous:
            for key in ("ai_stats", "comment_cloud", "chorus_start_time", "chorus_end_time"):
                if values.get(key) is None and previous[0].get(key) is not None:
                    values[key] = previous[0][key]
            values['analysis_provenance'] = merge_analysis_provenance(
                previous[0].get('analysis_provenance'), values.get('analysis_provenance'))
        records = []
        for singer in values["singers"]:
            record = {key: value for key, value in values.items() if key != "singers"}
            record["singer_name"] = singer
            records.append(record)
        self.store.data["index"][values["video_id"]] = records
        self.store.save()

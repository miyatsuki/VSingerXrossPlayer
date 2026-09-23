"""Offline validation and planning for explicitly selected YouTube videos."""

import json
import os
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
ROOT = Path(__file__).resolve().parents[1]


def video_id_from_url(value: str) -> str:
    try:
        parsed = urlsplit(value.strip())
    except ValueError as error:
        raise ValueError(f"Invalid YouTube video URL: {value}") from error
    if parsed.scheme != "https" or parsed.username or parsed.password or parsed.port:
        raise ValueError(f"Invalid YouTube video URL: {value}")
    host = (parsed.hostname or "").lower()
    if host in {"youtube.com", "www.youtube.com", "m.youtube.com"}:
        if parsed.path == "/watch":
            ids = parse_qs(parsed.query).get("v", [])
            video_id = ids[0] if len(ids) == 1 else ""
        elif parsed.path.startswith(("/shorts/", "/live/")):
            segments = parsed.path.strip("/").split("/")
            video_id = segments[1] if len(segments) == 2 else ""
        else:
            video_id = ""
    elif host == "youtu.be":
        segments = parsed.path.strip("/").split("/")
        video_id = segments[0] if len(segments) == 1 else ""
    else:
        video_id = ""
    if not VIDEO_ID.fullmatch(video_id):
        raise ValueError(f"Invalid YouTube video URL: {value}")
    return video_id


def load_candidate_urls(paths: list[str]) -> list[str]:
    urls = []
    for path in paths:
        rows = json.loads(Path(path).read_text(encoding="utf-8"))
        if not isinstance(rows, list):
            raise ValueError(f"Candidate file must be a JSON array: {path}")
        for index, row in enumerate(rows, 1):
            if not isinstance(row, dict) or not isinstance(row.get("videoUrl"), str) or not isinstance(row.get("reason"), str) or not row["reason"].strip() or len(row["reason"]) > 300:
                raise ValueError(f"Candidate {index} needs videoUrl and a short reason: {path}")
            video_id = video_id_from_url(row["videoUrl"])
            urls.append(f"https://www.youtube.com/watch?v={video_id}")
    return urls


def known_video_ids() -> set[str]:
    public_dir = Path(os.environ.get("PUBLIC_DATA_DIR", ROOT / "public" / "data"))
    store_path = Path(os.environ.get("LOCAL_STORE_PATH", ROOT / "data" / "collector-store.json"))
    result = set()
    manifest_path = public_dir / "manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        snapshot = json.loads((public_dir / "snapshots" / f"{manifest['snapshotId']}.json").read_text(encoding="utf-8"))
        result.update(video["video_id"] for video in snapshot["videos"])
    if store_path.exists():
        store = json.loads(store_path.read_text(encoding="utf-8"))
        result.update(video_id for channel in store.get("videos", {}).values()
                      for video_id in channel)
    return result


def plan_explicit_videos(urls: list[str], existing: set[str], overwrite: bool = False) -> dict:
    unique = []
    duplicates = []
    seen = set()
    for url in urls:
        video_id = video_id_from_url(url)
        if video_id in seen:
            duplicates.append(video_id)
        else:
            seen.add(video_id)
            unique.append(video_id)
    skipped = [video_id for video_id in unique if video_id in existing and not overwrite]
    selected = [video_id for video_id in unique if video_id not in existing or overwrite]
    return {"selectedVideoIds": selected, "duplicateVideoIds": duplicates,
            "existingVideoIds": skipped, "minimumVideosListCalls": (len(selected) + 49) // 50}

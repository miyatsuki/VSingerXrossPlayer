"""Generate private audiovisual tag suggestions for later human review."""

import argparse
import json
import math
from datetime import datetime, timezone
from pathlib import Path

from google import genai
from google.genai import types

from .config import CollectorSettings
from .json_file import write_json_atomic


ROOT = Path(__file__).resolve().parents[1]
PIPELINE_VERSION = 1


def validate_suggestion(value, known_tags, duration=None):
    if not isinstance(value, dict) or value.get('observedAudio') is not True:
        raise ValueError('Audio was not confirmed in model response')
    tags = value.get('tagIds')
    summary = value.get('summary')
    moments = value.get('moments', [])
    if (not isinstance(tags, list) or not tags or len(tags) > 6
            or any(not isinstance(tag, str) or tag not in known_tags for tag in tags)
            or len(set(tags)) != len(tags)
            or not isinstance(summary, str) or not summary.strip() or len(summary) > 300
            or not isinstance(moments, list) or len(moments) > 3):
        raise ValueError('Invalid candidate tags or summary')
    for moment in moments:
        if not isinstance(moment, dict):
            raise ValueError('Invalid candidate moment')
        start = moment.get('startSeconds')
        end = moment.get('endSeconds')
        label = moment.get('label')
        if (isinstance(start, bool) or not isinstance(start, (int, float))
                or not math.isfinite(start) or start < 0
                or end is not None and (isinstance(end, bool) or not isinstance(end, (int, float))
                                        or not math.isfinite(end) or end <= start)
                or duration is not None and (start >= duration or end is not None and end > duration)
                or not isinstance(label, str) or not label.strip() or len(label) > 80):
            raise ValueError('Invalid candidate moment')
    return {'tagIds': tags, 'summary': summary.strip(), 'moments': moments}


def generate_candidate(client, model, video_id, tags, duration=None):
    url = f'https://www.youtube.com/watch?v={video_id}'
    prompt = (
        'この歌唱動画の実際の音声と映像を確認して、視聴者が作品を探すための候補タグを提案してください。'
        '動画を聴けない場合は observedAudio=false とし、タグや紹介は空にしてください。'
        'タイトル・説明文・コメントだけから声質、歌唱表現、アレンジを推測しないでください。'
        'これは公開前に人が実動画と照合する候補で、断定は避けてください。'
        f'利用できるタグ: {json.dumps(tags, ensure_ascii=False)}。'
        'JSON形式: {"observedAudio": true, "tagIds": ["タグID"], '
        '"summary": "作品単位の短い印象", "moments": '
        '[{"startSeconds": 0, "endSeconds": 10, "label": "実際に聴いた区間"}]}。'
        '聴きどころの時刻を確認できなければ moments=[] にしてください。'
    )
    chat = client.chats.create(
        model=model,
        config=types.GenerateContentConfig(response_mime_type='application/json', temperature=0),
    )
    response = chat.send_message([
        types.Part(file_data=types.FileData(file_uri=url)), types.Part(text=prompt),
    ])
    return validate_suggestion(json.loads(response.text), {tag['id'] for tag in tags}, duration)


def cli(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--video-id', action='append', required=True, help='公開カタログにある動画ID。繰り返し可')
    parser.add_argument('--output', type=Path, default=ROOT / 'data' / 'annotation-candidates.json')
    args = parser.parse_args(argv)
    catalog = json.loads((ROOT / 'public' / 'data' / 'videos.json').read_text(encoding='utf-8'))
    videos = {video['video_id']: video for video in catalog}
    tags = json.loads((ROOT / 'public' / 'listening-tags.json').read_text(encoding='utf-8'))
    ids = list(dict.fromkeys(args.video_id))
    if len(ids) > 5:
        parser.error('1回に指定できる動画は5本までです')
    if any(video_id not in videos for video_id in ids):
        parser.error('公開カタログにない動画IDが含まれています')
    settings = CollectorSettings(_env_file=ROOT / 'collector' / '.env')
    client = genai.Client(api_key=settings.gemini_api_key)
    existing = json.loads(args.output.read_text(encoding='utf-8')) if args.output.exists() else []
    if not isinstance(existing, list):
        raise ValueError('Candidate store must be an array')
    by_id = {row['videoId']: row for row in existing}
    failures = 0
    for video_id in ids:
        recorded = datetime.now(timezone.utc).isoformat()
        row = {
            'schemaVersion': 1, 'videoId': video_id,
            'input': {'kind': 'youtube-video-audio', 'url': f'https://www.youtube.com/watch?v={video_id}'},
            'model': settings.gemini_model, 'pipelineVersion': PIPELINE_VERSION,
            'analyzedAt': recorded,
        }
        try:
            duration = videos[video_id].get('duration')
            row.update({'status': 'success', 'suggestion': generate_candidate(
                client, settings.gemini_model, video_id, tags, duration)})
        except Exception as error:
            row.update({'status': 'error', 'errorType': type(error).__name__})
            failures += 1
        # Preserve a successful proposal when a later attempt fails.
        if row['status'] == 'success' or by_id.get(video_id, {}).get('status') != 'success':
            by_id[video_id] = row
        write_json_atomic(args.output, list(by_id.values()))
        print(f"{video_id}: {row['status']}")
    if failures:
        raise SystemExit(1)


if __name__ == '__main__':
    cli()

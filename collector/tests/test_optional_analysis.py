"""Optional audiovisual analysis must never fabricate or erase a result."""

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from collector.gemini_client import GeminiClient
from collector.enricher import VideoEnricher
from collector.local_db import LocalJsonStore, LocalSingerVideoIndexRepository


class OptionalAnalysisTest(unittest.TestCase):
    def client_with_response(self, value):
        client = GeminiClient.__new__(GeminiClient)
        client._send_message = Mock(return_value=SimpleNamespace(text=json.dumps(value)))
        return client

    def test_failed_or_malformed_video_analysis_is_unavailable_not_neutral(self):
        for value in ({"cool": 50},
                      {"cool": 50, "cute": 50, "energetic": 50,
                       "surprising": 50, "emotional": True}):
            with self.subTest(value=value):
                self.assertIsNone(self.client_with_response(value)
                                  .analyze_video_characteristics('abcdefghijk', []))
        client = self.client_with_response({
            "cool": 0, "cute": 50, "energetic": 100,
            "surprising": 21, "emotional": 42,
        })
        self.assertEqual(client.analyze_video_characteristics('abcdefghijk', [])['cool'], 0)
        client._send_message.side_effect = RuntimeError('video unavailable')
        self.assertIsNone(client.analyze_video_characteristics('abcdefghijk', []))

    def test_invalid_chorus_range_is_unavailable(self):
        client = self.client_with_response({
            "chorus_start_time": 90, "chorus_end_time": 20, "confidence": 0.9,
        })
        self.assertIsNone(client.extract_chorus_time('abcdefghijk')['chorus_start_time'])

    def test_failed_reanalysis_preserves_last_public_values(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            store = LocalJsonStore(root / 'private.json', root / 'public' / 'data')
            index = LocalSingerVideoIndexRepository(store)
            base = {"video_id": "abcdefghijk", "song_title": "Song", "video_title": "Cover"}
            stats = {"cool": 0, "cute": 30, "energetic": 80,
                     "surprising": 20, "emotional": 50}
            first_provenance = {
                'schema_version': 1, 'input_kind': 'youtube-video-audio',
                'model': 'test-model', 'processor_version': 1,
                'attempted_at': '2026-09-23T00:00:00Z',
                'characteristics': {'status': 'success', 'last_success_at': '2026-09-23T00:00:00Z'},
                'chorus': {'status': 'success', 'last_success_at': '2026-09-23T00:00:00Z'},
            }
            second_provenance = {**first_provenance, 'attempted_at': '2026-09-24T00:00:00Z',
                                 'characteristics': {'status': 'error'}, 'chorus': {'status': 'error'}}
            index.upsert_singer_video_index(**base, singers=['Singer'], ai_stats=stats,
                                            chorus_start_time=12, chorus_end_time=30,
                                            analysis_provenance=first_provenance)
            index.upsert_singer_video_index(**base, singers=['Singer'], ai_stats=None,
                                            chorus_start_time=None, chorus_end_time=None,
                                            analysis_provenance=second_provenance)
            manifest = json.loads((root / 'public' / 'data' / 'manifest.json').read_text())
            snapshot = json.loads((root / 'public' / 'data' / 'snapshots'
                                   / f"{manifest['snapshotId']}.json").read_text())
            self.assertEqual(snapshot['videos'][0]['ai_stats'], stats)
            self.assertEqual(snapshot['videos'][0]['chorus_start_time'], 12)
            provenance = snapshot['videos'][0]['analysis_provenance']
            self.assertEqual(provenance['attempted_at'], '2026-09-24T00:00:00Z')
            self.assertEqual(provenance['characteristics'], {
                'status': 'error', 'last_success_at': '2026-09-23T00:00:00Z'})

    def test_video_without_comments_still_analyzes_audio_and_rejects_out_of_range_chorus(self):
        repo, index, gemini, youtube = Mock(), Mock(), Mock(), Mock()
        repo.get_video.return_value = SimpleNamespace(
            duration=200, video_title='Cover', description='', published_at='2026-01-01',
            thumbnail_url='', view_count=0, like_count=0, comment_count=0, channel_title='',
        )
        gemini.classify_video_type.return_value = {'type': 'SONG', 'confidence': 1, 'reason': ''}
        gemini.extract_song_info.return_value = {
            'song_title': 'Song', 'singers': ['Singer'], 'is_cover': True,
            'original_artists': ['Artist'], 'grounding': {'status': 'identified'},
        }
        youtube.fetch_video_comments.return_value = []
        gemini.analyze_video_characteristics.return_value = None
        gemini.extract_chorus_time.return_value = {
            'chorus_start_time': 190, 'chorus_end_time': 240, 'confidence': 0.9,
        }
        result = VideoEnricher(gemini, repo, index, youtube, text_client=gemini)
        self.assertEqual(result.enrich_video('channel', 'abcdefghijk'), 'SONG')
        gemini.analyze_video_characteristics.assert_called_once_with('abcdefghijk', [])
        self.assertIsNone(index.upsert_singer_video_index.call_args.kwargs['ai_stats'])
        self.assertIsNone(index.upsert_singer_video_index.call_args.kwargs['chorus_start_time'])
        provenance = index.upsert_singer_video_index.call_args.kwargs['analysis_provenance']
        self.assertEqual(provenance['input_kind'], 'youtube-video-audio')
        self.assertEqual(provenance['characteristics']['status'], 'error')
        self.assertEqual(provenance['chorus']['status'], 'error')
        youtube.fetch_video_comments.side_effect = RuntimeError('comments unavailable')
        gemini.analyze_video_characteristics.reset_mock()
        gemini.extract_chorus_time.reset_mock()
        self.assertEqual(result.enrich_video('channel', 'abcdefghijk'), 'SONG')
        gemini.analyze_video_characteristics.assert_called_once_with('abcdefghijk', [])
        gemini.extract_chorus_time.assert_called_once_with('abcdefghijk')


if __name__ == '__main__':
    unittest.main()

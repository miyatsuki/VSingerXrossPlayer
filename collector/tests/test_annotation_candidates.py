import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from collector import annotation_candidates
from collector.annotation_candidates import generate_candidate, validate_suggestion


class AnnotationCandidateTest(unittest.TestCase):
    def test_audio_input_and_proposal_are_required(self):
        value = {'observedAudio': True, 'tagIds': ['vocal-clear'],
                 'summary': '音声を聴いて判断する候補', 'moments': []}
        self.assertEqual(validate_suggestion(value, {'vocal-clear'}, 100)['tagIds'], ['vocal-clear'])
        with self.assertRaisesRegex(ValueError, 'Audio'):
            validate_suggestion({**value, 'observedAudio': False}, {'vocal-clear'})
        with self.assertRaisesRegex(ValueError, 'Invalid candidate'):
            validate_suggestion({**value, 'tagIds': ['unknown']}, {'vocal-clear'})
        with self.assertRaisesRegex(ValueError, 'Invalid candidate moment'):
            validate_suggestion({**value, 'moments': [
                {'startSeconds': 90, 'endSeconds': 101, 'label': '尺外'}]}, {'vocal-clear'}, 100)

    def test_generation_sends_video_part_not_only_title(self):
        client = Mock()
        client.chats.create.return_value.send_message.return_value = SimpleNamespace(text=json.dumps({
            'observedAudio': True, 'tagIds': ['vocal-clear'], 'summary': '候補', 'moments': [],
        }))
        result = generate_candidate(client, 'test-model', 'abcdefghijk', [
            {'id': 'vocal-clear', 'label': '透明感', 'kind': 'voice'}], 100)
        self.assertEqual(result['summary'], '候補')
        contents = client.chats.create.return_value.send_message.call_args.args[0]
        self.assertEqual(contents[0].file_data.file_uri,
                         'https://www.youtube.com/watch?v=abcdefghijk')

    def test_cli_exits_with_failure_after_recording_attempt(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'public' / 'data').mkdir(parents=True)
            (root / 'public' / 'data' / 'videos.json').write_text(
                json.dumps([{'video_id': 'abcdefghijk', 'duration': 100}]))
            (root / 'public' / 'listening-tags.json').write_text(
                json.dumps([{'id': 'vocal-clear', 'label': '透明感', 'kind': 'voice'}]))
            output = root / 'candidates.json'
            client = Mock()
            client.chats.create.return_value.send_message.side_effect = RuntimeError('API unavailable')
            with patch.object(annotation_candidates, 'ROOT', root):
                with patch.object(annotation_candidates, 'CollectorSettings',
                                  return_value=SimpleNamespace(gemini_api_key='test', gemini_model='test-model')):
                    with patch.object(annotation_candidates.genai, 'Client', return_value=client):
                        with self.assertRaises(SystemExit) as exit_result:
                            annotation_candidates.cli(['--video-id', 'abcdefghijk', '--output', str(output)])
            self.assertEqual(exit_result.exception.code, 1)
            row = json.loads(output.read_text())[0]
            self.assertEqual(row['status'], 'error')
            self.assertEqual(row['errorType'], 'RuntimeError')


if __name__ == '__main__':
    unittest.main()

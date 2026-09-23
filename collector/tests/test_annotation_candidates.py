import json
import unittest
from types import SimpleNamespace
from unittest.mock import Mock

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
        client.models.generate_content.return_value = SimpleNamespace(text=json.dumps({
            'observedAudio': True, 'tagIds': ['vocal-clear'], 'summary': '候補', 'moments': [],
        }))
        result = generate_candidate(client, 'test-model', 'abcdefghijk', [
            {'id': 'vocal-clear', 'label': '透明感', 'kind': 'voice'}], 100)
        self.assertEqual(result['summary'], '候補')
        contents = client.models.generate_content.call_args.kwargs['contents']
        self.assertEqual(contents[0].file_data.file_uri,
                         'https://www.youtube.com/watch?v=abcdefghijk')


if __name__ == '__main__':
    unittest.main()

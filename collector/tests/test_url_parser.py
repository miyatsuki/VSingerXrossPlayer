import unittest
from unittest.mock import Mock

from collector.url_parser import IdentifierType, parse_youtube_url
from collector.youtube_client import YouTubeClient


class YouTubeUrlTest(unittest.TestCase):
    def test_supported_identifiers(self):
        cases = [
            ('https://www.youtube.com/watch?v=dQw4w9WgXcQ', IdentifierType.VIDEO_ID, 'dQw4w9WgXcQ'),
            ('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s', IdentifierType.VIDEO_ID, 'dQw4w9WgXcQ'),
            ('https://youtu.be/dQw4w9WgXcQ?t=42', IdentifierType.VIDEO_ID, 'dQw4w9WgXcQ'),
            ('https://www.youtube.com/channel/UCxxxxxxxxxxxxxxxxxxxxxx', IdentifierType.CHANNEL_ID, 'UCxxxxxxxxxxxxxxxxxxxxxx'),
            ('https://www.youtube.com/user/SomeUsername', IdentifierType.USERNAME, 'SomeUsername'),
            ('https://www.youtube.com/@somehandle', IdentifierType.HANDLE, 'somehandle'),
            ('https://www.youtube.com/c/CustomName', IdentifierType.CUSTOM_URL, 'CustomName'),
            ('UCxxxxxxxxxxxxxxxxxxxxxx', IdentifierType.CHANNEL_ID, 'UCxxxxxxxxxxxxxxxxxxxxxx'),
            ('@somehandle', IdentifierType.HANDLE, 'somehandle'),
        ]
        for identifier, expected_type, expected_value in cases:
            with self.subTest(identifier=identifier):
                self.assertEqual(parse_youtube_url(identifier), (expected_type, expected_value))

    def test_invalid_identifier(self):
        with self.assertRaises(ValueError):
            parse_youtube_url('https://example.com/invalid')

    def test_direct_channel_id_does_not_call_youtube(self):
        client = YouTubeClient('test-key')
        client._get = Mock()
        self.assertEqual(client.resolve_channel_id('UCxxxxxxxxxxxxxxxxxxxxxx'), 'UCxxxxxxxxxxxxxxxxxxxxxx')
        client._get.assert_not_called()


if __name__ == '__main__':
    unittest.main()

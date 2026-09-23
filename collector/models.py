from typing import Optional


class VideoRecord:
    """Video metadata used during enrichment."""

    def __init__(
        self,
        video_id: str,
        video_title: str,
        channel_id: str = "",
        description: str = "",
        duration: Optional[int] = None,
        published_at: str = "",
        song_title: str = "",
        game_title: str = "",
        view_count: int = 0,
        like_count: int = 0,
        comment_count: int = 0,
        channel_title: str = "",
        original_song_id: str = "",
        grounding_status: str = "",
        video_type: str = "",
        thumbnail_url: str = "",
        live_broadcast_content: str = "none",
        has_live_streaming_details: bool = False,
    ):
        self.video_id = video_id
        self.video_title = video_title
        self.channel_id = channel_id
        self.description = description
        self.duration = duration
        self.published_at = published_at
        self.song_title = song_title
        self.game_title = game_title
        self.view_count = view_count
        self.like_count = like_count
        self.comment_count = comment_count
        self.channel_title = channel_title
        self.original_song_id = original_song_id
        self.grounding_status = grounding_status
        self.video_type = video_type
        self.thumbnail_url = thumbnail_url
        self.live_broadcast_content = live_broadcast_content
        self.has_live_streaming_details = has_live_streaming_details

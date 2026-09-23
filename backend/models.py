from typing import List, Optional

from pydantic import BaseModel


class AIStats(BaseModel):
    cool: int  # かっこいい (0-100)
    cute: int  # かわいい (0-100)
    energetic: int  # 元気 (0-100)
    surprising: int  # 意外性 (0-100)
    emotional: int  # エモい (0-100)


class CommentWord(BaseModel):
    word: str
    importance: int  # 重要度 (0-100)


class Video(BaseModel):
    video_id: str
    video_title: str
    channel_id: Optional[str] = None
    description: Optional[str] = None
    duration: Optional[int] = None
    published_at: Optional[str] = None
    song_title: Optional[str] = None
    singers: List[str] = []
    tags: List[str] = []
    is_cover: Optional[bool] = None
    link: Optional[str] = None
    game_title: Optional[str] = None
    genre: Optional[str] = None
    original_song_id: Optional[str] = None
    original_song_title: Optional[str] = None
    original_artist_name: Optional[str] = None
    ai_stats: Optional[AIStats] = None
    average_stats: Optional[AIStats] = None
    comment_cloud: Optional[List[CommentWord]] = None
    chorus_start_time: Optional[int] = None  # サビ開始時間（秒）
    chorus_end_time: Optional[int] = None  # サビ終了時間（秒）
    thumbnail_url: Optional[str] = None
    view_count: Optional[int] = None
    like_count: Optional[int] = None
    comment_count: Optional[int] = None
    channel_title: Optional[str] = None


class SingerSummary(BaseModel):
    name: str
    video_count: int
    latest_video_id: Optional[str] = None
    avatar_url: Optional[str] = None


class VideoPage(BaseModel):
    videos: List[Video]
    next_cursor: Optional[str] = None

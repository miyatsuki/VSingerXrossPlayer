import { fetchVideoPages } from '../utils/videoPages';
import { parseOriginalSongs } from '../utils/singerSimilarity';
import type { OriginalSong } from '../utils/singerSimilarity';
import type { AIStats, CommentWord } from '../types';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

export interface ApiVideo {
  video_id: string;
  video_title: string;
  channel_id?: string;
  description?: string;
  duration?: number;
  published_at?: string;
  song_title?: string;
  original_song_id?: string;
  original_song_title?: string;
  original_artist_name?: string;
  singers?: string[];
  tags?: string[];
  ai_stats?: AIStats;
  comment_cloud?: CommentWord[];
  chorus_start_time?: number;  // サビ開始時間（秒）
  chorus_end_time?: number;    // サビ終了時間（秒）
  thumbnail_url?: string;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  channel_title?: string;
}

export interface ApiSingerSummary {
  name: string;
  video_count: number;
  latest_video_id?: string;
  avatar_url?: string;
}

export interface SingerMetadata {
  aliases: Record<string, string>;
  units: Record<string, string[]>;
  tags: Record<string, string[]>;
  artistTags: Record<string, string[]>;
}

export async function fetchSingerMetadata(): Promise<SingerMetadata> {
  const response = await fetch(`${import.meta.env.BASE_URL}singer-metadata.json`);
  if (!response.ok) throw new Error(`Failed to fetch singer metadata: ${response.status}`);
  return response.json() as Promise<SingerMetadata>;
}

export async function fetchVideos(): Promise<ApiVideo[]> {
  if (import.meta.env.VITE_DATA_SOURCE === 'api') return fetchVideoPages(API_BASE_URL);
  const response = await fetch(`${import.meta.env.BASE_URL}data/videos.json`);
  if (!response.ok) throw new Error(`Failed to fetch local videos: ${response.status}`);
  return response.json() as Promise<ApiVideo[]>;
}

export async function fetchSingers(): Promise<ApiSingerSummary[]> {
  const url = import.meta.env.VITE_DATA_SOURCE === 'api'
    ? `${API_BASE_URL}/singers`
    : `${import.meta.env.BASE_URL}data/singers.json`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch singers: ${res.status}`);
  }
  const data = (await res.json()) as ApiSingerSummary[];
  return data;
}

export async function fetchOriginalSongs(): Promise<OriginalSong[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}original-songs.json`);
  if (!res.ok) throw new Error(`Failed to fetch original song catalog: ${res.status}`);
  return parseOriginalSongs(await res.json());
}

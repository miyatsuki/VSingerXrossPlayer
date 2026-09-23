import type { ApiVideo } from '../api/client';
import { OriginalSongResolver } from './singerSimilarity';
import type { OriginalSong } from './singerSimilarity';

export interface OriginalGroup {
  title: string;
  artist?: string;
  videoIds: string[];
}

export function groupVideosByOriginal(videos: ApiVideo[], catalog: OriginalSong[]): Map<string, OriginalGroup> {
  const resolver = new OriginalSongResolver(catalog);
  const groups = new Map<string, OriginalGroup>();
  for (const video of videos) {
    const resolved = resolver.resolve(video);
    const key = resolved?.key || `video:${video.video_id}`;
    const group = groups.get(key) || {
      title: resolved?.song.title || video.song_title || video.video_title,
      artist: resolved?.song.artist,
      videoIds: [],
    };
    group.videoIds.push(video.video_id);
    groups.set(key, group);
  }
  return groups;
}

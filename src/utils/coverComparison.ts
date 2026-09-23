import type { Song } from '../types';

export type CoverSort = 'newest' | 'oldest' | 'singer';

export function sortCovers(songs: readonly Song[], order: CoverSort): Song[] {
  return [...songs].sort((left, right) => {
    const difference = order === 'singer'
      ? (left.singers?.join(' / ') || left.singer_name || '').localeCompare(
        right.singers?.join(' / ') || right.singer_name || '', 'ja')
      : (left.published_at || '').localeCompare(right.published_at || '') * (order === 'newest' ? -1 : 1);
    return difference || left.id.localeCompare(right.id);
  });
}

export function uniqueCoverVideoIds(songs: readonly Song[]): string[] {
  return Array.from(new Set(songs.map(song => song.video_url)));
}

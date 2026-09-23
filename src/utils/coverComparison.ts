import type { Song } from '../types';
import type { Moment } from '../storage/libraryStore';

export interface ComparisonEntry { song: Song; moment?: Moment }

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

export function selectComparisonEntries(songs: readonly Song[], selectedIds: ReadonlySet<string>,
  selectedMomentIds: ReadonlyMap<string, string>, moments: readonly Moment[]): ComparisonEntry[] {
  const entries = songs.filter(song => selectedIds.has(song.video_url)).map(song => ({
    song, moment: moments.find(moment => moment.videoId === song.video_url
      && moment.id === selectedMomentIds.get(song.video_url)),
  }));
  if (entries.length < 2 || entries.length > 3 || new Set(entries.map(entry => entry.song.video_url)).size !== entries.length) {
    throw new Error('比較する歌唱を2〜3本選んでください');
  }
  return entries;
}

import type { Song } from '../types';

export type SingerSongOrder = 'newest' | 'oldest';
export type SingerCreditFilter = 'all' | 'solo' | 'collab';

export function selectSingerSongs(songs: readonly Song[], singerName: string,
  order: SingerSongOrder, credit: SingerCreditFilter, unseenIds?: Set<string>): Song[] {
  return songs.filter(song => {
    const names = song.source_singer_names || [];
    if (credit === 'solo' && !(names.length === 1 && names.includes(singerName))) return false;
    if (credit === 'collab' && !(names.length > 1 && names.includes(singerName))) return false;
    if (unseenIds && !unseenIds.has(song.video_url)) return false;
    return true;
  }).sort((a, b) => {
    if (!a.published_at) return b.published_at ? 1 : a.id.localeCompare(b.id);
    if (!b.published_at) return -1;
    return (order === 'newest' ? -1 : 1) * a.published_at.localeCompare(b.published_at)
      || a.id.localeCompare(b.id);
  });
}

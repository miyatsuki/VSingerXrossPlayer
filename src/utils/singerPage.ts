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

export function selectIntroSongs(songs: readonly Song[], featuredVideoIds: readonly string[] = []):
  { songs: Song[]; curatedCount: number } {
  const byId = new Map(songs.map(song => [song.video_url, song]));
  const selected: Song[] = [];
  const seen = new Set<string>();
  for (const id of featuredVideoIds) {
    const song = byId.get(id);
    if (song && !seen.has(id)) { selected.push(song); seen.add(id); }
    if (selected.length === 3) break;
  }
  const curatedCount = selected.length;
  for (const song of selectSingerSongs(songs, '', 'newest', 'all')) {
    if (selected.length === 3) break;
    if (!seen.has(song.video_url)) { selected.push(song); seen.add(song.video_url); }
  }
  return { songs: selected, curatedCount };
}

export function topOriginalArtists(songs: readonly Song[], limit = 3): { name: string; count: number }[] {
  const groups = new Map<string, Set<string>>();
  for (const song of songs) {
    const name = song.original_artist_name?.trim();
    if (!name) continue;
    const ids = groups.get(name) || new Set<string>();
    ids.add(song.video_url);
    groups.set(name, ids);
  }
  return Array.from(groups, ([name, ids]) => ({ name, count: ids.size }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ja'))
    .slice(0, limit);
}

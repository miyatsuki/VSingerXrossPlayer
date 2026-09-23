import type { Song } from '../types';

export type SingerSongOrder = 'newest' | 'oldest' | 'added';
export type SingerCreditFilter = 'all' | 'solo' | 'collab';

function dateTimestamp(value?: string): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

export function formatFirstSeenAt(value?: string): string | null {
  const time = dateTimestamp(value);
  return time === null ? null : new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric',
  }).format(new Date(time));
}

export function selectSingerSongs(songs: readonly Song[], singerNames: readonly string[],
  order: SingerSongOrder, credit: SingerCreditFilter, unseenIds?: Set<string>): Song[] {
  const aliases = new Set(singerNames.map(name => name.normalize('NFKC').trim()));
  const seen = new Set<string>();
  return songs.filter(song => {
    if (seen.has(song.video_url)) return false;
    const names = song.source_singer_names || [];
    const credited = names.some(name => aliases.has(name.normalize('NFKC').trim()));
    if (credit === 'solo' && !(names.length === 1 && credited)) return false;
    if (credit === 'collab' && !(names.length > 1 && credited)) return false;
    if (unseenIds && !unseenIds.has(song.video_url)) return false;
    if (order === 'added' && dateTimestamp(song.first_seen_at) === null) return false;
    seen.add(song.video_url);
    return true;
  }).sort((a, b) => {
    const left = dateTimestamp(order === 'added' ? a.first_seen_at : a.published_at);
    const right = dateTimestamp(order === 'added' ? b.first_seen_at : b.published_at);
    if (left === null) return right === null ? a.id.localeCompare(b.id) : 1;
    if (right === null) return -1;
    return (order === 'oldest' ? 1 : -1) * (left - right) || a.id.localeCompare(b.id);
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
  for (const song of selectSingerSongs(songs, [], 'newest', 'all')) {
    if (selected.length === 3) break;
    if (!seen.has(song.video_url)) { selected.push(song); seen.add(song.video_url); }
  }
  return { songs: selected, curatedCount };
}

export function selectDatedContrast(songs: readonly Song[]): [Song, Song] | null {
  const seen = new Set<string>();
  const dated = songs.filter(song => {
    if (seen.has(song.video_url) || dateTimestamp(song.published_at) === null) return false;
    seen.add(song.video_url);
    return true;
  })
    .sort((a, b) => dateTimestamp(a.published_at)! - dateTimestamp(b.published_at)!
      || a.video_url.localeCompare(b.video_url));
  if (dated.length < 2 || dateTimestamp(dated[0].published_at) === dateTimestamp(dated.at(-1)?.published_at)) {
    return null;
  }
  return [dated[0], dated[dated.length - 1]];
}

export function selectTagContrast(songs: readonly Song[]): [Song, Song] | null {
  const tagged = selectSingerSongs(songs, [], 'newest', 'all')
    .filter(song => song.annotation?.status === 'verified' && song.listeningTags?.length);
  const first = tagged[0];
  if (!first) return null;
  const signature = (song: Song) => (song.listeningTags || []).map(tag => tag.id).sort().join('|');
  const other = tagged.find(song => song.video_url !== first.video_url && signature(song) !== signature(first));
  return other ? [first, other] : null;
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

export function confirmedCollaborations(songs: readonly Song[], singerNames: readonly string[]):
  { name: string; songs: Song[] }[] {
  const aliases = new Set(singerNames.map(name => name.normalize('NFKC').trim()));
  const groups = new Map<string, { name: string; songs: Song[]; videoIds: Set<string> }>();
  for (const song of songs) {
    const registered = new Set([...(song.singers || []), ...(song.source_singer_names || [])]
      .map(name => name.normalize('NFKC').trim()));
    const confirmed = (song.participants || []).filter(participant => participant.status === 'confirmed'
      && registered.has(participant.name.normalize('NFKC').trim()));
    if (!confirmed.some(participant => aliases.has(participant.name.normalize('NFKC').trim()))) continue;
    for (const partner of confirmed) {
      const key = partner.name.normalize('NFKC').trim();
      if (aliases.has(key)) continue;
      const group = groups.get(key) || { name: partner.name, songs: [], videoIds: new Set<string>() };
      if (!group.videoIds.has(song.video_url)) {
        group.songs.push(song);
        group.videoIds.add(song.video_url);
      }
      groups.set(key, group);
    }
  }
  return Array.from(groups.values(), group => ({ name: group.name,
    songs: selectSingerSongs(group.songs, [], 'newest', 'all') }))
    .sort((a, b) => b.songs.length - a.songs.length || a.name.localeCompare(b.name, 'ja'));
}

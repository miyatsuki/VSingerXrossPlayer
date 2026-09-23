import type { Song } from '../types';
import { selectTagContrast } from './singerPage';

export function recentCovers(songs: readonly Song[], limit = 5, allowedSingerNames?: Set<string>): Song[] {
  if (limit <= 0) return [];
  const sorted = songs.filter(song => song.published_at && Number.isFinite(Date.parse(song.published_at)))
    .filter(song => !allowedSingerNames || song.singers?.some(name => allowedSingerNames.has(name)))
    .sort((a, b) => b.published_at!.localeCompare(a.published_at!) || a.id.localeCompare(b.id));
  const selected: Song[] = [];
  const seenVideos = new Set<string>();
  const singerCounts = new Map<string, number>();
  for (const song of sorted) {
    if (seenVideos.has(song.video_url)) continue;
    const lead = song.singers?.[0] || song.singer_name || '';
    if (!allowedSingerNames && (singerCounts.get(lead) || 0) >= 2) continue;
    selected.push(song);
    seenVideos.add(song.video_url);
    singerCounts.set(lead, (singerCounts.get(lead) || 0) + 1);
    if (selected.length >= limit) break;
  }
  return selected;
}

export function tokyoWeekStart(value: string | Date): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const number = (type: string) => Number(parts.find(part => part.type === type)?.value);
  const local = new Date(Date.UTC(number('year'), number('month') - 1, number('day')));
  local.setUTCDate(local.getUTCDate() - (local.getUTCDay() + 6) % 7);
  return local.toISOString().slice(0, 10);
}

export function weeklyAddedCovers(songs: readonly Song[], now: Date, limit = 5): Song[] {
  if (limit <= 0) return [];
  const week = tokyoWeekStart(now);
  if (!week) return [];
  const sorted = songs.filter(song => song.first_seen_at && tokyoWeekStart(song.first_seen_at) === week)
    .sort((a, b) => b.first_seen_at!.localeCompare(a.first_seen_at!) || a.id.localeCompare(b.id));
  const selected: Song[] = [];
  const seen = new Set<string>();
  const singerCounts = new Map<string, number>();
  for (const song of sorted) {
    if (seen.has(song.video_url)) continue;
    const lead = song.singers?.[0] || song.singer_name || '';
    if ((singerCounts.get(lead) || 0) >= 2) continue;
    selected.push(song);
    seen.add(song.video_url);
    singerCounts.set(lead, (singerCounts.get(lead) || 0) + 1);
    if (selected.length === limit) break;
  }
  return selected;
}

function datedFirst(songs: readonly Song[]): Song[] {
  return [...songs].sort((a, b) => (b.published_at || '').localeCompare(a.published_at || '')
    || a.video_url.localeCompare(b.video_url));
}

export function unheardSingerCovers(songs: readonly Song[], viewedVideoIds: ReadonlySet<string>, limit = 5): Song[] {
  if (limit <= 0) return [];
  const heardNames = new Set(songs.filter(song => viewedVideoIds.has(song.video_url))
    .flatMap(song => song.singers || []));
  const selected: Song[] = [];
  const selectedNames = new Set<string>();
  for (const song of datedFirst(songs)) {
    if (viewedVideoIds.has(song.video_url)) continue;
    const name = song.singers?.[0] || song.singer_name;
    if (!name || heardNames.has(name) || selectedNames.has(name)) continue;
    selected.push(song);
    selectedNames.add(name);
    if (selected.length >= limit) break;
  }
  return selected;
}

export function collaborationCovers(songs: readonly Song[], viewedVideoIds: ReadonlySet<string>, limit = 5): Song[] {
  if (limit <= 0) return [];
  const heardNames = new Set(songs.filter(song => viewedVideoIds.has(song.video_url))
    .flatMap(song => song.singers || []));
  const selected: Song[] = [];
  const usedVideos = new Set<string>();
  const discoveredNames = new Set<string>();
  const candidates = datedFirst(songs).filter(song => {
    const confirmed = song.participants?.filter(person => person.status === 'confirmed') || [];
    return confirmed.length >= 2 && !viewedVideoIds.has(song.video_url);
  });
  for (const song of candidates) {
    const target = song.participants?.find(person => person.status === 'confirmed'
      && !heardNames.has(person.name) && !discoveredNames.has(person.name));
    if (!target || usedVideos.has(song.video_url)) continue;
    selected.push(song);
    usedVideos.add(song.video_url);
    discoveredNames.add(target.name);
    if (selected.length >= limit) break;
  }
  return selected;
}

export function moodCovers(songs: readonly Song[], moodTagId: string, limit = 5): Song[] {
  if (limit <= 0) return [];
  const selected: Song[] = [];
  const seenVideos = new Set<string>();
  const seenSingers = new Set<string>();
  for (const song of datedFirst(songs)) {
    if (song.annotation?.status !== 'verified' || !song.annotation.tagIds.includes(moodTagId)
      || seenVideos.has(song.video_url)) continue;
    const name = song.singers?.[0] || song.singer_name || '';
    if (name && seenSingers.has(name)) continue;
    selected.push(song);
    seenVideos.add(song.video_url);
    if (name) seenSingers.add(name);
    if (selected.length >= limit) break;
  }
  return selected;
}

export function favoriteSingerContrasts(songs: readonly Song[], favoriteNames: ReadonlySet<string>): Song[] {
  for (const name of [...favoriteNames].sort((a, b) => a.localeCompare(b, 'ja'))) {
    const pair = selectTagContrast(songs.filter(song => song.singers?.includes(name)
      || song.singer_name === name));
    if (pair) return pair;
  }
  return [];
}

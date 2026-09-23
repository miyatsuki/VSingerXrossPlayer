import type { Song } from '../types';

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

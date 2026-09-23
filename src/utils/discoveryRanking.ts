import type { SimilarSinger } from './singerSimilarity';

export type DiscoveryOrder = 'similar' | 'unheard' | 'favorites' | 'wider';

export interface DiscoveryPreferences {
  heardSingers: ReadonlySet<string>;
  favoriteSingers: ReadonlySet<string>;
  available: boolean;
}

export function rankSingerMatches(matches: readonly SimilarSinger[], order: DiscoveryOrder,
  preferences: DiscoveryPreferences, limit = 5): SimilarSinger[] {
  if (limit <= 0) return [];
  let ranked = [...matches].sort((a, b) => b.score - a.score || a.singer.localeCompare(b.singer, 'ja'));
  if (preferences.available && order === 'unheard') {
    ranked.sort((a, b) => Number(preferences.heardSingers.has(a.singer))
      - Number(preferences.heardSingers.has(b.singer))
      || b.score - a.score || a.singer.localeCompare(b.singer, 'ja'));
  } else if (preferences.available && order === 'favorites') {
    ranked.sort((a, b) => Number(preferences.favoriteSingers.has(b.singer))
      - Number(preferences.favoriteSingers.has(a.singer))
      || b.score - a.score || a.singer.localeCompare(b.singer, 'ja'));
  } else if (order === 'wider' && ranked.length > 2) {
    const start = Math.min(5, Math.floor(ranked.length / 2));
    ranked = [...ranked.slice(start), ...ranked.slice(0, start)];
  }

  const chosen: SimilarSinger[] = [];
  const deferred: SimilarSinger[] = [];
  const reasonCounts = new Map<string, number>();
  for (const match of ranked) {
    const reason = match.commonArtists[0] || match.independentCovers[0]?.artist
      || match.sharedVideoSongs[0]?.artist || '';
    if (reason && (reasonCounts.get(reason) || 0) >= 2) {
      deferred.push(match);
      continue;
    }
    chosen.push(match);
    if (reason) reasonCounts.set(reason, (reasonCounts.get(reason) || 0) + 1);
    if (chosen.length === limit) return chosen;
  }
  return [...chosen, ...deferred].slice(0, limit);
}

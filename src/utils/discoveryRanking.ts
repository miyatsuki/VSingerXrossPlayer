import type { Repertoire, RepertoireSong, SimilarSinger } from './singerSimilarity';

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

// A tentative 1:2 mix of familiar favorites and singers with no viewed videos.
export function buildOmakaseSequence(matches: readonly SimilarSinger[],
  preferences: DiscoveryPreferences, limit = 10): SimilarSinger[] {
  const ranked = rankSingerMatches(matches, 'similar', preferences, matches.length);
  if (limit <= 0 || !preferences.available) return ranked.slice(0, Math.max(0, limit));
  // Do not force a barely related favorite ahead of a substantially stronger match.
  const favorites = ranked.filter(match => preferences.favoriteSingers.has(match.singer)
    && match.score >= ranked[0].score * 0.5);
  const newSingers = ranked.filter(match => !preferences.favoriteSingers.has(match.singer)
    && !preferences.heardSingers.has(match.singer));
  if (!favorites.length || !newSingers.length) return ranked.slice(0, limit);

  const sequence: SimilarSinger[] = [];
  const used = new Set<string>();
  while (sequence.length < limit && (favorites.length || newSingers.length)) {
    for (const group of [favorites, newSingers, newSingers]) {
      const match = group.shift();
      if (match) {
        sequence.push(match);
        used.add(match.singer);
      }
      if (sequence.length === limit) return sequence;
    }
  }
  return [...sequence, ...ranked.filter(match => !used.has(match.singer))].slice(0, limit);
}

export function pickOmakaseSong(match: SimilarSinger, repertoire?: Repertoire): RepertoireSong | undefined {
  const otherVideo = Array.from(repertoire?.songs.values() || []).find(song =>
    !match.sharedVideoSongs.some(shared => shared.videoId === song.videoId)
    && match.commonArtists.includes(song.artist || ''));
  return match.independentCovers[0] || otherVideo || match.sharedVideoSongs[0]
    || Array.from(repertoire?.songs.values() || []).find(song => match.commonArtists.includes(song.artist || ''))
    || repertoire?.songs.values().next().value;
}

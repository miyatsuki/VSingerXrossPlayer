import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { rankSingerMatches } = await import(moduleUrl(new URL('../src/utils/discoveryRanking.ts', import.meta.url)));
const match = (singer, score, artist = '') => ({ singer, score, commonArtists: artist ? [artist] : [],
  independentCovers: [], sharedVideoSongs: [] });
const preferences = (heard = [], favorites = [], available = true) => ({
  heardSingers: new Set(heard), favoriteSingers: new Set(favorites), available,
});

test('unheard and favorite orders rerank without changing similarity scores', () => {
  const matches = [match('A', 0.9), match('B', 0.7), match('C', 0.4)];
  assert.deepEqual(rankSingerMatches(matches, 'unheard', preferences(['A', 'B']), 3)
    .map(item => [item.singer, item.score]), [['C', 0.4], ['A', 0.9], ['B', 0.7]]);
  assert.deepEqual(rankSingerMatches(matches, 'favorites', preferences([], ['B']), 3)
    .map(item => item.singer), ['B', 'A', 'C']);
  assert.deepEqual(rankSingerMatches(matches, 'unheard', preferences(['A', 'B', 'C']), 3)
    .map(item => item.singer), ['A', 'B', 'C']);
  assert.deepEqual(rankSingerMatches(matches, 'favorites', preferences(), 3)
    .map(item => item.singer), ['A', 'B', 'C']);
  assert.deepEqual(rankSingerMatches(matches, 'unheard', preferences([], [], false), 3)
    .map(item => item.singer), ['A', 'B', 'C']);
});

test('wider order surfaces lower-ranked candidates and shared reasons are diversified', () => {
  const matches = [match('A', 0.9, '同じ作者'), match('B', 0.8, '同じ作者'),
    match('C', 0.7, '同じ作者'), match('D', 0.6, '別の作者'),
    match('E', 0.5, '同じ作者'), match('F', 0.4, '別の作者')];
  assert.deepEqual(rankSingerMatches(matches, 'similar', preferences(), 5)
    .map(item => item.singer), ['A', 'B', 'D', 'F', 'C']);
  assert.deepEqual(rankSingerMatches(matches, 'wider', preferences(), 3)
    .map(item => item.singer), ['D', 'E', 'F']);
  assert.deepEqual(rankSingerMatches(matches, 'similar', preferences(), 0), []);
  assert.deepEqual(rankSingerMatches([], 'similar', preferences()), []);
  assert.deepEqual(rankSingerMatches(matches.map(item => ({ ...item, commonArtists: ['同じ作者'] })),
    'similar', preferences(), 5).map(item => item.singer), ['A', 'B', 'C', 'D', 'E']);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { buildOmakaseSequence, pickOmakaseSong, rankSingerMatches } = await import(moduleUrl(new URL('../src/utils/discoveryRanking.ts', import.meta.url)));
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

test('omakase mixes one favorite with two unheard singers when both exist', () => {
  const matches = [match('A', 0.9), match('B', 0.8), match('C', 0.7),
    match('D', 0.6), match('E', 0.5), match('F', 0.4)];
  const prefs = preferences(['A', 'D'], ['A', 'D']);
  assert.deepEqual(buildOmakaseSequence(matches, prefs).map(item => item.singer),
    ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.deepEqual(buildOmakaseSequence(matches, preferences(['A', 'B', 'C', 'D', 'E', 'F'], ['A']))
    .map(item => item.singer), ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.deepEqual(buildOmakaseSequence(matches, preferences([], ['A'], false), 2)
    .map(item => item.singer), ['A', 'B']);
  assert.deepEqual(buildOmakaseSequence([match('A', 0.9), match('B', 0.8), match('C', 0.01)],
    preferences([], ['C']), 3).map(item => item.singer), ['A', 'B', 'C']);
});

test('omakase has a playable fallback when only the original artist matches', () => {
  const candidate = { ...match('A', 0.5, '作者'), independentCovers: [], sharedVideoSongs: [] };
  const related = { title: '別の曲', artist: '作者', videoId: 'related', provisional: false };
  const other = { title: 'その他', artist: '別の作者', videoId: 'other', provisional: false };
  assert.equal(pickOmakaseSong(candidate, { singer: 'A', songs: new Map([['other', other], ['related', related]]) }), related);
  assert.equal(pickOmakaseSong(candidate, { singer: 'A', songs: new Map([['other', other]]) }), other);
  assert.equal(pickOmakaseSong(candidate), undefined);
  assert.equal(pickOmakaseSong({ ...candidate, sharedVideoSongs: [other] },
    { singer: 'A', songs: new Map([['other', other], ['related', related]]) }), related);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { buildOmakaseSequence, pickOmakaseSong, rankSingerMatches } = await import(moduleUrl(new URL('../src/utils/discoveryRanking.ts', import.meta.url)));
const { SingerSimilarity } = await import(moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url)));
const { VerifiedTagIndex } = await import(moduleUrl(new URL('../src/domain/tagEvidence.ts', import.meta.url)));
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

test('sparse catalog keeps same-video, homonymous, heard and missing-tag evidence separate', () => {
  const video = (video_id, song_title, original_artist_name, singers) => ({
    video_id, video_title: song_title, song_title, original_artist_name, singers,
  });
  const videos = [
    video('shared-video', '共演曲', '作者甲', ['基準', '共演者']),
    video('base-homonym', '同名曲', '作者甲', ['基準']),
    video('other-homonym', '同名曲', '作者乙', ['別曲の歌手']),
    video('independent', '同名曲', '作者甲', ['別カバー']),
    video('artist-only', '別曲', '作者甲', ['作者つながり']),
  ];
  const similarity = new SingerSimilarity(videos);
  const matches = similarity.findSimilar('基準');
  const bySinger = new Map(matches.map(item => [item.singer, item]));
  assert.equal(bySinger.has('別曲の歌手'), false);
  assert.deepEqual(bySinger.get('共演者').sharedVideoSongs.map(song => song.videoId), ['shared-video']);
  assert.deepEqual(bySinger.get('共演者').independentCovers, []);
  assert.deepEqual(bySinger.get('別カバー').independentCovers.map(song => song.videoId), ['independent']);
  assert.deepEqual(bySinger.get('作者つながり').commonSongs, []);
  assert.ok(matches.every(item => item.songCount < 3));

  const heard = preferences(matches.map(item => item.singer));
  assert.deepEqual(rankSingerMatches(matches, 'unheard', heard, matches.length)
    .map(item => item.singer), rankSingerMatches(matches, 'similar', heard, matches.length)
    .map(item => item.singer));
  assert.deepEqual(buildOmakaseSequence(matches, heard, matches.length)
    .map(item => item.singer), rankSingerMatches(matches, 'similar', heard, matches.length)
    .map(item => item.singer));
  const tag = { id: 'voice-clear', label: '透明感', kind: 'voice' };
  const tagIndex = new VerifiedTagIndex([
    { video_url: 'shared-video', singers: ['基準', '共演者'], listeningTags: [tag],
      annotation: { status: 'verified', tagIds: [tag.id] } },
  ]);
  assert.deepEqual(tagIndex.shared('基準', '共演者'), []);
  assert.deepEqual(tagIndex.shared('基準', '別カバー'), []);
});

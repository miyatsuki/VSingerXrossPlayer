import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { collaborationCovers, moodCovers, recentCovers, tokyoWeekStart,
  unheardSingerCovers, weeklyAddedCovers, favoriteSingerContrasts } = await import(
  moduleUrl(new URL('../src/utils/editorial.ts', import.meta.url), {
    './singerPage': moduleUrl(new URL('../src/utils/singerPage.ts', import.meta.url)),
  }));

test('unexpected favorite-singer collection requires two differently reviewed covers', () => {
  const song = (id, singer, tag, status = 'verified') => ({ id, video_url: id.repeat(11),
    singers: [singer], published_at: '2026-09-23', annotation: { status },
    listeningTags: [{ id: tag, label: tag }] });
  const songs = [song('a', '推し', 'voice-clear'), song('b', '推し', 'arrangement-piano'),
    song('c', '別の歌い手', 'expression-whisper'), song('d', '推し', 'mood-night', 'draft')];
  assert.deepEqual(favoriteSingerContrasts(songs, new Set(['推し'])).map(item => item.id), ['a', 'b']);
  assert.deepEqual(favoriteSingerContrasts(songs, new Set(['別の歌い手'])), []);
  assert.deepEqual(favoriteSingerContrasts(songs, new Set()), []);
});

test('recent covers are deterministic, omit unknown dates, and diversify singers', () => {
  const songs = [
    { id: '1', video_url: 'aaaaaaaaaaa', published_at: '2026-09-20', singers: ['A'] },
    { id: '2', video_url: 'bbbbbbbbbbb', published_at: '2026-09-19', singers: ['A'] },
    { id: '3', video_url: 'ccccccccccc', published_at: '2026-09-18', singers: ['A'] },
    { id: '4', video_url: 'ddddddddddd', published_at: '2026-09-17', singers: ['B'] },
    { id: '5', video_url: 'eeeeeeeeeee', singers: ['C'] },
  ];
  assert.deepEqual(recentCovers(songs, 3).map(song => song.id), ['1', '2', '4']);
  assert.deepEqual(recentCovers(songs, 5, new Set(['B'])).map(song => song.id), ['4']);
  assert.deepEqual(recentCovers(songs, 5, new Set(['A'])).map(song => song.id), ['1', '2', '3']);
  assert.deepEqual(recentCovers([], 5), []);
});

test('weekly additions use Monday midnight in Tokyo and do not infer missing first-seen dates', () => {
  assert.equal(tokyoWeekStart('2026-09-20T14:59:59Z'), '2026-09-14');
  assert.equal(tokyoWeekStart('2026-09-20T15:00:00Z'), '2026-09-21');
  assert.equal(tokyoWeekStart('invalid'), null);
  const songs = [
    { id: 'a', video_url: 'aaaaaaaaaaa', singers: ['A'], first_seen_at: '2026-09-20T15:00:00Z' },
    { id: 'b', video_url: 'bbbbbbbbbbb', singers: ['B'], first_seen_at: '2026-09-20T14:59:59Z' },
    { id: 'c', video_url: 'ccccccccccc', singers: ['C'], published_at: '2026-09-21T00:00:00Z' },
    { id: 'd', video_url: 'aaaaaaaaaaa', singers: ['A'], first_seen_at: '2026-09-21T02:00:00Z' },
  ];
  assert.deepEqual(weeklyAddedCovers(songs, new Date('2026-09-22T00:00:00Z')).map(song => song.id), ['d']);
  assert.deepEqual(weeklyAddedCovers(songs, new Date('2026-09-20T14:59:59Z')).map(song => song.id), ['b']);
  assert.deepEqual(weeklyAddedCovers(songs, new Date('2026-09-22T00:00:00Z'), 0), []);
});

test('weekly choices stay fixed during a Tokyo week and change only with catalog or week boundary', () => {
  const songs = [
    { id: 'a', video_url: 'aaaaaaaaaaa', singers: ['A'], first_seen_at: '2026-09-21T01:00:00Z' },
    { id: 'b', video_url: 'bbbbbbbbbbb', singers: ['B'], first_seen_at: '2026-09-22T01:00:00Z' },
  ];
  const start = new Date('2026-09-21T00:00:00Z');
  const end = new Date('2026-09-27T14:59:59Z');
  assert.deepEqual(weeklyAddedCovers(songs, start).map(song => song.id), ['b', 'a']);
  assert.deepEqual(weeklyAddedCovers(songs, end).map(song => song.id), ['b', 'a']);
  const updated = [...songs, { id: 'c', video_url: 'ccccccccccc', singers: ['C'],
    first_seen_at: '2026-09-23T01:00:00Z' }];
  assert.deepEqual(weeklyAddedCovers(updated, end).map(song => song.id), ['c', 'b', 'a']);
  assert.deepEqual(weeklyAddedCovers(updated, new Date('2026-09-27T15:00:00Z')), []);
});

test('unheard singers use local viewed history and select one video per singer', () => {
  const songs = [
    { id: 'a', video_url: 'aaaaaaaaaaa', published_at: '2026-09-23', singers: ['A'] },
    { id: 'b', video_url: 'bbbbbbbbbbb', published_at: '2026-09-22', singers: ['A'] },
    { id: 'c', video_url: 'ccccccccccc', published_at: '2026-09-21', singers: ['B'] },
    { id: 'd', video_url: 'ddddddddddd', singers: ['C'] },
  ];
  assert.deepEqual(unheardSingerCovers(songs, new Set(['aaaaaaaaaaa'])).map(song => song.id), ['c', 'd']);
  assert.deepEqual(unheardSingerCovers(songs, new Set(songs.map(song => song.video_url))), []);
  assert.deepEqual(unheardSingerCovers([], new Set()), []);
});

test('collaboration discovery needs confirmed participants and an unheard co-singer', () => {
  const confirmed = name => ({ name, status: 'confirmed' });
  const songs = [
    { id: 'heard', video_url: 'aaaaaaaaaaa', published_at: '2026-09-23', singers: ['A'] },
    { id: 'collab', video_url: 'bbbbbbbbbbb', published_at: '2026-09-22', singers: ['A', 'B'],
      participants: [confirmed('A'), confirmed('B')] },
    { id: 'same-guest', video_url: 'ccccccccccc', singers: ['A', 'B'],
      participants: [confirmed('A'), confirmed('B')] },
    { id: 'unverified', video_url: 'ddddddddddd', singers: ['A', 'C'],
      participants: [confirmed('A'), { name: 'C', status: 'unverified' }] },
  ];
  assert.deepEqual(collaborationCovers(songs, new Set(['aaaaaaaaaaa'])).map(song => song.id), ['collab']);
  assert.deepEqual(collaborationCovers(songs, new Set(songs.map(song => song.video_url))), []);
});

test('mood collections only use reviewed video-level annotations', () => {
  const annotation = status => ({ status, tagIds: ['mood-night'] });
  const songs = [
    { id: 'a', video_url: 'aaaaaaaaaaa', singers: ['A'], annotation: annotation('verified') },
    { id: 'b', video_url: 'bbbbbbbbbbb', singers: ['A'], annotation: annotation('verified') },
    { id: 'c', video_url: 'ccccccccccc', singers: ['B'], annotation: annotation('draft') },
    { id: 'd', video_url: 'ddddddddddd', singers: ['C'], annotation: annotation('verified') },
  ];
  assert.deepEqual(moodCovers(songs, 'mood-night').map(song => song.id), ['a', 'd']);
  assert.deepEqual(moodCovers(songs, 'mood-energizing'), []);
});

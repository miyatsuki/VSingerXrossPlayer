import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { recentCovers, tokyoWeekStart, weeklyAddedCovers } = await import(moduleUrl(new URL('../src/utils/editorial.ts', import.meta.url)));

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

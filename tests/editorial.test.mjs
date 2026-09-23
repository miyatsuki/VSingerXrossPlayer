import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { recentCovers } = await import(moduleUrl(new URL('../src/utils/editorial.ts', import.meta.url)));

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

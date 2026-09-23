import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { sortCovers, uniqueCoverVideoIds } = await import(moduleUrl(new URL('../src/utils/coverComparison.ts', import.meta.url)));

test('comparison order is stable and a collaboration counts as one video', () => {
  const covers = [
    { id: 'b', video_url: 'bbbbbbbbbbb', singers: ['歌手B', '歌手C'], published_at: '2024-02-01' },
    { id: 'a', video_url: 'aaaaaaaaaaa', singers: ['歌手A'], published_at: '2025-01-01' },
    { id: 'c', video_url: 'bbbbbbbbbbb', singers: ['歌手B', '歌手C'], published_at: '2024-02-01' },
  ];
  assert.deepEqual(sortCovers(covers, 'newest').map(song => song.id), ['a', 'b', 'c']);
  assert.deepEqual(sortCovers(covers, 'oldest').map(song => song.id), ['b', 'c', 'a']);
  assert.deepEqual(sortCovers(covers, 'singer').map(song => song.id), ['a', 'b', 'c']);
  assert.deepEqual(uniqueCoverVideoIds(covers), ['bbbbbbbbbbb', 'aaaaaaaaaaa']);
});

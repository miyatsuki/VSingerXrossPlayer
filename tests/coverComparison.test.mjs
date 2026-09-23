import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { sortCovers, uniqueCoverVideoIds, selectComparisonEntries } = await import(moduleUrl(new URL('../src/utils/coverComparison.ts', import.meta.url)));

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

test('comparison selection follows displayed order and attaches only each video’s chosen moment', () => {
  const songs = [
    { id: 'b', video_url: 'bbbbbbbbbbb' },
    { id: 'a', video_url: 'aaaaaaaaaaa' },
    { id: 'c', video_url: 'ccccccccccc' },
  ];
  const moments = [
    { id: 'for-a', videoId: 'aaaaaaaaaaa', startSeconds: 24 },
    { id: 'for-b', videoId: 'bbbbbbbbbbb', startSeconds: 80 },
  ];
  const selected = selectComparisonEntries(songs, new Set(['aaaaaaaaaaa', 'bbbbbbbbbbb']),
    new Map([['aaaaaaaaaaa', 'for-a']]), moments);
  assert.deepEqual(selected.map(entry => entry.song.video_url), ['bbbbbbbbbbb', 'aaaaaaaaaaa']);
  assert.deepEqual(selected.map(entry => entry.moment?.startSeconds), [undefined, 24]);
  assert.throws(() => selectComparisonEntries(songs, new Set(['aaaaaaaaaaa']), new Map(), moments));
});

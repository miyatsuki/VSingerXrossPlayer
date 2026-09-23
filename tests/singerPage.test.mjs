import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { selectSingerSongs } = await import(moduleUrl(new URL('../src/utils/singerPage.ts', import.meta.url)));

test('singer page uses source credits for solo and collaboration and leaves unknown credits out', () => {
  const songs = [
    { id: 'a', video_url: 'aaaaaaaaaaa', published_at: '2023-01-01', source_singer_names: ['A'] },
    { id: 'b', video_url: 'bbbbbbbbbbb', published_at: '2024-01-01', source_singer_names: ['A', 'B'] },
    { id: 'c', video_url: 'ccccccccccc' },
  ];
  assert.deepEqual(selectSingerSongs(songs, 'A', 'newest', 'all').map(song => song.id), ['b', 'a', 'c']);
  assert.deepEqual(selectSingerSongs(songs, 'A', 'oldest', 'solo').map(song => song.id), ['a']);
  assert.deepEqual(selectSingerSongs(songs, 'A', 'newest', 'collab').map(song => song.id), ['b']);
  assert.deepEqual(selectSingerSongs(songs, 'A', 'newest', 'all', new Set(['aaaaaaaaaaa'])).map(song => song.id), ['a']);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { selectSingerSongs, selectIntroSongs, topOriginalArtists } = await import(moduleUrl(new URL('../src/utils/singerPage.ts', import.meta.url)));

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

test('intro songs favor existing curated videos then fill gaps from recent uploads', () => {
  const songs = [
    { id: 'a', video_url: 'aaaaaaaaaaa', published_at: '2023-01-01' },
    { id: 'b', video_url: 'bbbbbbbbbbb', published_at: '2024-01-01' },
    { id: 'c', video_url: 'ccccccccccc', published_at: '2025-01-01' },
    { id: 'd', video_url: 'ddddddddddd' },
  ];
  assert.deepEqual(selectIntroSongs(songs, ['aaaaaaaaaaa', 'missing', 'aaaaaaaaaaa']).songs
    .map(song => song.id), ['a', 'c', 'b']);
  assert.equal(selectIntroSongs(songs, ['aaaaaaaaaaa']).curatedCount, 1);
  assert.deepEqual(selectIntroSongs(songs).songs.map(song => song.id), ['c', 'b', 'a']);
});

test('artist tendencies count distinct videos without splitting joint credits', () => {
  const songs = [
    { video_url: 'aaaaaaaaaaa', original_artist_name: '作者A' },
    { video_url: 'aaaaaaaaaaa', original_artist_name: '作者A' },
    { video_url: 'bbbbbbbbbbb', original_artist_name: '作者A' },
    { video_url: 'ccccccccccc', original_artist_name: '作者B / 作者C' },
    { video_url: 'ddddddddddd', original_artist_name: '' },
  ];
  assert.deepEqual(topOriginalArtists(songs), [
    { name: '作者A', count: 2 }, { name: '作者B / 作者C', count: 1 },
  ]);
});

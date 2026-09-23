import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { selectSingerSongs, selectIntroSongs, topOriginalArtists, formatFirstSeenAt } = await import(moduleUrl(new URL('../src/utils/singerPage.ts', import.meta.url)));

test('singer page uses source credits for solo and collaboration and leaves unknown credits out', () => {
  const songs = [
    { id: 'a', video_url: 'aaaaaaaaaaa', published_at: '2023-01-01', source_singer_names: ['A'] },
    { id: 'b', video_url: 'bbbbbbbbbbb', published_at: '2024-01-01', source_singer_names: ['A', 'B'] },
    { id: 'c', video_url: 'ccccccccccc' },
  ];
  assert.deepEqual(selectSingerSongs(songs, ['A'], 'newest', 'all').map(song => song.id), ['b', 'a', 'c']);
  assert.deepEqual(selectSingerSongs(songs, ['A'], 'oldest', 'solo').map(song => song.id), ['a']);
  assert.deepEqual(selectSingerSongs(songs, ['A'], 'newest', 'collab').map(song => song.id), ['b']);
  assert.deepEqual(selectSingerSongs(songs, ['A'], 'newest', 'all', new Set(['aaaaaaaaaaa'])).map(song => song.id), ['a']);
});

test('renamed singers retain solo and collaboration credits without duplicate videos', () => {
  const songs = [
    { id: 'solo', video_url: 'aaaaaaaaaaa', source_singer_names: ['旧名'] },
    { id: 'collab', video_url: 'bbbbbbbbbbb', source_singer_names: ['旧名', '相手'] },
    { id: 'duplicate', video_url: 'bbbbbbbbbbb', source_singer_names: ['旧名', '相手'] },
    { id: 'unit', video_url: 'ccccccccccc', source_singer_names: ['ユニット'] },
  ];
  assert.deepEqual(selectSingerSongs(songs, ['新名', '旧名'], 'newest', 'solo').map(song => song.id), ['solo']);
  assert.deepEqual(selectSingerSongs(songs, ['新名', '旧名'], 'newest', 'collab').map(song => song.id), ['collab']);
  assert.deepEqual(selectSingerSongs(songs, ['新名', '旧名'], 'newest', 'all').map(song => song.id),
    ['collab', 'solo', 'unit']);
});

test('app-first-seen order excludes unknown dates and differs from publication order', () => {
  const songs = [
    { id: 'old-upload-new-arrival', video_url: 'aaaaaaaaaaa', published_at: '2020-01-01', first_seen_at: '2026-09-22T15:00:00Z' },
    { id: 'new-upload-old-arrival', video_url: 'bbbbbbbbbbb', published_at: '2026-01-01', first_seen_at: '2026-09-20T00:00:00Z' },
    { id: 'unknown-arrival', video_url: 'ccccccccccc', published_at: '2026-09-01' },
    { id: 'bad-arrival', video_url: 'ddddddddddd', first_seen_at: 'not-a-date' },
  ];
  assert.deepEqual(selectSingerSongs(songs, [], 'newest', 'all').map(song => song.id),
    ['unknown-arrival', 'new-upload-old-arrival', 'old-upload-new-arrival', 'bad-arrival']);
  assert.deepEqual(selectSingerSongs(songs, [], 'added', 'all').map(song => song.id),
    ['old-upload-new-arrival', 'new-upload-old-arrival']);
  assert.equal(formatFirstSeenAt(songs[0].first_seen_at), '2026/9/23');
  assert.equal(formatFirstSeenAt(songs[3].first_seen_at), null);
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

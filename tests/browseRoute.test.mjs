import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const url = moduleUrl(new URL('../src/state/browseRoute.ts', import.meta.url));
const { parseBrowseRoute, formatBrowseRoute, formatSingerHash, formatEditorialHash,
  formatVideoMomentHash } = await import(url);

test('browse route round-trips Japanese filters and selected video', () => {
  const route = {
    kind: 'browse', group: 'artists', query: '初音ミク', tag: 'にじさんじ',
    artist: 'カンザキイオリ', categoryId: 'cat_song_id:original-a', videoId: 'abcdefghijk',
  };
  assert.deepEqual(parseBrowseRoute(formatBrowseRoute(route)), route);
});

test('direct links parse without executing unknown or malformed routes', () => {
  assert.equal(parseBrowseRoute(formatBrowseRoute({
    kind: 'browse', group: 'songs', query: '', tag: '', artist: '', unseen: true,
  }))?.unseen, true);
  assert.deepEqual(parseBrowseRoute('#/video/abcdefghijk')?.videoId, 'abcdefghijk');
  assert.deepEqual(parseBrowseRoute('#/song/id%3Aoriginal-a')?.originalKey, 'id:original-a');
  assert.deepEqual(parseBrowseRoute('#/song?key=id%3Aoriginal-a&video=abcdefghijk')?.originalKey, 'id:original-a');
  assert.deepEqual(parseBrowseRoute('#/singer/singer-123456789abc')?.singerId, 'singer-123456789abc');
  assert.equal(formatSingerHash('singer-123456789abc'), '#/singer/singer-123456789abc');
  assert.equal(parseBrowseRoute(formatSingerHash('花譜'))?.singerId, '花譜');
  assert.equal(formatEditorialHash('first-collection'), '#/editorial/first-collection');
  assert.equal(parseBrowseRoute('#/editorial/first-collection')?.editorialId, 'first-collection');
  assert.equal(formatEditorialHash('../private'), null);
  assert.equal(parseBrowseRoute('#/editorial/%2E%2E%2Fprivate'), null);
  assert.equal(formatSingerHash(''), null);
  assert.equal(parseBrowseRoute('#/video/not-an-id'), null);
  assert.equal(parseBrowseRoute('#/missing/anything'), null);
  assert.equal(parseBrowseRoute('#/video/abcdefghijk?t=83')?.startSeconds, 83);
  assert.equal(parseBrowseRoute('#/video/abcdefghijk?t=NaN'), null);
  assert.equal(parseBrowseRoute('#/browse?video=missing'), null);
  assert.equal(parseBrowseRoute('#/song/id%3Aoriginal-a?video=missing'), null);
  assert.equal(parseBrowseRoute('#/song?key=id%3Aoriginal-a&video=missing'), null);
  assert.equal(formatVideoMomentHash('abcdefghijk', 83), '#/video/abcdefghijk?t=83');
  assert.equal(formatVideoMomentHash('abcdefghijk', -1), null);
});

test('verified listening tag filters round-trip without accepting malformed IDs', () => {
  const route = { kind: 'browse', group: 'songs', query: '', tag: '', artist: '',
    listeningTags: ['voice-clear', 'mood-night'] };
  assert.deepEqual(parseBrowseRoute(formatBrowseRoute(route)), route);
  assert.equal(parseBrowseRoute('#/browse?lt=../../bad'), null);
});

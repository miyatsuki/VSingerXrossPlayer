import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { formatSharedCollectionHash, parseSharedCollectionHash } = await import(
  moduleUrl(new URL('../src/state/sharedCollection.ts', import.meta.url)));

test('shared collection URL keeps Japanese title, duplicates, order and moments', () => {
  const hash = formatSharedCollectionHash({ name: '雨の日に聴く', entries: [
    { entryId: 'one', videoId: 'aaaaaaaaaaa', startSeconds: 0, endSeconds: 12 },
    { entryId: 'two', videoId: 'aaaaaaaaaaa', startSeconds: 45 },
  ] });
  assert.deepEqual(parseSharedCollectionHash(hash), { name: '雨の日に聴く', entries: [
    { videoId: 'aaaaaaaaaaa', startSeconds: 0, endSeconds: 12 },
    { videoId: 'aaaaaaaaaaa', startSeconds: 45 },
  ] });
  assert.equal(hash.includes('entryId'), false);
});

test('shared collection URL rejects invalid IDs, times and payloads', () => {
  assert.throws(() => formatSharedCollectionHash({ name: '空', entries: [] }));
  assert.throws(() => formatSharedCollectionHash({ name: '不正', entries: [
    { entryId: 'x', videoId: 'invalid' },
  ] }));
  assert.throws(() => formatSharedCollectionHash({ name: '不正', entries: [
    { entryId: 'x', videoId: 'aaaaaaaaaaa', startSeconds: 20, endSeconds: 10 },
  ] }));
  assert.throws(() => formatSharedCollectionHash({ name: '多すぎ', entries: Array.from({ length: 21 }, (_, i) => ({
    entryId: String(i), videoId: 'aaaaaaaaaaa',
  })) }));
  assert.equal(parseSharedCollectionHash('#/collection/%%%'), null);
  assert.equal(parseSharedCollectionHash('#/collection/' + 'A'.repeat(6001)), null);
  assert.equal(parseSharedCollectionHash('#/collection/e30'), null);
});

test('HTML-looking titles remain data in a shared collection payload', () => {
  const name = '<b>雨の日に聴く</b>';
  const hash = formatSharedCollectionHash({ name, entries: [
    { entryId: 'one', videoId: 'aaaaaaaaaaa' },
  ] });
  assert.equal(parseSharedCollectionHash(hash)?.name, name);
});

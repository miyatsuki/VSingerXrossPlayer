import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { parseEditorialCollections } = await import(moduleUrl(new URL('../src/domain/editorialCollections.ts', import.meta.url)));
const refs = {
  videoIds: new Set(['aaaaaaaaaaa', 'bbbbbbbbbbb']),
  singerIds: new Set(['singer-a']),
  originalSongIds: new Set(['original-a']),
  durations: new Map([['aaaaaaaaaaa', 100]]),
};
const published = {
  schemaVersion: 1, id: 'first-collection', title: '入門3曲', description: '実際に聴いて選んだ紹介',
  theme: '入門', status: 'published', publishedAt: '2026-09-23T00:00:00Z',
  updatedAt: '2026-09-23T00:00:00Z', singerId: 'singer-a', originalSongId: 'original-a',
  items: [{ videoId: 'aaaaaaaaaaa', introduction: 'この歌唱の紹介',
    reviewedAt: '2026-09-23T00:00:00Z', moment: { startSeconds: 30, endSeconds: 50, label: '聴きどころ' } }],
};

test('published editorial collections require reviewed, existing songs and valid moments', () => {
  assert.equal(parseEditorialCollections([published], refs).length, 1);
  assert.throws(() => parseEditorialCollections([published, published], refs));
  assert.throws(() => parseEditorialCollections([{ ...published, singerId: 'missing' }], refs));
  assert.throws(() => parseEditorialCollections([{ ...published, originalSongId: 'missing' }], refs));
  assert.throws(() => parseEditorialCollections([{ ...published, items: [{ ...published.items[0], videoId: 'ccccccccccc' }] }], refs));
  assert.throws(() => parseEditorialCollections([{ ...published, items: [{ ...published.items[0], reviewedAt: undefined }] }], refs));
  assert.throws(() => parseEditorialCollections([{ ...published, items: [{ ...published.items[0],
    moment: { startSeconds: 99, endSeconds: 101, label: '尺外' } }] }], refs));
  assert.throws(() => parseEditorialCollections([{ ...published, items: [published.items[0], published.items[0]] }], refs));
});

test('drafts stay valid without public copy and runtime can retain unavailable references', () => {
  const draft = { ...published, status: 'draft', description: '', publishedAt: undefined,
    items: [{ videoId: 'aaaaaaaaaaa', introduction: '' }] };
  assert.equal(parseEditorialCollections([draft], refs).length, 1);
  const retired = { ...published, items: [{ ...published.items[0], videoId: 'ccccccccccc' }] };
  assert.equal(parseEditorialCollections([retired], refs, false).length, 1);
});

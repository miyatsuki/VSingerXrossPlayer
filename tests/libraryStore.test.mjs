import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { LibraryStore, libraryKey, parseLibrary } = await import(moduleUrl(new URL('../src/storage/libraryStore.ts', import.meta.url)));

test('favorites and watch later persist independently and notify subscribers', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const store = new LibraryStore(storage);
  let changes = 0;
  store.subscribe(() => changes++);
  const ref = { kind: 'video', id: 'aaaaaaaaaaa' };
  assert.equal(store.toggleFavorite(ref), true);
  assert.equal(store.toggleWatchLater(ref.id), true);
  assert.equal(store.isFavorite(ref), true);
  assert.equal(store.isWatchLater(ref.id), true);
  const restored = new LibraryStore(storage);
  assert.equal(restored.isFavorite(ref), true);
  assert.equal(restored.toggleFavorite(ref), false);
  assert.equal(restored.isWatchLater(ref.id), true);
  assert.equal(changes, 2);
  store.destroy();
  restored.destroy();
});

test('corrupt and unknown schemas are rejected without overwriting storage', () => {
  assert.throws(() => parseLibrary('{'), SyntaxError);
  assert.throws(() => parseLibrary(JSON.stringify({ schemaVersion: 2, favorites: [], watchLater: [] })));
  const values = new Map([[libraryKey, '{broken']]);
  const store = new LibraryStore({ getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) });
  assert.throws(() => store.toggleWatchLater('aaaaaaaaaaa'));
  assert.equal(values.get(libraryKey), '{broken');
  store.destroy();
});

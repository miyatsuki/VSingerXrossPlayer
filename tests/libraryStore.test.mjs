import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { LibraryStore, emptyLibrary, libraryImportNotice, libraryKey, maxLibraryFileBytes, parseLibrary, storageUnavailableMessage } = await import(moduleUrl(new URL('../src/storage/libraryStore.ts', import.meta.url)));

test('blocked storage never reports a save that disappears on reload', () => {
  const denied = {
    getItem: () => { throw new DOMException('blocked', 'SecurityError'); },
    setItem: () => { throw new DOMException('blocked', 'SecurityError'); },
  };
  const store = new LibraryStore(denied);
  assert.equal(store.isPersistent(), false);
  assert.deepEqual(store.read(), emptyLibrary());
  assert.throws(() => store.toggleFavorite({ kind: 'video', id: 'aaaaaaaaaaa' }),
    error => error.message === storageUnavailableMessage);
  assert.equal(store.isFavorite({ kind: 'video', id: 'aaaaaaaaaaa' }), false);
  store.destroy();
});

test('write-only storage denial gives a clear save error while preserving readable data', () => {
  const store = new LibraryStore({
    getItem: () => null,
    setItem: () => { throw new DOMException('blocked', 'SecurityError'); },
  });
  assert.equal(store.isPersistent(), true);
  assert.throws(() => store.toggleFavorite({ kind: 'video', id: 'aaaaaaaaaaa' }),
    error => error.message === storageUnavailableMessage);
  store.destroy();
});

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

test('favorite action observers run only after successful local writes', () => {
  const values = new Map();
  let failWrites = false;
  const store = new LibraryStore({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      if (failWrites) throw new Error('容量不足');
      values.set(key, value);
    },
  });
  const actions = [];
  store.subscribeAction(action => actions.push(action));
  const ref = { kind: 'video', id: 'aaaaaaaaaaa' };
  store.toggleFavorite(ref);
  failWrites = true;
  assert.throws(() => store.toggleFavorite(ref), /容量不足/);
  assert.deepEqual(actions, [{ type: 'favorite', ref, saved: true }]);
  assert.equal(store.isFavorite(ref), true);
  store.destroy();
});

test('separate tabs retain different favorites and observe the latest removal', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const first = new LibraryStore(storage);
  const second = new LibraryStore(storage);
  const a = { kind: 'video', id: 'aaaaaaaaaaa' };
  const b = { kind: 'video', id: 'bbbbbbbbbbb' };
  first.toggleFavorite(a);
  second.toggleFavorite(b);
  assert.deepEqual(first.read().favorites.map(item => item.ref.id), [a.id, b.id]);
  first.toggleFavorite(a);
  assert.deepEqual(second.read().favorites.map(item => item.ref.id), [b.id]);
  second.toggleFavorite(b);
  assert.deepEqual(first.read().favorites, []);
  first.destroy(); second.destroy();
});

test('same-title originals keep separate stable favorite IDs across reloads', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const store = new LibraryStore(storage);
  const first = { kind: 'song', id: 'original_first' };
  const second = { kind: 'song', id: 'original_second' };
  store.toggleFavorite(first);
  store.toggleFavorite(second);
  const restored = new LibraryStore(storage);
  assert.equal(restored.isFavorite(first), true);
  assert.equal(restored.isFavorite(second), true);
  store.toggleFavorite(first);
  assert.equal(restored.isFavorite(first), false);
  assert.equal(restored.isFavorite(second), true);
  store.destroy(); restored.destroy();
});

test('corrupt and unknown schemas are rejected without overwriting storage', () => {
  assert.throws(() => parseLibrary('{'), /元データを退避/);
  assert.throws(() => parseLibrary(JSON.stringify({ schemaVersion: 2, favorites: [], watchLater: [] })));
  const values = new Map([[libraryKey, '{broken']]);
  const store = new LibraryStore({ getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) });
  assert.throws(() => store.toggleWatchLater('aaaaaaaaaaa'));
  assert.equal(values.get(libraryKey), '{broken');
  assert.equal(store.rawJson(), '{broken');
  store.destroy();
});

test('history starts on playback, marks viewed after thirty seconds, and respects recording setting', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const store = new LibraryStore(storage);
  store.recordProgress('aaaaaaaaaaa', 0, 0);
  assert.equal(store.read().history[0].viewed, false);
  store.recordProgress('aaaaaaaaaaa', 12, 12);
  store.recordProgress('aaaaaaaaaaa', 18, 30);
  assert.equal(store.read().history[0].viewed, true);
  assert.equal(store.read().history[0].playedSeconds, 30);
  store.setViewed('aaaaaaaaaaa', false);
  store.recordProgress('aaaaaaaaaaa', 5, 35);
  assert.equal(store.read().history[0].viewed, false);
  store.setViewed('aaaaaaaaaaa', true);
  assert.equal(store.read().history[0].viewed, true);
  store.setRecordHistory(false);
  store.recordProgress('aaaaaaaaaaa', 10, 40);
  assert.equal(store.read().history[0].playedSeconds, 35);
  store.removeHistory('aaaaaaaaaaa');
  assert.equal(store.read().history.length, 0);
  store.destroy();
});

test('short videos become viewed after half their duration, while unknown length uses thirty seconds', () => {
  const values = new Map();
  const store = new LibraryStore({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
  store.recordProgress('aaaaaaaaaaa', 9, 9, 20);
  assert.equal(store.read().history[0].viewed, false);
  store.recordProgress('aaaaaaaaaaa', 1, 10, 20);
  assert.equal(store.read().history[0].viewed, true);
  store.recordProgress('aaaaaaaaaaa', 0, 10, 0);
  assert.equal(store.read().history[0].viewed, true);
  store.setViewed('aaaaaaaaaaa', false);
  store.recordProgress('aaaaaaaaaaa', 5, 15, 20);
  assert.equal(store.read().history[0].viewed, false);

  store.recordProgress('bbbbbbbbbbb', 20, 20, 0);
  assert.equal(store.read().history.find(item => item.videoId === 'bbbbbbbbbbb').viewed, false);
  store.recordProgress('bbbbbbbbbbb', 10, 30, Number.POSITIVE_INFINITY);
  assert.equal(store.read().history.find(item => item.videoId === 'bbbbbbbbbbb').viewed, true);
  store.destroy();
});

test('the earlier v1 save without history remains readable', () => {
  const oldSave = {
    schemaVersion: 1, updatedAt: new Date().toISOString(), favorites: [], watchLater: [],
  };
  const parsed = parseLibrary(JSON.stringify(oldSave));
  assert.deepEqual(parsed.history, []);
  assert.equal(parsed.recordHistory, true);
  assert.deepEqual(parsed.moments, []);
  assert.deepEqual(parsed.collections, []);
  assert.match(libraryImportNotice(JSON.stringify(oldSave)), /以前の保存形式.*再生履歴.*好きな瞬間.*選曲集.*履歴の記録設定/);
  assert.equal(libraryImportNotice(JSON.stringify(emptyLibrary())), null);
});

test('old singer names migrate without losing removed videos or duplicating favorites', () => {
  const now = new Date().toISOString();
  const original = {
    schemaVersion: 1, updatedAt: now,
    favorites: [
      { ref: { kind: 'singer', id: '旧名' }, savedAt: now },
      { ref: { kind: 'singer', id: 'singer-123456789abc' }, savedAt: now },
      { ref: { kind: 'video', id: 'aaaaaaaaaaa' }, savedAt: now },
    ],
    watchLater: [{ videoId: 'aaaaaaaaaaa', savedAt: now }],
  };
  const values = new Map([[libraryKey, JSON.stringify(original)]]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const store = new LibraryStore(storage);
  assert.equal(store.remapSingerFavorites(ref => ref === '旧名' ? 'singer-123456789abc' : ref), true);
  assert.equal(store.read().favorites.filter(item => item.ref.kind === 'singer').length, 1);
  assert.equal(store.isFavorite({ kind: 'singer', id: 'singer-123456789abc' }), true);
  assert.equal(store.isFavorite({ kind: 'video', id: 'aaaaaaaaaaa' }), true);
  assert.equal(store.isWatchLater('aaaaaaaaaaa'), true);
  assert.equal(store.remapSingerFavorites(ref => ref), false);
  store.destroy();
});

test('explicit original key migration preserves removed videos and deduplicates favorites', () => {
  const now = new Date().toISOString();
  const values = new Map([[libraryKey, JSON.stringify({
    schemaVersion: 1, updatedAt: now,
    favorites: [
      { ref: { kind: 'song', id: 'pair:["same","old artist"]' }, savedAt: now },
      { ref: { kind: 'song', id: 'id:stable' }, savedAt: now },
      { ref: { kind: 'video', id: 'aaaaaaaaaaa' }, savedAt: now },
    ],
    watchLater: [{ videoId: 'aaaaaaaaaaa', savedAt: now }],
  })]]);
  const store = new LibraryStore({ getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value) });
  assert.equal(store.remapSongFavorites(ref => ref.startsWith('pair:') ? 'id:stable' : ref), true);
  assert.deepEqual(store.read().favorites.filter(item => item.ref.kind === 'song')
    .map(item => item.ref.id), ['id:stable']);
  assert.equal(store.isFavorite({ kind: 'video', id: 'aaaaaaaaaaa' }), true);
  assert.equal(store.isWatchLater('aaaaaaaaaaa'), true);
  assert.equal(store.remapSongFavorites(ref => ref), false);
  store.destroy();
});

test('storage write denial leaves a legacy save intact for recovery', () => {
  const raw = JSON.stringify({ schemaVersion: 1, updatedAt: new Date().toISOString(),
    favorites: [], watchLater: [] });
  const storage = { getItem: () => raw, setItem: () => { throw new Error('保存禁止'); } };
  const store = new LibraryStore(storage);
  assert.throws(() => store.toggleWatchLater('aaaaaaaaaaa'), /保存禁止/);
  assert.equal(store.rawJson(), raw);
  assert.deepEqual(store.read().watchLater, []);
  store.destroy();
});

test('moments validate time range and keep private notes out of share links', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const store = new LibraryStore(storage);
  const input = { videoId: 'aaaaaaaaaaa', startSeconds: 83, endSeconds: 95,
    label: 'ラスサビ', note: '個人メモ' };
  const moment = store.saveMoment(input);
  assert.equal(store.read().moments[0].id, moment.id);
  const edited = store.updateMoment(moment.id, {
    startSeconds: 90, endSeconds: 108, label: '伸ばし', note: '後半の声',
  });
  assert.equal(edited.id, moment.id);
  assert.equal(store.read().moments[0].startSeconds, 90);
  assert.throws(() => store.updateMoment(moment.id, {
    startSeconds: 110, endSeconds: 108, label: '不正', note: '',
  }));
  assert.equal(store.read().moments[0].startSeconds, 90);
  assert.throws(() => store.saveMoment({ ...input, endSeconds: 80 }));
  assert.equal(store.read().moments.length, 1);
  store.removeMoment(moment.id);
  assert.equal(store.read().moments.length, 0);
  store.destroy();
});

test('multiple moments on one video keep zero seconds and HTML-looking notes as plain data', () => {
  const values = new Map();
  const store = new LibraryStore({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
  const note = '<img src=x onerror=alert(1)>';
  const first = store.saveMoment({ videoId: 'aaaaaaaaaaa', startSeconds: 0,
    endSeconds: 5, label: '冒頭', note });
  const second = store.saveMoment({ videoId: 'aaaaaaaaaaa', startSeconds: 119,
    endSeconds: 120, label: '終端直前', note: '' });
  assert.notEqual(first.id, second.id);
  assert.deepEqual(store.read().moments.map(item => item.startSeconds), [119, 0]);
  assert.equal(store.read().moments[1].note, note);
  assert.equal(store.exportJson().includes(note), true);
  store.destroy();
});

test('saved collections preserve order and duplicate video moments, and reject invalid entries', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const store = new LibraryStore(storage);
  const entries = [
    { entryId: 'first', videoId: 'aaaaaaaaaaa', startSeconds: 10 },
    { entryId: 'second', videoId: 'aaaaaaaaaaa', startSeconds: 30, endSeconds: 42 },
  ];
  const saved = store.saveCollection('推しの2曲', entries);
  assert.deepEqual(store.read().collections[0].entries.map(entry => entry.startSeconds), [10, 30]);
  const restored = new LibraryStore(storage);
  assert.equal(restored.read().collections[0].id, saved.id);
  const updated = store.updateCollection(saved.id, '順番変更', entries.slice().reverse(), '聴き比べのメモ');
  assert.equal(updated.id, saved.id);
  assert.equal(restored.read().collections[0].name, '順番変更');
  assert.equal(restored.read().collections[0].description, '聴き比べのメモ');
  assert.deepEqual(restored.read().collections[0].entries.map(entry => entry.startSeconds), [30, 10]);
  store.updateCollection(saved.id, 'さらに変更', entries);
  assert.equal(restored.read().collections[0].description, '聴き比べのメモ');
  assert.throws(() => store.updateCollection(saved.id, '不正', entries, 'x'.repeat(501)));
  assert.equal(restored.read().collections[0].description, '聴き比べのメモ');
  assert.throws(() => store.updateCollection(saved.id, '', entries));
  assert.equal(restored.read().collections[0].name, 'さらに変更');
  assert.throws(() => store.saveCollection('bad', [{ ...entries[0], videoId: 'invalid' }]));
  assert.throws(() => store.saveCollection('bad', [{ ...entries[0], endSeconds: 5 }]));
  store.removeCollection(saved.id);
  assert.equal(store.read().collections.length, 0);
  store.destroy(); restored.destroy();
});

test('collection detail edits retain newer queue changes and storage failures keep the previous save', () => {
  const values = new Map();
  let failWrites = false;
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { if (failWrites) throw new Error('容量不足'); values.set(key, value); },
  };
  const first = new LibraryStore(storage);
  const second = new LibraryStore(storage);
  const a = { entryId: 'a', videoId: 'aaaaaaaaaaa' };
  const b = { entryId: 'b', videoId: 'bbbbbbbbbbb' };
  const saved = first.saveCollection('初期名', [a]);
  second.updateCollection(saved.id, '初期名', [a, b]);
  first.updateCollectionDetails(saved.id, '新しい名前', '説明');
  assert.deepEqual(second.read().collections[0].entries.map(entry => entry.videoId), [a.videoId, b.videoId]);
  assert.equal(second.read().collections[0].description, '説明');
  const beforeFailure = values.get(libraryKey);
  failWrites = true;
  assert.throws(() => first.updateCollectionDetails(saved.id, '保存失敗', '説明'), /容量不足/);
  assert.equal(values.get(libraryKey), beforeFailure);
  first.destroy(); second.destroy();
});

test('quota errors explain recovery and a failed write preserves the previous library', () => {
  const values = new Map();
  let full = false;
  const store = new LibraryStore({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      if (full) throw new DOMException('Storage full', 'QuotaExceededError');
      values.set(key, value);
    },
  });
  store.toggleFavorite({ kind: 'video', id: 'aaaaaaaaaaa' });
  const before = values.get(libraryKey);
  full = true;
  assert.throws(() => store.toggleWatchLater('bbbbbbbbbbb'), /JSONを書き出し.*整理/);
  assert.equal(values.get(libraryKey), before);
  store.destroy();
});

test('a local mutation cannot write more items than the import limits', () => {
  const now = new Date().toISOString();
  const data = {
    schemaVersion: 1, updatedAt: now, favorites: Array.from({ length: 5000 }, (_, index) => ({
      ref: { kind: 'singer', id: `singer-${index}` }, savedAt: now,
    })), watchLater: [], history: [], recordHistory: true, moments: [], collections: [],
  };
  const values = new Map([[libraryKey, JSON.stringify(data)]]);
  const store = new LibraryStore({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
  const before = values.get(libraryKey);
  assert.throws(() => store.toggleFavorite({ kind: 'singer', id: 'singer-extra' }), /件数が多すぎ/);
  assert.equal(values.get(libraryKey), before);
  store.destroy();
});

test('JSON export and import replace the library only after validation', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const store = new LibraryStore(storage);
  store.toggleFavorite({ kind: 'video', id: 'aaaaaaaaaaa' });
  store.saveCollection('聴き比べ', [{ entryId: 'first', videoId: 'aaaaaaaaaaa' }]);
  const exported = store.exportJson();
  store.toggleWatchLater('bbbbbbbbbbb');
  assert.throws(() => store.replaceFromJson('{bad'));
  assert.equal(store.read().watchLater.length, 1);
  const importData = { ...JSON.parse(exported), untrustedExtra: 'discard me' };
  store.replaceFromJson(JSON.stringify(importData));
  assert.equal(store.read().watchLater.length, 0);
  assert.deepEqual(store.read().collections[0].entries.map(item => item.videoId), ['aaaaaaaaaaa']);
  assert.equal('untrustedExtra' in JSON.parse(values.get(libraryKey)), false);
  assert.throws(() => parseLibrary(' '.repeat(maxLibraryFileBytes + 1)), /2MB/);
  store.replaceFromJson(exported);
  assert.equal(store.read().favorites.length, 1);
  store.destroy();
});

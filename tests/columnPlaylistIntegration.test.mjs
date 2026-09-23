import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const queueUrl = moduleUrl(new URL('../src/player/PlaybackQueue.ts', import.meta.url));
const playerUrl = moduleUrl(new URL('../src/player/YouTubePlayer.ts', import.meta.url));
const saveUrl = moduleUrl(new URL('../src/utils/youtubePlaylist.ts', import.meta.url));
const libraryUrl = moduleUrl(new URL('../src/storage/libraryStore.ts', import.meta.url));
const momentUrl = moduleUrl(new URL('../src/utils/momentRange.ts', import.meta.url));
const panelUrl = moduleUrl(new URL('../src/d3/ColumnPlaylist.ts', import.meta.url), {
  '../player/PlaybackQueue': queueUrl,
  '../player/YouTubePlayer': playerUrl,
  '../utils/youtubePlaylist': saveUrl,
  '../storage/libraryStore': libraryUrl,
  '../utils/momentRange': momentUrl,
});
const { ColumnPlaylist, columnVideoIds } = await import(panelUrl);
const { LibraryStore } = await import(libraryUrl);

const ids = ['AAAAAAAAAAA', 'BBBBBBBBBBB', 'CCCCCCCCCCC'];
const songs = ids.map((id, index) => ({ id, video_url: id, title: `Song ${index + 1}`, singer_name: 'Singer' }));
const category = { id: 'test', title: 'Test', type: 'songs', items: songs };

test('a singer column queues a shared upload only once even if it has multiple matching credits', () => {
  assert.deepEqual(columnVideoIds({ ...category, items: [songs[0], { ...songs[0], singer_name: 'Partner' }, songs[1]] }),
    [ids[0], ids[1]]);
});

class Element {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.hidden = false;
    this.disabled = false;
    this.textContent = '';
    this.value = '';
  }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren(...children) { this.children = [...children]; }
  setAttribute(name, value) { this[name] = value; }
  querySelector(selector) { return this.find(node => node.tagName === selector); }
  find(predicate) {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const found = child instanceof Element ? child.find(predicate) : null;
      if (found) return found;
    }
    return null;
  }
  focus() {}
  remove() {}
}

function fixture() {
  const previous = { window: globalThis.window, document: globalThis.document,
    performance: globalThis.performance };
  const players = [];
  const loads = [];
  const intervals = new Map();
  let timerId = 0;
  let timeMs = 0;
  class FakePlayer {
    constructor(_mount, options) {
      this.events = options.events;
      this.videoId = undefined;
      this.position = 0;
      this.duration = 120;
      this.pauseCount = 0;
      players.push(this);
    }
    cueVideoById(options) { this.videoId = options.videoId; this.position = options.startSeconds || 0; }
    loadVideoById(options) { this.videoId = options.videoId; this.position = options.startSeconds || 0; loads.push(options.videoId); }
    getVideoData() { return { video_id: this.videoId }; }
    getCurrentTime() { return this.position; }
    getDuration() { return this.duration; }
    pauseVideo() { this.pauseCount++; }
    playVideo() {}
    stopVideo() {}
    seekTo(seconds) { this.position = seconds; }
    destroy() {}
  }
  globalThis.window = {
    YT: { Player: FakePlayer }, location: { origin: 'http://localhost' },
    addEventListener() {}, removeEventListener() {},
    setTimeout() { return ++timerId; }, clearTimeout() {},
    setInterval(callback, ms) { const id = ++timerId; intervals.set(id, { callback, ms }); return id; },
    clearInterval(id) { intervals.delete(id); },
  };
  globalThis.document = {
    createElement: tag => new Element(tag),
    addEventListener() {}, removeEventListener() {},
  };
  globalThis.performance = { now: () => timeMs };
  const values = new Map();
  const library = new LibraryStore({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
  const root = new Element('div');
  const panel = new ColumnPlaylist(root, () => {}, undefined, library);
  const button = label => root.find(node => node.tagName === 'button' && node.textContent === label);
  return {
    panel, root, library, players, loads, button,
    status: () => root.find(node => node.tagName === 'p' && node.className === 'column-playlist-count').textContent,
    advance: (seconds, intervalMs) => {
      timeMs += seconds * 1000;
      for (const { callback, ms } of [...intervals.values()]) {
        if (intervalMs === undefined || ms === intervalMs) callback();
      }
    },
    activeIntervals: () => [...intervals.values()].map(({ ms }) => ms),
    restore: () => {
      panel.destroy(); library.destroy();
      globalThis.window = previous.window;
      globalThis.document = previous.document;
      globalThis.performance = previous.performance;
    },
  };
}

const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };

test('rapid next requests load the final queued video and all embed errors stop playback', async () => {
  const app = fixture();
  try {
    app.panel.show(category, ids);
    await flush();
    app.players[0].events.onReady();
    await flush();
    app.button('次へ').onclick();
    app.button('次へ').onclick();
    await flush();
    assert.equal(app.players[0].videoId, ids[2]);
    app.players[0].events.onStateChange({ data: 1 });
    assert.match(app.status(), /3\/3本/);

    app.panel.show(category, ids.slice(0, 2));
    await flush();
    app.players[0].events.onError({ data: 150 });
    await flush();
    assert.equal(app.players[0].videoId, ids[1]);
    app.players[0].events.onError({ data: 150 });
    await flush();
    assert.match(app.status(), /再生できる動画がありません/);
  } finally { app.restore(); }
});

test('manual next wraps from the last queued video when repeat all is on', async () => {
  const app = fixture();
  try {
    app.panel.show(category, ids);
    await flush();
    app.players[0].events.onReady();
    await flush();
    app.button('リピート: オフ').onclick();
    app.button('次へ').onclick();
    app.button('次へ').onclick();
    await flush();
    assert.equal(app.players[0].videoId, ids[2]);
    assert.equal(app.button('次へ').disabled, false);
    app.button('次へ').onclick();
    await flush();
    assert.equal(app.players[0].videoId, ids[0]);
  } finally { app.restore(); }
});

test('manual next restarts the only video when repeat all is on', async () => {
  const app = fixture();
  try {
    app.panel.show(category, [ids[0]]);
    await flush();
    app.players[0].events.onReady();
    await flush();
    assert.equal(app.button('次へ（キューに次の曲なし）').disabled, true);
    app.button('リピート: オフ').onclick();
    assert.equal(app.button('次へ').disabled, false);
    app.button('次へ').onclick();
    await flush();
    assert.deepEqual(app.loads, [ids[0]]);
    app.players[0].position = 80;
    app.button('次へ').onclick();
    await flush();
    assert.deepEqual(app.loads, [ids[0], ids[0]]);
    assert.equal(app.players[0].position, 0);
  } finally { app.restore(); }
});

test('edited collection keeps playback order after export and import', async () => {
  const app = fixture();
  try {
    const saved = app.library.saveCollection('最初の曲順', [
      { entryId: 'first', videoId: ids[0] },
      { entryId: 'second', videoId: ids[1], startSeconds: 12 },
    ]);
    app.library.updateCollection(saved.id, '変更した曲順', [
      { entryId: 'second', videoId: ids[1], startSeconds: 12 },
      { entryId: 'first', videoId: ids[0] },
    ]);
    const exported = app.library.exportJson();
    app.library.removeCollection(saved.id);
    app.library.replaceFromJson(exported);
    const restored = app.library.read().collections[0];
    app.panel.showCollection(restored, songs);
    assert.equal(app.button('この選曲集を上書き保存').hidden, false);
    await flush();
    app.players[0].events.onReady();
    await flush();
    assert.equal(app.players[0].videoId, ids[1]);
    assert.equal(app.players[0].position, 12);
    app.button('次へ').onclick();
    await flush();
    assert.equal(app.players[0].videoId, ids[0]);
  } finally { app.restore(); }
});

test('an unsaved shared queue cannot offer overwrite until it is saved locally', async () => {
  const app = fixture();
  try {
    const temporary = { id: 'not-in-library', name: '共有確認', entries: [
      { entryId: 'first', videoId: ids[0], startSeconds: 2 },
      { entryId: 'second', videoId: ids[1], startSeconds: 3 },
    ] };
    app.panel.showCollection(temporary, songs, 'browse', false);
    assert.equal(app.button('この選曲集を上書き保存').hidden, true);
    assert.equal(app.library.read().collections.length, 0);
    app.button('このキューを選曲集に保存').onclick();
    assert.equal(app.button('この選曲集を上書き保存').hidden, false);
    assert.equal(app.library.read().collections.length, 1);
  } finally { app.restore(); }
});

test('player duration makes a short video viewed after half its played time', async () => {
  const app = fixture();
  try {
    app.panel.show(category, [ids[0]]);
    await flush();
    app.players[0].duration = 20;
    app.players[0].events.onReady();
    await flush();
    app.players[0].events.onStateChange({ data: 1 });
    app.players[0].position = 9;
    app.advance(9, 5000);
    assert.equal(app.library.read().history[0].viewed, false);
    app.players[0].position = 10;
    app.advance(1, 5000);
    assert.equal(app.library.read().history[0].viewed, true);
  } finally { app.restore(); }
});

test('moment playback records real progress and pauses at the saved end', async () => {
  const app = fixture();
  try {
    app.panel.show(category, [ids[0]], 10, 20);
    await flush();
    app.players[0].events.onReady();
    await flush();
    assert.equal(app.library.read().history.length, 0);
    assert.equal(app.players[0].position, 10);
    app.players[0].events.onStateChange({ data: 1 });
    assert.equal(app.library.read().history.length, 1);
    app.players[0].position = 16;
    app.advance(6);
    assert.equal(app.library.read().history[0].playedSeconds, 6);
    app.players[0].position = 20;
    app.advance(4);
    assert.equal(app.players[0].pauseCount, 1);
    assert.equal(app.library.read().history[0].playedSeconds, 10);
    assert.match(app.status(), /保存した区間の終わり/);
  } finally { app.restore(); }
});

test('a saved moment stops at its end without waiting for the five-second history sample', async () => {
  const app = fixture();
  try {
    app.panel.show(category, [ids[0]], 0, 2);
    await flush();
    app.players[0].events.onReady();
    await flush();
    app.players[0].events.onStateChange({ data: 1 });
    assert.deepEqual(app.activeIntervals().sort((a, b) => a - b), [250, 5000]);
    app.players[0].position = 2.1;
    app.advance(2.1, 250);
    assert.equal(app.players[0].pauseCount, 1);
    assert.deepEqual(app.activeIntervals(), []);
    assert.match(app.status(), /保存した区間の終わり/);
    assert.equal(app.library.read().history[0].playedSeconds, 2.1);
    app.players[0].seekTo(1);
    app.players[0].events.onStateChange({ data: 1 });
    assert.match(app.status(), /再生中/);
    app.players[0].events.onStateChange({ data: 2 });
    assert.equal(app.status(), '一時停止中');
  } finally { app.restore(); }
});

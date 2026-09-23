import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleUrl } from './loadTypeScript.mjs';

const { YouTubePlayer } = await import(moduleUrl('src/player/YouTubePlayer.ts'));
const { PlaybackQueue } = await import(moduleUrl('src/player/PlaybackQueue.ts'));

test('multi-song queue advances the YouTube adapter to the next video', async () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const calls = [];
  let instance;
  class FakePlayer {
    constructor(_element, options) { this.events = options.events; instance = this; }
    cueVideoById(options) { this.videoId = options.videoId; calls.push(['cue', options.videoId]); }
    loadVideoById(options) { this.videoId = options.videoId; calls.push(['play', options.videoId]); }
    getVideoData() { return { video_id: this.videoId }; }
    destroy() {}
  }
  globalThis.window = {
    YT: { Player: FakePlayer }, location: { origin: 'http://localhost' },
    setTimeout() { return 1; }, clearTimeout() {},
  };
  globalThis.document = { createElement: () => ({}) };
  const queue = new PlaybackQueue();
  queue.replace(['AAAAAAAAAAA', 'BBBBBBBBBBB', 'CCCCCCCCCCC']);
  const player = new YouTubePlayer({ replaceChildren() {} }, {
    onPlaying() {}, onPaused() {}, onEnded() {}, onError() {}, onAutoplayBlocked() {},
  });
  try {
    const initial = player.load(queue.current, false);
    await Promise.resolve();
    instance.events.onReady();
    await initial;
    assert.equal(queue.hasNext, true);
    await player.load(queue.next(), true);
    assert.equal(queue.current.videoId, 'BBBBBBBBBBB');
    await player.load(queue.next(), true);
    assert.equal(queue.current.videoId, 'CCCCCCCCCCC');
    assert.equal(queue.hasNext, false);
    assert.deepEqual(calls, [
      ['cue', 'AAAAAAAAAAA'], ['play', 'BBBBBBBBBBB'], ['play', 'CCCCCCCCCCC'],
    ]);
  } finally {
    player.destroy();
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
  }
});

test('ignores stale video events and retries after an unresponsive embed', async () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const timers = new Map();
  let nextTimer = 0;
  const instances = [];
  class FakePlayer {
    constructor(_element, options) {
      this.events = options.events;
      this.videoId = undefined;
      this.destroyed = false;
      this.position = 0;
      instances.push(this);
    }
    cueVideoById(options) { this.videoId = options.videoId; }
    loadVideoById(options) { this.videoId = options.videoId; }
    getVideoData() { return { video_id: this.videoId }; }
    getCurrentTime() { return this.position; }
    getDuration() { return 240; }
    seekTo(seconds) { this.position = seconds; }
    destroy() { this.destroyed = true; }
  }
  globalThis.window = {
    YT: { Player: FakePlayer },
    location: { origin: 'http://localhost' },
    setTimeout(callback) { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  globalThis.document = { createElement: () => ({}) };
  const mount = { replaceChildren() {} };
  const received = [];
  const player = new YouTubePlayer(mount, {
    onPlaying: () => received.push('playing'),
    onPaused: () => received.push('paused'),
    onEnded: () => received.push('ended'),
    onError: code => received.push(`error:${code}`),
    onAutoplayBlocked: () => received.push('autoplay-blocked'),
  });
  try {
    const first = player.load({ entryId: 'a', videoId: 'AAAAAAAAAAA' }, false);
    await Promise.resolve();
    assert.equal(instances.length, 1);
    const firstEmbed = instances[0];
    for (const callback of timers.values()) callback();
    await assert.rejects(first, /応答しません/);
    assert.equal(firstEmbed.destroyed, true);

    const retry = player.load({ entryId: 'a', videoId: 'AAAAAAAAAAA' }, false);
    await Promise.resolve();
    assert.equal(instances.length, 2);
    const secondEmbed = instances[1];
    firstEmbed.events.onReady();
    firstEmbed.events.onStateChange({ data: 1 });
    secondEmbed.events.onReady();
    await retry;
    assert.equal(secondEmbed.videoId, 'AAAAAAAAAAA');
    assert.equal(player.seekTo(42), true);
    assert.equal(secondEmbed.position, 42);
    assert.equal(player.seekTo(241), false);
    assert.equal(secondEmbed.position, 42);
    secondEmbed.events.onAutoplayBlocked();
    secondEmbed.events.onStateChange({ data: 1 });
    assert.deepEqual(received, ['autoplay-blocked', 'playing']);

    await player.load({ entryId: 'b', videoId: 'BBBBBBBBBBB' }, true);
    secondEmbed.videoId = 'AAAAAAAAAAA';
    secondEmbed.events.onStateChange({ data: 0 });
    secondEmbed.events.onError({ data: 150 });
    assert.deepEqual(received, ['autoplay-blocked', 'playing']);
    secondEmbed.videoId = 'BBBBBBBBBBB';
    secondEmbed.events.onStateChange({ data: 1 });
    secondEmbed.events.onStateChange({ data: 2 });
    secondEmbed.events.onStateChange({ data: 0 });
    assert.deepEqual(received, ['autoplay-blocked', 'playing', 'playing', 'paused', 'ended']);
  } finally {
    player.destroy();
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
  }
});

test('separates events from different moments of the same video', async () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const instances = [];
  class FakePlayer {
    constructor(_element, options) {
      this.events = options.events;
      this.videoId = undefined;
      this.destroyed = false;
      instances.push(this);
    }
    cueVideoById(options) { this.videoId = options.videoId; }
    loadVideoById(options) { this.videoId = options.videoId; this.startSeconds = options.startSeconds; }
    getVideoData() { return { video_id: this.videoId }; }
    destroy() { this.destroyed = true; }
  }
  globalThis.window = {
    YT: { Player: FakePlayer },
    location: { origin: 'http://localhost' },
    setTimeout() { return 1; },
    clearTimeout() {},
  };
  globalThis.document = { createElement: () => ({}) };
  const mount = { replaceChildren() {} };
  const received = [];
  const player = new YouTubePlayer(mount, {
    onPlaying: () => received.push('playing'),
    onPaused: () => received.push('paused'),
    onEnded: () => received.push('ended'),
    onError: code => received.push(`error:${code}`),
    onAutoplayBlocked: () => received.push('autoplay-blocked'),
  });
  try {
    const firstLoad = player.load({ entryId: 'moment-1', videoId: 'AAAAAAAAAAA', startSeconds: 10 }, true);
    await Promise.resolve();
    instances[0].events.onReady();
    await firstLoad;
    instances[0].events.onStateChange({ data: 1 });
    assert.deepEqual(received, ['playing']);

    const secondLoad = player.load({ entryId: 'moment-2', videoId: 'AAAAAAAAAAA', startSeconds: 50 }, true);
    assert.equal(instances[0].destroyed, true);
    await Promise.resolve();
    assert.equal(instances.length, 2);
    instances[0].events.onStateChange({ data: 0 });
    instances[0].events.onError({ data: 150 });
    instances[0].events.onAutoplayBlocked();
    instances[1].events.onReady();
    await secondLoad;
    assert.equal(instances[1].startSeconds, 50);
    assert.deepEqual(received, ['playing']);
    instances[1].events.onStateChange({ data: 1 });
    instances[1].events.onStateChange({ data: 0 });
    assert.deepEqual(received, ['playing', 'playing', 'ended']);

    let revision = 1;
    const thirdLoad = player.load({ entryId: 'moment-3', videoId: 'AAAAAAAAAAA', startSeconds: 70 },
      true, () => revision === 1);
    revision = 2;
    const fourthLoad = player.load({ entryId: 'moment-4', videoId: 'AAAAAAAAAAA', startSeconds: 90 },
      true, () => revision === 2);
    await Promise.resolve();
    assert.equal(instances.length, 3);
    instances[2].events.onReady();
    await Promise.all([thirdLoad, fourthLoad]);
    assert.equal(instances[2].startSeconds, 90);
    instances[1].events.onStateChange({ data: 1 });
    assert.deepEqual(received, ['playing', 'playing', 'ended']);
  } finally {
    player.destroy();
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
  }
});

test('an unresponsive YouTube API script times out and a later load can retry', async () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const timers = new Map();
  const scripts = [];
  let nextTimer = 0;
  let instance;
  class FakePlayer {
    constructor(_element, options) { this.events = options.events; instance = this; }
    cueVideoById(options) { this.videoId = options.videoId; }
    getVideoData() { return { video_id: this.videoId }; }
    destroy() {}
  }
  const previous = () => {};
  globalThis.window = {
    location: { origin: 'http://localhost' }, onYouTubeIframeAPIReady: previous,
    setTimeout(callback) { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  globalThis.document = {
    createElement: () => ({ remove() { this.removed = true; } }),
    head: { appendChild(script) { scripts.push(script); } },
  };
  const player = new YouTubePlayer({ replaceChildren() {} }, {
    onPlaying() {}, onPaused() {}, onEnded() {}, onError() {}, onAutoplayBlocked() {},
  });
  try {
    const first = player.load({ entryId: 'a', videoId: 'AAAAAAAAAAA' }, false);
    assert.equal(scripts.length, 1);
    const staleReady = globalThis.window.onYouTubeIframeAPIReady;
    for (const callback of [...timers.values()]) callback();
    await assert.rejects(first, /APIが応答しません/);
    assert.equal(scripts[0].removed, true);
    assert.equal(globalThis.window.onYouTubeIframeAPIReady, previous);
    staleReady();
    globalThis.window.YT = { Player: FakePlayer };
    const retry = player.load({ entryId: 'a', videoId: 'AAAAAAAAAAA' }, false);
    await Promise.resolve();
    instance.events.onReady();
    await retry;
    assert.equal(instance.videoId, 'AAAAAAAAAAA');
  } finally {
    player.destroy();
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
  }
});

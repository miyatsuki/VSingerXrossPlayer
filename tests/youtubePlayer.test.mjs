import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleUrl } from './loadTypeScript.mjs';

const { YouTubePlayer } = await import(moduleUrl('src/player/YouTubePlayer.ts'));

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

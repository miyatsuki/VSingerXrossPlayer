import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const url = moduleUrl(new URL('../src/player/PlaybackQueue.ts', import.meta.url));
const { PlaybackQueue } = await import(url);
const a = 'aaaaaaaaaaa';
const b = 'bbbbbbbbbbb';
const c = 'ccccccccccc';

test('queue advances, repeats, and keeps duplicate videos as distinct entries', () => {
  const queue = new PlaybackQueue();
  queue.replace([a, b, a]);
  assert.equal(queue.current.videoId, a);
  assert.equal(queue.next(true).videoId, b);
  assert.equal(queue.next(true).videoId, a);
  assert.equal(queue.next(true), null);
  queue.setRepeat('all');
  assert.equal(queue.next(true).entryId, queue.items[0].entryId);
  assert.equal(queue.next().videoId, b);
  assert.equal(queue.next().entryId, queue.items[2].entryId);
  assert.equal(queue.hasNext, true);
  assert.equal(queue.next().entryId, queue.items[0].entryId);
  queue.setRepeat('one');
  assert.equal(queue.next(true).entryId, queue.items[0].entryId);
  assert.equal(queue.next().videoId, b);
  assert.notEqual(queue.items[0].entryId, queue.items[2].entryId);
});

test('play-next, move, remove current, and shuffle keep a valid current entry', () => {
  const queue = new PlaybackQueue();
  queue.replace([a, b]);
  const next = queue.append(c, 'play-next');
  assert.deepEqual(queue.items.map(entry => entry.videoId), [a, c, b]);
  assert.equal(queue.next().entryId, next.entryId);
  assert.equal(queue.move(next.entryId, 1), true);
  assert.deepEqual(queue.items.map(entry => entry.videoId), [a, b, c]);
  queue.setShuffle(true, () => 0);
  assert.equal(queue.current.entryId, next.entryId);
  const result = queue.remove(next.entryId);
  assert.equal(result.changedCurrent, true);
  assert.equal(queue.items.some(item => item.entryId === result.next.entryId), true);
  assert.equal(queue.append('invalid'), null);
});

test('removing the last current entry selects its predecessor, then leaves an empty queue', () => {
  const queue = new PlaybackQueue();
  queue.replace([a, b]);
  const last = queue.items[1];
  queue.select(last.entryId);
  const removedLast = queue.remove(last.entryId);
  assert.equal(removedLast.changedCurrent, true);
  assert.equal(removedLast.next.videoId, a);
  assert.equal(queue.hasNext, false);

  const removedOnly = queue.remove(queue.current.entryId);
  assert.equal(removedOnly.changedCurrent, true);
  assert.equal(removedOnly.next, null);
  assert.deepEqual(queue.items, []);
  assert.equal(queue.current, null);
});

test('previous and next availability follows shuffled playback order', () => {
  const queue = new PlaybackQueue();
  queue.replace([a, b, c]);
  queue.setShuffle(true, () => 0);
  assert.equal(queue.hasPrevious, false);
  assert.equal(queue.hasNext, true);
  queue.select(queue.items[2].entryId);
  assert.equal(queue.hasPrevious, true);
  assert.equal(queue.hasNext, true);
  assert.equal(queue.next().videoId, b);
  assert.equal(queue.hasNext, false);
  assert.equal(queue.hasPrevious, true);
});

test('a saved moment attaches its time range only to the first queued video', () => {
  const queue = new PlaybackQueue();
  queue.replace([a, b], 83, 95);
  assert.deepEqual([queue.current.startSeconds, queue.current.endSeconds], [83, 95]);
  assert.equal(queue.next().startSeconds, undefined);
  assert.equal(queue.next(), null);
});

test('repeat all can restart a queue with a single video', () => {
  const queue = new PlaybackQueue();
  const only = queue.replace([a]);
  assert.equal(queue.hasNext, false);
  queue.setRepeat('all');
  assert.equal(queue.hasNext, true);
  assert.equal(queue.next().entryId, only.entryId);
  assert.equal(queue.next(true).entryId, only.entryId);
});

test('restoring a saved collection preserves order and ranges but creates fresh queue identities', () => {
  const queue = new PlaybackQueue();
  queue.replaceEntries([
    { entryId: 'saved-1', videoId: a, startSeconds: 10 },
    { entryId: 'saved-2', videoId: a, startSeconds: 30, endSeconds: 40 },
  ]);
  assert.deepEqual(queue.items.map(entry => entry.startSeconds), [10, 30]);
  assert.deepEqual(queue.items.map(entry => entry.videoId), [a, a]);
  assert.notEqual(queue.items[0].entryId, 'saved-1');
  assert.notEqual(queue.items[0].entryId, queue.items[1].entryId);
});

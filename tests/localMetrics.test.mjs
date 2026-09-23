import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { LocalMetrics, metricsKey, parseMetrics, summarizeMetrics } = await import(
  moduleUrl(new URL('../src/metrics/localMetrics.ts', import.meta.url)));

function fixture() {
  const values = new Map();
  let now = Date.parse('2026-09-23T12:00:00.000Z');
  let nextId = 0;
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const metrics = new LocalMetrics(storage, () => now, () => `session-${++nextId}`);
  return { metrics, values, advance: milliseconds => { now += milliseconds; } };
}

test('local metrics stay disabled until enabled and divide activity at thirty minutes', () => {
  const { metrics, values, advance } = fixture();
  metrics.record({ type: 'play', videoId: 'aaaaaaaaaaa', singerIds: ['singer-a'],
    unheardSingerIds: ['singer-a'], source: 'browse' });
  assert.equal(values.has(metricsKey), false);
  metrics.setEnabled(true);
  advance(12_000);
  metrics.record({ type: 'play', videoId: 'aaaaaaaaaaa', singerIds: ['singer-a'],
    unheardSingerIds: ['singer-a'], source: 'browse' });
  advance(30 * 60 * 1000);
  metrics.record({ type: 'ready' });
  const summary = summarizeMetrics(metrics.read());
  assert.equal(summary.sessions, 2);
  assert.equal(summary.sessionsWithoutPlayback, 1);
  assert.deepEqual(summary.firstPlayback, { observedSessions: 1, averageSeconds: 12 });
  metrics.setEnabled(false);
  metrics.record({ type: 'share_success', method: 'copied' });
  assert.equal(summarizeMetrics(metrics.read()).successfulShares.copied, 0);
});

test('recent interaction keeps one session even when the last play was over thirty minutes ago', () => {
  const { metrics, advance } = fixture();
  metrics.setEnabled(true);
  advance(20 * 60 * 1000);
  metrics.recordActivity();
  metrics.recordActivity();
  advance(20 * 60 * 1000);
  metrics.record({ type: 'play', videoId: 'aaaaaaaaaaa', singerIds: [],
    unheardSingerIds: [], source: 'browse' });
  assert.equal(summarizeMetrics(metrics.read()).sessions, 1);
  assert.equal(metrics.read().events.filter(event => event.type === 'activity').length, 1);
});

test('summary uses distinct played videos and same-session save order', () => {
  const { metrics, advance } = fixture();
  metrics.setEnabled(true);
  metrics.record({ type: 'comparison_open', originalKey: 'original-a' });
  advance(1000);
  metrics.record({ type: 'play', videoId: 'aaaaaaaaaaa', originalKey: 'original-a',
    singerIds: ['singer-a'], unheardSingerIds: ['singer-a'], source: 'comparison' });
  metrics.record({ type: 'play', videoId: 'aaaaaaaaaaa', originalKey: 'original-a',
    singerIds: ['singer-a'], unheardSingerIds: [], source: 'comparison' });
  metrics.record({ type: 'save', target: 'video', id: 'aaaaaaaaaaa', singerIds: ['singer-a'] });
  metrics.record({ type: 'play', videoId: 'bbbbbbbbbbb', originalKey: 'original-a',
    singerIds: ['singer-b'], unheardSingerIds: ['singer-b'], source: 'comparison' });
  metrics.record({ type: 'share_success', method: 'copied' });
  advance(30 * 60 * 1000);
  metrics.record({ type: 'play', videoId: 'aaaaaaaaaaa', originalKey: 'original-a',
    singerIds: ['singer-a'], unheardSingerIds: [], source: 'saved' });
  const summary = summarizeMetrics(metrics.read());
  assert.deepEqual(summary.comparisons, { eligibleSessions: 1, listenedToTwoCovers: 1 });
  assert.deepEqual(summary.discoverySaves,
    { unheardSingerPlays: 2, savedAfterPlay: 1, missingHistoryPlays: 0 });
  assert.deepEqual(summary.savedRevisits, { confirmedDifferentSession: 1, priorSaveUnknown: 0 });
  assert.deepEqual(summary.successfulShares, { shared: 0, copied: 1 });
});

test('a cover played before opening comparison does not count toward its outcome', () => {
  const { metrics } = fixture();
  metrics.setEnabled(true);
  metrics.record({ type: 'play', videoId: 'aaaaaaaaaaa', originalKey: 'original-a',
    singerIds: [], unheardSingerIds: [], source: 'browse' });
  metrics.record({ type: 'comparison_open', originalKey: 'original-a' });
  metrics.record({ type: 'play', videoId: 'bbbbbbbbbbb', originalKey: 'original-a',
    singerIds: [], unheardSingerIds: [], source: 'comparison' });
  assert.deepEqual(summarizeMetrics(metrics.read()).comparisons,
    { eligibleSessions: 1, listenedToTwoCovers: 0 });
});

test('history and saved collections are separate from saved-item revisits', () => {
  const { metrics, advance } = fixture();
  metrics.setEnabled(true);
  metrics.record({ type: 'save', target: 'video', id: 'aaaaaaaaaaa', singerIds: ['singer-a'] });
  advance(30 * 60 * 1000);
  for (const source of ['history', 'collection']) {
    metrics.record({ type: 'play', videoId: 'aaaaaaaaaaa', singerIds: ['singer-a'],
      unheardSingerIds: [], source });
  }
  assert.deepEqual(summarizeMetrics(metrics.read()).savedRevisits,
    { confirmedDifferentSession: 0, priorSaveUnknown: 0 });
});

test('unreadable history is reported as missing rather than counted as an unheard singer', () => {
  const { metrics } = fixture();
  metrics.setEnabled(true);
  metrics.record({ type: 'play', videoId: 'aaaaaaaaaaa', singerIds: ['singer-a'],
    unheardSingerIds: null, source: 'browse' });
  metrics.record({ type: 'save', target: 'singer', id: 'singer-a', singerIds: ['singer-a'] });
  assert.deepEqual(summarizeMetrics(metrics.read()).discoverySaves,
    { unheardSingerPlays: 0, savedAfterPlay: 0, missingHistoryPlays: 1 });
});

test('export removes unrecognized fields and cannot include arbitrary notes or search text', () => {
  const { metrics, values } = fixture();
  metrics.setEnabled(true);
  const injected = JSON.parse(values.get(metricsKey));
  injected.events[0].note = 'private note';
  injected.events[0].query = 'raw search';
  values.set(metricsKey, JSON.stringify(injected));
  const exported = metrics.exportJson();
  assert.equal(exported.includes('private note'), false);
  assert.equal(exported.includes('raw search'), false);
  assert.throws(() => parseMetrics(JSON.stringify({ ...injected, events: [{ type: 'unknown', at: injected.events[0].at,
    sessionId: injected.events[0].sessionId }] })), /形式が不正/);
});

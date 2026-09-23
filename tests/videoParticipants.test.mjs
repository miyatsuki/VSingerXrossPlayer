import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { parseVideoParticipants } = await import(moduleUrl(new URL('../src/domain/videoParticipants.ts', import.meta.url)));
const ids = new Set(['AAAAAAAAAAA']);
const valid = [{ videoId: 'AAAAAAAAAAA', participants: [
  { name: 'A', status: 'confirmed', sourceUrl: 'https://www.youtube.com/watch?v=AAAAAAAAAAA',
    reviewedAt: '2026-09-23T00:00:00Z' },
  { name: 'B', status: 'unit-expanded' },
] }];

test('participant evidence requires a known video and source for confirmed credits', () => {
  assert.deepEqual(parseVideoParticipants(valid, ids)[0].participants.map(item => item.status),
    ['confirmed', 'unit-expanded']);
  assert.throws(() => parseVideoParticipants([{ ...valid[0], videoId: 'BBBBBBBBBBB' }], ids));
  assert.throws(() => parseVideoParticipants([valid[0], valid[0]], ids));
  assert.throws(() => parseVideoParticipants([{ ...valid[0], participants: [valid[0].participants[0],
    valid[0].participants[0]] }], ids));
  assert.throws(() => parseVideoParticipants([{ ...valid[0], participants: [
    { name: 'A', status: 'confirmed', sourceUrl: 'https://example.com' },
  ] }], ids));
  assert.throws(() => parseVideoParticipants([{ ...valid[0], participants: [
    { name: 'A', status: 'confirmed', sourceUrl: 'https://', reviewedAt: '2026-09-23' },
  ] }], ids));
});

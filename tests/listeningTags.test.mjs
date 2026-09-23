import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { matchesListeningTags, parseListeningTags, parseVideoAnnotations } = await import(moduleUrl(new URL('../src/domain/listeningTags.ts', import.meta.url)));
const tags = parseListeningTags([{ id: 'voice-clear', label: '透明感', kind: 'voice', description: '主観的な印象' }]);
const videoIds = new Set(['aaaaaaaaaaa']);
const valid = { schemaVersion: 1, videoId: 'aaaaaaaaaaa', tagIds: ['voice-clear'],
  summary: '確認済みの紹介', authorType: 'editor', status: 'verified',
  sourceUrls: ['https://www.youtube.com/watch?v=aaaaaaaaaaa'], updatedAt: '2026-09-23T00:00:00Z',
  moments: [{ startSeconds: 83, endSeconds: 95, label: '聴きどころ' }] };

test('annotation validation accepts reviewed data and rejects unknown references and time ranges', () => {
  assert.equal(parseVideoAnnotations([valid], tags, videoIds).length, 1);
  assert.throws(() => parseListeningTags([tags[0], tags[0]]));
  assert.throws(() => parseVideoAnnotations([valid, valid], tags, videoIds));
  assert.throws(() => parseVideoAnnotations([{ ...valid, tagIds: ['unknown'] }], tags, videoIds));
  assert.throws(() => parseVideoAnnotations([{ ...valid, sourceUrls: [] }], tags, videoIds));
  assert.throws(() => parseVideoAnnotations([{ ...valid, videoId: 'bbbbbbbbbbb' }], tags, videoIds));
  assert.throws(() => parseVideoAnnotations([{ ...valid, moments: [{ startSeconds: 95, endSeconds: 83, label: '逆' }] }], tags, videoIds));
  const durations = new Map([['aaaaaaaaaaa', 100]]);
  assert.equal(parseVideoAnnotations([valid], tags, videoIds, durations).length, 1);
  assert.throws(() => parseVideoAnnotations([{ ...valid, moments: [{ startSeconds: 100, label: '尺外' }] }],
    tags, videoIds, durations));
  assert.throws(() => parseVideoAnnotations([{ ...valid, moments: [{ startSeconds: 90, endSeconds: 101, label: '尺外' }] }],
    tags, videoIds, durations));
});

test('listening tag filters are OR within a kind and AND across kinds', () => {
  const dictionary = parseListeningTags([
    ...tags,
    { id: 'voice-husky', label: 'ハスキー', kind: 'voice', description: '印象' },
    { id: 'mood-night', label: '夜', kind: 'mood', description: '場面' },
  ]);
  const byId = new Map(dictionary.map(tag => [tag.id, tag]));
  const selected = new Map([
    ['voice', new Set(['voice-clear', 'voice-husky'])],
    ['mood', new Set(['mood-night'])],
  ]);
  assert.equal(matchesListeningTags({ ...valid, tagIds: ['voice-clear', 'mood-night'] }, selected, byId), true);
  assert.equal(matchesListeningTags({ ...valid, tagIds: ['voice-husky', 'mood-night'] }, selected, byId), true);
  assert.equal(matchesListeningTags({ ...valid, tagIds: ['voice-clear'] }, selected, byId), false);
  assert.equal(matchesListeningTags({ ...valid, status: 'draft', tagIds: ['voice-clear', 'mood-night'] }, selected, byId), false);
  assert.equal(matchesListeningTags(undefined, new Map(), byId), true);
  assert.equal(matchesListeningTags(undefined, selected, byId), false);
});

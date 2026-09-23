import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { parseListeningTags, parseVideoAnnotations } = await import(moduleUrl(new URL('../src/domain/listeningTags.ts', import.meta.url)));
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
});

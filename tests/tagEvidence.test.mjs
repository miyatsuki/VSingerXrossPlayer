import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { VerifiedTagIndex } = await import(moduleUrl(new URL('../src/domain/tagEvidence.ts', import.meta.url)));
const clear = { id: 'voice-clear', label: '透明感', kind: 'voice', description: '確認済みの印象' };
const night = { id: 'mood-night', label: '夜に聴きたい', kind: 'mood', description: '場面' };
const song = (video_url, singers, tags, status = 'verified') => ({
  video_url, singers, listeningTags: tags,
  annotation: { status, tagIds: tags.map(tag => tag.id) },
});

test('shared tag evidence requires verified annotations on separate videos', () => {
  const index = new VerifiedTagIndex([
    song('shared', ['A', 'B'], [clear]),
    song('a-only', ['A'], [clear, night]),
    song('b-only', ['B'], [clear]),
    song('b-draft', ['B'], [night], 'draft'),
  ]);
  assert.deepEqual(index.shared('A', 'B'), [{
    tagId: clear.id, label: clear.label, sourceVideoId: 'shared', targetVideoId: 'b-only',
  }]);
  assert.deepEqual(index.shared('A', 'missing'), []);
  assert.deepEqual(new VerifiedTagIndex([song('shared', ['A', 'B'], [clear])]).shared('A', 'B'), []);
  assert.deepEqual(new VerifiedTagIndex([
    song('shared', ['A', 'B'], [clear]), song('a-only', ['A'], [clear]),
  ]).shared('A', 'B')[0], {
    tagId: clear.id, label: clear.label, sourceVideoId: 'a-only', targetVideoId: 'shared',
  });
});

test('a verified video contributes only its declared tag IDs', () => {
  const inconsistent = song('a-only', ['A'], [clear]);
  inconsistent.annotation.tagIds = [];
  const index = new VerifiedTagIndex([inconsistent, song('b-only', ['B'], [clear])]);
  assert.deepEqual(index.shared('A', 'B'), []);
});

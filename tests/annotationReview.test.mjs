import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeReviewedAnnotations } from '../scripts/review-annotations.mjs';

const videoId = 'aaaaaaaaaaa';
const url = `https://www.youtube.com/watch?v=${videoId}`;
const timestamp = '2026-09-23T00:00:00Z';
const tags = [{ id: 'voice-clear', label: '透明感', kind: 'voice', description: '印象' }];
const videos = [{ video_id: videoId, duration: 100 }];
const candidate = { schemaVersion: 1, videoId, status: 'success',
  input: { kind: 'youtube-video-audio', url }, analyzedAt: timestamp,
  model: 'test-model', pipelineVersion: 1,
  suggestion: { tagIds: ['voice-clear'], summary: 'AI案', moments: [] } };
const review = { videoId, decision: 'approved', candidateAnalyzedAt: timestamp,
  listenedUrl: url, reviewedAt: '2026-09-24T00:00:00Z',
  tagIds: ['voice-clear'], summary: '実動画で確認した紹介',
  moments: [{ startSeconds: 0, endSeconds: 10, label: '冒頭' }] };

test('only an explicit audiovisual review publishes an AI-origin annotation', () => {
  const result = mergeReviewedAnnotations([candidate], [review], [], tags, videos);
  assert.equal(result.approved, 1);
  assert.equal(result.annotations[0].authorType, 'ai');
  assert.equal(result.annotations[0].status, 'verified');
  assert.equal(result.annotations[0].reviewedAt, review.reviewedAt);
  assert.deepEqual(result.annotations[0].moments, review.moments);
  assert.equal(mergeReviewedAnnotations([candidate], [{ ...review, decision: 'rejected' }],
    [], tags, videos).annotations.length, 0);
});

test('stale candidates, missing listening evidence and invalid moments cannot publish', () => {
  for (const invalid of [
    { candidateAnalyzedAt: '2026-09-22T00:00:00Z' },
    { listenedUrl: '' },
    { reviewedAt: '' },
    { moments: [{ startSeconds: 99, endSeconds: 101, label: '尺外' }] },
  ]) {
    assert.throws(() => mergeReviewedAnnotations([candidate], [{ ...review, ...invalid }],
      [], tags, videos));
  }
});

test('a later proposal never overwrites a verified human review', () => {
  const first = mergeReviewedAnnotations([candidate], [review], [], tags, videos).annotations;
  assert.throws(() => mergeReviewedAnnotations([candidate], [review], first, tags, videos),
    /自動上書き/);
  assert.deepEqual(mergeReviewedAnnotations([candidate], [], first, tags, videos).annotations, first);
});

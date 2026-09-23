import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const resolverUrl = moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url));
const { summarizeCatalog } = await import(moduleUrl(new URL('../src/utils/catalogCoverage.ts', import.meta.url), {
  './singerSimilarity': resolverUrl,
}));

test('counts independent covers separately from same-video collaborations', () => {
  const videos = [
    { video_id: 'aaaaaaaaaaa', original_song_id: 'one', song_title: '曲', singers: ['A', 'B'] },
    { video_id: 'bbbbbbbbbbb', original_song_id: 'two', song_title: '別曲', singers: ['A', 'C'] },
    { video_id: 'ccccccccccc', original_song_id: 'two', song_title: '別曲', singers: ['D'] },
  ];
  const report = summarizeCatalog(videos, []);
  assert.equal(report.originalGroups, 2);
  assert.equal(report.multiCoverOriginals, 1);
  assert.equal(report.collaborationOnlyPairs, 2);
  assert.equal(report.singerCount, 4);
  assert.equal(report.singersUnderThreeVideos, 4);
});

test('reports unanalysed, failed and retained AI values separately from verified tags', () => {
  const provenance = { characteristics: { status: 'error' }, chorus: { status: 'success' } };
  const videos = [
    { video_id: 'aaaaaaaaaaa', song_title: 'A', singers: ['Singer'], ai_stats: { cool: 0 },
      analysis_provenance: provenance },
    { video_id: 'bbbbbbbbbbb', song_title: 'B', singers: ['Singer'] },
  ];
  const annotations = [
    { videoId: 'aaaaaaaaaaa', status: 'verified', tagIds: ['mood-night'] },
    { videoId: 'bbbbbbbbbbb', status: 'draft', tagIds: ['mood-night'] },
  ];
  const report = summarizeCatalog(videos, [], annotations);
  assert.equal(report.analysis.notAnalyzed, 1);
  assert.equal(report.analysis.characteristicsError, 1);
  assert.equal(report.analysis.retainedCharacteristics, 1);
  assert.equal(report.analysis.chorusSuccess, 1);
  assert.deepEqual(report.annotations.tagCounts, [{ id: 'mood-night', count: 1 }]);
  assert.equal(report.annotations.verifiedVideos, 1);
  assert.equal(report.annotations.draftVideos, 1);
});

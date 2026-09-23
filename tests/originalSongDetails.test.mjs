import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { parseOriginalSongDetails } = await import(moduleUrl(new URL('../src/domain/originalSongDetails.ts', import.meta.url)));
const { OriginalSongResolver } = await import(moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url)));
const official = {
  label: '公式MV', url: 'https://www.youtube.com/watch?v=smYLMgfCD5o',
  sourceUrl: 'https://www.universal-music.co.jp/jin/news/2021-12-10/', reviewedAt: '2026-09-23',
};
const known = new Set(['id:original:guru-jin']);
const detail = { originalKey: 'id:original:guru-jin', officialVideos: [official] };

test('curated original links require known keys, sources and valid YouTube videos', () => {
  assert.equal(parseOriginalSongDetails([], known).size, 0);
  assert.equal(parseOriginalSongDetails([detail], known).get(detail.originalKey).officialVideos[0].url, official.url);
  for (const invalid of [
    { ...detail, originalKey: 'id:missing' },
    { ...detail, officialVideos: [] },
    { ...detail, officialVideos: [official, official] },
    { ...detail, officialVideos: [{ ...official, url: 'https://youtube.com.evil.test/watch?v=smYLMgfCD5o' }] },
    { ...detail, officialVideos: [{ ...official, sourceUrl: 'http://example.com/source' }] },
    { ...detail, officialVideos: [{ ...official, reviewedAt: '2026-02-30' }] },
  ]) assert.throws(() => parseOriginalSongDetails([invalid], known));
  assert.throws(() => parseOriginalSongDetails([detail, detail], known));
});

test('checked-in official links are valid curated records', () => {
  const rows = JSON.parse(readFileSync(new URL('../public/original-song-details.json', import.meta.url)));
  const originals = JSON.parse(readFileSync(new URL('../public/original-songs.json', import.meta.url)));
  const manifest = JSON.parse(readFileSync(new URL('../public/data/manifest.json', import.meta.url)));
  const snapshot = JSON.parse(readFileSync(new URL(`../public/data/snapshots/${manifest.snapshotId}.json`, import.meta.url)));
  const resolver = new OriginalSongResolver(originals);
  const keys = new Set(snapshot.videos.map(video => resolver.resolve(video)?.key || `video:${video.video_id}`));
  assert.equal(parseOriginalSongDetails(rows, keys).size, 2);
});

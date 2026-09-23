import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { parseCatalogManifest, parseCatalogSnapshot } = await import(moduleUrl('src/domain/catalogSnapshot.ts'));
const id = 'aaaaaaaaaaaaaaaaaaaa';
const manifest = { schemaVersion: 1, snapshotId: id, generatedAt: '2026-09-23T00:00:00Z',
  videoCount: 1, singerCount: 1 };
const snapshot = { schemaVersion: 1, generatedAt: manifest.generatedAt,
  videos: [{ video_id: 'AAAAAAAAAAA', video_title: 'Title' }],
  singers: [{ name: 'Singer', video_count: 1 }] };

test('a catalog generation is read only when manifest and snapshot agree', () => {
  assert.equal(parseCatalogSnapshot(snapshot, parseCatalogManifest(manifest)).videos.length, 1);
  assert.throws(() => parseCatalogManifest({ ...manifest, snapshotId: '../bad' }));
  assert.throws(() => parseCatalogSnapshot({ ...snapshot, generatedAt: '2026-09-24T00:00:00Z' }, manifest));
  assert.throws(() => parseCatalogSnapshot({ ...snapshot, videos: [] }, manifest));
  assert.throws(() => parseCatalogSnapshot({ ...snapshot, videos: [snapshot.videos[0], snapshot.videos[0]] },
    { ...manifest, videoCount: 2 }));
  assert.equal(parseCatalogSnapshot({ ...snapshot, videos: [{ ...snapshot.videos[0],
    metadata_updated_at: '2026-09-23T00:00:00Z' }] }, manifest).videos.length, 1);
  assert.throws(() => parseCatalogSnapshot({ ...snapshot, videos: [{ ...snapshot.videos[0],
    metadata_updated_at: 'unknown' }] }, manifest));
  const provenance = { schema_version: 1, input_kind: 'youtube-video-audio',
    model: 'test-model', processor_version: 1, attempted_at: '2026-09-24T00:00:00Z',
    characteristics: { status: 'error', last_success_at: '2026-09-23T00:00:00Z' },
    chorus: { status: 'success', last_success_at: '2026-09-24T00:00:00Z' } };
  assert.equal(parseCatalogSnapshot({ ...snapshot, videos: [{ ...snapshot.videos[0],
    analysis_provenance: provenance }] }, manifest).videos.length, 1);
  assert.throws(() => parseCatalogSnapshot({ ...snapshot, videos: [{ ...snapshot.videos[0],
    analysis_provenance: { ...provenance, input_kind: 'title-text' } }] }, manifest));
  assert.throws(() => parseCatalogSnapshot({ ...snapshot, videos: [{ ...snapshot.videos[0],
    analysis_provenance: { ...provenance, characteristics: { status: 'success' } } }] }, manifest));
});

test('checked-in manifest selects an existing, matching public snapshot', () => {
  const root = new URL('../public/data/', import.meta.url);
  const current = parseCatalogManifest(JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8')));
  const data = JSON.parse(readFileSync(new URL(`snapshots/${current.snapshotId}.json`, root), 'utf8'));
  const parsed = parseCatalogSnapshot(data, current);
  assert.equal(parsed.videos.length, current.videoCount);
  assert.equal(parsed.singers.length, current.singerCount);
});

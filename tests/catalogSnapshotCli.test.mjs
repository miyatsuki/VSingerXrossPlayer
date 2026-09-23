import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('../scripts/catalog-snapshot.mjs', import.meta.url));

test('catalog rollback selects a checked snapshot and rejects a damaged one', () => {
  const root = mkdtempSync(join(tmpdir(), 'vsxp-snapshot-'));
  const date = '2026-09-23T00:00:00Z';
  const save = (videos, singers) => {
    const content = { videos, singers };
    const bytes = JSON.stringify({ schemaVersion: 1, generatedAt: date, ...content });
    const id = createHash('sha256').update(bytes).digest('hex').slice(0, 20);
    writeFileSync(join(root, 'snapshots', `${id}.json`), bytes);
    return { schemaVersion: 1, snapshotId: id, generatedAt: date,
      videoCount: videos.length, singerCount: singers.length };
  };
  const run = (...args) => spawnSync(process.execPath, [script, ...args, '--data-dir', root],
    { encoding: 'utf8' });
  try {
    mkdirSync(join(root, 'snapshots'));
    const first = save([], []);
    const second = save([{ video_id: 'AAAAAAAAAAA', video_title: 'Title' }],
      [{ name: 'Singer', video_count: 1 }]);
    writeFileSync(join(root, 'manifest.json'), JSON.stringify(first));
    assert.equal(run('--check').status, 0);
    assert.equal(run('--restore', second.snapshotId).status, 0);
    assert.equal(JSON.parse(readFileSync(join(root, 'manifest.json'))).snapshotId, second.snapshotId);
    assert.equal(JSON.parse(readFileSync(join(root, 'videos.json'))).length, 1);
    assert.equal(JSON.parse(readFileSync(join(root, 'singers.json'))).length, 1);
    writeFileSync(join(root, 'snapshots', `${first.snapshotId}.json`), JSON.stringify({
      schemaVersion: 1, generatedAt: date,
      videos: [{ video_id: 'BBBBBBBBBBB', video_title: 'Tampered' }], singers: [],
    }));
    assert.notEqual(run('--restore', first.snapshotId).status, 0);
    assert.equal(JSON.parse(readFileSync(join(root, 'manifest.json'))).snapshotId, second.snapshotId);
    const decimalBytes = JSON.stringify({ schemaVersion: 1, generatedAt: date,
      videos: [{ video_id: 'BBBBBBBBBBB', video_title: 'Decimal', duration: 1 }], singers: [],
    }).replace('"duration":1', '"duration":1.0');
    const decimalId = createHash('sha256').update(decimalBytes).digest('hex').slice(0, 20);
    writeFileSync(join(root, 'snapshots', `${decimalId}.json`), decimalBytes);
    assert.equal(run('--restore', decimalId).status, 0);
    assert.equal(JSON.parse(readFileSync(join(root, 'manifest.json'))).snapshotId, decimalId);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

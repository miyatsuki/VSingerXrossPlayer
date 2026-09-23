import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { moduleUrl } from '../tests/loadTypeScript.mjs';

const { parseCatalogManifest, parseCatalogSnapshot } = await import(
  moduleUrl(new URL('../src/domain/catalogSnapshot.ts', import.meta.url)));
const args = process.argv.slice(2);
const dataDirIndex = args.indexOf('--data-dir');
const dataDir = dataDirIndex < 0 ? resolve('public/data') : resolve(args[dataDirIndex + 1] || '');
const command = args.find(arg => ['--check', '--list', '--restore'].includes(arg)) || '--check';
const snapshotId = command === '--restore' ? args[args.indexOf('--restore') + 1] : undefined;
const idPattern = /^[a-f0-9]{20}$/;
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
async function writeJsonAtomic(path, value) {
  const temporary = join(dataDir, `.${randomUUID()}.json`);
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

async function readSnapshot(id) {
  if (!idPattern.test(id || '')) throw new Error('snapshot IDは20桁の16進数です');
  const bytes = await readFile(join(dataDir, 'snapshots', `${id}.json`));
  const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 20);
  if (digest !== id) throw new Error(`snapshotの内容とIDが一致しません: ${id}`);
  const snapshot = JSON.parse(bytes.toString('utf8'));
  const manifest = parseCatalogManifest({ schemaVersion: 1, snapshotId: id,
    generatedAt: snapshot.generatedAt, videoCount: snapshot.videos?.length,
    singerCount: snapshot.singers?.length });
  parseCatalogSnapshot(snapshot, manifest);
  return manifest;
}

const current = parseCatalogManifest(await readJson(join(dataDir, 'manifest.json')));
await readSnapshot(current.snapshotId);
if (command === '--list') {
  for (const name of (await readdir(join(dataDir, 'snapshots'))).filter(name => name.endsWith('.json')).sort()) {
    const item = await readSnapshot(name.slice(0, -5));
    process.stdout.write(`${item.snapshotId}  ${item.generatedAt}  動画${item.videoCount}本  歌い手${item.singerCount}人${item.snapshotId === current.snapshotId ? '  現在' : ''}\n`);
  }
} else if (command === '--restore') {
  const target = await readSnapshot(snapshotId);
  if (target.snapshotId === current.snapshotId) {
    process.stdout.write(`現在のsnapshotは${target.snapshotId}です。変更はありません。\n`);
  } else {
    const snapshot = await readJson(join(dataDir, 'snapshots', `${target.snapshotId}.json`));
    await writeJsonAtomic(join(dataDir, 'videos.json'), snapshot.videos);
    await writeJsonAtomic(join(dataDir, 'singers.json'), snapshot.singers);
    await writeJsonAtomic(join(dataDir, 'manifest.json'), target);
    process.stdout.write(`manifestを${current.snapshotId}から${target.snapshotId}へ切り替えました。\n`);
  }
} else {
  process.stdout.write(`snapshot ${current.snapshotId} は有効です（動画${current.videoCount}本、歌い手${current.singerCount}人）。\n`);
}

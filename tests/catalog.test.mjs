import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { moduleUrl } from './loadTypeScript.mjs';

const resolverUrl = moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url));
const catalogUrl = moduleUrl(new URL('../src/domain/catalog.ts', import.meta.url), {
  '../utils/singerSimilarity': resolverUrl,
});
const { createCatalog, parseSingerProfiles, SingerRegistry } = await import(catalogUrl);

const profiles = parseSingerProfiles(JSON.parse(readFileSync(new URL('../public/singer-profiles.json', import.meta.url))));
const originalContract = JSON.parse(readFileSync(new URL('./fixtures/original-song-contract.json', import.meta.url)));

test('frontend groups the same published original IDs as the collector fixture', () => {
  const videos = originalContract.videos.map(video => ({
    video_id: video.videoId,
    video_title: 'Cover',
    song_title: video.title,
    original_song_title: video.title,
    original_artist_name: video.artists.join(' / '),
    original_song_id: video.expectedId,
    singers: ['Singer'],
  }));
  const catalog = createCatalog(videos, originalContract.originalSongs, new SingerRegistry([]), names => names);
  assert.deepEqual(Object.fromEntries(catalog.originals), originalContract.expectedGroups);
  assert.equal(catalog.videos.get('aaaaaaaaaaa').originalKey, 'id:song-star-a');
});

test('registered singer IDs survive legacy names and provisional references', () => {
  const registry = new SingerRegistry([{ id: 'singer-123456789abc', name: '新名', legacyRefs: ['旧名'], officialChannelIds: [] }]);
  assert.equal(registry.idForName('旧名'), 'singer-123456789abc');
  assert.equal(registry.resolve('unregistered:%E6%97%A7%E5%90%8D'), 'singer-123456789abc');
  assert.equal(registry.resolve('unknown-name'), undefined);
  assert.throws(() => new SingerRegistry([
    { id: 'singer-123456789abc', name: 'A', legacyRefs: [], officialChannelIds: [] },
    { id: 'singer-abcdef123456', name: 'B', legacyRefs: ['A'], officialChannelIds: [] },
  ]), /Conflicting singer name/);
  assert.equal(new SingerRegistry(profiles).idForName('緑仙').startsWith('singer-'), true);
});

test('catalog keeps same-name originals distinct and expands collaborators once', () => {
  const registry = new SingerRegistry([
    { id: 'singer-123456789abc', name: 'Singer A', legacyRefs: [], officialChannelIds: [] },
    { id: 'singer-abcdef123456', name: 'Singer B', legacyRefs: [], officialChannelIds: [] },
  ]);
  const video = (id, originalId, singers) => ({
    video_id: id, video_title: 'Same title', song_title: 'Same title',
    original_song_id: originalId, singers, source_singer_names: singers,
  });
  const catalog = createCatalog([
    video('abcdefghijk', 'original-a', ['Singer A', 'Singer B']),
    video('lmnopqrstuv', 'original-a', ['Singer B']),
    video('wxyz1234567', 'original-b', ['Singer A']),
  ], [], registry, names => [...new Set(names)]);
  assert.deepEqual(catalog.originals.get('id:original-a'), ['abcdefghijk', 'lmnopqrstuv']);
  assert.deepEqual(catalog.originals.get('id:original-b'), ['wxyz1234567']);
  assert.deepEqual(catalog.videos.get('abcdefghijk').singerIds, ['singer-123456789abc', 'singer-abcdef123456']);
  assert.deepEqual(catalog.videos.get('abcdefghijk').sourceSingerNames, ['Singer A', 'Singer B']);
});

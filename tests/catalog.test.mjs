import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { moduleUrl } from './loadTypeScript.mjs';

const resolverUrl = moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url));
const catalogUrl = moduleUrl(new URL('../src/domain/catalog.ts', import.meta.url), {
  '../utils/singerSimilarity': resolverUrl,
});
const { createCatalog, parseSingerProfiles, resolveOriginalRef, SingerRegistry,
  videoWithCurrentSingerNames } = await import(catalogUrl);
const { SingerSimilarity } = await import(resolverUrl);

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

test('renamed singers keep their stable IDs and current names in recommendations', () => {
  const registry = new SingerRegistry([
    { id: 'singer-123456789abc', name: '新名', legacyRefs: ['旧名'], officialChannelIds: [] },
    { id: 'singer-abcdef123456', name: '相手', legacyRefs: [], officialChannelIds: [] },
  ]);
  const catalog = createCatalog([{
    video_id: 'aaaaaaaaaaa', video_title: 'Cover', song_title: '曲A', original_song_id: 'original-a',
    singers: ['旧名', '相手'], source_singer_names: ['旧名', '相手'],
    participants: [{ name: '旧名', status: 'confirmed' }, { name: '相手', status: 'confirmed' }],
  }], [], registry, names => names);
  const video = catalog.videos.get('aaaaaaaaaaa');
  const display = videoWithCurrentSingerNames(video, registry);
  assert.deepEqual(video.singerIds, ['singer-123456789abc', 'singer-abcdef123456']);
  assert.deepEqual(video.singers, ['旧名', '相手']);
  assert.deepEqual(display.singers, ['新名', '相手']);
  assert.deepEqual(display.sourceSingerNames, ['旧名', '相手']);
  const similarity = new SingerSimilarity([display]);
  assert.equal(similarity.repertoires.has('旧名'), false);
  assert.equal(similarity.repertoires.has('新名'), true);
  assert.deepEqual(similarity.findCoPerformers('新名').map(item => item.singer), ['相手']);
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
  assert.equal(resolveOriginalRef(catalog, 'id:original-a'), 'id:original-a');
  assert.equal(resolveOriginalRef(catalog, 'pair:["same title","old artist"]', 'abcdefghijk'), 'id:original-a');
  assert.equal(resolveOriginalRef(catalog, 'pair:["same title","old artist"]', 'wxyz1234567'), 'id:original-b');
  assert.equal(resolveOriginalRef(catalog, 'pair:["same title","old artist"]'), undefined);
  assert.equal(resolveOriginalRef(catalog, 'pair:["same title","old artist"]', 'missing'), undefined);
});

test('explicit old original keys migrate without merging same-title songs', () => {
  const originals = [{ id: 'song-a', title: '同じ曲名', artist: '作者A',
    legacyKeys: ['pair:["同じ曲名","旧作者A"]'] }];
  const videos = [
    { video_id: 'aaaaaaaaaaa', video_title: 'A', original_song_id: 'song-a', singers: ['Singer'] },
    { video_id: 'bbbbbbbbbbb', video_title: 'B', song_title: '同じ曲名', original_song_id: 'song-b', singers: ['Singer'] },
  ];
  const catalog = createCatalog(videos, originals, new SingerRegistry([]), names => names);
  assert.equal(resolveOriginalRef(catalog, originals[0].legacyKeys[0]), 'id:song-a');
  assert.equal(resolveOriginalRef(catalog, 'id:song-b'), 'id:song-b');
  assert.equal(resolveOriginalRef(catalog, 'id:missing', 'bbbbbbbbbbb'), 'id:song-b');
  assert.throws(() => createCatalog(videos, [
    { ...originals[0], legacyKeys: ['id:song-b'] },
    { id: 'song-b', title: '同じ曲名', artist: '作者B' },
  ], new SingerRegistry([]), names => names));
});

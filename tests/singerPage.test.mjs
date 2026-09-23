import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { selectSingerSongs, selectIntroSongs, topOriginalArtists, formatFirstSeenAt,
  confirmedCollaborations, selectDatedContrast, selectTagContrast } = await import(
  moduleUrl(new URL('../src/utils/singerPage.ts', import.meta.url)));
const resolverUrl = moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url));
const { createCatalog, SingerRegistry } = await import(moduleUrl(new URL('../src/domain/catalog.ts', import.meta.url), {
  '../utils/singerSimilarity': resolverUrl,
}));

test('singer page uses source credits for solo and collaboration and leaves unknown credits out', () => {
  const songs = [
    { id: 'a', video_url: 'aaaaaaaaaaa', published_at: '2023-01-01', source_singer_names: ['A'] },
    { id: 'b', video_url: 'bbbbbbbbbbb', published_at: '2024-01-01', source_singer_names: ['A', 'B'] },
    { id: 'c', video_url: 'ccccccccccc' },
  ];
  assert.deepEqual(selectSingerSongs(songs, ['A'], 'newest', 'all').map(song => song.id), ['b', 'a', 'c']);
  assert.deepEqual(selectSingerSongs(songs, ['A'], 'oldest', 'solo').map(song => song.id), ['a']);
  assert.deepEqual(selectSingerSongs(songs, ['A'], 'newest', 'collab').map(song => song.id), ['b']);
  assert.deepEqual(selectSingerSongs(songs, ['A'], 'newest', 'all', new Set(['aaaaaaaaaaa'])).map(song => song.id), ['a']);
});

test('renamed singers retain solo and collaboration credits without duplicate videos', () => {
  const songs = [
    { id: 'solo', video_url: 'aaaaaaaaaaa', source_singer_names: ['旧名'] },
    { id: 'collab', video_url: 'bbbbbbbbbbb', source_singer_names: ['旧名', '相手'] },
    { id: 'duplicate', video_url: 'bbbbbbbbbbb', source_singer_names: ['旧名', '相手'] },
    { id: 'unit', video_url: 'ccccccccccc', source_singer_names: ['ユニット'] },
  ];
  assert.deepEqual(selectSingerSongs(songs, ['新名', '旧名'], 'newest', 'solo').map(song => song.id), ['solo']);
  assert.deepEqual(selectSingerSongs(songs, ['新名', '旧名'], 'newest', 'collab').map(song => song.id), ['collab']);
  assert.deepEqual(selectSingerSongs(songs, ['新名', '旧名'], 'newest', 'all').map(song => song.id),
    ['collab', 'solo', 'unit']);
});

test('app-first-seen order excludes unknown dates and differs from publication order', () => {
  const songs = [
    { id: 'old-upload-new-arrival', video_url: 'aaaaaaaaaaa', published_at: '2020-01-01', first_seen_at: '2026-09-22T15:00:00Z' },
    { id: 'new-upload-old-arrival', video_url: 'bbbbbbbbbbb', published_at: '2026-01-01', first_seen_at: '2026-09-20T00:00:00Z' },
    { id: 'unknown-arrival', video_url: 'ccccccccccc', published_at: '2026-09-01' },
    { id: 'bad-arrival', video_url: 'ddddddddddd', first_seen_at: 'not-a-date' },
  ];
  assert.deepEqual(selectSingerSongs(songs, [], 'newest', 'all').map(song => song.id),
    ['unknown-arrival', 'new-upload-old-arrival', 'old-upload-new-arrival', 'bad-arrival']);
  assert.deepEqual(selectSingerSongs(songs, [], 'added', 'all').map(song => song.id),
    ['old-upload-new-arrival', 'new-upload-old-arrival']);
  assert.equal(formatFirstSeenAt(songs[0].first_seen_at), '2026/9/23');
  assert.equal(formatFirstSeenAt(songs[3].first_seen_at), null);
});

test('intro songs favor existing curated videos then fill gaps from recent uploads', () => {
  const songs = [
    { id: 'a', video_url: 'aaaaaaaaaaa', published_at: '2023-01-01' },
    { id: 'b', video_url: 'bbbbbbbbbbb', published_at: '2024-01-01' },
    { id: 'c', video_url: 'ccccccccccc', published_at: '2025-01-01' },
    { id: 'd', video_url: 'ddddddddddd' },
  ];
  assert.deepEqual(selectIntroSongs(songs, ['aaaaaaaaaaa', 'missing', 'aaaaaaaaaaa']).songs
    .map(song => song.id), ['a', 'c', 'b']);
  assert.equal(selectIntroSongs(songs, ['aaaaaaaaaaa']).curatedCount, 1);
  assert.deepEqual(selectIntroSongs(songs).songs.map(song => song.id), ['c', 'b', 'a']);
  assert.deepEqual(selectIntroSongs([], ['missing']).songs, []);
});

test('dated contrast uses distinct oldest and newest uploads, not app arrival dates', () => {
  const songs = [
    { id: 'new', video_url: 'aaaaaaaaaaa', published_at: '2026-01-01', first_seen_at: '2026-01-01' },
    { id: 'old', video_url: 'bbbbbbbbbbb', published_at: '2020-01-01', first_seen_at: '2026-09-24' },
    { id: 'middle', video_url: 'ccccccccccc', published_at: '2024-01-01' },
    { id: 'undated', video_url: 'ddddddddddd' },
    { id: 'duplicate', video_url: 'bbbbbbbbbbb', published_at: '2020-01-01' },
  ];
  assert.deepEqual(selectDatedContrast(songs)?.map(song => song.id), ['old', 'new']);
  assert.equal(selectDatedContrast([songs[0], songs[3]]), null);
  assert.equal(selectDatedContrast([{ ...songs[0], video_url: 'eeeeeeeeeee' }, songs[0]]), null);
});

test('tag contrast requires distinct verified video annotations', () => {
  const song = (id, tags, status = 'verified') => ({
    id, video_url: id.repeat(11), published_at: '2026-01-01',
    annotation: { status }, listeningTags: tags.map(tag => ({ id: tag, label: tag })),
  });
  const a = song('a', ['voice-clear']);
  const b = song('b', ['voice-clear']);
  const c = song('c', ['arrangement-piano']);
  const draft = song('d', ['voice-husky'], 'draft');
  assert.deepEqual(selectTagContrast([a, b, c, draft])?.map(item => item.id), ['a', 'c']);
  assert.equal(selectTagContrast([a, b, draft]), null);
});

test('artist tendencies count distinct videos without splitting joint credits', () => {
  const songs = [
    { video_url: 'aaaaaaaaaaa', original_artist_name: '作者A' },
    { video_url: 'aaaaaaaaaaa', original_artist_name: '作者A' },
    { video_url: 'bbbbbbbbbbb', original_artist_name: '作者A' },
    { video_url: 'ccccccccccc', original_artist_name: '作者B / 作者C' },
    { video_url: 'ddddddddddd', original_artist_name: '' },
  ];
  assert.deepEqual(topOriginalArtists(songs), [
    { name: '作者A', count: 2 }, { name: '作者B / 作者C', count: 1 },
  ]);
});

test('confirmed collaborations identify each joint video once without treating uploaders or units as singers', () => {
  const participant = (name, status = 'confirmed') => ({ name, status });
  const joint = { id: 'joint', title: '共演曲', video_url: 'aaaaaaaaaaa',
    published_at: '2025-01-01', singers: ['新名', '相手'],
    source_singer_names: ['旧名', '相手'], channel_title: '投稿専用チャンネル',
    participants: [participant('旧名'), participant('相手')] };
  const songs = [joint, { ...joint, id: 'duplicate' },
    { id: 'other', title: '別の共演曲', video_url: 'bbbbbbbbbbb', published_at: '2026-01-01',
      singers: ['新名', '相手'], source_singer_names: ['旧名', '相手'],
      participants: [participant('旧名'), participant('相手')] },
    { id: 'unverified', video_url: 'ccccccccccc', singers: ['新名', '未確認者'],
      participants: [participant('旧名'), participant('未確認者', 'unverified')] },
    { id: 'unit', video_url: 'ddddddddddd', singers: ['新名', 'ユニットの別メンバー'],
      source_singer_names: ['ユニット'], participants: [participant('旧名', 'unit-expanded'),
        participant('ユニットの別メンバー', 'unit-expanded')] }];
  assert.deepEqual(confirmedCollaborations(songs, ['新名', '旧名']).map(group => ({
    name: group.name, videos: group.songs.map(song => song.video_url),
  })), [{ name: '相手', videos: ['bbbbbbbbbbb', 'aaaaaaaaaaa'] }]);
  assert.deepEqual(confirmedCollaborations(songs, ['相手']).map(group => ({
    name: group.name, videos: group.songs.map(song => song.video_url),
  })), [{ name: '旧名', videos: ['bbbbbbbbbbb', 'aaaaaaaaaaa'] }]);
});

test('renames, unit expansion, shared uploader and repeat covers retain distinct identities', () => {
  const registry = new SingerRegistry([
    { id: 'singer-aaaaaaaaaaaa', name: '新名', legacyRefs: ['旧名'], officialChannelIds: [] },
    { id: 'singer-bbbbbbbbbbbb', name: '相手', legacyRefs: [], officialChannelIds: [] },
  ]);
  const make = (video_id, song_title, singers, source_singer_names, participants = []) => ({
    video_id, video_title: song_title, song_title, original_artist_name: '作者',
    singers, source_singer_names, participants, channel_title: '共同投稿チャンネル',
  });
  const videos = [
    make('aaaaaaaaaaa', '同じ原曲', ['旧名'], ['旧名']),
    make('bbbbbbbbbbb', '同じ原曲', ['新名'], ['新名']),
    make('ccccccccccc', '共演曲', ['旧名', '相手'], ['旧名', '相手'], [
      { name: '旧名', status: 'confirmed' }, { name: '相手', status: 'confirmed' },
    ]),
    make('ddddddddddd', 'ユニット曲', ['ユニット'], ['ユニット'], [
      { name: '新名', status: 'unit-expanded' }, { name: '相手', status: 'unit-expanded' },
    ]),
  ];
  const catalog = createCatalog(videos, [], registry, names => names.flatMap(name =>
    name === 'ユニット' ? ['新名', '相手'] : [name]));
  assert.equal(registry.resolve('旧名'), registry.resolve('新名'));
  assert.equal(registry.resolve('共同投稿チャンネル'), undefined);
  assert.equal(catalog.videos.get('ddddddddddd').singerIds[0], registry.resolve('新名'));
  assert.equal(catalog.originals.get(catalog.videos.get('aaaaaaaaaaa').originalKey).length, 2);

  const songs = Array.from(catalog.videos.values(), video => ({
    ...video, id: video.video_id, video_url: video.video_id, title: video.song_title,
    source_singer_names: video.sourceSingerNames,
  }));
  assert.deepEqual(selectSingerSongs(songs, ['新名', '旧名'], 'newest', 'solo')
    .map(song => song.video_url), ['aaaaaaaaaaa', 'bbbbbbbbbbb']);
  assert.deepEqual(selectSingerSongs(songs, ['新名', '旧名'], 'newest', 'collab')
    .map(song => song.video_url), ['ccccccccccc']);
  assert.deepEqual(confirmedCollaborations(songs, ['新名', '旧名'])
    .map(group => [group.name, group.songs.map(song => song.video_url)]),
  [['相手', ['ccccccccccc']]]);
});

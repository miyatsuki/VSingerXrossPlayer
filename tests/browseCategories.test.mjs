import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const similarityUrl = moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url));
const groupsUrl = moduleUrl(new URL('../src/utils/browseGroups.ts', import.meta.url), {
  './singerSimilarity': similarityUrl,
});
const { buildBrowseCategories } = await import(moduleUrl(new URL('../src/domain/browseCategories.ts', import.meta.url), {
  '../utils/browseGroups': groupsUrl,
}));

test('category construction keeps homonymous originals and shared videos distinct', () => {
  const videos = [
    { video_id: 'aaaaaaaaaaa', video_title: '同名曲', song_title: '同名曲',
      original_song_id: 'original-a', singers: ['A', 'A', 'B'] },
    { video_id: 'bbbbbbbbbbb', video_title: '同名曲', song_title: '同名曲',
      original_song_id: 'original-b', singers: ['B'] },
  ];
  const singerA = { id: 'singer-a', name: 'A', avatar_url: '', tags: [] };
  const singerB = { id: 'singer-b', name: 'B', avatar_url: '', tags: [] };
  const songsByVideo = new Map([
    ['aaaaaaaaaaa', { id: 'aaaaaaaaaaa', title: '同名曲', video_url: 'aaaaaaaaaaa',
      singer_id: 'singer-a', original_artist_name: '作者' }],
    ['bbbbbbbbbbb', { id: 'bbbbbbbbbbb', title: '同名曲', video_url: 'bbbbbbbbbbb',
      singer_id: 'singer-b', original_artist_name: '作者' }],
  ]);
  const categories = buildBrowseCategories(videos, [], songsByVideo, [singerA, singerB],
    new Map([['singer-a', singerA], ['singer-b', singerB]]),
    new Map([['A', singerA], ['B', singerB]]));
  assert.deepEqual(categories.songs.map(category => category.id),
    ['cat_song_id:original-a', 'cat_song_id:original-b']);
  assert.deepEqual(categories.singers.map(category => category.items.map(song => song.video_url)),
    [['aaaaaaaaaaa'], ['aaaaaaaaaaa', 'bbbbbbbbbbb']]);
  assert.equal(categories.artists[0].items.length, 2);
  assert.equal(songsByVideo.get('aaaaaaaaaaa').singer_id, 'singer-a');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const listeningTagsUrl = moduleUrl(new URL('../src/domain/listeningTags.ts', import.meta.url));
const { BrowseState, filterBrowseCategories } = await import(moduleUrl(new URL('../src/state/browseState.ts', import.meta.url), {
  '../domain/listeningTags': listeningTagsUrl,
}));

const songs = [
  { id: 'a', title: '夜の歌', video_url: 'aaaaaaaaaaa', singer_id: 'singer-a', singers: ['A'],
    original_artist_name: '作者', annotation: { status: 'verified', tagIds: ['mood-night'] } },
  { id: 'b', title: '朝の歌', video_url: 'bbbbbbbbbbb', singer_id: 'singer-b', singers: ['B'],
    original_artist_name: '作者', annotation: { status: 'draft', tagIds: ['mood-night'] } },
];
const source = [{ id: 'category', title: '日本語の曲', type: 'songs', tags: [], items: songs }];
const singers = new Map([['singer-a', { name: 'A' }], ['singer-b', { name: 'B' }]]);
const tags = new Map([['mood-night', { id: 'mood-night', kind: 'mood' }]]);
const filters = {
  mode: 'songs', searchText: '夜', selectedTag: '', selectedArtist: '作者', unseenOnly: false,
  selectedListeningTagIds: new Set(['mood-night']),
};

test('browse filters combine Japanese search, artist and verified listening tags', () => {
  const result = filterBrowseCategories(source, filters, singers, new Map(), tags, new Set());
  assert.deepEqual(result.categories[0].items.map(song => song.id), ['a']);
  assert.equal(result.activeListeningTagGroups, 1);
  assert.equal(source[0].items.length, 2);
});

test('unseen filter excludes played videos without changing other browse state', () => {
  const result = filterBrowseCategories(source, { ...filters, unseenOnly: true },
    singers, new Map(), tags, new Set(['aaaaaaaaaaa']));
  assert.deepEqual(result.categories, []);
  assert.equal(filters.unseenOnly, false);
});

test('route restore keeps only available filters and opening a singer clears filters that could hide them', () => {
  const state = new BrowseState();
  state.restore({ kind: 'browse', group: 'artists', query: '  Ｎｉｇｈｔ  ',
    tag: 'label-a', artist: '作者', unseen: true,
    listeningTags: ['mood-night', 'retired-tag'] },
  new Set(['label-a']), new Set(['作者']), new Set(['mood-night']));
  assert.equal(state.group, 'artists');
  assert.equal(state.searchText, 'night');
  assert.deepEqual([...state.selectedListeningTagIds], ['mood-night']);
  assert.equal(state.toRoute('cat', 'aaaaaaaaaaa').unseen, true);
  state.openSinger();
  assert.equal(state.group, 'singers');
  assert.equal(state.searchText, '');
  assert.equal(state.unseenOnly, false);
  assert.equal(state.selectedListeningTagIds.size, 0);
  assert.equal(state.toRoute().tag, '');
});

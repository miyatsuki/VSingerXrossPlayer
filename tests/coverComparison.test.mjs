import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { sortCovers, uniqueCoverVideoIds, selectComparisonEntries } = await import(moduleUrl(new URL('../src/utils/coverComparison.ts', import.meta.url)));
const resolverUrl = moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url));
const { groupVideosByOriginal } = await import(moduleUrl(new URL('../src/utils/browseGroups.ts', import.meta.url), {
  './singerSimilarity': resolverUrl,
}));

test('comparison order is stable and a collaboration counts as one video', () => {
  const covers = [
    { id: 'b', video_url: 'bbbbbbbbbbb', singers: ['歌手B', '歌手C'], published_at: '2024-02-01' },
    { id: 'a', video_url: 'aaaaaaaaaaa', singers: ['歌手A'], published_at: '2025-01-01' },
    { id: 'c', video_url: 'bbbbbbbbbbb', singers: ['歌手B', '歌手C'], published_at: '2024-02-01' },
  ];
  assert.deepEqual(sortCovers(covers, 'newest').map(song => song.id), ['a', 'b', 'c']);
  assert.deepEqual(sortCovers(covers, 'oldest').map(song => song.id), ['b', 'c', 'a']);
  assert.deepEqual(sortCovers(covers, 'singer').map(song => song.id), ['a', 'b', 'c']);
  assert.deepEqual(uniqueCoverVideoIds(covers), ['bbbbbbbbbbb', 'aaaaaaaaaaa']);
});

test('comparison selection follows displayed order and attaches only each video’s chosen moment', () => {
  const songs = [
    { id: 'b', video_url: 'bbbbbbbbbbb' },
    { id: 'a', video_url: 'aaaaaaaaaaa' },
    { id: 'c', video_url: 'ccccccccccc' },
  ];
  const moments = [
    { id: 'for-a', videoId: 'aaaaaaaaaaa', startSeconds: 24 },
    { id: 'for-b', videoId: 'bbbbbbbbbbb', startSeconds: 80 },
  ];
  const selected = selectComparisonEntries(songs, new Set(['aaaaaaaaaaa', 'bbbbbbbbbbb']),
    new Map([['aaaaaaaaaaa', 'for-a']]), moments);
  assert.deepEqual(selected.map(entry => entry.song.video_url), ['bbbbbbbbbbb', 'aaaaaaaaaaa']);
  assert.deepEqual(selected.map(entry => entry.moment?.startSeconds), [undefined, 24]);
  assert.throws(() => selectComparisonEntries(songs, new Set(['aaaaaaaaaaa']), new Map(), moments));
});

test('same-name originals, repeat posts, collaborators and removed videos remain separate', () => {
  const videos = [
    { video_id: 'aaaaaaaaaaa', song_title: '同じ名', original_song_id: 'song-a', singers: ['歌手A'], published_at: '2025-01-01' },
    { video_id: 'bbbbbbbbbbb', song_title: '同じ名', original_song_id: 'song-a', singers: ['歌手A'], published_at: '2025-02-01' },
    { video_id: 'ccccccccccc', song_title: '同じ名', original_song_id: 'song-a', singers: ['歌手A', '歌手B'], published_at: '2025-03-01' },
    { video_id: 'ddddddddddd', song_title: '同じ名', original_song_id: 'song-b', singers: ['歌手C'], published_at: '2025-04-01' },
    { video_id: 'eeeeeeeeeee', video_title: '同じ名', singers: ['歌手D'] },
    { video_id: 'fffffffffff', song_title: '同じ名', singers: ['歌手E'] },
  ];
  const groups = groupVideosByOriginal(videos, []);
  assert.deepEqual(groups.get('id:song-a').videoIds, ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc']);
  assert.deepEqual(groups.get('id:song-b').videoIds, ['ddddddddddd']);
  assert.deepEqual(groups.get('video:eeeeeeeeeee').videoIds, ['eeeeeeeeeee']);
  assert.deepEqual(groups.get('title:同じ名').videoIds, ['fffffffffff']);

  const covers = videos.slice(0, 3).map(video => ({
    id: video.video_id, video_url: video.video_id, singers: video.singers, published_at: video.published_at,
  }));
  assert.deepEqual(sortCovers(covers, 'newest').map(song => song.video_url),
    ['ccccccccccc', 'bbbbbbbbbbb', 'aaaaaaaaaaa']);
  assert.deepEqual(uniqueCoverVideoIds(covers), ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc']);
  const selected = selectComparisonEntries(covers,
    new Set(['aaaaaaaaaaa', 'ccccccccccc', 'xxxxxxxxxxx']), new Map(), []);
  assert.deepEqual(selected.map(entry => entry.song.video_url), ['aaaaaaaaaaa', 'ccccccccccc']);
});

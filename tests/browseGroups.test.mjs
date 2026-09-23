import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const resolverUrl = moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url));
const browseUrl = moduleUrl(new URL('../src/utils/browseGroups.ts', import.meta.url), {
  './singerSimilarity': resolverUrl,
});
const { groupVideosByOriginal } = await import(browseUrl);

test('keeps homonymous originals separate and combines curated aliases', () => {
  const catalog = [{
    id: 'original-a', title: '正式名', artist: '作者A',
    aliases: [{ title: '別名', artist: '作者A' }],
  }];
  const groups = groupVideosByOriginal([
    { video_id: 'one', video_title: 'Cover one', song_title: '別名', original_artist_name: '作者A' },
    { video_id: 'two', video_title: 'Cover two', song_title: '正式名', original_artist_name: '作者A' },
    { video_id: 'three', video_title: 'Cover three', song_title: '正式名', original_artist_name: '作者B' },
    { video_id: 'four', video_title: 'Cover four', song_title: '正式名', original_artist_name: '作者A', original_song_id: 'other-id' },
  ], catalog);
  assert.deepEqual(groups.get('id:original-a'), {
    title: '正式名', artist: '作者A', videoIds: ['one', 'two'],
  });
  assert.deepEqual(groups.get('id:other-id').videoIds, ['four']);
  assert.equal(groups.size, 3);
});

test('uses a separate group for videos without an identified original', () => {
  const groups = groupVideosByOriginal([
    { video_id: 'one', video_title: '同名動画' },
    { video_id: 'two', video_title: '同名動画' },
  ], []);
  assert.deepEqual([...groups.keys()], ['video:one', 'video:two']);
});

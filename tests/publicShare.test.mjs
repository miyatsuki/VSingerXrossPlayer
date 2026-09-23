import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { moduleUrl } from './loadTypeScript.mjs';
import { sharePage, generateSharePages } from '../scripts/generate-share-pages.mjs';

const { publicSharePath, appHashHref } = await import(moduleUrl(new URL('../src/utils/publicShare.ts', import.meta.url)));

test('public share pages use the same safe path as the app and escape catalog text', () => {
  const id = 'id:original:日本語';
  const page = sharePage({ kind: 'song', id, title: '<曲&名>', description: 'A "歌" & B' });
  assert.equal(page.path, publicSharePath('song', id));
  assert.match(page.html, /&lt;曲&amp;名&gt;/);
  assert.match(page.html, /A &quot;歌&quot; &amp; B/);
  assert.match(page.html, /og:image/);
  assert.match(page.html, /#\/song\/id%3Aoriginal%3A/);
  assert.match(page.html, /href="\/#\/song\/id%3Aoriginal%3A/);
  assert.doesNotMatch(page.html, /<曲&名>/);
  assert.equal(appHashHref('song', 'title:同じ名'), '/#/song/title%3A%E5%90%8C%E3%81%98%E5%90%8D');
});

test('static pages include only public originals and registered singers from the snapshot', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vsxp-share-'));
  try {
    const videos = [
      { video_id: 'aaaaaaaaaaa', original_song_id: 'original-a', original_song_title: '曲A',
        original_artist_name: '作者', singers: ['歌い手'] },
      { video_id: 'bbbbbbbbbbb', original_song_id: 'original-a', original_song_title: '曲A',
        original_artist_name: '作者', singers: ['歌い手'] },
      { video_id: 'ddddddddddd', original_song_id: 'original-b', video_title: '動画名だけの歌唱',
        singers: ['歌い手'] },
      { video_id: 'ccccccccccc', singers: ['未登録'] },
    ];
    const count = generateSharePages(dir, videos, [], [
      { id: 'singer-123', name: '歌い手', legacyRefs: [] },
      { id: 'singer-456', name: '動画なし', legacyRefs: [] },
    ]);
    assert.equal(count, 3);
    const songPath = publicSharePath('song', 'id:original-a');
    const singerPath = publicSharePath('singer', 'singer-123');
    assert.match(readFileSync(join(dir, songPath.slice(1)), 'utf8'), /2本のカバー/);
    assert.match(readFileSync(join(dir, publicSharePath('song', 'id:original-b').slice(1)), 'utf8'),
      /動画名だけの歌唱/);
    assert.match(readFileSync(join(dir, singerPath.slice(1)), 'utf8'), /収録歌唱3本/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

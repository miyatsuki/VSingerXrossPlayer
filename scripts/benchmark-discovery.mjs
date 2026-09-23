import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { moduleUrl } from '../tests/loadTypeScript.mjs';

const { SingerSimilarity } = await import(moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url)));
const source = JSON.parse(readFileSync(new URL('../public/data/videos.json', import.meta.url), 'utf8'));
const catalog = JSON.parse(readFileSync(new URL('../public/original-songs.json', import.meta.url), 'utf8'));
const requested = process.argv[2] || 'real';
if (!['real', '1000', '5000', '1000-wide', '5000-wide'].includes(requested)) {
  throw new Error('Usage: node scripts/benchmark-discovery.mjs [real|1000|5000|1000-wide|5000-wide]');
}
const wide = requested.endsWith('-wide');
const videos = requested === 'real' ? source : Array.from({ length: Number.parseInt(requested, 10) }, (_, index) => {
  const { original_song_id: _ignored, ...video } = source[index % source.length];
  return {
    ...video,
    video_id: `bench${String(index).padStart(6, '0')}`,
    song_title: `拡大fixture曲${index}`,
    original_song_title: `拡大fixture曲${index}`,
    original_artist_name: `拡大fixture作者${Math.floor(index / 4)}`,
    ...(wide ? { singers: [`拡大fixture歌い手${index}`] } : {}),
  };
});
const marks = [];
let previous = performance.now();
const measure = name => {
  const now = performance.now();
  marks.push([name, Math.round(now - previous)]);
  previous = now;
};
const index = new SingerSimilarity(videos, requested === 'real' ? catalog : []);
measure('index');
index.createMap();
measure('singerMap');
index.createSongMap();
measure('songMap');
index.createArtistMap();
measure('artistMap');
index.findSimilar(videos[0].singers?.[0] || '', 5);
measure('recommendations');
process.stdout.write(`${JSON.stringify({
  fixture: requested, videos: videos.length, singers: index.repertoires.size,
  songs: index.songProfiles.size, artists: index.artistProfiles.size,
  milliseconds: Object.fromEntries(marks), memoryMiB: Math.round(process.memoryUsage().rss / 1024 / 1024),
})}\n`);

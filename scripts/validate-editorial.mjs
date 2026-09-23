import { readFileSync } from 'node:fs';
import { moduleUrl } from '../tests/loadTypeScript.mjs';

const { parseEditorialCollections } = await import(moduleUrl(new URL('../src/domain/editorialCollections.ts', import.meta.url)));
const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const videos = readJson('../public/data/videos.json');
const singers = readJson('../public/singer-profiles.json');
const originals = readJson('../public/original-songs.json');
const collections = parseEditorialCollections(readJson('../public/editorial-collections.json'), {
  videoIds: new Set(videos.map(video => video.video_id)),
  singerIds: new Set(singers.map(singer => singer.id)),
  originalSongIds: new Set(originals.map(original => original.id)),
  durations: new Map(videos.filter(video => typeof video.duration === 'number')
    .map(video => [video.video_id, video.duration])),
});
process.stdout.write(`編集特集 ${collections.length}件（公開 ${collections.filter(item => item.status === 'published').length}件）を検証しました。\n`);

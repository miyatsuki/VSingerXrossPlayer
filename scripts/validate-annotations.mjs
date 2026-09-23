import { readFileSync } from 'node:fs';
import { moduleUrl } from '../tests/loadTypeScript.mjs';

const { parseListeningTags, parseVideoAnnotations } = await import(moduleUrl(new URL('../src/domain/listeningTags.ts', import.meta.url)));
const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const tags = parseListeningTags(readJson('../public/listening-tags.json'));
const videos = readJson('../public/data/videos.json');
const annotations = parseVideoAnnotations(readJson('../public/video-annotations.json'), tags,
  new Set(videos.map(video => video.video_id)),
  new Map(videos.filter(video => typeof video.duration === 'number')
    .map(video => [video.video_id, video.duration])));
process.stdout.write(`タグ ${tags.length}件、動画注釈 ${annotations.length}件（確認済み ${annotations.filter(item => item.status === 'verified').length}件）を検証しました。\n`);

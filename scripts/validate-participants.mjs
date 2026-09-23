import { readFileSync } from 'node:fs';
import { moduleUrl } from '../tests/loadTypeScript.mjs';

const { parseVideoParticipants } = await import(moduleUrl(new URL('../src/domain/videoParticipants.ts', import.meta.url)));
const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const videos = readJson('../public/data/videos.json');
const records = parseVideoParticipants(readJson('../public/video-participants.json'),
  new Set(videos.map(video => video.video_id)));
const namesByVideo = new Map(videos.map(video => [video.video_id, new Set(video.singers || [])]));
for (const record of records) {
  for (const participant of record.participants) {
    if (!namesByVideo.get(record.videoId)?.has(participant.name)) {
      throw new Error(`参加者は登録済み歌い手と一致しません: ${record.videoId}/${participant.name}`);
    }
  }
}
const confirmed = records.flatMap(record => record.participants).filter(item => item.status === 'confirmed').length;
process.stdout.write(`参加者の編集記録 ${records.length}動画、確認済み ${confirmed}人を検証しました。\n`);

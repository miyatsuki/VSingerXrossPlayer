import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { moduleUrl } from '../tests/loadTypeScript.mjs';

const { parseListeningTags, parseVideoAnnotations } = await import(moduleUrl(new URL('../src/domain/listeningTags.ts', import.meta.url)));

export function mergeReviewedAnnotations(candidates, reviews, existing, tags, videos) {
  if (!Array.isArray(candidates) || !Array.isArray(reviews)) throw new Error('候補と確認記録は配列です');
  const videoIds = new Set(videos.map(video => video.video_id));
  const durations = new Map(videos.filter(video => typeof video.duration === 'number')
    .map(video => [video.video_id, video.duration]));
  const tagIds = new Set(tags.map(tag => tag.id));
  const current = new Map(parseVideoAnnotations(existing, tags, videoIds, durations)
    .map(annotation => [annotation.videoId, annotation]));
  const byVideo = new Map(candidates.map(candidate => [candidate.videoId, candidate]));
  if (byVideo.size !== candidates.length) throw new Error('候補に動画IDの重複があります');
  const reviewed = new Set();
  let approved = 0;
  for (const review of reviews) {
    if (!review || typeof review !== 'object' || typeof review.videoId !== 'string'
      || reviewed.has(review.videoId) || !['approved', 'rejected'].includes(review.decision)) {
      throw new Error('確認記録の形式または動画IDの重複が不正です');
    }
    reviewed.add(review.videoId);
    const candidate = byVideo.get(review.videoId);
    if (!candidate || candidate.status !== 'success'
      || candidate.schemaVersion !== 1 || candidate.input?.kind !== 'youtube-video-audio'
      || candidate.input.url !== `https://www.youtube.com/watch?v=${review.videoId}`
      || typeof candidate.model !== 'string' || !candidate.model.trim()
      || !Number.isInteger(candidate.pipelineVersion) || candidate.pipelineVersion < 1
      || !Number.isFinite(Date.parse(candidate.analyzedAt))
      || !candidate.suggestion || !Array.isArray(candidate.suggestion.tagIds)
      || candidate.analyzedAt !== review.candidateAnalyzedAt) {
      throw new Error(`有効な動画入力の候補がありません: ${review.videoId}`);
    }
    if (review.decision === 'rejected') continue;
    if (current.get(review.videoId)?.status === 'verified') {
      throw new Error(`確認済みの注釈は自動上書きしません: ${review.videoId}`);
    }
    if (!videoIds.has(review.videoId) || typeof review.reviewedAt !== 'string'
      || !Number.isFinite(Date.parse(review.reviewedAt))
      || review.listenedUrl !== candidate.input.url
      || !Array.isArray(review.tagIds) || !review.tagIds.length
      || review.tagIds.some(id => !tagIds.has(id))
      || typeof review.summary !== 'string' || !review.summary.trim()) {
      throw new Error(`実動画の確認記録が不足しています: ${review.videoId}`);
    }
    const annotation = {
      schemaVersion: 1, videoId: review.videoId,
      tagIds: review.tagIds, summary: review.summary.trim(),
      authorType: 'ai', status: 'verified',
      sourceUrls: [review.listenedUrl], updatedAt: review.reviewedAt,
      reviewedAt: review.reviewedAt,
      ...(review.moments === undefined ? {} : { moments: review.moments }),
    };
    parseVideoAnnotations([annotation], tags, videoIds, durations);
    current.set(review.videoId, annotation);
    approved++;
  }
  return { annotations: [...current.values()], approved, rejected: reviews.length - approved };
}

function main(argv) {
  const args = new Map();
  for (let index = 0; index < argv.length; index += 2) {
    if (!argv[index]?.startsWith('--') || !argv[index + 1]) throw new Error('引数が不正です');
    args.set(argv[index], argv[index + 1]);
  }
  const candidatePath = args.get('--candidates');
  const reviewPath = args.get('--reviews');
  if (!candidatePath || !reviewPath) throw new Error('--candidates と --reviews を指定してください');
  const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
  const root = new URL('../public/', import.meta.url);
  const tags = parseListeningTags(readJson(new URL('listening-tags.json', root)));
  const videos = readJson(new URL('data/videos.json', root));
  const output = new URL('video-annotations.json', root);
  const result = mergeReviewedAnnotations(readJson(resolve(candidatePath)),
    readJson(resolve(reviewPath)), readJson(output), tags, videos);
  if (args.get('--write') === 'yes') {
    const temporary = new URL('video-annotations.json.tmp', root);
    writeFileSync(temporary, `${JSON.stringify(result.annotations, null, 2)}\n`);
    renameSync(temporary, output);
  }
  process.stdout.write(`${result.approved}件採用、${result.rejected}件見送り。${args.get('--write') === 'yes' ? '公開注釈ファイルを更新しました。' : 'プレビューのみで公開ファイルは変更していません。'}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}

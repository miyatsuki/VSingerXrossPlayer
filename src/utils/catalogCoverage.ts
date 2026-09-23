import type { ApiVideo } from '../api/client';
import { OriginalSongResolver } from './singerSimilarity';
import type { OriginalSong } from './singerSimilarity';
import type { VideoAnnotation } from '../domain/listeningTags';

export interface CoverageReport {
  videos: number;
  originalGroups: number;
  multiCoverOriginals: number;
  provisionalOriginals: number;
  unresolvedVideos: number;
  singerCount: number;
  singersUnderThreeVideos: number;
  collaborationOnlyPairs: number;
  metadata: Record<string, number>;
  analysis: { notAnalyzed: number; characteristicsSuccess: number; characteristicsError: number;
    chorusSuccess: number; chorusError: number; retainedCharacteristics: number };
  annotations: { verifiedVideos: number; draftVideos: number; tagCounts: { id: string; count: number }[] };
  singerVideos: { name: string; videoCount: number }[];
}

export function summarizeCatalog(videos: ApiVideo[], originals: OriginalSong[],
  annotations: readonly VideoAnnotation[] = []): CoverageReport {
  const resolver = new OriginalSongResolver(originals);
  const byOriginal = new Map<string, Set<string>>();
  const bySinger = new Map<string, Set<string>>();
  const bySingerOriginal = new Map<string, Map<string, Set<string>>>();
  let provisionalOriginals = 0;
  let unresolvedVideos = 0;
  const metadata: Record<string, number> = {
    publishedAt: 0, thumbnail: 0, duration: 0, tags: 0, aiStats: 0, commentCloud: 0, chorus: 0,
  };
  const analysis = { notAnalyzed: 0, characteristicsSuccess: 0, characteristicsError: 0,
    chorusSuccess: 0, chorusError: 0, retainedCharacteristics: 0 };
  for (const video of videos) {
    const resolved = resolver.resolve(video);
    const key = resolved?.key || `video:${video.video_id}`;
    if (resolved?.song.provisional) provisionalOriginals += 1;
    if (!resolved) unresolvedVideos += 1;
    const memberIds = byOriginal.get(key) || new Set<string>();
    memberIds.add(video.video_id);
    byOriginal.set(key, memberIds);
    for (const name of new Set(video.singers || [])) {
      if (!name.trim()) continue;
      const videoIds = bySinger.get(name) || new Set<string>();
      videoIds.add(video.video_id);
      bySinger.set(name, videoIds);
      const originalsForSinger = bySingerOriginal.get(name) || new Map<string, Set<string>>();
      const singerVideoIds = originalsForSinger.get(key) || new Set<string>();
      singerVideoIds.add(video.video_id);
      originalsForSinger.set(key, singerVideoIds);
      bySingerOriginal.set(name, originalsForSinger);
    }
    if (video.published_at) metadata.publishedAt += 1;
    if (video.thumbnail_url) metadata.thumbnail += 1;
    if (typeof video.duration === 'number') metadata.duration += 1;
    if (video.tags?.length) metadata.tags += 1;
    if (video.ai_stats) metadata.aiStats += 1;
    if (video.comment_cloud?.length) metadata.commentCloud += 1;
    if (typeof video.chorus_start_time === 'number') metadata.chorus += 1;
    const provenance = video.analysis_provenance;
    if (!provenance) analysis.notAnalyzed += 1;
    else {
      if (provenance.characteristics.status === 'success') analysis.characteristicsSuccess += 1;
      else analysis.characteristicsError += 1;
      if (provenance.chorus.status === 'success') analysis.chorusSuccess += 1;
      else analysis.chorusError += 1;
      if (provenance.characteristics.status === 'error' && video.ai_stats) analysis.retainedCharacteristics += 1;
    }
  }
  let collaborationOnlyPairs = 0;
  const singerNames = Array.from(bySinger.keys());
  for (let left = 0; left < singerNames.length; left += 1) {
    for (let right = left + 1; right < singerNames.length; right += 1) {
      const first = bySingerOriginal.get(singerNames[left])!;
      const second = bySingerOriginal.get(singerNames[right])!;
      let shared = false;
      let independent = false;
      for (const [key, firstVideos] of first) {
        const secondVideos = second.get(key);
        if (!secondVideos) continue;
        shared = true;
        if (new Set([...firstVideos, ...secondVideos]).size > 1) { independent = true; break; }
      }
      if (shared && !independent) collaborationOnlyPairs += 1;
    }
  }
  const singerVideos = Array.from(bySinger, ([name, ids]) => ({ name, videoCount: ids.size }))
    .sort((a, b) => a.videoCount - b.videoCount || a.name.localeCompare(b.name, 'ja'));
  const publicIds = new Set(videos.map(video => video.video_id));
  const tagCounts = new Map<string, number>();
  for (const annotation of annotations) {
    if (annotation.status !== 'verified' || !publicIds.has(annotation.videoId)) continue;
    for (const id of annotation.tagIds) tagCounts.set(id, (tagCounts.get(id) || 0) + 1);
  }
  return {
    videos: videos.length,
    originalGroups: byOriginal.size,
    multiCoverOriginals: Array.from(byOriginal.values()).filter(ids => ids.size >= 2).length,
    provisionalOriginals,
    unresolvedVideos,
    singerCount: bySinger.size,
    singersUnderThreeVideos: singerVideos.filter(singer => singer.videoCount < 3).length,
    collaborationOnlyPairs,
    metadata,
    analysis,
    annotations: {
      verifiedVideos: annotations.filter(item => item.status === 'verified' && publicIds.has(item.videoId)).length,
      draftVideos: annotations.filter(item => item.status === 'draft' && publicIds.has(item.videoId)).length,
      tagCounts: Array.from(tagCounts, ([id, count]) => ({ id, count }))
        .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)),
    },
    singerVideos,
  };
}

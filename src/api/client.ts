import { parseOriginalSongs } from '../utils/singerSimilarity';
import type { OriginalSong } from '../utils/singerSimilarity';
import type { AIStats, CommentWord, VideoAnalysisProvenance } from '../types';
import { parseSingerProfiles, SingerProfile } from '../domain/catalog';
import { parseListeningTags, parseVideoAnnotations } from '../domain/listeningTags';
import type { ListeningTag, VideoAnnotation } from '../domain/listeningTags';
import { parseEditorialCollections } from '../domain/editorialCollections';
import type { EditorialCollection, EditorialReferences } from '../domain/editorialCollections';
import { parseVideoParticipants } from '../domain/videoParticipants';
import type { VideoParticipant } from '../domain/videoParticipants';
import { parseCatalogManifest, parseCatalogSnapshot } from '../domain/catalogSnapshot';
import { parseOriginalSongDetails } from '../domain/originalSongDetails';
import type { OriginalSongDetail } from '../domain/originalSongDetails';

export interface ApiVideo {
  video_id: string;
  video_title: string;
  channel_id?: string;
  description?: string;
  duration?: number;
  published_at?: string;
  first_seen_at?: string;
  metadata_updated_at?: string;
  song_title?: string;
  original_song_id?: string;
  original_song_title?: string;
  original_artist_name?: string;
  singers?: string[];
  source_singer_names?: string[];
  participants?: VideoParticipant[];
  tags?: string[];
  ai_stats?: AIStats;
  analysis_provenance?: VideoAnalysisProvenance;
  comment_cloud?: CommentWord[];
  chorus_start_time?: number;  // サビ開始時間（秒）
  chorus_end_time?: number;    // サビ終了時間（秒）
  thumbnail_url?: string;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  channel_title?: string;
}

export interface ApiSingerSummary {
  name: string;
  video_count: number;
  latest_video_id?: string;
  avatar_url?: string;
}

export interface SingerMetadata {
  aliases: Record<string, string>;
  units: Record<string, string[]>;
  tags: Record<string, string[]>;
  artistTags: Record<string, string[]>;
}

async function readPublicJson(response: Response, filename: string): Promise<unknown> {
  try { return await response.json(); }
  catch { throw new Error(`${filename}のJSON形式が不正です`); }
}

export async function fetchSingerMetadata(): Promise<SingerMetadata> {
  const response = await fetch(`${import.meta.env.BASE_URL}singer-metadata.json`);
  if (!response.ok) throw new Error(`Failed to fetch singer metadata: ${response.status}`);
  return readPublicJson(response, 'singer-metadata.json') as Promise<SingerMetadata>;
}

export async function fetchCatalogSnapshot(): Promise<{ videos: ApiVideo[]; singers: ApiSingerSummary[] }> {
  const manifestResponse = await fetch(`${import.meta.env.BASE_URL}data/manifest.json`, { cache: 'no-store' });
  if (!manifestResponse.ok) throw new Error(`カタログの更新情報を取得できませんでした（HTTP ${manifestResponse.status}）。少し待って再読み込みしてください。`);
  const manifest = parseCatalogManifest(await manifestResponse.json());
  const snapshotResponse = await fetch(`${import.meta.env.BASE_URL}data/snapshots/${manifest.snapshotId}.json`);
  if (!snapshotResponse.ok) throw new Error(`カタログ本体を取得できませんでした（HTTP ${snapshotResponse.status}）。少し待って再読み込みしてください。`);
  const snapshot = parseCatalogSnapshot(await snapshotResponse.json(), manifest);
  return { videos: snapshot.videos, singers: snapshot.singers };
}

export async function fetchSingerProfiles(): Promise<SingerProfile[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}singer-profiles.json`);
  if (!response.ok) throw new Error(`Failed to fetch singer profiles: ${response.status}`);
  return parseSingerProfiles(await readPublicJson(response, 'singer-profiles.json'));
}

export async function fetchVideoParticipants(videoIds: ReadonlySet<string>): Promise<Map<string, VideoParticipant[]>> {
  const response = await fetch(`${import.meta.env.BASE_URL}video-participants.json`);
  if (!response.ok) throw new Error(`Failed to fetch video participants: ${response.status}`);
  return new Map(parseVideoParticipants(await response.json(), videoIds)
    .map(record => [record.videoId, record.participants]));
}

export async function fetchVerifiedAnnotations(videoIds: Set<string>, durations: ReadonlyMap<string, number>): Promise<{
  tags: ListeningTag[]; annotations: VideoAnnotation[];
}> {
  const [tagsResponse, annotationsResponse] = await Promise.all([
    fetch(`${import.meta.env.BASE_URL}listening-tags.json`),
    fetch(`${import.meta.env.BASE_URL}video-annotations.json`),
  ]);
  if (!tagsResponse.ok || !annotationsResponse.ok) throw new Error('歌唱タグを読み込めませんでした');
  const tags = parseListeningTags(await tagsResponse.json());
  const annotations = parseVideoAnnotations(await annotationsResponse.json(), tags, videoIds, durations)
    .filter(item => item.status === 'verified');
  return { tags, annotations };
}

export async function fetchEditorialCollections(refs: EditorialReferences): Promise<EditorialCollection[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}editorial-collections.json`);
  if (!response.ok) throw new Error(`Failed to fetch editorial collections: ${response.status}`);
  return parseEditorialCollections(await response.json(), refs, false)
    .filter(collection => collection.status === 'published');
}

export async function fetchOriginalSongs(): Promise<OriginalSong[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}original-songs.json`);
  if (!res.ok) throw new Error(`Failed to fetch original song catalog: ${res.status}`);
  return parseOriginalSongs(await readPublicJson(res, 'original-songs.json'));
}

export async function fetchOriginalSongDetails(knownOriginalKeys: ReadonlySet<string>): Promise<Map<string, OriginalSongDetail>> {
  const response = await fetch(`${import.meta.env.BASE_URL}original-song-details.json`);
  if (!response.ok) throw new Error(`Failed to fetch original song details: ${response.status}`);
  return parseOriginalSongDetails(await response.json(), knownOriginalKeys);
}

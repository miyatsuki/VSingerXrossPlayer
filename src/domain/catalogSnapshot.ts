import type { ApiSingerSummary, ApiVideo } from '../api/client';

export interface CatalogManifest {
  schemaVersion: 1;
  snapshotId: string;
  generatedAt: string;
  videoCount: number;
  singerCount: number;
}

export interface CatalogSnapshot {
  schemaVersion: 1;
  generatedAt: string;
  videos: ApiVideo[];
  singers: ApiSingerSummary[];
}

const snapshotIdPattern = /^[a-f0-9]{20}$/;

function validAnalysisProvenance(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const raw = value as Record<string, unknown>;
  const validDate = (date: unknown) => typeof date === 'string' && Number.isFinite(Date.parse(date));
  const validAttempt = (attempt: unknown) => {
    if (!attempt || typeof attempt !== 'object' || Array.isArray(attempt)) return false;
    const item = attempt as Record<string, unknown>;
    return (item.status === 'success' || item.status === 'error')
      && (item.last_success_at === undefined || validDate(item.last_success_at))
      && (item.status !== 'success' || validDate(item.last_success_at));
  };
  return raw.schema_version === 1 && raw.input_kind === 'youtube-video-audio'
    && typeof raw.model === 'string' && !!raw.model.trim()
    && Number.isSafeInteger(raw.processor_version) && (raw.processor_version as number) >= 1
    && validDate(raw.attempted_at)
    && validAttempt(raw.characteristics) && validAttempt(raw.chorus);
}

export function parseCatalogManifest(value: unknown): CatalogManifest {
  if (!value || typeof value !== 'object') throw new Error('カタログmanifestの形式が不正です');
  const manifest = value as Record<string, unknown>;
  if (manifest.schemaVersion !== 1 || typeof manifest.snapshotId !== 'string'
    || !snapshotIdPattern.test(manifest.snapshotId)
    || typeof manifest.generatedAt !== 'string' || !Number.isFinite(Date.parse(manifest.generatedAt))
    || !Number.isSafeInteger(manifest.videoCount) || (manifest.videoCount as number) < 0
    || !Number.isSafeInteger(manifest.singerCount) || (manifest.singerCount as number) < 0) {
    throw new Error('カタログmanifestの形式が不正です');
  }
  return manifest as unknown as CatalogManifest;
}

export function parseCatalogSnapshot(value: unknown, manifest: CatalogManifest): CatalogSnapshot {
  if (!value || typeof value !== 'object') throw new Error('カタログsnapshotの形式が不正です');
  const snapshot = value as Record<string, unknown>;
  if (snapshot.schemaVersion !== 1 || snapshot.generatedAt !== manifest.generatedAt
    || !Array.isArray(snapshot.videos) || snapshot.videos.length !== manifest.videoCount
    || !Array.isArray(snapshot.singers) || snapshot.singers.length !== manifest.singerCount
    || !snapshot.videos.every(video => video && typeof video === 'object'
      && typeof video.video_id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(video.video_id)
      && typeof video.video_title === 'string'
      && (video.metadata_updated_at === undefined
        || typeof video.metadata_updated_at === 'string'
          && Number.isFinite(Date.parse(video.metadata_updated_at)))
      && (video.analysis_provenance === undefined
        || validAnalysisProvenance(video.analysis_provenance)))
    || new Set(snapshot.videos.map(video => video.video_id)).size !== snapshot.videos.length
    || !snapshot.singers.every(singer => singer && typeof singer === 'object'
      && typeof singer.name === 'string' && !!singer.name.trim()
      && Number.isSafeInteger(singer.video_count) && singer.video_count >= 0)) {
    throw new Error('カタログsnapshotの形式が不正です');
  }
  return snapshot as unknown as CatalogSnapshot;
}

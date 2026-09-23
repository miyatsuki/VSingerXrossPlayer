export type ListeningTagKind = 'voice' | 'expression' | 'arrangement' | 'mood';
export interface ListeningTag {
  id: string;
  label: string;
  kind: ListeningTagKind;
  description: string;
}
export interface VideoAnnotation {
  schemaVersion: 1;
  videoId: string;
  tagIds: string[];
  summary: string;
  authorType: 'editor' | 'ai';
  status: 'draft' | 'verified';
  sourceUrls: string[];
  updatedAt: string;
  reviewedAt?: string;
  moments?: { startSeconds: number; endSeconds?: number; label: string }[];
}

const videoIdPattern = /^[a-zA-Z0-9_-]{11}$/;
const tagIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function parseListeningTags(value: unknown): ListeningTag[] {
  if (!Array.isArray(value)) throw new Error('タグ辞書は配列です');
  const ids = new Set<string>();
  const tags: ListeningTag[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') throw new Error('タグの形式が不正です');
    const tag = raw as Record<string, unknown>;
    if (typeof tag.id !== 'string' || !tagIdPattern.test(tag.id) || ids.has(tag.id)
      || typeof tag.label !== 'string' || !tag.label.trim() || tag.label.length > 40
      || !['voice', 'expression', 'arrangement', 'mood'].includes(String(tag.kind))
      || typeof tag.description !== 'string' || !tag.description.trim()) {
      throw new Error(`タグのID・名称・種別が不正です: ${String(tag.id)}`);
    }
    ids.add(tag.id);
    tags.push(tag as unknown as ListeningTag);
  }
  return tags;
}

export function parseVideoAnnotations(value: unknown, tags: ListeningTag[], videoIds: Set<string>,
  durations: ReadonlyMap<string, number> = new Map()): VideoAnnotation[] {
  if (!Array.isArray(value)) throw new Error('動画注釈は配列です');
  const knownTags = new Set(tags.map(tag => tag.id));
  const seen = new Set<string>();
  const annotations: VideoAnnotation[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') throw new Error('動画注釈の形式が不正です');
    const item = raw as Record<string, unknown>;
    if (item.schemaVersion !== 1 || typeof item.videoId !== 'string'
      || !videoIdPattern.test(item.videoId) || !videoIds.has(item.videoId) || seen.has(item.videoId)
      || !Array.isArray(item.tagIds) || !item.tagIds.every(id => typeof id === 'string' && knownTags.has(id))
      || new Set(item.tagIds).size !== item.tagIds.length
      || typeof item.summary !== 'string' || item.summary.length > 300
      || !['editor', 'ai'].includes(String(item.authorType))
      || !['draft', 'verified'].includes(String(item.status))
      || !Array.isArray(item.sourceUrls) || !item.sourceUrls.every(url => {
        if (typeof url !== 'string') return false;
        try { return new URL(url).protocol === 'https:'; } catch { return false; }
      })
      || (item.status === 'verified' && item.sourceUrls.length === 0)
      || typeof item.updatedAt !== 'string' || !Number.isFinite(Date.parse(item.updatedAt))
      || (item.reviewedAt !== undefined && (typeof item.reviewedAt !== 'string'
        || !Number.isFinite(Date.parse(item.reviewedAt))))
      || (item.authorType === 'ai' && item.status === 'verified' && !item.reviewedAt)) {
      throw new Error(`動画注釈が不正です: ${String(item.videoId)}`);
    }
    const duration = durations.get(item.videoId as string);
    if (item.moments !== undefined && (!Array.isArray(item.moments) || !item.moments.every(moment =>
      moment && typeof moment === 'object' && Number.isFinite(moment.startSeconds) && moment.startSeconds >= 0
      && (moment.endSeconds === undefined || Number.isFinite(moment.endSeconds) && moment.endSeconds > moment.startSeconds)
      && (duration === undefined || !Number.isFinite(duration) || duration <= 0
        || moment.startSeconds < duration && (moment.endSeconds === undefined || moment.endSeconds <= duration))
      && typeof moment.label === 'string' && !!moment.label.trim() && moment.label.length <= 80))) {
      throw new Error(`聴きどころの時刻が不正です: ${item.videoId}`);
    }
    seen.add(item.videoId);
    annotations.push(item as unknown as VideoAnnotation);
  }
  return annotations;
}

export function matchesListeningTags(annotation: VideoAnnotation | undefined,
  selected: ReadonlyMap<ListeningTagKind, ReadonlySet<string>>, tags: ReadonlyMap<string, ListeningTag>): boolean {
  const active = Array.from(selected).filter(([, ids]) => ids.size > 0);
  if (!active.length) return true;
  if (!annotation || annotation.status !== 'verified') return false;
  const present = new Set(annotation.tagIds);
  return active.every(([kind, ids]) => Array.from(ids).some(id => tags.get(id)?.kind === kind && present.has(id)));
}

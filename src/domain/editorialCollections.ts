export interface EditorialItem {
  videoId: string;
  introduction: string;
  reviewedAt?: string;
  moment?: { startSeconds: number; endSeconds?: number; label: string };
}

export interface EditorialCollection {
  schemaVersion: 1;
  id: string;
  title: string;
  description: string;
  theme: string;
  status: 'draft' | 'published';
  publishedAt?: string;
  updatedAt: string;
  singerId?: string;
  originalSongId?: string;
  items: EditorialItem[];
}

export interface EditorialReferences {
  videoIds: ReadonlySet<string>;
  singerIds: ReadonlySet<string>;
  originalSongIds: ReadonlySet<string>;
  durations?: ReadonlyMap<string, number>;
}

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const videoIdPattern = /^[a-zA-Z0-9_-]{11}$/;
const validDate = (value: unknown): value is string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));

export function parseEditorialCollections(value: unknown, refs: EditorialReferences,
  strictReferences = true): EditorialCollection[] {
  if (!Array.isArray(value)) throw new Error('編集特集は配列です');
  const seen = new Set<string>();
  return value.map(raw => {
    if (!raw || typeof raw !== 'object') throw new Error('編集特集の形式が不正です');
    const collection = raw as Record<string, unknown>;
    if (collection.schemaVersion !== 1 || typeof collection.id !== 'string'
      || !idPattern.test(collection.id) || seen.has(collection.id)
      || typeof collection.title !== 'string' || !collection.title.trim() || collection.title.length > 80
      || typeof collection.description !== 'string' || collection.description.length > 300
      || typeof collection.theme !== 'string' || !collection.theme.trim() || collection.theme.length > 40
      || !['draft', 'published'].includes(String(collection.status))
      || !validDate(collection.updatedAt)
      || (collection.publishedAt !== undefined && !validDate(collection.publishedAt))
      || (collection.status === 'published' && (!collection.description.trim() || !collection.publishedAt))
      || (collection.singerId !== undefined && (typeof collection.singerId !== 'string'
        || strictReferences && !refs.singerIds.has(collection.singerId)))
      || (collection.originalSongId !== undefined && (typeof collection.originalSongId !== 'string'
        || strictReferences && !refs.originalSongIds.has(collection.originalSongId)))
      || !Array.isArray(collection.items) || collection.items.length > 20
      || (collection.status === 'published' && collection.items.length === 0)) {
      throw new Error(`編集特集が不正です: ${String(collection.id)}`);
    }
    const items = collection.items as unknown[];
    const seenVideos = new Set<string>();
    for (const rawItem of items) {
      if (!rawItem || typeof rawItem !== 'object') throw new Error(`編集特集の項目が不正です: ${collection.id}`);
      const item = rawItem as Record<string, unknown>;
      const duration = refs.durations?.get(item.videoId as string);
      const moment = item.moment as Record<string, unknown> | undefined;
      if (typeof item.videoId !== 'string' || !videoIdPattern.test(item.videoId)
        || seenVideos.has(item.videoId) || strictReferences && !refs.videoIds.has(item.videoId)
        || typeof item.introduction !== 'string' || item.introduction.length > 300
        || (collection.status === 'published' && !item.introduction.trim())
        || (item.reviewedAt !== undefined && !validDate(item.reviewedAt))
        || (collection.status === 'published' && !item.reviewedAt)
        || (moment !== undefined && (!moment || typeof moment !== 'object'
          || !Number.isFinite(moment.startSeconds) || (moment.startSeconds as number) < 0
          || (moment.endSeconds !== undefined && (!Number.isFinite(moment.endSeconds)
            || (moment.endSeconds as number) <= (moment.startSeconds as number)))
          || typeof moment.label !== 'string' || !moment.label.trim() || moment.label.length > 80
          || (duration !== undefined && Number.isFinite(duration) && duration > 0
            && ((moment.startSeconds as number) >= duration
              || moment.endSeconds !== undefined && (moment.endSeconds as number) > duration))))) {
        throw new Error(`編集特集の項目が不正です: ${collection.id}/${String(item.videoId)}`);
      }
      seenVideos.add(item.videoId);
    }
    seen.add(collection.id);
    return collection as unknown as EditorialCollection;
  });
}

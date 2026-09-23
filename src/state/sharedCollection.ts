import type { SavedCollection, SavedCollectionEntry } from '../storage/libraryStore';

export interface SharedCollection {
  name: string;
  entries: Pick<SavedCollectionEntry, 'videoId' | 'startSeconds' | 'endSeconds'>[];
}

const maxEntries = 20;
const maxHashLength = 6000;
const videoIdPattern = /^[a-zA-Z0-9_-]{11}$/;

function validate(value: unknown): SharedCollection {
  if (!value || typeof value !== 'object') throw new Error('共有選曲集の形式が不正です');
  const data = value as Record<string, unknown>;
  if (data.v !== 1 || typeof data.t !== 'string' || !data.t.trim() || data.t.length > 80
    || !Array.isArray(data.e) || data.e.length < 1 || data.e.length > maxEntries) {
    throw new Error('共有選曲集の形式が不正です');
  }
  const entries = data.e.map((value: unknown) => {
    if (!value || typeof value !== 'object') throw new Error('共有選曲集の項目が不正です');
    const item = value as Record<string, unknown>;
    if (typeof item.videoId !== 'string' || !videoIdPattern.test(item.videoId)
      || (item.startSeconds !== undefined && (!Number.isFinite(item.startSeconds) || (item.startSeconds as number) < 0))
      || (item.endSeconds !== undefined && (!Number.isFinite(item.endSeconds)
        || (item.endSeconds as number) <= (typeof item.startSeconds === 'number' ? item.startSeconds : 0)))) {
      throw new Error('共有選曲集の項目が不正です');
    }
    return { videoId: item.videoId,
      ...(typeof item.startSeconds === 'number' ? { startSeconds: item.startSeconds } : {}),
      ...(typeof item.endSeconds === 'number' ? { endSeconds: item.endSeconds } : {}) };
  });
  return { name: data.t.trim(), entries };
}

export function formatSharedCollectionHash(collection: Pick<SavedCollection, 'name' | 'entries'>): string {
  if (collection.entries.length > maxEntries) throw new Error('共有リンクは20本までです。項目を減らしてから共有してください');
  const data = validate({ v: 1, t: collection.name, e: collection.entries.map(entry => ({
    videoId: entry.videoId, startSeconds: entry.startSeconds, endSeconds: entry.endSeconds,
  })) });
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, t: data.name, e: data.entries }));
  const encoded = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const hash = `#/collection/${encoded}`;
  if (hash.length > maxHashLength) throw new Error('共有リンクが長すぎます。項目を減らしてから共有してください');
  return hash;
}

export function parseSharedCollectionHash(hash: string): SharedCollection | null {
  const match = /^#\/collection\/([A-Za-z0-9_-]+)$/.exec(hash);
  if (!match || hash.length > maxHashLength) return null;
  try {
    const encoded = match[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    if (bytes.length > 4096) return null;
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return validate(JSON.parse(raw));
  } catch { return null; }
}

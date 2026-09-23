import type { ApiVideo } from '../api/client';
import type { OriginalSong } from '../utils/singerSimilarity';
import { OriginalSongResolver } from '../utils/singerSimilarity';

export interface SingerProfile {
  id: string;
  name: string;
  legacyRefs: string[];
  officialChannelIds: string[];
  description?: string;
  featuredVideoIds?: string[];
  sourceUrls?: string[];
}

export interface CatalogVideo extends ApiVideo {
  originalKey: string;
  singerIds: string[];
  sourceSingerNames: string[];
}

export interface Catalog {
  videos: Map<string, CatalogVideo>;
  originals: Map<string, string[]>;
  originalRefMigrations: Map<string, string>;
  singers: SingerRegistry;
}

export function resolveOriginalRef(catalog: Catalog, originalKey: string, anchorVideoId?: string): string | undefined {
  if (catalog.originals.has(originalKey)) return originalKey;
  const migrated = catalog.originalRefMigrations.get(originalKey);
  if (migrated) return catalog.originals.has(migrated) ? migrated : undefined;
  if (!anchorVideoId) return undefined;
  return catalog.videos.get(anchorVideoId)?.originalKey;
}

const videoIdPattern = /^[a-zA-Z0-9_-]{11}$/;

export function provisionalSingerId(name: string): string {
  return `unregistered:${encodeURIComponent(name.normalize('NFKC').trim())}`;
}

export class SingerRegistry {
  private byId = new Map<string, SingerProfile>();
  private byName = new Map<string, string>();

  constructor(profiles: SingerProfile[]) {
    for (const profile of profiles) {
      if (!profile.id || !profile.name.trim() || this.byId.has(profile.id)) {
        throw new Error(`Invalid or duplicate singer ID: ${profile.id}`);
      }
      this.byId.set(profile.id, profile);
      for (const name of [profile.name, ...profile.legacyRefs]) {
        const key = name.normalize('NFKC').trim();
        const existing = this.byName.get(key);
        if (!key || (existing && existing !== profile.id)) {
          throw new Error(`Conflicting singer name: ${name}`);
        }
        this.byName.set(key, profile.id);
      }
    }
  }

  idForName(name: string): string {
    const normalized = name.normalize('NFKC').trim();
    return this.byName.get(normalized) || provisionalSingerId(normalized);
  }

  resolve(ref: string): string | undefined {
    if (this.byId.has(ref)) return ref;
    const byName = this.byName.get(ref.normalize('NFKC').trim());
    if (byName) return byName;
    if (!ref.startsWith('unregistered:')) return undefined;
    try {
      const name = decodeURIComponent(ref.slice('unregistered:'.length));
      return this.byName.get(name) || provisionalSingerId(name);
    } catch {
      return undefined;
    }
  }

  profile(id: string): SingerProfile | undefined {
    return this.byId.get(id);
  }
}

export function parseSingerProfiles(value: unknown): SingerProfile[] {
  if (!Array.isArray(value)) throw new Error('歌い手プロフィールは配列で指定してください');
  return value.map(entry => {
    if (!entry || typeof entry !== 'object') throw new Error('歌い手プロフィールの形式が不正です');
    const profile = entry as Record<string, unknown>;
    const stringArray = (key: string): string[] => {
      const list = profile[key];
      if (!Array.isArray(list) || !list.every(item => typeof item === 'string' && item.trim())) {
        throw new Error(`歌い手プロフィールの${key}が不正です`);
      }
      return list;
    };
    if (typeof profile.id !== 'string' || !/^singer-[a-f0-9]{12}$/.test(profile.id)
      || typeof profile.name !== 'string' || !profile.name.trim()) {
      throw new Error('歌い手プロフィールのIDまたは名前が不正です');
    }
    const parsed: SingerProfile = {
      id: profile.id,
      name: profile.name,
      legacyRefs: stringArray('legacyRefs'),
      officialChannelIds: stringArray('officialChannelIds'),
    };
    if (profile.description !== undefined) {
      if (typeof profile.description !== 'string') throw new Error('歌い手プロフィールの紹介文が不正です');
      parsed.description = profile.description;
    }
    if (profile.featuredVideoIds !== undefined) {
      parsed.featuredVideoIds = stringArray('featuredVideoIds');
      if (!parsed.featuredVideoIds.every(id => videoIdPattern.test(id))) throw new Error('代表動画IDが不正です');
    }
    if (profile.sourceUrls !== undefined) {
      parsed.sourceUrls = stringArray('sourceUrls');
      if (!parsed.sourceUrls.every(url => {
        try { return new URL(url).protocol === 'https:'; } catch { return false; }
      })) throw new Error('プロフィールの出典URLが不正です');
    }
    return parsed;
  });
}

export function createCatalog(
  videos: ApiVideo[], originalSongs: OriginalSong[], registry: SingerRegistry,
  expandSingers: (names: string[]) => string[],
): Catalog {
  const resolver = new OriginalSongResolver(originalSongs);
  const indexedVideos = new Map<string, CatalogVideo>();
  const originals = new Map<string, string[]>();
  const originalRefMigrations = new Map<string, string>();
  for (const song of originalSongs) {
    for (const key of song.legacyKeys || []) originalRefMigrations.set(key, `id:${song.id}`);
  }
  for (const video of videos) {
    if (!videoIdPattern.test(video.video_id) || indexedVideos.has(video.video_id)) {
      throw new Error(`Invalid or duplicate video ID: ${video.video_id}`);
    }
    const singers = [...new Set(expandSingers(video.singers || []))];
    const originalKey = resolver.resolve(video)?.key || `video:${video.video_id}`;
    indexedVideos.set(video.video_id, {
      ...video,
      singers,
      originalKey,
      singerIds: singers.map(name => registry.idForName(name)),
      sourceSingerNames: video.source_singer_names || [],
    });
    const members = originals.get(originalKey) || [];
    members.push(video.video_id);
    originals.set(originalKey, members);
  }
  for (const [key, target] of originalRefMigrations) {
    if (originals.has(key) && key !== target) {
      throw new Error(`Old original key conflicts with a current original: ${key}`);
    }
  }
  return { videos: indexedVideos, originals, originalRefMigrations, singers: registry };
}

export function videoWithCurrentSingerNames(video: CatalogVideo, registry: SingerRegistry): CatalogVideo {
  const currentName = (name: string) => registry.profile(registry.idForName(name))?.name || name;
  return {
    ...video,
    singers: video.singers?.map((name, index) => registry.profile(video.singerIds[index])?.name || name),
    participants: video.participants?.map(participant => ({ ...participant,
      name: currentName(participant.name) })),
  };
}

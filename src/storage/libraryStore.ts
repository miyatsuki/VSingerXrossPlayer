export type LibraryRef = { kind: 'video' | 'song' | 'singer'; id: string };
export interface SavedRef { ref: LibraryRef; savedAt: string }
export interface WatchLaterItem { videoId: string; savedAt: string }
export interface LibraryData {
  schemaVersion: 1;
  updatedAt: string;
  favorites: SavedRef[];
  watchLater: WatchLaterItem[];
}

export const libraryKey = 'vsxp:library:v1';
const videoIdPattern = /^[a-zA-Z0-9_-]{11}$/;

export function emptyLibrary(): LibraryData {
  return { schemaVersion: 1, updatedAt: new Date(0).toISOString(), favorites: [], watchLater: [] };
}

export function parseLibrary(raw: string): LibraryData {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') throw new Error('ライブラリの形式が不正です');
  const data = value as Record<string, unknown>;
  if (data.schemaVersion !== 1) throw new Error('対応していないライブラリ形式です');
  if (!Array.isArray(data.favorites) || !Array.isArray(data.watchLater)
    || typeof data.updatedAt !== 'string') throw new Error('ライブラリの形式が不正です');
  const validDate = (date: unknown) => typeof date === 'string' && Number.isFinite(Date.parse(date));
  const validRef = (item: unknown) => {
    if (!item || typeof item !== 'object') return false;
    const ref = (item as SavedRef).ref;
    return ref && ['video', 'song', 'singer'].includes(ref.kind) && typeof ref.id === 'string'
      && ref.id.length > 0 && ref.id.length <= 300
      && (ref.kind !== 'video' || videoIdPattern.test(ref.id))
      && validDate((item as SavedRef).savedAt);
  };
  if (!validDate(data.updatedAt) || !data.favorites.every(validRef)
    || !data.watchLater.every(item => item && typeof item === 'object'
      && videoIdPattern.test((item as WatchLaterItem).videoId)
      && validDate((item as WatchLaterItem).savedAt))) {
    throw new Error('ライブラリの項目が不正です');
  }
  if (data.favorites.length > 5000 || data.watchLater.length > 5000) throw new Error('ライブラリの件数が多すぎます');
  return data as unknown as LibraryData;
}

export class LibraryStore {
  private storage: Storage;
  private listeners = new Set<() => void>();
  private storageHandler = (event: StorageEvent) => {
    if (event.key === libraryKey) this.notify();
  };

  constructor(storage?: Storage) {
    try { this.storage = storage || window.localStorage; }
    catch {
      const items = new Map<string, string>();
      this.storage = {
        getItem: key => items.get(key) ?? null,
        setItem: (key, value) => { items.set(key, value); },
        removeItem: key => { items.delete(key); },
        clear: () => { items.clear(); },
        key: index => Array.from(items.keys())[index] ?? null,
        get length() { return items.size; },
      };
    }
    if (typeof window !== 'undefined') window.addEventListener('storage', this.storageHandler);
  }

  read(): LibraryData {
    const raw = this.storage.getItem(libraryKey);
    return raw === null ? emptyLibrary() : parseLibrary(raw);
  }

  isFavorite(ref: LibraryRef): boolean {
    return this.read().favorites.some(item => item.ref.kind === ref.kind && item.ref.id === ref.id);
  }

  isWatchLater(videoId: string): boolean {
    return this.read().watchLater.some(item => item.videoId === videoId);
  }

  toggleFavorite(ref: LibraryRef): boolean {
    if (ref.kind === 'video' && !videoIdPattern.test(ref.id)) return false;
    const data = this.read();
    const index = data.favorites.findIndex(item => item.ref.kind === ref.kind && item.ref.id === ref.id);
    if (index >= 0) data.favorites.splice(index, 1);
    else data.favorites.push({ ref, savedAt: new Date().toISOString() });
    this.write(data);
    return index < 0;
  }

  toggleWatchLater(videoId: string): boolean {
    if (!videoIdPattern.test(videoId)) return false;
    const data = this.read();
    const index = data.watchLater.findIndex(item => item.videoId === videoId);
    if (index >= 0) data.watchLater.splice(index, 1);
    else data.watchLater.push({ videoId, savedAt: new Date().toISOString() });
    this.write(data);
    return index < 0;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  destroy() {
    if (typeof window !== 'undefined') window.removeEventListener('storage', this.storageHandler);
    this.listeners.clear();
  }

  private write(data: LibraryData) {
    data.updatedAt = new Date().toISOString();
    this.storage.setItem(libraryKey, JSON.stringify(data));
    this.notify();
  }

  private notify() { this.listeners.forEach(listener => listener()); }
}

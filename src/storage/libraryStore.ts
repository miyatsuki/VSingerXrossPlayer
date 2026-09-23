export type LibraryRef = { kind: 'video' | 'song' | 'singer'; id: string };
export interface SavedRef { ref: LibraryRef; savedAt: string }
export interface WatchLaterItem { videoId: string; savedAt: string }
export interface HistoryItem {
  videoId: string;
  firstPlayedAt: string;
  lastPlayedAt: string;
  lastPosition: number;
  playedSeconds: number;
  viewed: boolean;
  viewedOverride?: boolean;
}
export interface Moment {
  id: string;
  videoId: string;
  startSeconds: number;
  endSeconds?: number;
  label: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}
export interface SavedCollectionEntry {
  entryId: string;
  videoId: string;
  startSeconds?: number;
  endSeconds?: number;
}
export interface SavedCollection {
  id: string;
  name: string;
  description: string;
  entries: SavedCollectionEntry[];
  createdAt: string;
  updatedAt: string;
}
export interface LibraryData {
  schemaVersion: 1;
  updatedAt: string;
  favorites: SavedRef[];
  watchLater: WatchLaterItem[];
  history: HistoryItem[];
  recordHistory: boolean;
  moments: Moment[];
  collections: SavedCollection[];
}

export type LibraryAction = { type: 'favorite'; ref: LibraryRef; saved: boolean };

export const libraryKey = 'vsxp:library:v1';
export const maxLibraryFileBytes = 2 * 1024 * 1024;
export const viewedThresholdSeconds = 30;
export const storageUnavailableMessage = 'このブラウザーでは端末保存を利用できません。サイトデータの保存設定を確認してください。';
const videoIdPattern = /^[a-zA-Z0-9_-]{11}$/;

export function emptyLibrary(): LibraryData {
  return { schemaVersion: 1, updatedAt: new Date(0).toISOString(), favorites: [], watchLater: [], history: [], recordHistory: true, moments: [], collections: [] };
}

export function parseLibrary(raw: string): LibraryData {
  if (new TextEncoder().encode(raw).length > maxLibraryFileBytes) throw new Error('ライブラリのファイルは2MBまでです');
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('端末の保存データを読み取れません。マイライブラリで元データを退避し、正常なJSONを読み込んでください。');
  }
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
  const history = data.history === undefined ? [] : data.history;
  if (!Array.isArray(history) || !history.every(item => item && typeof item === 'object'
    && videoIdPattern.test((item as HistoryItem).videoId)
    && validDate((item as HistoryItem).firstPlayedAt) && validDate((item as HistoryItem).lastPlayedAt)
    && Number.isFinite((item as HistoryItem).lastPosition) && (item as HistoryItem).lastPosition >= 0
    && Number.isFinite((item as HistoryItem).playedSeconds) && (item as HistoryItem).playedSeconds >= 0
    && typeof (item as HistoryItem).viewed === 'boolean'
    && ((item as HistoryItem).viewedOverride === undefined
      || typeof (item as HistoryItem).viewedOverride === 'boolean'))) throw new Error('履歴の形式が不正です');
  if (data.recordHistory !== undefined && typeof data.recordHistory !== 'boolean') throw new Error('履歴設定の形式が不正です');
  const moments = data.moments === undefined ? [] : data.moments;
  if (!Array.isArray(moments) || !moments.every(item => item && typeof item === 'object'
    && typeof (item as Moment).id === 'string' && !!(item as Moment).id && (item as Moment).id.length <= 100
    && videoIdPattern.test((item as Moment).videoId)
    && Number.isFinite((item as Moment).startSeconds) && (item as Moment).startSeconds >= 0
    && ((item as Moment).endSeconds === undefined || Number.isFinite((item as Moment).endSeconds)
      && (item as Moment).endSeconds! > (item as Moment).startSeconds)
    && typeof (item as Moment).label === 'string' && (item as Moment).label.length <= 80
    && typeof (item as Moment).note === 'string' && (item as Moment).note.length <= 500
    && validDate((item as Moment).createdAt) && validDate((item as Moment).updatedAt))) {
    throw new Error('好きな瞬間の形式が不正です');
  }
  const collections = data.collections === undefined ? [] : data.collections;
  if (!Array.isArray(collections) || collections.length > 50 || !collections.every(item => {
    if (!item || typeof item !== 'object') return false;
    const collection = item as SavedCollection;
    return typeof collection.id === 'string' && !!collection.id && collection.id.length <= 100
      && typeof collection.name === 'string' && !!collection.name.trim() && collection.name.length <= 80
      && typeof collection.description === 'string' && collection.description.length <= 500
      && validDate(collection.createdAt) && validDate(collection.updatedAt)
      && Array.isArray(collection.entries) && collection.entries.length > 0 && collection.entries.length <= 100
      && collection.entries.every(entry => entry && typeof entry.entryId === 'string' && !!entry.entryId
        && entry.entryId.length <= 100
        && videoIdPattern.test(entry.videoId)
        && (entry.startSeconds === undefined || Number.isFinite(entry.startSeconds) && entry.startSeconds >= 0)
        && (entry.endSeconds === undefined || Number.isFinite(entry.endSeconds)
          && entry.endSeconds > (entry.startSeconds || 0)))
      && new Set(collection.entries.map(entry => entry.entryId)).size === collection.entries.length;
  }) || new Set(collections.map(item => item.id)).size !== collections.length) {
    throw new Error('選曲集の形式が不正です');
  }
  if (data.favorites.length > 5000 || data.watchLater.length > 5000 || history.length > 500 || moments.length > 500) {
    throw new Error('ライブラリの件数が多すぎます');
  }
  return {
    schemaVersion: 1, updatedAt: data.updatedAt, favorites: data.favorites, watchLater: data.watchLater,
    history, recordHistory: data.recordHistory !== false, moments, collections,
  } as LibraryData;
}

export function libraryImportNotice(raw: string): string | null {
  const value = JSON.parse(raw) as Record<string, unknown>;
  const missing = [
    ['history', '再生履歴'],
    ['moments', '好きな瞬間'],
    ['collections', '選曲集'],
  ].filter(([key]) => !(key in value)).map(([, label]) => label);
  const historySettingMissing = !('recordHistory' in value);
  if (!missing.length && !historySettingMissing) return null;
  const additions = missing.length ? `${missing.join('・')}は空として補完します。` : '';
  return `以前の保存形式です。${additions}${historySettingMissing ? '履歴の記録設定はオンとして補完します。' : ''}`;
}

export class LibraryStore {
  private storage: Storage;
  private persistent = true;
  private listeners = new Set<() => void>();
  private actionListeners = new Set<(action: LibraryAction) => void>();
  private storageHandler = (event: StorageEvent) => {
    if (event.key === libraryKey) this.notify();
  };

  constructor(storage?: Storage) {
    try {
      this.storage = storage || window.localStorage;
      this.storage.getItem(libraryKey);
    }
    catch {
      this.persistent = false;
      this.storage = {
        getItem: () => null,
        setItem: () => { throw new Error(storageUnavailableMessage); },
        removeItem: () => { throw new Error(storageUnavailableMessage); },
        clear: () => { throw new Error(storageUnavailableMessage); },
        key: () => null,
        length: 0,
      };
    }
    if (typeof window !== 'undefined') window.addEventListener('storage', this.storageHandler);
  }

  isPersistent(): boolean { return this.persistent; }

  read(): LibraryData {
    const raw = this.storage.getItem(libraryKey);
    return raw === null ? emptyLibrary() : parseLibrary(raw);
  }

  exportJson(): string {
    return JSON.stringify(this.read(), null, 2);
  }

  rawJson(): string | null {
    return this.storage.getItem(libraryKey);
  }

  replaceFromJson(raw: string): LibraryData {
    const data = parseLibrary(raw);
    this.write(data);
    return data;
  }

  isFavorite(ref: LibraryRef): boolean {
    return this.read().favorites.some(item => item.ref.kind === ref.kind && item.ref.id === ref.id);
  }

  isWatchLater(videoId: string): boolean {
    return this.read().watchLater.some(item => item.videoId === videoId);
  }

  remapSingerFavorites(resolve: (ref: string) => string | undefined): boolean {
    const data = this.read();
    const seen = new Set<string>();
    let changed = false;
    data.favorites = data.favorites.flatMap(item => {
      if (item.ref.kind !== 'singer') return [item];
      const id = resolve(item.ref.id) || item.ref.id;
      if (id !== item.ref.id) changed = true;
      if (seen.has(id)) { changed = true; return []; }
      seen.add(id);
      return [{ ...item, ref: { kind: 'singer' as const, id } }];
    });
    if (changed) this.write(data);
    return changed;
  }

  remapSongFavorites(resolve: (ref: string) => string | undefined): boolean {
    const data = this.read();
    const seen = new Set<string>();
    let changed = false;
    data.favorites = data.favorites.flatMap(item => {
      if (item.ref.kind !== 'song') return [item];
      const id = resolve(item.ref.id) || item.ref.id;
      if (id !== item.ref.id) changed = true;
      if (seen.has(id)) { changed = true; return []; }
      seen.add(id);
      return [{ ...item, ref: { kind: 'song' as const, id } }];
    });
    if (changed) this.write(data);
    return changed;
  }

  toggleFavorite(ref: LibraryRef): boolean {
    if (ref.kind === 'video' && !videoIdPattern.test(ref.id)) return false;
    const data = this.read();
    const index = data.favorites.findIndex(item => item.ref.kind === ref.kind && item.ref.id === ref.id);
    if (index >= 0) data.favorites.splice(index, 1);
    else data.favorites.push({ ref, savedAt: new Date().toISOString() });
    this.write(data);
    const saved = index < 0;
    this.actionListeners.forEach(listener => {
      try { listener({ type: 'favorite', ref, saved }); }
      catch { /* A metrics observer must not turn a completed save into an error. */ }
    });
    return saved;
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

  recordProgress(videoId: string, playedSeconds: number, lastPosition: number,
    durationSeconds?: number): void {
    if (!videoIdPattern.test(videoId) || !Number.isFinite(playedSeconds) || playedSeconds < 0
      || !Number.isFinite(lastPosition) || lastPosition < 0) return;
    const data = this.read();
    if (!data.recordHistory) return;
    const now = new Date().toISOString();
    let item = data.history.find(entry => entry.videoId === videoId);
    if (!item) {
      item = { videoId, firstPlayedAt: now, lastPlayedAt: now,
        lastPosition: 0, playedSeconds: 0, viewed: false };
      data.history.unshift(item);
    }
    item.lastPlayedAt = now;
    item.lastPosition = lastPosition;
    item.playedSeconds += playedSeconds;
    const threshold = durationSeconds !== undefined && Number.isFinite(durationSeconds) && durationSeconds > 0
      ? Math.min(viewedThresholdSeconds, durationSeconds / 2) : viewedThresholdSeconds;
    item.viewed = item.viewedOverride ?? (item.viewed || item.playedSeconds >= threshold);
    data.history.sort((a, b) => b.lastPlayedAt.localeCompare(a.lastPlayedAt));
    data.history = data.history.slice(0, 500);
    this.write(data);
  }

  setRecordHistory(enabled: boolean) {
    const data = this.read();
    data.recordHistory = enabled;
    this.write(data);
  }

  removeHistory(videoId: string) {
    const data = this.read();
    data.history = data.history.filter(item => item.videoId !== videoId);
    this.write(data);
  }

  setViewed(videoId: string, viewed: boolean) {
    const data = this.read();
    const item = data.history.find(entry => entry.videoId === videoId);
    if (!item) return;
    item.viewedOverride = viewed;
    item.viewed = viewed;
    this.write(data);
  }

  saveMoment(input: Pick<Moment, 'videoId' | 'startSeconds' | 'endSeconds' | 'label' | 'note'>): Moment {
    const now = new Date().toISOString();
    const moment: Moment = { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
    const parsed = parseLibrary(JSON.stringify({ ...emptyLibrary(), moments: [moment] }));
    const data = this.read();
    if (data.moments.length >= 500) throw new Error('好きな瞬間は500件まで保存できます');
    data.moments.unshift(parsed.moments[0]);
    this.write(data);
    return moment;
  }

  removeMoment(id: string) {
    const data = this.read();
    data.moments = data.moments.filter(item => item.id !== id);
    this.write(data);
  }

  updateMoment(id: string, input: Pick<Moment, 'startSeconds' | 'endSeconds' | 'label' | 'note'>): Moment {
    const data = this.read();
    const index = data.moments.findIndex(item => item.id === id);
    if (index < 0) throw new Error('好きな瞬間が見つかりません');
    const updated: Moment = { ...data.moments[index], ...input, updatedAt: new Date().toISOString() };
    const checked = parseLibrary(JSON.stringify({ ...emptyLibrary(), moments: [updated] })).moments[0];
    data.moments[index] = checked;
    this.write(data);
    return checked;
  }

  saveCollection(name: string, entries: readonly SavedCollectionEntry[], description = ''): SavedCollection {
    const now = new Date().toISOString();
    const collection: SavedCollection = {
      id: crypto.randomUUID(), name: name.trim(), description: description.trim(),
      entries: entries.map(entry => ({ ...entry })), createdAt: now, updatedAt: now,
    };
    const checked = parseLibrary(JSON.stringify({ ...emptyLibrary(), collections: [collection] })).collections[0];
    const data = this.read();
    if (data.collections.length >= 50) throw new Error('選曲集は50件まで保存できます');
    data.collections.unshift(checked);
    this.write(data);
    return checked;
  }

  removeCollection(id: string) {
    const data = this.read();
    data.collections = data.collections.filter(item => item.id !== id);
    this.write(data);
  }

  updateCollection(id: string, name: string, entries: readonly SavedCollectionEntry[], description?: string): SavedCollection {
    const data = this.read();
    const index = data.collections.findIndex(item => item.id === id);
    if (index < 0) throw new Error('選曲集が見つかりません');
    const updated: SavedCollection = {
      ...data.collections[index], name: name.trim(), entries: entries.map(entry => ({ ...entry })),
      description: description === undefined ? data.collections[index].description : description.trim(),
      updatedAt: new Date().toISOString(),
    };
    const checked = parseLibrary(JSON.stringify({ ...emptyLibrary(), collections: [updated] })).collections[0];
    data.collections[index] = checked;
    this.write(data);
    return checked;
  }

  updateCollectionDetails(id: string, name: string, description: string): SavedCollection {
    const data = this.read();
    const index = data.collections.findIndex(item => item.id === id);
    if (index < 0) throw new Error('選曲集が見つかりません');
    const updated: SavedCollection = {
      ...data.collections[index], name: name.trim(), description: description.trim(),
      updatedAt: new Date().toISOString(),
    };
    const checked = parseLibrary(JSON.stringify({ ...emptyLibrary(), collections: [updated] })).collections[0];
    data.collections[index] = checked;
    this.write(data);
    return checked;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  subscribeAction(listener: (action: LibraryAction) => void): () => void {
    this.actionListeners.add(listener);
    return () => this.actionListeners.delete(listener);
  }

  destroy() {
    if (typeof window !== 'undefined') window.removeEventListener('storage', this.storageHandler);
    this.listeners.clear();
    this.actionListeners.clear();
  }

  private write(data: LibraryData) {
    data.updatedAt = new Date().toISOString();
    const raw = JSON.stringify(data);
    parseLibrary(raw);
    try {
      this.storage.setItem(libraryKey, raw);
    } catch (error) {
      if (error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
        throw new Error('端末の保存容量が足りません。マイライブラリからJSONを書き出し、不要な履歴や選曲集を整理してください', { cause: error });
      }
      if (error instanceof DOMException && error.name === 'SecurityError') {
        throw new Error(storageUnavailableMessage, { cause: error });
      }
      throw error;
    }
    this.notify();
  }

  private notify() { this.listeners.forEach(listener => listener()); }
}

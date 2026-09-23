export type BrowseGroup = 'songs' | 'artists' | 'singers';

export interface BrowseRoute {
  kind: 'browse' | 'video' | 'song' | 'singer' | 'editorial';
  group: BrowseGroup;
  query: string;
  tag: string;
  artist: string;
  unseen?: boolean;
  listeningTags?: string[];
  categoryId?: string;
  videoId?: string;
  originalKey?: string;
  singerId?: string;
  editorialId?: string;
  startSeconds?: number;
}

const videoIdPattern = /^[a-zA-Z0-9_-]{11}$/;

export function parseBrowseRoute(hash: string): BrowseRoute | null {
  if (!hash || hash === '#') return null;
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  let url: URL;
  try { url = new URL(raw, 'https://vsxp.invalid'); } catch { return null; }
  const path = url.pathname;
  const parts = path.split('/').filter(Boolean);
  const groupValue = url.searchParams.get('group');
  const group: BrowseGroup = groupValue === 'artists' || groupValue === 'singers' ? groupValue : 'songs';
  const route: BrowseRoute = {
    kind: 'browse', group,
    query: url.searchParams.get('q') || '',
    tag: url.searchParams.get('tag') || '',
    artist: url.searchParams.get('artist') || '',
    ...(url.searchParams.get('unseen') === '1' ? { unseen: true } : {}),
  };
  const listeningTags = url.searchParams.getAll('lt');
  if (listeningTags.length > 16 || listeningTags.some(id => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))) return null;
  if (listeningTags.length) route.listeningTags = Array.from(new Set(listeningTags));
  if (parts[0] === 'browse' && parts.length === 1) {
    const categoryId = url.searchParams.get('category');
    if (categoryId && categoryId.length > 256) return null;
    if (categoryId) route.categoryId = categoryId;
    const video = url.searchParams.get('video');
    if (video && !videoIdPattern.test(video)) return null;
    if (video) route.videoId = video;
    return route;
  }
  // Early shared song links used a query key before the path form existed.
  if (parts[0] === 'song' && parts.length === 1) {
    const originalKey = url.searchParams.get('key');
    const videoId = url.searchParams.get('video');
    if (!originalKey || originalKey.length > 256 || (videoId && !videoIdPattern.test(videoId))) return null;
    return { ...route, kind: 'song', originalKey, ...(videoId ? { videoId } : {}) };
  }
  if (parts.length !== 2) return null;
  let id: string;
  try { id = decodeURIComponent(parts[1]); } catch { return null; }
  if (parts[0] === 'video' && videoIdPattern.test(id)) {
    const time = url.searchParams.get('t');
    if (time !== null && (!/^\d{1,6}$/.test(time) || Number(time) > 86400)) return null;
    return { ...route, kind: 'video', videoId: id,
      ...(time !== null ? { startSeconds: Number(time) } : {}) };
  }
  if (parts[0] === 'song' && id && id.length <= 256) {
    const videoId = url.searchParams.get('video');
    if (videoId && !videoIdPattern.test(videoId)) return null;
    return { ...route, kind: 'song', originalKey: id, ...(videoId ? { videoId } : {}) };
  }
  if (parts[0] === 'singer' && id && id.length <= 256) {
    return { ...route, kind: 'singer', singerId: id };
  }
  if (parts[0] === 'editorial' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
    return { ...route, kind: 'editorial', editorialId: id };
  }
  return null;
}

export function formatVideoMomentHash(videoId: string, startSeconds: number): string | null {
  if (!videoIdPattern.test(videoId) || !Number.isInteger(startSeconds)
    || startSeconds < 0 || startSeconds > 86400) return null;
  return `#/video/${videoId}?t=${startSeconds}`;
}

export function formatSingerHash(singerId: string): string | null {
  if (!singerId || singerId.length > 256) return null;
  return `#/singer/${encodeURIComponent(singerId)}`;
}

export function formatEditorialHash(editorialId: string): string | null {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(editorialId)) return null;
  return `#/editorial/${editorialId}`;
}

export function formatBrowseRoute(route: BrowseRoute): string {
  const params = new URLSearchParams();
  if (route.group !== 'songs') params.set('group', route.group);
  if (route.query) params.set('q', route.query);
  if (route.tag) params.set('tag', route.tag);
  if (route.artist) params.set('artist', route.artist);
  if (route.unseen) params.set('unseen', '1');
  for (const id of route.listeningTags || []) params.append('lt', id);
  if (route.categoryId) params.set('category', route.categoryId);
  if (route.videoId && videoIdPattern.test(route.videoId)) params.set('video', route.videoId);
  const query = params.toString();
  return `#/browse${query ? `?${query}` : ''}`;
}

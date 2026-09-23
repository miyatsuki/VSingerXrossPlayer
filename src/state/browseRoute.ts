export type BrowseGroup = 'songs' | 'artists' | 'singers';

export interface BrowseRoute {
  kind: 'browse' | 'video' | 'song' | 'singer';
  group: BrowseGroup;
  query: string;
  tag: string;
  artist: string;
  categoryId?: string;
  videoId?: string;
  originalKey?: string;
  singerId?: string;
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
  };
  if (parts[0] === 'browse' && parts.length === 1) {
    const categoryId = url.searchParams.get('category');
    if (categoryId && categoryId.length <= 256) route.categoryId = categoryId;
    const video = url.searchParams.get('video');
    if (video && videoIdPattern.test(video)) route.videoId = video;
    return route;
  }
  if (parts.length !== 2) return null;
  let id: string;
  try { id = decodeURIComponent(parts[1]); } catch { return null; }
  if (parts[0] === 'video' && videoIdPattern.test(id)) {
    return { ...route, kind: 'video', videoId: id };
  }
  if (parts[0] === 'song' && id && id.length <= 256) {
    return { ...route, kind: 'song', originalKey: id, videoId: url.searchParams.get('video') || undefined };
  }
  if (parts[0] === 'singer' && id && id.length <= 256) {
    return { ...route, kind: 'singer', singerId: id };
  }
  return null;
}

export function formatBrowseRoute(route: BrowseRoute): string {
  const params = new URLSearchParams();
  if (route.group !== 'songs') params.set('group', route.group);
  if (route.query) params.set('q', route.query);
  if (route.tag) params.set('tag', route.tag);
  if (route.artist) params.set('artist', route.artist);
  if (route.categoryId) params.set('category', route.categoryId);
  if (route.videoId && videoIdPattern.test(route.videoId)) params.set('video', route.videoId);
  const query = params.toString();
  return `#/browse${query ? `?${query}` : ''}`;
}

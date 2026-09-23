export type PublicShareKind = 'song' | 'singer';

export function publicSharePath(kind: PublicShareKind, id: string): string {
  const bytes = new TextEncoder().encode(id);
  const slug = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `/share/${kind}/${slug}.html`;
}

export function publicShareHref(kind: PublicShareKind, id: string): string {
  return import.meta.env.DEV ? appHashHref(kind, id) : publicSharePath(kind, id);
}

export function appHashHref(kind: PublicShareKind, id: string): string {
  return `/#/${kind}/${encodeURIComponent(id)}`;
}

export type PublicShareKind = 'song' | 'singer';

export function publicSharePath(kind: PublicShareKind, id: string): string {
  const bytes = new TextEncoder().encode(id);
  const slug = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `/share/${kind}/${slug}.html`;
}

export function publicShareHref(kind: PublicShareKind, id: string): string {
  const hash = `#/${kind}/${encodeURIComponent(id)}`;
  return import.meta.env.DEV ? `/${hash}` : publicSharePath(kind, id);
}

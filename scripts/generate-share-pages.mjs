import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const siteOrigin = 'https://v-singer-xross-player.vercel.app';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function sharePath(kind, id) {
  return `/share/${kind}/${Buffer.from(id).toString('base64url')}.html`;
}

export function sharePage({ kind, id, title, description, origin = siteOrigin }) {
  const path = sharePath(kind, id);
  const hash = `/#/${kind}/${encodeURIComponent(id)}`;
  const pageUrl = new URL(path, origin).href;
  const imageUrl = new URL('/og-card.png', origin).href;
  const textTitle = `${title} | VSingerXrossPlayer`;
  return { path, html: `<!doctype html>
<html lang="ja"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(textTitle)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${escapeHtml(textTitle)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(pageUrl)}">
<meta property="og:image" content="${escapeHtml(imageUrl)}">
<meta property="og:image:alt" content="VSingerXrossPlayerのミント色と紫色の音の波">
<meta property="og:image:width" content="1734"><meta property="og:image:height" content="907">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${escapeHtml(pageUrl)}">
</head><body>
<p><a id="open-app" href="${escapeHtml(hash)}">${escapeHtml(title)}をアプリで開く</a></p>
<script>location.replace(document.getElementById('open-app').href);</script>
</body></html>` };
}

export function generateSharePages(outputDir, videos, originals, profiles, origin = siteOrigin) {
  const curated = new Map(originals.map(song => [song.id, song]));
  const groups = new Map();
  for (const video of videos) {
    const id = video.original_song_id;
    if (!id || !video.video_id) continue;
    const group = groups.get(id) || { videoIds: new Set(), video };
    group.videoIds.add(video.video_id);
    groups.set(id, group);
  }
  const pages = [];
  for (const [id, group] of groups) {
    const known = curated.get(id);
    const title = known?.title || group.video.original_song_title || group.video.song_title
      || group.video.video_title;
    if (!title) continue;
    const artist = known?.artist || group.video.original_artist_name || '原曲アーティスト未登録';
    pages.push(sharePage({ kind: 'song', id: `id:${id}`, title,
      description: `${artist}の「${title}」を歌った${group.videoIds.size}本のカバーを聴き比べる。`, origin }));
  }
  for (const profile of profiles) {
    const names = new Set([profile.name, ...profile.legacyRefs]);
    const count = new Set(videos.filter(video => video.singers?.some(singer => names.has(singer)))
      .map(video => video.video_id)).size;
    if (!count) continue;
    pages.push(sharePage({ kind: 'singer', id: profile.id, title: profile.name,
      description: profile.description || `${profile.name}の収録歌唱${count}本から、曲と歌い手のつながりを探す。`, origin }));
  }
  for (const page of pages) {
    const file = join(outputDir, page.path.slice(1));
    mkdirSync(resolve(file, '..'), { recursive: true });
    writeFileSync(file, page.html);
  }
  return pages.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const videos = JSON.parse(readFileSync(join(root, 'public/data/videos.json'), 'utf8'));
  const originals = JSON.parse(readFileSync(join(root, 'public/original-songs.json'), 'utf8'));
  const profiles = JSON.parse(readFileSync(join(root, 'public/singer-profiles.json'), 'utf8'));
  const count = generateSharePages(join(root, 'dist'), videos, originals, profiles);
  process.stdout.write(`Generated ${count} public share pages.\n`);
}

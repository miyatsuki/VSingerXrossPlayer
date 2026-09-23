export interface OfficialOriginalVideo {
  label: string;
  url: string;
  sourceUrl: string;
  reviewedAt: string;
}

export interface OriginalSongDetail {
  originalKey: string;
  officialVideos: OfficialOriginalVideo[];
}

const videoIdPattern = /^[a-zA-Z0-9_-]{11}$/;

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}

function isYouTubeVideoUrl(value: unknown): value is string {
  if (!isHttpsUrl(value)) return false;
  const url = new URL(value);
  if (url.hostname === 'youtu.be') return videoIdPattern.test(url.pathname.slice(1));
  return ['youtube.com', 'www.youtube.com'].includes(url.hostname)
    && url.pathname === '/watch' && videoIdPattern.test(url.searchParams.get('v') || '');
}

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseOriginalSongDetails(value: unknown,
  knownOriginalKeys: ReadonlySet<string>): Map<string, OriginalSongDetail> {
  if (!Array.isArray(value)) throw new Error('原曲公式動画の編集データは配列です');
  const details = new Map<string, OriginalSongDetail>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') throw new Error('原曲公式動画の形式が不正です');
    const item = raw as Record<string, unknown>;
    if (typeof item.originalKey !== 'string' || !knownOriginalKeys.has(item.originalKey)
      || details.has(item.originalKey) || !Array.isArray(item.officialVideos)
      || item.officialVideos.length === 0) {
      throw new Error(`原曲公式動画の参照が不正です: ${String(item.originalKey)}`);
    }
    const seenUrls = new Set<string>();
    const videos: OfficialOriginalVideo[] = [];
    for (const rawVideo of item.officialVideos) {
      if (!rawVideo || typeof rawVideo !== 'object') throw new Error('公式動画の形式が不正です');
      const video = rawVideo as Record<string, unknown>;
      if (typeof video.label !== 'string' || !video.label.trim() || video.label.length > 80
        || !isYouTubeVideoUrl(video.url) || seenUrls.has(video.url)
        || !isHttpsUrl(video.sourceUrl) || !isDate(video.reviewedAt)) {
        throw new Error(`公式動画のURL・出典・確認日が不正です: ${item.originalKey}`);
      }
      seenUrls.add(video.url);
      videos.push(video as unknown as OfficialOriginalVideo);
    }
    details.set(item.originalKey, { originalKey: item.originalKey, officialVideos: videos });
  }
  return details;
}

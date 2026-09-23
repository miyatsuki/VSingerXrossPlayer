import type { ApiVideo } from '../api/client';
import { SingerSimilarity, type OriginalSong } from '../utils/singerSimilarity';

type MapPoint = { id: string; label: string; count: number; x: number; y: number; countLabel: string };

self.onmessage = (event: MessageEvent<{ videos: ApiVideo[]; originals: OriginalSong[] }>) => {
  const similarity = new SingerSimilarity(event.data.videos, event.data.originals);
  const singers: MapPoint[] = similarity.createMap().map(point => ({
    id: point.singer, label: point.singer, count: point.songCount,
    x: point.x, y: point.y, countLabel: `${point.songCount}曲`,
  }));
  const songs: MapPoint[] = similarity.createSongMap().map(point => ({
    id: point.key, label: point.title, count: point.singerCount,
    x: point.x, y: point.y, countLabel: `${point.singerCount}人`,
  }));
  const artists: MapPoint[] = similarity.createArtistMap().map(point => ({
    id: point.key, label: point.name, count: point.singerCount,
    x: point.x, y: point.y, countLabel: `${point.singerCount}人`,
  }));
  self.postMessage({ singers, songs, artists });
};

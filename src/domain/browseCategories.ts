import type { ApiVideo } from '../api/client';
import type { Category, Singer, Song } from '../types';
import { groupVideosByOriginal } from '../utils/browseGroups';
import type { OriginalSong } from '../utils/singerSimilarity';

export function buildBrowseCategories(
  videos: ApiVideo[], originals: OriginalSong[], songsByVideo: ReadonlyMap<string, Song>,
  singers: readonly Singer[], singerMap: ReadonlyMap<string, Singer>, singerByName: ReadonlyMap<string, Singer>,
): Record<'songs' | 'artists' | 'singers', Category[]> {
  const songs: Category[] = Array.from(groupVideosByOriginal(videos, originals), ([key, group]) => {
    const covers = group.videoIds.map(videoId => songsByVideo.get(videoId)!);
    const items = covers.map(cover => {
      const singer = singerMap.get(cover.singer_id);
      return { ...cover, singer_name: singer?.name, singer_avatar: singer?.avatar_url };
    });
    return {
      id: `cat_song_${key}`, title: group.title, items, type: 'songs',
      artist: group.artist || covers[0]?.original_artist_name || '',
      tags: Array.from(new Set(covers.flatMap(cover => cover.artist_tags || []))), icon: '🎵',
    };
  });

  const videosBySinger = new Map<string, Song[]>();
  for (const video of videos) {
    const baseSong = songsByVideo.get(video.video_id)!;
    for (const singerName of new Set(video.singers?.filter(name => name.trim()) || [])) {
      const singer = singerByName.get(singerName);
      if (!singer) throw new Error(`No singer reference for video ${video.video_id}`);
      const singerSongs = videosBySinger.get(singer.id) || [];
      singerSongs.push({ ...baseSong, singer_id: singer.id });
      videosBySinger.set(singer.id, singerSongs);
    }
  }
  const singerCategories: Category[] = singers.filter(singer => videosBySinger.has(singer.id))
    .map(singer => ({
      id: `cat_singer_${singer.id}`, title: singer.name, avatar_url: singer.avatar_url,
      tags: singer.tags, items: videosBySinger.get(singer.id)!, type: 'singers', icon: '🎤',
    }));

  const videosByArtist = new Map<string, Song[]>();
  for (const song of songsByVideo.values()) {
    const artist = song.original_artist_name?.trim() || '原曲アーティスト不明';
    const artistSongs = videosByArtist.get(artist) || [];
    artistSongs.push({ ...song, singer_name: singerMap.get(song.singer_id)?.name });
    videosByArtist.set(artist, artistSongs);
  }
  const artists: Category[] = Array.from(videosByArtist, ([artist, items]) => ({
    id: `cat_artist_${artist}`, title: artist, artist,
    tags: items[0]?.artist_tags || [], items, type: 'artists', icon: '🎼',
  }));
  return { songs, artists, singers: singerCategories };
}

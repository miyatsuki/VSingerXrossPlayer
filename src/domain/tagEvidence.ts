import type { Song } from '../types';

type TaggedSong = Pick<Song, 'video_url' | 'singers' | 'annotation' | 'listeningTags'>;

export interface TagEvidence {
  tagId: string;
  label: string;
  sourceVideoId: string;
  targetVideoId: string;
}

export class VerifiedTagIndex {
  private bySinger = new Map<string, Map<string, { label: string; videoIds: Set<string> }>>();

  constructor(songs: readonly TaggedSong[]) {
    for (const song of songs) {
      if (song.annotation?.status !== 'verified') continue;
      const names = new Set(song.singers || []);
      for (const name of names) {
        let byTag = this.bySinger.get(name);
        if (!byTag) {
          byTag = new Map();
          this.bySinger.set(name, byTag);
        }
        for (const tag of song.listeningTags || []) {
          if (!song.annotation.tagIds.includes(tag.id)) continue;
          let entry = byTag.get(tag.id);
          if (!entry) {
            entry = { label: tag.label, videoIds: new Set() };
            byTag.set(tag.id, entry);
          }
          entry.videoIds.add(song.video_url);
        }
      }
    }
  }

  shared(source: string, target: string): TagEvidence[] {
    const sourceTags = this.bySinger.get(source);
    const targetTags = this.bySinger.get(target);
    if (!sourceTags || !targetTags) return [];
    const evidence: TagEvidence[] = [];
    for (const [tagId, first] of sourceTags) {
      const second = targetTags.get(tagId);
      if (!second) continue;
      const firstVideo = first.videoIds.values().next().value;
      if (!firstVideo) continue;
      let sourceVideoId = firstVideo;
      let targetVideoId = Array.from(second.videoIds).find(id => id !== sourceVideoId);
      if (!targetVideoId) {
        targetVideoId = second.videoIds.values().next().value;
        sourceVideoId = Array.from(first.videoIds).find(id => id !== targetVideoId) || '';
      }
      if (sourceVideoId && targetVideoId) evidence.push({ tagId, label: first.label, sourceVideoId, targetVideoId });
    }
    return evidence.sort((a, b) => a.tagId.localeCompare(b.tagId));
  }
}

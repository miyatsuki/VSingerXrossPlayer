export interface QueueEntry {
  entryId: string;
  videoId: string;
  startSeconds?: number;
  endSeconds?: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

const videoIdPattern = /^[a-zA-Z0-9_-]{11}$/;

export class PlaybackQueue {
  private entries: QueueEntry[] = [];
  private activeId: string | null = null;
  private playOrder: string[] = [];
  private repeatMode: RepeatMode = 'off';
  private shuffled = false;

  get items(): readonly QueueEntry[] { return this.entries; }
  get current(): QueueEntry | null { return this.entries.find(item => item.entryId === this.activeId) || null; }
  get repeat(): RepeatMode { return this.repeatMode; }
  get shuffle(): boolean { return this.shuffled; }
  get hasNext(): boolean {
    const index = this.playOrder.indexOf(this.activeId || '');
    return index >= 0 && (index < this.playOrder.length - 1
      || this.repeatMode === 'all' && this.playOrder.length > 1);
  }
  get hasPrevious(): boolean { return this.playOrder.indexOf(this.activeId || '') > 0; }

  replace(videoIds: string[], startSeconds?: number, endSeconds?: number): QueueEntry | null {
    this.entries = videoIds.filter(id => videoIdPattern.test(id)).map((videoId, index) => ({
      entryId: crypto.randomUUID(), videoId,
      ...(index === 0 && startSeconds !== undefined ? { startSeconds, endSeconds } : {}),
    }));
    this.activeId = this.entries[0]?.entryId || null;
    this.resetOrder();
    return this.current;
  }

  replaceEntries(entries: readonly QueueEntry[]): QueueEntry | null {
    this.entries = entries.filter(entry => videoIdPattern.test(entry.videoId)
      && (entry.startSeconds === undefined || Number.isFinite(entry.startSeconds) && entry.startSeconds >= 0)
      && (entry.endSeconds === undefined || Number.isFinite(entry.endSeconds)
        && entry.endSeconds > (entry.startSeconds || 0))).map(entry => ({
      videoId: entry.videoId,
      entryId: crypto.randomUUID(),
      ...(entry.startSeconds !== undefined ? { startSeconds: entry.startSeconds } : {}),
      ...(entry.endSeconds !== undefined ? { endSeconds: entry.endSeconds } : {}),
    }));
    this.activeId = this.entries[0]?.entryId || null;
    this.resetOrder();
    return this.current;
  }

  append(videoId: string, intent: 'append' | 'play-next' = 'append', startSeconds?: number): QueueEntry | null {
    if (!videoIdPattern.test(videoId) || (startSeconds !== undefined && (!Number.isFinite(startSeconds) || startSeconds < 0))) return null;
    const entry: QueueEntry = { entryId: crypto.randomUUID(), videoId, startSeconds };
    if (intent === 'play-next' && this.activeId) {
      const index = this.entries.findIndex(item => item.entryId === this.activeId);
      this.entries.splice(index + 1, 0, entry);
      const orderIndex = this.playOrder.indexOf(this.activeId);
      this.playOrder.splice(orderIndex + 1, 0, entry.entryId);
    } else {
      this.entries.push(entry);
      this.playOrder.push(entry.entryId);
    }
    if (!this.activeId) this.activeId = entry.entryId;
    return entry;
  }

  select(entryId: string): QueueEntry | null {
    if (!this.entries.some(item => item.entryId === entryId)) return null;
    this.activeId = entryId;
    return this.current;
  }

  move(entryId: string, delta: -1 | 1): boolean {
    const index = this.entries.findIndex(item => item.entryId === entryId);
    const destination = index + delta;
    if (index < 0 || destination < 0 || destination >= this.entries.length) return false;
    [this.entries[index], this.entries[destination]] = [this.entries[destination], this.entries[index]];
    if (!this.shuffled) this.playOrder = this.entries.map(item => item.entryId);
    return true;
  }

  remove(entryId: string): { removed: boolean; next: QueueEntry | null; changedCurrent: boolean } {
    const index = this.entries.findIndex(item => item.entryId === entryId);
    if (index < 0) return { removed: false, next: this.current, changedCurrent: false };
    const changedCurrent = entryId === this.activeId;
    const orderIndex = this.playOrder.indexOf(entryId);
    this.entries.splice(index, 1);
    this.playOrder.splice(orderIndex, 1);
    if (changedCurrent) this.activeId = this.playOrder[orderIndex]
      || this.playOrder[orderIndex - 1] || null;
    return { removed: true, next: this.current, changedCurrent };
  }

  next(ended = false): QueueEntry | null {
    if (ended && this.repeatMode === 'one') return this.current;
    const index = this.playOrder.indexOf(this.activeId || '');
    if (index < 0) return null;
    const nextId = this.playOrder[index + 1]
      || (this.repeatMode === 'all' ? this.playOrder[0] : undefined);
    if (!nextId) return null;
    this.activeId = nextId;
    return this.current;
  }

  previous(): QueueEntry | null {
    const index = this.playOrder.indexOf(this.activeId || '');
    if (index < 0) return null;
    const previousId = this.playOrder[index - 1];
    if (!previousId) return null;
    this.activeId = previousId;
    return this.current;
  }

  setRepeat(mode: RepeatMode) { this.repeatMode = mode; }

  setShuffle(enabled: boolean, random: () => number = Math.random) {
    this.shuffled = enabled;
    this.resetOrder(random);
  }

  private resetOrder(random: () => number = Math.random) {
    this.playOrder = this.entries.map(item => item.entryId);
    if (!this.shuffled) return;
    const currentIndex = this.playOrder.indexOf(this.activeId || '');
    if (currentIndex >= 0) this.playOrder.splice(currentIndex, 1);
    for (let index = this.playOrder.length - 1; index > 0; index -= 1) {
      const target = Math.floor(random() * (index + 1));
      [this.playOrder[index], this.playOrder[target]] = [this.playOrder[target], this.playOrder[index]];
    }
    if (this.activeId && currentIndex >= 0) this.playOrder.unshift(this.activeId);
  }
}

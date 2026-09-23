import { Category, Song } from '../types';
import { PlaybackQueue, QueueEntry, RepeatMode } from '../player/PlaybackQueue';
import { YouTubePlayer } from '../player/YouTubePlayer';
import { PlaylistSaveError, saveYoutubePlaylist } from '../utils/youtubePlaylist';
import { LibraryStore } from '../storage/libraryStore';
import type { SavedCollection } from '../storage/libraryStore';
import { validateMomentRange } from '../utils/momentRange';

const youtubeIdPattern = /^[a-zA-Z0-9_-]{11}$/;
export type PlaybackSource = 'browse' | 'comparison' | 'saved' | 'history' | 'collection' | 'recommendation';

export function columnVideoIds(category: Category | null): string[] {
  if (!category) return [];
  return Array.from(new Set(category.items.flatMap(item => {
    const videoId = item.video_url;
    return youtubeIdPattern.test(videoId) ? [videoId] : [];
  })));
}

export class ColumnPlaylist {
  private panel: HTMLDivElement;
  private player: YouTubePlayer;
  private title: HTMLHeadingElement;
  private status: HTMLParagraphElement;
  private progress: HTMLProgressElement;
  private progressText: HTMLSpanElement;
  private seekSlider: HTMLInputElement;
  private queueHeading: HTMLHeadingElement;
  private queueHint: HTMLParagraphElement;
  private list: HTMLOListElement;
  private previousButton: HTMLButtonElement;
  private nextButton: HTMLButtonElement;
  private repeatButton: HTMLButtonElement;
  private shuffleButton: HTMLButtonElement;
  private saveButton: HTMLButtonElement | null = null;
  private saveStatus: HTMLParagraphElement | null = null;
  private category: Category | null = null;
  private songsByVideoId = new Map<string, Song>();
  private queue = new PlaybackQueue();
  private saving = false;
  private loadRevision = 0;
  private failedEntries = new Set<string>();
  private historyTimer: number | null = null;
  private rangeTimer: number | null = null;
  private trackingVideoId: string | null = null;
  private lastPosition = 0;
  private lastSampleAt = 0;
  private momentStatus: HTMLParagraphElement | null = null;
  private collectionStatus: HTMLParagraphElement | null = null;
  private collectionName: HTMLInputElement | null = null;
  private overwriteCollectionButton: HTMLButtonElement | null = null;
  private activeCollectionId: string | null = null;
  private rangeError = false;
  private rangeCompleted = false;
  private sourceByEntry = new Map<string, PlaybackSource>();
  private measuredRevision = -1;

  constructor(parent: HTMLElement, private onClose: () => void, private clientId?: string,
    private library?: LibraryStore, private onActualPlay?: (videoId: string, source: PlaybackSource) => void) {
    this.panel = document.createElement('div');
    this.panel.className = 'column-playlist-panel';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'region');
    this.panel.setAttribute('aria-label', '再生プレーヤー');
    const header = document.createElement('div');
    header.className = 'column-playlist-header';
    this.title = document.createElement('h2');
    header.append(this.title, this.button('閉じる', () => this.hide()));
    const mount = document.createElement('div');
    mount.className = 'column-playlist-player';
    this.player = new YouTubePlayer(mount, {
      onEnded: () => this.onEnded(),
      onPlaying: () => {
        if (!this.checkCurrentRange()) return;
        this.rangeCompleted = false;
        const current = this.queue.current;
        if (current && this.measuredRevision !== this.loadRevision) {
          this.measuredRevision = this.loadRevision;
          try { this.onActualPlay?.(current.videoId, this.sourceByEntry.get(current.entryId) || 'browse'); }
          catch { /* Measurement must not interrupt playback. */ }
        }
        this.status.textContent = `再生中 · キュー ${this.queuePosition()}`; this.startTracking();
      },
      onPaused: () => {
        this.stopTracking();
        if (!this.rangeError && !this.rangeCompleted) this.status.textContent = '一時停止中';
      },
      onError: code => this.onPlayerError(code),
      onAutoplayBlocked: () => {
        this.status.textContent = 'ブラウザーが再生をブロックしました。動画内の再生ボタンを押してください。';
      },
    });
    const controls = document.createElement('div');
    controls.className = 'column-playlist-controls';
    this.previousButton = this.button('前へ', () => this.playEntry(this.queue.previous(), true));
    this.nextButton = this.button('次へ', () => this.playEntry(this.queue.next(), true));
    controls.append(
      this.previousButton,
      this.button('再生', () => this.player.play()),
      this.button('一時停止', () => this.player.pause()),
      this.nextButton,
      this.button('再読み込み', () => this.playEntry(this.queue.current, false)),
    );
    this.repeatButton = this.button('リピート: オフ', () => {
      const next: RepeatMode = this.queue.repeat === 'off' ? 'all' : this.queue.repeat === 'all' ? 'one' : 'off';
      this.queue.setRepeat(next);
      this.renderQueue();
    });
    this.shuffleButton = this.button('シャッフル: オフ', () => {
      this.queue.setShuffle(!this.queue.shuffle);
      this.renderQueue();
    });
    controls.append(this.repeatButton, this.shuffleButton);
    this.status = document.createElement('p');
    this.status.className = 'column-playlist-count';
    this.status.setAttribute('role', 'status');
    const progressRow = document.createElement('div');
    progressRow.className = 'column-playlist-progress';
    this.progress = document.createElement('progress');
    this.progress.setAttribute('aria-label', '再生位置');
    this.progress.max = 1;
    this.progress.value = 0;
    this.progressText = document.createElement('span');
    this.progressText.textContent = '0:00 / 長さ不明';
    progressRow.append(this.progress, this.progressText);
    const seekRow = document.createElement('label');
    seekRow.className = 'column-playlist-seek';
    seekRow.append('再生位置を移動');
    this.seekSlider = document.createElement('input');
    this.seekSlider.type = 'range';
    this.seekSlider.min = '0';
    this.seekSlider.max = '1';
    this.seekSlider.step = '1';
    this.seekSlider.value = '0';
    this.seekSlider.disabled = true;
    this.seekSlider.onchange = () => {
      const current = this.queue.current;
      if (!current || this.player.getVideoId() !== current.videoId) return;
      const position = Number(this.seekSlider.value);
      if (!this.player.seekTo(position)) return;
      this.updateProgress(position, this.player.getDuration());
      this.sampleProgress();
    };
    seekRow.append(this.seekSlider);
    this.queueHeading = document.createElement('h3');
    this.queueHeading.className = 'column-playlist-queue-heading';
    this.queueHint = document.createElement('p');
    this.queueHint.className = 'column-playlist-queue-hint';
    this.list = document.createElement('ol');
    this.list.className = 'column-playlist-queue';
    this.panel.append(header, mount, controls, this.status, progressRow, seekRow,
      this.queueHeading, this.queueHint, this.list);
    if (this.library) {
      const moments = document.createElement('div');
      moments.className = 'column-playlist-moments';
      const heading = document.createElement('h3');
      heading.textContent = '好きな瞬間を残す';
      const label = document.createElement('input');
      label.placeholder = '短い名前（任意）';
      label.setAttribute('aria-label', '好きな瞬間の名前');
      label.maxLength = 80;
      const start = document.createElement('input');
      start.type = 'number'; start.min = '0'; start.step = '1'; start.value = '0';
      start.setAttribute('aria-label', '開始秒');
      const end = document.createElement('input');
      end.type = 'number'; end.min = '0'; end.step = '1';
      end.placeholder = '終了秒（任意）';
      end.setAttribute('aria-label', '終了秒');
      const note = document.createElement('textarea');
      note.placeholder = '好きな理由や聴きどころ（任意・共有しません）';
      note.setAttribute('aria-label', '個人メモ');
      note.maxLength = 500;
      const message = document.createElement('p');
      message.setAttribute('role', 'status');
      this.momentStatus = message;
      moments.append(heading, label, start, this.button('現在位置', () => {
        start.value = String(Math.floor(this.player.getCurrentTime()));
      }), end, note, this.button('この瞬間を保存', () => {
        const current = this.queue.current;
        if (!current) return;
        try {
          if (!start.value.trim()) throw new Error('開始秒を入力してください');
          const startSeconds = Number(start.value);
          const endSeconds = end.value ? Number(end.value) : undefined;
          const duration = this.player.getVideoId() === current.videoId ? this.player.getDuration() : 0;
          const checked = validateMomentRange(startSeconds, endSeconds, duration);
          this.library!.saveMoment({ videoId: current.videoId, startSeconds,
            endSeconds,
            label: label.value.trim() || '好きな瞬間', note: note.value.trim() });
          message.textContent = checked ? 'ライブラリに保存しました' : 'ライブラリに保存しました（動画の長さは未確認です）';
          label.value = ''; note.value = ''; end.value = '';
        } catch (error) {
          message.textContent = error instanceof Error ? error.message : '保存できませんでした';
        }
      }), message);
      this.panel.appendChild(moments);
      const collectionForm = document.createElement('div');
      collectionForm.className = 'column-playlist-collection';
      const collectionName = document.createElement('input');
      collectionName.placeholder = '選曲集の名前';
      collectionName.setAttribute('aria-label', '選曲集の名前');
      collectionName.maxLength = 80;
      this.collectionName = collectionName;
      this.collectionStatus = document.createElement('p');
      this.collectionStatus.setAttribute('role', 'status');
      collectionForm.append(collectionName, this.button('このキューを選曲集に保存', () => {
        try {
          const saved = this.library!.saveCollection(collectionName.value,
            this.queue.items.map(entry => ({ ...entry })));
          this.activeCollectionId = saved.id;
          this.overwriteCollectionButton!.hidden = false;
          this.collectionStatus!.textContent = 'マイライブラリに保存しました';
          collectionName.value = saved.name;
        } catch (error) {
          this.collectionStatus!.textContent = error instanceof Error ? error.message : '保存できませんでした';
        }
      }));
      this.overwriteCollectionButton = this.button('この選曲集を上書き保存', () => {
        if (!this.activeCollectionId) return;
        try {
          const updated = this.library!.updateCollection(this.activeCollectionId, collectionName.value,
            this.queue.items.map(entry => ({ ...entry })));
          this.title.textContent = updated.name;
          this.collectionStatus!.textContent = '選曲集を更新しました';
        } catch (error) {
          this.collectionStatus!.textContent = error instanceof Error ? error.message : '更新できませんでした';
        }
      });
      this.overwriteCollectionButton.hidden = true;
      collectionForm.append(this.overwriteCollectionButton, this.collectionStatus);
      this.panel.appendChild(collectionForm);
    }
    if (clientId) {
      this.saveButton = this.button('YouTube に保存（非公開）', () => { void this.save(); });
      this.saveButton.className = 'column-playlist-save';
      this.saveStatus = document.createElement('p');
      this.saveStatus.className = 'column-playlist-save-status';
      this.saveStatus.setAttribute('aria-live', 'polite');
      this.panel.append(this.saveButton, this.saveStatus);
    }
    parent.appendChild(this.panel);
    document.addEventListener('keydown', this.handleKeyDown);
  }

  show(category: Category, videoIds: string[], startSeconds?: number, endSeconds?: number,
    source: PlaybackSource = 'browse') {
    this.stopTracking();
    this.category = category;
    this.activeCollectionId = null;
    if (this.collectionName) this.collectionName.value = '';
    if (this.overwriteCollectionButton) this.overwriteCollectionButton.hidden = true;
    if (this.momentStatus) this.momentStatus.textContent = '';
    if (this.collectionStatus) this.collectionStatus.textContent = '';
    this.songsByVideoId = new Map(category.items.map(song => [song.video_url, song]));
    this.failedEntries.clear();
    this.queue.replace(videoIds, startSeconds, endSeconds);
    this.sourceByEntry = new Map(this.queue.items.map(entry => [entry.entryId, source]));
    this.title.textContent = category.type === 'artists'
      ? `${category.title} の楽曲を歌った動画` : `${category.title} の歌ってみた`;
    this.panel.hidden = false;
    this.renderQueue();
    this.status.textContent = `${this.queue.items.length}本 · プレーヤーの再生ボタンから開始できます`;
    if (this.saveStatus) this.saveStatus.textContent = '';
    void this.loadEntry(this.queue.current, false);
    this.panel.querySelector('button')?.focus();
  }

  showCollection(collection: SavedCollection, songs: Song[], source: PlaybackSource = 'saved',
    savedToLibrary = true) {
    this.stopTracking();
    this.category = { id: `collection_${collection.id}`, title: collection.name, items: songs, type: 'songs' };
    this.activeCollectionId = savedToLibrary ? collection.id : null;
    if (this.collectionName) this.collectionName.value = collection.name;
    if (this.overwriteCollectionButton) this.overwriteCollectionButton.hidden = !savedToLibrary;
    this.songsByVideoId = new Map(songs.map(song => [song.video_url, song]));
    this.failedEntries.clear();
    this.queue.replaceEntries(collection.entries);
    this.sourceByEntry = new Map(this.queue.items.map(entry => [entry.entryId, source]));
    this.title.textContent = collection.name;
    if (this.momentStatus) this.momentStatus.textContent = '';
    if (this.collectionStatus) this.collectionStatus.textContent = '';
    this.panel.hidden = false;
    this.renderQueue();
    if (this.saveStatus) this.saveStatus.textContent = '';
    void this.loadEntry(this.queue.current, false);
    this.panel.querySelector('button')?.focus();
  }

  enqueue(song: Song, intent: 'append' | 'play-next' = 'append', source: PlaybackSource = 'browse'): boolean {
    const wasHidden = this.panel.hidden;
    const entry = this.queue.append(song.video_url, intent);
    if (!entry) return false;
    this.sourceByEntry.set(entry.entryId, source);
    this.songsByVideoId.set(song.video_url, song);
    if (!this.category) {
      this.category = { id: 'queue', title: '再生キュー', type: 'songs', items: [song] };
      this.title.textContent = '再生キュー';
    }
    this.panel.hidden = false;
    this.renderQueue();
    if (wasHidden || this.queue.items.length === 1) void this.loadEntry(this.queue.current, false);
    return true;
  }

  hide() {
    if (this.panel.hidden || this.saving) return;
    this.loadRevision += 1;
    this.stopTracking();
    this.panel.hidden = true;
    this.player.stop();
    this.onClose();
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = action;
    return button;
  }

  private async loadEntry(entry: QueueEntry | null, autoplay: boolean) {
    if (!entry) return;
    this.stopTracking();
    this.rangeError = false;
    this.rangeCompleted = false;
    this.updateProgress(0, 0);
    const revision = ++this.loadRevision;
    this.renderQueue();
    this.status.textContent = autoplay ? '動画の再生を開始しています…' : 'プレーヤーを準備しています…';
    try {
      await this.player.load(entry, autoplay, () => revision === this.loadRevision && !this.panel.hidden);
      if (revision === this.loadRevision && !this.panel.hidden && !autoplay) {
        this.status.textContent = `キュー ${this.queuePosition()} · プレーヤーの再生ボタンから開始できます`;
      }
    } catch (error) {
      if (revision === this.loadRevision && !this.panel.hidden) {
        this.status.textContent = error instanceof Error ? error.message : '動画を読み込めませんでした';
      }
    }
  }

  private playEntry(entry: QueueEntry | null, autoplay: boolean) {
    if (entry) void this.loadEntry(entry, autoplay);
  }

  private onEnded() {
    this.stopTracking();
    const next = this.queue.next(true);
    if (next) this.playEntry(next, true);
    else this.status.textContent = '再生が終了しました';
  }

  private onPlayerError(code: number) {
    this.stopTracking();
    const current = this.queue.current;
    if (current) this.failedEntries.add(current.entryId);
    if (this.failedEntries.size >= this.queue.items.length) {
      this.status.textContent = `再生できる動画がありません（YouTubeエラー ${code}）。YouTubeで開いてください。`;
      return;
    }
    const next = this.queue.next();
    if (next) {
      this.status.textContent = `この動画を埋め込めません（YouTubeエラー ${code}）。次へ進みます。`;
      this.playEntry(next, true);
    } else {
      this.status.textContent = `この動画を埋め込めません（YouTubeエラー ${code}）。YouTubeで開いてください。`;
    }
  }

  private renderQueue() {
    this.queueHeading.textContent = `再生キュー（${this.queue.items.length}本）`;
    this.queueHint.hidden = this.queue.items.length > 1 || this.queue.hasNext;
    this.queueHint.textContent = this.queue.items.length === 0
      ? 'キューは空です。動画の「次に再生」か、列の「連続再生」で追加できます。'
      : '次へ進むには、別の動画の「次に再生」で追加するか、列の「連続再生」で複数曲を入れてください。';
    this.previousButton.disabled = !this.queue.hasPrevious;
    this.nextButton.disabled = !this.queue.hasNext;
    this.nextButton.textContent = this.queue.hasNext ? '次へ' : '次へ（キューに次の曲なし）';
    this.nextButton.title = this.nextButton.disabled ? 'キューに次の曲がありません' : 'キューの次の曲を再生';
    this.repeatButton.textContent = `リピート: ${this.queue.repeat === 'off' ? 'オフ' : this.queue.repeat === 'all' ? '全体' : '1本'}`;
    this.shuffleButton.textContent = `シャッフル: ${this.queue.shuffle ? 'オン' : 'オフ'}`;
    this.list.replaceChildren();
    for (const [index, entry] of this.queue.items.entries()) {
      const item = document.createElement('li');
      const song = this.songsByVideoId.get(entry.videoId);
      const label = song ? `${song.title} · ${song.singer_name || song.singers?.join(' / ') || ''}` : entry.videoId;
      const choose = this.button(label, () => { this.queue.select(entry.entryId); this.playEntry(entry, true); });
      if (entry.entryId === this.queue.current?.entryId) choose.setAttribute('aria-current', 'true');
      const link = document.createElement('a');
      link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(entry.videoId)}`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'YouTube';
      const up = this.button('↑', () => { this.queue.move(entry.entryId, -1); this.renderQueue(); });
      const down = this.button('↓', () => { this.queue.move(entry.entryId, 1); this.renderQueue(); });
      up.disabled = index === 0;
      down.disabled = index === this.queue.items.length - 1;
      item.append(choose, link, up, down, this.button('削除', () => {
        const result = this.queue.remove(entry.entryId);
        this.renderQueue();
        if (result.changedCurrent) {
          if (result.next) this.playEntry(result.next, true);
          else { this.loadRevision += 1; this.player.stop(); this.status.textContent = 'キューが空です'; }
        }
      }));
      this.list.appendChild(item);
    }
    if (this.saveButton) this.saveButton.disabled = this.saving || this.queue.items.length === 0;
  }

  private async save() {
    const videoIds = this.queue.items.map(entry => entry.videoId);
    if (!this.clientId || !this.category || !videoIds.length || !this.saveButton || !this.saveStatus) return;
    this.saving = true;
    this.saveButton.disabled = true;
    this.saveStatus.textContent = 'Google アカウントで認証しています… 保存処理中は閉じられません。';
    try {
      const playlistId = await saveYoutubePlaylist(this.clientId, this.title.textContent || this.category.title,
        videoIds, (saved, total) => {
          if (this.saveStatus) this.saveStatus.textContent = `YouTube に追加中: ${saved} / ${total}本`;
        });
      this.showSavedLink(playlistId, `${videoIds.length}本を非公開プレイリストに保存しました。`);
    } catch (error) {
      if (error instanceof PlaylistSaveError) {
        this.showSavedLink(error.playlistId, `${error.savedCount}本まで保存しました。残りは追加できませんでした: ${error.message}`);
      } else {
        this.saveStatus.textContent = error instanceof Error ? error.message : '保存に失敗しました';
      }
    } finally {
      this.saving = false;
      this.renderQueue();
    }
  }

  private showSavedLink(playlistId: string, message: string) {
    if (!this.saveStatus) return;
    const link = document.createElement('a');
    link.href = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'YouTube でプレイリストを開く';
    this.saveStatus.replaceChildren(document.createTextNode(`${message} `), link);
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !this.panel.hidden) { event.preventDefault(); this.hide(); }
  };

  private startTracking() {
    const current = this.queue.current;
    if (!current || this.player.getVideoId() !== current.videoId) return;
    this.stopTracking();
    this.trackingVideoId = current.videoId;
    this.lastPosition = this.player.getCurrentTime();
    this.lastSampleAt = performance.now();
    this.updateProgress(this.lastPosition, this.player.getDuration());
    try { this.library?.recordProgress(current.videoId, 0, this.lastPosition,
      this.player.getDuration()); } catch { /* Playback remains available. */ }
    this.historyTimer = window.setInterval(() => this.sampleProgress(), 5000);
    if (current.endSeconds !== undefined) {
      this.rangeTimer = window.setInterval(() => {
        if (this.player.getCurrentTime() >= current.endSeconds!) this.sampleProgress();
      }, 250);
    }
  }

  private sampleProgress() {
    if (!this.trackingVideoId || this.player.getVideoId() !== this.trackingVideoId) return;
    if (!this.checkCurrentRange()) return;
    const position = this.player.getCurrentTime();
    this.updateProgress(position, this.player.getDuration());
    const now = performance.now();
    const delta = position - this.lastPosition;
    const elapsed = (now - this.lastSampleAt) / 1000;
    if (delta > 0 && delta <= elapsed + 1.5) {
      try { this.library?.recordProgress(this.trackingVideoId, delta, position,
        this.player.getDuration()); } catch { /* Playback remains available. */ }
    }
    this.lastPosition = position;
    this.lastSampleAt = now;
    const endSeconds = this.queue.current?.endSeconds;
    if (endSeconds !== undefined && position >= endSeconds) {
      if (this.historyTimer !== null) window.clearInterval(this.historyTimer);
      this.historyTimer = null;
      if (this.rangeTimer !== null) window.clearInterval(this.rangeTimer);
      this.rangeTimer = null;
      this.trackingVideoId = null;
      this.rangeCompleted = true;
      this.player.pause();
      this.status.textContent = '保存した区間の終わりです';
    }
  }

  private updateProgress(position: number, duration: number) {
    const knownDuration = Number.isFinite(duration) && duration > 0;
    this.progress.max = knownDuration ? duration : 1;
    this.progress.value = knownDuration ? Math.min(Math.max(position, 0), duration) : 0;
    this.seekSlider.disabled = !knownDuration;
    this.seekSlider.max = knownDuration ? String(Math.floor(duration)) : '1';
    this.seekSlider.value = knownDuration ? String(Math.floor(Math.min(Math.max(position, 0), duration))) : '0';
    this.progressText.textContent = `${this.formatTime(position)} / ${knownDuration ? this.formatTime(duration) : '長さ不明'}`;
  }

  private queuePosition(): string {
    const index = this.queue.items.findIndex(item => item.entryId === this.queue.current?.entryId);
    return `${index + 1}/${this.queue.items.length}本`;
  }

  private formatTime(seconds: number): string {
    const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
  }

  private checkCurrentRange(): boolean {
    const current = this.queue.current;
    if (!current || this.player.getVideoId() !== current.videoId) return true;
    try {
      validateMomentRange(current.startSeconds || 0, current.endSeconds, this.player.getDuration());
      return true;
    } catch (error) {
      this.rangeError = true;
      this.trackingVideoId = null;
      if (this.historyTimer !== null) window.clearInterval(this.historyTimer);
      this.historyTimer = null;
      if (this.rangeTimer !== null) window.clearInterval(this.rangeTimer);
      this.rangeTimer = null;
      this.player.pause();
      this.status.textContent = error instanceof Error ? error.message : '指定した区間を再生できません';
      return false;
    }
  }

  private stopTracking() {
    if (this.historyTimer !== null) {
      this.sampleProgress();
      window.clearInterval(this.historyTimer);
      this.historyTimer = null;
    }
    if (this.rangeTimer !== null) window.clearInterval(this.rangeTimer);
    this.rangeTimer = null;
    this.trackingVideoId = null;
  }

  destroy() {
    this.stopTracking();
    document.removeEventListener('keydown', this.handleKeyDown);
    this.player.destroy();
    this.panel.remove();
  }
}

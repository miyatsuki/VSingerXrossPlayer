import type { Singer, Song } from '../types';
import { LibraryStore } from '../storage/libraryStore';
import type { Moment, SavedCollection } from '../storage/libraryStore';
import { formatVideoMomentHash } from '../state/browseRoute';
import './libraryPanel.css';

export class LibraryPanel {
  private panel: HTMLDivElement;
  private content: HTMLDivElement;
  private status: HTMLParagraphElement;
  private unsubscribe: () => void;
  private returnFocus: HTMLElement | null = null;

  constructor(parent: HTMLElement, private store: LibraryStore, private songs: Map<string, Song>,
    private singers: Map<string, Singer>, private onPlay: (song: Song) => void,
    private onSinger: (name: string) => void, private onMoment: (moment: Moment) => void,
    private onCollection: (collection: SavedCollection) => void) {
    this.panel = document.createElement('div');
    this.panel.className = 'library-panel';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', 'マイライブラリ');
    const header = document.createElement('div');
    header.className = 'library-panel-header';
    const title = document.createElement('h2');
    title.textContent = 'マイライブラリ';
    header.append(title, this.button('閉じる', () => this.hide()));
    const note = document.createElement('p');
    note.textContent = 'この端末に保存されます。';
    this.status = document.createElement('p');
    this.status.setAttribute('role', 'status');
    this.content = document.createElement('div');
    this.panel.append(header, note, this.status, this.content);
    parent.appendChild(this.panel);
    this.unsubscribe = store.subscribe(() => { if (!this.panel.hidden) this.render(); });
    document.addEventListener('keydown', this.handleKeyDown);
  }

  show() {
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.panel.hidden = false;
    this.render();
    this.panel.querySelector('button')?.focus();
  }
  hide() { this.panel.hidden = true; this.returnFocus?.focus(); }

  private render() {
    try {
      const data = this.store.read();
      this.status.textContent = '';
      this.content.replaceChildren();
      const favorites = data.favorites.filter(item => item.ref.kind === 'video').map(item => item.ref.id);
      this.section('お気に入りの歌唱', favorites, videoId => this.store.toggleFavorite({ kind: 'video', id: videoId }));
      this.section('あとで聴く', data.watchLater.map(item => item.videoId), videoId => this.store.toggleWatchLater(videoId));
      const singerFavorites = data.favorites.filter(item => item.ref.kind === 'singer');
      const singerHeading = document.createElement('h3');
      singerHeading.textContent = `お気に入りの歌い手（${singerFavorites.length}人）`;
      this.content.appendChild(singerHeading);
      for (const item of singerFavorites) {
        const singer = this.singers.get(item.ref.id);
        const row = document.createElement('div');
        row.className = 'library-row';
        const label = document.createElement('span');
        label.textContent = singer?.name || `${item.ref.id}（現在のカタログにない歌い手）`;
        row.appendChild(label);
        if (singer) row.appendChild(this.button('作品を見る', () => { this.hide(); this.onSinger(singer.name); }));
        row.appendChild(this.button('解除', () => this.store.toggleFavorite(item.ref)));
        this.content.appendChild(row);
      }
      const historyHeading = document.createElement('h3');
      historyHeading.textContent = `再生履歴（${data.history.length}本）`;
      const historyToggle = this.button(data.recordHistory ? '履歴の記録を停止' : '履歴の記録を再開',
        () => this.store.setRecordHistory(!data.recordHistory));
      this.content.append(historyHeading, historyToggle);
      for (const item of data.history) {
        const song = this.songs.get(item.videoId);
        const row = document.createElement('div');
        row.className = 'library-row';
        const label = document.createElement('span');
        label.textContent = `${song?.title || item.videoId} · ${item.viewed ? '視聴済み' : '未聴'} · ${Math.floor(item.playedSeconds)}秒`;
        row.appendChild(label);
        if (song) row.appendChild(this.button('再生', () => this.onPlay(song)));
        row.appendChild(this.button('履歴から削除', () => this.store.removeHistory(item.videoId)));
        this.content.appendChild(row);
      }
      const momentHeading = document.createElement('h3');
      momentHeading.textContent = `好きな瞬間（${data.moments.length}件）`;
      this.content.appendChild(momentHeading);
      for (const moment of data.moments) {
        const row = document.createElement('div');
        row.className = 'library-row';
        const label = document.createElement('span');
        label.textContent = `${moment.label} · ${this.songs.get(moment.videoId)?.title || moment.videoId} · ${Math.floor(moment.startSeconds)}秒`;
        row.appendChild(label);
        if (moment.note) {
          const note = document.createElement('small');
          note.textContent = moment.note;
          row.appendChild(note);
        }
        if (this.songs.has(moment.videoId)) row.appendChild(this.button('ここから再生', () => this.onMoment(moment)));
        const hash = formatVideoMomentHash(moment.videoId, Math.floor(moment.startSeconds));
        if (hash) {
          const link = document.createElement('a');
          link.href = hash;
          link.textContent = 'アプリ内リンク';
          link.title = '個人メモはリンクに含まれません';
          link.onclick = () => this.hide();
          row.appendChild(link);
        }
        const youtube = document.createElement('a');
        youtube.href = `https://www.youtube.com/watch?v=${encodeURIComponent(moment.videoId)}&t=${Math.floor(moment.startSeconds)}s`;
        youtube.target = '_blank'; youtube.rel = 'noopener noreferrer'; youtube.textContent = 'YouTube';
        row.append(youtube, this.button('削除', () => this.store.removeMoment(moment.id)));
        this.content.appendChild(row);
      }
      const collectionHeading = document.createElement('h3');
      collectionHeading.textContent = `選曲集（${data.collections.length}件）`;
      this.content.appendChild(collectionHeading);
      for (const collection of data.collections) {
        const row = document.createElement('div');
        row.className = 'library-row';
        const label = document.createElement('span');
        const missing = collection.entries.filter(entry => !this.songs.has(entry.videoId)).length;
        label.textContent = `${collection.name} · ${collection.entries.length}本${missing ? `（未収録 ${missing}本）` : ''}`;
        row.append(label, this.button('再生キューに開く', () => {
          this.hide();
          this.onCollection(collection);
        }), this.button('削除', () => this.store.removeCollection(collection.id)));
        this.content.appendChild(row);
      }
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : 'ライブラリを読み込めませんでした';
    }
  }

  private section(title: string, videoIds: string[], remove: (videoId: string) => void) {
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = `${title}（${videoIds.length}本）`;
    section.appendChild(heading);
    if (!videoIds.length) {
      const empty = document.createElement('p');
      empty.textContent = 'まだありません。曲を選んで保存してください。';
      section.appendChild(empty);
    }
    for (const videoId of videoIds) {
      const song = this.songs.get(videoId);
      const row = document.createElement('div');
      row.className = 'library-row';
      const label = document.createElement('span');
      label.textContent = song ? `${song.title} · ${song.singers?.join(' / ') || song.singer_name || ''}`
        : `${videoId}（現在のカタログにない動画）`;
      row.appendChild(label);
      if (song) row.appendChild(this.button('再生', () => this.onPlay(song)));
      const link = document.createElement('a');
      link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'YouTube';
      row.append(link, this.button('解除', () => {
        try { remove(videoId); } catch (error) {
          this.status.textContent = error instanceof Error ? error.message : '保存できませんでした';
        }
      }));
      section.appendChild(row);
    }
    this.content.appendChild(section);
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = action;
    return button;
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !this.panel.hidden) { event.preventDefault(); this.hide(); }
  };

  destroy() {
    this.unsubscribe();
    document.removeEventListener('keydown', this.handleKeyDown);
    this.panel.remove();
  }
}

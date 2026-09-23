import type { Category, Song } from '../types';
import { LibraryStore } from '../storage/libraryStore';
import { recentCovers } from '../utils/editorial';
import { formatPublishedDate } from '../utils/format';
import './editorialPanel.css';

export class EditorialPanel {
  private panel: HTMLDivElement;
  private content: HTMLDivElement;
  private mode: HTMLSelectElement;
  private returnFocus: HTMLElement | null = null;
  private unsubscribe: () => void;

  constructor(parent: HTMLElement, private songs: Song[], private library: LibraryStore,
    private singerNamesById: Map<string, string>, private onPlay: (song: Song) => void,
    private onPlayAll: (category: Category, videoIds: string[]) => void) {
    this.panel = document.createElement('div');
    this.panel.className = 'editorial-panel';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', '最近の歌ってみた');
    const header = document.createElement('div');
    header.className = 'editorial-panel-header';
    const title = document.createElement('h2');
    title.textContent = '最近の歌ってみた';
    header.append(title, this.button('閉じる', () => this.hide()));
    this.mode = document.createElement('select');
    this.mode.setAttribute('aria-label', '新着の対象');
    this.mode.add(new Option('全体から', 'all'));
    this.mode.add(new Option('お気に入り歌い手から', 'favorites'));
    this.mode.onchange = () => this.render();
    this.content = document.createElement('div');
    this.panel.append(header, this.mode, this.content);
    parent.appendChild(this.panel);
    this.unsubscribe = library.subscribe(() => { if (!this.panel.hidden) this.render(); });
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
    this.content.replaceChildren();
    let allowed: Set<string> | undefined;
    if (this.mode.value === 'favorites') {
      try {
        allowed = new Set(this.library.read().favorites.filter(item => item.ref.kind === 'singer')
          .map(item => this.singerNamesById.get(item.ref.id)).filter((name): name is string => !!name));
      } catch {
        allowed = new Set();
      }
    }
    const songs = recentCovers(this.songs, 5, allowed);
    const explanation = document.createElement('p');
    explanation.textContent = this.mode.value === 'favorites'
      ? 'この端末でお気に入りにした歌い手の、収録動画の投稿日順です。'
      : '公開スナップショットに収録された動画を投稿日順に選びました。アプリへの追加日ではありません。';
    this.content.appendChild(explanation);
    if (!songs.length) {
      const empty = document.createElement('p');
      empty.textContent = this.mode.value === 'favorites'
        ? 'お気に入りの歌い手の投稿がありません。歌い手ページから保存できます。'
        : '投稿日が確認できる動画はありません。';
      this.content.appendChild(empty);
      return;
    }
    this.content.appendChild(this.button(`${songs.length}本を表示順で再生`, () => {
      this.hide();
      this.onPlayAll({ id: 'recent', title: '最近投稿された歌唱', items: songs, type: 'songs' },
        songs.map(song => song.video_url));
    }));
    const list = document.createElement('ol');
    for (const song of songs) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = song.title;
      const detail = document.createElement('span');
      detail.textContent = `${song.singers?.join(' / ') || song.singer_name || '歌い手不明'} · ${formatPublishedDate(song.published_at!)}`;
      item.append(title, detail, this.button('再生', () => { this.hide(); this.onPlay(song); }));
      list.appendChild(item);
    }
    this.content.appendChild(list);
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

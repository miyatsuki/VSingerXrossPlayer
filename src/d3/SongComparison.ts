import type { Category, Song } from '../types';
import { CoverSort, sortCovers, uniqueCoverVideoIds } from '../utils/coverComparison';
import { formatPublishedDate } from '../utils/format';
import './songComparison.css';

export class SongComparison {
  private panel: HTMLDivElement;
  private heading: HTMLHeadingElement;
  private description: HTMLParagraphElement;
  private sort: HTMLSelectElement;
  private list: HTMLDivElement;
  private allButton: HTMLButtonElement;
  private selected: Category | null = null;
  private full: Category | null = null;
  private showAll = false;
  private returnFocus: HTMLElement | null = null;

  constructor(parent: HTMLElement, private onPlayAll: (category: Category, videoIds: string[]) => void,
    private onPlay: (song: Song) => void, private onQueue: (song: Song) => void,
    private onSinger: (singer: string) => void) {
    this.panel = document.createElement('div');
    this.panel.className = 'song-comparison';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', '同じ曲の歌ってみたを聴き比べ');
    const header = document.createElement('div');
    header.className = 'song-comparison-header';
    this.heading = document.createElement('h2');
    const close = this.button('閉じる', () => this.hide());
    header.append(this.heading, close);
    this.description = document.createElement('p');
    const actions = document.createElement('div');
    actions.className = 'song-comparison-actions';
    this.sort = document.createElement('select');
    this.sort.setAttribute('aria-label', 'カバーの並び順');
    for (const [value, label] of [['newest', '新しい順'], ['oldest', '古い順'], ['singer', '歌い手名順']]) {
      this.sort.add(new Option(label, value));
    }
    this.sort.onchange = () => this.render();
    actions.append(this.sort, this.button('表示順で連続再生', () => {
      const songs = this.songs();
      if (this.selected && songs.length) this.onPlayAll({ ...this.selected, items: songs }, uniqueCoverVideoIds(songs));
    }));
    this.allButton = this.button('全カバーを見る', () => { this.showAll = !this.showAll; this.render(); });
    actions.append(this.allButton);
    this.list = document.createElement('div');
    this.list.className = 'song-comparison-list';
    this.panel.append(header, this.description, actions, this.list);
    parent.appendChild(this.panel);
    document.addEventListener('keydown', this.handleKeyDown);
  }

  show(selected: Category, full: Category) {
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.selected = selected;
    this.full = full;
    this.showAll = false;
    this.sort.value = 'newest';
    this.panel.hidden = false;
    this.render();
    this.panel.querySelector('button')?.focus();
  }

  hide() { this.panel.hidden = true; this.returnFocus?.focus(); }

  private songs(): Song[] {
    const source = this.showAll ? this.full : this.selected;
    return sortCovers(source?.items || [], this.sort.value as CoverSort);
  }

  private render() {
    if (!this.selected || !this.full) return;
    const songs = this.songs();
    this.heading.textContent = this.selected.title;
    const artist = this.selected.artist || '原曲アーティスト未登録';
    const singers = new Set(songs.flatMap(song => song.singers?.length ? song.singers : [song.singer_name || '不明']));
    this.description.textContent = `${artist} · ${songs.length}本 / ${singers.size}人の歌い手`;
    this.allButton.hidden = this.selected.items.length === this.full.items.length;
    this.allButton.textContent = this.showAll ? '絞り込み結果に戻る' : `全${this.full.items.length}本を見る（絞り込みを外す）`;
    this.list.replaceChildren();
    for (const song of songs) {
      const row = document.createElement('article');
      row.className = 'song-comparison-row';
      const thumbnail = document.createElement('img');
      thumbnail.src = song.thumbnail_url || `https://i.ytimg.com/vi/${song.video_url}/hqdefault.jpg`;
      thumbnail.alt = '';
      thumbnail.loading = 'lazy';
      const details = document.createElement('div');
      const title = document.createElement('h3');
      title.textContent = song.title;
      const date = document.createElement('p');
      date.textContent = song.published_at ? formatPublishedDate(song.published_at) : '投稿日不明';
      details.append(title, date);
      const singerNames = song.singers?.length ? song.singers : [song.singer_name || '歌い手不明'];
      const names = document.createElement('div');
      for (const singer of singerNames) names.append(this.button(singer, () => this.onSinger(singer)));
      details.appendChild(names);
      const controls = document.createElement('div');
      controls.className = 'song-comparison-row-actions';
      controls.append(this.button('再生', () => this.onPlay(song)), this.button('次に再生', () => this.onQueue(song)));
      const youtube = document.createElement('a');
      youtube.href = `https://www.youtube.com/watch?v=${encodeURIComponent(song.video_url)}`;
      youtube.target = '_blank';
      youtube.rel = 'noopener noreferrer';
      youtube.textContent = 'YouTube';
      controls.append(youtube);
      row.append(thumbnail, details, controls);
      this.list.appendChild(row);
    }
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
    document.removeEventListener('keydown', this.handleKeyDown);
    this.panel.remove();
  }
}

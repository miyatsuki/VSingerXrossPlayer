import type { Category, Song } from '../types';
import { CoverSort, sortCovers, uniqueCoverVideoIds, selectComparisonEntries } from '../utils/coverComparison';
import type { ComparisonEntry } from '../utils/coverComparison';
import { formatPublishedDate } from '../utils/format';
import { LibraryStore } from '../storage/libraryStore';
import type { Moment } from '../storage/libraryStore';
import { appHashHref, publicShareHref } from '../utils/publicShare';
import type { VideoAnnotation } from '../domain/listeningTags';
import type { OriginalSongDetail } from '../domain/originalSongDetails';
import { ModalPanel } from './ModalPanel';
import './songComparison.css';

export class SongComparison {
  private panel: HTMLDivElement;
  private heading: HTMLHeadingElement;
  private description: HTMLParagraphElement;
  private officialLinks: HTMLDivElement;
  private sort: HTMLSelectElement;
  private list: HTMLDivElement;
  private allButton: HTMLButtonElement;
  private compareButton: HTMLButtonElement;
  private favoriteButton: HTMLButtonElement;
  private shareLink: HTMLAnchorElement;
  private unsubscribe: () => void;
  private selectedVideos = new Set<string>();
  private selectedMoments = new Map<string, string>();
  private selected: Category | null = null;
  private full: Category | null = null;
  private showAll = false;
  private modal: ModalPanel;

  constructor(parent: HTMLElement, private onPlayAll: (category: Category, videoIds: string[]) => void,
    private onPlay: (song: Song) => void, private onQueue: (song: Song) => void,
    private onSinger: (singer: string) => void, private onCompare: (entries: ComparisonEntry[], title: string) => void,
    private library: LibraryStore,
    private onPlayMoment: (song: Song, moment: NonNullable<VideoAnnotation['moments']>[number]) => void,
    private originalDetails: ReadonlyMap<string, OriginalSongDetail>,
    private originalDetailsError = false, private onOpen?: (originalKey: string) => void,
    private staticOriginalKeys: ReadonlySet<string> = new Set()) {
    this.panel = document.createElement('div');
    this.panel.className = 'song-comparison';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', '同じ曲の歌ってみたを聴き比べ');
    const header = document.createElement('div');
    header.className = 'song-comparison-header';
    this.heading = document.createElement('h2');
    const close = this.button('閉じる', () => this.hide());
    this.favoriteButton = this.button('原曲をお気に入り', () => {
      const originalKey = this.full?.id.startsWith('cat_song_') ? this.full.id.slice('cat_song_'.length) : null;
      if (!originalKey) return;
      try { this.library.toggleFavorite({ kind: 'song', id: originalKey }); }
      catch { this.favoriteButton.textContent = '原曲を保存できませんでした'; }
    });
    this.shareLink = document.createElement('a');
    this.shareLink.textContent = '原曲の共有ページ';
    this.shareLink.target = '_blank';
    this.shareLink.rel = 'noopener noreferrer';
    header.append(this.heading, this.favoriteButton, this.shareLink, close);
    this.description = document.createElement('p');
    this.officialLinks = document.createElement('div');
    this.officialLinks.className = 'song-comparison-official';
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
      if (this.selected && songs.length) {
        this.hide();
        this.onPlayAll({ ...this.selected, items: songs }, uniqueCoverVideoIds(songs));
      }
    }));
    this.allButton = this.button('全カバーを見る', () => {
      this.showAll = !this.showAll;
      this.selectedVideos.clear();
      this.selectedMoments.clear();
      this.render();
    });
    this.compareButton = this.button('2〜3本を選んで聴き比べ', () => {
      try {
        const entries = selectComparisonEntries(this.songs(), this.selectedVideos, this.selectedMoments, this.moments());
        this.hide();
        this.onCompare(entries, this.selected?.title || '聴き比べ');
      } catch { this.updateCompareButton(); }
    });
    actions.append(this.allButton, this.compareButton);
    this.list = document.createElement('div');
    this.list.className = 'song-comparison-list';
    this.panel.append(header, this.description, this.officialLinks, actions, this.list);
    parent.appendChild(this.panel);
    this.modal = new ModalPanel(this.panel, () => this.hide());
    this.unsubscribe = library.subscribe(() => { if (!this.panel.hidden) this.render(); });
  }

  show(selected: Category, full: Category) {
    this.selected = selected;
    this.full = full;
    this.showAll = false;
    this.selectedVideos.clear();
    this.selectedMoments.clear();
    this.sort.value = 'newest';
    this.render();
    this.modal.open();
    const originalKey = full.id.startsWith('cat_song_') ? full.id.slice('cat_song_'.length) : '';
    if (originalKey) this.onOpen?.(originalKey);
  }

  hide() { this.modal.close(); }

  private songs(): Song[] {
    const source = this.showAll ? this.full : this.selected;
    return sortCovers(source?.items || [], this.sort.value as CoverSort);
  }

  private moments(): Moment[] {
    try { return this.library.read().moments; } catch { return []; }
  }

  private render() {
    if (!this.selected || !this.full) return;
    const songs = this.songs();
    this.heading.textContent = this.selected.title;
    const originalKey = this.full.id.startsWith('cat_song_') ? this.full.id.slice('cat_song_'.length) : '';
    const staticShare = this.staticOriginalKeys.has(originalKey);
    this.favoriteButton.hidden = !originalKey;
    this.shareLink.hidden = !originalKey;
    if (originalKey) this.shareLink.href = staticShare
      ? publicShareHref('song', originalKey) : appHashHref('song', originalKey);
    this.shareLink.textContent = staticShare ? '原曲の共有ページ' : 'この曲のアプリ内リンク';
    try {
      const subject = originalKey.startsWith('id:') ? '原曲' : '暫定グループ';
      this.favoriteButton.textContent = this.library.isFavorite({ kind: 'song', id: originalKey })
        ? `${subject}のお気に入りを解除` : `${subject}をお気に入り`;
    } catch { this.favoriteButton.textContent = '原曲の保存状態を確認できません'; }
    const artist = this.selected.artist || '原曲アーティスト未登録';
    const singers = new Set(songs.flatMap(song => song.singers?.length ? song.singers : [song.singer_name || '不明']));
    const identityNote = originalKey.startsWith('title:')
      ? '曲名だけで暫定照合しています。同名の別曲の可能性があるため、原曲IDが確定した歌唱とは分けています。'
      : originalKey.startsWith('video:') ? '原曲が特定されていない動画です。' : '';
    this.description.textContent = `${artist} · ${songs.length}本 / ${singers.size}人の歌い手${identityNote ? ` · ${identityNote}` : ''}`;
    this.renderOfficialLinks(originalKey);
    this.allButton.hidden = this.selected.items.length === this.full.items.length;
    this.allButton.textContent = this.showAll ? '絞り込み結果に戻る' : `全${this.full.items.length}本を見る（絞り込みを外す）`;
    this.list.replaceChildren();
    const moments = this.moments();
    let favoriteIds = new Set<string>();
    try {
      favoriteIds = new Set(this.library.read().favorites.filter(item => item.ref.kind === 'video')
        .map(item => item.ref.id));
    } catch { /* 保存データが読めなくても比較は続ける */ }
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
      if (song.annotation?.status === 'verified') {
        const annotation = document.createElement('p');
        const kindLabels = { voice: '声', expression: '歌唱', arrangement: 'アレンジ', mood: '気分' };
        const tagLabels = (['voice', 'expression', 'arrangement', 'mood'] as const)
          .map(kind => {
            const labels = song.listeningTags?.filter(tag => tag.kind === kind).map(tag => tag.label) || [];
            return labels.length ? `${kindLabels[kind]}: ${labels.join('・')}` : '';
          }).filter(Boolean);
        annotation.textContent = `${song.annotation.authorType === 'editor' ? '編集者確認' : 'AI案を実動画で確認'}: ${tagLabels.join(' / ') || 'タグなし'}${song.annotation.summary ? ` — ${song.annotation.summary}` : ''}`;
        details.appendChild(annotation);
      }
      const singerNames = song.singers?.length ? song.singers : [song.singer_name || '歌い手不明'];
      const names = document.createElement('div');
      for (const singer of singerNames) names.append(this.button(singer, () => this.onSinger(singer)));
      details.appendChild(names);
      const controls = document.createElement('div');
      controls.className = 'song-comparison-row-actions';
      const selection = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = this.selectedVideos.has(song.video_url);
      checkbox.setAttribute('aria-label', `${song.title} · ${singerNames.join(' / ')}を比較に選ぶ`);
      checkbox.onchange = () => {
        if (checkbox.checked && this.selectedVideos.size >= 3) {
          checkbox.checked = false;
          this.compareButton.textContent = '比較できるのは3本までです';
          return;
        }
        if (checkbox.checked) this.selectedVideos.add(song.video_url);
        else this.selectedVideos.delete(song.video_url);
        this.updateCompareButton();
      };
      selection.append(checkbox, '比較に選ぶ');
      controls.appendChild(selection);
      const songMoments = moments.filter(moment => moment.videoId === song.video_url);
      if (songMoments.length) {
        const momentSelect = document.createElement('select');
        momentSelect.setAttribute('aria-label', `${song.title}の比較開始位置`);
        momentSelect.add(new Option('最初から', ''));
        for (const moment of songMoments) momentSelect.add(new Option(
          `${moment.label} · ${Math.floor(moment.startSeconds)}秒`, moment.id));
        momentSelect.value = this.selectedMoments.get(song.video_url) || '';
        momentSelect.onchange = () => this.selectedMoments.set(song.video_url, momentSelect.value);
        controls.appendChild(momentSelect);
      }
      controls.append(this.button('再生', () => { this.hide(); this.onPlay(song); }),
        this.button('次に再生', () => { this.hide(); this.onQueue(song); }));
      if (song.annotation?.status === 'verified') {
        for (const moment of song.annotation.moments || []) {
          controls.appendChild(this.button(`聴きどころ「${moment.label}」から再生（${Math.floor(moment.startSeconds)}秒）`,
            () => { this.hide(); this.onPlayMoment(song, moment); }));
        }
      }
      controls.appendChild(this.button(favoriteIds.has(song.video_url)
        ? 'お気に入り解除' : 'お気に入り', () => {
        try { this.library.toggleFavorite({ kind: 'video', id: song.video_url }); this.render(); }
        catch { /* 保存できなくても比較は続けられる */ }
      }));
      const youtube = document.createElement('a');
      youtube.href = `https://www.youtube.com/watch?v=${encodeURIComponent(song.video_url)}`;
      youtube.target = '_blank';
      youtube.rel = 'noopener noreferrer';
      youtube.textContent = 'YouTube';
      controls.append(youtube);
      row.append(thumbnail, details, controls);
      this.list.appendChild(row);
    }
    this.updateCompareButton();
  }

  private renderOfficialLinks(originalKey: string) {
    this.officialLinks.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = '原曲の公式動画';
    this.officialLinks.appendChild(heading);
    if (this.originalDetailsError) {
      const notice = document.createElement('p');
      notice.textContent = '公式動画の編集データを読み取れませんでした。カバーの聴き比べは利用できます。';
      this.officialLinks.appendChild(notice);
      return;
    }
    const detail = this.originalDetails.get(originalKey);
    if (!detail) {
      const notice = document.createElement('p');
      notice.textContent = '公式動画は未登録です。確認できたリンクだけを掲載します。';
      this.officialLinks.appendChild(notice);
      return;
    }
    const list = document.createElement('ul');
    for (const video of detail.officialVideos) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = video.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = video.label;
      const source = document.createElement('a');
      source.href = video.sourceUrl;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      source.textContent = '出典';
      item.append(link, ' · ', source, ` · ${video.reviewedAt}確認`);
      list.appendChild(item);
    }
    this.officialLinks.appendChild(list);
  }

  private updateCompareButton() {
    this.compareButton.disabled = this.selectedVideos.size < 2;
    this.compareButton.textContent = this.selectedVideos.size
      ? `選んだ${this.selectedVideos.size}本を聴き比べ` : '2〜3本を選んで聴き比べ';
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = action;
    return button;
  }

  destroy() {
    this.unsubscribe();
    this.modal.destroy();
    this.panel.remove();
  }
}

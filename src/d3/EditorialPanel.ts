import type { Category, Song } from '../types';
import { LibraryStore } from '../storage/libraryStore';
import { collaborationCovers, moodCovers, recentCovers, tokyoWeekStart,
  unheardSingerCovers, weeklyAddedCovers, favoriteSingerContrasts } from '../utils/editorial';
import { formatPublishedDate } from '../utils/format';
import { formatSharedCollectionHash } from '../state/sharedCollection';
import { formatEditorialHash } from '../state/browseRoute';
import { shareWithCopy } from '../utils/shareLink';
import type { EditorialCollection } from '../domain/editorialCollections';
import { ModalPanel } from './ModalPanel';
import './editorialPanel.css';

export class EditorialPanel {
  private panel: HTMLDivElement;
  private content: HTMLDivElement;
  private mode: HTMLSelectElement;
  private status = document.createElement('p');
  private manualLink = document.createElement('input');
  private modal: ModalPanel;
  private unsubscribe: () => void;

  constructor(parent: HTMLElement, private songs: Song[], private library: LibraryStore,
    private singerNamesById: Map<string, string>, private onPlay: (song: Song) => void,
    private onPlayAll: (category: Category, videoIds: string[]) => void,
    private onQueueAll: (songs: Song[]) => void,
    private collections: EditorialCollection[],
    private onPlayMoment: (song: Song, startSeconds: number, endSeconds?: number) => void,
    private onShareSuccess?: (method: 'shared' | 'copied') => void,
    private onClose?: () => void) {
    this.panel = document.createElement('div');
    this.panel.className = 'editorial-panel';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', '歌ってみた特集');
    const header = document.createElement('div');
    header.className = 'editorial-panel-header';
    const title = document.createElement('h2');
    title.textContent = '歌ってみた特集';
    header.append(title, this.button('閉じる', () => this.hide()));
    this.mode = document.createElement('select');
    this.mode.setAttribute('aria-label', '特集を選ぶ');
    for (const collection of collections) this.mode.add(new Option(collection.title, `fixed:${collection.id}`));
    this.mode.add(new Option('全体から', 'all'));
    this.mode.add(new Option('お気に入り歌い手から', 'favorites'));
    this.mode.add(new Option('今週アプリに初めて収録', 'added'));
    this.mode.add(new Option('まだ聴いていない5人', 'unheard'));
    this.mode.add(new Option('コラボから知る5人', 'collaborations'));
    if (songs.some(song => song.annotation?.status === 'verified'
      && song.annotation.tagIds.includes('mood-night'))) {
      this.mode.add(new Option('夜に聴きたい', 'mood-night'));
    }
    if (songs.some(song => song.annotation?.status === 'verified'
      && song.annotation.tagIds.includes('mood-energizing'))) {
      this.mode.add(new Option('元気が出る', 'mood-energizing'));
    }
    if (songs.some(song => song.annotation?.status === 'verified' && song.listeningTags?.length)) {
      this.mode.add(new Option('推しの意外な一面', 'unexpected'));
    }
    this.mode.onchange = () => {
      this.onClose?.();
      this.status.textContent = '';
      this.manualLink.hidden = true;
      this.render();
    };
    this.content = document.createElement('div');
    this.status.setAttribute('role', 'status');
    this.manualLink.type = 'text';
    this.manualLink.readOnly = true;
    this.manualLink.hidden = true;
    this.manualLink.setAttribute('aria-label', 'コピー用の特集リンク');
    this.panel.append(header, this.mode, this.content, this.status, this.manualLink);
    parent.appendChild(this.panel);
    this.modal = new ModalPanel(this.panel, () => this.hide());
    this.unsubscribe = library.subscribe(() => { if (!this.panel.hidden) this.render(); });
  }

  show(collectionId?: string): boolean {
    if (collectionId) {
      if (!this.collections.some(collection => collection.id === collectionId)) return false;
      this.mode.value = `fixed:${collectionId}`;
    }
    this.render();
    this.modal.open();
    return true;
  }
  hide(notifyClose = true) { this.modal.close(); if (notifyClose) this.onClose?.(); }

  private render() {
    this.content.replaceChildren();
    const fixed = this.collections.find(collection => this.mode.value === `fixed:${collection.id}`);
    if (fixed) { this.renderFixed(fixed); return; }
    let allowed: Set<string> | undefined;
    if (this.mode.value === 'favorites' || this.mode.value === 'unexpected') {
      try {
        allowed = new Set(this.library.read().favorites.filter(item => item.ref.kind === 'singer')
          .map(item => this.singerNamesById.get(item.ref.id)).filter((name): name is string => !!name));
      } catch {
        allowed = new Set();
      }
    }
    const added = this.mode.value === 'added';
    let viewedIds = new Set<string>();
    try {
      viewedIds = new Set(this.library.read().history.filter(item => item.viewed).map(item => item.videoId));
    } catch {
      // Public catalog can still be browsed when local storage is unavailable.
    }
    const mode = this.mode.value;
    const songs = added ? weeklyAddedCovers(this.songs, new Date())
      : mode === 'unheard' ? unheardSingerCovers(this.songs, viewedIds)
      : mode === 'collaborations' ? collaborationCovers(this.songs, viewedIds)
      : mode === 'mood-night' || mode === 'mood-energizing' ? moodCovers(this.songs, mode)
      : mode === 'unexpected' ? favoriteSingerContrasts(this.songs, allowed || new Set())
      : recentCovers(this.songs, 5, allowed);
    const explanation = document.createElement('p');
    explanation.textContent = added
      ? `アプリに初めて収録した日時が、東京時間の今週（月曜開始・${tokyoWeekStart(new Date())}〜）に入る動画です。投稿日とは異なります。初回収録日のない古いデータは含めません。`
      : this.mode.value === 'favorites'
      ? 'この端末でお気に入りにした歌い手の、収録動画の投稿日順です。'
      : mode === 'unheard'
      ? 'この端末で視聴済みの動画に登場していない歌い手から、1人1本ずつ選びました。履歴を削除すると候補も変わります。'
      : mode === 'collaborations'
      ? '確認済みの共演者を含む未視聴動画から、まだ聴いていない共演者を1人ずつ紹介します。'
      : mode === 'mood-night' || mode === 'mood-energizing'
      ? '実動画の確認済み注釈に付いた気分タグから選びました。気分は編集者の提案です。'
      : mode === 'unexpected'
      ? 'お気に入り歌い手の、動画ごとの確認済み注釈が異なる2曲です。意外かどうかは聴く人の判断であり、歌い手の固定属性ではありません。'
      : '公開スナップショットに収録された動画を投稿日順に選びました。アプリへの追加日ではありません。';
    this.content.appendChild(explanation);
    if (!songs.length) {
      const empty = document.createElement('p');
      empty.textContent = added
        ? '今週の初回収録日が記録された動画はありません。過去の収録日は推測しません。'
        : this.mode.value === 'favorites'
        ? 'お気に入りの歌い手の投稿がありません。歌い手ページから保存できます。'
        : mode === 'unheard' ? '未視聴の歌い手が見つかりません。視聴履歴を変えると候補が変わります。'
        : mode === 'collaborations' ? '確認済みの共演者を含む未視聴動画がありません。'
        : mode === 'mood-night' || mode === 'mood-energizing' ? '確認済みの気分タグが付いた動画がありません。'
        : mode === 'unexpected' ? 'お気に入りの歌い手に、確認済み注釈が異なる2曲はまだありません。'
        : '投稿日が確認できる動画はありません。';
      this.content.appendChild(empty);
      return;
    }
    const title = added ? '今週アプリに追加された歌唱'
      : mode === 'favorites' ? 'お気に入り歌い手の最近の歌唱'
      : mode === 'unheard' ? 'まだ聴いていない5人'
      : mode === 'collaborations' ? 'コラボから知る5人'
      : mode === 'mood-night' ? '夜に聴きたい'
      : mode === 'mood-energizing' ? '元気が出る'
      : mode === 'unexpected' ? '推しの意外な一面'
      : '最近投稿された歌唱';
    const entries = songs.map(song => ({ entryId: crypto.randomUUID(), videoId: song.video_url }));
    const actions = document.createElement('div');
    actions.className = 'editorial-panel-actions';
    actions.appendChild(this.button(`${songs.length}本を表示順で再生`, () => {
      this.hide();
      this.onPlayAll({ id: 'recent', title, items: songs, type: 'songs' },
        songs.map(song => song.video_url));
    }));
    actions.appendChild(this.button('この曲順を選曲集に保存', () => {
      try {
        this.library.saveCollection(title, entries,
          `${explanation.textContent} 保存時点の曲順です。`);
        this.status.textContent = `${songs.length}本をマイライブラリに保存しました`;
      } catch (error) {
        this.status.textContent = error instanceof Error ? error.message : '選曲集を保存できませんでした';
      }
    }));
    actions.appendChild(this.button(`${songs.length}本を再生キューに追加`, () => {
      this.hide();
      this.onQueueAll(songs);
    }));
    actions.appendChild(this.button('この曲順のリンクをコピー', () => {
      void this.shareSongs(title, entries, false);
    }));
    if (typeof navigator.share === 'function') actions.appendChild(this.button('共有メニューを開く', () => {
      void this.shareSongs(title, entries, true);
    }));
    this.content.appendChild(actions);
    const list = document.createElement('ol');
    for (const song of songs) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = song.title;
      const detail = document.createElement('span');
      const date = added && song.first_seen_at
        ? `初回収録 ${new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'medium' }).format(new Date(song.first_seen_at))}`
        : song.published_at ? formatPublishedDate(song.published_at) : '投稿日不明';
      detail.textContent = `${song.singers?.join(' / ') || song.singer_name || '歌い手不明'} · ${date}`
        + (mode === 'unexpected' ? ` · 確認済み注釈: ${song.listeningTags?.map(tag => tag.label).join('・')}` : '');
      item.append(title, detail, this.button('再生', () => { this.hide(); this.onPlay(song); }));
      list.appendChild(item);
    }
    this.content.appendChild(list);
  }

  private renderFixed(collection: EditorialCollection) {
    const songsByVideo = new Map(this.songs.map(song => [song.video_url, song]));
    const available = collection.items.flatMap(item => {
      const song = songsByVideo.get(item.videoId);
      return song ? [{ item, song }] : [];
    });
    const intro = document.createElement('div');
    intro.className = 'editorial-panel-intro';
    const theme = document.createElement('p');
    theme.textContent = collection.theme;
    const description = document.createElement('p');
    description.textContent = collection.description;
    intro.append(theme, description);
    this.content.appendChild(intro);
    const missing = collection.items.length - available.length;
    if (missing) {
      const notice = document.createElement('p');
      notice.textContent = `${missing}本は現在の公開データにないため表示していません。`;
      this.content.appendChild(notice);
    }
    if (!available.length) {
      const empty = document.createElement('p');
      empty.textContent = '現在再生できる動画はありません。';
      this.content.appendChild(empty);
      return;
    }
    let viewedIds = new Set<string>();
    try {
      viewedIds = new Set(this.library.read().history
        .filter(item => item.viewed).map(item => item.videoId));
    } catch {
      // A damaged or unavailable local save must not hide the public collection.
    }
    if (available.every(({ item }) => viewedIds.has(item.videoId))) {
      const notice = document.createElement('p');
      notice.textContent = 'この特集はすべて視聴済みです。もう一度、表示順で再生できます。';
      this.content.appendChild(notice);
    }
    const songs = available.map(({ song }) => song);
    const entries = available.map(({ item }) => ({
      entryId: crypto.randomUUID(), videoId: item.videoId,
      ...(item.moment ? { startSeconds: item.moment.startSeconds,
        endSeconds: item.moment.endSeconds } : {}),
    }));
    const actions = document.createElement('div');
    actions.className = 'editorial-panel-actions';
    actions.appendChild(this.button(`${songs.length}本を表示順で再生`, () => {
      this.hide();
      this.onPlayAll({ id: `editorial_${collection.id}`, title: collection.title,
        type: 'songs', items: songs }, songs.map(song => song.video_url));
    }));
    actions.appendChild(this.button('この特集を選曲集に保存', () => {
      try {
        this.library.saveCollection(collection.title, entries, collection.description);
        this.status.textContent = `${songs.length}本をマイライブラリに保存しました`;
      } catch (error) {
        this.status.textContent = error instanceof Error ? error.message : '選曲集を保存できませんでした';
      }
    }));
    actions.appendChild(this.button(`${songs.length}本を再生キューに追加`, () => {
      this.hide();
      this.onQueueAll(songs);
    }));
    actions.appendChild(this.button('この曲順の共有リンクをコピー', () => {
      void this.shareSongs(collection.title, entries, false);
    }));
    const featureHash = formatEditorialHash(collection.id);
    if (featureHash) actions.appendChild(this.button('この特集ページのリンクをコピー', () => {
      void this.shareUrl(collection.title,
        `${window.location.origin}${window.location.pathname}${featureHash}`, false);
    }));
    if (typeof navigator.share === 'function') actions.appendChild(this.button('共有メニューを開く', () => {
      void this.shareSongs(collection.title, entries, true);
    }));
    this.content.appendChild(actions);
    const list = document.createElement('ol');
    for (const { item: entry, song } of available) {
      const row = document.createElement('li');
      row.className = 'editorial-panel-item';
      const name = document.createElement('strong');
      name.textContent = song.title;
      const detail = document.createElement('span');
      detail.textContent = song.singers?.join(' / ') || song.singer_name || '歌い手不明';
      if (viewedIds.has(entry.videoId)) detail.textContent += ' · 視聴済み';
      const introduction = document.createElement('p');
      introduction.textContent = entry.introduction;
      row.append(name, detail, introduction,
        this.button('再生', () => { this.hide(); this.onPlay(song); }));
      if (entry.moment) row.appendChild(this.button(`聴きどころ: ${entry.moment.label}`, () => {
        this.hide();
        this.onPlayMoment(song, entry.moment!.startSeconds, entry.moment!.endSeconds);
      }));
      list.appendChild(row);
    }
    this.content.appendChild(list);
  }

  private async shareSongs(name: string, entries: { entryId: string; videoId: string;
    startSeconds?: number; endSeconds?: number }[], useNative: boolean) {
    try {
      const hash = formatSharedCollectionHash({ name, entries });
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      await this.shareUrl(name, url, useNative);
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : '共有リンクを作れませんでした';
    }
  }

  private async shareUrl(name: string, url: string, useNative: boolean) {
    try {
      const share = useNative && typeof navigator.share === 'function' ? navigator.share.bind(navigator) : undefined;
      const copy = navigator.clipboard?.writeText
        ? (value: string) => navigator.clipboard.writeText(value) : () => Promise.reject(new Error('コピーを利用できません'));
      const result = await shareWithCopy(url, name, share, copy, this.onShareSuccess);
      this.manualLink.hidden = result !== 'manual';
      if (result === 'manual') {
        this.manualLink.value = url;
        this.manualLink.select();
      }
      this.status.textContent = result === 'shared' ? '共有メニューにリンクを渡しました'
        : result === 'copied' ? 'リンクをコピーしました'
          : result === 'cancelled' ? '共有をキャンセルしました'
            : '自動コピーできませんでした。選択されたリンクをコピーしてください';
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : '共有リンクを作れませんでした';
    }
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

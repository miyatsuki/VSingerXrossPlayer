import type { Category, Singer, Song } from '../types';
import type { SingerProfile } from '../domain/catalog';
import type { EditorialCollection } from '../domain/editorialCollections';
import { LibraryStore } from '../storage/libraryStore';
import { selectSingerSongs, selectIntroSongs, selectDatedContrast, selectTagContrast,
  topOriginalArtists, formatFirstSeenAt, confirmedCollaborations,
  SingerCreditFilter, SingerSongOrder } from '../utils/singerPage';
import { formatPublishedDate } from '../utils/format';
import { publicShareHref } from '../utils/publicShare';
import { formatEditorialHash } from '../state/browseRoute';
import type { VideoAnnotation } from '../domain/listeningTags';
import { ModalPanel } from './ModalPanel';
import './singerPage.css';

export class SingerPage {
  private panel: HTMLDivElement;
  private content: HTMLDivElement;
  private singer: Singer | null = null;
  private category: Category | null = null;
  private profile: SingerProfile | undefined;
  private artistFilter: string | null = null;
  private order: HTMLSelectElement;
  private credit: HTMLSelectElement;
  private unseen: HTMLInputElement;
  private modal: ModalPanel;
  private unsubscribe: () => void;

  constructor(parent: HTMLElement, private library: LibraryStore, private onPlay: (song: Song) => void,
    private onQueue: (song: Song) => void, private onSinger: (name: string) => void,
    private onPlayMoment: (song: Song, moment: NonNullable<VideoAnnotation['moments']>[number]) => void,
    private onClose?: () => void,
    private onCompare?: (songs: Song[], title: string) => void,
    private collections: EditorialCollection[] = []) {
    this.panel = document.createElement('div');
    this.panel.className = 'singer-page';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', '歌い手ページ');
    const header = document.createElement('div');
    header.className = 'singer-page-header';
    const heading = document.createElement('h2');
    heading.textContent = '歌い手ページ';
    header.append(heading, this.button('閉じる', () => this.hide()));
    const controls = document.createElement('div');
    controls.className = 'singer-page-controls';
    this.order = document.createElement('select');
    this.order.setAttribute('aria-label', '作品の並び順');
    this.order.add(new Option('投稿が新しい順', 'newest'));
    this.order.add(new Option('投稿が古い順', 'oldest'));
    this.order.add(new Option('アプリ初収録が新しい順', 'added'));
    this.credit = document.createElement('select');
    this.credit.setAttribute('aria-label', '歌唱形態');
    this.credit.add(new Option('すべて', 'all'));
    this.credit.add(new Option('ソロ', 'solo'));
    this.credit.add(new Option('コラボ', 'collab'));
    const unseenLabel = document.createElement('label');
    this.unseen = document.createElement('input');
    this.unseen.type = 'checkbox';
    unseenLabel.append(this.unseen, 'この端末で未聴');
    controls.append(this.order, this.credit, unseenLabel);
    this.order.onchange = () => this.render();
    this.credit.onchange = () => this.render();
    this.unseen.onchange = () => this.render();
    this.content = document.createElement('div');
    this.panel.append(header, controls, this.content);
    parent.appendChild(this.panel);
    this.modal = new ModalPanel(this.panel, () => this.hide());
    this.unsubscribe = library.subscribe(() => { if (!this.panel.hidden) this.render(); });
  }

  show(singer: Singer, category: Category, profile?: SingerProfile) {
    this.singer = singer;
    this.category = category;
    this.profile = profile;
    this.artistFilter = null;
    this.order.options[2].disabled = !category.items.some(song => formatFirstSeenAt(song.first_seen_at));
    this.order.value = 'newest';
    this.credit.value = 'all';
    this.unseen.checked = false;
    this.render();
    this.modal.open();
  }

  hide() {
    if (this.panel.hidden) return;
    this.modal.close();
    this.onClose?.();
  }

  private render() {
    if (!this.singer || !this.category) return;
    this.content.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = this.singer.name;
    const description = document.createElement('p');
    description.textContent = this.singer.description || '紹介文はまだありません。';
    const count = document.createElement('p');
    count.textContent = `このアプリに収録した歌唱: ${new Set(this.category.items.map(song => song.video_url)).size}本`;
    this.content.append(heading, description, count);
    const shareLink = document.createElement('a');
    shareLink.href = publicShareHref('singer', this.singer.id);
    shareLink.target = '_blank';
    shareLink.rel = 'noopener noreferrer';
    shareLink.textContent = 'この歌い手の共有ページ';
    this.content.appendChild(shareLink);
    if (this.singer.tags?.length) {
      const tags = document.createElement('p');
      tags.textContent = this.singer.tags.join(' · ');
      this.content.appendChild(tags);
    }
    for (const channelId of this.profile?.officialChannelIds || []) {
      const link = document.createElement('a');
      link.href = `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = '確認済み公式チャンネル';
      this.content.appendChild(link);
    }
    let history: ReturnType<LibraryStore['read']>['history'] = [];
    try {
      const data = this.library.read();
      history = data.history;
      const saved = data.favorites.some(item => item.ref.kind === 'singer' && item.ref.id === this.singer!.id);
      const favorite = this.button(saved ? 'お気に入り歌い手を解除' : '歌い手をお気に入り', () => {
        try { this.library.toggleFavorite({ kind: 'singer', id: this.singer!.id }); }
        catch { this.render(); }
      });
      this.content.appendChild(favorite);
    } catch {
      const warning = document.createElement('p');
      warning.textContent = 'ライブラリを読み込めません。作品の閲覧と再生は利用できます。';
      this.content.appendChild(warning);
    }
    const intro = selectIntroSongs(this.category.items, this.profile?.featuredVideoIds);
    if (intro.songs.length) {
      const introHeading = document.createElement('h3');
      introHeading.textContent = `まず聴く${intro.songs.length}曲`;
      const introNote = document.createElement('p');
      introNote.textContent = intro.curatedCount === 3 ? '編集者が選んだ収録作品です。'
        : intro.curatedCount ? '編集者の選曲を優先し、残りは投稿日が新しい収録作品から表示しています。'
          : '投稿日が新しい収録作品から表示しています。代表曲の評価ではありません。';
      const introList = document.createElement('div');
      introList.className = 'singer-page-intro';
      for (const song of intro.songs) {
        const row = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = song.title;
        row.append(title,
          this.button('再生', () => { this.hide(); this.onPlay(song); }),
          this.button('次に再生', () => { this.hide(); this.onQueue(song); }));
        introList.appendChild(row);
      }
      this.content.append(introHeading, introNote, introList);
    }
    const dated = selectDatedContrast(this.category.items);
    if (dated) {
      const heading = document.createElement('h3');
      heading.textContent = '昔と今を聴き比べる';
      const note = document.createElement('p');
      note.textContent = '収録作品の投稿日が最も古い1本と新しい1本です。歌唱の優劣や成長を判定したものではありません。';
      this.content.append(heading, note,
        this.pairList(dated, song => `投稿日: ${this.absoluteDate(song.published_at)}`,
          `${this.singer.name}の昔と今`));
    }
    const tagged = selectTagContrast(this.category.items);
    if (tagged) {
      const heading = document.createElement('h3');
      heading.textContent = 'こんな一面も';
      const note = document.createElement('p');
      note.textContent = '動画ごとに確認された注釈が異なる2曲です。声質などを歌い手の固定属性とは見なしません。';
      this.content.append(heading, note,
        this.pairList(tagged, song => (song.listeningTags || []).map(tag => tag.label).join('・'),
          `${this.singer.name}の異なる注釈`));
    }
    const related = this.collections.filter(collection => collection.singerId === this.singer!.id);
    if (related.length) {
      const heading = document.createElement('h3');
      heading.textContent = 'この歌い手の編集特集';
      const list = document.createElement('div');
      list.className = 'singer-page-related';
      for (const collection of related) {
        const hash = formatEditorialHash(collection.id);
        if (!hash) continue;
        const link = document.createElement('a');
        link.href = hash;
        link.textContent = collection.title;
        const description = document.createElement('span');
        description.textContent = collection.description;
        const row = document.createElement('div');
        row.append(link, description);
        list.appendChild(row);
      }
      this.content.append(heading, list);
    }
    const artists = topOriginalArtists(this.category.items);
    if (artists.length) {
      const artistHeading = document.createElement('h3');
      artistHeading.textContent = 'よく歌っている原曲アーティスト';
      const artistList = document.createElement('div');
      artistList.className = 'singer-page-artists';
      for (const artist of artists) {
        const button = this.button(`${artist.name}（${artist.count}本）`, () => {
          this.artistFilter = this.artistFilter === artist.name ? null : artist.name;
          this.render();
        });
        button.setAttribute('aria-pressed', String(this.artistFilter === artist.name));
        artistList.appendChild(button);
      }
      this.content.append(artistHeading, artistList);
    }
    const unseenIds = this.unseen.checked
      ? new Set(this.category.items.filter(song => !history.some(item => item.videoId === song.video_url && item.viewed))
        .map(song => song.video_url)) : undefined;
    const singerNames = [this.singer.name, ...(this.profile?.legacyRefs || [])];
    const songs = selectSingerSongs(this.category.items, singerNames,
      this.order.value as SingerSongOrder, this.credit.value as SingerCreditFilter, unseenIds)
      .filter(song => !this.artistFilter || song.original_artist_name?.trim() === this.artistFilter);
    const listHeading = document.createElement('h3');
    listHeading.textContent = `収録作品（${songs.length}本）${this.artistFilter ? ` · ${this.artistFilter}` : ''}`;
    this.content.appendChild(listHeading);
    if (this.order.value === 'added') {
      const note = document.createElement('p');
      note.textContent = 'アプリへの初回収録日が分かる作品だけを表示しています。投稿日とは別の記録です。';
      this.content.appendChild(note);
    }
    if (!songs.length) {
      const empty = document.createElement('p');
      empty.textContent = 'この条件の作品はありません。';
      this.content.appendChild(empty);
    }
    for (const song of songs) {
      const row = document.createElement('article');
      row.className = 'singer-page-row';
      const title = document.createElement('strong');
      title.textContent = song.title;
      const meta = document.createElement('span');
      const firstSeen = formatFirstSeenAt(song.first_seen_at);
      meta.textContent = `投稿日: ${song.published_at ? formatPublishedDate(song.published_at) : '不明'}`
        + (firstSeen ? ` · アプリ初収録: ${firstSeen}` : '');
      row.append(title, meta);
      if (song.channel_title?.trim()) {
        const channel = document.createElement('span');
        channel.className = 'singer-page-channel';
        channel.textContent = `投稿チャンネル: ${song.channel_title.trim()}`;
        row.appendChild(channel);
      }
      if (song.annotation?.status === 'verified') {
        const annotation = document.createElement('span');
        const tagGroups = (['voice', 'expression', 'arrangement', 'mood'] as const)
          .map(kind => {
            const labels = song.listeningTags?.filter(tag => tag.kind === kind).map(tag => tag.label) || [];
            const headings = { voice: '声の印象', expression: '歌唱', arrangement: 'アレンジ', mood: '気分の提案' };
            return labels.length ? `${headings[kind]}: ${labels.join('・')}` : '';
          }).filter(Boolean);
        const source = song.annotation.authorType === 'editor' ? '編集者確認' : 'AI案を実動画で確認';
        annotation.textContent = `${source}: ${tagGroups.join(' / ') || 'タグなし'}`
          + (song.annotation.summary ? ` — ${song.annotation.summary}` : '');
        row.appendChild(annotation);
      }
      row.append(this.button('再生', () => { this.hide(); this.onPlay(song); }),
        this.button('次に再生', () => { this.hide(); this.onQueue(song); }));
      if (song.annotation?.status === 'verified') {
        for (const moment of song.annotation.moments || []) {
          row.appendChild(this.button(`聴きどころ「${moment.label}」から再生（${Math.floor(moment.startSeconds)}秒）`,
            () => { this.hide(); this.onPlayMoment(song, moment); }));
        }
      }
      this.content.appendChild(row);
    }
    const collaborations = confirmedCollaborations(this.category.items, singerNames);
    if (collaborations.length) {
      const heading = document.createElement('h3');
      heading.textContent = '出典確認済みの共演者';
      this.content.appendChild(heading);
      for (const collaboration of collaborations) {
        const group = document.createElement('div');
        group.className = 'singer-page-collaboration';
        const name = document.createElement('strong');
        name.textContent = `${collaboration.name}（${collaboration.songs.length}本）`;
        group.append(name, this.button('歌い手ページ', () => this.onSinger(collaboration.name)));
        for (const song of collaboration.songs) {
          const row = document.createElement('div');
          const title = document.createElement('span');
          title.textContent = song.title;
          row.append(title, this.button('共演曲を再生', () => { this.hide(); this.onPlay(song); }));
          group.appendChild(row);
        }
        this.content.appendChild(group);
      }
    }
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = action;
    return button;
  }

  private absoluteDate(value?: string): string {
    return new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo',
      year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(value!));
  }

  private pairList(pair: [Song, Song], description: (song: Song) => string,
    title: string): HTMLDivElement {
    const list = document.createElement('div');
    list.className = 'singer-page-intro';
    for (const song of pair) {
      const row = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = song.title;
      const detail = document.createElement('span');
      detail.textContent = description(song);
      row.append(name, detail,
        this.button('再生', () => { this.hide(); this.onPlay(song); }),
        this.button('次に再生', () => { this.hide(); this.onQueue(song); }));
      list.appendChild(row);
    }
    if (this.onCompare) list.appendChild(this.button('2本を順に聴く', () => {
      this.hide();
      this.onCompare?.(pair, title);
    }));
    return list;
  }

  destroy() {
    this.unsubscribe();
    this.modal.destroy();
    this.panel.remove();
  }
}

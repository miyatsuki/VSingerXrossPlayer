import { SingerSimilarity } from '../utils/singerSimilarity';
import type { OriginalSong } from '../utils/singerSimilarity';
import type { ApiVideo } from '../api/client';
import { buildOmakaseSequence, pickOmakaseSong, rankSingerMatches, DiscoveryOrder, DiscoveryPreferences } from '../utils/discoveryRanking';
import { VerifiedTagIndex } from '../domain/tagEvidence';
import './singerDiscovery.css';

type DiscoveryMode = 'singers' | 'songs' | 'artists';

interface MapPoint {
  id: string;
  label: string;
  count: number;
  x: number;
  y: number;
  countLabel: string;
}

interface MapMatch {
  id: string;
  score: number;
}

type DiscoveryMaps = Record<DiscoveryMode, MapPoint[]>;

export class SingerDiscovery {
  private trigger = document.createElement('button');
  private dialog = document.createElement('dialog');
  private heading = document.createElement('h2');
  private modeButton = document.createElement('button');
  private selectLabel = document.createTextNode('');
  private select = document.createElement('select');
  private search = document.createElement('input');
  private order = document.createElement('select');
  private orderLabel = document.createElement('label');
  private zoom = 1;
  private zoomOut = document.createElement('button');
  private zoomIn = document.createElement('button');
  private zoomStatus = document.createElement('span');
  private results = document.createElement('div');
  private mode: DiscoveryMode = 'singers';
  private selectedSinger = '';
  private selectedSong = '';
  private selectedArtist = '';
  private omakaseSinger = '';
  private omakaseIndex = 0;
  private returnFocus: HTMLElement | null = null;
  private preferencesKey = '';
  private renderRevision = 0;
  private mapWorker: Worker | null = null;
  private largeMaps?: Promise<DiscoveryMaps>;

  constructor(parent: HTMLElement, private similarity: SingerSimilarity, onOpen: () => void, onClose: () => void,
    private onPlayVideo?: (videoId: string) => void, private onOpenSinger?: (name: string) => void,
    private onQueueVideo?: (videoId: string) => void,
    private getPreferences: () => DiscoveryPreferences = () => ({
      heardSingers: new Set(), favoriteSingers: new Set(), available: false,
    }), private tagIndex = new VerifiedTagIndex([]),
    private mapVideos: ApiVideo[] = [], private mapOriginals: OriginalSong[] = []) {
    this.trigger.className = 'discovery-trigger';
    this.trigger.textContent = '選曲類似マップ';
    this.trigger.type = 'button';
    this.trigger.disabled = similarity.repertoires.size === 0;
    this.trigger.onclick = () => {
      this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.populateSelect();
      this.render();
      this.dialog.showModal();
      onOpen();
    };
    this.dialog.className = 'singer-discovery';
    this.dialog.setAttribute('aria-labelledby', 'discovery-title');
    this.heading.id = 'discovery-title';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '閉じる';
    close.onclick = () => this.dialog.close();
    this.modeButton.type = 'button';
    this.modeButton.onclick = () => {
      this.mode = this.mode === 'singers' ? 'songs' : this.mode === 'songs' ? 'artists' : 'singers';
      this.search.value = '';
      this.populateSelect();
      this.render();
    };
    const actions = document.createElement('div');
    actions.className = 'discovery-header-actions';
    actions.append(this.modeButton, close);
    const header = document.createElement('header');
    header.append(this.heading, actions);
    const label = document.createElement('label');
    const searchLabel = document.createElement('label');
    this.search.type = 'search';
    this.search.placeholder = '名前や曲名で探す';
    this.search.setAttribute('aria-label', 'マップ内を検索');
    this.search.oninput = () => { this.populateSelect(); this.render(); };
    searchLabel.append('マップ内を検索 ', this.search);
    this.select.onchange = () => {
      if (this.mode === 'singers') this.selectedSinger = this.select.value;
      else if (this.mode === 'songs') this.selectedSong = this.select.value;
      else this.selectedArtist = this.select.value;
      this.render();
    };
    label.append(this.selectLabel, this.select);
    this.order.setAttribute('aria-label', '候補の並び順');
    this.order.add(new Option('類似度順', 'similar'));
    this.order.add(new Option('未聴の歌い手を優先', 'unheard'));
    this.order.add(new Option('お気に入り歌い手を優先', 'favorites'));
    this.order.add(new Option('少し広げる', 'wider'));
    this.order.onchange = () => this.render();
    this.orderLabel.append('候補の並び順 ', this.order);
    const zoomControls = document.createElement('div');
    zoomControls.className = 'discovery-zoom';
    this.zoomOut.type = 'button';
    this.zoomOut.textContent = '縮小';
    this.zoomOut.onclick = () => { this.zoom = Math.max(1, this.zoom - 0.5); this.render(); };
    this.zoomIn.type = 'button';
    this.zoomIn.textContent = '拡大';
    this.zoomIn.onclick = () => { this.zoom = Math.min(3, this.zoom + 0.5); this.render(); };
    zoomControls.append(this.zoomOut, this.zoomStatus, this.zoomIn);
    this.results.setAttribute('aria-live', 'polite');
    this.dialog.append(header, searchLabel, label, this.orderLabel, zoomControls, this.results);
    this.dialog.addEventListener('close', () => {
      this.renderRevision += 1;
      onClose();
      (this.returnFocus?.isConnected ? this.returnFocus : this.trigger).focus();
      this.returnFocus = null;
    });
    parent.append(this.trigger, this.dialog);
  }

  setSinger(singer: string) {
    if (!this.similarity.repertoires.has(singer)) return;
    this.selectedSinger = singer;
    this.search.value = '';
    if (this.mode === 'singers') this.select.value = singer;
  }

  setSong(videoId: string) {
    const key = this.similarity.songKeyForVideo(videoId);
    if (!key) return;
    this.selectedSong = key;
    this.search.value = '';
    const artist = this.similarity.artistKeyForVideo(videoId);
    if (artist) this.selectedArtist = artist;
    if (this.mode === 'songs') this.select.value = key;
    if (this.mode === 'artists') this.select.value = this.selectedArtist;
  }

  openOmakase() {
    if (this.trigger.disabled) return;
    this.mode = 'singers';
    this.trigger.click();
    this.dialog.querySelector<HTMLElement>('.discovery-omakase button')?.focus();
  }

  private populateSelect() {
    const selected = this.mode === 'singers' ? this.selectedSinger
      : this.mode === 'songs' ? this.selectedSong : this.selectedArtist;
    this.select.replaceChildren();
    const options = this.mode === 'singers'
      ? Array.from(this.similarity.repertoires.keys()).map(value => ({ value, label: value }))
      : this.mode === 'songs' ? Array.from(this.similarity.songProfiles.values()).map(song => ({
        value: song.key,
        label: `${song.title}${song.artist ? ` / ${song.artist}` : ''}`,
      })) : Array.from(this.similarity.artistProfiles.values()).map(artist => ({
        value: artist.key, label: artist.name,
      }));
    const query = this.search.value.trim().normalize('NFKC').toLocaleLowerCase();
    const filtered = options.filter(item => item.label.normalize('NFKC').toLocaleLowerCase().includes(query));
    filtered.sort((a, b) => a.label.localeCompare(b.label, 'ja'));
    for (const item of filtered) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      this.select.appendChild(option);
    }
    if (!filtered.length) return;
    if (selected && filtered.some(option => option.value === selected)) this.select.value = selected;
    if (this.mode === 'singers') this.selectedSinger = this.select.value;
    else if (this.mode === 'songs') this.selectedSong = this.select.value;
    else this.selectedArtist = this.select.value;
  }

  private render() {
    this.renderRevision += 1;
    this.zoomOut.disabled = this.zoom <= 1;
    this.zoomIn.disabled = this.zoom >= 3;
    this.zoomStatus.textContent = `表示倍率 ${Math.round(this.zoom * 100)}%`;
    if (!this.select.value && this.search.value.trim()) {
      this.updateModeText();
      this.results.replaceChildren();
      this.appendEmpty('検索に一致する項目がありません。');
      return;
    }
    if (this.mode === 'singers') this.renderSingers();
    else if (this.mode === 'songs') this.renderSongs();
    else this.renderArtists();
  }

  private computeLargeMaps(): Promise<DiscoveryMaps> {
    if (this.largeMaps) return this.largeMaps;
    this.largeMaps = new Promise<DiscoveryMaps>((resolve, reject) => {
      try {
        const worker = new Worker(new URL('./discoveryMapWorker.ts', import.meta.url), { type: 'module' });
        this.mapWorker = worker;
        worker.onmessage = (event: MessageEvent<DiscoveryMaps>) => {
          worker.terminate();
          this.mapWorker = null;
          resolve(event.data);
        };
        worker.onerror = () => {
          worker.terminate();
          this.mapWorker = null;
          reject(new Error('マップを計算できませんでした'));
        };
        worker.postMessage({ videos: this.mapVideos, originals: this.mapOriginals });
      } catch (error) {
        this.mapWorker?.terminate();
        this.mapWorker = null;
        reject(error);
      }
    }).catch(error => {
      this.largeMaps = undefined;
      throw error;
    });
    return this.largeMaps;
  }

  private appendDeferredMap(mode: DiscoveryMode, summaryText: string, mapLabel: string,
    matches: MapMatch[], selectedId: string, lowDataThreshold: number, denseLabels: boolean) {
    const mount = document.createElement('div');
    const notice = this.note('マップを計算中です。下の候補一覧は先に操作できます。');
    mount.appendChild(notice);
    this.results.appendChild(mount);
    const revision = this.renderRevision;
    void this.computeLargeMaps().then(maps => {
      if (revision !== this.renderRevision || !this.dialog.open) return;
      mount.replaceChildren();
      this.appendSummaryAndMap(summaryText, mapLabel, maps[mode], matches,
        selectedId, lowDataThreshold, denseLabels, mount, revision);
    }).catch(() => {
      if (revision !== this.renderRevision || !this.dialog.open) return;
      notice.textContent = 'マップを表示できませんでした。下の候補一覧から探せます。';
    });
  }

  private updateModeText() {
    const settings = {
      singers: ['選曲が近い歌手', '楽曲へ転置', '基準にする歌手 '],
      songs: ['選ぶ歌手が近い楽曲', '原曲アーティストへ', '基準にする楽曲 '],
      artists: ['歌い手が近い原曲アーティスト', '歌手へ転置', '基準にする原曲アーティスト '],
    }[this.mode];
    this.heading.textContent = settings[0];
    this.modeButton.textContent = settings[1];
    this.modeButton.setAttribute('aria-label', `${settings[1]}切り替える`);
    this.selectLabel.textContent = settings[2];
    this.orderLabel.hidden = this.mode !== 'singers';
  }

  private renderSingers() {
    this.updateModeText();
    this.results.replaceChildren();
    const singer = this.select.value;
    const count = this.similarity.repertoires.get(singer)?.songs.size || 0;
    const preferences = this.getPreferences();
    this.preferencesKey = this.preferenceKey(preferences);
    const order = this.order.value as DiscoveryOrder;
    const allMatches = this.similarity.findSimilar(singer, this.similarity.repertoires.size);
    const matches = rankSingerMatches(allMatches, order, preferences);
    const coPerformers = this.similarity.findCoPerformers(singer);
    const coPerformerByName = new Map(coPerformers.map(item => [item.singer, item]));
    const mapMatches = matches.map(match => ({ id: match.singer, score: match.score }));
    const summary = `${this.similarity.repertoires.size}人を全体配置。${singer}：比較できる登録曲 ${count}曲。`;
    const mapLabel = '全歌手の選曲類似度を二次元に近似したマップ';
    if (this.similarity.repertoires.size > 400) {
      this.appendDeferredMap('singers', summary, mapLabel, mapMatches, singer, 3, false);
    } else {
      const points: MapPoint[] = this.similarity.createMap().map(point => ({
        id: point.singer, label: point.singer, count: point.songCount,
        x: point.x, y: point.y, countLabel: `${point.songCount}曲`,
      }));
      this.appendSummaryAndMap(summary, mapLabel, points, mapMatches, singer, 3, false);
    }
    const orderNote = document.createElement('p');
    orderNote.className = 'discovery-note';
    orderNote.textContent = !preferences.available && (order === 'unheard' || order === 'favorites')
      ? '端末の保存データを読めないため、類似度順で表示しています。'
      : order === 'unheard' ? 'この端末で視聴済みの動画がない歌い手を先に表示します。全員を聴いている場合は類似度順です。'
        : order === 'favorites' ? 'お気に入りに保存した歌い手を先に表示します。該当がなければ類似度順です。'
          : order === 'wider' ? '類似度の上位から少し下の候補を先に表示します。点数自体は変えません。'
            : '類似度順で表示します。上位の理由が同じ候補に偏りすぎないようにしています。';
    this.results.appendChild(orderNote);
    if (!matches.length) {
      this.appendEmpty('この歌手と共通の原曲または原曲アーティストが登録されている歌手はまだいません。');
      this.appendCoPerformers(coPerformers);
      return;
    }
    if (this.omakaseSinger !== singer) {
      this.omakaseSinger = singer;
      this.omakaseIndex = 0;
    }
    this.results.appendChild(this.omakaseCard(buildOmakaseSequence(allMatches, preferences)));
    const list = document.createElement('ol');
    for (const match of matches) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = `${match.singer} · 類似度 ${Math.round(match.score * 100)}/100`;
      const reason = document.createElement('p');
      reason.textContent = match.commonSongs.length
        ? `共通 ${match.commonSongs.length}曲（別動画のカバー一致 ${match.independentCovers.length}曲・同じ動画での一致 ${match.sharedVideoSongs.length}曲）`
        : '共通原曲はなし';
      if (match.commonArtists.length) {
        const artists = match.commonArtists.slice(0, 3).join('、');
        const rest = match.commonArtists.length > 3 ? `ほか${match.commonArtists.length - 3}組` : '';
        reason.textContent += ` · 共通原曲アーティスト ${artists}${rest}`;
      }
      reason.textContent += ` / 相手の登録 ${match.songCount}曲`;
      const coPerformance = coPerformerByName.get(match.singer);
      if (coPerformance) reason.textContent += ` · 同じ登録動画での共演 ${coPerformance.videos.length}本`;
      if (Math.min(count, match.songCount) < 3) reason.textContent += ' · 登録曲が少ないため参考値';
      const songs = document.createElement('div');
      songs.className = 'discovery-songs';
      const sharedTags = this.tagIndex.shared(singer, match.singer).slice(0, 3);
      let tagReason: HTMLParagraphElement | null = null;
      if (sharedTags.length) {
        tagReason = document.createElement('p');
        tagReason.textContent = `別々の登録動画で共通する確認済みタグ: ${sharedTags.map(tag => tag.label).join(' · ')}。類似度の点数には加えていません。`;
        for (const tag of sharedTags) {
          songs.appendChild(this.youtubeLink(tag.sourceVideoId, `基準側「${tag.label}」の動画`,
            `${singer}の確認済みタグ「${tag.label}」の動画`));
          songs.appendChild(this.youtubeLink(tag.targetVideoId, `候補側「${tag.label}」の動画`,
            `${match.singer}の確認済みタグ「${tag.label}」の動画`));
        }
      }
      for (const song of match.independentCovers) {
        songs.appendChild(this.youtubeLink(
          song.videoId,
          `別動画: ${song.title}${song.artist ? ` / ${song.artist}` : ''}${song.provisional ? '（曲名のみの暫定照合）' : ''}`,
          `${match.singer}の${song.title}`,
        ));
      }
      for (const song of match.sharedVideoSongs) {
        songs.appendChild(this.youtubeLink(
          song.videoId,
          `同じ動画: ${song.title}${song.artist ? ` / ${song.artist}` : ''}${song.provisional ? '（曲名のみの暫定照合）' : ''}`,
          `${match.singer}の${song.title}`,
        ));
      }
      const otherCoPerformance = coPerformance?.videos.find(video =>
        !match.sharedVideoSongs.some(song => song.videoId === video.videoId));
      if (otherCoPerformance) songs.appendChild(this.youtubeLink(otherCoPerformance.videoId,
        `共演動画: ${otherCoPerformance.title}`, `${match.singer}との共演動画`));
      const actions = document.createElement('div');
      if (this.onOpenSinger) actions.appendChild(this.action('歌い手ページ', () => this.onOpenSinger?.(match.singer)));
      const firstVideo = match.independentCovers[0]?.videoId || match.sharedVideoSongs[0]?.videoId;
      if (firstVideo && this.onPlayVideo) actions.appendChild(this.action(
        match.independentCovers.length ? '別動画のカバーを再生' : '同じ動画を再生',
        () => this.onPlayVideo?.(firstVideo)));
      if (firstVideo && this.onQueueVideo) actions.appendChild(this.action('次に再生', () => this.onQueueVideo?.(firstVideo)));
      if (sharedTags.length && this.onPlayVideo) actions.appendChild(this.action(
        `「${sharedTags[0].label}」の動画を再生`, () => this.onPlayVideo?.(sharedTags[0].targetVideoId)));
      item.append(title, reason);
      if (tagReason) item.appendChild(tagReason);
      item.append(songs, actions);
      list.appendChild(item);
    }
    this.results.append(list, this.note('共通原曲には別動画のカバーと同じ動画での一致が含まれます。類似度の計算ではこの2種類を同じ原曲として扱い、原曲アーティストの別曲を選ぶ傾向で最大25点分を補完します。定番曲・定番アーティストの重みを下げています。'));
    this.appendCoPerformers(coPerformers.filter(item => !matches.some(match => match.singer === item.singer)));
  }

  refreshForLibraryChange() {
    if (!this.dialog.open || this.mode !== 'singers' || !this.select.value) return;
    const key = this.preferenceKey(this.getPreferences());
    if (key !== this.preferencesKey) this.render();
  }

  private preferenceKey(preferences: DiscoveryPreferences): string {
    return JSON.stringify([
      preferences.available,
      Array.from(preferences.heardSingers).sort(),
      Array.from(preferences.favoriteSingers).sort(),
    ]);
  }

  private appendCoPerformers(coPerformers: ReturnType<SingerSimilarity['findCoPerformers']>) {
    if (!coPerformers.length) return;
    const heading = document.createElement('h3');
    heading.textContent = '共演動画から探す';
    const note = this.note('公式動画ページで共同名義を確認した接点です。選曲類似度の点数には加えていません。');
    const list = document.createElement('ol');
    for (const partner of coPerformers.slice(0, 5)) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = `${partner.singer} · 共演 ${partner.videos.length}本`;
      const video = partner.videos[0];
      const link = this.youtubeLink(video.videoId, `共演動画: ${video.title}`, `${partner.singer}との共演動画`);
      item.append(title, link);
      if (this.onPlayVideo) item.appendChild(this.action('この動画を再生', () => this.onPlayVideo?.(video.videoId)));
      if (this.onQueueVideo) item.appendChild(this.action('次に再生', () => this.onQueueVideo?.(video.videoId)));
      if (this.onOpenSinger && this.similarity.repertoires.has(partner.singer)) {
        item.appendChild(this.action('歌い手ページ', () => this.onOpenSinger?.(partner.singer)));
      }
      list.appendChild(item);
    }
    this.results.append(heading, note, list);
  }

  private omakaseCard(sequence: ReturnType<typeof buildOmakaseSequence>): HTMLElement {
    const card = document.createElement('section');
    card.className = 'discovery-omakase';
    card.setAttribute('aria-label', 'おまかせ候補');
    const showCandidate = () => {
      card.replaceChildren();
      const match = sequence[this.omakaseIndex % sequence.length];
      const song = pickOmakaseSong(match, this.similarity.repertoires.get(match.singer));
      const heading = document.createElement('h3');
      heading.textContent = `おまかせ候補 ${this.omakaseIndex % sequence.length + 1}/${sequence.length} · ${match.singer}`;
      const reason = document.createElement('p');
      reason.textContent = match.independentCovers.length
        ? `${this.selectedSinger}と共通の原曲「${match.independentCovers[0].title}」を別動画でカバー。`
        : match.sharedVideoSongs.length
          ? `${this.selectedSinger}と同じ動画で「${match.sharedVideoSongs[0].title}」に参加。別々のカバーではありません。`
          : `共通の原曲アーティスト: ${match.commonArtists.slice(0, 2).join('、')}。共通の原曲はまだありません。`;
      if (Math.min(this.similarity.repertoires.get(this.selectedSinger)?.songs.size || 0, match.songCount) < 3) {
        reason.textContent += ' 登録曲が少ないため参考値です。';
      }
      const detail = document.createElement('p');
      detail.textContent = song
        ? `候補の1曲: ${song.title}${song.artist ? ` / ${song.artist}` : ''} · 選曲類似度 ${Math.round(match.score * 100)}/100`
        : `選曲類似度 ${Math.round(match.score * 100)}/100`;
      const actions = document.createElement('div');
      actions.className = 'discovery-omakase-actions';
      const tag = this.tagIndex.shared(this.selectedSinger, match.singer)[0];
      let tagReason: HTMLParagraphElement | null = null;
      let sourceTagLink: HTMLAnchorElement | null = null;
      let tagLink: HTMLAnchorElement | null = null;
      if (tag) {
        tagReason = document.createElement('p');
        tagReason.textContent = `双方の別々の登録動画に確認済みタグ「${tag.label}」。選曲類似度の点数には含めていません。`;
        sourceTagLink = this.youtubeLink(tag.sourceVideoId, `基準側「${tag.label}」の動画を開く`,
          `${this.selectedSinger}の確認済みタグ「${tag.label}」の動画`);
        tagLink = this.youtubeLink(tag.targetVideoId, `候補側「${tag.label}」の動画を開く`,
          `${match.singer}の確認済みタグ「${tag.label}」の動画`);
        if (this.onPlayVideo) actions.appendChild(this.action(`「${tag.label}」の動画を再生`,
          () => this.onPlayVideo?.(tag.targetVideoId)));
      }
      if (song && this.onPlayVideo) actions.appendChild(this.action('この候補を再生', () => this.onPlayVideo?.(song.videoId)));
      if (song && this.onQueueVideo) actions.appendChild(this.action('キューの次に追加', () => this.onQueueVideo?.(song.videoId)));
      if (this.onOpenSinger) actions.appendChild(this.action('歌い手ページ', () => this.onOpenSinger?.(match.singer)));
      const next = document.createElement('button');
      next.type = 'button';
      next.textContent = '次の候補を見る';
      next.disabled = sequence.length < 2;
      next.onclick = () => {
        this.omakaseIndex = (this.omakaseIndex + 1) % sequence.length;
        showCandidate();
        card.querySelector<HTMLButtonElement>('button:last-child')?.focus();
      };
      actions.appendChild(next);
      card.append(heading, reason, detail);
      if (tagReason && sourceTagLink && tagLink) card.append(tagReason, sourceTagLink, tagLink);
      card.appendChild(actions);
    };
    showCandidate();
    return card;
  }

  private renderSongs() {
    this.updateModeText();
    this.results.replaceChildren();
    const key = this.select.value;
    const song = this.similarity.songProfiles.get(key);
    if (!song) return;
    const matches = this.similarity.findSimilarSongs(key);
    const mapMatches = matches.map(match => ({ id: match.key, score: match.score }));
    const summary = `${this.similarity.songProfiles.size}曲を全体配置。${song.title}：歌った登録歌手 ${song.singers.size}人。`;
    const mapLabel = '全楽曲を歌った歌手の類似度で二次元に近似したマップ';
    if (this.similarity.songProfiles.size > 400) {
      this.appendDeferredMap('songs', summary, mapLabel, mapMatches, key, 2, true);
    } else {
      const points: MapPoint[] = this.similarity.createSongMap().map(point => ({
        id: point.key, label: point.title, count: point.singerCount,
        x: point.x, y: point.y, countLabel: `${point.singerCount}人`,
      }));
      this.appendSummaryAndMap(summary, mapLabel, points, mapMatches, key, 2, true);
    }
    if (!matches.length) {
      this.appendEmpty('この楽曲を歌った歌手による別の登録曲はまだありません。');
      return;
    }
    const list = document.createElement('ol');
    for (const match of matches) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = `${match.title}${match.artist ? ` / ${match.artist}` : ''} · 類似度 ${Math.round(match.score * 100)}/100`;
      const reason = document.createElement('p');
      reason.textContent = `共通歌手 ${match.commonSingers.join('、')} / 歌った登録歌手 ${match.singerCount}人`;
      if (Math.min(song.singers.size, match.singerCount) < 2) reason.textContent += ' · 登録歌手が少ないため参考値';
      item.append(title, reason, this.youtubeLink(match.videoId, 'カバー動画を開く', match.title));
      if (this.onPlayVideo) item.appendChild(this.action('この動画を再生', () => this.onPlayVideo?.(match.videoId)));
      if (this.onQueueVideo) item.appendChild(this.action('次に再生', () => this.onQueueVideo?.(match.videoId)));
      list.appendChild(item);
    }
    this.results.append(list, this.note('歌手×楽曲行列を転置し、同じ歌手に歌われている楽曲を近くしています。多くの曲を歌う歌手の重みは下げています。'));
  }

  private renderArtists() {
    this.updateModeText();
    this.results.replaceChildren();
    const key = this.select.value;
    const artist = this.similarity.artistProfiles.get(key);
    if (!artist) return;
    const matches = this.similarity.findSimilarArtists(key);
    const mapMatches = matches.map(match => ({ id: match.key, score: match.score }));
    const summary = `${this.similarity.artistProfiles.size}組の原曲アーティストを全体配置。${artist.name}：登録曲 ${artist.songs.size}曲、歌った登録歌手 ${artist.singers.size}人。`;
    const mapLabel = '原曲アーティストを歌った歌手の類似度で二次元に近似したマップ';
    if (this.similarity.artistProfiles.size > 400) {
      this.appendDeferredMap('artists', summary, mapLabel, mapMatches, key, 2, true);
    } else {
      const points: MapPoint[] = this.similarity.createArtistMap().map(point => ({
        id: point.key, label: point.name, count: point.singerCount,
        x: point.x, y: point.y, countLabel: `${point.singerCount}人`,
      }));
      this.appendSummaryAndMap(summary, mapLabel, points, mapMatches, key, 2, true);
    }
    if (!matches.length) {
      this.appendEmpty('この原曲アーティストの曲を歌った歌手による、別の原曲アーティストの登録曲はまだありません。');
      return;
    }
    const list = document.createElement('ol');
    for (const match of matches) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = `${match.name} · 類似度 ${Math.round(match.score * 100)}/100`;
      const reason = document.createElement('p');
      reason.textContent = `共通歌手 ${match.commonSingers.join('、')} / 登録 ${match.songCount}曲・${match.singerCount}人`;
      if (Math.min(artist.singers.size, match.singerCount) < 2) reason.textContent += ' · 登録歌手が少ないため参考値';
      item.append(title, reason, this.youtubeLink(match.videoId, 'カバー動画の例を開く', match.name));
      if (this.onPlayVideo) item.appendChild(this.action('この動画を再生', () => this.onPlayVideo?.(match.videoId)));
      if (this.onQueueVideo) item.appendChild(this.action('次に再生', () => this.onQueueVideo?.(match.videoId)));
      list.appendChild(item);
    }
    this.results.append(list, this.note('同じ歌手がカバーしている原曲アーティストを近くしています。多くの原曲アーティストを歌う歌手の重みは下げています。'));
  }

  private appendSummaryAndMap(
    summaryText: string,
    mapLabel: string,
    points: MapPoint[],
    matches: MapMatch[],
    selectedId: string,
    lowDataThreshold: number,
    denseLabels: boolean,
    mount: HTMLElement = this.results,
    revision = this.renderRevision,
  ) {
    const summary = document.createElement('p');
    summary.textContent = summaryText;
    mount.appendChild(summary);
    const map = document.createElement('div');
    map.className = 'discovery-map';
    if (denseLabels) map.classList.add('is-dense');
    map.setAttribute('role', 'group');
    map.setAttribute('aria-label', mapLabel);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 800 520');
    svg.style.width = `max(100%, ${Math.round(720 * this.zoom)}px)`;
    const positions = new Map(points.map(point => [point.id, {
      ...point, px: 40 + point.x * 720, py: 30 + point.y * 460,
    }]));
    const selected = positions.get(selectedId);
    if (selected) {
      for (const match of matches) {
        const target = positions.get(match.id);
        if (!target) continue;
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.classList.add('discovery-link');
        line.setAttribute('x1', String(selected.px));
        line.setAttribute('y1', String(selected.py));
        line.setAttribute('x2', String(target.px));
        line.setAttribute('y2', String(target.py));
        line.style.opacity = String(0.2 + match.score * 0.75);
        line.style.strokeWidth = String(1 + match.score * 4);
        svg.appendChild(line);
      }
    }
    const neighborIds = new Set(matches.map(match => match.id));
    const allPoints = Array.from(positions.values());
    let pointIndex = 0;
    const appendPoints = () => {
      if (revision !== this.renderRevision || !map.isConnected) return;
      const end = Math.min(allPoints.length, pointIndex + (allPoints.length > 400 ? 200 : allPoints.length));
      for (; pointIndex < end; pointIndex += 1) {
        const point = allPoints[pointIndex];
        const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        const isSelected = point.id === selectedId;
        group.classList.add('discovery-node');
        if (isSelected) group.classList.add('is-selected');
        if (neighborIds.has(point.id)) group.classList.add('is-neighbor');
        if (point.count < lowDataThreshold) group.classList.add('is-low-data');
        group.setAttribute('transform', `translate(${point.px} ${point.py})`);
        group.setAttribute('role', 'button');
        group.setAttribute('tabindex', '0');
        group.setAttribute('aria-label', `${point.label}、${point.countLabel}`);
        const radius = Math.min(11, 5 + Math.sqrt(point.count));
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('r', String(isSelected ? radius + 3 : radius));
        const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        label.setAttribute('y', String(-radius - 5));
        label.textContent = point.label;
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = `${point.label} · ${point.countLabel}`;
        const choose = () => {
          this.select.value = point.id;
          if (this.mode === 'singers') this.selectedSinger = point.id;
          else if (this.mode === 'songs') this.selectedSong = point.id;
          else this.selectedArtist = point.id;
          this.render();
        };
        group.addEventListener('click', choose);
        group.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            choose();
          }
        });
        group.append(circle, label, title);
        svg.appendChild(group);
      }
      if (pointIndex < allPoints.length) requestAnimationFrame(appendPoints);
      else drawingStatus?.remove();
    };
    const drawingStatus = allPoints.length > 400 ? this.note('マップを描画中です。候補一覧は操作できます。') : null;
    if (drawingStatus) mount.appendChild(drawingStatus);
    map.appendChild(svg);
    mount.append(map, this.note(points.length > 400
      ? '大きなカタログでは歌い手・楽曲の共有関係を軽量に近似して配置します。点の近さだけでは判断せず、下の数値と理由で比較してください。軸・方向に意味はありません。'
      : '近い点ほど傾向が似ています。軸・方向に意味はなく、下の数値が比較基準です。点の大きさは登録数、薄い点はデータが少ない項目です。'));
    if (allPoints.length > 400) requestAnimationFrame(appendPoints);
    else appendPoints();
  }

  private appendEmpty(message: string) {
    const empty = document.createElement('p');
    empty.textContent = message;
    this.results.appendChild(empty);
  }

  private youtubeLink(videoId: string, text: string, description: string) {
    const link = document.createElement('a');
    link.textContent = text;
    link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', `${description}をYouTubeで開く（新しいタブ）`);
    return link;
  }

  private action(label: string, callback: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = () => { this.dialog.close(); callback(); };
    return button;
  }

  private note(text: string) {
    const note = document.createElement('p');
    note.className = 'discovery-note';
    note.textContent = text;
    return note;
  }

  destroy() {
    this.renderRevision += 1;
    this.mapWorker?.terminate();
    this.dialog.remove();
    this.trigger.remove();
  }
}

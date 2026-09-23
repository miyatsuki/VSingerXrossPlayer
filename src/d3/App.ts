import { Category, Singer, Song } from '../types';
import { fetchCatalogSnapshot, fetchOriginalSongs, fetchOriginalSongDetails, fetchSingerMetadata, fetchSingerProfiles, fetchVideoParticipants, fetchVerifiedAnnotations, fetchEditorialCollections, SingerMetadata } from '../api/client';
import { matchesListeningTags } from '../domain/listeningTags';
import { VerifiedTagIndex } from '../domain/tagEvidence';
import { normalizeAIStats } from '../domain/analysisStats';
import type { EditorialCollection } from '../domain/editorialCollections';
import type { OriginalSongDetail } from '../domain/originalSongDetails';
import type { ListeningTag, ListeningTagKind } from '../domain/listeningTags';
import { Catalog, createCatalog, resolveOriginalRef, SingerRegistry, videoWithCurrentSingerNames } from '../domain/catalog';
import { BrowseGroup, formatBrowseRoute, parseBrowseRoute } from '../state/browseRoute';
import type { Moment, SavedCollection } from '../storage/libraryStore';
import { groupVideosByOriginal } from '../utils/browseGroups';
import { NavigationController, NavigationState } from './NavigationController';
import { XMBInterface } from './XMBInterface';
import { VideoDetailCard } from './VideoDetailCard';
import { RadarChart } from './RadarChart';
import { WordCloud } from './WordCloud';
import { SingerSimilarity, groupOriginalArtist } from '../utils/singerSimilarity';
import { SingerDiscovery } from './SingerDiscovery';
import { ColumnPlaylist, columnVideoIds } from './ColumnPlaylist';
import type { PlaybackSource } from './ColumnPlaylist';
import { SongComparison } from './SongComparison';
import type { ComparisonEntry } from '../utils/coverComparison';
import { LibraryPanel } from './LibraryPanel';
import { SharedCollectionPanel } from './SharedCollectionPanel';
import { parseSharedCollectionHash } from '../state/sharedCollection';
import type { SharedCollection } from '../state/sharedCollection';
import { LibraryStore } from '../storage/libraryStore';
import { LocalMetrics } from '../metrics/localMetrics';
import { SingerPage } from './SingerPage';
import { EditorialPanel } from './EditorialPanel';
import { WelcomePanel } from './WelcomePanel';
import { loadGoogleIdentity } from '../utils/youtubePlaylist';
import './browseControls.css';

export class App {
  private navigation: NavigationController | null = null;
  private xmbInterface: XMBInterface | null = null;
  private videoDetailCard: VideoDetailCard | null = null;
  private radarChart: RadarChart | null = null;
  private wordCloud: WordCloud | null = null;

  private categories: Category[] = [];
  private categorySets: Record<'songs' | 'artists' | 'singers', Category[]> = { songs: [], artists: [], singers: [] };
  private browseMode: 'songs' | 'singers' = 'songs';
  private songGrouping: 'songs' | 'artists' = 'songs';
  private welcomePanel: WelcomePanel | null = null;
  private controls: HTMLDivElement | null = null;
  private searchInput: HTMLInputElement | null = null;
  private tagSelect: HTMLSelectElement | null = null;
  private artistSelect: HTMLSelectElement | null = null;
  private unseenCheckbox: HTMLInputElement | null = null;
  private filterDetails: HTMLDetailsElement | null = null;
  private groupingSelect: HTMLSelectElement | null = null;
  private resultCount: HTMLSpanElement | null = null;
  private routeNotice: HTMLSpanElement | null = null;
  private dataWarnings: string[] = [];
  private playlistButton: HTMLButtonElement | null = null;
  private columnPlaylist: ColumnPlaylist | null = null;
  private songComparison: SongComparison | null = null;
  private comparisonButton: HTMLButtonElement | null = null;
  private libraryButton: HTMLButtonElement | null = null;
  private libraryPanel: LibraryPanel | null = null;
  private sharedCollectionPanel: SharedCollectionPanel | null = null;
  private singerPage: SingerPage | null = null;
  private singerPagePlaybackSource: PlaybackSource = 'browse';
  private singerPageButton: HTMLButtonElement | null = null;
  private editorialButton: HTMLButtonElement | null = null;
  private omakaseButton: HTMLButtonElement | null = null;
  private editorialPanel: EditorialPanel | null = null;
  private libraryStore = new LibraryStore();
  private metrics = new LocalMetrics();
  private handleMetricsActivity = () => this.metrics.recordActivity();
  private songsByVideo = new Map<string, Song>();
  private searchText = '';
  private handleSearchShortcut = (event: KeyboardEvent) => {
    if (event.key !== '/' || event.altKey || event.ctrlKey || event.metaKey || !this.searchInput) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, select, textarea, [contenteditable="true"], [role="dialog"], [aria-label="再生プレーヤー"]')) return;
    event.preventDefault();
    this.searchInput.focus();
  };
  private selectedTag = '';
  private selectedArtist = '';
  private unseenOnly = false;
  private listeningTags = new Map<string, ListeningTag>();
  private editorialCollections: EditorialCollection[] = [];
  private originalSongDetails = new Map<string, OriginalSongDetail>();
  private originalSongDetailsError = false;
  private selectedListeningTagIds = new Set<string>();
  private listeningTagCheckboxes = new Map<string, HTMLInputElement>();
  private singers: Singer[] = [];
  private singerMap = new Map<string, Singer>();
  private singerByName = new Map<string, Singer>();
  private catalog: Catalog | null = null;
  private suppressUrlWrites = false;
  private similarity = new SingerSimilarity([]);
  private singerDiscovery: SingerDiscovery | null = null;

  async init() {
    console.log('[App] Initializing...');
    const showWelcome = !window.location.hash;

    try {
      // Load data
      await this.loadData();
      console.log('[App] Data loaded:', {
        categories: this.categories.length,
        singers: this.singers.length,
      });

      // Initialize navigation
      this.navigation = new NavigationController(this.categories);

      // Initialize XMB interface
      this.xmbInterface = new XMBInterface('app', this.navigation, song => this.playSong(song));
      this.xmbInterface.setCategories(this.categories);

      // Initialize video detail card
      const appContainer = document.getElementById('app');
      if (appContainer) {
        this.createBrowseControls(appContainer);
        const clientId = import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID;
        this.columnPlaylist = new ColumnPlaylist(appContainer, () => {
          this.navigation?.enable();
          this.playlistButton?.focus();
        }, clientId, this.libraryStore, (videoId, source) => this.recordActualPlay(videoId, source));
        if (clientId) void loadGoogleIdentity().catch(() => undefined);
        this.videoDetailCard = new VideoDetailCard(appContainer, song => this.playSong(song),
          song => this.columnPlaylist?.enqueue(song, 'play-next'), this.libraryStore,
          (song, moment) => this.playMoment({ videoId: song.video_url, ...moment }));
        this.libraryPanel = new LibraryPanel(appContainer, this.libraryStore, this.songsByVideo,
          this.singerMap, new Map(this.categorySets.songs.map(category =>
            [category.id.slice('cat_song_'.length), category])),
          (song, source) => this.playSong(song, source), category => this.songComparison?.show(category, category),
          singer => this.openSinger(singer, 'saved'),
          moment => this.playMoment(moment, 'saved'), collection => this.playCollection(collection), this.metrics);
        this.sharedCollectionPanel = new SharedCollectionPanel(appContainer, this.songsByVideo,
          this.libraryStore, shared => this.playSharedCollection(shared));
        this.songComparison = new SongComparison(appContainer,
          (category, videoIds) => this.columnPlaylist?.show(category, videoIds, undefined, undefined, 'comparison'),
          song => this.playSong(song, 'comparison'), song => this.columnPlaylist?.enqueue(song, 'play-next', 'comparison'),
          singer => this.openSinger(singer), (entries, title) => this.playComparison(entries, title),
          this.libraryStore, (song, moment) => this.playMoment({ videoId: song.video_url, ...moment }, 'comparison'),
          this.originalSongDetails, this.originalSongDetailsError,
          originalKey => this.metrics.record({ type: 'comparison_open', originalKey }));
        this.singerPage = new SingerPage(appContainer, this.libraryStore,
          song => this.playSong(song, this.singerPagePlaybackSource),
          song => this.columnPlaylist?.enqueue(song, 'play-next', this.singerPagePlaybackSource),
          singer => this.openSinger(singer),
          (song, moment) => this.playMoment({ videoId: song.video_url, ...moment }));
        this.editorialPanel = new EditorialPanel(appContainer, Array.from(this.songsByVideo.values()),
          this.libraryStore, new Map(Array.from(this.singerMap, ([id, singer]) => [id, singer.name])),
          song => this.playSong(song), (category, videoIds) => this.columnPlaylist?.show(category, videoIds),
          songs => { for (const song of songs) this.columnPlaylist?.enqueue(song); },
          this.editorialCollections, (song, startSeconds, endSeconds) =>
            this.playMoment({ videoId: song.video_url, startSeconds, endSeconds }),
          method => this.metrics.record({ type: 'share_success', method }));
        this.singerDiscovery = new SingerDiscovery(appContainer, this.similarity,
          () => this.navigation?.disable(), () => this.navigation?.enable(),
          videoId => {
            const song = this.songsByVideo.get(videoId);
            if (song) this.playSong(song, 'recommendation');
          }, singer => this.openSinger(singer), videoId => {
            const song = this.songsByVideo.get(videoId);
            if (song) this.columnPlaylist?.enqueue(song, 'play-next', 'recommendation');
          }, () => {
            try {
              const data = this.libraryStore.read();
              const heardSingers = new Set<string>();
              for (const item of data.history) {
                if (!item.viewed) continue;
                for (const name of this.songsByVideo.get(item.videoId)?.singers || []) heardSingers.add(name);
              }
              const favoriteSingers = new Set(data.favorites.flatMap(item => {
                const name = item.ref.kind === 'singer' ? this.singerMap.get(item.ref.id)?.name : undefined;
                return name ? [name] : [];
              }));
              return { heardSingers, favoriteSingers, available: true };
            } catch {
              return { heardSingers: new Set<string>(), favoriteSingers: new Set<string>(), available: false };
            }
          }, new VerifiedTagIndex(Array.from(this.songsByVideo.values())));
        this.welcomePanel = new WelcomePanel(appContainer,
          () => this.chooseBrowseGroup('songs'),
          () => this.chooseBrowseGroup('singers'),
          () => this.singerDiscovery?.openOmakase());
      }

      // Listen to navigation changes
      this.navigation.addListener(this.handleItemSelection);
      this.libraryStore.subscribe(() => {
        if (this.unseenOnly) this.applyFilters();
        this.singerDiscovery?.refreshForLibraryChange();
      });
      this.libraryStore.subscribeAction(action => {
        if (!action.saved || action.ref.kind === 'song') return;
        const singerIds = action.ref.kind === 'singer' ? [action.ref.id]
          : this.singerIdsForVideo(action.ref.id);
        this.metrics.record({ type: 'save', target: action.ref.kind, id: action.ref.id, singerIds });
      });
      window.addEventListener('popstate', this.restoreFromUrl);
      window.addEventListener('hashchange', this.restoreFromUrl);
      window.addEventListener('keydown', this.handleSearchShortcut);
      window.addEventListener('pointerdown', this.handleMetricsActivity, { passive: true });
      window.addEventListener('keydown', this.handleMetricsActivity);
      window.addEventListener('wheel', this.handleMetricsActivity, { passive: true });
      this.restoreFromUrl();
      if (showWelcome) this.welcomePanel?.showOnFirstVisit();
      this.metrics.record({ type: 'ready' });

      console.log('[App] Initialization complete');
    } catch (error) {
      console.error('[App] Failed to initialize:', error);
      this.showError(error instanceof Error ? error.message : '原因を特定できませんでした');
    }
  }

  private async loadData() {
    const [snapshot, originalSongs, metadata, profiles] = await Promise.all([
      fetchCatalogSnapshot(),
      fetchOriginalSongs(),
      fetchSingerMetadata(),
      fetchSingerProfiles(),
    ]);
    const rawVideos = snapshot.videos;
    const apiSingers = snapshot.singers;

    const registry = new SingerRegistry(profiles);
    try {
      this.libraryStore.remapSingerFavorites(ref => registry.resolve(ref));
    } catch (error) {
      console.warn('[App] Saved singer references could not be updated:', error);
    }
    const catalog = createCatalog(rawVideos, originalSongs, registry,
      names => this.expandSingers(names, metadata));
    this.catalog = catalog;
    try {
      this.libraryStore.remapSongFavorites(ref => resolveOriginalRef(catalog, ref));
    } catch (error) {
      console.warn('[App] Saved original references could not be updated:', error);
    }
    try {
      this.originalSongDetails = await fetchOriginalSongDetails(new Set(catalog.originals.keys()));
    } catch (error) {
      this.originalSongDetailsError = true;
      console.warn('[App] Original song details are unavailable:', error);
      this.dataWarnings.push('原曲公式動画の編集データを読み込めませんでした。original-song-details.jsonを確認してください。');
    }
    const apiVideos = Array.from(catalog.videos.values());
    try {
      const participants = await fetchVideoParticipants(new Set(apiVideos.map(video => video.video_id)));
      for (const video of apiVideos) video.participants = participants.get(video.video_id) || video.participants;
    } catch (error) {
      console.warn('[App] Participant evidence is unavailable:', error);
      this.dataWarnings.push('共演者の編集データを読み込めませんでした。video-participants.jsonを確認してください。');
    }
    let annotations: Awaited<ReturnType<typeof fetchVerifiedAnnotations>> = { tags: [], annotations: [] };
    try {
      annotations = await fetchVerifiedAnnotations(new Set(apiVideos.map(video => video.video_id)),
        new Map(apiVideos.flatMap(video => typeof video.duration === 'number'
          ? [[video.video_id, video.duration] as const] : [])));
    } catch (error) {
      console.warn('[App] Verified listening annotations are unavailable:', error);
      this.dataWarnings.push('歌唱タグの編集データを読み込めませんでした。listening-tags.jsonとvideo-annotations.jsonを確認してください。');
    }
    const usedTagIds = new Set(annotations.annotations.flatMap(item => item.tagIds));
    this.listeningTags = new Map(annotations.tags.filter(tag => usedTagIds.has(tag.id))
      .map(tag => [tag.id, tag]));
    const annotationByVideo = new Map(annotations.annotations.map(item => [item.videoId, item]));
    try {
      this.editorialCollections = await fetchEditorialCollections({
        videoIds: new Set(apiVideos.map(video => video.video_id)),
        singerIds: new Set(profiles.map(profile => profile.id)),
        originalSongIds: new Set(originalSongs.map(original => original.id)),
        durations: new Map(apiVideos.flatMap(video => typeof video.duration === 'number'
          ? [[video.video_id, video.duration] as const] : [])),
      });
    } catch (error) {
      console.warn('[App] Editorial collections are unavailable:', error);
      this.dataWarnings.push('編集特集のデータを読み込めませんでした。editorial-collections.jsonを確認してください。');
    }

    const displayVideos = apiVideos.map(video => videoWithCurrentSingerNames(video, registry));
    this.similarity = new SingerSimilarity(displayVideos, originalSongs);

    // Build singer map
    const singerMap = new Map<string, Singer>();
    const singerByName = new Map<string, Singer>();
    apiSingers.filter(s => !metadata.units[s.name]).forEach(s => {
      const name = metadata.aliases[s.name] || s.name;
      const id = registry.idForName(name);
      const profile = registry.profile(id);
      const displayName = profile?.name || name;
      const previous = singerMap.get(id);
      const singer: Singer = {
        id,
        name: displayName,
        avatar_url: previous?.avatar_url || s.avatar_url || '',
        tags: metadata.tags[displayName] || metadata.tags[name] || [],
        description: profile?.description,
      };
      singerMap.set(id, singer);
      singerByName.set(name, singer);
      singerByName.set(displayName, singer);
    });

    // Ensure all singers from videos exist
    const ensureSinger = (name: string): Singer => {
      const known = singerByName.get(name);
      if (known) {
        return known;
      }
      const id = registry.idForName(name);
      const profile = registry.profile(id);
      const displayName = profile?.name || name;
      const newSinger: Singer = {
        id,
        name: displayName,
        avatar_url: '',
        tags: metadata.tags[displayName] || metadata.tags[name] || [],
        description: profile?.description,
      };
      singerMap.set(id, newSinger);
      singerByName.set(name, newSinger);
      singerByName.set(displayName, newSinger);
      return newSinger;
    };

    // Convert API videos to songs
    const songsByVideo = new Map<string, Song>();
    displayVideos.forEach(v => {
      const songTitle = v.song_title || v.video_title;
      const originalArtist = groupOriginalArtist(v.original_artist_name);
      const youtubeId = v.video_id;
      const primarySingerName = v.singers && v.singers.length > 0 ? v.singers[0] : 'Unknown';
      v.singers?.forEach(ensureSinger);
      const singer = ensureSinger(primarySingerName);

      songsByVideo.set(v.video_id, {
        id: youtubeId,
        title: songTitle,
        video_url: youtubeId,
        singer_id: singer.id,
        singers: v.singers,
        source_singer_names: v.sourceSingerNames,
        participants: v.participants,
        published_at: v.published_at,
        first_seen_at: v.first_seen_at,
        metadata_updated_at: v.metadata_updated_at,
        ai_stats: normalizeAIStats(v.ai_stats),
        analysis_provenance: v.analysis_provenance,
        comment_cloud: v.comment_cloud,
        chorus_start_time: v.chorus_start_time,
        chorus_end_time: v.chorus_end_time,
        thumbnail_url: v.thumbnail_url,
        view_count: v.view_count,
        like_count: v.like_count,
        comment_count: v.comment_count,
        channel_title: v.channel_title,
        annotation: annotationByVideo.get(v.video_id),
        listeningTags: annotationByVideo.get(v.video_id)?.tagIds.flatMap(id => {
          const tag = this.listeningTags.get(id);
          return tag ? [tag] : [];
        }),
        original_song_title: v.original_song_title,
        original_artist_name: originalArtist,
        artist_tags: metadata.artistTags[originalArtist || ''] || metadata.tags[originalArtist || ''] || [],
      });
    });
    const songs = Array.from(songsByVideo.values());
    this.songsByVideo = songsByVideo;

    this.singers = Array.from(singerMap.values());
    this.singerMap = singerMap;
    this.singerByName = singerByName;

    // Build song categories
    const songCategories: Category[] = Array.from(groupVideosByOriginal(apiVideos, originalSongs), ([key, group]) => {
      const covers = group.videoIds.map(videoId => songsByVideo.get(videoId)!);
      const items = covers.map(cover => {
        const singer = singerMap.get(cover.singer_id);
        return {
          ...cover,
          singer_name: singer?.name,
          singer_avatar: singer?.avatar_url,
        };
      });
      return {
        id: `cat_song_${key}`,
        title: group.title,
        items: items,
        type: 'songs',
        artist: group.artist || covers[0]?.original_artist_name || '',
        tags: Array.from(new Set(covers.flatMap(cover => cover.artist_tags || []))),
        icon: '🎵',
      };
    });

    const videosBySinger = new Map<string, Song[]>();
    for (const video of apiVideos) {
      const baseSong = songsByVideo.get(video.video_id)!;
      for (const singerName of new Set(video.singers?.filter(name => name.trim()) || [])) {
        const singer = ensureSinger(singerName);
        const singerSongs = videosBySinger.get(singer.id) || [];
        singerSongs.push({ ...baseSong, singer_id: singer.id });
        videosBySinger.set(singer.id, singerSongs);
      }
    }
    const singerCategories: Category[] = this.singers
      .filter(singer => videosBySinger.has(singer.id))
      .map(singer => ({
        id: `cat_singer_${singer.id}`,
        title: singer.name,
        avatar_url: singer.avatar_url,
        tags: singer.tags,
        items: videosBySinger.get(singer.id)!,
        type: 'singers',
        icon: '🎤',
      }));

    const videosByArtist = new Map<string, Song[]>();
    for (const song of songs) {
      const artist = song.original_artist_name?.trim() || '原曲アーティスト不明';
      const artistSongs = videosByArtist.get(artist) || [];
      artistSongs.push({ ...song, singer_name: singerMap.get(song.singer_id)?.name });
      videosByArtist.set(artist, artistSongs);
    }
    const artistCategories: Category[] = Array.from(videosByArtist, ([artist, items]) => ({
      id: `cat_artist_${artist}`,
      title: artist,
      artist,
      tags: items[0]?.artist_tags || [],
      items,
      type: 'artists',
      icon: '🎼',
    }));

    this.categorySets = { songs: songCategories, artists: artistCategories, singers: singerCategories };
    this.categories = songCategories;
  }

  private expandSingers(names: string[], metadata: SingerMetadata): string[] {
    return Array.from(new Set(names.flatMap(name => {
      const canonical = metadata.aliases[name.trim()] || name.trim();
      return metadata.units[canonical] || [canonical];
    }).filter(Boolean)));
  }

  private createBrowseControls(parent: HTMLElement) {
    this.controls = document.createElement('div');
    this.controls.className = 'browse-controls';

    this.searchInput = document.createElement('input');
    this.searchInput.type = 'search';
    this.searchInput.placeholder = '曲名・歌い手・アーティストを検索（/ キー）';
    this.searchInput.setAttribute('aria-label', '曲名、歌い手、原曲アーティストを検索');
    this.searchInput.setAttribute('aria-keyshortcuts', '/');
    this.searchInput.oninput = () => {
      this.searchText = this.searchInput?.value.trim().normalize('NFKC').toLocaleLowerCase() || '';
      this.applyUserFilters();
    };

    this.groupingSelect = this.makeSelect('探し方', [
      ['songs', '曲から探す'], ['artists', '原曲アーティストから探す'], ['singers', '歌い手から探す'],
    ], value => this.chooseBrowseGroup(value as BrowseGroup));
    this.tagSelect = this.makeSelect('所属・ユニット・レーベル', [
      ['', 'すべてのタグ'],
      ...Array.from(new Set([
        ...this.singers.flatMap(singer => singer.tags || []),
        ...this.categorySets.artists.flatMap(category => category.tags || []),
      ]))
        .sort((a, b) => a.localeCompare(b, 'ja')).map(tag => [tag, tag] as [string, string]),
    ], value => {
      this.selectedTag = value;
      this.applyUserFilters(true);
    });
    this.artistSelect = this.makeSelect('原曲アーティスト', [
      ['', 'すべての原曲アーティスト'],
      ...this.categorySets.artists.map(category => [category.title, category.title] as [string, string]),
    ], value => {
      this.selectedArtist = value;
      this.applyUserFilters(true);
    });
    this.filterDetails = document.createElement('details');
    this.filterDetails.className = 'browse-filters';
    const filterSummary = document.createElement('summary');
    filterSummary.textContent = '絞り込み';
    const unseenLabel = document.createElement('label');
    unseenLabel.className = 'browse-unseen';
    this.unseenCheckbox = document.createElement('input');
    this.unseenCheckbox.type = 'checkbox';
    this.unseenCheckbox.onchange = () => {
      this.unseenOnly = this.unseenCheckbox?.checked || false;
      this.applyUserFilters(true);
    };
    unseenLabel.append(this.unseenCheckbox, 'この端末で未聴の歌唱だけ');
    this.filterDetails.append(filterSummary, this.tagSelect, this.artistSelect, unseenLabel);
    if (this.listeningTags.size) {
      const tagFilters = document.createElement('div');
      tagFilters.className = 'browse-listening-tags';
      const explanation = document.createElement('p');
      explanation.textContent = '確認済みの動画注釈で絞り込む。同じ種別は「いずれか」、異なる種別は「両方」で探します。';
      tagFilters.appendChild(explanation);
      const labels: Record<ListeningTagKind, string> = {
        voice: '声の印象', expression: '歌唱表現', arrangement: 'アレンジ', mood: '気分・場面',
      };
      for (const kind of Object.keys(labels) as ListeningTagKind[]) {
        const options = Array.from(this.listeningTags.values()).filter(tag => tag.kind === kind);
        if (!options.length) continue;
        const group = document.createElement('fieldset');
        const legend = document.createElement('legend');
        legend.textContent = labels[kind];
        group.appendChild(legend);
        for (const tag of options) {
          const label = document.createElement('label');
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.value = tag.id;
          checkbox.onchange = () => {
            if (checkbox.checked) this.selectedListeningTagIds.add(tag.id);
            else this.selectedListeningTagIds.delete(tag.id);
            this.applyUserFilters(true);
          };
          this.listeningTagCheckboxes.set(tag.id, checkbox);
          label.append(checkbox, tag.label);
          group.appendChild(label);
        }
        tagFilters.appendChild(group);
      }
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.textContent = '歌唱タグの選択を解除';
      clear.onclick = () => {
        this.selectedListeningTagIds.clear();
        for (const checkbox of this.listeningTagCheckboxes.values()) checkbox.checked = false;
        this.applyUserFilters(true);
      };
      tagFilters.appendChild(clear);
      this.filterDetails.appendChild(tagFilters);
    }
    this.resultCount = document.createElement('span');
    this.resultCount.className = 'browse-result-count';
    this.resultCount.setAttribute('aria-live', 'polite');
    this.routeNotice = document.createElement('span');
    this.routeNotice.className = 'browse-route-notice';
    this.routeNotice.setAttribute('role', 'status');
    const dataNotice = document.createElement('span');
    dataNotice.className = 'browse-route-notice';
    dataNotice.setAttribute('role', 'alert');
    dataNotice.textContent = this.dataWarnings.join(' ');
    this.playlistButton = document.createElement('button');
    this.playlistButton.type = 'button';
    this.playlistButton.className = 'column-playlist-trigger';
    this.playlistButton.onclick = () => {
      const category = this.navigation?.getCurrentCategory();
      const videoIds = columnVideoIds(category || null);
      if (!category || !videoIds.length) return;
      this.columnPlaylist?.show(category, videoIds);
    };
    this.comparisonButton = document.createElement('button');
    this.comparisonButton.type = 'button';
    this.comparisonButton.className = 'column-playlist-trigger';
    this.comparisonButton.textContent = 'この曲の歌唱を聴き比べ';
    this.comparisonButton.onclick = () => {
      const selected = this.navigation?.getCurrentCategory();
      const full = this.categorySets.songs.find(category => category.id === selected?.id);
      if (selected && full) this.songComparison?.show(selected, full);
    };
    this.libraryButton = document.createElement('button');
    this.libraryButton.type = 'button';
    this.libraryButton.className = 'column-playlist-trigger';
    this.libraryButton.textContent = 'マイライブラリ';
    this.libraryButton.onclick = () => this.libraryPanel?.show();
    this.editorialButton = document.createElement('button');
    this.editorialButton.type = 'button';
    this.editorialButton.className = 'column-playlist-trigger';
    this.editorialButton.textContent = '歌ってみた特集から聴く';
    this.editorialButton.onclick = () => this.editorialPanel?.show();
    this.omakaseButton = document.createElement('button');
    this.omakaseButton.type = 'button';
    this.omakaseButton.className = 'column-playlist-trigger';
    this.omakaseButton.textContent = 'おまかせで探す';
    this.omakaseButton.title = 'いま選んでいる歌い手の選曲から、次に聴く歌い手を探す';
    this.omakaseButton.onclick = () => this.singerDiscovery?.openOmakase();
    this.singerPageButton = document.createElement('button');
    this.singerPageButton.type = 'button';
    this.singerPageButton.className = 'column-playlist-trigger';
    this.singerPageButton.textContent = '歌い手ページ';
    this.singerPageButton.onclick = () => this.openCurrentSingerPage();
    const primaryControls = document.createElement('div');
    primaryControls.className = 'browse-primary';
    primaryControls.append(this.searchInput, this.groupingSelect, this.filterDetails, this.resultCount);
    const browseActions = document.createElement('div');
    browseActions.className = 'browse-actions';
    browseActions.append(this.playlistButton, this.comparisonButton, this.singerPageButton,
      this.editorialButton, this.omakaseButton, this.libraryButton);
    this.controls.append(primaryControls, browseActions, this.routeNotice, dataNotice);
    parent.appendChild(this.controls);
    this.updateBrowseControls();
    this.applyFilters();
  }

  private makeSelect(label: string, options: [string, string][], onChange: (value: string) => void): HTMLSelectElement {
    const select = document.createElement('select');
    select.setAttribute('aria-label', label);
    for (const [value, text] of options) select.add(new Option(text, value));
    select.onchange = () => onChange(select.value);
    return select;
  }

  private updateBrowseControls() {
    if (this.groupingSelect) this.groupingSelect.value = this.browseMode === 'singers' ? 'singers' : this.songGrouping;
  }

  private chooseBrowseGroup(group: BrowseGroup) {
    this.browseMode = group === 'singers' ? 'singers' : 'songs';
    if (group !== 'singers') this.songGrouping = group;
    this.updateBrowseControls();
    this.applyUserFilters(true);
    this.searchInput?.focus();
  }

  private applyUserFilters(push = false) {
    if (this.routeNotice) this.routeNotice.textContent = '';
    this.suppressUrlWrites = true;
    this.applyFilters();
    this.suppressUrlWrites = false;
    this.writeBrowseUrl(push);
  }

  private writeBrowseUrl(push = false) {
    if (this.suppressUrlWrites) return;
    const group: BrowseGroup = this.browseMode === 'singers' ? 'singers' : this.songGrouping;
    const hash = formatBrowseRoute({
      kind: 'browse', group, query: this.searchText, tag: this.selectedTag,
      artist: this.selectedArtist, unseen: this.unseenOnly,
      listeningTags: Array.from(this.selectedListeningTagIds).sort(),
      categoryId: this.navigation?.getCurrentCategory()?.id,
      videoId: this.navigation?.getCurrentItem()?.id,
    });
    if (`#${window.location.hash.replace(/^#/, '')}` === hash) return;
    window.history[push ? 'pushState' : 'replaceState'](null, '', hash);
  }

  private restoreFromUrl = () => {
    this.songComparison?.hide();
    if (window.location.hash.startsWith('#/collection/')) {
      const shared = parseSharedCollectionHash(window.location.hash);
      if (shared) this.sharedCollectionPanel?.show(shared);
      else if (this.routeNotice) this.routeNotice.textContent = '共有選曲集のリンクを読み取れませんでした。';
      return;
    }
    this.sharedCollectionPanel?.hide();
    const route = window.location.hash
      ? parseBrowseRoute(window.location.hash)
      : { kind: 'browse' as const, group: 'songs' as const, query: '', tag: '', artist: '' };
    if (route?.kind !== 'singer') this.singerPage?.hide();
    if (this.routeNotice) this.routeNotice.textContent = '';
    this.suppressUrlWrites = true;
    if (route) {
      let group = route.group;
      if (route.kind === 'singer') group = 'singers';
      if (route.kind === 'song' || route.kind === 'video') group = 'songs';
      this.browseMode = group === 'singers' ? 'singers' : 'songs';
      if (group !== 'singers') this.songGrouping = group;
      this.searchText = route.query.trim().normalize('NFKC').toLocaleLowerCase();
      this.selectedTag = Array.from(this.tagSelect?.options || []).some(option => option.value === route.tag) ? route.tag : '';
      this.selectedArtist = Array.from(this.artistSelect?.options || []).some(option => option.value === route.artist) ? route.artist : '';
      this.unseenOnly = route.unseen === true;
      this.selectedListeningTagIds = new Set((route.listeningTags || [])
        .filter(id => this.listeningTags.has(id)));
      if (this.searchInput) this.searchInput.value = route.query;
      if (this.tagSelect) this.tagSelect.value = this.selectedTag;
      if (this.artistSelect) this.artistSelect.value = this.selectedArtist;
      if (this.unseenCheckbox) this.unseenCheckbox.checked = this.unseenOnly;
      for (const [id, checkbox] of this.listeningTagCheckboxes) {
        checkbox.checked = this.selectedListeningTagIds.has(id);
      }
      this.updateBrowseControls();
      this.applyFilters();
      if (!window.location.hash && this.categories[0]) {
        this.navigation?.select(this.categories[0].id);
      }
      if (route.kind === 'singer' && route.singerId) {
        const singerId = this.catalog?.singers.resolve(route.singerId);
        if (!singerId || !this.navigation?.select(`cat_singer_${singerId}`)) {
          if (this.routeNotice) this.routeNotice.textContent = 'リンク先の歌い手が見つかりません。検索から探してください。';
        } else this.openCurrentSingerPage();
      } else if (route.kind === 'song' && route.originalKey) {
        const originalKey = this.catalog
          ? resolveOriginalRef(this.catalog, route.originalKey, route.videoId) : undefined;
        if (!originalKey || !this.navigation?.select(`cat_song_${originalKey}`, route.videoId)) {
          if (this.routeNotice) this.routeNotice.textContent = 'リンク先の曲が見つかりません。検索から探してください。';
        } else {
          const category = this.categorySets.songs.find(item => item.id === `cat_song_${originalKey}`);
          if (category) this.songComparison?.show(category, category);
        }
      } else if (route.kind === 'browse' && route.categoryId) {
        if (!this.navigation?.select(route.categoryId, route.videoId) && route.videoId) {
          const category = this.categories.find(item => item.items.some(song => song.id === route.videoId));
          if (category) this.navigation?.select(category.id, route.videoId);
          else if (this.routeNotice) this.routeNotice.textContent = 'リンク先の動画が見つかりません。絞り込みを変更してください。';
        }
      } else if (route.videoId) {
        const originalKey = this.catalog?.videos.get(route.videoId)?.originalKey;
        const category = route.kind === 'video' && originalKey
          ? this.categories.find(item => item.id === `cat_song_${originalKey}`)
          : this.categories.find(item => item.items.some(song => song.id === route.videoId));
        if (category) this.navigation?.select(category.id, route.videoId);
        else if (this.routeNotice) this.routeNotice.textContent = 'リンク先の動画が見つかりません。検索から探してください。';
      }
      if (route.kind === 'video' && route.videoId && route.startSeconds !== undefined) {
        const song = this.songsByVideo.get(route.videoId);
        if (song) this.playMoment({ videoId: route.videoId, startSeconds: route.startSeconds });
      }
    } else if (window.location.hash && this.routeNotice) {
      this.routeNotice.textContent = 'リンクの形式を読み取れませんでした。検索から探してください。';
    }
    if (this.navigation) this.handleItemSelection(this.navigation.getState(), this.navigation.getCurrentItem());
    this.suppressUrlWrites = false;
  };

  private applyFilters() {
    const mode = this.browseMode === 'singers' ? 'singers' : this.songGrouping;
    const source = this.categorySets[mode];
    const matches = (value: string) => value.normalize('NFKC').toLocaleLowerCase().includes(this.searchText);
    let viewedIds = new Set<string>();
    if (this.unseenOnly) {
      try {
        viewedIds = new Set(this.libraryStore.read().history.filter(item => item.viewed).map(item => item.videoId));
      } catch {
        if (this.routeNotice) this.routeNotice.textContent = '保存データを読み取れないため、未聴の絞り込みを適用できません。';
      }
    }
    const selectedTagGroups = new Map<ListeningTagKind, Set<string>>();
    for (const id of this.selectedListeningTagIds) {
      const kind = this.listeningTags.get(id)?.kind;
      if (!kind) continue;
      const group = selectedTagGroups.get(kind) || new Set<string>();
      group.add(id);
      selectedTagGroups.set(kind, group);
    }
    this.categories = source.flatMap(category => {
      if (mode === 'singers' && this.selectedTag && !category.tags?.includes(this.selectedTag)) return [];
      const items = category.items.filter(song => {
        if (!matchesListeningTags(song.annotation, selectedTagGroups, this.listeningTags)) return false;
        if (this.unseenOnly && viewedIds.has(song.video_url)) return false;
        if (this.selectedArtist && song.original_artist_name !== this.selectedArtist) return false;
        if (this.selectedTag && !song.artist_tags?.includes(this.selectedTag)
          && !song.singers?.some(name => this.singerByName.get(name)?.tags?.includes(this.selectedTag))) return false;
        if (!this.searchText) return true;
        const singer = this.singerMap.get(song.singer_id);
        return [category.title, song.title, song.original_artist_name || '', singer?.name || '',
          ...(song.singers || []),
          ...(category.tags || [])].some(matches);
      });
      return items.length ? [{ ...category, items }] : [];
    });
    if (this.resultCount) {
      const videoCount = new Set(this.categories.flatMap(category => category.items.map(song => song.video_url))).size;
      this.resultCount.textContent = selectedTagGroups.size
        ? `${this.categories.length}件・${videoCount}動画${videoCount ? '' : ' — 該当なし'}`
        : `${this.categories.length}件${this.categories.length ? '' : ' — 該当なし'}`;
    }
    this.navigation?.updateCategories(this.categories);
    this.xmbInterface?.setCategories(this.categories);
    this.updatePlaylistButton();
  }

  private updatePlaylistButton() {
    if (!this.playlistButton) return;
    const category = this.navigation?.getCurrentCategory() || this.categories[0] || null;
    const count = columnVideoIds(category).length;
    this.playlistButton.disabled = count === 0;
    this.playlistButton.textContent = count ? `この列を連続再生（${count}本）` : 'この列を連続再生';
    this.playlistButton.title = count ? `${category?.title} の動画を順番に再生` : '再生できる動画がありません';
    if (this.comparisonButton) {
      this.comparisonButton.hidden = category?.type !== 'songs';
      this.comparisonButton.disabled = category?.type !== 'songs';
    }
    if (this.singerPageButton) {
      this.singerPageButton.hidden = category?.type !== 'singers';
      this.singerPageButton.disabled = category?.type !== 'singers';
    }
  }

  private openCurrentSingerPage(source: PlaybackSource = 'browse') {
    const selected = this.navigation?.getCurrentCategory();
    const full = this.categorySets.singers.find(category => category.id === selected?.id);
    if (!full) return;
    const singerId = full.id.slice('cat_singer_'.length);
    const singer = this.singerMap.get(singerId);
    if (singer) {
      this.singerPagePlaybackSource = source;
      this.singerPage?.show(singer, full, this.catalog?.singers.profile(singerId));
    }
  }

  private openSinger(name: string, source: PlaybackSource = 'browse') {
    const singer = this.singerByName.get(name);
    if (!singer) return;
    this.songComparison?.hide();
    this.browseMode = 'singers';
    this.searchText = '';
    this.selectedTag = '';
    this.selectedArtist = '';
    if (this.searchInput) this.searchInput.value = '';
    if (this.tagSelect) this.tagSelect.value = '';
    if (this.artistSelect) this.artistSelect.value = '';
    this.updateBrowseControls();
    this.applyUserFilters(true);
    this.navigation?.select(`cat_singer_${singer.id}`);
    this.openCurrentSingerPage(source);
  }

  private playSong(song: Song, source: PlaybackSource = 'browse') {
    this.columnPlaylist?.show({
      id: `single_${song.id}`, title: song.title, items: [song], type: 'songs',
    }, [song.video_url], undefined, undefined, source);
  }

  private playMoment(moment: Pick<Moment, 'videoId' | 'startSeconds' | 'endSeconds'>,
    source: PlaybackSource = 'browse') {
    const song = this.songsByVideo.get(moment.videoId);
    if (!song) return;
    this.columnPlaylist?.show({
      id: `single_${song.id}`, title: song.title, items: [song], type: 'songs',
    }, [song.video_url], moment.startSeconds, moment.endSeconds, source);
  }

  private playCollection(collection: SavedCollection, source: PlaybackSource = 'collection') {
    const songs = collection.entries.flatMap(entry => {
      const song = this.songsByVideo.get(entry.videoId);
      return song ? [song] : [];
    });
    this.columnPlaylist?.showCollection(collection, songs, source);
  }

  private playSharedCollection(shared: SharedCollection) {
    const now = new Date().toISOString();
    this.playCollection({ id: crypto.randomUUID(), name: shared.name, description: '',
      entries: shared.entries.map(entry => ({ ...entry, entryId: crypto.randomUUID() })),
      createdAt: now, updatedAt: now }, 'browse');
  }

  private playComparison(entries: ComparisonEntry[], title: string) {
    const now = new Date().toISOString();
    this.playCollection({ id: crypto.randomUUID(), name: `${title} · 聴き比べ`, description: '',
      entries: entries.map(({ song, moment }) => ({
        entryId: crypto.randomUUID(), videoId: song.video_url,
        ...(moment ? { startSeconds: moment.startSeconds, endSeconds: moment.endSeconds } : {}),
      })), createdAt: now, updatedAt: now }, 'comparison');
  }

  private singerIdsForVideo(videoId: string): string[] {
    return this.catalog?.videos.get(videoId)?.singerIds || [];
  }

  private recordActualPlay(videoId: string, source: PlaybackSource) {
    const video = this.catalog?.videos.get(videoId);
    if (!video) return;
    const heardSingers = new Set<string>();
    let historyAvailable = true;
    try {
      for (const item of this.libraryStore.read().history) {
        if (item.viewed) for (const id of this.singerIdsForVideo(item.videoId)) heardSingers.add(id);
      }
    } catch { historyAvailable = false; }
    this.metrics.record({ type: 'play', videoId, originalKey: video.originalKey,
      singerIds: video.singerIds,
      unheardSingerIds: historyAvailable ? video.singerIds.filter(id => !heardSingers.has(id)) : null, source });
  }

  private handleItemSelection = (_state: NavigationState, currentItem: Song | null) => {
    console.log('[App] Item selected:', currentItem?.id);
    this.writeBrowseUrl(true);
    this.updatePlaylistButton();

    if (!currentItem) {
      this.videoDetailCard?.hide();
      this.destroyVisualizations();
      return;
    }

    const song = currentItem;
    const singer = this.singerMap.get(song.singer_id);

    if (singer) {
      const sourceName = song.singers?.find(name => this.catalog?.singers.idForName(name) === singer.id);
      this.singerDiscovery?.setSinger(sourceName || singer.name);
    }
    this.singerDiscovery?.setSong(song.id);

    // Show detail card
    this.videoDetailCard?.show(song, singer);

    // Render visualizations
    this.renderVisualizations(song);
  };

  private renderVisualizations(song: Song) {
    // Destroy previous visualizations
    this.destroyVisualizations();

    // Render radar chart
    const radarContainer = this.videoDetailCard?.getRadarChartContainer();
    if (radarContainer && song.ai_stats) {
      this.radarChart = new RadarChart(radarContainer, 140, 140);
      this.radarChart.render(song.ai_stats, song.average_stats);
    }

    // Render word cloud
    const wordCloudContainer = this.videoDetailCard?.getWordCloudContainer();
    if (wordCloudContainer && song.comment_cloud) {
      this.wordCloud = new WordCloud(wordCloudContainer, 280, 180);
      this.wordCloud.render(song.comment_cloud);
    }
  }

  private destroyVisualizations() {
    if (this.radarChart) {
      this.radarChart.destroy();
      this.radarChart = null;
    }
    if (this.wordCloud) {
      this.wordCloud.destroy();
      this.wordCloud = null;
    }
  }

  private showError(message: string) {
    const appContainer = document.getElementById('app');
    if (appContainer) {
      const panel = document.createElement('div');
      panel.className = 'app-load-error';
      const heading = document.createElement('h1');
      heading.textContent = 'データを読み込めませんでした';
      const detail = document.createElement('p');
      detail.textContent = message;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '再読み込み';
      retry.onclick = () => window.location.reload();
      panel.append(heading, detail, retry);
      appContainer.replaceChildren(panel);
    }
  }

  destroy() {
    window.removeEventListener('popstate', this.restoreFromUrl);
    window.removeEventListener('hashchange', this.restoreFromUrl);
    window.removeEventListener('keydown', this.handleSearchShortcut);
    window.removeEventListener('pointerdown', this.handleMetricsActivity);
    window.removeEventListener('keydown', this.handleMetricsActivity);
    window.removeEventListener('wheel', this.handleMetricsActivity);
    this.navigation?.destroy();
    this.xmbInterface?.destroy();
    this.videoDetailCard?.destroy();
    this.singerDiscovery?.destroy();
    this.columnPlaylist?.destroy();
    this.songComparison?.destroy();
    this.singerPage?.destroy();
    this.editorialPanel?.destroy();
    this.libraryPanel?.destroy();
    this.sharedCollectionPanel?.destroy();
    this.libraryStore.destroy();
    this.welcomePanel?.destroy();
    this.controls?.remove();
    this.destroyVisualizations();
  }
}

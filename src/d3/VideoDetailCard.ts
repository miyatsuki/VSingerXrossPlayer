import { Singer, Song } from '../types';
import { formatPublishedDate, formatViewCount } from '../utils/format';
import { LibraryStore } from '../storage/libraryStore';
import type { VideoAnnotation } from '../domain/listeningTags';

export class VideoDetailCard {
  private container: HTMLDivElement;
  private currentSong: Song | null = null;
  private radarChartContainer: HTMLDivElement | null = null;
  private wordCloudContainer: HTMLDivElement | null = null;
  private favoriteButton: HTMLButtonElement | null = null;
  private laterButton: HTMLButtonElement | null = null;
  private saveStatus: HTMLSpanElement | null = null;
  private unsubscribe: () => void;

  constructor(parentElement: HTMLElement, private onPlay: (song: Song) => void,
    private onPlayNext: (song: Song) => void, private library: LibraryStore,
    private onPlayMoment: (song: Song, moment: NonNullable<VideoAnnotation['moments']>[number]) => void) {
    this.container = document.createElement('div');
    this.container.className = 'video-detail-card';
    this.hide(); // Start hidden

    this.applyStyles();
    parentElement.appendChild(this.container);
    this.unsubscribe = library.subscribe(() => this.updateSaveButtons());
  }

  private applyStyles() {
    Object.assign(this.container.style, {
      position: 'fixed',
      bottom: '5%',
      right: '5%',
      width: '550px',
      height: '400px',
      maxWidth: '90vw',
      backdropFilter: 'blur(10px)',
      border: '1px solid rgba(255, 255, 255, 0.2)',
      borderRadius: '16px',
      padding: '20px',
      boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
      zIndex: '100',
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    });
  }

  show(song: Song, singer?: Singer) {
    this.currentSong = song;
    this.render(song, singer);
    this.container.style.display = 'block';
  }

  hide() {
    this.container.style.display = 'none';
    this.currentSong = null;
  }

  getRadarChartContainer(): HTMLDivElement | null {
    return this.radarChartContainer;
  }

  getWordCloudContainer(): HTMLDivElement | null {
    return this.wordCloudContainer;
  }

  private render(song: Song, singer?: Singer) {
    const backgroundUrl = song.thumbnail_url || `https://i.ytimg.com/vi/${song.video_url}/hqdefault.jpg`;
    if (backgroundUrl) {
      this.container.style.backgroundImage = `
        linear-gradient(
          to right,
          rgba(15, 15, 15, 0.95) 0%,
          rgba(15, 15, 15, 0.85) 50%,
          rgba(15, 15, 15, 0.75) 100%
        ),
        url(${backgroundUrl})
      `;
    }

    // Clear existing content
    this.container.innerHTML = '';

    // Word cloud area
    this.wordCloudContainer = this.createDiv({
      position: 'absolute',
      top: '20px',
      left: '20px',
      width: '280px',
      height: '180px',
    });
    this.wordCloudContainer.className = 'video-detail-wordcloud';
    this.container.appendChild(this.wordCloudContainer);

    // Killer phrase
    const killerPhrase = song.comment_cloud?.[0]?.word;
    if (killerPhrase) {
      const phraseDiv = this.createDiv({
        position: 'absolute',
        top: '50%',
        left: '30px',
        transform: 'translateY(-50%)',
        fontSize: '28px',
        fontWeight: 'bold',
        color: 'white',
        textShadow: '0 4px 8px rgba(0, 0, 0, 0.9), 0 2px 4px rgba(0, 0, 0, 0.8)',
        maxWidth: '250px',
        lineHeight: '1.3',
        zIndex: '10',
        pointerEvents: 'none',
      });
      phraseDiv.textContent = killerPhrase;
      phraseDiv.className = 'video-detail-phrase';
      this.container.appendChild(phraseDiv);
    }

    // Singer avatar
    const avatarContainer = this.createDiv({
      position: 'absolute',
      top: '20px',
      right: '20px',
      width: '74px',
      height: '74px',
      borderRadius: '50%',
      overflow: 'hidden',
      border: '2px solid rgba(255, 255, 255, 0.2)',
      background: 'rgba(255, 255, 255, 0.05)',
    });
    avatarContainer.className = 'video-detail-avatar';
    const avatarImg = document.createElement('img');
    const fallbackAvatar = '/default-avatar.svg';
    avatarImg.src = singer?.avatar_url || song.thumbnail_url || fallbackAvatar;
    avatarImg.onerror = () => {
      avatarImg.onerror = null;
      avatarImg.src = fallbackAvatar;
    };
    avatarImg.alt = singer?.name || 'Channel';
    Object.assign(avatarImg.style, {
      width: '100%',
      height: '100%',
      objectFit: 'cover',
    });
    avatarContainer.appendChild(avatarImg);
    this.container.appendChild(avatarContainer);

    // Radar chart container
    this.radarChartContainer = this.createDiv({
      position: 'absolute',
      top: '105px',
      right: '15px',
      width: '140px',
      height: '140px',
    });
    this.radarChartContainer.className = 'video-detail-radar';
    this.container.appendChild(this.radarChartContainer);

    // Metadata box
    const metadataBox = this.createDiv({
      position: 'absolute',
      bottom: '15px',
      left: '15px',
      width: '300px',
      minHeight: '80px',
      maxHeight: '55%',
      overflowY: 'auto',
      background: 'rgba(0, 0, 0, 0.6)',
      border: '1px solid rgba(255, 255, 255, 0.1)',
      borderRadius: '12px',
      padding: '10px 12px',
      display: 'flex',
      flexDirection: 'column',
      gap: '4px',
      fontSize: '11px',
      color: 'rgba(255, 255, 255, 0.9)',
    });
    metadataBox.className = 'video-detail-metadata';

    const addMetadataLine = (label: string, value: string, wrap = false) => {
      const line = document.createElement('div');
      line.style.cssText = `
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      `;
      const heading = document.createElement('strong');
      heading.style.cssText = 'color: white; font-weight: 600;';
      heading.textContent = `${label}: `;
      line.append(heading, document.createTextNode(value));
      line.title = `${label}: ${value}`;
      if (wrap) {
        line.style.whiteSpace = 'normal';
        line.style.overflow = 'visible';
        line.style.overflowWrap = 'anywhere';
      }
      metadataBox.appendChild(line);
    };

    addMetadataLine('動画名', song.title);
    if (singer?.name) {
      addMetadataLine('歌い手', singer.name);
    }
    if (song.channel_title?.trim()) {
      addMetadataLine('投稿チャンネル', song.channel_title.trim());
    }
    if (song.original_artist_name) {
      addMetadataLine('原曲アーティスト', song.original_artist_name);
    }
    if (song.artist_tags?.length) {
      addMetadataLine('原曲アーティストのタグ', song.artist_tags.join(' · '));
    }
    if (singer?.tags?.length) {
      addMetadataLine('所属・ユニット', singer.tags.join(' · '));
    }
    if (song.annotation?.status === 'verified') {
      if (song.listeningTags?.length) addMetadataLine('確認済みの歌唱タグ', song.listeningTags.map(tag => tag.label).join(' · '));
      if (song.annotation.summary) addMetadataLine(
        song.annotation.authorType === 'editor' ? '編集者の紹介' : 'AI案を実動画で確認した紹介', song.annotation.summary);
      for (const moment of song.annotation.moments || []) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `聴きどころ「${moment.label}」から再生（${Math.floor(moment.startSeconds)}秒）`;
        button.onclick = () => this.onPlayMoment(song, moment);
        metadataBox.appendChild(button);
      }
    }
    if (song.published_at) {
      addMetadataLine('投稿日', formatPublishedDate(song.published_at));
    }
    if (song.view_count !== undefined) {
      addMetadataLine('再生数', `${formatViewCount(song.view_count)}回`);
    }
    if (song.metadata_updated_at) {
      addMetadataLine('動画情報の取得', new Date(song.metadata_updated_at)
        .toLocaleString('ja-JP', { dateStyle: 'short', timeStyle: 'short' }));
    }
    const analysis = song.analysis_provenance;
    if (song.ai_stats) {
      const latestFailed = analysis?.characteristics.status === 'error';
      const when = analysis?.characteristics.last_success_at
        ? new Date(analysis.characteristics.last_success_at).toLocaleDateString('ja-JP') : '日時不明';
      addMetadataLine('5軸グラフ', `動画の音声・映像によるAIの印象（0〜100、${analysis?.model || 'モデル不明'}、${when}）${latestFailed ? '。最新の再解析は失敗' : ''}。歌唱能力の評価ではありません`, true);
    } else {
      addMetadataLine('5軸解析', analysis?.characteristics.status === 'error' ? '解析失敗。評価値はありません' : '未分析');
    }
    if (song.comment_cloud?.length) {
      addMetadataLine('コメントの特徴語', '視聴者コメントから抽出した言葉。歌唱能力の評価ではありません', true);
    }
    if (Number.isFinite(song.chorus_start_time) && Number.isFinite(song.chorus_end_time)
      && song.chorus_start_time! >= 0 && song.chorus_end_time! > song.chorus_start_time!) {
      const chorus = document.createElement('button');
      chorus.type = 'button';
      chorus.textContent = `AI推定のサビ候補から再生（${song.chorus_start_time}秒）`;
      chorus.title = '確認済みの編集者の聴きどころとは別のAI推定です';
      chorus.onclick = () => this.onPlayMoment(song, {
        startSeconds: song.chorus_start_time!, endSeconds: song.chorus_end_time!,
        label: 'AI推定のサビ候補',
      });
      metadataBox.appendChild(chorus);
    }

    this.container.appendChild(metadataBox);

    const actions = this.createDiv({
      position: 'absolute',
      right: '15px',
      bottom: '15px',
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(90px, 1fr))',
      width: '215px',
      gap: '6px',
    });
    actions.className = 'video-detail-actions';
    const playButton = document.createElement('button');
    playButton.type = 'button';
    playButton.textContent = 'この動画を再生';
    playButton.setAttribute('aria-label', `${song.title}を再生`);
    playButton.onclick = () => this.onPlay(song);
    const nextButton = document.createElement('button');
    nextButton.type = 'button';
    nextButton.textContent = '次に再生';
    nextButton.setAttribute('aria-label', `${song.title}を次に再生`);
    nextButton.onclick = () => this.onPlayNext(song);
    this.favoriteButton = document.createElement('button');
    this.favoriteButton.type = 'button';
    this.favoriteButton.onclick = () => this.toggleSave(() => this.library.toggleFavorite({ kind: 'video', id: song.video_url }));
    this.laterButton = document.createElement('button');
    this.laterButton.type = 'button';
    this.laterButton.onclick = () => this.toggleSave(() => this.library.toggleWatchLater(song.video_url));
    this.saveStatus = document.createElement('span');
    this.saveStatus.setAttribute('role', 'status');
    this.updateSaveButtons();
    const youtubeLink = document.createElement('a');
    youtubeLink.href = `https://www.youtube.com/watch?v=${encodeURIComponent(song.video_url)}`;
    youtubeLink.target = '_blank';
    youtubeLink.rel = 'noopener noreferrer';
    youtubeLink.textContent = 'YouTubeで開く';
    actions.append(playButton, nextButton, this.favoriteButton, this.laterButton, youtubeLink, this.saveStatus);
    this.container.appendChild(actions);
  }

  private toggleSave(action: () => boolean) {
    try { action(); if (this.saveStatus) this.saveStatus.textContent = ''; }
    catch (error) {
      if (this.saveStatus) this.saveStatus.textContent = error instanceof Error ? error.message : '保存できませんでした';
    }
  }

  private updateSaveButtons() {
    if (!this.currentSong || !this.favoriteButton || !this.laterButton) return;
    try {
      this.favoriteButton.textContent = this.library.isFavorite({ kind: 'video', id: this.currentSong.video_url })
        ? 'お気に入り解除' : 'お気に入り';
      this.laterButton.textContent = this.library.isWatchLater(this.currentSong.video_url)
        ? 'あとで聴くを解除' : 'あとで聴く';
    } catch (error) {
      if (this.saveStatus) this.saveStatus.textContent = error instanceof Error ? error.message : '保存状態を読み込めませんでした';
    }
  }

  private createDiv(styles: Partial<CSSStyleDeclaration>): HTMLDivElement {
    const div = document.createElement('div');
    Object.assign(div.style, styles);
    return div;
  }

  destroy() {
    this.unsubscribe();
    this.container.remove();
  }
}

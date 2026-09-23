import type { QueueEntry } from './PlaybackQueue';

interface PlayerInstance {
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  cueVideoById(options: { videoId: string; startSeconds?: number }): void;
  pauseVideo(): void;
  playVideo(): void;
  stopVideo(): void;
  getCurrentTime(): number;
  getDuration(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getVideoData(): { video_id?: string };
  destroy(): void;
}

interface YouTubeApi {
  Player: new (element: HTMLElement, options: {
    width: string;
    height: string;
    playerVars: Record<string, number | string>;
    events: {
      onReady: () => void;
      onStateChange: (event: { data: number }) => void;
      onError: (event: { data: number }) => void;
      onAutoplayBlocked: () => void;
    };
  }) => PlayerInstance;
}

type YouTubeWindow = Window & {
  YT?: YouTubeApi;
  onYouTubeIframeAPIReady?: () => void;
};

let apiPromise: Promise<YouTubeApi> | null = null;

function loadApi(): Promise<YouTubeApi> {
  const host = window as YouTubeWindow;
  if (host.YT?.Player) return Promise.resolve(host.YT);
  if (apiPromise) return apiPromise;
  const pending = new Promise<YouTubeApi>((resolve, reject) => {
    const previous = host.onYouTubeIframeAPIReady;
    const script = document.createElement('script');
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      script.onerror = null;
      if (host.onYouTubeIframeAPIReady === onReady) host.onYouTubeIframeAPIReady = previous;
      if (error) {
        script.remove();
        reject(error);
      } else resolve(host.YT!);
    };
    const onReady = () => {
      if (settled) return;
      previous?.();
      finish(host.YT?.Player ? undefined : new Error('YouTubeプレーヤーを読み込めませんでした'));
    };
    const timeout = window.setTimeout(() => finish(new Error('YouTubeプレーヤーのAPIが応答しません。再読み込みするかYouTubeで開いてください。')), 12000);
    host.onYouTubeIframeAPIReady = onReady;
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => finish(new Error('YouTubeプレーヤーを読み込めませんでした'));
    document.head.appendChild(script);
  }).catch(error => {
    apiPromise = null;
    throw error;
  });
  apiPromise = pending;
  return pending;
}

export interface YouTubePlayerEvents {
  onEnded(): void;
  onPlaying(): void;
  onPaused(): void;
  onError(code: number): void;
  onAutoplayBlocked(): void;
}

export class YouTubePlayer {
  private player: PlayerInstance | null = null;
  private readyPromise: Promise<void> | null = null;
  private destroyed = false;
  private generation = 0;
  private expectedVideoId: string | null = null;
  private expectedEntryId: string | null = null;
  private expectedStartSeconds: number | undefined;
  private hasPlayed = false;

  constructor(private mount: HTMLElement, private events: YouTubePlayerEvents) {}

  private ready(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = loadApi().then(api => new Promise<void>((resolve, reject) => {
      if (this.destroyed) { resolve(); return; }
      const generation = ++this.generation;
      const target = document.createElement('div');
      this.mount.replaceChildren(target);
      const timeout = window.setTimeout(() => {
        if (generation !== this.generation) return;
        this.generation += 1;
        this.player?.destroy();
        this.player = null;
        this.mount.replaceChildren();
        reject(new Error('埋め込みプレーヤーが応答しません。再読み込みするかYouTubeで開いてください。'));
      }, 12000);
      try {
        this.player = new api.Player(target, {
          width: '100%', height: '100%',
          playerVars: { playsinline: 1, origin: window.location.origin },
          events: {
            onReady: () => {
              if (generation !== this.generation) return;
              window.clearTimeout(timeout);
              resolve();
            },
            onStateChange: event => {
              if (this.destroyed || generation !== this.generation ||
                this.player?.getVideoData()?.video_id !== this.expectedVideoId) return;
              if (event.data === 1) { this.hasPlayed = true; this.events.onPlaying(); }
              if (event.data === 0 && this.hasPlayed) { this.hasPlayed = false; this.events.onEnded(); }
              if (event.data === 2 && this.hasPlayed) this.events.onPaused();
            },
            onError: event => {
              const reportedVideoId = this.player?.getVideoData()?.video_id;
              if (!this.destroyed && generation === this.generation && this.expectedVideoId &&
                (!reportedVideoId || reportedVideoId === this.expectedVideoId)) this.events.onError(event.data);
            },
            onAutoplayBlocked: () => {
              const reportedVideoId = this.player?.getVideoData()?.video_id;
              if (!this.destroyed && generation === this.generation && this.expectedVideoId && !this.hasPlayed &&
                (!reportedVideoId || reportedVideoId === this.expectedVideoId)) this.events.onAutoplayBlocked();
            },
          },
        });
      } catch (error) {
        window.clearTimeout(timeout);
        this.mount.replaceChildren();
        reject(error);
      }
    })).catch(error => {
      this.readyPromise = null;
      throw error;
    });
    return this.readyPromise;
  }

  async load(entry: QueueEntry, autoplay: boolean, isCurrent: () => boolean = () => true): Promise<void> {
    if (this.destroyed || !isCurrent()) return;
    if (this.player && this.expectedVideoId === entry.videoId &&
      (this.expectedEntryId !== entry.entryId || this.expectedStartSeconds !== entry.startSeconds)) {
      this.generation += 1;
      this.player.destroy();
      this.player = null;
      this.readyPromise = null;
      this.expectedVideoId = null;
      this.hasPlayed = false;
    }
    await this.ready();
    if (this.destroyed || !this.player || !isCurrent()) return;
    const options = { videoId: entry.videoId, startSeconds: entry.startSeconds };
    this.expectedVideoId = entry.videoId;
    this.expectedEntryId = entry.entryId;
    this.expectedStartSeconds = entry.startSeconds;
    this.hasPlayed = false;
    if (autoplay) this.player.loadVideoById(options);
    else this.player.cueVideoById(options);
  }

  pause() { this.player?.pauseVideo(); }
  play() { this.player?.playVideo(); }
  stop() { this.player?.stopVideo(); }
  getCurrentTime(): number { return this.player?.getCurrentTime() || 0; }
  getDuration(): number { return this.player?.getDuration() || 0; }
  getVideoId(): string | undefined { return this.player?.getVideoData()?.video_id; }
  seekTo(seconds: number): boolean {
    const duration = this.getDuration();
    if (!this.player || !Number.isFinite(seconds) || !Number.isFinite(duration)
      || duration <= 0 || seconds < 0 || seconds > duration) return false;
    this.player.seekTo(seconds, true);
    return true;
  }

  destroy() {
    this.destroyed = true;
    this.generation += 1;
    this.player?.destroy();
    this.player = null;
    this.mount.replaceChildren();
  }
}

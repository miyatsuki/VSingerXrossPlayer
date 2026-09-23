export const metricsKey = 'vsxp:metrics:v1';
const sessionGapMs = 30 * 60 * 1000;
const maxEvents = 2000;

export type MetricInput =
  | { type: 'ready' }
  | { type: 'activity' }
  | { type: 'comparison_open'; originalKey: string }
  | { type: 'play'; videoId: string; originalKey?: string; singerIds: string[];
      unheardSingerIds: string[] | null; source: 'browse' | 'comparison' | 'saved' | 'history' | 'collection' | 'recommendation' }
  | { type: 'save'; target: 'video' | 'singer'; id: string; singerIds: string[] }
  | { type: 'share_success'; method: 'shared' | 'copied' };

export type MetricEvent = MetricInput & { at: string; sessionId: string };

export interface MetricsData {
  schemaVersion: 1;
  enabled: boolean;
  droppedSessions: number;
  events: MetricEvent[];
}

export interface MetricsSummary {
  period: { from: string | null; to: string | null };
  sessions: number;
  sessionsWithoutPlayback: number;
  firstPlayback: { observedSessions: number; averageSeconds: number | null };
  comparisons: { eligibleSessions: number; listenedToTwoCovers: number };
  discoverySaves: { unheardSingerPlays: number; savedAfterPlay: number; missingHistoryPlays: number };
  savedRevisits: { confirmedDifferentSession: number; priorSaveUnknown: number };
  successfulShares: { shared: number; copied: number };
  droppedSessions: number;
}

function emptyMetrics(): MetricsData {
  return { schemaVersion: 1, enabled: false, droppedSessions: 0, events: [] };
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 300;
}

function validIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 32 && value.every(validId);
}

export function parseMetrics(raw: string): MetricsData {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') throw new Error('利用状況データの形式が不正です');
  const data = value as MetricsData;
  if (data.schemaVersion !== 1 || typeof data.enabled !== 'boolean'
    || !Number.isSafeInteger(data.droppedSessions) || data.droppedSessions < 0
    || !Array.isArray(data.events) || data.events.length > maxEvents) {
    throw new Error('利用状況データの形式が不正です');
  }
  const events = data.events.map((event): MetricEvent => {
    if (!event || !validId(event.sessionId) || typeof event.at !== 'string'
      || !Number.isFinite(Date.parse(event.at))) throw new Error('利用状況イベントの形式が不正です');
    const base = { at: event.at, sessionId: event.sessionId };
    switch (event.type) {
      case 'ready': return { ...base, type: 'ready' } as MetricEvent;
      case 'activity': return { ...base, type: 'activity' } as MetricEvent;
      case 'comparison_open':
        if (validId(event.originalKey)) return { ...base, type: 'comparison_open', originalKey: event.originalKey };
        break;
      case 'play':
        if (validId(event.videoId) && (event.originalKey === undefined || validId(event.originalKey))
          && validIds(event.singerIds) && (event.unheardSingerIds === null || validIds(event.unheardSingerIds))
          && ['browse', 'comparison', 'saved', 'history', 'collection', 'recommendation'].includes(event.source)) {
          return { ...base, type: 'play', videoId: event.videoId, originalKey: event.originalKey,
            singerIds: event.singerIds, unheardSingerIds: event.unheardSingerIds, source: event.source };
        }
        break;
      case 'save':
        if ((event.target === 'video' || event.target === 'singer') && validId(event.id)
          && validIds(event.singerIds)) {
          return { ...base, type: 'save', target: event.target, id: event.id, singerIds: event.singerIds };
        }
        break;
      case 'share_success':
        if (event.method === 'shared' || event.method === 'copied') {
          return { ...base, type: 'share_success', method: event.method };
        }
        break;
    }
    throw new Error('利用状況イベントの形式が不正です');
  });
  return { schemaVersion: 1, enabled: data.enabled, droppedSessions: data.droppedSessions, events };
}

export function summarizeMetrics(data: MetricsData): MetricsSummary {
  const sessions = new Map<string, MetricEvent[]>();
  for (const event of data.events) {
    const group = sessions.get(event.sessionId) || [];
    group.push(event);
    sessions.set(event.sessionId, group);
  }
  let sessionsWithoutPlayback = 0;
  let firstPlaybackTotal = 0;
  let firstPlaybackCount = 0;
  let eligibleComparisons = 0;
  let listenedToTwoCovers = 0;
  let unheardSingerPlays = 0;
  let savedAfterPlay = 0;
  let missingHistoryPlays = 0;
  let confirmedDifferentSession = 0;
  let priorSaveUnknown = 0;
  let shared = 0;
  let copied = 0;
  const priorSaves = new Map<string, Set<string>>();
  for (const [sessionId, events] of sessions) {
    const plays = events.filter((event): event is Extract<MetricEvent, { type: 'play' }> => event.type === 'play');
    if (!plays.length) sessionsWithoutPlayback += 1;
    else {
      firstPlaybackTotal += Math.max(0, (Date.parse(plays[0].at) - Date.parse(events[0].at)) / 1000);
      firstPlaybackCount += 1;
    }
    const opened = new Map<string, number>();
    events.forEach((event, index) => {
      if (event.type === 'comparison_open' && !opened.has(event.originalKey)) opened.set(event.originalKey, index);
    });
    for (const [originalKey, openedAt] of opened) {
      eligibleComparisons += 1;
      const playedAfterOpening = events.slice(openedAt + 1).filter((event): event is Extract<MetricEvent, { type: 'play' }> =>
        event.type === 'play' && event.originalKey === originalKey);
      if (new Set(playedAfterOpening.map(event => event.videoId)).size >= 2) {
        listenedToTwoCovers += 1;
      }
    }
    const unheard = new Set<string>();
    const savedUnheard = new Set<string>();
    for (const event of events) {
      if (event.type === 'play') {
        if (event.unheardSingerIds === null) missingHistoryPlays += 1;
        for (const singerId of event.unheardSingerIds || []) {
          if (!savedUnheard.has(singerId)) unheard.add(singerId);
        }
        if (event.source === 'saved') {
          const keys = [`video:${event.videoId}`, ...event.singerIds.map(id => `singer:${id}`)];
          if (keys.some(key => Array.from(priorSaves.get(key) || []).some(id => id !== sessionId))) {
            confirmedDifferentSession += 1;
          } else priorSaveUnknown += 1;
        }
      } else if (event.type === 'save') {
        for (const singerId of event.singerIds) {
          if (unheard.has(singerId)) {
            unheard.delete(singerId);
            savedUnheard.add(singerId);
          }
        }
        const key = `${event.target}:${event.id}`;
        const savedSessions = priorSaves.get(key) || new Set<string>();
        savedSessions.add(sessionId);
        priorSaves.set(key, savedSessions);
      } else if (event.type === 'share_success') {
        if (event.method === 'shared') shared += 1;
        else copied += 1;
      }
    }
    unheardSingerPlays += unheard.size + savedUnheard.size;
    savedAfterPlay += savedUnheard.size;
  }
  return {
    period: { from: data.events[0]?.at || null, to: data.events.at(-1)?.at || null },
    sessions: sessions.size, sessionsWithoutPlayback,
    firstPlayback: { observedSessions: firstPlaybackCount,
      averageSeconds: firstPlaybackCount ? Math.round(firstPlaybackTotal / firstPlaybackCount) : null },
    comparisons: { eligibleSessions: eligibleComparisons, listenedToTwoCovers },
    discoverySaves: { unheardSingerPlays, savedAfterPlay, missingHistoryPlays },
    savedRevisits: { confirmedDifferentSession, priorSaveUnknown },
    successfulShares: { shared, copied }, droppedSessions: data.droppedSessions,
  };
}

export class LocalMetrics {
  private storage: Pick<Storage, 'getItem' | 'setItem'>;
  private lastActivityAttempt = -Infinity;

  constructor(storage?: Pick<Storage, 'getItem' | 'setItem'>,
    private now: () => number = Date.now,
    private newId: () => string = () => crypto.randomUUID()) {
    this.storage = storage || {
      getItem: key => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    };
  }

  read(): MetricsData {
    const raw = this.storage.getItem(metricsKey);
    return raw === null ? emptyMetrics() : parseMetrics(raw);
  }

  setEnabled(enabled: boolean): void {
    const data = this.read();
    data.enabled = enabled;
    this.storage.setItem(metricsKey, JSON.stringify(data));
    if (enabled) this.record({ type: 'ready' });
  }

  record(input: MetricInput): void {
    try {
      const data = this.read();
      if (!data.enabled) return;
      const at = new Date(this.now()).toISOString();
      const last = data.events.at(-1);
      const sessionId = !last || Date.parse(at) - Date.parse(last.at) >= sessionGapMs
        ? this.newId() : last.sessionId;
      data.events.push({ ...input, at, sessionId } as MetricEvent);
      while (data.events.length > maxEvents) {
        const oldestId = data.events[0].sessionId;
        data.events = data.events.filter(event => event.sessionId !== oldestId);
        data.droppedSessions += 1;
      }
      this.storage.setItem(metricsKey, JSON.stringify(data));
    } catch { /* Metrics must never interrupt browsing or playback. */ }
  }

  recordActivity(): void {
    const now = this.now();
    if (now - this.lastActivityAttempt < 60_000) return;
    this.lastActivityAttempt = now;
    this.record({ type: 'activity' });
  }

  exportJson(): string {
    const data = this.read();
    return JSON.stringify({ summary: summarizeMetrics(data), ...data }, null, 2);
  }

  clear(): void {
    const data = this.read();
    this.storage.setItem(metricsKey, JSON.stringify({ ...emptyMetrics(), enabled: data.enabled }));
  }
}

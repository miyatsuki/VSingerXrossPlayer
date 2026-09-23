import type { AIStats } from '../types';

const axes = ['cool', 'cute', 'energetic', 'surprising', 'emotional'] as const;

export function normalizeAIStats(value: unknown): AIStats | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  if (!axes.every(axis => {
    const axisValue = raw[axis];
    return typeof axisValue === 'number' && Number.isFinite(axisValue)
      && axisValue >= 0 && axisValue <= 100;
  })) {
    return undefined;
  }
  return Object.fromEntries(axes.map(axis => [axis, raw[axis]])) as unknown as AIStats;
}

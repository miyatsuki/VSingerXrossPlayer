export const visibleCategoryCount = 41;

export function categoryWindow(total: number, cursor: number, size = visibleCategoryCount) {
  if (total <= 0) return { start: 0, end: 0 };
  const count = Math.max(1, Math.min(total, size));
  const selected = Math.max(0, Math.min(total - 1, cursor));
  const start = Math.max(0, Math.min(total - count, selected - Math.floor(count / 2)));
  return { start, end: start + count };
}

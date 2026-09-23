import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { categoryWindow, visibleCategoryCount } = await import(
  moduleUrl(new URL('../src/utils/categoryWindow.ts', import.meta.url)));

test('category window keeps the selected item visible without rendering the full catalog', () => {
  assert.deepEqual(categoryWindow(0, 0), { start: 0, end: 0 });
  assert.deepEqual(categoryWindow(3, 2), { start: 0, end: 3 });
  assert.deepEqual(categoryWindow(5000, 0), { start: 0, end: visibleCategoryCount });
  assert.deepEqual(categoryWindow(5000, 2500), { start: 2480, end: 2521 });
  assert.deepEqual(categoryWindow(5000, 4999), { start: 4959, end: 5000 });
  assert.deepEqual(categoryWindow(5000, 9999), { start: 4959, end: 5000 });
});

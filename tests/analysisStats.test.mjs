import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { normalizeAIStats } = await import(moduleUrl('src/domain/analysisStats.ts'));
const valid = { cool: 0, cute: 20, energetic: 40, surprising: 60, emotional: 100 };

test('zero is a real analysis value, while missing or invalid axes hide the radar', () => {
  assert.deepEqual(normalizeAIStats(valid), valid);
  assert.equal(normalizeAIStats({ ...valid, cool: undefined }), undefined);
  assert.equal(normalizeAIStats({ ...valid, cool: '0' }), undefined);
  assert.equal(normalizeAIStats({ ...valid, cool: -1 }), undefined);
  assert.equal(normalizeAIStats({ ...valid, cute: 101 }), undefined);
  assert.equal(normalizeAIStats({ ...valid, energetic: NaN }), undefined);
  assert.equal(normalizeAIStats({ ...valid, surprising: Infinity }), undefined);
  assert.equal(normalizeAIStats(null), undefined);
});

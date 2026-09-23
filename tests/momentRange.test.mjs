import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { validateMomentRange } = await import(moduleUrl(new URL('../src/utils/momentRange.ts', import.meta.url)));

test('moment range checks known duration but permits unverified duration', () => {
  assert.equal(validateMomentRange(0, 12, 120), true);
  assert.equal(validateMomentRange(119, 120, 120), true);
  assert.equal(validateMomentRange(20, 30, 0), false);
  assert.throws(() => validateMomentRange(-1, undefined, 120));
  assert.throws(() => validateMomentRange(12, 12, 120));
  assert.throws(() => validateMomentRange(120, undefined, 120));
  assert.throws(() => validateMomentRange(110, 121, 120));
});

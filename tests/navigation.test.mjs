import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const navigationUrl = moduleUrl(new URL('../src/d3/NavigationController.ts', import.meta.url));
const { NavigationController } = await import(navigationUrl);

test('arrow navigation wraps and keeps the selected row in range', () => {
  let onKeyDown;
  globalThis.window = {
    addEventListener: (_name, listener) => { onKeyDown = listener; },
    removeEventListener: () => {},
  };
  const navigation = new NavigationController([
    { id: 'one', items: [{ id: 'a' }, { id: 'b' }] },
    { id: 'two', items: [{ id: 'c' }] },
  ]);
  const key = value => onKeyDown({ key: value, target: null, preventDefault() {} });
  key('ArrowUp');
  assert.equal(navigation.getCurrentItem().id, 'b');
  key('ArrowRight');
  assert.equal(navigation.getCurrentItem().id, 'c');
  key('ArrowRight');
  assert.equal(navigation.getCurrentItem().id, 'a');
  key('ArrowLeft');
  assert.equal(navigation.getCurrentItem().id, 'c');
  navigation.destroy();
  delete globalThis.window;
});

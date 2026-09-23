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

test('selects a category and video by stable ID', () => {
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const navigation = new NavigationController([
    { id: 'one', items: [{ id: 'a' }] },
    { id: 'two', items: [{ id: 'b' }, { id: 'c' }] },
  ]);
  assert.equal(navigation.select('two', 'c'), true);
  assert.deepEqual(navigation.getState(), { cursorX: 1, cursorY: 1 });
  assert.equal(navigation.select('two', 'missing'), false);
  assert.deepEqual(navigation.getState(), { cursorX: 1, cursorY: 1 });
  navigation.destroy();
  delete globalThis.window;
});

test('arrow keys inside a native dialog do not move the background selection', () => {
  let onKeyDown;
  globalThis.window = {
    addEventListener: (_name, listener) => { onKeyDown = listener; },
    removeEventListener: () => {},
  };
  const navigation = new NavigationController([
    { id: 'one', items: [{ id: 'a' }, { id: 'b' }] },
    { id: 'two', items: [{ id: 'c' }] },
  ]);
  const target = {
    matches: () => false,
    closest: selector => selector.split(',').map(value => value.trim()).includes('dialog') ? {} : null,
  };
  onKeyDown({ key: 'ArrowRight', target, preventDefault() {} });
  onKeyDown({ key: 'ArrowDown', target, preventDefault() {} });
  assert.deepEqual(navigation.getState(), { cursorX: 0, cursorY: 0 });
  navigation.destroy();
  delete globalThis.window;
});

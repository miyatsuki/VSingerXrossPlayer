import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleUrl } from './loadTypeScript.mjs';

const { shareWithCopy } = await import(moduleUrl(new URL('../src/utils/shareLink.ts', import.meta.url)));
const url = 'https://example.com/#/video/aaaaaaaaaaa?t=83';

test('native sharing sends only the intended title and URL', async () => {
  let shared;
  const result = await shareWithCopy(url, 'ラスサビ', data => { shared = data; return Promise.resolve(); },
    () => { throw new Error('copy should not run'); });
  assert.equal(result, 'shared');
  assert.deepEqual(shared, { title: 'ラスサビ', url });
});

test('a private note is shared only after explicit opt-in and never added to the URL', async () => {
  const note = 'ここで声が好き';
  let shared;
  await shareWithCopy(url, 'ラスサビ', data => { shared = data; return Promise.resolve(); },
    async () => {}, undefined, note);
  assert.deepEqual(shared, { title: 'ラスサビ', url, text: note });
  let copied;
  await shareWithCopy(url, 'ラスサビ', undefined, text => { copied = text; return Promise.resolve(); },
    undefined, note);
  assert.equal(copied, `${note}\n${url}`);
  assert.equal(url.includes(note), false);
  const htmlLikeNote = '<img src=x onerror=alert(1)>';
  await shareWithCopy(url, 'ラスサビ', undefined, text => { copied = text; return Promise.resolve(); },
    undefined, htmlLikeNote);
  assert.equal(copied, `${htmlLikeNote}\n${url}`);
  assert.equal(url.includes(htmlLikeNote), false);
});

test('share cancellation does not copy, while unsupported and failed sharing fall back', async () => {
  let copied = 0;
  const copy = text => { assert.equal(text, url); copied += 1; return Promise.resolve(); };
  assert.equal(await shareWithCopy(url, 'song', undefined, copy), 'copied');
  assert.equal(await shareWithCopy(url, 'song', () => Promise.reject(new Error('blocked')), copy), 'copied');
  const cancelled = new Error('cancel');
  cancelled.name = 'AbortError';
  assert.equal(await shareWithCopy(url, 'song', () => Promise.reject(cancelled), copy), 'cancelled');
  assert.equal(copied, 2);
  assert.equal(await shareWithCopy(url, 'song', undefined, () => Promise.reject(new Error('blocked'))), 'manual');
});

test('usage callback records successful sharing or copying only', async () => {
  const methods = [];
  const report = method => methods.push(method);
  await shareWithCopy(url, 'song', async () => {}, async () => {}, report);
  await shareWithCopy(url, 'song', undefined, async () => {}, report);
  await shareWithCopy(url, 'song', undefined, async () => { throw new Error('blocked'); }, report);
  assert.deepEqual(methods, ['shared', 'copied']);
});

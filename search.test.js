import test from 'node:test';
import assert from 'node:assert/strict';
import { searchWithFallback, toResult } from './lib/search.js';

const a = async () => [{ videoId: 'a', title: 'A' }];
const b = async () => [{ videoId: 'b', title: 'B' }];
const broken = async () => { throw new Error('broken'); };

test('uses YouTube.js when it works', async () => {
  assert.equal((await searchWithFallback('x', a, broken)).source, 'youtubejs');
});
test('falls back on error, empty result, and timeout', async () => {
  for (const primary of [broken, async () => [], () => new Promise(() => {})]) {
    assert.equal((await searchWithFallback('x', primary, b, 20)).source, 'data-api');
  }
});
test('fails without a fallback key', async () => {
  await assert.rejects(searchWithFallback('x', broken, undefined));
});
test('reads both result shapes', () => {
  assert.deepEqual(toResult({ video_id: 'v', title: 'T' }), { videoId: 'v', title: 'T' });
  assert.deepEqual(toResult({ content_type: 'VIDEO', content_id: 'w', metadata: { title: 'U' } }), { videoId: 'w', title: 'U' });
  assert.equal(toResult({ content_type: 'PLAYLIST', content_id: 'p', metadata: { title: 'P' } }), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDurationText, searchWithFallback, toResult } from './lib/search.js';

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
  assert.deepEqual(toResult({ video_id: 'v', title: 'T', duration: { seconds: 245 } }), { videoId: 'v', title: 'T', duration: 245 });
  assert.deepEqual(toResult({ content_type: 'VIDEO', content_id: 'w', metadata: { title: 'U' } }), { videoId: 'w', title: 'U' });
  assert.equal(toResult({ content_type: 'PLAYLIST', content_id: 'p', metadata: { title: 'P' } }), null);
});
test('parses duration strings and ISO 8601 durations', () => {
  assert.equal(parseDurationText('4:13'), 253);
  assert.equal(parseDurationText('1:02:10'), 3730);
  assert.equal(parseDurationText('PT4M13S'), 253);
  assert.equal(parseDurationText('PT1H2M10S'), 3730);
  assert.equal(parseDurationText('LIVE'), null);
});

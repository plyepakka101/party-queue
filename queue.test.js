import test from 'node:test';
import assert from 'node:assert/strict';
import { fairOrder, formatHistoryText, formatUpNextTicker, parsePlaylistId, parseVideoId } from './lib/queue.js';

const q = (id, user_id) => ({ id, user_id });

test('fair order alternates users', () => {
  const out = fairOrder([q(1, 'a'), q(2, 'a'), q(3, 'a'), q(4, 'b')]);
  assert.deepEqual(out.map((i) => i.id), [1, 4, 2, 3]);
});
test('the user now playing goes after others', () => {
  assert.deepEqual(fairOrder([q(1, 'a'), q(2, 'b')], 'a').map((i) => i.id), [2, 1]);
});
test('promoted items jump ahead of normal fair order', () => {
  const out = fairOrder([
    { id: 1, user_id: 'a', priority: 0 },
    { id: 2, user_id: 'b', priority: 0 },
    { id: 3, user_id: 'a', priority: 1 },
  ]);
  assert.deepEqual(out.map((i) => i.id), [3, 1, 2]);
});
test('upvotes rank songs higher within the same fair round', () => {
  const out = fairOrder([
    { id: 1, user_id: 'a', upvotes: [] },
    { id: 2, user_id: 'b', upvotes: ['u1', 'u2'] },
    { id: 3, user_id: 'b', upvotes: ['u1', 'u2', 'u3'] },
  ]);
  assert.deepEqual(out.map((i) => i.id), [2, 1, 3]);
});
test('parses youtube links', () => {
  for (const u of ['https://youtu.be/abcdefghijk?si=x', 'https://www.youtube.com/watch?v=abcdefghijk', 'https://youtube.com/shorts/abcdefghijk']) {
    assert.equal(parseVideoId(u), 'abcdefghijk');
  }
  assert.equal(parseVideoId('https://example.com/watch?v=abcdefghijk'), null);
  assert.equal(parseVideoId('เพลงรัก'), null);
});
test('parses youtube playlist links and IDs', () => {
  assert.equal(parsePlaylistId('https://www.youtube.com/playlist?list=PL1234567890abcdef'), 'PL1234567890abcdef');
  assert.equal(parsePlaylistId('https://music.youtube.com/playlist?list=OLAK5uy_abcdefghij'), 'OLAK5uy_abcdefghij');
  assert.equal(parsePlaylistId('PL1234567890abcdef'), 'PL1234567890abcdef');
  assert.equal(parsePlaylistId('https://example.com/playlist?list=PL1234567890'), null);
});
test('formats history text for copy and export', () => {
  const text = formatHistoryText('ABCDE', [
    { title: 'เพลงสอง', nickname: 'บี', video_id: '22222222222' },
    { title: 'เพลงหนึ่ง', nickname: 'เอ', video_id: '11111111111' },
  ]);
  assert.equal(
    text,
    'Party Queue — ห้อง ABCDE (2 เพลง)\n1. เพลงสอง (บี) - https://youtu.be/22222222222\n2. เพลงหนึ่ง (เอ) - https://youtu.be/11111111111',
  );
});
test('formats up-next ticker for up to 3 upcoming songs', () => {
  assert.equal(formatUpNextTicker([]), '');
  assert.equal(
    formatUpNextTicker([
      { title: 'เพลง 1', nickname: 'เอ' },
      { title: 'เพลง 2', nickname: 'บี' },
      { title: 'เพลง 3', nickname: 'ซี' },
      { title: 'เพลง 4', nickname: 'ดี' },
    ]),
    '1. เพลง 1 (เอ)  ·  2. เพลง 2 (บี)  ·  3. เพลง 3 (ซี)',
  );
});

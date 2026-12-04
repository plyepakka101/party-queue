import test from 'node:test';
import assert from 'node:assert/strict';
import { fairOrder, parseVideoId } from './lib/queue.js';

const q = (id, user_id) => ({ id, user_id });

test('fair order alternates users', () => {
  const out = fairOrder([q(1, 'a'), q(2, 'a'), q(3, 'a'), q(4, 'b')]);
  assert.deepEqual(out.map((i) => i.id), [1, 4, 2, 3]);
});
test('the user now playing goes after others', () => {
  assert.deepEqual(fairOrder([q(1, 'a'), q(2, 'b')], 'a').map((i) => i.id), [2, 1]);
});
test('parses youtube links', () => {
  for (const u of ['https://youtu.be/abcdefghijk?si=x', 'https://www.youtube.com/watch?v=abcdefghijk', 'https://youtube.com/shorts/abcdefghijk']) {
    assert.equal(parseVideoId(u), 'abcdefghijk');
  }
  assert.equal(parseVideoId('https://example.com/watch?v=abcdefghijk'), null);
  assert.equal(parseVideoId('เพลงรัก'), null);
});

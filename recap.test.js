import test from 'node:test';
import assert from 'node:assert/strict';
import { computePartyRecap } from './lib/recap.js';
import { formatUpNextTicker } from './lib/queue.js';

test('computes party recap stats and MVP singer excluding Auto-DJ', () => {
  const recap = computePartyRecap(
    'abcde',
    [
      { title: 'เพลง 2', nickname: 'บี', user_id: 'u2' },
      { title: 'เพลง 1', nickname: 'เอ', user_id: 'u1' },
      { title: 'เพลงคลอ', nickname: '🎧 Auto-DJ', user_id: 'auto-dj' },
    ],
    { title: 'เพลง 3', nickname: 'บี', user_id: 'u2' },
  );
  assert.equal(recap.code, 'ABCDE');
  assert.equal(recap.totalSongs, 4);
  assert.equal(recap.uniqueSingers, 2);
  assert.deepEqual(recap.mvp, { nickname: 'บี', count: 2 });
  assert.equal(recap.highlights.length, 4);
});

test('masks song titles in up-next ticker when mystery mode is active', () => {
  assert.equal(
    formatUpNextTicker([{ title: 'ความลับ', nickname: 'บี' }], 3, true),
    '1. ??? เพลงปริศนา (บี)',
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { seekTarget } from './lib/sync.js';

test('second screen seeks only when it drifts', () => {
  assert.equal(seekTarget(null, 0, 0), null);
  assert.equal(seekTarget({ position: 10, playing: true, age: 1 }, 0.5, 11), null);
  assert.equal(seekTarget({ position: 10, playing: true, age: 1 }, 1, 3), 12);
  assert.equal(seekTarget({ position: 10, playing: false, age: 30 }, 5, 20), 10);
});

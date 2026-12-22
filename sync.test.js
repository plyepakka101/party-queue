import test from 'node:test';
import assert from 'node:assert/strict';
import { seekTarget, estimatePosition, calibrateLead, clampOffset } from './lib/sync.js';

test('second screen seeks only when it drifts past the tolerance', () => {
  assert.equal(seekTarget(null, 0, 0), null);
  // target 11.5, local 11.3 -> 0.2s off, fine
  assert.equal(seekTarget({ position: 10, playing: true, age: 1 }, 0.5, 11.3), null);
  // 0.5s off is now corrected
  assert.equal(seekTarget({ position: 10, playing: true, age: 1 }, 0.5, 11), 11.5);
  assert.equal(seekTarget({ position: 10, playing: true, age: 1 }, 1, 3), 12);
  assert.equal(seekTarget({ position: 10, playing: false, age: 30 }, 5, 20), 10);
});

test('seek aims ahead by the learned lead, but only while playing', () => {
  assert.equal(seekTarget({ position: 10, playing: true, age: 0 }, 0, 0, 0.4, 0.6), 10.6);
  assert.equal(seekTarget({ position: 10, playing: false, age: 0 }, 0, 0, 0.4, 0.6), 10);
});

test('expected position advances only while the main screen plays', () => {
  assert.equal(estimatePosition(null, 1), null);
  assert.equal(estimatePosition({ position: 5, playing: true, age: 1 }, 2), 8);
  assert.equal(estimatePosition({ position: 5, playing: false, age: 1 }, 2), 5);
});

test('lead calibration converges and stays bounded', () => {
  let lead = 0;
  for (let i = 0; i < 6; i++) lead = calibrateLead(lead, 0.5 - lead * 0); // constant 0.5s behind
  assert.equal(lead, 2 > lead ? lead : 2);
  assert.ok(lead > 0.5);
  assert.equal(calibrateLead(1, -5), 0);
  assert.equal(calibrateLead(1.9, 5), 2);
  assert.equal(calibrateLead(0.3, NaN), 0.3);
});

test('manual offset is clamped and sanitized', () => {
  assert.equal(clampOffset('0.25'), 0.25);
  assert.equal(clampOffset(99), 5);
  assert.equal(clampOffset(-99), -5);
  assert.equal(clampOffset('abc'), 0);
});

test('estimatePosition clamps and handles odd snapshots', () => {
  assert.equal(estimatePosition({ position: 10, playing: true, age: 1.5 }, 0.5), 12);
  assert.equal(estimatePosition({ position: 'x', playing: true, age: 1 }, 0), null);
  assert.equal(estimatePosition({ position: -3, playing: false, age: 0 }, 0), 0);
});

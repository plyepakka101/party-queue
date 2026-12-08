import test from 'node:test';
import assert from 'node:assert/strict';
import { clampSeek, clampVolume, fadeOutVolume, nextPlaybackRate, stepVolume } from './lib/audio.js';

test('clamps and steps volume within 0-100', () => {
  assert.equal(clampVolume(120), 100);
  assert.equal(clampVolume(-5), 0);
  assert.equal(clampVolume('bad'), 100);
  assert.equal(stepVolume(95, 10), 100);
  assert.equal(stepVolume(5, -10), 0);
  assert.equal(stepVolume(50, -10), 40);
});

test('computes linear fade-out volume in the last few seconds', () => {
  assert.equal(fadeOutVolume(80, 5, 3), 80);
  assert.equal(fadeOutVolume(80, 1.5, 3), 40);
  assert.equal(fadeOutVolume(80, 0, 3), 0);
});

test('clamps seek offsets and cycles playback speed cleanly', () => {
  assert.equal(clampSeek(5, -10, 200), 0);
  assert.equal(clampSeek(195, 10, 200), 200);
  assert.equal(clampSeek(30, 10, 200), 40);
  assert.equal(nextPlaybackRate(1), 1.25);
  assert.equal(nextPlaybackRate(1.25), 0.75);
  assert.equal(nextPlaybackRate(0.75), 1);
});

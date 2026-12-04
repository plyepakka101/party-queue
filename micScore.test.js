import test from 'node:test';
import assert from 'node:assert/strict';
import { computeRms, evaluateKaraokeScore } from './lib/micScore.js';

test('computes normalized RMS amplitude from PCM bytes', () => {
  assert.equal(computeRms(new Uint8Array([128, 128, 128, 128])), 0);
  assert.equal(computeRms(new Uint8Array([255, 0, 255, 0])) > 0.95, true);
  assert.equal(computeRms([]), 0);
});

test('evaluates encouraging karaoke scores and grades', () => {
  assert.equal(evaluateKaraokeScore({ activeSamples: 2, totalSamples: 100 }).score, 0);

  const mid = evaluateKaraokeScore({ activeSamples: 40, totalSamples: 120, energySum: 3.2, peakCount: 4 });
  assert.ok(mid.score >= 70 && mid.score <= 95);

  const top = evaluateKaraokeScore({ activeSamples: 100, totalSamples: 120, energySum: 18, peakCount: 25 });
  assert.equal(top.score, 100);
  assert.equal(top.grade, '🏆 S+');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { SOUND_EFFECTS, getSfx, isValidSfx, playSfx } from './lib/soundboard.js';

test('validates soundboard effect IDs and metadata', () => {
  assert.ok(SOUND_EFFECTS.length >= 5);
  assert.equal(isValidSfx('applause'), true);
  assert.equal(isValidSfx('airhorn'), true);
  assert.equal(isValidSfx('unknown'), false);
  assert.equal(getSfx('drumroll')?.label, 'กลองรัว');
  assert.equal(getSfx('nope'), null);
});

test('playSfx returns false safely outside a browser AudioContext', () => {
  assert.equal(playSfx('applause'), false);
  assert.equal(playSfx('invalid'), false);
});

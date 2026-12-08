import test from 'node:test';
import assert from 'node:assert/strict';
import { mapShortcut } from './lib/shortcuts.js';

test('maps playback, volume, TV, and search shortcuts', () => {
  assert.equal(mapShortcut({ key: ' ', target: { tagName: 'BODY' } }), 'toggle-play');
  assert.equal(mapShortcut({ key: 'k', target: { tagName: 'DIV' } }), 'toggle-play');
  assert.equal(mapShortcut({ key: 'End', target: { tagName: 'BODY' } }), 'next');
  assert.equal(mapShortcut({ key: 'ArrowUp', target: { tagName: 'BODY' } }), 'vol-up');
  assert.equal(mapShortcut({ key: 'ArrowDown', target: { tagName: 'BODY' } }), 'vol-down');
  assert.equal(mapShortcut({ key: 'm', target: { tagName: 'BODY' } }), 'mute');
  assert.equal(mapShortcut({ key: 'f', target: { tagName: 'BODY' } }), 'tv');
  assert.equal(mapShortcut({ key: '0', target: { tagName: 'BODY' } }), 'qr');
  assert.equal(mapShortcut({ key: 'q', target: { tagName: 'BODY' } }), 'qr');
  assert.equal(mapShortcut({ key: 'Escape', target: { tagName: 'BODY' } }), 'close');
  assert.equal(mapShortcut({ key: '/', target: { tagName: 'BODY' } }), 'search');
});

test('ignores shortcuts while typing or holding modifier keys', () => {
  assert.equal(mapShortcut({ key: ' ', target: { tagName: 'INPUT' } }), null);
  assert.equal(mapShortcut({ key: 'm', target: { tagName: 'TEXTAREA' } }), null);
  assert.equal(mapShortcut({ key: 'f', ctrlKey: true, target: { tagName: 'BODY' } }), null);
  assert.equal(mapShortcut({ key: 'k', target: { isContentEditable: true } }), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { pickNewEvents, sanitizeMessage } from './lib/effects.js';

test('sanitizes shoutout messages and enforces length limit', () => {
  assert.equal(sanitizeMessage('  สุขสันต์วันเกิด\n\tเพื่อน!  '), 'สุขสันต์วันเกิด เพื่อน!');
  assert.equal(sanitizeMessage('a'.repeat(120), 80).length, 80);
  assert.equal(sanitizeMessage('   '), '');
});

test('picks only newly arrived events after initial snapshot', () => {
  const init = pickNewEvents([{ id: 3 }, { id: 5 }], null);
  assert.deepEqual(init, { fresh: [], nextLastId: 5 });

  const next = pickNewEvents([{ id: 5 }, { id: 7 }, { id: 6 }], init.nextLastId);
  assert.deepEqual(next.fresh.map((e) => e.id), [6, 7]);
  assert.equal(next.nextLastId, 7);
});

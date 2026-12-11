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

test('tracks reaction combos per person within the window', async () => {
  const { trackCombos } = await import('./lib/effects.js');
  const at = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const evs = [
    { id: 1, kind: 'reaction', nickname: 'บี', created_at: at(0) },
    { id: 2, kind: 'reaction', nickname: 'บี', created_at: at(1) },
    { id: 3, kind: 'reaction', nickname: 'เอ', created_at: at(1) },
    { id: 4, kind: 'message', nickname: 'บี', created_at: at(2) },
    { id: 5, kind: 'reaction', nickname: 'บี', created_at: at(2) },
  ];
  const r = trackCombos(new Map(), evs);
  assert.deepEqual([...r.counts.entries()], [[1, 1], [2, 2], [3, 1], [5, 3]]);
  const later = trackCombos(r.streaks, [{ id: 6, kind: 'reaction', nickname: 'บี', created_at: at(10) }]);
  assert.equal(later.counts.get(6), 1);
});

test('summarizes cheers into stars, top fan and top emoji', async () => {
  const { summarizeCheers, cheerStars } = await import('./lib/effects.js');
  assert.equal(cheerStars(0), 1);
  assert.equal(cheerStars(6), 3);
  assert.equal(cheerStars(40), 5);
  const s = summarizeCheers([
    { kind: 'reaction', nickname: 'บี', content: '🔥' },
    { kind: 'reaction', nickname: 'บี', content: '🔥' },
    { kind: 'reaction', nickname: 'เอ', content: '👏' },
    { kind: 'message', nickname: 'ซี', content: 'hi' },
  ]);
  assert.equal(s.cheers, 3);
  assert.equal(s.stars, 2);
  assert.deepEqual(s.topFan, { nickname: 'บี', count: 2 });
  assert.equal(s.topEmoji, '🔥');
  assert.equal(summarizeCheers([]).topFan, null);
});

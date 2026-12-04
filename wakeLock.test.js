import test from 'node:test';
import assert from 'node:assert/strict';
import { createWakeLockManager } from './lib/useWakeLock.js';

function fakeEnv() {
  let requests = 0;
  let released = 0;
  let visibilityState = 'visible';
  const docListeners = new Map();
  const locks = [];

  const nav = {
    wakeLock: {
      async request(type) {
        assert.equal(type, 'screen');
        requests++;
        const listeners = [];
        const lock = {
          addEventListener(ev, fn) { if (ev === 'release') listeners.push(fn); },
          async release() {
            released++;
            listeners.forEach((fn) => fn());
          },
          simulateSystemRelease() {
            listeners.forEach((fn) => fn());
          },
        };
        locks.push(lock);
        return lock;
      },
    },
  };

  const doc = {
    get visibilityState() { return visibilityState; },
    addEventListener(ev, fn) { docListeners.set(ev, fn); },
    removeEventListener(ev) { docListeners.delete(ev); },
    setVisibility(state) {
      visibilityState = state;
      docListeners.get('visibilitychange')?.();
    },
  };

  return { nav, doc, locks, counts: () => ({ requests, released }) };
}

test('acquires, releases, and re-acquires wake lock on visibility return', async () => {
  const { nav, doc, locks, counts } = fakeEnv();
  const states = [];
  const m = createWakeLockManager(nav, doc);
  assert.equal(m.supported(), true);

  const unsub = m.subscribe((active) => states.push(active));
  assert.equal(await m.setWanted(true), true);
  assert.equal(counts().requests, 1);
  assert.equal(states.at(-1), true);

  // browser releases wake lock when tab goes hidden, then restores on visible
  doc.setVisibility('hidden');
  locks[0].simulateSystemRelease();
  assert.equal(states.at(-1), false);

  doc.setVisibility('visible');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(counts().requests, 2);
  assert.equal(states.at(-1), true);

  // manual disable releases cleanly
  await m.setWanted(false);
  assert.equal(counts().released, 1);
  assert.equal(states.at(-1), false);
  unsub();
});

test('handles unsupported browsers safely', async () => {
  const m = createWakeLockManager({}, {});
  assert.equal(m.supported(), false);
  assert.equal(await m.setWanted(true), false);
});

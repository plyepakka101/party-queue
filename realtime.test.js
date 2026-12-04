import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FAST_POLL_MS,
  GUEST_POLL_MS,
  LIVE_SAFETY_POLL_MS,
  broadcastRoomUpdate,
  getPollIntervalMs,
  roomChannelName,
} from './lib/realtime.js';

test('computes channel name and polling fallback intervals', () => {
  assert.equal(roomChannelName('abcde'), 'room:ABCDE');
  assert.equal(getPollIntervalMs({ live: true, fast: true }), LIVE_SAFETY_POLL_MS);
  assert.equal(getPollIntervalMs({ live: false, fast: true }), FAST_POLL_MS);
  assert.equal(getPollIntervalMs({ live: false, fast: false }), GUEST_POLL_MS);
});

test('broadcasts room updates via Supabase Realtime REST API when configured', async () => {
  let called = null;
  const fakeFetch = async (url, init) => {
    called = { url, init, body: JSON.parse(init.body) };
    return { ok: true };
  };
  const ok = await broadcastRoomUpdate(
    'abcde',
    { action: 'add' },
    { SUPABASE_URL: 'https://demo.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'srv-key' },
    fakeFetch,
  );
  assert.equal(ok, true);
  assert.equal(called.url, 'https://demo.supabase.co/realtime/v1/api/broadcast');
  assert.equal(called.body.messages[0].topic, 'room:ABCDE');
  assert.equal(called.body.messages[0].event, 'update');
  assert.equal(called.body.messages[0].payload.action, 'add');
});

test('skips broadcast cleanly when env is missing', async () => {
  assert.equal(await broadcastRoomUpdate('abcde', {}, {}, () => { throw new Error('should not call'); }), false);
});

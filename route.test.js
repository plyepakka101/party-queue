import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const fake = `
const t = globalThis.tables = { rooms: [], queue_items: [], skip_votes: [], room_events: [], songs: [], user_songs: [] };
let id = 0;
export const check = (r) => r.data;
export const db = () => ({ from(name) {
  const filters = []; let op = 'select', value, single = false;
  const q = {
    select: () => q,
    eq: (k, v) => (filters.push((r) => r[k] === v), q),
    neq: (k, v) => (filters.push((r) => r[k] !== v), q),
    maybeSingle: () => (single = true, q),
    insert: (v) => (op = 'insert', value = v, q),
    update: (v) => (op = 'update', value = v, q),
    upsert: (v) => (op = 'upsert', value = v, q),
    delete: () => (op = 'delete', q),
    then(done) {
      let rows = t[name].filter((r) => filters.every((f) => f(r)));
      if (op === 'insert') t[name].push({ id: ++id, status: 'queued', ...value });
      if (op === 'update') rows.forEach((r) => Object.assign(r, value));
      if (op === 'upsert' && !t[name].some((r) => r.item_id === value.item_id && r.user_id === value.user_id)) t[name].push(value);
      if (op === 'delete') t[name] = t[name].filter((r) => !filters.every((f) => f(r)));
      done({ data: single ? rows[0] ?? null : rows.map((r) => ({ ...r })) });
    },
  };
  return q;
} });`;

registerHooks({
  load: (url, context, next) =>
    url.endsWith('/lib/db.js') ? { format: 'module', source: fake, shortCircuit: true } : next(url, context),
});
const { GET, POST } = await import('./app/api/rooms/[code]/route.js');

const params = Promise.resolve({ code: 'ABCDE' });
const post = (body) => POST({ json: async () => body }, { params });
const get = async () => (await GET(null, { params })).json();
let vidSeq = 0;
const nextVid = () => `vid${String(++vidSeq).padStart(8, '0')}`;
const add = (userId, videoId = nextVid()) => post({ action: 'add', videoId, title: 'T', userId });

test('per-user limit and vote skip', async () => {
  globalThis.tables.rooms.push({ code: 'ABCDE', host_token: 'h', max_per_user: 2, skip_votes: 2 });
  assert.equal((await add('a')).status, 200);
  assert.equal((await add('a')).status, 200);
  assert.equal((await add('a')).status, 400);
  assert.equal((await add('b')).status, 200);

  await post({ action: 'next', hostToken: 'h', currentId: null });
  const first = (await get()).playing;
  assert.equal((await add('a')).status, 200); // the playing song does not count

  const vote = (userId, currentId = first.id) => post({ action: 'vote', userId, currentId });
  await vote('b');
  await vote('b');
  assert.equal((await get()).voters.length, 1); // one vote per person
  await vote('c', 999);
  assert.equal((await get()).voters.length, 1); // stale vote ignored
  await vote('c');
  assert.equal((await get()).playing, null);

  assert.equal((await post({ action: 'settings', maxPerUser: 0, skipVotes: 5 })).status, 403);
  await post({ action: 'settings', hostToken: 'h', maxPerUser: 99, skipVotes: 0 });
  assert.deepEqual((await get()).settings, { maxPerUser: 10, skipVotes: 1, maxDuration: 0, intermission: 0, autoDj: false, requireApproval: false, hasPin: false, mysteryMode: false, libraryMode: 'shared', locked: false, theme: 'default' });
});

test('remote control needs the owner token and counts each command', async () => {
  Object.assign(globalThis.tables.rooms[0], { command: null, command_seq: 0 });
  assert.equal((await post({ action: 'control', command: 'pause' })).status, 403);
  assert.equal((await post({ action: 'control', command: 'boom', hostToken: 'h' })).status, 400);
  await post({ action: 'control', command: 'pause', hostToken: 'h' });
  await post({ action: 'control', command: 'vol-down', hostToken: 'h' });
  assert.deepEqual((await get()).control, { seq: 2, name: 'vol-down' });
  await post({ action: 'control', command: 'vol-up', hostToken: 'h' });
  await post({ action: 'control', command: 'mute', hostToken: 'h' });
  await post({ action: 'control', command: 'seek-fwd', hostToken: 'h' });
  await post({ action: 'control', command: 'rate-cycle', hostToken: 'h' });
  assert.deepEqual((await get()).control, { seq: 6, name: 'rate-cycle' });
});

test('only the owner can report position, and only for the current song', async () => {
  await add('z');
  await post({ action: 'next', hostToken: 'h', currentId: (await get()).playing?.id ?? null });
  const id = (await get()).playing.id;
  assert.equal((await post({ action: 'sync', currentId: id, position: 5 })).status, 403);
  await post({ action: 'sync', hostToken: 'h', currentId: id + 99, position: 5, playing: true });
  assert.equal((await get()).sync, null);
  await post({ action: 'sync', hostToken: 'h', currentId: id, position: 5, playing: true });
  const { sync } = await get();
  assert.equal(sync.position, 5);
  assert.ok(sync.age >= 0 && sync.age < 2);
});

test('returns played songs in history newest first', async () => {
  const current = (await get()).playing;
  await post({ action: 'next', hostToken: 'h', currentId: current?.id ?? null });
  const { history } = await get();
  assert.ok(history.length >= 2);
  assert.equal(history[0].id, current.id);
  assert.ok(history[0].id > history[1].id);
});

test('enforces max song duration setting when configured', async () => {
  await post({ action: 'settings', hostToken: 'h', maxPerUser: 10, skipVotes: 2, maxDuration: 300 });
  assert.equal((await get()).settings.maxDuration, 300);
  assert.equal((await post({ action: 'add', videoId: 'abcdefghijk', title: 'Long Mix', duration: 600, userId: 'u1' })).status, 400);
  assert.equal((await post({ action: 'add', videoId: 'abcdefghijk', title: 'Short Song', duration: 240, userId: 'u1' })).status, 200);
});

test('locks queue for guests and clears queued items for owner', async () => {
  await post({ action: 'settings', hostToken: 'h', maxPerUser: 10, skipVotes: 2, maxDuration: 0, locked: true });
  assert.equal((await get()).settings.locked, true);
  assert.equal((await add('guest1')).status, 403);
  assert.equal((await post({ action: 'add', videoId: 'abcdefghijk', title: 'Host Song', userId: 'host', hostToken: 'h' })).status, 200);
  assert.ok((await get()).queue.length >= 1);

  assert.equal((await post({ action: 'clear' })).status, 403);
  assert.equal((await post({ action: 'clear', hostToken: 'h' })).status, 200);
  assert.equal((await get()).queue.length, 0);
});

test('stores valid emoji reactions and shoutout messages in room events', async () => {
  assert.equal((await post({ action: 'react', emoji: '💩', nickname: 'A' })).status, 400);
  assert.equal((await post({ action: 'react', emoji: '🔥', nickname: 'A' })).status, 200);
  assert.equal((await post({ action: 'shout', text: '   ', nickname: 'A' })).status, 400);
  assert.equal((await post({ action: 'shout', text: 'ร้องเพราะมาก!', nickname: 'B' })).status, 200);
  assert.equal((await post({ action: 'sfx', sfx: 'invalid', nickname: 'A' })).status, 400);
  assert.equal((await post({ action: 'sfx', sfx: 'applause', nickname: 'C' })).status, 200);
  const { events } = await get();
  assert.equal(events.length, 3);
  assert.equal(events[0].kind, 'reaction');
  assert.equal(events[0].content, '🔥');
  assert.equal(events[1].kind, 'message');
  assert.equal(events[1].content, 'ร้องเพราะมาก!');
  assert.equal(events[2].kind, 'sfx');
  assert.equal(events[2].content, 'applause');
});

test('supports promote (Play Next), ban/unban guest, and room themes', async () => {
  await post({ action: 'settings', hostToken: 'h', maxPerUser: 10, skipVotes: 2, maxDuration: 0, locked: false, theme: 'cyberpunk' });
  assert.equal((await get()).settings.theme, 'cyberpunk');

  await add('u1');
  await add('u2');
  const before = (await get()).queue;
  const secondId = before[1].id;
  await post({ action: 'promote', id: secondId, hostToken: 'h' });
  assert.equal((await get()).queue[0].id, secondId);

  // banning u2 removes their queued items and blocks new adds
  await post({ action: 'ban', userId: 'u2', hostToken: 'h' });
  assert.equal((await get()).queue.some((i) => i.user_id === 'u2'), false);
  assert.equal((await add('u2')).status, 403);

  // unbanning restores access
  await post({ action: 'unban', userId: 'u2', hostToken: 'h' });
  assert.equal((await add('u2')).status, 200);
  // songs added to rooms are automatically stored in the shared song library
  assert.ok(globalThis.tables.songs.some((s) => s.play_count >= 1));
});

test('supports intermission setting and pauseNext between songs', async () => {
  await post({ action: 'settings', hostToken: 'h', maxPerUser: 10, skipVotes: 2, intermission: 5 });
  assert.equal((await get()).settings.intermission, 5);
  await add('m1');
  await add('m2');
  await post({ action: 'next', hostToken: 'h', currentId: (await get()).playing?.id ?? null });
  const nowPlaying = (await get()).playing;
  assert.ok(nowPlaying);

  // pauseNext finishes the current song without auto-starting the next queued song
  await post({ action: 'next', hostToken: 'h', currentId: nowPlaying.id, pauseNext: true });
  const pausedState = await get();
  assert.equal(pausedState.playing, null);
  assert.ok(pausedState.queue.length >= 1);
});

test('Auto-DJ picks from shared library when queue is empty', async () => {
  await post({ action: 'clear', hostToken: 'h' });
  await post({ action: 'settings', hostToken: 'h', maxPerUser: 10, skipVotes: 2, intermission: 0, autoDj: true });
  assert.equal((await get()).settings.autoDj, true);

  await post({ action: 'next', hostToken: 'h', currentId: (await get()).playing?.id ?? null });
  const st = await get();
  assert.ok(st.playing);
  assert.equal(st.playing.user_id, 'auto-dj');
});

test('prevents duplicate queued songs and converts duplicate add into upvote', async () => {
  await post({ action: 'clear', hostToken: 'h' });
  const dupVid = 'dup12345678';
  assert.equal((await add('u1', dupVid)).status, 200);
  const res = await add('u2', dupVid);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.upvoted, true);

  const q = (await get()).queue;
  assert.equal(q.length, 1);
  assert.deepEqual(q[0].upvotes, ['u2']);

  // toggling upvote removes u2's vote
  await post({ action: 'upvote', id: q[0].id, userId: 'u2' });
  assert.deepEqual((await get()).queue[0].upvotes, []);
});

test('Host Approval Mode holds guest requests in pending until approved or rejected', async () => {
  await post({ action: 'clear', hostToken: 'h' });
  await post({ action: 'settings', hostToken: 'h', maxPerUser: 10, skipVotes: 2, requireApproval: true });
  assert.equal((await get()).settings.requireApproval, true);

  const r1 = await add('guestA', 'pend1111111');
  assert.equal((await r1.json()).pending, true);
  const r2 = await add('guestB', 'pend2222222');
  assert.equal((await r2.json()).pending, true);
  assert.equal((await get()).queue.length, 0);
  assert.equal((await get()).pending.length, 2);

  // owner bypasses approval
  await post({ action: 'add', videoId: 'ownr3333333', title: 'Owner Song', userId: 'host', hostToken: 'h' });
  assert.equal((await get()).queue.length, 1);

  const [firstPending, secondPending] = (await get()).pending;
  await post({ action: 'approve', id: firstPending.id, hostToken: 'h' });
  await post({ action: 'reject', id: secondPending.id, hostToken: 'h' });
  const after = await get();
  assert.equal(after.pending.length, 0);
  assert.equal(after.queue.length, 2);
});

test('toggleable 4-digit Room PIN protects guest actions without leaking PIN', async () => {
  await post({ action: 'settings', hostToken: 'h', maxPerUser: 10, skipVotes: 2, requireApproval: false, roomPin: '12' });
  assert.equal((await get()).settings.hasPin, false); // rejects invalid non-4-digit PIN

  await post({ action: 'settings', hostToken: 'h', maxPerUser: 10, skipVotes: 2, requireApproval: false, roomPin: '4321' });
  const st = await get();
  assert.equal(st.settings.hasPin, true);
  assert.equal('roomPin' in st.settings, false);

  assert.equal((await add('guestPin', 'pin11111111')).status, 401);
  assert.equal((await post({ action: 'verify-pin', pin: '0000' })).status, 401);
  assert.equal((await post({ action: 'verify-pin', pin: '4321' })).status, 200);
  assert.equal((await post({ action: 'add', videoId: 'pin11111111', title: 'T', userId: 'guestPin', pin: '4321' })).status, 200);

  // owner disables PIN
  await post({ action: 'settings', hostToken: 'h', maxPerUser: 10, skipVotes: 2, roomPin: null });
  assert.equal((await get()).settings.hasPin, false);
  assert.equal((await add('guestNoPin', 'pin22222222')).status, 200);
});

test('imports YouTube playlist batch into queue or library for owner', async () => {
  await post({ action: 'clear', hostToken: 'h' });
  const items = [
    { videoId: 'imp11111111', title: 'Playlist Song 1', duration: 200 },
    { videoId: 'imp22222222', title: 'Playlist Song 2', duration: 210 },
    { videoId: 'imp11111111', title: 'Duplicate in same batch', duration: 200 },
  ];
  assert.equal((await post({ action: 'import', items })).status, 403);

  const res = await post({ action: 'import', hostToken: 'h', mode: 'queue', items });
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.added, 2);
  assert.equal(data.skipped, 1);
  assert.equal((await get()).queue.length, 2);

  // library-only mode records songs without adding to queue
  const libRes = await post({
    action: 'import',
    hostToken: 'h',
    mode: 'library',
    items: [{ videoId: 'lib33333333', title: 'Library Only', duration: 190 }],
  });
  assert.equal((await libRes.json()).added, 1);
  assert.equal((await get()).queue.length, 2);
  assert.ok(globalThis.tables.songs.some((s) => s.video_id === 'lib33333333'));
});

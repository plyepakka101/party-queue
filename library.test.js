import test from 'node:test';
import assert from 'node:assert/strict';
import { filterLibrarySongs, pickAutoDjSong, queryLibrarySongs, recordSong } from './lib/library.js';

function fakeClient(initial = []) {
  const rows = initial.map((r) => ({ ...r }));
  return {
    rows,
    from() {
      let filterVal = null;
      let op = 'select';
      let payload = null;
      let single = false;
      const q = {
        select: () => q,
        eq: (_k, v) => { filterVal = v; return q; },
        maybeSingle: () => { single = true; return q; },
        insert: (v) => { op = 'insert'; payload = v; return q; },
        update: (v) => { op = 'update'; payload = v; return q; },
        then(done) {
          const matched = filterVal ? rows.filter((r) => r.video_id === filterVal) : rows;
          if (op === 'insert') rows.push({ ...payload });
          if (op === 'update') matched.forEach((r) => Object.assign(r, payload));
          done({ data: single ? matched[0] ?? null : matched.map((r) => ({ ...r })) });
        },
      };
      return q;
    },
  };
}

test('filters library songs by multi-word query and sorts by play count', () => {
  const out = filterLibrarySongs([
    { video_id: 'a', title: 'Bodyslam - แสงสุดท้าย คาราโอเกะ', play_count: 2, duration: 260 },
    { video_id: 'b', title: 'Bodyslam - งมงาย คาราโอเกะ', play_count: 9, duration: 240 },
    { video_id: 'c', title: 'COCKTAIL - คู่ชีวิต', play_count: 15 },
  ], 'bodyslam คาราโอเกะ');

  assert.deepEqual(out.map((i) => i.videoId), ['b', 'a']);
  assert.equal(out[0].fromLibrary, true);
  assert.equal(out[0].playCount, 9);
});

test('records new songs and increments play_count on repeats', async () => {
  const client = fakeClient();
  await recordSong(client, { videoId: '11111111111', title: 'เพลงแรก', duration: 210 });
  await recordSong(client, { videoId: '11111111111', title: 'เพลงแรก', duration: 0 });
  assert.equal(client.rows.length, 1);
  assert.equal(client.rows[0].play_count, 2);
  assert.equal(client.rows[0].duration, 210);

  const found = await queryLibrarySongs(client, 'เพลง');
  assert.equal(found.length, 1);
  assert.equal(found[0].videoId, '11111111111');
});

test('picks Auto-DJ song avoiding recent repeats and respecting maxDuration', () => {
  const rows = [
    { video_id: 'v1', title: 'Song 1', duration: 200 },
    { video_id: 'v2', title: 'Song 2', duration: 240 },
    { video_id: 'v3', title: 'Long Mix', duration: 900 },
  ];
  const pick1 = pickAutoDjSong(rows, ['v1'], 300, () => 0);
  assert.equal(pick1.videoId, 'v2');

  // falls back when all valid songs were played recently
  const pick2 = pickAutoDjSong(rows, ['v1', 'v2'], 300, () => 0);
  assert.equal(pick2.videoId, 'v1');
  assert.equal(pickAutoDjSong([], [], 0), null);
});

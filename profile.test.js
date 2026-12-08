import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteUserPlaylist,
  generateProfileCode,
  loadUserProfile,
  normalizeLibraryMode,
  normalizeProfileCode,
  queryScopedLibrary,
  recordUserSong,
  sanitizePlaylistName,
  toggleUserFavorite,
  toggleUserPlaylistSong,
} from './lib/profile.js';

function fakeClient() {
  const tables = { songs: [], user_songs: [], queue_items: [] };
  return {
    tables,
    from(name) {
      const filters = [];
      let op = 'select';
      let payload = null;
      let single = false;
      const q = {
        select: () => q,
        eq: (k, v) => { filters.push((r) => r[k] === v); return q; },
        maybeSingle: () => { single = true; return q; },
        insert: (v) => { op = 'insert'; payload = v; return q; },
        update: (v) => { op = 'update'; payload = v; return q; },
        then(done) {
          const rows = tables[name].filter((r) => filters.every((f) => f(r)));
          if (op === 'insert') tables[name].push({ ...payload });
          if (op === 'update') rows.forEach((r) => Object.assign(r, payload));
          done({ data: single ? rows[0] ?? null : rows.map((r) => ({ ...r })) });
        },
      };
      return q;
    },
  };
}

test('generates and normalizes profile sync codes and library modes', () => {
  const code = generateProfileCode();
  assert.equal(code.length, 6);
  assert.equal(normalizeProfileCode(' ab-12cd '), 'AB12CD');
  assert.equal(normalizeProfileCode('a1'), null);
  assert.equal(normalizeLibraryMode('profile'), 'profile');
  assert.equal(normalizeLibraryMode('room'), 'room');
  assert.equal(normalizeLibraryMode('other'), 'shared');
});

test('syncs user favorites and personal songs across devices via profile_id', async () => {
  const client = fakeClient();
  await recordUserSong(client, { profileId: 'USER01', videoId: '11111111111', title: 'เพลงของฉัน', duration: 220 });
  await toggleUserFavorite(client, { profileId: 'USER01', videoId: '11111111111', title: 'เพลงของฉัน' });
  await recordUserSong(client, { profileId: 'USER02', videoId: '22222222222', title: 'เพลงคนอื่น', duration: 200 });

  const p1 = await loadUserProfile(client, 'USER01');
  assert.equal(p1.songs.length, 1);
  assert.equal(p1.favorites.length, 1);
  assert.equal(p1.favorites[0].videoId, '11111111111');

  // toggling again removes favorite while keeping song in personal history
  await toggleUserFavorite(client, { profileId: 'USER01', videoId: '11111111111', title: 'เพลงของฉัน' });
  const p1After = await loadUserProfile(client, 'USER01');
  assert.equal(p1After.favorites.length, 0);
  assert.equal(p1After.songs.length, 1);
});

test('isolates library results by shared, profile, and room modes', async () => {
  const client = fakeClient();
  client.tables.songs.push({ video_id: 'shared11111', title: 'Shared Song', play_count: 5 });
  client.tables.user_songs.push({ profile_id: 'HOST01', video_id: 'prof2222222', title: 'Profile Song', play_count: 3 });
  client.tables.queue_items.push({ room_code: 'RM001', video_id: 'room3333333', title: 'Room Only Song' });

  const shared = await queryScopedLibrary(client, { mode: 'shared' });
  assert.deepEqual(shared.map((s) => s.videoId), ['shared11111']);

  const profile = await queryScopedLibrary(client, { mode: 'profile', profileId: 'HOST01' });
  assert.deepEqual(profile.map((s) => s.videoId), ['prof2222222']);

  const room = await queryScopedLibrary(client, { mode: 'room', roomCode: 'RM001' });
  assert.deepEqual(room.map((s) => s.videoId), ['room3333333']);

  const emptyRoom = await queryScopedLibrary(client, { mode: 'room', roomCode: 'NEW99' });
  assert.deepEqual(emptyRoom, []);
});

test('manages multiple named playlists synced per user profile', async () => {
  const client = fakeClient();
  assert.equal(sanitizePlaylistName('  ร็อก  มันส์ๆ  '), 'ร็อก มันส์ๆ');

  await toggleUserPlaylistSong(client, {
    profileId: 'USER01',
    videoId: 'rock1111111',
    title: 'แสงสุดท้าย',
    playlist: 'ร็อกมันส์ๆ',
  });
  await toggleUserPlaylistSong(client, {
    profileId: 'USER01',
    videoId: 'rock1111111',
    title: 'แสงสุดท้าย',
    playlist: 'เพลงฮิต',
  });

  const p = await loadUserProfile(client, 'USER01');
  assert.equal(p.playlists.length, 2);
  assert.equal(p.playlists.find((x) => x.name === 'ร็อกมันส์ๆ').songs.length, 1);

  await deleteUserPlaylist(client, { profileId: 'USER01', playlist: 'ร็อกมันส์ๆ' });
  const after = await loadUserProfile(client, 'USER01');
  assert.equal(after.playlists.length, 1);
  assert.equal(after.playlists[0].name, 'เพลงฮิต');
});

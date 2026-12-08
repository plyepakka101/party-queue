import { filterLibrarySongs } from './library.js';

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const LIBRARY_MODES = [
  { id: 'shared', label: '🌐 คลังเพลงรวมทั้งหมด (ประหยัด API สูงสุด)' },
  { id: 'profile', label: '👤 คลังส่วนตัวของเจ้าของห้อง (ตามไปด้วยทุกเครื่อง)' },
  { id: 'room', label: '🆕 เริ่มใหม่แบบคลังว่าง (แยกเฉพาะห้องนี้)' },
];

export function normalizeLibraryMode(mode) {
  return ['shared', 'profile', 'room'].includes(mode) ? mode : 'shared';
}

export function generateProfileCode(len = 6) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CHARS[Math.floor(Math.random() * CHARS.length)];
  }
  return out;
}

export function normalizeProfileCode(input) {
  const clean = String(input ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.length >= 4 && clean.length <= 16 ? clean : null;
}

export function sanitizePlaylistName(input) {
  return String(input ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
}

export async function recordUserSong(client, { profileId, videoId, title, duration, isFavorite }) {
  const pid = normalizeProfileCode(profileId);
  if (!client || !pid || !videoId || !title) return false;
  try {
    const existingRes = await client
      .from('user_songs')
      .select()
      .eq('profile_id', pid)
      .eq('video_id', videoId)
      .maybeSingle();
    const existing = existingRes?.data ?? null;
    const dur = Number(duration) > 0 ? Math.trunc(Number(duration)) : existing?.duration ?? null;
    if (existing) {
      await client
        .from('user_songs')
        .update({
          title: String(title).slice(0, 200),
          duration: dur,
          is_favorite: isFavorite === undefined ? Boolean(existing.is_favorite) : Boolean(isFavorite),
          play_count: (Number(existing.play_count) || 1) + (isFavorite === undefined ? 1 : 0),
          updated_at: new Date().toISOString(),
        })
        .eq('profile_id', pid)
        .eq('video_id', videoId);
    } else {
      await client.from('user_songs').insert({
        profile_id: pid,
        video_id: videoId,
        title: String(title).slice(0, 200),
        duration: dur,
        is_favorite: Boolean(isFavorite),
        play_count: 1,
        updated_at: new Date().toISOString(),
      });
    }
    return true;
  } catch {
    return false;
  }
}

export async function toggleUserFavorite(client, { profileId, videoId, title, duration }) {
  const pid = normalizeProfileCode(profileId);
  if (!client || !pid || !videoId) return { ok: false };
  try {
    const existingRes = await client
      .from('user_songs')
      .select()
      .eq('profile_id', pid)
      .eq('video_id', videoId)
      .maybeSingle();
    const existing = existingRes?.data ?? null;
    const nextFav = !existing?.is_favorite;
    await recordUserSong(client, {
      profileId: pid,
      videoId,
      title: title || existing?.title || 'เพลง',
      duration,
      isFavorite: nextFav,
    });
    return { ok: true, isFavorite: nextFav };
  } catch {
    return { ok: false };
  }
}

export async function loadUserProfile(client, profileId) {
  const pid = normalizeProfileCode(profileId);
  if (!client || !pid) return { profileId: pid, favorites: [], songs: [], playlists: [] };
  try {
    const res = await client.from('user_songs').select().eq('profile_id', pid);
    const rows = Array.isArray(res?.data) ? res.data : [];
    const sorted = [...rows].sort((a, b) => (Number(b.play_count) || 0) - (Number(a.play_count) || 0));
    const favorites = sorted
      .filter((r) => r.is_favorite)
      .map((r) => ({
        videoId: r.video_id,
        title: r.title,
        playlists: Array.isArray(r.playlists) ? r.playlists : [],
        ...(Number(r.duration) > 0 ? { duration: Number(r.duration) } : {}),
      }));
    const songs = filterLibrarySongs(sorted, '', 100);
    const plMap = new Map();
    for (const r of sorted) {
      const lists = Array.isArray(r.playlists) ? r.playlists : [];
      for (const name of lists) {
        if (!name) continue;
        if (!plMap.has(name)) plMap.set(name, []);
        plMap.get(name).push({
          videoId: r.video_id,
          title: r.title,
          ...(Number(r.duration) > 0 ? { duration: Number(r.duration) } : {}),
        });
      }
    }
    const playlists = Array.from(plMap.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'th'))
      .map(([name, items]) => ({ name, songs: items }));
    return { profileId: pid, favorites, songs, playlists };
  } catch {
    return { profileId: pid, favorites: [], songs: [], playlists: [] };
  }
}

export async function toggleUserPlaylistSong(client, { profileId, videoId, title, duration, playlist }) {
  const pid = normalizeProfileCode(profileId);
  const name = sanitizePlaylistName(playlist);
  if (!client || !pid || !videoId || !name) return { ok: false };
  try {
    const existingRes = await client
      .from('user_songs')
      .select()
      .eq('profile_id', pid)
      .eq('video_id', videoId)
      .maybeSingle();
    const existing = existingRes?.data ?? null;
    const cur = Array.isArray(existing?.playlists) ? existing.playlists : [];
    const has = cur.includes(name);
    const nextLists = has ? cur.filter((p) => p !== name) : [...cur, name];
    if (existing) {
      await client
        .from('user_songs')
        .update({ playlists: nextLists, updated_at: new Date().toISOString() })
        .eq('profile_id', pid)
        .eq('video_id', videoId);
    } else {
      await client.from('user_songs').insert({
        profile_id: pid,
        video_id: videoId,
        title: String(title || 'เพลง').slice(0, 200),
        duration: Number(duration) > 0 ? Math.trunc(Number(duration)) : null,
        is_favorite: true,
        playlists: nextLists,
        play_count: 1,
        updated_at: new Date().toISOString(),
      });
    }
    return { ok: true, added: !has };
  } catch {
    return { ok: false };
  }
}

export async function deleteUserPlaylist(client, { profileId, playlist }) {
  const pid = normalizeProfileCode(profileId);
  const name = sanitizePlaylistName(playlist);
  if (!client || !pid || !name) return false;
  try {
    const res = await client.from('user_songs').select().eq('profile_id', pid);
    for (const r of res?.data ?? []) {
      const cur = Array.isArray(r.playlists) ? r.playlists : [];
      if (cur.includes(name)) {
        await client
          .from('user_songs')
          .update({ playlists: cur.filter((p) => p !== name) })
          .eq('profile_id', pid)
          .eq('video_id', r.video_id);
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function dedupeRoomQueueToSongs(queueRows) {
  const map = new Map();
  for (const r of Array.isArray(queueRows) ? queueRows : []) {
    if (!r?.video_id || !r?.title) continue;
    const prev = map.get(r.video_id);
    if (prev) prev.play_count += 1;
    else map.set(r.video_id, { video_id: r.video_id, title: r.title, play_count: 1 });
  }
  return Array.from(map.values());
}

export async function queryScopedLibrary(client, { mode = 'shared', roomCode = '', profileId = '', query = '', limit = 12 } = {}) {
  if (!client) return [];
  const cleanMode = normalizeLibraryMode(mode);
  try {
    if (cleanMode === 'room') {
      if (!roomCode) return [];
      const res = await client.from('queue_items').select().eq('room_code', String(roomCode).toUpperCase());
      return filterLibrarySongs(dedupeRoomQueueToSongs(res?.data ?? []), query, limit);
    }
    if (cleanMode === 'profile') {
      const pid = normalizeProfileCode(profileId);
      if (!pid) return [];
      const res = await client.from('user_songs').select().eq('profile_id', pid);
      return filterLibrarySongs(res?.data ?? [], query, limit);
    }
    const res = await client.from('songs').select();
    return filterLibrarySongs(res?.data ?? [], query, limit);
  } catch {
    return [];
  }
}

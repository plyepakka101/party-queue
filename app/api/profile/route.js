import { db } from '../../../lib/db.js';
import {
  deleteUserPlaylist,
  loadUserProfile,
  normalizeProfileCode,
  recordUserSong,
  sanitizePlaylistName,
  toggleUserFavorite,
  toggleUserPlaylistSong,
} from '../../../lib/profile.js';
import { parseVideoId } from '../../../lib/queue.js';

export async function GET(req) {
  const id = normalizeProfileCode(new URL(req.url).searchParams.get('id'));
  if (!id) return Response.json({ error: 'รหัสโปรไฟล์ไม่ถูกต้อง' }, { status: 400 });
  const data = await loadUserProfile(db(), id);
  return Response.json(data);
}

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const profileId = normalizeProfileCode(body.profileId);
  if (!profileId) return Response.json({ error: 'รหัสโปรไฟล์ไม่ถูกต้อง' }, { status: 400 });

  if (body.action === 'favorite') {
    const videoId = parseVideoId(`https://youtu.be/${body.videoId}`);
    if (!videoId) return Response.json({ error: 'วิดีโอไม่ถูกต้อง' }, { status: 400 });
    await toggleUserFavorite(db(), {
      profileId,
      videoId,
      title: String(body.title ?? '').slice(0, 200),
      duration: body.duration,
    });
    return Response.json(await loadUserProfile(db(), profileId));
  }

  if (body.action === 'playlist-toggle') {
    const videoId = parseVideoId(`https://youtu.be/${body.videoId}`);
    const playlist = sanitizePlaylistName(body.playlist);
    if (!videoId || !playlist) return Response.json({ error: 'ข้อมูลเพลย์ลิสต์ไม่ถูกต้อง' }, { status: 400 });
    await toggleUserPlaylistSong(db(), {
      profileId,
      videoId,
      title: String(body.title ?? '').slice(0, 200),
      duration: body.duration,
      playlist,
    });
    return Response.json(await loadUserProfile(db(), profileId));
  }

  if (body.action === 'playlist-delete') {
    const playlist = sanitizePlaylistName(body.playlist);
    if (!playlist) return Response.json({ error: 'ชื่อเพลย์ลิสต์ไม่ถูกต้อง' }, { status: 400 });
    await deleteUserPlaylist(db(), { profileId, playlist });
    return Response.json(await loadUserProfile(db(), profileId));
  }

  if (body.action === 'sync-local') {
    const items = Array.isArray(body.favorites) ? body.favorites.slice(0, 100) : [];
    for (const item of items) {
      const videoId = parseVideoId(`https://youtu.be/${item?.videoId}`);
      if (!videoId || !item?.title) continue;
      await recordUserSong(db(), {
        profileId,
        videoId,
        title: item.title,
        duration: item.duration,
        isFavorite: true,
      });
    }
    return Response.json(await loadUserProfile(db(), profileId));
  }

  return Response.json({ error: 'ไม่รู้จักคำสั่ง' }, { status: 400 });
}

import { parsePlaylistId } from '../../../lib/queue.js';
import { dataApiPlaylist, searchWithFallback, youtubeJsPlaylist } from '../../../lib/search.js';

export async function GET(req) {
  const params = new URL(req.url).searchParams;
  const raw = params.get('url') ?? params.get('id') ?? '';
  const playlistId = parsePlaylistId(raw);
  if (!playlistId) {
    return Response.json({ error: 'ลิงก์ YouTube Playlist ไม่ถูกต้อง' }, { status: 400 });
  }
  const key = process.env.YOUTUBE_API_KEY;
  try {
    const out = await searchWithFallback(
      playlistId,
      (id) => youtubeJsPlaylist(id, 25),
      key && ((id) => dataApiPlaylist(id, key, 25)),
      8000,
    );
    return Response.json({ playlistId, ...out });
  } catch (e) {
    console.warn('playlist import failed:', e.message);
    return Response.json({ error: 'ดึงรายการจาก Playlist ไม่สำเร็จ ตรวจสอบว่าเป็นลิสต์สาธารณะ' }, { status: 502 });
  }
}

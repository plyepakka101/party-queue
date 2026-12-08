import { db } from '../../../lib/db.js';
import { rateSong } from '../../../lib/library.js';
import { normalizeLibraryMode, queryScopedLibrary } from '../../../lib/profile.js';
import { parseVideoId } from '../../../lib/queue.js';

export async function GET(req) {
  const params = new URL(req.url).searchParams;
  const q = params.get('q')?.trim().slice(0, 100) ?? '';
  const limit = Math.min(50, Math.max(1, Number(params.get('limit')) || 30));
  const roomCode = params.get('room')?.trim().toUpperCase() ?? '';
  const callerProfile = params.get('profile')?.trim() ?? '';

  let mode = 'shared';
  let profileId = callerProfile;
  if (roomCode) {
    try {
      const { data: room } = await db().from('rooms').select().eq('code', roomCode).maybeSingle();
      if (room) {
        mode = normalizeLibraryMode(room.library_mode);
        if (mode === 'profile' && room.owner_profile) profileId = room.owner_profile;
      }
    } catch {}
  }

  const results = await queryScopedLibrary(db(), { mode, roomCode, profileId, query: q, limit });
  return Response.json({ results, mode });
}

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  if (body.action !== 'rate') return Response.json({ error: 'ไม่รู้จักคำสั่ง' }, { status: 400 });
  const videoId = parseVideoId(`https://youtu.be/${body.videoId}`);
  if (!videoId || !['good', 'bad'].includes(body.rating)) {
    return Response.json({ error: 'ข้อมูลให้คะแนนไม่ถูกต้อง' }, { status: 400 });
  }
  const out = await rateSong(db(), { videoId, title: body.title, rating: body.rating });
  if (!out) return Response.json({ error: 'บันทึกคะแนนไม่สำเร็จ' }, { status: 500 });
  return Response.json({ ok: true, ...out });
}

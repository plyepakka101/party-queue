import { db } from '../../../lib/db.js';
import { normalizeLibraryMode, queryScopedLibrary } from '../../../lib/profile.js';
import { searchWithFallback, youtubeJsSearch, dataApiSearch } from '../../../lib/search.js';

export async function GET(req) {
  const params = new URL(req.url).searchParams;
  const q = params.get('q')?.trim().slice(0, 100);
  const forceYoutube = params.get('force') === '1';
  const roomCode = params.get('room')?.trim().toUpperCase() ?? '';
  const callerProfile = params.get('profile')?.trim() ?? '';
  if (!q) return Response.json({ results: [] });

  if (!forceYoutube) {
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
    const cached = await queryScopedLibrary(db(), { mode, roomCode, profileId, query: q, limit: 8 });
    if (cached.length > 0) {
      return Response.json({ results: cached, source: 'library', mode });
    }
  }

  const key = process.env.YOUTUBE_API_KEY;
  try {
    return Response.json(await searchWithFallback(q, youtubeJsSearch, key && ((s) => dataApiSearch(s, key))));
  } catch (e) {
    console.warn('search failed:', e.message);
    return Response.json({ error: 'ค้นหาไม่ได้ตอนนี้ ใช้การวางลิงก์แทน' }, { status: 502 });
  }
}

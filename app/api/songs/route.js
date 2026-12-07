import { db } from '../../../lib/db.js';
import { normalizeLibraryMode, queryScopedLibrary } from '../../../lib/profile.js';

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

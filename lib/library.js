export function filterLibrarySongs(rows, query = '', limit = 12) {
  const list = Array.isArray(rows) ? rows : [];
  const tokens = String(query ?? '')
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return list
    .filter((row) => {
      if (!row?.video_id || !row?.title) return false;
      if (!tokens.length) return true;
      const hay = String(row.title).toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    })
    .sort((a, b) => (Number(b.play_count) || 0) - (Number(a.play_count) || 0))
    .slice(0, limit)
    .map((row) => {
      const item = {
        videoId: row.video_id,
        title: row.title,
        playCount: Number(row.play_count) || 1,
        fromLibrary: true,
      };
      if (Number(row.duration) > 0) item.duration = Number(row.duration);
      return item;
    });
}

export async function recordSong(client, { videoId, title, duration }) {
  if (!client || !videoId || !title) return false;
  try {
    const existingRes = await client.from('songs').select().eq('video_id', videoId).maybeSingle();
    const existing = existingRes?.data ?? null;
    const dur = Number(duration) > 0 ? Math.trunc(Number(duration)) : existing?.duration ?? null;
    if (existing) {
      await client.from('songs').update({
        title: String(title).slice(0, 200),
        duration: dur,
        play_count: (Number(existing.play_count) || 1) + 1,
        last_played_at: new Date().toISOString(),
      }).eq('video_id', videoId);
    } else {
      await client.from('songs').insert({
        video_id: videoId,
        title: String(title).slice(0, 200),
        duration: dur,
        play_count: 1,
        last_played_at: new Date().toISOString(),
      });
    }
    return true;
  } catch {
    return false;
  }
}

export async function queryLibrarySongs(client, query = '', limit = 12) {
  if (!client) return [];
  try {
    const res = await client.from('songs').select();
    if (res?.error) return [];
    return filterLibrarySongs(res?.data ?? [], query, limit);
  } catch {
    return [];
  }
}

export function pickAutoDjSong(rows, recentVideoIds = [], maxDuration = 0, rand = Math.random) {
  const valid = (Array.isArray(rows) ? rows : []).filter((r) => {
    if (!r?.video_id || !r?.title) return false;
    if (maxDuration > 0 && Number(r.duration) > maxDuration) return false;
    return true;
  });
  if (!valid.length) return null;
  const recent = new Set(recentVideoIds);
  const fresh = valid.filter((r) => !recent.has(r.video_id));
  const pool = fresh.length ? fresh : valid;
  const chosen = pool[Math.floor(rand() * pool.length) % pool.length];
  return {
    videoId: chosen.video_id,
    title: chosen.title,
    duration: Number(chosen.duration) || 0,
  };
}

import { fetchSyncedLyrics } from '../../../lib/lyrics.js';

export async function GET(req) {
  const title = new URL(req.url).searchParams.get('title') ?? '';
  if (!title.trim()) return Response.json({ found: false, lines: [] });
  const result = await fetchSyncedLyrics(title);
  return Response.json(result);
}

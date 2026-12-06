import { db } from '../../../lib/db.js';
import { queryLibrarySongs } from '../../../lib/library.js';
import { searchWithFallback, youtubeJsSearch, dataApiSearch } from '../../../lib/search.js';

export async function GET(req) {
  const params = new URL(req.url).searchParams;
  const q = params.get('q')?.trim().slice(0, 100);
  const forceYoutube = params.get('force') === '1';
  if (!q) return Response.json({ results: [] });

  if (!forceYoutube) {
    const cached = await queryLibrarySongs(db(), q, 8);
    if (cached.length > 0) {
      return Response.json({ results: cached, source: 'library' });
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

import { searchWithFallback, youtubeJsSearch, dataApiSearch } from '../../../lib/search.js';

export async function GET(req) {
  const q = new URL(req.url).searchParams.get('q')?.trim().slice(0, 100);
  if (!q) return Response.json({ results: [] });
  const key = process.env.YOUTUBE_API_KEY;
  try {
    return Response.json(await searchWithFallback(q, youtubeJsSearch, key && ((s) => dataApiSearch(s, key))));
  } catch (e) {
    console.warn('search failed:', e.message);
    return Response.json({ error: 'ค้นหาไม่ได้ตอนนี้ ใช้การวางลิงก์แทน' }, { status: 502 });
  }
}

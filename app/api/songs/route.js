import { db } from '../../../lib/db.js';
import { queryLibrarySongs } from '../../../lib/library.js';

export async function GET(req) {
  const params = new URL(req.url).searchParams;
  const q = params.get('q')?.trim().slice(0, 100) ?? '';
  const limit = Math.min(50, Math.max(1, Number(params.get('limit')) || 30));
  const results = await queryLibrarySongs(db(), q, limit);
  return Response.json({ results });
}

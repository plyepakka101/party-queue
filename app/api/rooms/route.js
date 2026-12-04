import { randomInt } from 'node:crypto';
import { db, check } from '../../../lib/db.js';

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export async function POST() {
  // remove rooms older than 24 hours
  check(await db().from('rooms').delete().lt('created_at', new Date(Date.now() - 864e5).toISOString()));
  const code = Array.from({ length: 5 }, () => CHARS[randomInt(CHARS.length)]).join('');
  const room = check(await db().from('rooms').insert({ code }).select().single());
  return Response.json({ code: room.code, hostToken: room.host_token });
}

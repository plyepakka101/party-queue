import { randomInt } from 'node:crypto';
import { db, check } from '../../../lib/db.js';

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export async function POST() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return Response.json({ error: 'ยังไม่ได้ตั้งค่า SUPABASE_URL หรือ SUPABASE_SERVICE_ROLE_KEY' }, { status: 500 });
  }
  try {
    return await createRoom();
  } catch (e) {
    console.error('create room failed:', e.message);
    return Response.json({ error: 'ต่อฐานข้อมูลไม่ได้ ดูรายละเอียดใน log ของเซิร์ฟเวอร์' }, { status: 500 });
  }
}

async function createRoom() {
  // remove rooms older than 24 hours
  check(await db().from('rooms').delete().lt('created_at', new Date(Date.now() - 864e5).toISOString()));
  const code = Array.from({ length: 5 }, () => CHARS[randomInt(CHARS.length)]).join('');
  const room = check(await db().from('rooms').insert({ code }).select().single());
  return Response.json({ code: room.code, hostToken: room.host_token });
}

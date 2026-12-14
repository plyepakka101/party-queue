import { db, check } from '../../../../lib/db.js';
import { REMOTE_COMMANDS } from '../../../../lib/audio.js';
import { REACTIONS, sanitizeMessage } from '../../../../lib/effects.js';
import { normalizeIntermission } from '../../../../lib/intermission.js';
import { pickAutoDjSong, recordSong } from '../../../../lib/library.js';
import {
  normalizeLibraryMode,
  normalizeProfileCode,
  queryScopedLibrary,
  recordUserSong,
} from '../../../../lib/profile.js';
import { fairOrder, parseVideoId } from '../../../../lib/queue.js';
import { broadcastRoomUpdate } from '../../../../lib/realtime.js';
import { isValidSfx } from '../../../../lib/soundboard.js';
import { isValidTheme } from '../../../../lib/themes.js';

const fail = (error, status = 400) => Response.json({ error }, { status });
const okAndNotify = (code, action) => {
  broadcastRoomUpdate(code, { action });
  return Response.json({ ok: true });
};

async function load(code) {
  const room = check(await db().from('rooms').select().eq('code', code).maybeSingle());
  if (!room) return null;
  const items = check(await db().from('queue_items').select().eq('room_code', code));
  const playing = items.find((i) => i.status === 'playing') ?? null;
  const queue = fairOrder(items.filter((i) => i.status === 'queued'), playing?.user_id);
  const pending = items.filter((i) => i.status === 'pending').sort((a, b) => a.id - b.id);
  const history = items
    .filter((i) => i.status === 'done')
    .sort((a, b) => b.id - a.id)
    .slice(0, 100);
  const voters = playing
    ? check(await db().from('skip_votes').select('user_id').eq('item_id', playing.id)).map((v) => v.user_id)
    : [];
  let events = [];
  try {
    const rawEvents = check(await db().from('room_events').select().eq('room_code', code));
    events = rawEvents.sort((a, b) => a.id - b.id).slice(-20);
  } catch {}
  return { room, playing, queue, pending, history, voters, events };
}

export async function GET(_req, { params }) {
  const { code } = await params;
  const state = await load(code.toUpperCase());
  if (!state) return fail('ไม่พบห้องนี้', 404);
  const { playing, queue, pending, history, voters, events, room } = state;
  const settings = {
    maxPerUser: room.max_per_user,
    skipVotes: room.skip_votes,
    maxDuration: room.max_duration ?? 0,
    intermission: normalizeIntermission(room.intermission ?? 0),
    autoDj: Boolean(room.auto_dj),
    requireApproval: Boolean(room.require_approval),
    hasPin: Boolean(room.room_pin),
    mysteryMode: Boolean(room.mystery_mode),
    libraryMode: normalizeLibraryMode(room.library_mode),
    locked: Boolean(room.locked),
    theme: isValidTheme(room.theme) ? room.theme : 'default',
  };
  const banned = Array.isArray(room.banned_users) ? room.banned_users : [];
  const control = { seq: room.command_seq, name: room.command };
  // age is measured with the server clock, so the screens' clocks do not matter
  const sync = playing && room.sync_item === playing.id
    ? { position: room.sync_pos, playing: room.sync_playing, age: (Date.now() - Date.parse(room.sync_at)) / 1000 }
    : null;
  return Response.json({ playing, queue, pending, history, voters, events, banned, settings, control, sync });
}

export async function POST(req, { params }) {
  const code = (await params).code.toUpperCase();
  const body = await req.json();
  const state = await load(code);
  if (!state) return fail('ไม่พบห้องนี้', 404);

  const bannedList = Array.isArray(state.room.banned_users) ? state.room.banned_users : [];
  const isOwner = body.hostToken === state.room.host_token;
  if (!isOwner && body.userId && bannedList.includes(String(body.userId))) {
    return fail('คุณถูกเจ้าของห้องจำกัดสิทธิ์ในห้องนี้', 403);
  }

  if (body.action === 'verify-pin') {
    if (!state.room.room_pin || isOwner || String(body.pin ?? '') === state.room.room_pin) {
      return Response.json({ ok: true });
    }
    return Response.json({ error: 'รหัส PIN ไม่ถูกต้อง', pinRequired: true }, { status: 401 });
  }

  const guestActions = ['add', 'vote', 'upvote', 'react', 'shout', 'sfx'];
  if (!isOwner && state.room.room_pin && guestActions.includes(body.action)) {
    if (String(body.pin ?? '') !== state.room.room_pin) {
      return Response.json({ error: 'กรุณาใส่รหัส PIN 4 หลักของห้องนี้', pinRequired: true }, { status: 401 });
    }
  }

  if (body.action === 'add') {
    if (state.room.locked && !isOwner) {
      return fail('ห้องปิดรับคิวชั่วคราว', 403);
    }
    const videoId = parseVideoId(`https://youtu.be/${body.videoId}`);
    if (!videoId) return fail('ลิงก์ไม่ถูกต้อง');
    if (state.playing?.video_id === videoId) return fail('เพลงนี้กำลังเล่นอยู่แล้ว');
    const userId = String(body.userId ?? '').slice(0, 64);
    if (!userId) return fail('ไม่พบผู้ใช้ ลองรีเฟรชหน้า');
    const existingQueued = state.queue.find((i) => i.video_id === videoId);
    if (existingQueued) {
      const cur = Array.isArray(existingQueued.upvotes) ? existingQueued.upvotes : [];
      if (!cur.includes(userId)) {
        check(await db().from('queue_items').update({ upvotes: [...cur, userId] }).eq('id', existingQueued.id).eq('room_code', code));
        broadcastRoomUpdate(code, { action: 'upvote' });
      }
      return Response.json({ ok: true, upvoted: true, message: 'เพลงนี้อยู่ในคิวแล้ว — กดโหวตเชียร์ 👍 ให้แทนแล้ว!' });
    }
    if (state.pending.some((i) => i.video_id === videoId)) return fail('เพลงนี้รออนุมัติอยู่แล้ว');
    if (state.queue.length + state.pending.length >= 100) return fail('คิวเต็มแล้ว');
    const max = state.room.max_per_user;
    const activeByUser = state.queue.filter((i) => i.user_id === userId).length
      + state.pending.filter((i) => i.user_id === userId).length;
    if (max && activeByUser >= max) {
      return fail(`รอคิวได้คนละ ${max} เพลง รอให้เพลงของคุณเล่นก่อน`);
    }
    const maxDur = state.room.max_duration ?? 0;
    const duration = Math.trunc(Number(body.duration) || 0);
    if (maxDur > 0 && duration > maxDur) {
      return fail(`เพลงยาวเกิน ${Math.round(maxDur / 60)} นาที (จำกัดความยาวในตั้งค่าห้อง)`);
    }
    let title = String(body.title ?? '');
    if (!title) {
      const res = await fetch(`https://www.youtube.com/oembed?format=json&url=https://youtu.be/${videoId}`);
      if (!res.ok) return fail('วิดีโอนี้เปิดไม่ได้');
      title = (await res.json()).title;
    }
    const needsApproval = Boolean(state.room.require_approval) && !isOwner;
    check(await db().from('queue_items').insert({
      room_code: code,
      video_id: videoId,
      title: title.slice(0, 200),
      user_id: userId,
      nickname: String(body.nickname || 'เพื่อน').slice(0, 30),
      status: needsApproval ? 'pending' : 'queued',
    }));
    if (!needsApproval) {
      await recordSong(db(), { videoId, title: title.slice(0, 200), duration });
      if (body.profileId) {
        await recordUserSong(db(), { profileId: body.profileId, videoId, title: title.slice(0, 200), duration });
      }
      return okAndNotify(code, 'add');
    }
    broadcastRoomUpdate(code, { action: 'pending' });
    return Response.json({ ok: true, pending: true, message: 'ส่งคำขอแล้ว รอเจ้าของห้องอนุมัติ' });
  }

  if (body.action === 'upvote') {
    const userId = String(body.userId ?? '').slice(0, 64);
    if (!userId) return fail('ไม่พบผู้ใช้ ลองรีเฟรชหน้า');
    const target = state.queue.find((i) => i.id === body.id);
    if (!target) return Response.json({ ok: true });
    const cur = Array.isArray(target.upvotes) ? target.upvotes : [];
    const nextVotes = cur.includes(userId) ? cur.filter((u) => u !== userId) : [...cur, userId];
    check(await db().from('queue_items').update({ upvotes: nextVotes }).eq('id', target.id).eq('room_code', code));
    return okAndNotify(code, 'upvote');
  }

  if (body.action === 'vote') {
    const userId = String(body.userId ?? '').slice(0, 64);
    // the vote counts only for the song the voter was looking at
    if (!userId || !state.playing || state.playing.id !== body.currentId) return Response.json({ ok: true });
    const itemId = state.playing.id;
    check(await db().from('skip_votes').upsert({ item_id: itemId, user_id: userId }, { onConflict: 'item_id,user_id' }));
    const votes = check(await db().from('skip_votes').select('user_id').eq('item_id', itemId));
    // the host screen starts the next song when nothing is playing
    if (votes.length >= state.room.skip_votes) {
      check(await db().from('queue_items').update({ status: 'done' }).eq('id', itemId));
    }
    return okAndNotify(code, 'vote');
  }

  if (body.action === 'react') {
    if (!REACTIONS.includes(body.emoji)) return fail('อีโมจิไม่ถูกต้อง');
    check(await db().from('room_events').insert({
      room_code: code,
      kind: 'reaction',
      content: body.emoji,
      nickname: String(body.nickname || 'เพื่อน').slice(0, 30),
    }));
    return okAndNotify(code, 'react');
  }

  if (body.action === 'shout') {
    const text = sanitizeMessage(body.text);
    if (!text) return fail('พิมพ์ข้อความก่อนส่ง');
    check(await db().from('room_events').insert({
      room_code: code,
      kind: 'message',
      content: text,
      nickname: String(body.nickname || 'เพื่อน').slice(0, 30),
    }));
    return okAndNotify(code, 'shout');
  }

  if (body.action === 'sfx') {
    if (!isValidSfx(body.sfx)) return fail('ไม่รู้จักเสียงเอฟเฟกต์นี้');
    check(await db().from('room_events').insert({
      room_code: code,
      kind: 'sfx',
      content: body.sfx,
      nickname: String(body.nickname || 'เพื่อน').slice(0, 30),
    }));
    return okAndNotify(code, 'sfx');
  }

  if (body.hostToken !== state.room.host_token) return fail('เฉพาะเจ้าของห้อง', 403);

  if (body.action === 'next') {
    // currentId prevents a double request from skipping two songs
    if ((state.playing?.id ?? null) !== (body.currentId ?? null)) return Response.json({ ok: true });
    if (state.playing) check(await db().from('queue_items').update({ status: 'done' }).eq('id', state.playing.id));
    if (!body.pauseNext && state.queue[0]) {
      check(await db().from('queue_items').update({ status: 'playing' }).eq('id', state.queue[0].id));
    } else if (!body.pauseNext && !state.queue.length && state.room.auto_dj) {
      try {
        const mode = normalizeLibraryMode(state.room.library_mode);
        const scoped = await queryScopedLibrary(db(), {
          mode,
          roomCode: code,
          profileId: state.room.owner_profile,
          limit: 100,
        });
        const libRows = scoped.map((s) => ({ video_id: s.videoId, title: s.title, duration: s.duration ?? 0 }));
        const recentIds = [
          ...(state.playing ? [state.playing.video_id] : []),
          ...state.history.slice(0, 10).map((h) => h.video_id),
        ];
        const picked = pickAutoDjSong(libRows, recentIds, state.room.max_duration ?? 0);
        if (picked) {
          check(await db().from('queue_items').insert({
            room_code: code,
            video_id: picked.videoId,
            title: picked.title.slice(0, 200),
            user_id: 'auto-dj',
            nickname: '🎧 Auto-DJ',
            status: 'playing',
          }));
        }
      } catch {}
    }
    return okAndNotify(code, 'next');
  }

  if (body.action === 'sync') {
    const position = Number(body.position);
    if (!state.playing || state.playing.id !== body.currentId || !(position >= 0)) return Response.json({ ok: true });
    check(await db().from('rooms').update({
      sync_item: state.playing.id,
      sync_pos: position,
      sync_playing: Boolean(body.playing),
      sync_at: new Date().toISOString(),
    }).eq('code', code));
    return okAndNotify(code, 'sync');
  }

  if (body.action === 'control') {
    if (!REMOTE_COMMANDS.includes(body.command)) return fail('ไม่รู้จักคำสั่ง');
    check(await db().from('rooms').update({
      command: body.command,
      command_seq: state.room.command_seq + 1,
    }).eq('code', code));
    return okAndNotify(code, 'control');
  }

  if (body.action === 'settings') {
    const clamp = (v, min, max) => Math.min(max, Math.max(min, Math.trunc(Number(v)) || min));
    const patch = {
      max_per_user: clamp(body.maxPerUser, 0, 10),
      skip_votes: clamp(body.skipVotes, 1, 20),
    };
    if (body.maxDuration !== undefined) patch.max_duration = clamp(body.maxDuration, 0, 3600);
    if (body.intermission !== undefined) patch.intermission = normalizeIntermission(body.intermission);
    if (body.autoDj !== undefined) patch.auto_dj = Boolean(body.autoDj);
    if (body.requireApproval !== undefined) patch.require_approval = Boolean(body.requireApproval);
    if (body.roomPin !== undefined) {
      const cleanPin = body.roomPin === null ? '' : String(body.roomPin).trim();
      if (cleanPin && !/^\d{4}$/.test(cleanPin)) return fail('รหัส PIN ต้องเป็นตัวเลข 4 หลัก');
      patch.room_pin = cleanPin || null;
    }
    if (body.mysteryMode !== undefined) patch.mystery_mode = Boolean(body.mysteryMode);
    if (body.libraryMode !== undefined) patch.library_mode = normalizeLibraryMode(body.libraryMode);
    if (body.ownerProfile !== undefined) {
      const pid = normalizeProfileCode(body.ownerProfile);
      if (pid) patch.owner_profile = pid;
    }
    if (body.locked !== undefined) patch.locked = Boolean(body.locked);
    if (body.theme !== undefined && isValidTheme(body.theme)) patch.theme = body.theme;
    check(await db().from('rooms').update(patch).eq('code', code));
    return okAndNotify(code, 'settings');
  }

  if (body.action === 'approve') {
    const item = state.pending.find((i) => i.id === body.id);
    if (!item) return Response.json({ ok: true });
    check(await db().from('queue_items').update({ status: 'queued' }).eq('id', item.id).eq('room_code', code));
    await recordSong(db(), { videoId: item.video_id, title: item.title });
    return okAndNotify(code, 'approve');
  }

  if (body.action === 'reject') {
    check(await db().from('queue_items').delete().eq('id', body.id).eq('room_code', code).eq('status', 'pending'));
    return okAndNotify(code, 'reject');
  }

  if (body.action === 'promote') {
    const maxPrio = state.queue.reduce((m, i) => Math.max(m, Number(i.priority) || 0), 0);
    check(await db().from('queue_items').update({ priority: maxPrio + 1 }).eq('id', body.id).eq('room_code', code));
    return okAndNotify(code, 'promote');
  }

  if (body.action === 'ban') {
    const target = String(body.userId ?? '').slice(0, 64);
    if (!target) return fail('ไม่พบผู้ใช้');
    const nextBanned = Array.from(new Set([...bannedList, target]));
    check(await db().from('rooms').update({ banned_users: nextBanned }).eq('code', code));
    check(await db().from('queue_items').delete().eq('room_code', code).eq('status', 'queued').eq('user_id', target));
    return okAndNotify(code, 'ban');
  }

  if (body.action === 'unban') {
    const target = String(body.userId ?? '');
    const nextBanned = target ? bannedList.filter((u) => u !== target) : [];
    check(await db().from('rooms').update({ banned_users: nextBanned }).eq('code', code));
    return okAndNotify(code, 'unban');
  }

  if (body.action === 'clear') {
    check(await db().from('queue_items').delete().eq('room_code', code).eq('status', 'queued'));
    return okAndNotify(code, 'clear');
  }

  if (body.action === 'import') {
    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 25) : [];
    const mode = body.mode === 'library' ? 'library' : 'queue';
    const maxDur = state.room.max_duration ?? 0;
    const seen = new Set([
      ...(state.playing ? [state.playing.video_id] : []),
      ...state.queue.map((i) => i.video_id),
      ...state.pending.map((i) => i.video_id),
    ]);
    let added = 0;
    let skipped = 0;
    let totalQueued = state.queue.length + state.pending.length;

    for (const item of rawItems) {
      const videoId = parseVideoId(`https://youtu.be/${item?.videoId}`);
      const title = String(item?.title ?? '').trim().slice(0, 200);
      const duration = Math.trunc(Number(item?.duration) || 0);
      if (!videoId || !title) { skipped += 1; continue; }

      await recordSong(db(), { videoId, title, duration });
      if (body.profileId) await recordUserSong(db(), { profileId: body.profileId, videoId, title, duration });

      if (mode === 'library') {
        added += 1;
        continue;
      }
      if (seen.has(videoId) || (maxDur > 0 && duration > maxDur) || totalQueued >= 100) {
        skipped += 1;
        continue;
      }
      seen.add(videoId);
      totalQueued += 1;
      check(await db().from('queue_items').insert({
        room_code: code,
        video_id: videoId,
        title,
        user_id: String(body.userId || 'host').slice(0, 64),
        nickname: String(body.nickname || 'เจ้าของห้อง').slice(0, 30),
        status: 'queued',
      }));
      added += 1;
    }
    broadcastRoomUpdate(code, { action: 'import' });
    return Response.json({ ok: true, added, skipped });
  }

  if (body.action === 'remove') {
    check(await db().from('queue_items').delete().eq('id', body.id).eq('room_code', code));
    return okAndNotify(code, 'remove');
  }

  return fail('ไม่รู้จักคำสั่ง');
}

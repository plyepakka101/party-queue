export const REACTIONS = ['🔥', '❤️', '👏', '🎉', '😂', '🎤'];

export function sanitizeMessage(input, maxLen = 80) {
  return String(input ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function pickNewEvents(events, lastSeenId) {
  const list = Array.isArray(events) ? events : [];
  if (lastSeenId === null) {
    const maxId = list.reduce((max, e) => Math.max(max, Number(e.id) || 0), 0);
    return { fresh: [], nextLastId: maxId };
  }
  const fresh = list.filter((e) => Number(e.id) > lastSeenId).sort((a, b) => a.id - b.id);
  const nextLastId = fresh.length ? fresh[fresh.length - 1].id : lastSeenId;
  return { fresh, nextLastId };
}

// Same person cheering again within this window keeps their combo going.
export const COMBO_WINDOW_MS = 2500;

function eventTime(ev, fallback) {
  const t = Date.parse(ev?.created_at ?? '');
  return Number.isFinite(t) ? t : fallback;
}

// Updates per-person combo streaks with fresh reaction events.
// Returns the new streak map and, for each event, the combo count it reached.
export function trackCombos(streaks, freshEvents, now = Date.now(), windowMs = COMBO_WINDOW_MS) {
  const next = new Map(streaks ?? []);
  const counts = new Map();
  for (const ev of freshEvents ?? []) {
    if (ev?.kind !== 'reaction') continue;
    const who = ev.nickname || 'เพื่อน';
    const at = eventTime(ev, now);
    const prev = next.get(who);
    const count = prev && at - prev.at <= windowMs && at >= prev.at - windowMs ? prev.count + 1 : 1;
    next.set(who, { count, at: Math.max(at, prev?.at ?? 0) });
    counts.set(ev.id, count);
  }
  return { streaks: next, counts };
}

// Turns the number of cheers a song received into 1..5 stars.
export function cheerStars(cheers) {
  const n = Number(cheers) || 0;
  if (n >= 30) return 5;
  if (n >= 15) return 4;
  if (n >= 6) return 3;
  if (n >= 1) return 2;
  return 1;
}

const STAR_LABELS = {
  1: 'ร้องจบแล้ว! เพลงหน้าชวนเพื่อนเชียร์หน่อย',
  2: 'มีคนเชียร์แล้ว! กำลังมา',
  3: 'เพื่อนๆ เริ่มอิน! เชียร์กันสนุก',
  4: 'ทั้งห้องเชียร์รัว! มันส์มาก',
  5: 'เวทีแตก! เชียร์กันถล่มทลาย',
};

// Summary for the end-of-song card from the reactions received during the song.
export function summarizeCheers(reactions) {
  const list = (reactions ?? []).filter((e) => e?.kind === 'reaction');
  const byPerson = new Map();
  const byEmoji = new Map();
  for (const ev of list) {
    const who = ev.nickname || 'เพื่อน';
    byPerson.set(who, (byPerson.get(who) ?? 0) + 1);
    byEmoji.set(ev.content, (byEmoji.get(ev.content) ?? 0) + 1);
  }
  const top = (map) => [...map.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
  const fan = top(byPerson);
  const emoji = top(byEmoji);
  const stars = cheerStars(list.length);
  return {
    cheers: list.length,
    stars,
    label: STAR_LABELS[stars],
    topFan: fan ? { nickname: fan[0], count: fan[1] } : null,
    topEmoji: emoji ? emoji[0] : null,
  };
}

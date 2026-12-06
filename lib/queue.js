// Fair Queue: promoted items first, then everyone's 1st song, 2nd song, and so on.
export function fairOrder(items, lastUserId) {
  const promoted = items
    .filter((item) => (item.priority ?? 0) > 0)
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.id - b.id);
  const seen = new Map();
  const normal = items
    .filter((item) => !((item.priority ?? 0) > 0))
    .sort((a, b) => a.id - b.id)
    .map((item) => {
      const round = seen.get(item.user_id) ?? 0;
      seen.set(item.user_id, round + 1);
      const votes = Array.isArray(item.upvotes) ? item.upvotes.length : 0;
      return { item, round, votes, repeat: item.user_id === lastUserId ? 1 : 0 };
    })
    .sort((a, b) => a.round - b.round || a.repeat - b.repeat || b.votes - a.votes || a.item.id - b.item.id)
    .map((x) => x.item);
  return [...promoted, ...normal];
}

export function parseVideoId(input) {
  const text = String(input ?? '').trim();
  let url;
  try { url = new URL(text); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com') {
    id = url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] ?? null;
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export function parsePlaylistId(input) {
  const text = String(input ?? '').trim();
  if (/^(?:PL|OLAK5uy_|UU|LL|FL)[\w-]{8,}$/.test(text)) return text;
  let url;
  try { url = new URL(text); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  if (host !== 'youtube.com' && host !== 'youtu.be') return null;
  const list = url.searchParams.get('list');
  return list && /^[\w-]{10,}$/.test(list) ? list : null;
}

export function formatDuration(seconds) {
  const s = Math.trunc(Number(seconds));
  if (!Number.isFinite(s) || s <= 0) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${m}:${pad(rem)}`;
}

export function formatHistoryText(code, history) {
  const header = `Party Queue — ห้อง ${code} (${history.length} เพลง)`;
  const lines = history.map(
    (item, i) => `${i + 1}. ${item.title} (${item.nickname}) - https://youtu.be/${item.video_id}`,
  );
  return [header, ...lines].join('\n');
}

export function formatUpNextTicker(queue, limit = 3, mystery = false) {
  if (!Array.isArray(queue) || !queue.length) return '';
  return queue
    .slice(0, limit)
    .map((item, i) => `${i + 1}. ${mystery ? '??? เพลงปริศนา' : item.title} (${item.nickname})`)
    .join('  ·  ');
}

export function thumbUrl(videoId) {
  return videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : '';
}

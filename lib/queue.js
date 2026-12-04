// Fair Queue: everyone's 1st song, then everyone's 2nd song, and so on.
export function fairOrder(items, lastUserId) {
  const seen = new Map();
  return [...items]
    .sort((a, b) => a.id - b.id)
    .map((item) => {
      const round = seen.get(item.user_id) ?? 0;
      seen.set(item.user_id, round + 1);
      return { item, round, repeat: item.user_id === lastUserId ? 1 : 0 };
    })
    .sort((a, b) => a.round - b.round || a.repeat - b.repeat || a.item.id - b.item.id)
    .map((x) => x.item);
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

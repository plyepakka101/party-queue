// Search with YouTube.js first (no key), fall back to the YouTube Data API.

export function parseDurationText(input) {
  const text = String(input ?? '').trim();
  if (!text) return null;
  const iso = text.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (iso && (iso[1] || iso[2] || iso[3])) {
    return (Number(iso[1] || 0) * 3600) + (Number(iso[2] || 0) * 60) + Number(iso[3] || 0);
  }
  const parts = text.split(':');
  if ((parts.length === 2 || parts.length === 3) && parts.every((p) => /^\d+$/.test(p))) {
    return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
  }
  return null;
}

// YouTube returns more than one result shape, so read both.
export function toResult(v) {
  const videoId = v.video_id ?? (v.content_type === 'VIDEO' ? v.content_id : null);
  const title = (v.title ?? v.metadata?.title)?.toString();
  if (!videoId || !title) return null;
  const rawSec = Number(v.duration?.seconds);
  const duration = Number.isFinite(rawSec) && rawSec > 0
    ? Math.round(rawSec)
    : parseDurationText(
      v.duration?.text ?? v.length_text?.toString() ?? v.content_image?.overlays?.[0]?.badges?.[0]?.text,
    );
  return duration ? { videoId, title, duration } : { videoId, title };
}

export async function searchWithFallback(q, primary, fallback, timeoutMs = 6000) {
  let timer;
  try {
    const results = await Promise.race([
      primary(q),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); }),
    ]);
    if (results.length || !fallback) return { results, source: 'youtubejs' };
  } catch (e) {
    console.warn('YouTube.js search failed:', e.message);
    if (!fallback) throw e;
  } finally {
    clearTimeout(timer);
  }
  return { results: await fallback(q), source: 'data-api' };
}

let innertube;
export async function youtubeJsSearch(q) {
  const { Innertube } = await import('youtubei.js');
  innertube ??= Innertube.create({ retrieve_player: false, lang: 'th', location: 'TH' });
  try {
    const found = await (await innertube).search(q, { type: 'video' });
    return Array.from(found.videos).map(toResult).filter(Boolean).slice(0, 8);
  } catch (e) {
    innertube = undefined; // start a new session next time
    throw e;
  }
}

const decode = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export async function dataApiSearch(q, key) {
  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.search = new URLSearchParams({
    part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '8', q, key,
  });
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Data API ${res.status}`);
  const data = await res.json();
  const items = data.items.map((i) => ({ videoId: i.id.videoId, title: decode(i.snippet.title) }));
  if (!items.length) return items;
  try {
    const dUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
    dUrl.search = new URLSearchParams({
      part: 'contentDetails', id: items.map((i) => i.videoId).join(','), key,
    });
    const dRes = await fetch(dUrl, { signal: AbortSignal.timeout(4000) });
    if (dRes.ok) {
      const dData = await dRes.json();
      const map = new Map(
        (dData.items ?? []).map((i) => [i.id, parseDurationText(i.contentDetails?.duration)]),
      );
      return items.map((i) => (map.get(i.videoId) ? { ...i, duration: map.get(i.videoId) } : i));
    }
  } catch {}
  return items;
}

export async function youtubeJsPlaylist(playlistId, limit = 25) {
  const { Innertube } = await import('youtubei.js');
  innertube ??= Innertube.create({ retrieve_player: false, lang: 'th', location: 'TH' });
  try {
    const pl = await (await innertube).getPlaylist(playlistId);
    const list = Array.from(pl.videos ?? pl.items ?? []);
    return list.map(toResult).filter(Boolean).slice(0, limit);
  } catch (e) {
    innertube = undefined;
    throw e;
  }
}

export async function dataApiPlaylist(playlistId, key, limit = 25) {
  const url = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
  url.search = new URLSearchParams({
    part: 'snippet', playlistId, maxResults: String(Math.min(50, limit)), key,
  });
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Data API playlist ${res.status}`);
  const data = await res.json();
  return (data.items ?? [])
    .map((i) => ({
      videoId: i.snippet?.resourceId?.videoId,
      title: decode(i.snippet?.title ?? ''),
    }))
    .filter((i) => i.videoId && i.title && i.title !== 'Deleted video' && i.title !== 'Private video')
    .slice(0, limit);
}

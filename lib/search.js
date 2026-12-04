// Search with YouTube.js first (no key), fall back to the YouTube Data API.

// YouTube returns more than one result shape, so read both.
export function toResult(v) {
  const videoId = v.video_id ?? (v.content_type === 'VIDEO' ? v.content_id : null);
  const title = (v.title ?? v.metadata?.title)?.toString();
  return videoId && title ? { videoId, title } : null;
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
  return data.items.map((i) => ({ videoId: i.id.videoId, title: decode(i.snippet.title) }));
}

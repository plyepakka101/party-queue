export function cleanSongTitle(rawTitle = '') {
  return String(rawTitle ?? '')
    .split('|')[0]
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*(official|mv|video|lyric|audio|karaoke|คาราโอเกะ|เนื้อเพลง|live|hd|4k|ver\.?|version)[^)]*\)/gi, ' ')
    .replace(/\b(official\s*(music\s*)?video|official\s*mv|official\s*audio|lyric\s*video|lyrics?|karaoke|4k|hd)\b/gi, ' ')
    .replace(/(คาราโอเกะ|เนื้อเพลง|มีเนื้อร้อง)/g, ' ')
    .replace(/\s*[-–—]\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseLrc(lrcText = '') {
  const rows = [];
  for (const rawLine of String(lrcText ?? '').split(/\r?\n/)) {
    const matches = [...rawLine.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    if (!matches.length) continue;
    const text = rawLine.replace(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g, '').trim();
    if (!text) continue;
    for (const m of matches) {
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const frac = m[3] ? Number(m[3].padEnd(3, '0')) / 1000 : 0;
      rows.push({ time: min * 60 + sec + frac, text });
    }
  }
  return rows.sort((a, b) => a.time - b.time);
}

export function activeLyricLine(lines, positionSec, offsetSec = 0) {
  if (!Array.isArray(lines) || !lines.length || !Number.isFinite(positionSec)) {
    return { current: '', next: '' };
  }
  const t = positionSec + offsetSec;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= t) idx = i;
    else break;
  }
  return {
    current: idx >= 0 ? lines[idx].text : '',
    next: lines[idx + 1]?.text ?? '',
  };
}

export async function fetchSyncedLyrics(rawTitle, fetchImpl = globalThis.fetch) {
  const query = cleanSongTitle(rawTitle);
  if (!query || !fetchImpl) return { found: false, lines: [] };

  const url = `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`;
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'PartyQueue/1.0 (https://github.com/plyepakka101/party-queue)' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { found: false, lines: [] };
    const list = await res.json();
    if (!Array.isArray(list) || !list.length) return { found: false, lines: [] };
    const best = list.find((item) => item?.syncedLyrics) ?? list[0];
    const lines = parseLrc(best?.syncedLyrics || '');
    return {
      found: lines.length > 0,
      lines,
      trackName: best?.trackName ?? '',
      artistName: best?.artistName ?? '',
    };
  } catch {
    return { found: false, lines: [] };
  }
}

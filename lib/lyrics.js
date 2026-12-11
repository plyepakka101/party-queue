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

const WORD_TAG = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>/g;

function toSeconds(min, sec, frac) {
  return Number(min) * 60 + Number(sec) + (frac ? Number(frac.padEnd(3, '0')) / 1000 : 0);
}

// Enhanced LRC: "<00:10.00>คำ <00:10.60>ต่อ <00:11.20>คำ" -> [{ time, text }]
function parseWordTimes(body) {
  const tags = [...body.matchAll(WORD_TAG)];
  if (!tags.length) return [];
  const words = [];
  tags.forEach((m, i) => {
    const end = i + 1 < tags.length ? tags[i + 1].index : body.length;
    const text = body.slice(m.index + m[0].length, end).replace(/\s+/g, ' ');
    if (text.trim()) words.push({ time: toSeconds(m[1], m[2], m[3]), text });
  });
  return words;
}

export function parseLrc(lrcText = '') {
  const rows = [];
  for (const rawLine of String(lrcText ?? '').split(/\r?\n/)) {
    const matches = [...rawLine.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    if (!matches.length) continue;
    const body = rawLine.replace(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g, '');
    const words = parseWordTimes(body);
    const text = body.replace(WORD_TAG, '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    for (const m of matches) {
      const row = { time: toSeconds(m[1], m[2], m[3]), text };
      if (words.length && matches.length === 1) row.words = words;
      rows.push(row);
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

// Lines last until the next one starts, but long instrumental gaps should not
// stretch the wipe: cap it at roughly how long the line takes to sing.
const MAX_WIPE_SEC = 7;

// How far the singer is through the current line, 0..1, for the karaoke wipe.
export function lyricProgress(lines, positionSec, offsetSec = 0) {
  if (!Array.isArray(lines) || !lines.length || !Number.isFinite(positionSec)) {
    return { current: '', next: '', progress: 0, index: -1 };
  }
  const t = positionSec + offsetSec;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= t) idx = i;
    else break;
  }
  const line = lines[idx];
  const next = lines[idx + 1];
  if (!line) return { current: '', next: next?.text ?? '', progress: 0, index: -1 };

  let progress;
  if (Array.isArray(line.words) && line.words.length) {
    progress = wordProgress(line, next, t);
  } else {
    const gap = next ? next.time - line.time : MAX_WIPE_SEC;
    const span = Math.max(0.5, Math.min(gap * 0.92, MAX_WIPE_SEC));
    progress = (t - line.time) / span;
  }
  return {
    current: line.text,
    next: next?.text ?? '',
    progress: Math.min(1, Math.max(0, progress)),
    index: idx,
  };
}

function wordProgress(line, next, t) {
  const { words, text } = line;
  const total = text.length || 1;
  let done = 0; // characters fully sung before the active word
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const wEnd = words[i + 1]?.time ?? Math.min(next?.time ?? w.time + 1.5, w.time + 1.5);
    if (t < w.time) return done / total;
    if (t < wEnd) return (done + w.text.length * ((t - w.time) / Math.max(0.05, wEnd - w.time))) / total;
    done += w.text.length;
  }
  return 1;
}

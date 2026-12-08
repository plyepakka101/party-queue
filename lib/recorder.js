const CANDIDATES = [
  { mime: 'audio/webm;codecs=opus', ext: 'webm' },
  { mime: 'audio/webm', ext: 'webm' },
  { mime: 'audio/mp4', ext: 'm4a' },
  { mime: 'audio/ogg;codecs=opus', ext: 'ogg' },
];

export function pickRecorderMimeType(isSupported = (m) => globalThis.MediaRecorder?.isTypeSupported?.(m)) {
  for (const c of CANDIDATES) {
    try {
      if (isSupported?.(c.mime)) return c;
    } catch {}
  }
  return { mime: '', ext: 'webm' };
}

export function formatRecElapsed(seconds) {
  const s = Math.max(0, Math.trunc(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function buildRecordingFilename(songTitle = '', ext = 'webm') {
  const clean = String(songTitle ?? '')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
  return `party-queue-${clean || 'recording'}.${ext || 'webm'}`;
}

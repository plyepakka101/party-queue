export const REMOTE_COMMANDS = [
  'play',
  'pause',
  'restart',
  'stop',
  'vol-up',
  'vol-down',
  'mute',
  'seek-back',
  'seek-fwd',
  'rate-cycle',
  'rate-0.75',
  'rate-1',
  'rate-1.25',
];

export const PLAYBACK_RATES = [1, 1.25, 0.75];

export function clampVolume(v) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return 100;
  return Math.min(100, Math.max(0, n));
}

export function stepVolume(current, delta = 10) {
  return clampVolume(clampVolume(current) + delta);
}

export function fadeOutVolume(targetVolume, remainingSec, fadeSec = 3) {
  const target = clampVolume(targetVolume);
  if (!Number.isFinite(remainingSec) || remainingSec >= fadeSec) return target;
  if (remainingSec <= 0) return 0;
  return Math.round(target * (remainingSec / fadeSec));
}

export function clampSeek(currentSec, deltaSec, durationSec = 0) {
  const cur = Number.isFinite(Number(currentSec)) ? Number(currentSec) : 0;
  const next = Math.max(0, cur + Number(deltaSec || 0));
  const dur = Number(durationSec);
  if (Number.isFinite(dur) && dur > 0) return Math.min(dur, next);
  return next;
}

export function nextPlaybackRate(current = 1) {
  const idx = PLAYBACK_RATES.indexOf(Number(current));
  return PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
}

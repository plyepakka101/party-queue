export const REMOTE_COMMANDS = ['play', 'pause', 'restart', 'stop', 'vol-up', 'vol-down', 'mute'];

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

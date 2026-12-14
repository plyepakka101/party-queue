// Estimate current playback position from the host's last sync snapshot.
export function estimatePosition(sync, sinceFetch = 0) {
  if (!sync) return null;
  const pos = Number(sync.position);
  if (!Number.isFinite(pos)) return null;
  return Math.max(0, pos + (sync.playing ? (Number(sync.age) || 0) + (Number(sinceFetch) || 0) : 0));
}

// Where the second screen should jump to, or null if it is close enough.
export function seekTarget(sync, sinceFetch, localTime, tolerance = 1.5) {
  const target = estimatePosition(sync, sinceFetch);
  if (target === null) return null;
  return Math.abs(target - localTime) > tolerance ? target : null;
}

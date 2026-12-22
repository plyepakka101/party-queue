export const SYNC_TOLERANCE = 0.4; // seconds of drift we accept before seeking
export const MAX_LEAD = 2; // cap for the learned seek lead
export const MAX_MANUAL_OFFSET = 5;

// Estimate current playback position from the host's last sync snapshot.
export function estimatePosition(sync, sinceFetch = 0) {
  if (!sync) return null;
  const pos = Number(sync.position);
  if (!Number.isFinite(pos)) return null;
  return Math.max(0, pos + (sync.playing ? (Number(sync.age) || 0) + (Number(sinceFetch) || 0) : 0));
}

// Where the second screen should jump to, or null if it is close enough.
// `lead` seeks a little ahead to cover the time this device needs to buffer.
export function seekTarget(sync, sinceFetch, localTime, tolerance = SYNC_TOLERANCE, lead = 0) {
  const target = estimatePosition(sync, sinceFetch);
  if (target === null) return null;
  return Math.abs(target - localTime) > tolerance ? target + (sync.playing ? lead : 0) : null;
}

// After a seek settles, `drift` = expected - local (positive: we are behind).
// Learn how much extra lead this device needs, smoothed so one bad sample can't swing it.
export function calibrateLead(lead, drift) {
  if (!Number.isFinite(drift)) return lead;
  return Math.min(MAX_LEAD, Math.max(0, lead + drift * 0.7));
}

export function clampOffset(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_MANUAL_OFFSET, Math.max(-MAX_MANUAL_OFFSET, Math.round(n * 100) / 100));
}

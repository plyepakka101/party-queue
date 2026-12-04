// Where the second screen should jump to, or null if it is close enough.
export function seekTarget(sync, sinceFetch, localTime, tolerance = 1.5) {
  if (!sync) return null;
  const target = sync.position + (sync.playing ? sync.age + sinceFetch : 0);
  return Math.abs(target - localTime) > tolerance ? target : null;
}

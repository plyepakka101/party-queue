export const REACTIONS = ['🔥', '❤️', '👏', '🎉', '😂', '🎤'];

export function sanitizeMessage(input, maxLen = 80) {
  return String(input ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function pickNewEvents(events, lastSeenId) {
  const list = Array.isArray(events) ? events : [];
  if (lastSeenId === null) {
    const maxId = list.reduce((max, e) => Math.max(max, Number(e.id) || 0), 0);
    return { fresh: [], nextLastId: maxId };
  }
  const fresh = list.filter((e) => Number(e.id) > lastSeenId).sort((a, b) => a.id - b.id);
  const nextLastId = fresh.length ? fresh[fresh.length - 1].id : lastSeenId;
  return { fresh, nextLastId };
}

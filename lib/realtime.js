export const FAST_POLL_MS = 1500;
export const GUEST_POLL_MS = 3000;
export const LIVE_SAFETY_POLL_MS = 15000;

export function roomChannelName(code) {
  return `room:${String(code ?? '').toUpperCase()}`;
}

export function getPollIntervalMs({ live = false, fast = false } = {}) {
  if (live) return LIVE_SAFETY_POLL_MS;
  return fast ? FAST_POLL_MS : GUEST_POLL_MS;
}

// Server-side broadcast via Supabase Realtime HTTP API (serverless-friendly, no RLS changes needed).
export async function broadcastRoomUpdate(
  code,
  payload = {},
  env = process.env,
  fetchImpl = globalThis.fetch,
) {
  const url = env?.SUPABASE_URL;
  const key = env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !fetchImpl) return false;

  const endpoint = `${url.replace(/\/$/, '')}/realtime/v1/api/broadcast`;
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            topic: roomChannelName(code),
            event: 'update',
            payload: { ...payload, at: Date.now() },
          },
        ],
      }),
      signal: AbortSignal.timeout(2000),
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

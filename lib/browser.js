export function detectInAppBrowser(ua = '') {
  const s = String(ua || '');
  if (/\bLine\//i.test(s)) return 'LINE';
  if (/FBAN|FBAV|FB_IAB|Messenger/i.test(s)) return 'Facebook / Messenger';
  if (/Instagram/i.test(s)) return 'Instagram';
  if (/TikTok|BytedanceWebview|musical_ly/i.test(s)) return 'TikTok';
  if (/MicroMessenger|Twitter|Zalo/i.test(s)) return 'แอปแชท';
  return null;
}

export function isIosDevice(ua = '', maxTouchPoints = 0) {
  const s = String(ua || '');
  return /iPhone|iPad|iPod/i.test(s) || (/Macintosh/i.test(s) && maxTouchPoints > 1);
}

export function isMobileDevice(ua = '', maxTouchPoints = 0) {
  const s = String(ua || '');
  return isIosDevice(s, maxTouchPoints) || /Android|Mobile|Tablet|IEMobile|Opera Mini/i.test(s);
}

export function isDismissedRecently(storedTimestamp, now = Date.now(), cooldownMs = 6 * 3600 * 1000) {
  const ts = Number(storedTimestamp);
  return Number.isFinite(ts) && ts > 0 && (now - ts) < cooldownMs;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { detectInAppBrowser, isDismissedRecently, isIosDevice, isMobileDevice } from './lib/browser.js';

test('detects common social in-app browsers', () => {
  assert.equal(detectInAppBrowser('Mozilla/5.0 (iPhone) Mobile/15E148 Safari/604.1 Line/14.1.0'), 'LINE');
  assert.equal(detectInAppBrowser('Mozilla/5.0 [FBAN/FBIOS;FBAV/450.0.0]'), 'Facebook / Messenger');
  assert.equal(detectInAppBrowser('Mozilla/5.0 Instagram 310.0.0'), 'Instagram');
  assert.equal(detectInAppBrowser('Mozilla/5.0 BytedanceWebview/d8a21c6'), 'TikTok');
  assert.equal(detectInAppBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0 Safari/537.36'), null);
});

test('detects iOS and mobile devices', () => {
  assert.equal(isIosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5), true);
  assert.equal(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), true);
  assert.equal(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), false);
  assert.equal(isMobileDevice('Mozilla/5.0 (Linux; Android 14)', 5), true);
  assert.equal(isMobileDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0), false);
});

test('tracks dismissal cooldown window', () => {
  const now = 1_000_000;
  assert.equal(isDismissedRecently(now - 1000, now, 10_000), true);
  assert.equal(isDismissedRecently(now - 20_000, now, 10_000), false);
  assert.equal(isDismissedRecently(null, now, 10_000), false);
});

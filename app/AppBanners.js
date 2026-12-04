'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { detectInAppBrowser, isDismissedRecently, isIosDevice } from '../lib/browser.js';

const PWA_DISMISS_KEY = 'pwaPromptDismissedAt';

export default function AppBanners() {
  const pathname = usePathname();
  const [inApp, setInApp] = useState(null);
  const [copied, setCopied] = useState(false);
  const [installEvent, setInstallEvent] = useState(null);
  const [showIosPwa, setShowIosPwa] = useState(false);
  const [pwaDismissed, setPwaDismissed] = useState(true);

  useEffect(() => {
    const ua = navigator.userAgent || '';
    const touch = navigator.maxTouchPoints || 0;
    const detected = detectInAppBrowser(ua);
    if (detected && sessionStorage.getItem('inAppDismissed') !== '1') {
      setInApp(detected);
    }

    const standalone = window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true;
    const dismissed = isDismissedRecently(localStorage.getItem(PWA_DISMISS_KEY));
    setPwaDismissed(standalone || dismissed || Boolean(detected));

    if (!standalone && !dismissed && !detected && isIosDevice(ua, touch)) {
      setShowIosPwa(true);
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallEvent(e);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setShowIosPwa(false);
      setPwaDismissed(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (pathname?.endsWith('/display')) return null;

  async function copyCurrentUrl() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  function dismissInApp() {
    sessionStorage.setItem('inAppDismissed', '1');
    setInApp(null);
  }

  function dismissPwa() {
    localStorage.setItem(PWA_DISMISS_KEY, String(Date.now()));
    setPwaDismissed(true);
    setShowIosPwa(false);
  }

  async function triggerInstall() {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') {
      setInstallEvent(null);
      setPwaDismissed(true);
    }
  }

  const showPwa = !pwaDismissed && (Boolean(installEvent) || showIosPwa);

  return (
    <>
      {inApp && (
        <div className="app-banner top" role="status">
          <span>
            📱 กำลังเปิดผ่าน <b>{inApp}</b> — กดจุด 3 จุด (⋯) แล้วเลือก <b>&ldquo;เปิดในเบราว์เซอร์&rdquo;</b> เพื่อเสียงลื่นและไม่หลุดห้อง
          </span>
          <button type="button" className="ghost" onClick={copyCurrentUrl}>
            {copied ? '✓ คัดลอกแล้ว' : '📋 คัดลอกลิงก์'}
          </button>
          <button type="button" className="ghost" aria-label="ปิดคำเตือน" onClick={dismissInApp}>✕</button>
        </div>
      )}

      {showPwa && (
        <div className="app-banner bottom" role="region" aria-label="ติดตั้งแอป">
          <span>
            <b>📲 ติดตั้ง Party Queue</b>
            <br />
            <small>
              {showIosPwa
                ? 'กดปุ่ม แชร์ ใน Safari แล้วเลือก "เพิ่มไปยังหน้าจอโฮม"'
                : 'เปิดเต็มจอจากหน้าจอโฮมได้ทันที ไม่ต้องพิมพ์ลิงก์ใหม่'}
            </small>
          </span>
          {installEvent && (
            <button type="button" onClick={triggerInstall}>ติดตั้งแอป</button>
          )}
          <button type="button" className="ghost" aria-label="ปิดคำแนะนำติดตั้งแอป" onClick={dismissPwa}>✕</button>
        </div>
      )}
    </>
  );
}

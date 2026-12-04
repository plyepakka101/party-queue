'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

export function createWakeLockManager(nav = globalThis.navigator, doc = globalThis.document) {
  let sentinel = null;
  let wanted = false;
  let onChange = () => {};

  const supported = () => Boolean(nav?.wakeLock?.request);

  async function request() {
    if (!wanted || !supported() || sentinel) return Boolean(sentinel);
    if (doc?.visibilityState && doc.visibilityState !== 'visible') return false;
    try {
      const lock = await nav.wakeLock.request('screen');
      if (!wanted) {
        await lock.release?.().catch?.(() => {});
        return false;
      }
      sentinel = lock;
      onChange(true);
      lock.addEventListener?.('release', () => {
        if (sentinel === lock) sentinel = null;
        onChange(false);
      });
      return true;
    } catch {
      onChange(false);
      return false;
    }
  }

  async function release() {
    const lock = sentinel;
    sentinel = null;
    if (lock) await lock.release?.().catch?.(() => {});
    onChange(false);
  }

  function handleVisibility() {
    if (doc?.visibilityState === 'visible' && wanted) request();
  }

  return {
    supported,
    subscribe(cb) {
      onChange = cb;
      doc?.addEventListener?.('visibilitychange', handleVisibility);
      return () => {
        wanted = false;
        doc?.removeEventListener?.('visibilitychange', handleVisibility);
        release();
      };
    },
    async setWanted(next) {
      wanted = Boolean(next);
      if (wanted) return request();
      await release();
      return false;
    },
  };
}

export function useWakeLock(defaultEnabled = false) {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(defaultEnabled);
  const [active, setActive] = useState(false);
  const manager = useRef(null);

  useEffect(() => {
    const m = createWakeLockManager();
    manager.current = m;
    setSupported(m.supported());
    const unsubscribe = m.subscribe(setActive);
    return () => {
      unsubscribe();
      manager.current = null;
    };
  }, []);

  useEffect(() => {
    manager.current?.setWanted(enabled);
  }, [enabled, supported]);

  const toggle = useCallback(() => {
    if (active) {
      setEnabled(false);
    } else {
      setEnabled(true);
      manager.current?.setWanted(true);
    }
  }, [active]);

  return { supported, enabled, active, setEnabled, toggle };
}

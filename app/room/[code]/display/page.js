'use client';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import Idle from '../../../Idle.js';
import StageEffects from '../StageEffects.js';
import MicMeter from '../MicMeter.js';
import LyricsOverlay from '../LyricsOverlay.js';
import { formatUpNextTicker } from '../../../../lib/queue.js';
import { mapShortcut } from '../../../../lib/shortcuts.js';
import { seekTarget, estimatePosition, calibrateLead, clampOffset } from '../../../../lib/sync.js';
import { useRoomLive } from '../../../../lib/useRoomLive.js';
import { useWakeLock } from '../../../../lib/useWakeLock.js';

// Second screen: same video as the main screen, always muted.
export default function Display({ params }) {
  const code = use(params).code.toUpperCase();
  const box = useRef(null);
  const player = useRef(null);
  const loaded = useRef(null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState({ playing: null, queue: [] });
  const [error, setError] = useState('');
  const [showLyrics, setShowLyrics] = useState(false);
  const [lyricSize, setLyricSize] = useState('md');
  const [qr, setQr] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const wakeLock = useWakeLock(true);
  const [offset, setOffset] = useState(0); // manual per-device nudge, seconds
  const stateRef = useRef(state);
  const offsetRef = useRef(0);
  const leadRef = useRef(0); // learned buffering lead for this device
  const lastSeek = useRef(0);
  const calibrated = useRef(true);
  stateRef.current = state;
  offsetRef.current = offset;
  const getPlaybackTime = useCallback(() => player.current?.getCurrentTime?.() ?? null, []);

  useEffect(() => {
    try {
      setOffset(clampOffset(localStorage.getItem('pq-sync-offset')));
    } catch {}
  }, []);

  const nudge = (delta) => setOffset((cur) => {
    const next = clampOffset(cur + delta);
    try { localStorage.setItem('pq-sync-offset', String(next)); } catch {}
    return next;
  });

  useEffect(() => {
    QRCode.toDataURL(`${window.location.origin}/room/${code}`, { margin: 1, width: 320 }).then(setQr);
    const onKey = (e) => {
      const act = mapShortcut(e);
      if (act === 'qr') { e.preventDefault(); setQrOpen((v) => !v); }
      else if (act === 'close') setQrOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [code]);

  useEffect(() => {
    const create = () => {
      const el = document.createElement('div');
      box.current.appendChild(el);
      player.current = new window.YT.Player(el, {
        playerVars: { playsinline: 1, controls: 0, mute: 1 },
        events: { onReady: () => { player.current.mute(); setReady(true); } },
      });
    };
    if (window.YT?.Player) create();
    else {
      window.onYouTubeIframeAPIReady = create;
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      document.body.appendChild(script);
    }
    return () => player.current?.destroy?.();
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/rooms/${code}`, { cache: 'no-store' }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data) setState({ ...data, fetchedAt: Date.now() });
    setError(res?.ok ? '' : data?.error ?? 'เชื่อมต่อไม่ได้');
  }, [code]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useRoomLive(code, refresh, { fast: true });

  useEffect(() => {
    if (!ready) return;
    const p = player.current;
    const { playing, sync, fetchedAt } = state;
    if (!playing) {
      if (loaded.current) p.stopVideo();
      loaded.current = null;
      return;
    }
    const since = (Date.now() - fetchedAt) / 1000;
    if (loaded.current !== playing.id) {
      loaded.current = playing.id;
      lastSeek.current = Date.now();
      const start = seekTarget(sync, since, 0, 0, leadRef.current);
      p.loadVideoById(playing.video_id, start === null ? 0 : start + offsetRef.current);
      return;
    }
    if (!sync) return;
    const isPlaying = p.getPlayerState() === 1;
    if (sync.playing && !isPlaying) p.playVideo();
    if (!sync.playing && isPlaying) p.pauseVideo();
  }, [ready, state]);

  // Keep the drift small between server updates: check twice a second against the
  // latest known position of the main screen instead of waiting for the next fetch.
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      const p = player.current;
      const { playing, sync, fetchedAt } = stateRef.current;
      if (!p?.getCurrentTime || !playing || !sync?.playing || loaded.current !== playing.id) return;
      if (p.getPlayerState() !== 1) return; // buffering or paused: nothing to measure
      const since = (Date.now() - fetchedAt) / 1000;
      const local = p.getCurrentTime();
      const sinceSeek = Date.now() - lastSeek.current;
      const aimed = (estimatePosition(sync, since) ?? local) + offsetRef.current;

      // ~1.5s after a seek has settled, the remaining gap is this device's latency
      if (lastSeek.current && sinceSeek > 1500 && sinceSeek < 2500 && !calibrated.current) {
        calibrated.current = true;
        leadRef.current = calibrateLead(leadRef.current, aimed - local);
      }
      if (sinceSeek < 2500) return; // let a fresh seek finish buffering
      const target = seekTarget({ ...sync, position: sync.position + offsetRef.current }, since, local, undefined, leadRef.current);
      if (target !== null) {
        lastSeek.current = Date.now();
        calibrated.current = false;
        p.seekTo(target, true);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [ready]);

  return (
    <div
      className="display"
      data-theme={state.settings?.theme || 'default'}
      onDoubleClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}
    >
      <div className="player" ref={box} />
      {!state.playing && state.queue[0] && state.settings?.intermission !== 0 ? (
        <div className="intermission-card" role="status">
          <span className="intermission-kicker">🎤 เตรียมถือไมค์! คิวถัดไป</span>
          <strong>{state.settings?.mysteryMode ? '??? เพลงปริศนา' : state.queue[0].title}</strong>
          <p>ขอโดย: <b>{state.queue[0].nickname}</b></p>
          <div className="intermission-count">
            {state.settings?.intermission === -1 ? '⏸ รอเจ้าของห้องกดเริ่ม' : 'กำลังจะเริ่มเล่น...'}
          </div>
        </div>
      ) : !state.playing && <Idle text={error || `ห้อง ${code} · รอเพลง`} />}
      <LyricsOverlay title={state.playing?.title} enabled={showLyrics} getTime={getPlaybackTime} size={lyricSize} />
      <StageEffects events={state.events} />
      <MicMeter enabled={false} playing={state.playing} events={state.events} />
      {qrOpen && qr && (
        <div className="qr-modal" role="dialog" aria-modal="true" onClick={() => setQrOpen(false)}>
          <div className="qr-modal-card" onClick={(e) => e.stopPropagation()}>
            <span className="chip">📱 สแกนเพื่อต่อคิวเพลง (กด 0 เพื่อปิด)</span>
            <h2>รหัสห้อง <b>{code}</b></h2>
            <img src={qr} alt={`QR ห้อง ${code}`} />
            <button type="button" onClick={() => setQrOpen(false)}>✕ ปิด</button>
          </div>
        </div>
      )}
      <div className="caption">
        <span>{state.playing ? `♪ ${state.playing.title} (${state.playing.nickname})` : `ห้อง ${code}`}</span>
        <span className="up-next-caption">
          {state.queue.length > 0
            ? `ถัดไป: ${formatUpNextTicker(state.queue, 3, Boolean(state.settings?.mysteryMode))}`
            : 'ดับเบิลคลิกแถบนี้เพื่อเต็มจอ'}
        </span>
        <button
          type="button"
          className={qrOpen ? '' : 'ghost'}
          onClick={(e) => { e.stopPropagation(); setQrOpen((v) => !v); }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          📱 QR (0)
        </button>
        <button
          type="button"
          className={showLyrics ? '' : 'ghost'}
          onClick={(e) => { e.stopPropagation(); setShowLyrics((v) => !v); }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {showLyrics ? '📝 เนื้อเพลง: เปิด' : '📝 เนื้อเพลง'}
        </button>
        {showLyrics && (
          <button
            type="button"
            className="ghost"
            onClick={(e) => {
              e.stopPropagation();
              const order = ['sm', 'md', 'lg'];
              setLyricSize((cur) => order[(order.indexOf(cur) + 1) % order.length]);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            🔤 {lyricSize === 'sm' ? 'S' : lyricSize === 'lg' ? 'L' : 'M'}
          </button>
        )}
        <span className="sync-nudge" onDoubleClick={(e) => e.stopPropagation()} title="ปรับให้ภาพตรงกับจอหลัก">
          <button type="button" className="ghost" aria-label="เร็วขึ้น 0.25 วินาที" onClick={(e) => { e.stopPropagation(); nudge(0.25); }}>⏩</button>
          <small>{offset > 0 ? '+' : ''}{offset.toFixed(2)}s</small>
          <button type="button" className="ghost" aria-label="ช้าลง 0.25 วินาที" onClick={(e) => { e.stopPropagation(); nudge(-0.25); }}>⏪</button>
        </span>
        {wakeLock.supported && (
          <button
            type="button"
            className={wakeLock.active ? '' : 'ghost'}
            onClick={(e) => { e.stopPropagation(); wakeLock.toggle(); }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {wakeLock.active ? '💡 จอไม่ดับ' : '💡 เปิดจอไม่ดับ'}
          </button>
        )}
      </div>
    </div>
  );
}

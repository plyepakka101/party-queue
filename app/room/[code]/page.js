'use client';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import Player from './Player.js';
import StageEffects from './StageEffects.js';
import LyricsOverlay from './LyricsOverlay.js';
import MicMeter from './MicMeter.js';
import Idle from '../../Idle.js';
import { REACTIONS } from '../../../lib/effects.js';
import { INTERMISSION_OPTIONS, intermissionBadge } from '../../../lib/intermission.js';
import { formatDuration, formatHistoryText, formatUpNextTicker, parsePlaylistId, parseVideoId } from '../../../lib/queue.js';
import { computePartyRecap, renderRecapPng } from '../../../lib/recap.js';
import { QUICK_PICKS, pushRecentSearch } from '../../../lib/picks.js';
import { mapShortcut } from '../../../lib/shortcuts.js';
import { THEMES } from '../../../lib/themes.js';
import { useRoomLive } from '../../../lib/useRoomLive.js';
import { useWakeLock } from '../../../lib/useWakeLock.js';

export default function Room({ params }) {
  const code = use(params).code.toUpperCase();
  const [state, setState] = useState({ playing: null, queue: [], history: [] });
  const [hostToken, setHostToken] = useState(null);
  const [started, setStarted] = useState(false);
  const [nickname, setNickname] = useState('');
  const [text, setText] = useState('');
  const [shout, setShout] = useState('');
  const [results, setResults] = useState([]);
  const [searchSource, setSearchSource] = useState('');
  const [lastQuery, setLastQuery] = useState('');
  const [library, setLibrary] = useState([]);
  const [libraryFilter, setLibraryFilter] = useState('');
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState('');
  const [qr, setQr] = useState('');
  const [karaoke, setKaraoke] = useState(false);
  const [favorites, setFavorites] = useState([]);
  const [recent, setRecent] = useState([]);
  const [tv, setTv] = useState(false);
  const [remoteToken, setRemoteToken] = useState(null);
  const [remoteQr, setRemoteQr] = useState('');
  const [canListen, setCanListen] = useState(false);
  const [listening, setListening] = useState(false);
  const [autoFade, setAutoFade] = useState(true);
  const [showLyrics, setShowLyrics] = useState(false);
  const [lyricOffset, setLyricOffset] = useState(0);
  const [micScoring, setMicScoring] = useState(false);
  const [intermissionLeft, setIntermissionLeft] = useState(null);
  const [pin, setPin] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [audio, setAudio] = useState({ volume: 100, muted: false });
  const wakeLock = useWakeLock(false);
  const controls = useRef(null);
  const lastSeq = useRef(null);
  const status = useRef(null);
  const searchInput = useRef(null);
  // hostToken: this screen plays the music. remoteToken: the owner's phone.
  const admin = hostToken || remoteToken;
  const userId = useRef('');
  const current = useRef(null);
  const autoDjCooldown = useRef(0);
  current.current = state.playing?.id ?? null;

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/rooms/${code}`, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setState(data);
    else setMessage(data.error ?? 'เชื่อมต่อไม่ได้');
  }, [code]);

  const send = useCallback(async (body) => {
    const res = await fetch(`/api/rooms/${code}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pin ? { pin, ...body } : body),
    });
    const data = await res.json().catch(() => ({}));
    if (data?.pinRequired) setPinUnlocked(false);
    if (!res.ok) setMessage(data.error ?? 'ทำรายการไม่สำเร็จ');
    await refresh();
    return res.ok ? data : null;
  }, [code, pin, refresh]);

  const next = useCallback(
    () => {
      setIntermissionLeft(null);
      return send({ action: 'next', hostToken: admin, currentId: current.current });
    },
    [send, admin],
  );

  const handleSongEnd = useCallback(() => {
    const mode = state.settings?.intermission ?? 0;
    if (mode !== 0 && state.queue.length > 0) {
      setIntermissionLeft(mode);
      return send({ action: 'next', hostToken: admin, currentId: current.current, pauseNext: true });
    }
    return next();
  }, [state.settings?.intermission, state.queue.length, send, admin, next]);

  useEffect(() => {
    userId.current = localStorage.getItem('userId') || Math.random().toString(36).slice(2);
    localStorage.setItem('userId', userId.current);
    setNickname(localStorage.getItem('nickname') || '');
    const savedHost = localStorage.getItem(`host:${code}`);
    setHostToken(savedHost);
    if (savedHost) wakeLock.setEnabled(true);
    // a remote link carries the owner token after "#", which is never sent to the server
    const fromLink = new URLSearchParams(window.location.hash.slice(1)).get('remote');
    if (fromLink) {
      localStorage.setItem(`remote:${code}`, fromLink);
      history.replaceState(null, '', window.location.pathname);
    }
    setRemoteToken(localStorage.getItem(`remote:${code}`));
    const savedPin = localStorage.getItem(`pin:${code}`) || '';
    if (savedPin) {
      setPin(savedPin);
      setPinInput(savedPin);
      setPinUnlocked(true);
    }
    setCanListen(Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    setAutoFade(localStorage.getItem('autoFade') !== '0');
    setShowLyrics(localStorage.getItem('showLyrics') === '1');
    try { setFavorites(JSON.parse(localStorage.getItem('favorites')) ?? []); } catch {}
    try { setRecent(JSON.parse(localStorage.getItem('recentSearches')) ?? []); } catch {}
    QRCode.toDataURL(window.location.href, { margin: 1 }).then(setQr);
    refresh();
    fetch('/api/songs?limit=30')
      .then((r) => r.json())
      .then((d) => setLibrary(d.results ?? []))
      .catch(() => {});
  }, [code, refresh]);

  const live = useRoomLive(code, refresh, { fast: Boolean(hostToken) });

  // host: start the next song when nothing is playing (respecting intermission & Auto-DJ)
  useEffect(() => {
    if (!started || state.playing) {
      if (state.playing) setIntermissionLeft(null);
      return;
    }
    if (!state.queue.length) {
      setIntermissionLeft(null);
      if (state.settings?.autoDj && Date.now() - autoDjCooldown.current > 8000) {
        autoDjCooldown.current = Date.now();
        next();
      }
      return;
    }
    const mode = state.settings?.intermission ?? 0;
    if (mode === 0) {
      next();
    } else if (intermissionLeft === null) {
      setIntermissionLeft(mode);
    }
  }, [started, state.playing, state.queue.length, state.settings?.intermission, state.settings?.autoDj, intermissionLeft, next]);

  // host: tick down intermission countdown and start song at 0
  useEffect(() => {
    if (!started || state.playing || !state.queue.length) return;
    if (typeof intermissionLeft !== 'number' || intermissionLeft <= 0) return;
    const timer = setTimeout(() => {
      if (intermissionLeft <= 1) next();
      else setIntermissionLeft((v) => (typeof v === 'number' && v > 0 ? v - 1 : v));
    }, 1000);
    return () => clearTimeout(timer);
  }, [started, state.playing, state.queue.length, intermissionLeft, next]);

  function run(command) {
    if (command === 'play') {
      setStarted(true);
      if (!state.playing && state.queue.length && intermissionLeft !== null) {
        next();
        return;
      }
    }
    controls.current?.(command);
  }
  const control = (command) =>
    hostToken ? run(command) : send({ action: 'control', command, hostToken: remoteToken });

  // host: apply a new command from the phone remote (ignore the one from before this page opened)
  useEffect(() => {
    if (!hostToken || !state.control) return;
    const { seq, name } = state.control;
    if (lastSeq.current !== null && seq !== lastSeq.current) run(name);
    lastSeq.current = seq;
  }, [hostToken, state.control?.seq]);

  // host: report the position so the second screen can follow
  useEffect(() => {
    if (!hostToken) return;
    const timer = setInterval(() => {
      const now = status.current?.();
      if (!now || !current.current) return;
      fetch(`/api/rooms/${code}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync', hostToken, currentId: current.current, ...now }),
      }).catch(() => {});
    }, 2000);
    return () => clearInterval(timer);
  }, [code, hostToken]);

  function showRemoteQr() {
    if (remoteQr) return setRemoteQr('');
    const link = `${window.location.origin}/room/${code}#remote=${hostToken}`;
    QRCode.toDataURL(link, { margin: 1 }).then(setRemoteQr);
  }

  async function sendShout(e) {
    e.preventDefault();
    if (!shout.trim()) return;
    if (await send({ action: 'shout', text: shout, nickname, userId: userId.current, hostToken: admin })) {
      setShout('');
      setMessage('ส่งข้อความขึ้นจอแล้ว');
    }
  }

  async function add(videoId, title, duration) {
    setMessage('');
    const data = await send({ action: 'add', videoId, title, duration, userId: userId.current, nickname, hostToken: admin });
    if (data) {
      setText('');
      setResults([]);
      setSearchSource('');
      setMessage(data.message ?? 'เพิ่มเข้าคิวแล้ว');
      fetch('/api/songs?limit=30')
        .then((r) => r.json())
        .then((d) => setLibrary(d.results ?? []))
        .catch(() => {});
    }
  }

  // favorites are kept on this device only, no account needed
  function toggleFavorite(videoId, title) {
    const list = favorites.some((f) => f.videoId === videoId)
      ? favorites.filter((f) => f.videoId !== videoId)
      : [...favorites, { videoId, title }];
    setFavorites(list);
    localStorage.setItem('favorites', JSON.stringify(list));
  }
  const star = (videoId, title) => (
    <button type="button" aria-label="เพลงโปรด" onClick={() => toggleFavorite(videoId, title)}>
      {favorites.some((f) => f.videoId === videoId) ? '★' : '☆'}
    </button>
  );

  function toggleTv() {
    if (!tv) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen();
    setTv(!tv);
    window.scrollTo(0, 0);
  }

  function toggleAutoFade() {
    const next = !autoFade;
    setAutoFade(next);
    localStorage.setItem('autoFade', next ? '1' : '0');
  }

  function toggleLyrics() {
    const next = !showLyrics;
    setShowLyrics(next);
    localStorage.setItem('showLyrics', next ? '1' : '0');
  }

  const getPlaybackTime = useCallback(() => status.current?.()?.position ?? null, []);

  const { voters = [], settings, history = [], pending = [], banned = [] } = state;
  const voted = voters.includes(userId.current);
  const setting = (key, value) => send({
    action: 'settings',
    hostToken: admin,
    ...settings,
    [key]: ['locked', 'autoDj', 'requireApproval', 'mysteryMode'].includes(key)
      ? Boolean(value)
      : key === 'theme' || key === 'roomPin'
        ? value
        : Number(value),
  });

  async function toggleRoomPin(enabled) {
    if (!enabled) {
      if (await setting('roomPin', null)) {
        setPin('');
        setPinInput('');
        localStorage.removeItem(`pin:${code}`);
        setMessage('ปิดระบบรหัส PIN แล้ว');
      }
      return;
    }
    const candidate = /^\d{4}$/.test(pinInput)
      ? pinInput
      : String(Math.floor(1000 + Math.random() * 9000));
    if (await setting('roomPin', candidate)) {
      setPin(candidate);
      setPinInput(candidate);
      localStorage.setItem(`pin:${code}`, candidate);
      setMessage(`เปิดใช้รหัส PIN ห้อง: ${candidate}`);
    }
  }

  async function saveRoomPin(e) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinInput)) return setMessage('รหัส PIN ต้องเป็นตัวเลข 4 หลัก');
    if (await setting('roomPin', pinInput)) {
      setPin(pinInput);
      localStorage.setItem(`pin:${code}`, pinInput);
      setMessage(`ตั้งรหัส PIN เป็น ${pinInput} แล้ว`);
    }
  }

  async function unlockWithPin(e) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinInput)) return setMessage('กรุณากรอกตัวเลข 4 หลัก');
    const ok = await send({ action: 'verify-pin', pin: pinInput });
    if (ok) {
      setPin(pinInput);
      setPinUnlocked(true);
      localStorage.setItem(`pin:${code}`, pinInput);
      setMessage('ปลดล็อกห้องด้วย PIN แล้ว');
    }
  }

  async function banGuest(targetId, targetName) {
    if (!window.confirm(`เตะและลบเพลงรอคิวทั้งหมดของ "${targetName}"?`)) return;
    if (await send({ action: 'ban', userId: targetId, hostToken: admin })) {
      setMessage(`จำกัดสิทธิ์ "${targetName}" และลบคิวแล้ว`);
    }
  }

  async function clearQueue() {
    if (!window.confirm('ล้างเพลงที่รอคิวทั้งหมด?')) return;
    if (await send({ action: 'clear', hostToken: admin })) setMessage('ล้างคิวเพลงแล้ว');
  }

  async function copyRoomLink() {
    const link = `${window.location.origin}/room/${code}`;
    try {
      await navigator.clipboard.writeText(link);
      setMessage('คัดลอกลิงก์ห้องแล้ว');
    } catch {
      setMessage('คัดลอกลิงก์ไม่สำเร็จ');
    }
  }

  async function shareRoom() {
    const url = `${window.location.origin}/room/${code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Party Queue — ห้อง ${code}`, text: `เข้าห้องต่อคิวเพลง รหัส ${code}`, url });
        return;
      } catch {}
    }
    await copyRoomLink();
  }

  function downloadQr() {
    if (!qr) return;
    const a = document.createElement('a');
    a.href = qr;
    a.download = `party-queue-${code}-qr.png`;
    a.click();
  }

  useEffect(() => {
    if (!hostToken) return;
    const onKeyDown = (e) => {
      const action = mapShortcut(e);
      if (!action) return;
      e.preventDefault();
      if (action === 'toggle-play') run(status.current?.()?.playing ? 'pause' : 'play');
      else if (action === 'next') next();
      else if (action === 'vol-up' || action === 'vol-down' || action === 'mute') run(action);
      else if (action === 'tv') toggleTv();
      else if (action === 'search') searchInput.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hostToken, tv, next]);

  async function copyHistory() {
    const out = formatHistoryText(code, history);
    try {
      await navigator.clipboard.writeText(out);
      setMessage('คัดลอกประวัติเพลงแล้ว');
    } catch {
      setMessage('คัดลอกไม่สำเร็จ ลองกดดาวน์โหลด .TXT แทน');
    }
  }

  function exportHistory() {
    const blob = new Blob([formatHistoryText(code, history)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `party-queue-${code}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadRecapCard() {
    const recap = computePartyRecap(code, history, state.playing);
    if (!recap.totalSongs) return;
    const png = renderRecapPng(recap);
    const a = document.createElement('a');
    a.href = png;
    a.download = `party-recap-${code}.png`;
    a.click();
    setMessage('ดาวน์โหลดการ์ดสรุปปาร์ตี้แล้ว');
  }

  async function importPlaylist(url, mode = 'queue') {
    if (!url.trim() || importing) return;
    setImporting(true);
    setMessage('กำลังดึงเพลงจาก YouTube Playlist...');
    try {
      const res = await fetch(`/api/playlist?url=${encodeURIComponent(url.trim())}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.results?.length) {
        setMessage(data.error ?? 'ไม่พบเพลงใน Playlist นี้');
        return;
      }
      const out = await send({
        action: 'import',
        hostToken: admin,
        mode,
        items: data.results,
        userId: userId.current,
        nickname,
      });
      if (out) {
        setPlaylistUrl('');
        setText('');
        const label = mode === 'library' ? 'เก็บเข้าคลังเพลงแล้ว' : 'เพิ่มเข้าคิวแล้ว';
        setMessage(`นำเข้า ${out.added} เพลง (${label}${out.skipped ? `, ข้าม ${out.skipped}` : ''})`);
        fetch('/api/songs?limit=30')
          .then((r) => r.json())
          .then((d) => setLibrary(d.results ?? []))
          .catch(() => {});
      }
    } finally {
      setImporting(false);
    }
  }

  async function search(query, forceYoutube = false) {
    setMessage('');
    const videoId = parseVideoId(query);
    if (videoId) return add(videoId);
    if (admin && parsePlaylistId(query)) return importPlaylist(query, 'queue');
    const trimmed = query.trim();
    if (!trimmed) return;
    setLastQuery(trimmed);
    setRecent((prev) => {
      const nextList = pushRecentSearch(prev, trimmed);
      localStorage.setItem('recentSearches', JSON.stringify(nextList));
      return nextList;
    });
    const qParam = encodeURIComponent(karaoke ? `${trimmed} คาราโอเกะ` : trimmed);
    const res = await fetch(`/api/search?q=${qParam}${forceYoutube ? '&force=1' : ''}`);
    const data = await res.json().catch(() => ({}));
    setResults(data.results ?? []);
    setSearchSource(data.source ?? '');
    setMessage(data.error ?? '');
  }

  function submit(e) {
    e.preventDefault();
    search(text);
  }

  function listen() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new Recognition();
    recognition.lang = 'th-TH';
    recognition.onresult = (e) => {
      const heard = e.results[0][0].transcript;
      setText(heard);
      search(heard);
    };
    recognition.onerror = () => setMessage('ฟังเสียงไม่ได้ ตรวจสิทธิ์ไมโครโฟน หรือพิมพ์แทน');
    recognition.onend = () => setListening(false);
    setListening(true);
    setMessage('');
    recognition.start();
  }

  return (
    <main
      className={[hostToken && 'host', tv && 'tv'].filter(Boolean).join(' ')}
      data-theme={settings?.theme || 'default'}
    >
      <header className="bar">
        <a className="brand" href="/"><img src="/icon-192.png" alt="" />Party Queue</a>
        <span className="chip">ห้อง <b>{code}</b></span>
        {remoteToken && !hostToken && <span className="chip">📱 รีโมต</span>}
        <span className="chip">🎵 รอคิว {state.queue.length}</span>
        {live && <span className="chip">⚡ สด</span>}
        {settings?.maxDuration > 0 && (
          <span className="chip">⏱️ ไม่เกิน {Math.round(settings.maxDuration / 60)} นาที</span>
        )}
        {settings?.intermission !== 0 && settings?.intermission !== undefined && (
          <span className="chip">{intermissionBadge(settings.intermission)}</span>
        )}
        {settings?.autoDj && <span className="chip">🎧 Auto-DJ</span>}
        {settings?.requireApproval && <span className="chip">✅ รออนุมัติ</span>}
        {settings?.hasPin && <span className="chip">🔐 PIN{admin && pin ? `: ${pin}` : ''}</span>}
        {settings?.mysteryMode && <span className="chip">🎲 เพลงปริศนา</span>}
        {settings?.locked && <span className="chip">🔒 ปิดรับคิว</span>}
      </header>

      <section className="left panel">
        {hostToken && (
          <div className="stage">
            <Player
              videoId={state.playing?.video_id}
              itemId={state.playing?.id}
              onEnd={handleSongEnd}
              controls={controls}
              status={status}
              autoFade={autoFade}
              onAudioChange={setAudio}
            />
            {!state.playing && intermissionLeft !== null && state.queue[0] ? (
              <div className="intermission-card" role="status">
                <span className="intermission-kicker">🎤 เตรียมถือไมค์! คิวถัดไป</span>
                <strong>{settings?.mysteryMode ? '??? เพลงปริศนา' : state.queue[0].title}</strong>
                <p>ขอโดย: <b>{state.queue[0].nickname}</b></p>
                <div className="intermission-count">
                  {intermissionLeft === -1 ? '⏸ รอเจ้าของห้องกดเริ่ม' : `เริ่มใน ${intermissionLeft} วินาที`}
                </div>
                <button type="button" onClick={next}>▶ เริ่มร้องเลย</button>
              </div>
            ) : !state.playing && <Idle text="สแกน QR แล้วส่งเพลงแรกได้เลย" />}
            <LyricsOverlay title={state.playing?.title} enabled={showLyrics} getTime={getPlaybackTime} offset={lyricOffset} />
            {tv && state.queue.length > 0 && (
              <div className="up-next-bar" aria-live="polite">
                <b>คิวถัดไป:</b> <span>{formatUpNextTicker(state.queue, 3, Boolean(settings?.mysteryMode))}</span>
              </div>
            )}
            <MicMeter
              enabled={micScoring}
              playing={state.playing}
              onError={(err) => { setMicScoring(false); setMessage(err); }}
            />
            <StageEffects events={state.events} />
          </div>
        )}

        <p>กำลังเล่น: {state.playing ? `${state.playing.title} (${state.playing.nickname})` : '—'}</p>

        {admin && (
          <div className="row wrap">
            <button onClick={() => control('play')}>▶ {hostToken && !started ? 'แตะเพื่อเริ่มเล่น' : 'เล่น'}</button>
            <button onClick={() => control('pause')}>⏸ พัก</button>
            <button onClick={() => control('restart')}>⏮ เริ่มใหม่</button>
            <button onClick={() => control('stop')}>⏹ หยุด</button>
            <button onClick={next}>⏭ ข้าม</button>
            <button className="ghost" onClick={() => control('vol-down')}>🔉 เสียง-</button>
            <button className="ghost" onClick={() => control('vol-up')}>🔊 เสียง+{hostToken ? ` (${audio.muted ? 'ปิด' : `${audio.volume}%`})` : ''}</button>
            <button className="ghost" onClick={() => control('mute')}>{hostToken && audio.muted ? '🔈 เปิดเสียง' : '🔇 ปิดเสียง'}</button>
            {hostToken && (
              <button className={autoFade ? '' : 'ghost'} onClick={toggleAutoFade}>
                {autoFade ? '🌊 Auto-Fade: เปิด' : '🌊 Auto-Fade: ปิด'}
              </button>
            )}
            {hostToken && (
              <button className={showLyrics ? '' : 'ghost'} onClick={toggleLyrics}>
                {showLyrics ? '📝 เนื้อเพลง: เปิด' : '📝 เนื้อเพลง: ปิด'}
              </button>
            )}
            {hostToken && showLyrics && (
              <>
                <button type="button" className="ghost" onClick={() => setLyricOffset((o) => Number((o - 0.5).toFixed(1)))}>⏪ -0.5วิ</button>
                <button type="button" className="ghost" onClick={() => setLyricOffset((o) => Number((o + 0.5).toFixed(1)))}>⏩ +0.5วิ ({lyricOffset >= 0 ? `+${lyricOffset}` : lyricOffset}s)</button>
              </>
            )}
            {hostToken && (
              <button className={micScoring ? '' : 'ghost'} onClick={() => setMicScoring((v) => !v)}>
                {micScoring ? '🎤 คะแนนไมค์: เปิด' : '🎤 คะแนนไมค์: ปิด'}
              </button>
            )}
            {hostToken && <button onClick={toggleTv}>{tv ? '✕ ออกจากโหมดทีวี' : '📺 โหมดทีวี'}</button>}
            {hostToken && <button onClick={() => window.open(`/room/${code}/display`, 'display', 'width=960,height=600')}>🖥️ จอที่ 2</button>}
            {hostToken && wakeLock.supported && (
              <button className={wakeLock.active ? '' : 'ghost'} onClick={wakeLock.toggle}>
                {wakeLock.active ? '💡 จอไม่ดับ: เปิด' : '💡 จอไม่ดับ: ปิด'}
              </button>
            )}
          </div>
        )}

        {state.playing && settings && (
          <button disabled={voted} onClick={() => send({ action: 'vote', userId: userId.current, currentId: state.playing.id })}>
            {voted ? 'โหวตแล้ว' : '🙅 โหวตข้ามเพลง'} ({voters.length}/{settings.skipVotes})
          </button>
        )}

        <div className="fx-controls">
          <div className="row wrap">
            {REACTIONS.map((emoji) => (
              <button
                type="button"
                className="ghost fx-btn"
                key={emoji}
                onClick={() => send({ action: 'react', emoji, nickname, userId: userId.current, hostToken: admin })}
              >
                {emoji}
              </button>
            ))}
          </div>
          <form className="row" onSubmit={sendShout}>
            <input
              value={shout}
              maxLength={80}
              onChange={(e) => setShout(e.target.value)}
              placeholder="💬 ส่งข้อความวิ่งขึ้นจอทีวี..."
            />
            <button>ส่ง</button>
          </form>
        </div>

        {admin && settings && (
          <details>
            <summary>⚙️ ตั้งค่าห้อง</summary>
            <label className="row">
              <span>เพลงที่รอคิวได้ต่อคน</span>
              <select value={settings.maxPerUser} onChange={(e) => setting('maxPerUser', e.target.value)}>
                {[1, 2, 3, 5, 10, 0].map((n) => <option key={n} value={n}>{n || 'ไม่จำกัด'}</option>)}
              </select>
            </label>
            <label className="row">
              <span>จำนวนโหวตเพื่อข้ามเพลง</span>
              <select value={settings.skipVotes} onChange={(e) => setting('skipVotes', e.target.value)}>
                {[1, 2, 3, 4, 5, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label className="row">
              <span>ความยาวเพลงสูงสุด</span>
              <select value={settings.maxDuration ?? 0} onChange={(e) => setting('maxDuration', e.target.value)}>
                {[
                  [0, 'ไม่จำกัด'],
                  [300, '5 นาที'],
                  [480, '8 นาที'],
                  [600, '10 นาที'],
                  [900, '15 นาที'],
                ].map(([sec, label]) => <option key={sec} value={sec}>{label}</option>)}
              </select>
            </label>
            <label className="row">
              <span>พักคั่นก่อนเริ่มเพลง</span>
              <select value={settings.intermission ?? 0} onChange={(e) => setting('intermission', e.target.value)}>
                {INTERMISSION_OPTIONS.map(([sec, label]) => <option key={sec} value={sec}>{label}</option>)}
              </select>
            </label>
            <label className="row">
              <span>🎧 Auto-DJ (สุ่มเพลงจากคลังเมื่อคิวว่าง)</span>
              <input type="checkbox" checked={Boolean(settings.autoDj)} onChange={(e) => setting('autoDj', e.target.checked)} />
            </label>
            <label className="row">
              <span>✅ ต้องอนุมัติก่อนขึ้นคิว</span>
              <input type="checkbox" checked={Boolean(settings.requireApproval)} onChange={(e) => setting('requireApproval', e.target.checked)} />
            </label>
            <label className="row">
              <span>🔐 เปิดใช้รหัส PIN เข้าห้อง</span>
              <input type="checkbox" checked={Boolean(settings.hasPin)} onChange={(e) => toggleRoomPin(e.target.checked)} />
            </label>
            {settings.hasPin && (
              <form className="row" onSubmit={saveRoomPin}>
                <input
                  value={pinInput}
                  inputMode="numeric"
                  maxLength={4}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="รหัส PIN 4 หลัก"
                />
                <button type="submit">เปลี่ยน PIN</button>
              </form>
            )}
            <label className="row">
              <span>🎲 โหมดเพลงปริศนา (ซ่อนชื่อเพลงในคิว)</span>
              <input type="checkbox" checked={Boolean(settings.mysteryMode)} onChange={(e) => setting('mysteryMode', e.target.checked)} />
            </label>
            <label className="row">
              <span>🎨 ธีมสีห้อง</span>
              <select value={settings.theme ?? 'default'} onChange={(e) => setting('theme', e.target.value)}>
                {THEMES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
            <div className="row wrap">
              <input
                value={playlistUrl}
                onChange={(e) => setPlaylistUrl(e.target.value)}
                placeholder="📥 วางลิงก์ YouTube Playlist (สูงสุด 25 เพลง)"
              />
              <button
                type="button"
                disabled={importing || !playlistUrl.trim()}
                onClick={() => importPlaylist(playlistUrl, 'queue')}
              >
                {importing ? 'กำลังนำเข้า…' : '📥 นำเข้าคิว'}
              </button>
              <button
                type="button"
                className="ghost"
                disabled={importing || !playlistUrl.trim()}
                onClick={() => importPlaylist(playlistUrl, 'library')}
              >
                📚 เก็บเข้าคลัง
              </button>
            </div>
            {banned.length > 0 && (
              <div className="row">
                <span>ผู้ถูกจำกัดสิทธิ์ ({banned.length} คน)</span>
                <button type="button" className="ghost" onClick={() => send({ action: 'unban', hostToken: admin })}>
                  ปลดบล็อกทั้งหมด
                </button>
              </div>
            )}
            {hostToken && (
              <p><small>คีย์ลัด: Space เล่น/พัก · End ข้าม · ↑/↓ เสียง · M ปิดเสียง · F โหมดทีวี · / ค้นหา</small></p>
            )}
          </details>
        )}

        {hostToken && (
          <div className="invite">
            {qr && <img className="qr" src={qr} alt={`QR เข้าห้อง ${code}`} />}
            <div className="row wrap" style={{ justifyContent: 'center' }}>
              <button type="button" className="ghost" onClick={downloadQr}>📥 โหลด QR</button>
              <button type="button" className="ghost" onClick={copyRoomLink}>📋 คัดลอกลิงก์</button>
              <button type="button" className="ghost" onClick={shareRoom}>📤 แชร์</button>
            </div>
            <button onClick={showRemoteQr}>{remoteQr ? 'ซ่อน QR รีโมต' : '📱 QR รีโมตเจ้าของห้อง'}</button>
            {remoteQr && (
              <>
                <img className="qr" src={remoteQr} alt="QR รีโมตเจ้าของห้อง" />
                <p><small>ใครสแกน QR นี้จะควบคุมห้องได้ สแกนเสร็จแล้วกดซ่อน</small></p>
              </>
            )}
          </div>
        )}
      </section>

      <section className="right panel">
        {!admin && settings?.hasPin && !pinUnlocked && (
          <form className="row" onSubmit={unlockWithPin}>
            <input
              value={pinInput}
              inputMode="numeric"
              maxLength={4}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="🔐 กรอกรหัส PIN 4 หลักของห้องนี้"
            />
            <button type="submit">ปลดล็อก</button>
          </form>
        )}
        <input
          value={nickname}
          maxLength={30}
          placeholder="ชื่อเล่นของคุณ"
          onChange={(e) => { setNickname(e.target.value); localStorage.setItem('nickname', e.target.value); }}
        />
        {!admin && settings?.locked && <p className="error">🔒 เจ้าของห้องปิดรับคิวชั่วคราว</p>}
        <form className="row" onSubmit={submit}>
          <input ref={searchInput} value={text} onChange={(e) => setText(e.target.value)} placeholder="ชื่อเพลง หรือวางลิงก์ YouTube" />
          {canListen && (
            <button type="button" aria-label="ค้นด้วยเสียง" disabled={listening} onClick={listen}>
              {listening ? 'กำลังฟัง…' : '🎙️'}
            </button>
          )}
          <button>ส่ง</button>
        </form>
        <label><input type="checkbox" checked={karaoke} onChange={(e) => setKaraoke(e.target.checked)} /> 🎤 ค้นแบบคาราโอเกะ</label>
        {results.length === 0 && (
          <div className="picks">
            {recent.map((q) => (
              <button type="button" className="pick recent" key={`r:${q}`} onClick={() => { setText(q); search(q); }}>
                🕘 {q}
              </button>
            ))}
            {QUICK_PICKS.map((q) => (
              <button type="button" className="pick" key={q} onClick={() => { setText(q); search(q); }}>
                {q}
              </button>
            ))}
          </div>
        )}
        <p>{message}</p>

        {searchSource === 'library' && results.length > 0 && (
          <div className="row wrap">
            <small>📚 พบในคลังเพลง (ไม่เสียโควตา YouTube)</small>
            <button type="button" className="ghost" onClick={() => search(lastQuery || text, true)}>
              🔍 ค้นหาเพิ่มจาก YouTube
            </button>
          </div>
        )}
        {results.map((r) => {
          const tooLong = settings?.maxDuration > 0 && r.duration > settings.maxDuration;
          return (
            <div className="row" key={r.videoId}>
              <span>
                {r.title}
                {r.duration ? <small> ({formatDuration(r.duration)})</small> : null}
              </span>
              {star(r.videoId, r.title)}
              <button disabled={tooLong} onClick={() => add(r.videoId, r.title, r.duration)}>
                {tooLong ? 'ยาวเกิน' : 'เพิ่ม'}
              </button>
            </div>
          );
        })}

        {admin && pending.length > 0 && (
          <details open>
            <summary>📩 รออนุมัติ ({pending.length})</summary>
            {pending.map((item) => (
              <div className="row" key={item.id}>
                <span>{item.title} <small>{item.nickname}</small></span>
                <button type="button" onClick={() => send({ action: 'approve', id: item.id, hostToken: admin })}>✅ อนุมัติ</button>
                <button type="button" className="ghost" onClick={() => send({ action: 'reject', id: item.id, hostToken: admin })}>✕</button>
              </div>
            ))}
          </details>
        )}
        {!admin && pending.some((i) => i.user_id === userId.current) && (
          <details open>
            <summary>⏳ คำขอของคุณที่รออนุมัติ</summary>
            {pending.filter((i) => i.user_id === userId.current).map((item) => (
              <div className="row" key={item.id}>
                <span>{item.title}</span>
              </div>
            ))}
          </details>
        )}

        <div className="row wrap">
          <h2 style={{ marginRight: 'auto' }}>คิว ({state.queue.length})</h2>
          {admin && settings && (
            <button
              type="button"
              className={settings.locked ? '' : 'ghost'}
              onClick={() => setting('locked', !settings.locked)}
            >
              {settings.locked ? '🔒 ปิดรับคิวอยู่' : '🔓 เปิดรับคิว'}
            </button>
          )}
          {admin && state.queue.length > 0 && (
            <button type="button" className="ghost" onClick={clearQueue}>🗑️ ล้างคิว</button>
          )}
        </div>
        {state.queue.map((item, i) => {
          const votes = Array.isArray(item.upvotes) ? item.upvotes : [];
          const upvoted = votes.includes(userId.current);
          const hidden = Boolean(settings?.mysteryMode);
          return (
            <div className="row queued" key={item.id}>
              <span>
                {i + 1}. {item.priority > 0 ? '📌 ' : ''}{hidden ? '🎲 ??? เพลงปริศนา' : item.title} <small>{item.nickname}</small>
              </span>
              <button
                type="button"
                className={upvoted ? '' : 'ghost'}
                title="โหวตเชียร์เพลงนี้"
                onClick={() => send({ action: 'upvote', id: item.id, userId: userId.current, hostToken: admin })}
              >
                👍{votes.length > 0 ? ` ${votes.length}` : ''}
              </button>
              {!hidden && star(item.video_id, item.title)}
              {admin && i > 0 && (
                <button
                  type="button"
                  className="ghost"
                  title="ดันขึ้นคิวถัดไป"
                  onClick={() => send({ action: 'promote', id: item.id, hostToken: admin })}
                >
                  ⬆️
                </button>
              )}
              {admin && item.user_id !== userId.current && (
                <button
                  type="button"
                  className="ghost"
                  title={`เตะ ${item.nickname} และลบคิว`}
                  onClick={() => banGuest(item.user_id, item.nickname)}
                >
                  🚫
                </button>
              )}
              {admin && <button onClick={() => send({ action: 'remove', id: item.id, hostToken: admin })}>ลบ</button>}
            </div>
          );
        })}
        {library.length > 0 && (
          <details>
            <summary>📚 คลังเพลง ({library.length})</summary>
            <input
              value={libraryFilter}
              onChange={(e) => setLibraryFilter(e.target.value)}
              placeholder="กรองชื่อเพลงในคลัง..."
            />
            {library
              .filter((s) => !libraryFilter.trim() || s.title.toLowerCase().includes(libraryFilter.trim().toLowerCase()))
              .map((s) => {
                const tooLong = settings?.maxDuration > 0 && s.duration > settings.maxDuration;
                return (
                  <div className="row" key={s.videoId}>
                    <span>
                      {s.title}
                      {s.duration ? <small> ({formatDuration(s.duration)})</small> : null}
                      {s.playCount > 1 ? <small> · 🔥{s.playCount}</small> : null}
                    </span>
                    {star(s.videoId, s.title)}
                    <button disabled={tooLong} onClick={() => add(s.videoId, s.title, s.duration)}>
                      {tooLong ? 'ยาวเกิน' : 'เพิ่ม'}
                    </button>
                  </div>
                );
              })}
          </details>
        )}
        {favorites.length > 0 && (
          <details>
            <summary>★ เพลงโปรด ({favorites.length})</summary>
            {favorites.map((f) => (
              <div className="row" key={f.videoId}>
                <span>{f.title}</span>
                {star(f.videoId, f.title)}
                <button onClick={() => add(f.videoId, f.title)}>เพิ่ม</button>
              </div>
            ))}
          </details>
        )}
        {history.length > 0 && (
          <details>
            <summary>🕘 ประวัติเพลง ({history.length})</summary>
            <div className="row wrap">
              <button type="button" className="ghost" onClick={copyHistory}>📋 คัดลอก</button>
              <button type="button" className="ghost" onClick={exportHistory}>📥 .TXT</button>
              <button type="button" onClick={downloadRecapCard}>📸 การ์ดสรุปปาร์ตี้</button>
            </div>
            {history.map((item, i) => (
              <div className="row" key={item.id}>
                <span>{i + 1}. {item.title} <small>{item.nickname}</small></span>
                {star(item.video_id, item.title)}
                <button onClick={() => add(item.video_id, item.title)}>เพิ่มอีก</button>
              </div>
            ))}
          </details>
        )}
      </section>
      <p><small>▶ Powered by YouTube</small></p>
    </main>
  );
}

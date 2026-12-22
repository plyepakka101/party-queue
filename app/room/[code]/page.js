'use client';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import Player from './Player.js';
import StageEffects from './StageEffects.js';
import LyricsOverlay from './LyricsOverlay.js';
import GuestLyrics from './GuestLyrics.js';
import MicMeter from './MicMeter.js';
import MicRecorder from './MicRecorder.js';
import Idle from '../../Idle.js';
import { REACTIONS } from '../../../lib/effects.js';
import { INTERMISSION_OPTIONS, intermissionBadge } from '../../../lib/intermission.js';
import { qualityBadge } from '../../../lib/library.js';
import { parseLrc } from '../../../lib/lyrics.js';
import {
  formatDuration,
  formatHistoryText,
  formatUpNextTicker,
  parsePlaylistId,
  parseVideoId,
  thumbUrl,
} from '../../../lib/queue.js';
import { computePartyRecap, renderRecapPng } from '../../../lib/recap.js';
import { QUICK_PICKS, pushRecentSearch } from '../../../lib/picks.js';
import { LIBRARY_MODES, generateProfileCode, normalizeProfileCode } from '../../../lib/profile.js';
import { mapShortcut } from '../../../lib/shortcuts.js';
import { SOUND_EFFECTS } from '../../../lib/soundboard.js';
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
  const [toast, setToast] = useState(null);
  const [activeTab, setActiveTab] = useState('queue');
  const [qr, setQr] = useState('');
  const [qrMode, setQrMode] = useState('guest');
  const [qrZoom, setQrZoom] = useState(false);
  const [preview, setPreview] = useState(null);
  const [karaoke, setKaraoke] = useState(false);
  const [favorites, setFavorites] = useState([]);
  const [recent, setRecent] = useState([]);
  const [tv, setTv] = useState(false);
  const [remoteToken, setRemoteToken] = useState(null);
  const [remoteQr, setRemoteQr] = useState('');
  const [canListen, setCanListen] = useState(false);
  const [listening, setListening] = useState(false);
  const [autoFade, setAutoFade] = useState(true);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [showLyrics, setShowLyrics] = useState(false);
  const [lyricOffset, setLyricOffset] = useState(0);
  const [lyricSize, setLyricSize] = useState('md');
  const [customLrc, setCustomLrc] = useState(null);
  const lrcInput = useRef(null);
  const [micScoring, setMicScoring] = useState(false);
  const [intermissionLeft, setIntermissionLeft] = useState(null);
  const [pin, setPin] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [profileId, setProfileId] = useState('');
  const [profileInput, setProfileInput] = useState('');
  const [playlists, setPlaylists] = useState([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState('');
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [rated, setRated] = useState({});
  const [audio, setAudio] = useState({ volume: 100, muted: false, rate: 1 });
  const wakeLock = useWakeLock(false);
  const controls = useRef(null);
  const lastSeq = useRef(null);
  const status = useRef(null);
  const searchInput = useRef(null);
  const toastTimer = useRef(null);
  // hostToken: this screen plays the music. remoteToken: the owner's phone.
  const admin = hostToken || remoteToken;
  const userId = useRef('');
  const current = useRef(null);
  const autoDjCooldown = useRef(0);
  current.current = state.playing?.id ?? null;

  const notify = useCallback((msg, kind = 'info') => {
    if (!msg) return;
    clearTimeout(toastTimer.current);
    setToast({ text: msg, kind });
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/rooms/${code}`, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setState({ ...data, fetchedAt: Date.now() });
    else notify(data.error ?? 'เชื่อมต่อไม่ได้', 'error');
  }, [code, notify]);

  const send = useCallback(async (body) => {
    const res = await fetch(`/api/rooms/${code}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pin ? { pin, ...body } : body),
    });
    const data = await res.json().catch(() => ({}));
    if (data?.pinRequired) setPinUnlocked(false);
    if (!res.ok) notify(data.error ?? 'ทำรายการไม่สำเร็จ', 'error');
    await refresh();
    return res.ok ? data : null;
  }, [code, pin, refresh, notify]);

  const next = useCallback(() => {
    setIntermissionLeft(null);
    return send({ action: 'next', hostToken: admin, currentId: current.current });
  }, [send, admin]);

  const handleSongEnd = useCallback(() => {
    const mode = state.settings?.intermission ?? 0;
    if (mode !== 0 && state.queue.length > 0) {
      setIntermissionLeft(mode);
      return send({ action: 'next', hostToken: admin, currentId: current.current, pauseNext: true });
    }
    return next();
  }, [state.settings?.intermission, state.queue.length, send, admin, next]);

  const loadLibrary = useCallback((pid) => {
    const q = new URLSearchParams({ limit: '30', room: code });
    if (pid) q.set('profile', pid);
    fetch(`/api/songs?${q.toString()}`)
      .then((r) => r.json())
      .then((d) => setLibrary(d.results ?? []))
      .catch(() => {});
  }, [code]);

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
    let pid = normalizeProfileCode(localStorage.getItem('profileId'));
    if (!pid) {
      pid = generateProfileCode();
      localStorage.setItem('profileId', pid);
    }
    setProfileId(pid);
    setCanListen(Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    setAutoFade(localStorage.getItem('autoFade') !== '0');
    setSfxEnabled(localStorage.getItem('sfxEnabled') !== '0');
    setShowLyrics(localStorage.getItem('showLyrics') === '1');
    const savedSize = localStorage.getItem('lyricSize');
    if (['sm', 'md', 'lg'].includes(savedSize)) setLyricSize(savedSize);
    let localFavs = [];
    try { localFavs = JSON.parse(localStorage.getItem('favorites')) ?? []; } catch {}
    setFavorites(localFavs);
    try { setRecent(JSON.parse(localStorage.getItem('recentSearches')) ?? []); } catch {}
    try { setRated(JSON.parse(localStorage.getItem('ratedSongs')) ?? {}); } catch {}
    QRCode.toDataURL(`${window.location.origin}/room/${code}`, { margin: 1, width: 320 }).then(setQr);
    if (savedHost) {
      const remoteLink = `${window.location.origin}/room/${code}#remote=${savedHost}`;
      QRCode.toDataURL(remoteLink, { margin: 1, width: 320 }).then(setRemoteQr);
    }
    refresh();
    loadLibrary(pid);
    // sync personal favorites from database (and push local ones on first migration)
    fetch(`/api/profile?id=${encodeURIComponent(pid)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setPlaylists(d.playlists ?? []);
        if (d.favorites?.length) {
          setFavorites(d.favorites);
          localStorage.setItem('favorites', JSON.stringify(d.favorites));
        } else if (localFavs.length) {
          fetch('/api/profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'sync-local', profileId: pid, favorites: localFavs }),
          }).catch(() => {});
        }
      })
      .catch(() => {});
    return () => clearTimeout(toastTimer.current);
  }, [code, refresh, loadLibrary]);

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
  const syncRtt = useRef(0);
  useEffect(() => {
    if (!hostToken) return;
    const timer = setInterval(() => {
      const now = status.current?.();
      if (!now || !current.current) return;
      const sentAt = performance.now();
      // the server stamps the time it receives this, so add the one-way trip to the position
      const position = now.playing ? now.position + syncRtt.current / 2000 : now.position;
      fetch(`/api/rooms/${code}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync', hostToken, currentId: current.current, ...now, position }),
      }).then(() => {
        const rtt = performance.now() - sentAt;
        syncRtt.current = syncRtt.current ? syncRtt.current * 0.6 + rtt * 0.4 : rtt;
      }).catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [code, hostToken]);

  async function sendShout(e) {
    e.preventDefault();
    if (!shout.trim()) return;
    if (await send({ action: 'shout', text: shout, nickname, userId: userId.current, hostToken: admin })) {
      setShout('');
      notify('ส่งข้อความขึ้นจอแล้ว');
    }
  }

  async function add(videoId, title, duration) {
    const data = await send({
      action: 'add',
      videoId,
      title,
      duration,
      userId: userId.current,
      profileId,
      nickname,
      hostToken: admin,
    });
    if (data) {
      setText('');
      setResults([]);
      setSearchSource('');
      notify(data.message ?? 'เพิ่มเข้าคิวแล้ว');
      loadLibrary(profileId);
    }
  }

  // favorites sync to database under profileId so they follow across devices
  function toggleFavorite(videoId, title, duration) {
    const list = favorites.some((f) => f.videoId === videoId)
      ? favorites.filter((f) => f.videoId !== videoId)
      : [...favorites, { videoId, title, ...(duration ? { duration } : {}) }];
    setFavorites(list);
    localStorage.setItem('favorites', JSON.stringify(list));
    if (profileId) {
      fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'favorite', profileId, videoId, title, duration }),
      }).catch(() => {});
    }
  }

  async function switchProfileInRoom(e) {
    e.preventDefault();
    const pid = normalizeProfileCode(profileInput);
    if (!pid) return notify('รหัสโปรไฟล์ต้องมีตัวอักษร/ตัวเลขอย่างน้อย 4 ตัว', 'error');
    const res = await fetch(`/api/profile?id=${encodeURIComponent(pid)}`).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok || !data) return notify('โหลดโปรไฟล์ไม่สำเร็จ', 'error');
    localStorage.setItem('profileId', pid);
    localStorage.setItem('favorites', JSON.stringify(data.favorites ?? []));
    setProfileId(pid);
    setProfileInput('');
    setFavorites(data.favorites ?? []);
    setPlaylists(data.playlists ?? []);
    setSelectedPlaylist('');
    loadLibrary(pid);
    notify(`ย้ายโปรไฟล์ ${pid} แล้ว (เพลงโปรด ${data.favorites?.length ?? 0} เพลง)`);
  }

  function startFreshProfileInRoom() {
    const fresh = generateProfileCode();
    localStorage.setItem('profileId', fresh);
    localStorage.setItem('favorites', '[]');
    setProfileId(fresh);
    setFavorites([]);
    setPlaylists([]);
    setSelectedPlaylist('');
    loadLibrary(fresh);
    notify(`เริ่มโปรไฟล์ใหม่ (${fresh}) โดยไม่มีเพลงเดิมแล้ว`);
  }

  async function toggleSongInPlaylist(videoId, title, duration, playlistName) {
    const clean = String(playlistName ?? '').trim();
    if (!profileId || !clean) return;
    const res = await fetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'playlist-toggle', profileId, videoId, title, duration, playlist: clean }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data) {
      setPlaylists(data.playlists ?? []);
      if (data.favorites) {
        setFavorites(data.favorites);
        localStorage.setItem('favorites', JSON.stringify(data.favorites));
      }
      notify(`อัปเดตเพลย์ลิสต์ "${clean}" แล้ว`);
    }
  }

  async function removePlaylist(name) {
    if (!profileId || !name || !window.confirm(`ลบเพลย์ลิสต์ "${name}"?`)) return;
    const res = await fetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'playlist-delete', profileId, playlist: name }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data) {
      setPlaylists(data.playlists ?? []);
      setSelectedPlaylist('');
      notify(`ลบเพลย์ลิสต์ "${name}" แล้ว`);
    }
  }

  async function queueEntirePlaylist(pl) {
    if (!pl?.songs?.length) return;
    if (admin) {
      const out = await send({
        action: 'import',
        hostToken: admin,
        mode: 'queue',
        items: pl.songs,
        userId: userId.current,
        profileId,
        nickname,
      });
      if (out) notify(`ส่งเพลย์ลิสต์ "${pl.name}" เข้าคิว ${out.added} เพลงแล้ว`);
      return;
    }
    let addedCount = 0;
    for (const s of pl.songs) {
      const ok = await send({
        action: 'add',
        videoId: s.videoId,
        title: s.title,
        duration: s.duration,
        userId: userId.current,
        profileId,
        nickname,
      });
      if (!ok) break;
      addedCount += 1;
    }
    if (addedCount > 0) notify(`ส่งจากเพลย์ลิสต์ "${pl.name}" เข้าคิว ${addedCount} เพลงแล้ว`);
  }

  async function rateTrack(videoId, title, rating) {
    if (!videoId || rated[videoId]) return;
    const res = await fetch('/api/songs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'rate', videoId, title, rating }),
    }).catch(() => null);
    if (res?.ok) {
      const nextRated = { ...rated, [videoId]: rating };
      setRated(nextRated);
      localStorage.setItem('ratedSongs', JSON.stringify(nextRated));
      notify(rating === 'good' ? 'ให้คะแนน 👍 คลิปคาราโอเกะดีแล้ว!' : 'แจ้ง 👎 คลิปมีปัญหาแล้ว ขอบคุณครับ');
      loadLibrary(profileId);
    }
  }

  async function copyProfileCode() {
    if (!profileId) return;
    try {
      await navigator.clipboard.writeText(profileId);
      notify(`คัดลอกรหัสโปรไฟล์ ${profileId} แล้ว`);
    } catch {}
  }
  const star = (videoId, title) => (
    <button type="button" className="ghost icon-btn" aria-label="เพลงโปรด" onClick={() => toggleFavorite(videoId, title)}>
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
    const nextVal = !autoFade;
    setAutoFade(nextVal);
    localStorage.setItem('autoFade', nextVal ? '1' : '0');
  }

  function toggleSfx() {
    const nextVal = !sfxEnabled;
    setSfxEnabled(nextVal);
    localStorage.setItem('sfxEnabled', nextVal ? '1' : '0');
  }

  function toggleLyrics() {
    const nextVal = !showLyrics;
    setShowLyrics(nextVal);
    localStorage.setItem('showLyrics', nextVal ? '1' : '0');
  }

  // Clear uploaded custom .lrc whenever the playing song changes
  useEffect(() => {
    setCustomLrc(null);
  }, [state.playing?.id]);

  function cycleLyricSize() {
    const order = ['sm', 'md', 'lg'];
    const nextSize = order[(order.indexOf(lyricSize) + 1) % order.length];
    setLyricSize(nextSize);
    localStorage.setItem('lyricSize', nextSize);
  }

  async function onLrcFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const raw = await file.text().catch(() => '');
    const parsed = parseLrc(raw);
    if (!parsed.length) {
      notify('ไม่พบบรรทัดเวลา [mm:ss] ในไฟล์ .LRC นี้', 'error');
      return;
    }
    setCustomLrc(parsed);
    setShowLyrics(true);
    notify(`โหลดเนื้อเพลงจาก ${file.name} (${parsed.length} บรรทัด) แล้ว`);
  }

  const getPlaybackTime = useCallback(() => status.current?.()?.position ?? null, []);

  const { voters = [], settings, history = [], pending = [], banned = [] } = state;
  const voted = voters.includes(userId.current);
  const setting = (key, value) => send({
    action: 'settings',
    hostToken: admin,
    ...settings,
    ...(key === 'libraryMode' && profileId ? { ownerProfile: profileId } : {}),
    [key]: ['locked', 'autoDj', 'requireApproval', 'mysteryMode'].includes(key)
      ? Boolean(value)
      : ['theme', 'roomPin', 'libraryMode'].includes(key)
        ? value
        : Number(value),
  }).then((ok) => {
    if (ok && key === 'libraryMode') loadLibrary(profileId);
    return ok;
  });

  async function toggleRoomPin(enabled) {
    if (!enabled) {
      if (await setting('roomPin', null)) {
        setPin('');
        setPinInput('');
        localStorage.removeItem(`pin:${code}`);
        notify('ปิดระบบรหัส PIN แล้ว');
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
      notify(`เปิดใช้รหัส PIN ห้อง: ${candidate}`);
    }
  }

  async function saveRoomPin(e) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinInput)) return notify('รหัส PIN ต้องเป็นตัวเลข 4 หลัก', 'error');
    if (await setting('roomPin', pinInput)) {
      setPin(pinInput);
      localStorage.setItem(`pin:${code}`, pinInput);
      notify(`ตั้งรหัส PIN เป็น ${pinInput} แล้ว`);
    }
  }

  async function unlockWithPin(e) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinInput)) return notify('กรุณากรอกตัวเลข 4 หลัก', 'error');
    const ok = await send({ action: 'verify-pin', pin: pinInput });
    if (ok) {
      setPin(pinInput);
      setPinUnlocked(true);
      localStorage.setItem(`pin:${code}`, pinInput);
      notify('ปลดล็อกห้องด้วย PIN แล้ว');
    }
  }

  async function banGuest(targetId, targetName) {
    if (!window.confirm(`เตะและลบเพลงรอคิวทั้งหมดของ "${targetName}"?`)) return;
    if (await send({ action: 'ban', userId: targetId, hostToken: admin })) {
      notify(`จำกัดสิทธิ์ "${targetName}" และลบคิวแล้ว`);
    }
  }

  async function clearQueue() {
    if (!window.confirm('ล้างเพลงที่รอคิวทั้งหมด?')) return;
    if (await send({ action: 'clear', hostToken: admin })) notify('ล้างคิวเพลงแล้ว');
  }

  async function copyRoomLink() {
    const link = `${window.location.origin}/room/${code}`;
    try {
      await navigator.clipboard.writeText(link);
      notify('คัดลอกลิงก์ห้องแล้ว');
    } catch {
      notify('คัดลอกลิงก์ไม่สำเร็จ', 'error');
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
    const src = qrMode === 'remote' ? remoteQr : qr;
    if (!src) return;
    const a = document.createElement('a');
    a.href = src;
    a.download = `party-queue-${code}-${qrMode}-qr.png`;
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
      else if (action === 'qr') { setQrMode('guest'); setQrZoom((v) => !v); }
      else if (action === 'close') { setQrZoom(false); setPreview(null); }
      else if (action === 'search') searchInput.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hostToken, tv, next]);

  async function copyHistory() {
    const out = formatHistoryText(code, history);
    try {
      await navigator.clipboard.writeText(out);
      notify('คัดลอกประวัติเพลงแล้ว');
    } catch {
      notify('คัดลอกไม่สำเร็จ ลองกดดาวน์โหลด .TXT แทน', 'error');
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
    notify('ดาวน์โหลดการ์ดสรุปปาร์ตี้แล้ว');
  }

  async function importPlaylist(url, mode = 'queue') {
    if (!url.trim() || importing) return;
    setImporting(true);
    notify('กำลังดึงเพลงจาก YouTube Playlist...');
    try {
      const res = await fetch(`/api/playlist?url=${encodeURIComponent(url.trim())}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.results?.length) {
        notify(data.error ?? 'ไม่พบเพลงใน Playlist นี้', 'error');
        return;
      }
      const out = await send({
        action: 'import',
        hostToken: admin,
        mode,
        items: data.results,
        userId: userId.current,
        profileId,
        nickname,
      });
      if (out) {
        setPlaylistUrl('');
        setText('');
        const label = mode === 'library' ? 'เก็บเข้าคลังเพลงแล้ว' : 'เพิ่มเข้าคิวแล้ว';
        notify(`นำเข้า ${out.added} เพลง (${label}${out.skipped ? `, ข้าม ${out.skipped}` : ''})`);
        loadLibrary(profileId);
      }
    } finally {
      setImporting(false);
    }
  }

  async function search(query, forceYoutube = false) {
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
    const extra = `&room=${encodeURIComponent(code)}${profileId ? `&profile=${encodeURIComponent(profileId)}` : ''}${forceYoutube ? '&force=1' : ''}`;
    const res = await fetch(`/api/search?q=${qParam}${extra}`);
    const data = await res.json().catch(() => ({}));
    setResults(data.results ?? []);
    setSearchSource(data.source ?? '');
    if (data.error) notify(data.error, 'error');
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
    recognition.onerror = () => notify('ฟังเสียงไม่ได้ ตรวจสิทธิ์ไมโครโฟน หรือพิมพ์แทน', 'error');
    recognition.onend = () => setListening(false);
    setListening(true);
    recognition.start();
  }

  const shownQr = qrMode === 'remote' ? remoteQr : qr;
  const filteredLibrary = library.filter(
    (s) => !libraryFilter.trim() || s.title.toLowerCase().includes(libraryFilter.trim().toLowerCase()),
  );

  return (
    <main
      className={[hostToken && 'host', tv && 'tv'].filter(Boolean).join(' ')}
      data-theme={settings?.theme || 'default'}
    >
      {toast && (
        <div className={`toast ${toast.kind}`} role="status" onClick={() => setToast(null)}>
          <span>{toast.text}</span>
          <button type="button" className="ghost icon-btn" aria-label="ปิด">✕</button>
        </div>
      )}

      {qrZoom && shownQr && (
        <div className="qr-modal" role="dialog" aria-modal="true" onClick={() => setQrZoom(false)}>
          <div className="qr-modal-card" onClick={(e) => e.stopPropagation()}>
            <span className="chip">{qrMode === 'remote' ? '🎛️ QR รีโมตเจ้าของห้อง' : '📱 สแกนเพื่อต่อคิวเพลง'}</span>
            <h2>รหัสห้อง <b>{code}</b></h2>
            <img src={shownQr} alt={`QR ห้อง ${code}`} />
            {qrMode === 'guest' && settings?.hasPin && (
              <p><small>🔐 ห้องนี้ใช้รหัส PIN{admin && pin ? `: ${pin}` : ''}</small></p>
            )}
            {qrMode === 'remote' && (
              <p><small>เฉพาะเจ้าของห้องเท่านั้น — ใครสแกน QR นี้จะคุมห้องได้</small></p>
            )}
            <button type="button" onClick={() => setQrZoom(false)}>✕ ปิด</button>
          </div>
        </div>
      )}

      {preview && (
        <div className="qr-modal" role="dialog" aria-modal="true" onClick={() => setPreview(null)}>
          <div className="preview-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ marginTop: 0 }}>
              <strong className="song-title" style={{ flex: 1 }}>{preview.title}</strong>
              <button type="button" className="ghost icon-btn" aria-label="ปิดตัวอย่าง" onClick={() => setPreview(null)}>✕</button>
            </div>
            <div className="preview-frame">
              <iframe
                src={`https://www.youtube.com/embed/${preview.videoId}?autoplay=1&rel=0`}
                title={preview.title}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            </div>
            <div className="row wrap" style={{ justifyContent: 'flex-end', marginBottom: 0 }}>
              <button type="button" className="ghost" onClick={() => setPreview(null)}>ปิด</button>
              <button
                type="button"
                disabled={settings?.maxDuration > 0 && preview.duration > settings.maxDuration}
                onClick={() => {
                  const p = preview;
                  setPreview(null);
                  add(p.videoId, p.title, p.duration);
                }}
              >
                ➕ เพิ่มเข้าคิว
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="bar">
        <a className="brand" href="/"><img src="/icon-192.png" alt="" />Party Queue</a>
        <span className="chip">ห้อง <b>{code}</b></span>
        {remoteToken && !hostToken && <span className="chip">📱 รีโมต</span>}
        <span className="chip">🎵 คิว {state.queue.length}</span>
        {live && <span className="chip">⚡ สด</span>}
        {settings?.maxDuration > 0 && (
          <span className="chip">⏱️ ≤{Math.round(settings.maxDuration / 60)}น.</span>
        )}
        {settings?.intermission !== 0 && settings?.intermission !== undefined && (
          <span className="chip">{intermissionBadge(settings.intermission)}</span>
        )}
        {settings?.autoDj && <span className="chip">🎧 Auto-DJ</span>}
        {settings?.requireApproval && <span className="chip">✅ รออนุมัติ</span>}
        {settings?.hasPin && <span className="chip">🔐 PIN{admin && pin ? `: ${pin}` : ''}</span>}
        {settings?.mysteryMode && <span className="chip">🎲 ปริศนา</span>}
        {settings?.locked && <span className="chip">🔒 ล็อกคิว</span>}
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
            <LyricsOverlay
              title={state.playing?.title}
              enabled={showLyrics}
              getTime={getPlaybackTime}
              offset={lyricOffset}
              size={lyricSize}
              customLines={customLrc}
            />
            {tv && state.queue.length > 0 && (
              <div className="up-next-bar" aria-live="polite">
                <b>คิวถัดไป:</b> <span>{formatUpNextTicker(state.queue, 3, Boolean(settings?.mysteryMode))}</span>
              </div>
            )}
            <MicMeter
              enabled={micScoring}
              playing={state.playing}
              events={state.events}
              onError={(err) => { setMicScoring(false); notify(err, 'error'); }}
            />
            <StageEffects events={state.events} playSound={Boolean(hostToken && sfxEnabled)} />
          </div>
        )}

        <div className="now-playing">
          {state.playing ? (
            <img className="thumb" src={thumbUrl(state.playing.video_id)} alt="" />
          ) : (
            <div className="thumb placeholder">🎵</div>
          )}
          <div className="now-meta">
            <small>กำลังเล่น</small>
            <strong>{state.playing ? state.playing.title : 'ยังไม่มีเพลงกำลังเล่น'}</strong>
            {state.playing && <small>🎤 {state.playing.nickname}</small>}
          </div>
          {state.playing && settings && (
            <div className="song-actions">
              <button
                type="button"
                className={`${rated[state.playing.video_id] === 'good' ? '' : 'ghost'} icon-btn`}
                disabled={Boolean(rated[state.playing.video_id])}
                title="คลิปคาราโอเกะดี"
                onClick={() => rateTrack(state.playing.video_id, state.playing.title, 'good')}
              >
                👍
              </button>
              <button
                type="button"
                className={`${rated[state.playing.video_id] === 'bad' ? '' : 'ghost'} icon-btn`}
                disabled={Boolean(rated[state.playing.video_id])}
                title="แจ้งคลิปมีปัญหา (เสียงร้องดัง/เปิดไม่ได้)"
                onClick={() => rateTrack(state.playing.video_id, state.playing.title, 'bad')}
              >
                👎
              </button>
              <button
                type="button"
                className="ghost"
                disabled={voted}
                onClick={() => send({ action: 'vote', userId: userId.current, currentId: state.playing.id })}
              >
                {voted ? 'โหวตแล้ว' : '🙅 ข้าม'} ({voters.length}/{settings.skipVotes})
              </button>
            </div>
          )}
        </div>

        {!hostToken && (
          <GuestLyrics
            code={code}
            playing={state.playing}
            sync={state.sync}
            fetchedAt={state.fetchedAt}
            isMyTurn={Boolean(state.playing && state.playing.user_id === userId.current)}
          />
        )}

        {admin && (
          <div className="ctrl-primary">
            <button onClick={() => control('play')}>▶ {hostToken && !started ? 'เริ่มเล่น' : 'เล่น'}</button>
            <button className="ghost" onClick={() => control('pause')}>⏸ พัก</button>
            <button className="ghost" onClick={() => control('restart')} title="เริ่มใหม่">⏮</button>
            <button className="ghost" onClick={() => control('seek-back')} title="ถอยหลัง 10 วินาที">⏪ 10วิ</button>
            <button className="ghost" onClick={() => control('seek-fwd')} title="กรอไปหน้า 10 วินาที">⏩ 10วิ</button>
            <button className="ghost" onClick={() => control('stop')} title="หยุด">⏹</button>
            <button onClick={next}>⏭ ข้าม</button>
            <button className="ghost" onClick={() => control('rate-cycle')} title="ปรับความเร็วเพลง (1x / 1.25x / 0.75x)">
              ⚡ {hostToken ? `${audio.rate ?? 1}x` : 'สปีด'}
            </button>
            <button className="ghost" onClick={() => control('vol-down')} title="ลดเสียง">🔉</button>
            <button className="ghost" onClick={() => control('vol-up')} title="เพิ่มเสียง">
              🔊{hostToken ? ` ${audio.muted ? 'ปิด' : `${audio.volume}%`}` : ''}
            </button>
            <button className="ghost" onClick={() => control('mute')} title="ปิด/เปิดเสียง">
              {hostToken && audio.muted ? '🔈' : '🔇'}
            </button>
            {hostToken && <button className="ghost" onClick={toggleTv}>{tv ? '✕ ออกทีวี' : '📺 โหมดทีวี'}</button>}
            {hostToken && (
              <button className="ghost" onClick={() => window.open(`/room/${code}/display`, 'display', 'width=960,height=600')}>
                🖥️ จอที่ 2
              </button>
            )}
          </div>
        )}

        {hostToken && (
          <div className="ctrl-tools">
            <button type="button" className={`tool-pill ${autoFade ? 'on' : ''}`} onClick={toggleAutoFade}>
              🌊 Auto-Fade
            </button>
            <button type="button" className={`tool-pill ${sfxEnabled ? 'on' : ''}`} onClick={toggleSfx}>
              🔊 เอฟเฟกต์เชียร์
            </button>
            <button type="button" className={`tool-pill ${showLyrics ? 'on' : ''}`} onClick={toggleLyrics}>
              📝 เนื้อเพลง
            </button>
            {showLyrics && (
              <>
                <button type="button" className="tool-pill" onClick={cycleLyricSize}>
                  🔤 ขนาด: {lyricSize === 'sm' ? 'S' : lyricSize === 'lg' ? 'L' : 'M'}
                </button>
                <button type="button" className="tool-pill" onClick={() => setLyricOffset((o) => Number((o - 0.5).toFixed(1)))}>⏪ -0.5วิ</button>
                <button type="button" className="tool-pill" onClick={() => setLyricOffset((o) => Number((o + 0.5).toFixed(1)))}>
                  ⏩ +0.5วิ ({lyricOffset >= 0 ? `+${lyricOffset}` : lyricOffset}s)
                </button>
                <button type="button" className={`tool-pill ${customLrc ? 'on' : ''}`} onClick={() => lrcInput.current?.click()}>
                  📄 {customLrc ? 'เปลี่ยน .LRC' : 'โหลด .LRC'}
                </button>
                {customLrc && (
                  <button type="button" className="tool-pill" onClick={() => setCustomLrc(null)}>✕ ล้าง LRC</button>
                )}
                <input ref={lrcInput} type="file" accept=".lrc,.txt" hidden onChange={onLrcFileChange} />
              </>
            )}
            <button type="button" className={`tool-pill ${micScoring ? 'on' : ''}`} onClick={() => setMicScoring((v) => !v)}>
              🎤 คะแนนไมค์
            </button>
            {wakeLock.supported && (
              <button type="button" className={`tool-pill ${wakeLock.active ? 'on' : ''}`} onClick={wakeLock.toggle}>
                💡 จอไม่ดับ
              </button>
            )}
            <MicRecorder songTitle={state.playing?.title} onNotify={notify} />
          </div>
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
          <div className="sfx-row">
            {SOUND_EFFECTS.map((s) => (
              <button
                type="button"
                className="ghost sfx-btn"
                key={s.id}
                onClick={() => send({ action: 'sfx', sfx: s.id, nickname, userId: userId.current, hostToken: admin })}
              >
                {s.icon} {s.label}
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
          <details className="settings-box">
            <summary>⚙️ ตั้งค่าห้อง</summary>

            <div className="settings-group">
              <h4>กติกาคิว</h4>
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
            </div>

            <div className="settings-group">
              <h4>ความปลอดภัย & คุมห้อง</h4>
              <label className="row">
                <span>✅ ต้องอนุมัติก่อนขึ้นคิว</span>
                <input className="switch" type="checkbox" checked={Boolean(settings.requireApproval)} onChange={(e) => setting('requireApproval', e.target.checked)} />
              </label>
              <label className="row">
                <span>🔐 เปิดใช้รหัส PIN เข้าห้อง</span>
                <input className="switch" type="checkbox" checked={Boolean(settings.hasPin)} onChange={(e) => toggleRoomPin(e.target.checked)} />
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
              {banned.length > 0 && (
                <div className="row">
                  <span>ผู้ถูกจำกัดสิทธิ์ ({banned.length} คน)</span>
                  <button type="button" className="ghost" onClick={() => send({ action: 'unban', hostToken: admin })}>
                    ปลดบล็อกทั้งหมด
                  </button>
                </div>
              )}
            </div>

            <div className="settings-group">
              <h4>บรรยากาศ & ธีม</h4>
              <label className="row">
                <span>🎧 Auto-DJ (สุ่มเพลงจากคลังเมื่อคิวว่าง)</span>
                <input className="switch" type="checkbox" checked={Boolean(settings.autoDj)} onChange={(e) => setting('autoDj', e.target.checked)} />
              </label>
              <label className="row">
                <span>🎲 โหมดเพลงปริศนา (ซ่อนชื่อเพลงในคิว)</span>
                <input className="switch" type="checkbox" checked={Boolean(settings.mysteryMode)} onChange={(e) => setting('mysteryMode', e.target.checked)} />
              </label>
              <label className="row">
                <span>🎨 ธีมสีห้อง</span>
                <select value={settings.theme ?? 'default'} onChange={(e) => setting('theme', e.target.value)}>
                  {THEMES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
              <label className="row">
                <span>📚 แหล่งคลังเพลงของห้อง</span>
                <select value={settings.libraryMode ?? 'shared'} onChange={(e) => setting('libraryMode', e.target.value)}>
                  {LIBRARY_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </label>
            </div>

            <div className="settings-group">
              <h4>📥 นำเข้า YouTube Playlist</h4>
              <div className="row wrap">
                <input
                  value={playlistUrl}
                  onChange={(e) => setPlaylistUrl(e.target.value)}
                  placeholder="วางลิงก์ YouTube Playlist (สูงสุด 25 เพลง)"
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
              {hostToken && (
                <p><small>คีย์ลัด: Space เล่น/พัก · End ข้าม · ↑/↓ เสียง · M ปิดเสียง · F โหมดทีวี · 0 เปิด/ปิด QR · / ค้นหา</small></p>
              )}
            </div>
          </details>
        )}

        {hostToken && (
          <div className="invite">
            {qr && <img className="qr" src={qrMode === 'remote' ? (remoteQr || qr) : qr} alt={`QR ห้อง ${code}`} />}
            <div className="qr-switch">
              <button type="button" className={qrMode === 'guest' ? '' : 'ghost'} onClick={() => setQrMode('guest')}>
                📱 QR แขก
              </button>
              <button type="button" className={qrMode === 'remote' ? '' : 'ghost'} onClick={() => setQrMode('remote')}>
                🎛️ QR รีโมต
              </button>
            </div>
            {qrMode === 'remote' && (
              <p><small>สแกนด้วยมือถือเจ้าของห้องเท่านั้น สแกนเสร็จแล้วสลับกลับเป็น QR แขก</small></p>
            )}
            <div className="row wrap" style={{ justifyContent: 'center' }}>
              <button type="button" className="ghost" onClick={() => setQrZoom(true)}>🔍 ขยายเต็มจอ</button>
              <button type="button" className="ghost" onClick={downloadQr}>📥 โหลด QR</button>
              <button type="button" className="ghost" onClick={copyRoomLink}>📋 คัดลอกลิงก์</button>
              <button type="button" className="ghost" onClick={shareRoom}>📤 แชร์</button>
            </div>
          </div>
        )}
      </section>

      <section className="right panel">
        {!admin && settings?.hasPin && !pinUnlocked && (
          <form className="row pin-gate" onSubmit={unlockWithPin}>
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
            <button type="button" className="ghost" aria-label="ค้นด้วยเสียง" disabled={listening} onClick={listen}>
              {listening ? 'กำลังฟัง…' : '🎙️'}
            </button>
          )}
          <button>ค้นหา</button>
        </form>

        <label className="row karaoke-toggle">
          <span>🎤 ค้นแบบคาราโอเกะ</span>
          <input className="switch" type="checkbox" checked={karaoke} onChange={(e) => setKaraoke(e.target.checked)} />
        </label>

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

        {results.length > 0 && (
          <div className="search-results">
            <div className="row wrap">
              <small>
                {searchSource === 'library' ? '📚 พบในคลังเพลง (ไม่เสียโควตา YouTube)' : '🎬 ผลการค้นหา YouTube'}
              </small>
              <div className="row" style={{ margin: 0 }}>
                {searchSource === 'library' && (
                  <button type="button" className="ghost" onClick={() => search(lastQuery || text, true)}>
                    🔍 ค้นเพิ่มจาก YouTube
                  </button>
                )}
                <button type="button" className="ghost icon-btn" onClick={() => { setResults([]); setSearchSource(''); }}>
                  ✕
                </button>
              </div>
            </div>
            {results.map((r) => {
              const tooLong = settings?.maxDuration > 0 && r.duration > settings.maxDuration;
              return (
                <div className="song-card" key={r.videoId}>
                  <img className="thumb" src={thumbUrl(r.videoId)} alt="" />
                  <div className="song-info">
                    <div className="song-title">{r.title}</div>
                    <small>
                      {r.duration ? `⏱️ ${formatDuration(r.duration)}` : ''}
                      {qualityBadge(r.goodVotes, r.badVotes) ? ` · ${qualityBadge(r.goodVotes, r.badVotes)}` : ''}
                    </small>
                  </div>
                  <div className="song-actions">
                    <button type="button" className="ghost icon-btn" title="ดูตัวอย่างคลิป" onClick={() => setPreview({ videoId: r.videoId, title: r.title, duration: r.duration })}>👁️</button>
                    {star(r.videoId, r.title)}
                    <button disabled={tooLong} onClick={() => add(r.videoId, r.title, r.duration)}>
                      {tooLong ? 'ยาวเกิน' : 'เพิ่ม'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {admin && pending.length > 0 && (
          <div className="pending-box">
            <h3>📩 รออนุมัติ ({pending.length})</h3>
            {pending.map((item) => (
              <div className="song-card" key={item.id}>
                <img className="thumb" src={thumbUrl(item.video_id)} alt="" />
                <div className="song-info">
                  <div className="song-title">{item.title}</div>
                  <small>🎤 {item.nickname}</small>
                </div>
                <div className="song-actions">
                  <button type="button" onClick={() => send({ action: 'approve', id: item.id, hostToken: admin })}>✅ อนุมัติ</button>
                  <button type="button" className="ghost icon-btn" onClick={() => send({ action: 'reject', id: item.id, hostToken: admin })}>✕</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {!admin && pending.some((i) => i.user_id === userId.current) && (
          <div className="pending-box">
            <h3>⏳ คำขอของคุณที่รออนุมัติ</h3>
            {pending.filter((i) => i.user_id === userId.current).map((item) => (
              <div className="song-card" key={item.id}>
                <img className="thumb" src={thumbUrl(item.video_id)} alt="" />
                <div className="song-info"><div className="song-title">{item.title}</div></div>
              </div>
            ))}
          </div>
        )}

        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={activeTab === 'queue'} className={activeTab === 'queue' ? '' : 'ghost'} onClick={() => setActiveTab('queue')}>
            🎵 คิว ({state.queue.length})
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'library'} className={activeTab === 'library' ? '' : 'ghost'} onClick={() => setActiveTab('library')}>
            📚 คลัง ({library.length})
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'favorites'} className={activeTab === 'favorites' ? '' : 'ghost'} onClick={() => setActiveTab('favorites')}>
            ★ โปรด ({favorites.length})
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'history'} className={activeTab === 'history' ? '' : 'ghost'} onClick={() => setActiveTab('history')}>
            🕘 ประวัติ ({history.length})
          </button>
        </div>

        {(tv || activeTab === 'queue') && (
          <div className="queue-section">
            <div className="row wrap queue-header">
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

            {state.queue.length === 0 && (
              <p className="empty-hint">ยังไม่มีเพลงในคิว — พิมพ์ค้นหาหรือเลือกจากคลังเพลงได้เลย!</p>
            )}

            {state.queue.map((item, i) => {
              const votes = Array.isArray(item.upvotes) ? item.upvotes : [];
              const upvoted = votes.includes(userId.current);
              const hidden = Boolean(settings?.mysteryMode);
              return (
                <div className="song-card queued" key={item.id}>
                  {hidden ? (
                    <div className="thumb placeholder">🎲</div>
                  ) : (
                    <img className="thumb" src={thumbUrl(item.video_id)} alt="" />
                  )}
                  <div className="song-info">
                    <div className="song-title">
                      {i + 1}. {item.priority > 0 ? '📌 ' : ''}{hidden ? '??? เพลงปริศนา' : item.title}
                    </div>
                    <small>🎤 {item.nickname}</small>
                  </div>
                  <div className="song-actions">
                    <button
                      type="button"
                      className={`${upvoted ? '' : 'ghost'} icon-btn`}
                      title="โหวตเชียร์เพลงนี้"
                      onClick={() => send({ action: 'upvote', id: item.id, userId: userId.current, hostToken: admin })}
                    >
                      👍{votes.length > 0 ? ` ${votes.length}` : ''}
                    </button>
                    {!hidden && star(item.video_id, item.title)}
                    {admin && i > 0 && (
                      <button
                        type="button"
                        className="ghost icon-btn"
                        title="ดันขึ้นคิวถัดไป"
                        onClick={() => send({ action: 'promote', id: item.id, hostToken: admin })}
                      >
                        ⬆️
                      </button>
                    )}
                    {admin && item.user_id !== userId.current && (
                      <button
                        type="button"
                        className="ghost icon-btn"
                        title={`เตะ ${item.nickname} และลบคิว`}
                        onClick={() => banGuest(item.user_id, item.nickname)}
                      >
                        🚫
                      </button>
                    )}
                    {admin && (
                      <button
                        type="button"
                        className="ghost icon-btn"
                        title="ลบออกจากคิว"
                        onClick={() => send({ action: 'remove', id: item.id, hostToken: admin })}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!tv && activeTab === 'library' && (
          <div className="tab-pane">
            <input
              value={libraryFilter}
              onChange={(e) => setLibraryFilter(e.target.value)}
              placeholder="กรองชื่อเพลงในคลัง..."
            />
            {filteredLibrary.length === 0 && (
              <p className="empty-hint">ยังไม่มีเพลงในคลัง — เมื่อมีคนเพิ่มเพลง ระบบจะเก็บไว้อัตโนมัติ</p>
            )}
            {filteredLibrary.map((s) => {
              const tooLong = settings?.maxDuration > 0 && s.duration > settings.maxDuration;
              return (
                <div className="song-card" key={s.videoId}>
                  <img className="thumb" src={thumbUrl(s.videoId)} alt="" />
                  <div className="song-info">
                    <div className="song-title">{s.title}</div>
                    <small>
                      {s.duration ? `⏱️ ${formatDuration(s.duration)}` : ''}
                      {s.playCount > 1 ? ` · 🔥 ${s.playCount}` : ''}
                      {qualityBadge(s.goodVotes, s.badVotes) ? ` · ${qualityBadge(s.goodVotes, s.badVotes)}` : ''}
                    </small>
                  </div>
                  <div className="song-actions">
                    <button type="button" className="ghost icon-btn" title="ดูตัวอย่างคลิป" onClick={() => setPreview({ videoId: s.videoId, title: s.title, duration: s.duration })}>👁️</button>
                    {star(s.videoId, s.title)}
                    <button disabled={tooLong} onClick={() => add(s.videoId, s.title, s.duration)}>
                      {tooLong ? 'ยาวเกิน' : 'เพิ่ม'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!tv && activeTab === 'favorites' && (() => {
          const activePl = playlists.find((p) => p.name === selectedPlaylist) ?? null;
          const shownFavSongs = activePl ? activePl.songs : favorites;
          return (
            <div className="tab-pane">
              <div className="settings-box" style={{ marginBottom: 10 }}>
                <div className="row wrap" style={{ margin: 0 }}>
                  <small>🔑 โปรไฟล์ซิงก์ข้ามเครื่อง: <b>{profileId || '—'}</b></small>
                  <button type="button" className="ghost icon-btn" onClick={copyProfileCode}>📋 คัดลอก</button>
                  <button type="button" className="ghost icon-btn" onClick={startFreshProfileInRoom}>🆕 เริ่มใหม่</button>
                </div>
                <form className="row" onSubmit={switchProfileInRoom} style={{ marginTop: 8, marginBottom: 0 }}>
                  <input
                    value={profileInput}
                    maxLength={16}
                    onChange={(e) => setProfileInput(e.target.value.trim().toUpperCase())}
                    placeholder="กรอกรหัสโปรไฟล์จากเครื่องเดิม..."
                  />
                  <button type="submit">📲 โหลดเพลง</button>
                </form>
              </div>

              <div className="picks" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  className={`tool-pill ${!selectedPlaylist ? 'on' : ''}`}
                  onClick={() => setSelectedPlaylist('')}
                >
                  ★ โปรดทั้งหมด ({favorites.length})
                </button>
                {playlists.map((pl) => (
                  <button
                    type="button"
                    key={pl.name}
                    className={`tool-pill ${selectedPlaylist === pl.name ? 'on' : ''}`}
                    onClick={() => setSelectedPlaylist(pl.name)}
                  >
                    📂 {pl.name} ({pl.songs.length})
                  </button>
                ))}
              </div>

              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = newPlaylistName.trim();
                  if (!clean) return;
                  if (!playlists.some((p) => p.name === clean)) {
                    setPlaylists((prev) => [...prev, { name: clean, songs: [] }]);
                  }
                  setSelectedPlaylist(clean);
                  setNewPlaylistName('');
                  notify(`สร้างเพลย์ลิสต์ "${clean}" แล้ว กด +📂 ข้างเพลงเพื่อเพิ่มเข้าลิสต์`);
                }}
              >
                <input
                  value={newPlaylistName}
                  maxLength={30}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="+ สร้างเพลย์ลิสต์ใหม่ (เช่น ร็อกมันส์ๆ, ลูกทุ่ง)..."
                />
                <button type="submit" className="ghost">สร้าง</button>
              </form>

              {activePl && (
                <div className="row wrap">
                  <button type="button" disabled={!activePl.songs.length} onClick={() => queueEntirePlaylist(activePl)}>
                    📥 ส่งทั้งเพลย์ลิสต์เข้าคิว ({activePl.songs.length})
                  </button>
                  <button type="button" className="ghost" onClick={() => removePlaylist(activePl.name)}>
                    🗑️ ลบเพลย์ลิสต์
                  </button>
                </div>
              )}

              {shownFavSongs.length === 0 && (
                <p className="empty-hint">
                  {activePl
                    ? `ยังไม่มีเพลงใน "${activePl.name}" — กลับไปกดเลือกเพลงใน ★ โปรดทั้งหมด เพื่อเพิ่มเข้าลิสต์`
                    : 'ยังไม่มีเพลงโปรด — กด ☆ ข้างชื่อเพลงเพื่อบันทึกเก็บไว้และซิงก์ข้ามเครื่อง'}
                </p>
              )}
              {shownFavSongs.map((f) => (
                <div className="song-card" key={f.videoId}>
                  <img className="thumb" src={thumbUrl(f.videoId)} alt="" />
                  <div className="song-info">
                    <div className="song-title">{f.title}</div>
                  </div>
                  <div className="song-actions">
                    <button type="button" className="ghost icon-btn" title="ดูตัวอย่างคลิป" onClick={() => setPreview({ videoId: f.videoId, title: f.title, duration: f.duration })}>👁️</button>
                    {playlists.length > 0 && (
                      <select
                        aria-label="เพิ่มหรือเอาออกจากเพลย์ลิสต์"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) toggleSongInPlaylist(f.videoId, f.title, f.duration, e.target.value);
                        }}
                      >
                        <option value="">+📂</option>
                        {playlists.map((pl) => {
                          const inPl = pl.songs.some((s) => s.videoId === f.videoId);
                          return (
                            <option key={pl.name} value={pl.name}>
                              {inPl ? `✓ ${pl.name}` : `+ ${pl.name}`}
                            </option>
                          );
                        })}
                      </select>
                    )}
                    {star(f.videoId, f.title)}
                    <button onClick={() => add(f.videoId, f.title)}>เพิ่ม</button>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {!tv && activeTab === 'history' && (
          <div className="tab-pane">
            {history.length > 0 && (
              <div className="row wrap">
                <button type="button" className="ghost" onClick={copyHistory}>📋 คัดลอก</button>
                <button type="button" className="ghost" onClick={exportHistory}>📥 .TXT</button>
                <button type="button" onClick={downloadRecapCard}>📸 การ์ดสรุปปาร์ตี้</button>
              </div>
            )}
            {history.length === 0 && (
              <p className="empty-hint">ยังไม่มีประวัติเพลงที่เล่นในห้องนี้</p>
            )}
            {history.map((item, i) => (
              <div className="song-card" key={item.id}>
                <img className="thumb" src={thumbUrl(item.video_id)} alt="" />
                <div className="song-info">
                  <div className="song-title">{i + 1}. {item.title}</div>
                  <small>🎤 {item.nickname}</small>
                </div>
                <div className="song-actions">
                  <button type="button" className="ghost icon-btn" title="ดูตัวอย่างคลิป" onClick={() => setPreview({ videoId: item.video_id, title: item.title })}>👁️</button>
                  {star(item.video_id, item.title)}
                  <button onClick={() => add(item.video_id, item.title)}>เพิ่มอีก</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <p><small>▶ Powered by YouTube</small></p>
    </main>
  );
}

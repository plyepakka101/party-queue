'use client';
import { useEffect, useState } from 'react';
import { lyricProgress } from '../../../lib/lyrics.js';
import { estimatePosition } from '../../../lib/sync.js';
import { useWakeLock } from '../../../lib/useWakeLock.js';

const EMPTY = { current: '', next: '', progress: 0, index: -1 };

export default function GuestLyrics({ code, playing, sync, fetchedAt, isMyTurn }) {
  const [open, setOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [size, setSize] = useState('md');
  const [offset, setOffset] = useState(0);
  const [lines, setLines] = useState([]);
  const [statusText, setStatusText] = useState('');
  const [display, setDisplay] = useState(EMPTY);
  const wakeLock = useWakeLock(false);

  useEffect(() => {
    const saved = localStorage.getItem('guestLyricSize');
    if (['sm', 'md', 'lg'].includes(saved)) setSize(saved);
  }, []);

  // Keep phone screen awake automatically while fullscreen singer view is open
  useEffect(() => {
    wakeLock.setEnabled(fullscreen);
  }, [fullscreen]);

  const title = playing?.title ?? '';

  useEffect(() => {
    if (!open && !fullscreen) {
      setLines([]);
      setStatusText('');
      setDisplay(EMPTY);
      return;
    }
    if (!title) {
      setLines([]);
      setStatusText('รอเพลงเริ่มเล่น...');
      setDisplay(EMPTY);
      return;
    }
    let cancelled = false;
    setLines([]);
    setDisplay(EMPTY);
    setStatusText('กำลังค้นหาเนื้อร้อง...');

    fetch(`/api/lyrics?title=${encodeURIComponent(title)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.found && data.lines?.length) {
          setLines(data.lines);
          setStatusText('');
        } else {
          setLines([]);
          setStatusText('ไม่พบเนื้อร้องซิงก์สำหรับเพลงนี้');
        }
      })
      .catch(() => {
        if (!cancelled) setStatusText('โหลดเนื้อร้องไม่สำเร็จ');
      });

    return () => { cancelled = true; };
  }, [title, open, fullscreen]);

  useEffect(() => {
    if ((!open && !fullscreen) || !lines.length) return;
    const tick = () => {
      const since = fetchedAt ? (Date.now() - fetchedAt) / 1000 : 0;
      const pos = estimatePosition(sync, since);
      if (pos !== null) {
        setDisplay(lyricProgress(lines, pos, offset));
      }
    };
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [open, fullscreen, lines, sync, fetchedAt, offset]);

  function cycleSize() {
    const order = ['sm', 'md', 'lg'];
    const nextSize = order[(order.indexOf(size) + 1) % order.length];
    setSize(nextSize);
    localStorage.setItem('guestLyricSize', nextSize);
  }

  const nextLine2 = display.index >= 0 && lines[display.index + 2]?.text ? lines[display.index + 2].text : '';

  return (
    <>
      <div className="guest-lyrics-bar">
        <button
          type="button"
          className={open ? '' : 'ghost'}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? '📝 ซ่อนเนื้อร้อง' : '🎤 ดูเนื้อร้องบนมือถือ'}
        </button>
        <button
          type="button"
          className={isMyTurn ? '' : 'ghost'}
          onClick={() => { setOpen(true); setFullscreen(true); }}
        >
          {isMyTurn ? '🎤 ตาคุณร้อง! เปิดจอเต็ม' : '⛶ จอเนื้อร้องเต็มจอ'}
        </button>
        <a className="ghost-link" href={`/room/${code}/display`} target="_blank" rel="noreferrer">
          📺 ดูคลิป (ปิดเสียง)
        </a>
      </div>

      {open && !fullscreen && (
        <div className={`guest-lyrics-card size-${size}`} aria-live="polite">
          <div className="row wrap" style={{ marginTop: 0 }}>
            <small style={{ marginRight: 'auto' }}>
              {sync?.playing ? '▶ ซิงก์ตามลำโพงหลัก' : playing ? '⏸ รอจังหวะเพลง...' : 'รอเพลงถัดไป'}
            </small>
            <button type="button" className="tool-pill" onClick={cycleSize}>
              🔤 {size === 'sm' ? 'S' : size === 'lg' ? 'L' : 'M'}
            </button>
            <button type="button" className="tool-pill" onClick={() => setOffset((o) => Number((o - 0.5).toFixed(1)))}>⏪ -0.5</button>
            <button type="button" className="tool-pill" onClick={() => setOffset((o) => Number((o + 0.5).toFixed(1)))}>
              ⏩ +0.5{offset !== 0 ? ` (${offset > 0 ? `+${offset}` : offset}s)` : ''}
            </button>
            <button type="button" className="tool-pill" onClick={() => setFullscreen(true)}>⛶ เต็มจอ</button>
          </div>

          <div className="guest-lyrics-body">
            {display.current && (
              <p className="lyrics-current">
                <span
                  className="lyrics-wipe"
                  key={display.index}
                  data-text={display.current}
                  style={{ '--p': `${Math.round(display.progress * 1000) / 10}%` }}
                >
                  {display.current}
                </span>
              </p>
            )}
            {display.next && <p className="lyrics-next">{display.next}</p>}
            {nextLine2 && <p className="lyrics-next dim">{nextLine2}</p>}
            {!display.current && !display.next && statusText && (
              <p className="lyrics-next">{statusText}</p>
            )}
          </div>
        </div>
      )}

      {fullscreen && (
        <div className={`singer-modal size-${size}`} role="dialog" aria-modal="true">
          <div className="singer-top">
            <div className="singer-title">
              <strong>{playing ? playing.title : `ห้อง ${code}`}</strong>
              <small>
                {playing ? `🎤 ${playing.nickname}` : 'รอเพลงเริ่มเล่น'}
                {wakeLock.active ? ' · 💡 จอไม่ดับ' : ''}
              </small>
            </div>
            <button type="button" className="ghost icon-btn" onClick={() => setFullscreen(false)}>✕ ปิด</button>
          </div>

          <div className="singer-stage" aria-live="polite">
            {display.current && (
              <p className="lyrics-current">
                <span
                  className="lyrics-wipe"
                  key={display.index}
                  data-text={display.current}
                  style={{ '--p': `${Math.round(display.progress * 1000) / 10}%` }}
                >
                  {display.current}
                </span>
              </p>
            )}
            {display.next && <p className="lyrics-next">{display.next}</p>}
            {nextLine2 && <p className="lyrics-next dim">{nextLine2}</p>}
            {!display.current && !display.next && statusText && (
              <div className="singer-empty">
                <p className="lyrics-next">{statusText}</p>
                {playing && (
                  <a className="rec-dl" href={`/room/${code}/display`}>
                    📺 เปิดดูคลิปคาราโอเกะแทน (ปิดเสียง)
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="singer-controls">
            <button type="button" className="tool-pill" onClick={cycleSize}>
              🔤 ขนาด: {size === 'sm' ? 'S' : size === 'lg' ? 'L' : 'M'}
            </button>
            <button type="button" className="tool-pill" onClick={() => setOffset((o) => Number((o - 0.5).toFixed(1)))}>⏪ -0.5วิ</button>
            <button type="button" className="tool-pill" onClick={() => setOffset((o) => Number((o + 0.5).toFixed(1)))}>
              ⏩ +0.5วิ ({offset >= 0 ? `+${offset}` : offset}s)
            </button>
          </div>
        </div>
      )}
    </>
  );
}

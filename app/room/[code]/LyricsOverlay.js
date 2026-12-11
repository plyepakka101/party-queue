'use client';
import { useEffect, useState } from 'react';
import { lyricProgress } from '../../../lib/lyrics.js';

const EMPTY = { current: '', next: '', progress: 0, index: -1 };

export default function LyricsOverlay({ title, enabled, getTime, offset = 0, size = 'md', customLines = null }) {
  const [lines, setLines] = useState([]);
  const [statusText, setStatusText] = useState('');
  const [display, setDisplay] = useState(EMPTY);

  useEffect(() => {
    if (!enabled) {
      setLines([]);
      setStatusText('');
      setDisplay(EMPTY);
      return;
    }
    if (Array.isArray(customLines) && customLines.length > 0) {
      setLines(customLines);
      setStatusText('');
      return;
    }
    if (!title) {
      setLines([]);
      setStatusText('');
      setDisplay(EMPTY);
      return;
    }
    let cancelled = false;
    setLines([]);
    setDisplay(EMPTY);
    setStatusText('กำลังค้นหาเนื้อเพลง...');

    fetch(`/api/lyrics?title=${encodeURIComponent(title)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.found && data.lines?.length) {
          setLines(data.lines);
          setStatusText('');
        } else {
          setLines([]);
          setStatusText('ไม่พบเนื้อเพลงซิงก์สำหรับเพลงนี้ (ลองโหลดไฟล์ .LRC เสริมได้)');
        }
      })
      .catch(() => {
        if (!cancelled) setStatusText('');
      });

    return () => { cancelled = true; };
  }, [title, enabled, customLines]);

  useEffect(() => {
    if (!enabled || !lines.length) return;
    const tick = () => {
      const pos = getTime?.();
      if (typeof pos === 'number' && Number.isFinite(pos)) {
        setDisplay(lyricProgress(lines, pos, offset));
      }
    };
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [enabled, lines, getTime, offset]);

  if (!enabled || (!title && !customLines?.length)) return null;
  if (!display.current && !display.next && !statusText) return null;

  return (
    <div className={`lyrics-overlay size-${size}`} aria-live="polite">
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
      {!display.current && !display.next && statusText && <p className="lyrics-next">{statusText}</p>}
    </div>
  );
}

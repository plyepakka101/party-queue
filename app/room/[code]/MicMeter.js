'use client';
import { useEffect, useRef, useState } from 'react';
import { computeRms, evaluateKaraokeScore } from '../../../lib/micScore.js';
import { pickNewEvents, summarizeCheers } from '../../../lib/effects.js';

// Skipped-right-away songs get no card.
const MIN_SONG_MS = 20000;
const CONFETTI_COLORS = ['#ffc45c', '#3fd0c0', '#ff6b8b', '#8fa8ff', '#ffffff'];
const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 13) % 10) / 10,
  duration: 2.2 + ((i * 7) % 10) / 8,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  drift: ((i * 53) % 120) - 60,
}));

const ACTIVE_THRESHOLD = 0.035;
const PEAK_THRESHOLD = 0.14;

export default function MicMeter({ enabled, playing, events, onError }) {
  const [level, setLevel] = useState(0);
  const [card, setCard] = useState(null);
  const stats = useRef({ activeSamples: 0, totalSamples: 0, energySum: 0, peakCount: 0 });
  const prevSong = useRef(null);
  const songStartedAt = useRef(0);
  const cheers = useRef([]);
  const lastEventId = useRef(null);
  const playingRef = useRef(playing);
  const errorCb = useRef(onError);
  playingRef.current = playing;
  errorCb.current = onError;

  // Collect cheers (emoji reactions) sent while a song is playing
  useEffect(() => {
    const { fresh, nextLastId } = pickNewEvents(events, lastEventId.current);
    lastEventId.current = nextLastId;
    if (playingRef.current) {
      cheers.current.push(...fresh.filter((e) => e.kind === 'reaction'));
    }
  }, [events]);

  // When a song finishes or switches, show the end-of-song card for the previous song
  useEffect(() => {
    const prev = prevSong.current;
    const nextId = playing?.id ?? null;
    if (prev && prev.id !== nextId) {
      let mic = null;
      if (enabled && stats.current.totalSamples >= 15) {
        const result = evaluateKaraokeScore(stats.current);
        if (result.score > 0) mic = result;
      }
      const cheer = summarizeCheers(cheers.current);
      const longEnough = Date.now() - songStartedAt.current >= MIN_SONG_MS;
      if (mic || (longEnough && prev.nickname)) {
        const party = (mic && mic.score >= 88) || cheer.stars >= 3;
        setCard({ mic, cheer, party, title: prev.title, nickname: prev.nickname, key: prev.id });
      }
      stats.current = { activeSamples: 0, totalSamples: 0, energySum: 0, peakCount: 0 };
    }
    if (prev?.id !== nextId) {
      cheers.current = [];
      songStartedAt.current = Date.now();
    }
    prevSong.current = playing ? { id: playing.id, title: playing.title, nickname: playing.nickname } : null;
  }, [enabled, playing?.id, playing?.title, playing?.nickname]);

  // Auto-hide the card
  useEffect(() => {
    if (!card) return;
    const t = setTimeout(() => setCard(null), 7000);
    return () => clearTimeout(t);
  }, [card]);

  // Web Audio microphone analyser
  useEffect(() => {
    if (!enabled) {
      setLevel(0);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      errorCb.current?.('เบราว์เซอร์นี้ไม่รองรับไมโครโฟน');
      return;
    }

    let stopped = false;
    let stream = null;
    let ctx = null;
    let timer = null;

    navigator.mediaDevices.getUserMedia({ audio: true })
      .then((s) => {
        if (stopped) {
          s.getTracks().forEach((tr) => tr.stop());
          return;
        }
        stream = s;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(s);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);

        timer = setInterval(() => {
          analyser.getByteTimeDomainData(buf);
          const rms = computeRms(buf);
          setLevel(Math.min(1, rms * 4.5));
          if (playingRef.current) {
            stats.current.totalSamples += 1;
            if (rms >= ACTIVE_THRESHOLD) {
              stats.current.activeSamples += 1;
              stats.current.energySum += rms;
              if (rms >= PEAK_THRESHOLD) stats.current.peakCount += 1;
            }
          }
        }, 120);
      })
      .catch(() => {
        if (!stopped) errorCb.current?.('เปิดไมโครโฟนไม่ได้ ตรวจสิทธิ์ไมค์ในเบราว์เซอร์');
      });

    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
      ctx?.close?.().catch(() => {});
    };
  }, [enabled]);

  return (
    <>
      {enabled && (
        <div className="mic-badge" aria-label="ระดับเสียงไมค์">
          <span>🎤</span>
          <div className="mic-bars">
            {[0.2, 0.4, 0.6, 0.8, 1].map((step) => (
              <i key={step} style={{ opacity: level >= step - 0.15 ? 1 : 0.2, transform: `scaleY(${Math.max(0.25, Math.min(1, level / step))})` }} />
            ))}
          </div>
        </div>
      )}

      {card && card.party && (
        <div className="confetti" aria-hidden="true" key={`c${card.key}`}>
          {CONFETTI.map((c, i) => (
            <i
              key={i}
              style={{
                left: `${c.left}%`,
                background: c.color,
                animationDelay: `${c.delay}s`,
                animationDuration: `${c.duration}s`,
                '--drift': `${c.drift}px`,
              }}
            />
          ))}
        </div>
      )}

      {card && (
        <div className="score-card" role="status" key={card.key}>
          <button type="button" className="ghost score-close" aria-label="ปิดการ์ดสรุป" onClick={() => setCard(null)}>✕</button>
          <small className="score-kicker">จบเพลงแล้ว 🎉</small>
          <div className="score-stars" aria-label={`${card.cheer.stars} ดาวจากเสียงเชียร์`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className={n <= card.cheer.stars ? 'on' : ''} style={{ animationDelay: `${n * 0.12}s` }}>★</span>
            ))}
          </div>
          <p className="score-label">{card.cheer.label}</p>
          <p className="score-cheers">
            {card.cheer.cheers > 0
              ? <>เพื่อนเชียร์ <b>{card.cheer.cheers}</b> ครั้ง {card.cheer.topEmoji}{card.cheer.topFan && <> · แฟนตัวยง <b>{card.cheer.topFan.nickname}</b></>}</>
              : 'ยังไม่มีใครกดเชียร์เลย'}
          </p>
          {card.mic && (
            <div className="score-mic">
              <span className="score-grade">{card.mic.grade}</span>
              <span className="score-num">{card.mic.score}<span>/100</span></span>
              <small>{card.mic.label}</small>
            </div>
          )}
          <small>{card.title} ({card.nickname})</small>
        </div>
      )}
    </>
  );
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { computeRms, evaluateKaraokeScore } from '../../../lib/micScore.js';

const ACTIVE_THRESHOLD = 0.035;
const PEAK_THRESHOLD = 0.14;

export default function MicMeter({ enabled, playing, onError }) {
  const [level, setLevel] = useState(0);
  const [card, setCard] = useState(null);
  const stats = useRef({ activeSamples: 0, totalSamples: 0, energySum: 0, peakCount: 0 });
  const prevSong = useRef(null);
  const playingRef = useRef(playing);
  const errorCb = useRef(onError);
  playingRef.current = playing;
  errorCb.current = onError;

  // When a song finishes or switches, show the score card for the previous song
  useEffect(() => {
    const prev = prevSong.current;
    const nextId = playing?.id ?? null;
    if (prev && prev.id !== nextId) {
      if (enabled && stats.current.totalSamples >= 15) {
        const result = evaluateKaraokeScore(stats.current);
        if (result.score > 0) {
          setCard({ ...result, title: prev.title, nickname: prev.nickname });
        }
      }
      stats.current = { activeSamples: 0, totalSamples: 0, energySum: 0, peakCount: 0 };
    }
    prevSong.current = playing ? { id: playing.id, title: playing.title, nickname: playing.nickname } : null;
  }, [enabled, playing?.id, playing?.title, playing?.nickname]);

  // Auto-hide score card after 6 seconds
  useEffect(() => {
    if (!card) return;
    const t = setTimeout(() => setCard(null), 6000);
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

      {card && (
        <div className="score-card" role="status">
          <button type="button" className="ghost score-close" aria-label="ปิดคะแนน" onClick={() => setCard(null)}>✕</button>
          <div className="score-grade">{card.grade}</div>
          <div className="score-num">{card.score}<span>/100</span></div>
          <p className="score-label">{card.label}</p>
          <small>{card.title} ({card.nickname})</small>
        </div>
      )}
    </>
  );
}

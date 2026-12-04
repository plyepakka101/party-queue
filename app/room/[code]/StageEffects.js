'use client';
import { useEffect, useRef, useState } from 'react';
import { pickNewEvents } from '../../../lib/effects.js';

export default function StageEffects({ events }) {
  const lastSeen = useRef(null);
  const [bubbles, setBubbles] = useState([]);
  const [banners, setBanners] = useState([]);

  useEffect(() => {
    const { fresh, nextLastId } = pickNewEvents(events, lastSeen.current);
    lastSeen.current = nextLastId;
    if (!fresh.length) return;

    const newBubbles = [];
    const newBanners = [];
    for (const ev of fresh) {
      if (ev.kind === 'reaction') {
        const left = 12 + ((ev.id * 29) % 76);
        newBubbles.push({ id: ev.id, emoji: ev.content, left });
      } else if (ev.kind === 'message') {
        newBanners.push({ id: ev.id, text: ev.content, nickname: ev.nickname });
      }
    }

    if (newBubbles.length) {
      setBubbles((prev) => [...prev, ...newBubbles].slice(-24));
      setTimeout(() => {
        const ids = new Set(newBubbles.map((b) => b.id));
        setBubbles((prev) => prev.filter((b) => !ids.has(b.id)));
      }, 3400);
    }

    if (newBanners.length) {
      setBanners((prev) => [...prev, ...newBanners].slice(-5));
      setTimeout(() => {
        const ids = new Set(newBanners.map((b) => b.id));
        setBanners((prev) => prev.filter((b) => !ids.has(b.id)));
      }, 9500);
    }
  }, [events]);

  if (!bubbles.length && !banners.length) return null;

  return (
    <div className="fx-layer" aria-hidden="true">
      {banners.map((b) => (
        <div className="fx-marquee" key={b.id}>
          <span>💬 <b>{b.nickname}:</b> {b.text}</span>
        </div>
      ))}
      {bubbles.map((b) => (
        <span className="fx-emoji" key={b.id} style={{ left: `${b.left}%` }}>
          {b.emoji}
        </span>
      ))}
    </div>
  );
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { pickNewEvents, trackCombos } from '../../../lib/effects.js';
import { getSfx, playSfx } from '../../../lib/soundboard.js';

const COMBO_MIN = 3;

export default function StageEffects({ events, playSound = false }) {
  const lastSeen = useRef(null);
  const [bubbles, setBubbles] = useState([]);
  const [banners, setBanners] = useState([]);
  const [combos, setCombos] = useState([]);
  const [sfxBadges, setSfxBadges] = useState([]);
  const streaks = useRef(new Map());
  const soundEnabled = useRef(playSound);
  soundEnabled.current = playSound;

  useEffect(() => {
    const { fresh, nextLastId } = pickNewEvents(events, lastSeen.current);
    lastSeen.current = nextLastId;
    if (!fresh.length) return;

    const { streaks: nextStreaks, counts } = trackCombos(streaks.current, fresh);
    streaks.current = nextStreaks;

    const newBubbles = [];
    const newBanners = [];
    const newSfx = [];
    const comboHits = new Map(); // nickname -> best combo in this batch
    for (const ev of fresh) {
      if (ev.kind === 'reaction') {
        const left = 12 + ((ev.id * 29) % 76);
        const combo = counts.get(ev.id) ?? 1;
        newBubbles.push({ id: ev.id, emoji: ev.content, left, nickname: ev.nickname, big: combo >= COMBO_MIN });
        if (combo >= COMBO_MIN) comboHits.set(ev.nickname, { id: ev.id, nickname: ev.nickname, emoji: ev.content, count: combo });
      } else if (ev.kind === 'message') {
        newBanners.push({ id: ev.id, text: ev.content, nickname: ev.nickname });
      } else if (ev.kind === 'sfx') {
        const info = getSfx(ev.content);
        if (info) {
          if (soundEnabled.current) playSfx(info.id);
          newSfx.push({ id: ev.id, icon: info.icon, label: info.label, nickname: ev.nickname });
        }
      }
    }

    if (newBubbles.length) {
      setBubbles((prev) => [...prev, ...newBubbles].slice(-24));
      setTimeout(() => {
        const ids = new Set(newBubbles.map((b) => b.id));
        setBubbles((prev) => prev.filter((b) => !ids.has(b.id)));
      }, 3400);
    }

    if (comboHits.size) {
      const hits = [...comboHits.values()];
      setCombos((prev) => {
        const names = new Set(hits.map((h) => h.nickname));
        return [...prev.filter((c) => !names.has(c.nickname)), ...hits].slice(-3);
      });
      setTimeout(() => {
        const ids = new Set(hits.map((h) => h.id));
        setCombos((prev) => prev.filter((c) => !ids.has(c.id)));
      }, 2600);
    }

    if (newSfx.length) {
      setSfxBadges((prev) => [...prev, ...newSfx].slice(-3));
      setTimeout(() => {
        const ids = new Set(newSfx.map((s) => s.id));
        setSfxBadges((prev) => prev.filter((s) => !ids.has(s.id)));
      }, 2800);
    }

    if (newBanners.length) {
      setBanners((prev) => [...prev, ...newBanners].slice(-5));
      setTimeout(() => {
        const ids = new Set(newBanners.map((b) => b.id));
        setBanners((prev) => prev.filter((b) => !ids.has(b.id)));
      }, 9500);
    }
  }, [events]);

  if (!bubbles.length && !banners.length && !combos.length && !sfxBadges.length) return null;

  return (
    <div className="fx-layer" aria-hidden="true">
      {banners.map((b) => (
        <div className="fx-marquee" key={b.id}>
          <span>💬 <b>{b.nickname}:</b> {b.text}</span>
        </div>
      ))}
      {bubbles.map((b) => (
        <span className={`fx-emoji${b.big ? ' fx-big' : ''}`} key={b.id} style={{ left: `${b.left}%` }}>
          {b.emoji}
          {b.nickname && <small className="fx-name">{b.nickname}</small>}
        </span>
      ))}
      {(combos.length > 0 || sfxBadges.length > 0) && (
        <div className="fx-combos">
          {combos.map((c) => (
            <div className="fx-combo" key={c.id}>
              <span>{c.emoji}</span> <b>{c.nickname}</b> <strong>x{c.count}</strong> คอมโบ!
            </div>
          ))}
          {sfxBadges.map((s) => (
            <div className="fx-sfx" key={s.id}>
              <span>{s.icon}</span> <b>{s.nickname}</b> กด {s.label}!
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

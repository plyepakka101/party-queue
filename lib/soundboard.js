export const SOUND_EFFECTS = [
  { id: 'applause', icon: '👏', label: 'ปรบมือ' },
  { id: 'airhorn', icon: '📯', label: 'แตรปาร์ตี้' },
  { id: 'drumroll', icon: '🥁', label: 'กลองรัว' },
  { id: 'cheer', icon: '✨', label: 'ว้าว!' },
  { id: 'laugh', icon: '😂', label: 'ฮา!' },
];

const SFX_MAP = new Map(SOUND_EFFECTS.map((s) => [s.id, s]));

export function isValidSfx(id) {
  return SFX_MAP.has(String(id ?? ''));
}

export function getSfx(id) {
  return SFX_MAP.get(String(id ?? '')) ?? null;
}

let sharedCtx = null;
function getAudioCtx() {
  const AudioCtx = globalThis.window?.AudioContext || globalThis.window?.webkitAudioContext;
  if (!AudioCtx) return null;
  sharedCtx ??= new AudioCtx();
  if (sharedCtx.state === 'suspended') sharedCtx.resume?.().catch(() => {});
  return sharedCtx;
}

function makeNoiseBuffer(ctx, durationSec) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

export function playSfx(id) {
  if (!isValidSfx(id)) return false;
  const ctx = getAudioCtx();
  if (!ctx) return false;
  const now = ctx.currentTime;

  if (id === 'applause') {
    // Warm layered crowd claps using band-passed noise bursts
    const noise = makeNoiseBuffer(ctx, 1.7);
    for (let i = 0; i < 14; i++) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 950 + (i % 5) * 320;
      filter.Q.value = 1.2;
      const gain = ctx.createGain();
      const start = now + i * 0.095 + (i % 3) * 0.02;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(start);
      src.stop(start + 0.26);
    }
    return true;
  }

  if (id === 'airhorn') {
    // Classic party airhorn triad with slight attack pitch bend
    const freqs = [622.25, 783.99, 932.33];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.94, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.06);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
      gain.gain.setValueAtTime(0.11, now + 0.55);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.8);
    }
    return true;
  }

  if (id === 'drumroll') {
    // Building snare roll ending in a cymbal hit
    const noise = makeNoiseBuffer(ctx, 0.12);
    for (let i = 0; i < 16; i++) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1100;
      const gain = ctx.createGain();
      const t = now + i * 0.065;
      const vol = 0.06 + (i / 16) * 0.16;
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(hp).connect(gain).connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.07);
    }
    // Final crash
    const crash = ctx.createBufferSource();
    crash.buffer = makeNoiseBuffer(ctx, 0.7);
    const chp = ctx.createBiquadFilter();
    chp.type = 'highpass';
    chp.frequency.value = 2800;
    const cg = ctx.createGain();
    const ct = now + 1.06;
    cg.gain.setValueAtTime(0.28, ct);
    cg.gain.exponentialRampToValueAtTime(0.001, ct + 0.65);
    crash.connect(chp).connect(cg).connect(ctx.destination);
    crash.start(ct);
    crash.stop(ct + 0.68);
    return true;
  }

  if (id === 'cheer') {
    // Bright celebratory ascending chime arpeggio
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
    return true;
  }

  if (id === 'laugh') {
    // Playful comedic descending wah-wah-wah
    const notes = [392, 370, 349.23, 311.13];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.22;
      const dur = idx === 3 ? 0.48 : 0.18;
      osc.frequency.setValueAtTime(f, t);
      if (idx === 3) osc.frequency.exponentialRampToValueAtTime(f * 0.88, t + dur);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
    return true;
  }

  return false;
}

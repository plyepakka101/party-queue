'use client';
import { useEffect, useRef, useState } from 'react';
import { clampSeek, clampVolume, fadeOutVolume, nextPlaybackRate, stepVolume } from '../../../lib/audio.js';

const FADE_IN_MS = 1500;
const FADE_OUT_SEC = 3;

export default function Player({ videoId, itemId, onEnd, controls, status, autoFade = true, onAudioChange }) {
  const box = useRef(null);
  const player = useRef(null);
  const end = useRef(onEnd);
  const fadeEnabled = useRef(autoFade);
  const audioCb = useRef(onAudioChange);
  const targetVol = useRef(100);
  const mutedRef = useRef(false);
  const rateRef = useRef(1);
  const fadeTimer = useRef(null);
  const needsFadeIn = useRef(false);
  const [ready, setReady] = useState(false);

  end.current = onEnd;
  fadeEnabled.current = autoFade;
  audioCb.current = onAudioChange;

  function stopFadeIn() {
    if (fadeTimer.current) {
      clearInterval(fadeTimer.current);
      fadeTimer.current = null;
    }
  }

  function startFadeIn() {
    const p = player.current;
    if (!p || mutedRef.current || !fadeEnabled.current) return;
    stopFadeIn();
    const target = targetVol.current;
    const steps = 15;
    let step = 0;
    p.setVolume(0);
    fadeTimer.current = setInterval(() => {
      step += 1;
      const vol = Math.round((target * step) / steps);
      p.setVolume?.(vol);
      if (step >= steps) stopFadeIn();
    }, FADE_IN_MS / steps);
  }

  useEffect(() => {
    const saved = Number(localStorage.getItem('volume'));
    if (Number.isFinite(saved) && saved >= 0 && saved <= 100) targetVol.current = clampVolume(saved);
    audioCb.current?.({ volume: targetVol.current, muted: false, rate: rateRef.current });

    const create = () => {
      const el = document.createElement('div');
      box.current.appendChild(el);
      player.current = new window.YT.Player(el, {
        playerVars: { playsinline: 1 },
        events: {
          onReady: () => {
            player.current.setVolume(targetVol.current);
            setReady(true);
          },
          onStateChange: (e) => {
            if (e.data === window.YT.PlayerState.PLAYING && needsFadeIn.current) {
              needsFadeIn.current = false;
              startFadeIn();
            }
            if (e.data === window.YT.PlayerState.ENDED) {
              stopFadeIn();
              end.current();
            }
          },
          onError: () => {
            stopFadeIn();
            end.current();
          },
        },
      });
    };
    if (window.YT?.Player) create();
    else {
      window.onYouTubeIframeAPIReady = create;
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      document.body.appendChild(script);
    }
    return () => {
      stopFadeIn();
      player.current?.destroy?.();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    stopFadeIn();
    if (videoId) {
      needsFadeIn.current = fadeEnabled.current;
      if (fadeEnabled.current && !mutedRef.current) player.current.setVolume(0);
      else if (!mutedRef.current) player.current.setVolume(targetVol.current);
      player.current.loadVideoById(videoId);
      player.current.setPlaybackRate?.(rateRef.current);
    } else {
      needsFadeIn.current = false;
      player.current.stopVideo();
    }
  }, [ready, itemId, videoId]);

  // restore full target volume immediately when auto-fade is turned off
  useEffect(() => {
    if (!ready || autoFade || mutedRef.current) return;
    stopFadeIn();
    needsFadeIn.current = false;
    player.current?.setVolume?.(targetVol.current);
  }, [ready, autoFade]);

  // smooth fade-out during the last few seconds of each track
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      const p = player.current;
      if (!fadeEnabled.current || mutedRef.current || fadeTimer.current || !p?.getDuration) return;
      if (p.getPlayerState?.() !== 1) return;
      const duration = p.getDuration();
      if (!(duration > FADE_OUT_SEC * 2)) return;
      const remaining = duration - p.getCurrentTime();
      if (remaining > 0 && remaining <= FADE_OUT_SEC) {
        p.setVolume(fadeOutVolume(targetVol.current, remaining, FADE_OUT_SEC));
      }
    }, 250);
    return () => clearInterval(timer);
  }, [ready]);

  // lets the room page (local buttons or phone remote) control the video
  useEffect(() => {
    controls.current = (command) => {
      const p = player.current;
      if (!ready || !p) return;
      if (command === 'play') p.playVideo();
      if (command === 'pause') p.pauseVideo();
      if (command === 'restart') { p.seekTo(0, true); p.playVideo(); }
      if (command === 'stop') { stopFadeIn(); p.pauseVideo(); p.seekTo(0, true); }
      if (command === 'vol-up' || command === 'vol-down') {
        stopFadeIn();
        const next = stepVolume(targetVol.current, command === 'vol-up' ? 10 : -10);
        targetVol.current = next;
        localStorage.setItem('volume', String(next));
        if (next > 0 && mutedRef.current) {
          mutedRef.current = false;
          p.unMute();
        }
        p.setVolume(next);
        audioCb.current?.({ volume: next, muted: mutedRef.current, rate: rateRef.current });
      }
      if (command === 'mute') {
        stopFadeIn();
        mutedRef.current = !mutedRef.current;
        if (mutedRef.current) p.mute();
        else {
          p.unMute();
          p.setVolume(targetVol.current);
        }
        audioCb.current?.({ volume: targetVol.current, muted: mutedRef.current, rate: rateRef.current });
      }
      if (command === 'seek-back' || command === 'seek-fwd') {
        const cur = p.getCurrentTime?.() ?? 0;
        const dur = p.getDuration?.() ?? 0;
        p.seekTo?.(clampSeek(cur, command === 'seek-fwd' ? 10 : -10, dur), true);
      }
      if (command === 'rate-cycle' || command.startsWith('rate-')) {
        const nextRate = command === 'rate-cycle'
          ? nextPlaybackRate(rateRef.current)
          : Number(command.slice(5)) || 1;
        rateRef.current = nextRate;
        p.setPlaybackRate?.(nextRate);
        audioCb.current?.({ volume: targetVol.current, muted: mutedRef.current, rate: nextRate });
      }
    };
  }, [ready, controls]);

  // current position, reported to the second screen
  useEffect(() => {
    status.current = () => {
      const p = player.current;
      if (!ready || !p?.getCurrentTime) return null;
      return { position: p.getCurrentTime(), playing: p.getPlayerState() === 1 };
    };
  }, [ready, status]);

  return <div className="player" ref={box} />;
}

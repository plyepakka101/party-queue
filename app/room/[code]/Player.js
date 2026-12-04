'use client';
import { useEffect, useRef, useState } from 'react';

export default function Player({ videoId, itemId, onEnd, controls, status }) {
  const box = useRef(null);
  const player = useRef(null);
  const end = useRef(onEnd);
  const [ready, setReady] = useState(false);
  end.current = onEnd;

  useEffect(() => {
    const create = () => {
      const el = document.createElement('div');
      box.current.appendChild(el);
      player.current = new window.YT.Player(el, {
        playerVars: { playsinline: 1 },
        events: {
          onReady: () => setReady(true),
          onStateChange: (e) => { if (e.data === window.YT.PlayerState.ENDED) end.current(); },
          onError: () => end.current(),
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
    return () => player.current?.destroy?.();
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (videoId) player.current.loadVideoById(videoId);
    else player.current.stopVideo();
  }, [ready, itemId, videoId]);

  // lets the room page (local buttons or phone remote) control the video
  useEffect(() => {
    controls.current = (command) => {
      const p = player.current;
      if (!ready || !p) return;
      if (command === 'play') p.playVideo();
      if (command === 'pause') p.pauseVideo();
      if (command === 'restart') { p.seekTo(0, true); p.playVideo(); }
      if (command === 'stop') { p.pauseVideo(); p.seekTo(0, true); }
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

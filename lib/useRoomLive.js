'use client';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { getPollIntervalMs, roomChannelName } from './realtime.js';

let browserClient;
function getRealtimeClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  browserClient ??= createClient(url, key, { auth: { persistSession: false } });
  return browserClient;
}

export function useRoomLive(code, onRefresh, { fast = false } = {}) {
  const [live, setLive] = useState(false);
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  useEffect(() => {
    const client = getRealtimeClient();
    if (!client || !code) return;

    let debounceTimer = null;
    const channel = client
      .channel(roomChannelName(code))
      .on('broadcast', { event: 'update' }, () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => refreshRef.current?.(), 80);
      })
      .subscribe((status) => {
        setLive(status === 'SUBSCRIBED');
      });

    return () => {
      clearTimeout(debounceTimer);
      setLive(false);
      client.removeChannel(channel);
    };
  }, [code]);

  useEffect(() => {
    const ms = getPollIntervalMs({ live, fast });
    const timer = setInterval(() => refreshRef.current?.(), ms);
    return () => clearInterval(timer);
  }, [live, fast]);

  return live;
}

import React, { useEffect, useRef, useState } from 'react';

// Small bottom pill that tells admins and students when the connection is offline or slow,
// so a delayed screen is not mistaken for missing data. Fed by navigator.onLine and by the
// 'bob_network_status' events that the API layer emits while it waits/retries.
const MESSAGES = {
  offline: 'You are offline. Your work is kept on this device and will be sent when the internet is back.',
  slow: 'Slow internet — still loading, please wait (do not refresh or press buttons again).',
  retrying: 'Connection is slow or the server is busy — retrying automatically...',
  failed: 'Could not reach the server. Showing the last loaded data; it will retry automatically.',
  server_busy: 'The server is busy right now. Please retry in a few seconds.',
};

export default function NetworkStatusBanner() {
  const [state, setState] = useState(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'ok');
  const clearTimerRef = useRef(null);

  useEffect(() => {
    const scheduleClear = (ms) => {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = setTimeout(() => {
        setState((prev) => (prev === 'offline' ? prev : 'ok'));
      }, ms);
    };
    const onStatus = (e) => {
      const next = e?.detail?.state || 'ok';
      if (navigator.onLine === false) return;
      if (next === 'ok') {
        scheduleClear(1500);
        return;
      }
      setState(next);
      scheduleClear(next === 'failed' || next === 'server_busy' ? 10000 : 20000);
    };
    const onOffline = () => {
      clearTimeout(clearTimerRef.current);
      setState('offline');
    };
    const onOnline = () => {
      setState('ok');
    };
    window.addEventListener('bob_network_status', onStatus);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      clearTimeout(clearTimerRef.current);
      window.removeEventListener('bob_network_status', onStatus);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (state === 'ok' || !MESSAGES[state]) return null;
  const isBad = state === 'offline' || state === 'failed';
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-3 left-1/2 -translate-x-1/2 z-[95] max-w-[92vw] px-4 py-2 rounded-full shadow-lg text-xs font-bold flex items-center gap-2 ${
        isBad ? 'bg-rose-600 text-white' : 'bg-amber-400 text-slate-900'
      }`}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${isBad ? 'bg-white' : 'bg-slate-900 animate-pulse'}`} />
      <span>{MESSAGES[state]}</span>
    </div>
  );
}

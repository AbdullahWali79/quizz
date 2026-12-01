// Lightweight server-API polling replacements for deprecated direct Supabase Realtime channels.
// No direct browser Supabase connections or channels are opened.

const API_BASE = '/api';

const createPoller = (fn, intervalMs = 5000) => {
  if (typeof fn !== 'function') return () => {};
  const timer = setInterval(() => {
    try {
      fn();
    } catch {}
  }, intervalMs);
  return () => clearInterval(timer);
};

export function subscribeToParticipantsRealtime(onUpdate) {
  return createPoller(async () => {
    try {
      const token = localStorage.getItem('bob_admin_jwt_token') || '';
      if (!token) return;
      const res = await fetch(`${API_BASE}/registrations`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok && typeof onUpdate === 'function') {
        const data = await res.json();
        onUpdate({ source: 'poll', participants: data });
      }
    } catch {}
  }, 4000);
}

export function subscribeToAnnouncements(onUpdate) {
  return createPoller(async () => {
    try {
      const res = await fetch(`${API_BASE}/competition`);
      if (res.ok && typeof onUpdate === 'function') {
        onUpdate({ source: 'poll' });
      }
    } catch {}
  }, 10000);
}

export function subscribeToBuzzerRealtime(onUpdate) {
  return createPoller(async () => {
    try {
      const res = await fetch(`${API_BASE}/schedule/status`);
      if (res.ok && typeof onUpdate === 'function') {
        onUpdate({ source: 'poll' });
      }
    } catch {}
  }, 3000);
}

export function subscribeToCompetitionSettings(onUpdate) {
  return createPoller(async () => {
    try {
      const res = await fetch(`${API_BASE}/schedule/status`);
      if (res.ok && typeof onUpdate === 'function') {
        onUpdate({ source: 'poll' });
      }
    } catch {}
  }, 5000);
}

import { supabase } from './supabase';

/**
 * Subscribe to real-time changes on the participants table
 * Instant notification when a student registers or their status is updated
 */
export function subscribeToParticipantsRealtime(onUpdate) {
  if (!supabase) return () => {};

  try {
    const channel = supabase
      .channel('realtime_participants_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'participants' },
        (payload) => {
          if (typeof onUpdate === 'function') {
            onUpdate(payload);
          }
        }
      )
      .subscribe((status, err) => {
        if (err) {
          console.warn('Realtime participants subscription notice:', status, err?.message || err);
        }
      });

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
  } catch (err) {
    console.warn('Could not initialize Realtime participants subscription:', err?.message || err);
    return () => {};
  }
}

/**
 * Subscribe to real-time announcements
 */
export function subscribeToAnnouncements(onUpdate) {
  if (!supabase) return () => {};

  try {
    const channel = supabase
      .channel('realtime_announcements_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        (payload) => {
          if (typeof onUpdate === 'function') {
            onUpdate(payload);
          }
        }
      )
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
  } catch {
    return () => {};
  }
}

/**
 * Subscribe to real-time buzzer events & buzzer state
 */
export function subscribeToBuzzerRealtime(onUpdate) {
  if (!supabase) return () => {};

  try {
    const channel = supabase
      .channel('realtime_buzzer_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'buzzer_events' },
        (payload) => {
          if (typeof onUpdate === 'function') {
            onUpdate(payload);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'competition_settings', filter: 'key=eq.buzzer_state' },
        (payload) => {
          if (typeof onUpdate === 'function') {
            onUpdate(payload);
          }
        }
      )
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
  } catch {
    return () => {};
  }
}

/**
 * Subscribe to competition settings (round switches, schedule updates)
 */
export function subscribeToCompetitionSettings(onUpdate) {
  if (!supabase) return () => {};

  try {
    const channel = supabase
      .channel('realtime_settings_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'competition_settings' },
        (payload) => {
          if (typeof onUpdate === 'function') {
            onUpdate(payload);
          }
        }
      )
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
  } catch {
    return () => {};
  }
}

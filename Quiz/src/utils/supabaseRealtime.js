import { supabase } from './supabase';

/**
 * Subscribe to real-time changes on the participants table
 * Instant notification when a student registers or their status is updated
 */
export function subscribeToParticipantsRealtime(onUpdate) {
  if (!supabase) return () => {};

  const channel = supabase
    .channel('realtime_participants')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'participants' },
      (payload) => {
        if (typeof onUpdate === 'function') {
          onUpdate(payload);
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Subscribe to real-time announcements
 */
export function subscribeToAnnouncements(onUpdate) {
  if (!supabase) return () => {};

  const channel = supabase
    .channel('realtime_announcements')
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
    supabase.removeChannel(channel);
  };
}

/**
 * Subscribe to real-time buzzer events & buzzer state
 */
export function subscribeToBuzzerRealtime(onUpdate) {
  if (!supabase) return () => {};

  const channel = supabase
    .channel('realtime_buzzer')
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
    supabase.removeChannel(channel);
  };
}

/**
 * Subscribe to competition settings (round switches, schedule updates)
 */
export function subscribeToCompetitionSettings(onUpdate) {
  if (!supabase) return () => {};

  const channel = supabase
    .channel('realtime_settings')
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
    supabase.removeChannel(channel);
  };
}

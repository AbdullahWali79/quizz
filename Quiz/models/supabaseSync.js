import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

let supabaseClient = null;

export function getSupabaseServerClient() {
  if (!supabaseClient && SUPABASE_URL && SUPABASE_KEY) {
    try {
      supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: false }
      });
    } catch (err) {
      console.warn('⚠️ Supabase server client init failed:', err.message);
    }
  }
  return supabaseClient;
}

/**
 * Load the latest application database snapshot from Supabase
 */
export async function loadDbFromSupabase() {
  const client = getSupabaseServerClient();
  if (!client) return null;

  try {
    const { data, error } = await client
      .from('app_state_backup')
      .select('data')
      .eq('key', 'latest_full_snapshot')
      .maybeSingle();

    if (error) {
      // Table might not exist yet if SQL hasn't been run
      return null;
    }

    if (data && data.data && typeof data.data === 'object') {
      console.log('✅ Loaded database state snapshot from Supabase cloud!');
      return data.data;
    }
  } catch (err) {
    console.warn('⚠️ Could not load snapshot from Supabase:', err.message);
  }
  return null;
}

/**
 * Sync in-memory DB snapshot and active events to Supabase in background
 */
export async function syncDbToSupabase(db) {
  const client = getSupabaseServerClient();
  if (!client || !db) return;

  try {
    // 1. Persist master backup snapshot
    await client
      .from('app_state_backup')
      .upsert({
        key: 'latest_full_snapshot',
        data: db,
        updated_at: new Date().toISOString()
      }, { onConflict: 'key' });

    // 2. Sync dynamic competition settings (buzzer state, details) for real-time listeners
    if (db.buzzerState) {
      await client
        .from('competition_settings')
        .upsert({
          key: 'buzzer_state',
          value: db.buzzerState,
          updated_at: new Date().toISOString()
        }, { onConflict: 'key' }).catch(() => {});
    }

    if (db.details) {
      await client
        .from('competition_settings')
        .upsert({
          key: 'details',
          value: db.details,
          updated_at: new Date().toISOString()
        }, { onConflict: 'key' }).catch(() => {});
    }
  } catch (err) {
    // Silent fail in background so requests aren't blocked
  }
}

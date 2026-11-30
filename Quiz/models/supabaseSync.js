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
 * Map local participant object to Supabase schema row
 */
export function mapParticipantToSupabaseRow(p) {
  if (!p) return null;
  return {
    id: p.id,
    student_id: p.studentId || p.student_id || p.id,
    full_name: p.fullName || p.full_name || 'Participant',
    email: p.email || null,
    phone: p.phone || p.mobile || null,
    department: p.department || 'Computer Science',
    degree_program: p.degreeProgram || 'BS Computer Science',
    semester: p.semester || '4th Semester',
    university_name: p.universityName || 'COMSATS University Islamabad',
    campus: p.campus || 'Islamabad Campus',
    region: p.region || 'Federal Capital',
    password_hash: p.passwordHash || null,
    registration_status: p.registrationStatus || p.status || 'Pending',
    status: p.status || p.registrationStatus || 'Pending',
    role: p.role || 'Participant',
    rules_accepted: p.rulesAccepted !== false,
    registered_at: p.registeredAt || new Date().toISOString(),
    admin_notes: p.adminNotes || null,
    raw_data: p,
    updated_at: new Date().toISOString()
  };
}

/**
 * Sync an individual student participant directly to Supabase participants table
 */
export async function syncParticipantToSupabase(participant) {
  const client = getSupabaseServerClient();
  if (!client || !participant) return false;

  try {
    const row = mapParticipantToSupabaseRow(participant);
    if (!row) return false;

    const { error } = await client
      .from('participants')
      .upsert(row, { onConflict: 'id' });

    if (error) {
      console.warn('⚠️ Supabase participants table sync warning:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('⚠️ Error syncing participant to Supabase:', err.message);
    return false;
  }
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
 * Sync in-memory DB snapshot, participants, and active events to Supabase in background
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
      }, { onConflict: 'key' }).catch(() => {});

    // 2. Sync participants table if present
    if (Array.isArray(db.participants) && db.participants.length > 0) {
      const rows = db.participants.map(mapParticipantToSupabaseRow).filter(Boolean);
      // Sync top 20 latest participants for fast responsiveness
      const recent = rows.slice(0, 20);
      await client.from('participants').upsert(recent, { onConflict: 'id' }).catch(() => {});
    }

    // 3. Sync dynamic competition settings (buzzer state, details) for real-time listeners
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

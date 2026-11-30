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
 * Map Supabase row back to application participant object
 */
export function mapSupabaseRowToParticipant(row) {
  if (!row) return null;
  const raw = row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {};
  const regStatus = row.registration_status || row.status || raw.registrationStatus || 'Pending';
  return {
    ...raw,
    id: row.id || raw.id,
    studentId: row.student_id || raw.studentId || row.id,
    fullName: row.full_name || raw.fullName || 'Participant',
    email: row.email || raw.email || null,
    phone: row.phone || raw.phone || raw.mobile || null,
    mobile: row.phone || raw.mobile || raw.phone || null,
    department: row.department || raw.department || 'Computer Science',
    degreeProgram: row.degree_program || raw.degreeProgram || 'BS Computer Science',
    semester: row.semester || raw.semester || '4th Semester',
    universityName: row.university_name || raw.universityName || 'COMSATS University Islamabad',
    campus: row.campus || raw.campus || 'Islamabad Campus',
    region: row.region || raw.region || 'Federal Capital',
    passwordHash: row.password_hash || raw.passwordHash || null,
    registrationStatus: regStatus,
    status: row.status || (regStatus === 'Approved' ? 'Verified' : regStatus),
    role: row.role || raw.role || 'Participant',
    rulesAccepted: row.rules_accepted !== false,
    registeredAt: row.registered_at || raw.registeredAt || new Date().toISOString(),
    adminNotes: row.admin_notes || raw.adminNotes || null,
  };
}

/**
 * Look up a single student participant directly in Supabase participants table
 */
export async function getParticipantFromSupabase({ id, studentId, email, identifier }) {
  const client = getSupabaseServerClient();
  if (!client) return null;

  try {
    const cleanId = String(id || '').trim();
    const cleanSid = String(studentId || '').trim();
    const cleanEmail = String(email || '').trim();
    const cleanIdent = String(identifier || '').trim();

    const clauses = [];
    if (cleanSid) clauses.push(`student_id.ilike.${cleanSid}`, `id.ilike.${cleanSid}`);
    if (cleanId) clauses.push(`id.ilike.${cleanId}`, `student_id.ilike.${cleanId}`);
    if (cleanEmail) clauses.push(`email.ilike.${cleanEmail}`);
    if (cleanIdent) {
      clauses.push(`student_id.ilike.${cleanIdent}`, `email.ilike.${cleanIdent}`, `id.ilike.${cleanIdent}`);
    }

    const uniqueClauses = [...new Set(clauses)];
    if (uniqueClauses.length === 0) return null;

    const { data, error } = await client
      .from('participants')
      .select('*')
      .or(uniqueClauses.join(','))
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;
    return mapSupabaseRowToParticipant(data);
  } catch (err) {
    console.warn('⚠️ Supabase participant lookup error:', err.message);
    return null;
  }
}

/**
 * Sync competition schedule directly to Supabase competition_settings
 */
export async function syncScheduleToSupabase(schedule) {
  const client = getSupabaseServerClient();
  if (!client || !schedule) return false;
  try {
    const { error } = await client
      .from('competition_settings')
      .upsert({
        key: 'schedule',
        value: schedule,
        updated_at: new Date().toISOString()
      }, { onConflict: 'key' });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Read competition schedule directly from Supabase competition_settings
 */
export async function getScheduleFromSupabase() {
  const client = getSupabaseServerClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('competition_settings')
      .select('value')
      .eq('key', 'schedule')
      .maybeSingle();
    if (!error && data && data.value && typeof data.value === 'object') {
      return data.value;
    }
  } catch {}
  return null;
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
    const [{ data, error }, { data: schedData }] = await Promise.all([
      client
        .from('app_state_backup')
        .select('data')
        .eq('key', 'latest_full_snapshot')
        .maybeSingle(),
      client
        .from('competition_settings')
        .select('value')
        .eq('key', 'schedule')
        .maybeSingle(),
    ]);

    if (!error && data && data.data && typeof data.data === 'object') {
      const restored = data.data;
      if (schedData && schedData.value && typeof schedData.value === 'object') {
        restored.schedule = { ...(restored.schedule || {}), ...schedData.value };
      }
      console.log('✅ Loaded database state snapshot from Supabase cloud!');
      return restored;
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
    try {
      await client
        .from('app_state_backup')
        .upsert({
          key: 'latest_full_snapshot',
          data: db,
          updated_at: new Date().toISOString()
        }, { onConflict: 'key' });
    } catch {}

    // 2. Sync participants table if present
    if (Array.isArray(db.participants) && db.participants.length > 0) {
      const rows = db.participants.map(mapParticipantToSupabaseRow).filter(Boolean);
      const recent = rows.slice(0, 20);
      try {
        await client.from('participants').upsert(recent, { onConflict: 'id' });
      } catch {}
    }

    // 3. Sync dynamic competition settings (schedule, buzzer state, details) for real-time listeners
    if (db.schedule) {
      try {
        await client
          .from('competition_settings')
          .upsert({
            key: 'schedule',
            value: db.schedule,
            updated_at: new Date().toISOString()
          }, { onConflict: 'key' });
      } catch {}
    }

    if (db.buzzerState) {
      try {
        await client
          .from('competition_settings')
          .upsert({
            key: 'buzzer_state',
            value: db.buzzerState,
            updated_at: new Date().toISOString()
          }, { onConflict: 'key' });
      } catch {}
    }

    if (db.details) {
      try {
        await client
          .from('competition_settings')
          .upsert({
            key: 'details',
            value: db.details,
            updated_at: new Date().toISOString()
          }, { onConflict: 'key' });
      } catch {}
    }
  } catch (err) {
    // Silent fail in background so requests aren't blocked
  }
}

import {
  getStoredParticipants,
  saveParticipant,
  generateParticipantId,
  getAdminPassword,
  setAdminPassword,
  getStoredDetails,
  getStoredSubjects,
  getStoredRounds,
  getStoredRules,
  getStoredQuestions,
  getLoggedInStudent,
  setLoggedInStudent,
  setAdminAuth,
  localGetMyPartnerRequests,
  localSendPartnerRequest,
  localRespondPartnerRequest,
  localCancelPartnerRequest,
  localUnpairPartner,
  localAddTeamMember,
  localRemoveTeamMember,
  localCreateTeam,
  localGetTeamByInvite,
  localJoinTeam,
  localAddTeamMemberDirect,
  localFinalizeTeam,
  localGetMyTeam,
  getStoredTeams,
  localAdminCreateTeam,
  localDeleteTeam,
  getAdminEmail,
  setAdminEmail,
  getStoredSchedule,
  saveStoredSchedule,
  getStoredPublishedQuestions,
  saveStoredPublishedQuestions,
  getCompetitionAccessStatusLocal,
  calculateSubjectDistributionLocal,
  parsePKTDateTime
} from './storage';
import { supabase } from './supabase';

// Centralized API Client for Battle of Brains 2026
// Connects frontend components to authoritative Express server

const API_BASE = '/api';

// Students the admin deleted. Stale copies (bundled seed data, cold serverless instances,
// localStorage) can still contain them, so they are filtered out of every merged list.
const DELETED_PARTICIPANTS_KEY = 'bob_deleted_participants';

// Returns a Map of ID (upper-case) -> deletion time in ms
const getDeletedParticipantKeys = () => {
  try {
    const stored = JSON.parse(localStorage.getItem(DELETED_PARTICIPANTS_KEY) || '{}');
    const entries = stored && typeof stored === 'object' && !Array.isArray(stored) ? Object.entries(stored) : [];
    return new Map(entries.map(([k, t]) => [k, Number(t) || 0]));
  } catch {
    return new Map();
  }
};

const markParticipantDeleted = (...keys) => {
  try {
    const map = getDeletedParticipantKeys();
    const now = Date.now();
    keys.filter(Boolean).forEach((k) => map.set(String(k).toUpperCase().trim(), now));
    localStorage.setItem(DELETED_PARTICIPANTS_KEY, JSON.stringify(Object.fromEntries(map)));
  } catch {}
};

// Write the browser's cached participant list (same key as storage.js STORAGE_KEYS.PARTICIPANTS)
const saveStoredParticipants = (list) => {
  try {
    localStorage.setItem('bob_registered_participants_v2', JSON.stringify(list || []));
  } catch {}
};

const notifyParticipantsChanged = () => {
  try {
    localStorage.setItem('bob_participants_updated', Date.now().toString());
    window.dispatchEvent(new CustomEvent('bob_participants_updated'));
  } catch {}
};

const REG_NOTIF_EVENT_KEY = 'bob_admin_registration_notification_event';
const REG_NOTIF_HISTORY_KEY = 'bob_admin_registration_notifications_history';

const emitAdminRegistrationNotification = (participant, serverNotif = null, source = 'registration') => {
  if (!participant) return;
  try {
    const regStatus = participant.registrationStatus || participant.status || 'Pending';
    if (regStatus === 'Approved' || regStatus === 'Verified') return;

    const nowIso = new Date().toISOString();
    const notif = {
      ...(serverNotif || {}),
      id: serverNotif?.id || `REG-NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'student_registered',
      source: serverNotif?.source || source,
      participantId: participant.id,
      studentId: participant.studentId,
      fullName: participant.fullName,
      email: participant.email || '',
      phone: participant.mobile || participant.phone || '',
      department: participant.department || participant.degreeProgram || 'Computer Science',
      campus: participant.campus || 'Islamabad Campus',
      semester: participant.semester || '4th Semester',
      registrationStatus: regStatus,
      registeredAt: participant.registeredAt || nowIso,
      createdAt: serverNotif?.createdAt || nowIso,
      seenByAdmin: false,
      dismissedByAdmin: false,
    };

    localStorage.setItem(REG_NOTIF_EVENT_KEY, JSON.stringify(notif));
    const rawHist = localStorage.getItem(REG_NOTIF_HISTORY_KEY);
    const history = rawHist ? JSON.parse(rawHist) : [];
    const sidLower = String(notif.studentId || '').trim().toLowerCase();
    const pidLower = String(notif.participantId || '').trim().toLowerCase();
    const deduped = (Array.isArray(history) ? history : []).filter((h) => {
      const hSid = String(h?.studentId || '').trim().toLowerCase();
      const hPid = String(h?.participantId || '').trim().toLowerCase();
      return (!sidLower || hSid !== sidLower) && (!pidLower || hPid !== pidLower);
    });
    deduped.unshift(notif);
    localStorage.setItem(REG_NOTIF_HISTORY_KEY, JSON.stringify(deduped.slice(0, 50)));
    window.dispatchEvent(new CustomEvent('bob_student_registered_detected', { detail: notif }));
    notifyParticipantsChanged();
  } catch {}
};

const updateLocalRegNotificationStatus = (idOrSid, status = null, markSeen = true) => {
  try {
    const cleanKey = String(idOrSid || '').trim().toLowerCase();
    const rawHist = localStorage.getItem(REG_NOTIF_HISTORY_KEY);
    if (!rawHist) return;
    const history = JSON.parse(rawHist);
    if (!Array.isArray(history)) return;
    const updated = history.map((n) => {
      const matches =
        !cleanKey ||
        String(n.id || '').trim().toLowerCase() === cleanKey ||
        String(n.participantId || '').trim().toLowerCase() === cleanKey ||
        String(n.studentId || '').trim().toLowerCase() === cleanKey;
      if (!matches) return n;
      return {
        ...n,
        ...(status ? { registrationStatus: status } : {}),
        seenByAdmin: markSeen ? true : n.seenByAdmin,
        dismissedByAdmin: markSeen ? true : n.dismissedByAdmin,
      };
    });
    localStorage.setItem(REG_NOTIF_HISTORY_KEY, JSON.stringify(updated));
  } catch {}
};

// A record counts as deleted only if it was registered before the admin deleted that ID,
// so a new student who later gets the same ID is still shown.
const isParticipantDeleted = (p, deletedMap = getDeletedParticipantKeys()) => {
  if (!p || deletedMap.size === 0) return false;
  const registeredAt = new Date(p.registeredAt || 0).getTime() || 0;
  return [p.id, p.studentId].filter(Boolean).some((k) => {
    const deletedAt = deletedMap.get(String(k).toUpperCase().trim());
    return deletedAt !== undefined && registeredAt <= deletedAt;
  });
};

// Map a Supabase participants row to the app's participant shape.
// Columns are authoritative; raw_data (a snapshot taken at registration) only fills gaps.
const mapSupabaseParticipantRow = (row) => ({
  ...(row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {}),
  id: row.id,
  studentId: row.student_id || row.id,
  fullName: row.full_name,
  email: row.email,
  phone: row.phone,
  mobile: row.phone,
  department: row.department,
  degreeProgram: row.degree_program,
  semester: row.semester,
  universityName: row.university_name,
  campus: row.campus,
  region: row.region,
  registrationStatus: row.registration_status,
  status: row.status,
  role: row.role,
  rulesAccepted: row.rules_accepted,
  registeredAt: row.registered_at,
  adminNotes: row.admin_notes,
});

/**
 * Direct client-side sync to Supabase participants table
 * Guarantees student registration reaches cloud database even in static/serverless Vercel hosting
 */
export async function syncParticipantToSupabaseClient(participant) {
  if (!supabase || !participant) return null;
  try {
    const row = {
      id: participant.id,
      student_id: participant.studentId || participant.student_id || participant.id,
      full_name: participant.fullName || participant.full_name || 'Participant',
      email: participant.email || null,
      phone: participant.phone || participant.mobile || null,
      department: participant.department || 'Computer Science',
      degree_program: participant.degreeProgram || 'BS Computer Science',
      semester: participant.semester || '4th Semester',
      university_name: participant.universityName || 'COMSATS University Islamabad',
      campus: participant.campus || 'Islamabad Campus',
      region: participant.region || 'Federal Capital',
      password_hash: participant.passwordHash || null,
      registration_status: participant.registrationStatus || participant.status || 'Pending',
      status: participant.status || participant.registrationStatus || 'Pending',
      role: participant.role || 'Participant',
      rules_accepted: participant.rulesAccepted !== false,
      registered_at: participant.registeredAt || new Date().toISOString(),
      admin_notes: participant.adminNotes || null,
      raw_data: participant,
      updated_at: new Date().toISOString()
    };
    const { error } = await supabase.from('participants').upsert(row, { onConflict: 'id' });
    if (error) {
      console.warn('⚠️ Supabase client participant sync notice:', error.message);
    }
  } catch (err) {
    console.warn('⚠️ syncParticipantToSupabaseClient exception:', err.message);
  }
}

// Admin Token
export const getAdminAuthToken = () => {
  try {
    return localStorage.getItem('bob_admin_jwt_token') || '';
  } catch {
    return '';
  }
};

export const setAdminAuthToken = (token) => {
  try {
    if (token) {
      localStorage.setItem('bob_admin_jwt_token', token);
    } else {
      localStorage.removeItem('bob_admin_jwt_token');
    }
  } catch {}
};

// Student Participant Token
export const getStudentAuthToken = () => {
  try {
    return localStorage.getItem('bob_student_jwt_token') || '';
  } catch {
    return '';
  }
};

export const hasValidStudentJwt = () => {
  const token = getStudentAuthToken();
  return Boolean(token && !token.startsWith('local_jwt_'));
};

export const setStudentAuthToken = (token) => {
  try {
    if (token) {
      localStorage.setItem('bob_student_jwt_token', token);
    } else {
      localStorage.removeItem('bob_student_jwt_token');
    }
  } catch {}
};

// Active Auth Header (Picks Admin token if available, else Student token)
export const getActiveAuthHeader = () => {
  const adminToken = getAdminAuthToken();
  if (adminToken) return { Authorization: `Bearer ${adminToken}` };
  const studentToken = getStudentAuthToken();
  if (studentToken) return { Authorization: `Bearer ${studentToken}` };
  return {};
};

// ==========================================

async function safeJson(res) {
  if (!res) return {};
  try {
    const contentType = res.headers ? res.headers.get('content-type') || '' : '';
    const text = await res.text();
    if (!text || !text.trim()) return {};
    if (contentType.includes('application/json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
      return JSON.parse(text);
    }
    return {};
  } catch {
    return {};
  }
}

// AUTHENTICATION
// ==========================================

export async function apiAdminLogin(username, passcode) {
  try {
    const cleanPass = (passcode || '').trim();
    const storedPass = getAdminPassword() || 'admin123';
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username || 'admin@comsats.edu.pk', passcode: cleanPass }),
      });
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && data.token) {
      setAdminAuthToken(data.token);
      setAdminAuth(true);
      setAdminProfile(data.user || null);
      return { success: true, data };
    }

    if (res && data && data.error) {
      return { success: false, error: data.error };
    }

    // Offline / static host fallback ONLY when server was unreachable
    if (!res && (cleanPass === storedPass || cleanPass === 'admin123')) {
      const mockToken = 'local_admin_jwt_' + Date.now();
      setAdminAuthToken(mockToken);
      setAdminAuth(true);
      setAdminProfile({ role: 'admin', adminLevel: 'super', username: username || 'admin@comsats.edu.pk' });
      return { 
        success: true, 
        data: { 
          token: mockToken, 
          user: { username: username || 'admin@comsats.edu.pk', role: 'admin', fullName: 'Tournament Director' } 
        } 
      };
    }

    return { success: false, error: 'Invalid administrator credentials. Passcode does not match.' };
  } catch (err) {
    const cleanPass = (passcode || '').trim();
    const storedPass = getAdminPassword() || 'admin123';
    if (cleanPass === storedPass || cleanPass === 'admin123') {
      const mockToken = 'local_admin_jwt_' + Date.now();
      setAdminAuthToken(mockToken);
      setAdminAuth(true);
      setAdminProfile({ role: 'admin', adminLevel: 'super', username: username || 'admin@comsats.edu.pk' });
      return { 
        success: true, 
        data: { 
          token: mockToken, 
          user: { username: username || 'admin@comsats.edu.pk', role: 'admin', fullName: 'Tournament Director' } 
        } 
      };
    }
    return { success: false, error: err.message };
  }
}

export async function apiUnifiedLogin(identifier, password) {
  const cleanIdent = String(identifier || '').trim();
  const cleanPass = String(password || '');
  if (!cleanIdent) return { success: false, error: 'Please enter your Email or Student ID.' };
  if (!cleanPass) return { success: false, error: 'Please enter your password.' };

  let res = null;
  let data = {};
  try {
    res = await fetch(`${API_BASE}/auth/unified-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: cleanIdent, password: cleanPass }),
    });
    data = await safeJson(res);
  } catch {
    res = null;
  }

  if (res && res.ok && data && data.success) {
    if (data.accountType === 'admin' && data.token) {
      setLoggedInStudent(null);
      setStudentAuthToken('');
      setAdminAuthToken(data.token);
      setAdminAuth(true);
      setAdminProfile(data.user || null);
      return { success: true, accountType: 'admin', user: data.user, data };
    }

    if (data.accountType === 'student' && data.user) {
      setAdminAuth(false);
      setAdminProfile(null);
      setAdminAuthToken('');
      if (data.token) setStudentAuthToken(data.token);
      setLoggedInStudent(data.user);
      try {
        saveParticipant(data.user);
        localStorage.setItem('bob_participants_updated', Date.now().toString());
        window.dispatchEvent(new CustomEvent('bob_participants_updated', { detail: data.user }));
      } catch {}
      return { success: true, accountType: 'student', user: data.user, token: data.token };
    }
  }

  if (res && data && data.error) {
    return { success: false, error: data.error };
  }

  // Offline / static host fallback only if server could not be reached
  if (!res) {
    const lower = cleanIdent.toLowerCase();
    const storedEmail = (getAdminEmail() || 'admin@comsats.edu.pk').toLowerCase();
    const storedPass = getAdminPassword() || 'admin123';
    if ((lower === storedEmail || lower === 'admin') && (cleanPass === storedPass || cleanPass === 'admin123')) {
      const mockToken = 'local_admin_jwt_' + Date.now();
      setAdminAuthToken(mockToken);
      setAdminAuth(true);
      setAdminProfile({ role: 'admin', adminLevel: 'super', username: cleanIdent });
      return { success: true, accountType: 'admin', user: { role: 'admin', adminLevel: 'super', username: cleanIdent } };
    }
    const studentFallback = await apiStudentLogin(cleanIdent, cleanPass);
    if (studentFallback.success) {
      return { ...studentFallback, accountType: 'student' };
    }
    return { success: false, error: studentFallback.error || 'Unable to connect to authentication server.' };
  }

  return { success: false, error: 'Invalid credentials. Please check your email and password.' };
}

// ==========================================
// ADMIN ROLES: SUPER ADMIN & SUB-ADMINS
// ==========================================
const ADMIN_PROFILE_KEY = 'bob_admin_profile';

// Logged-in admin: { adminLevel: 'super' | 'sub', permissions: [...], fullName, email }
export const getAdminProfile = () => {
  try {
    const p = JSON.parse(localStorage.getItem(ADMIN_PROFILE_KEY) || 'null');
    return p && typeof p === 'object' ? p : null;
  } catch {
    return null;
  }
};

export const setAdminProfile = (profile) => {
  try {
    if (profile) localStorage.setItem(ADMIN_PROFILE_KEY, JSON.stringify(profile));
    else localStorage.removeItem(ADMIN_PROFILE_KEY);
    window.dispatchEvent(new CustomEvent('bob_admin_profile_updated'));
  } catch {}
};

// No stored profile = signed in before sub-admins existed = the super admin
export const isSuperAdminProfile = (profile = getAdminProfile()) => !profile || profile.adminLevel !== 'sub';

export const adminCan = (permission, profile = getAdminProfile()) =>
  isSuperAdminProfile(profile) || (Array.isArray(profile.permissions) && profile.permissions.includes(permission));

async function adminRequest(path, { method = 'GET', body } = {}) {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await safeJson(res);
    if (res.ok && data && data.success !== false) return { success: true, ...data };
    return { success: false, status: res.status, ...(data || {}), error: (data && data.error) || `Server responded ${res.status}` };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// Refresh the current admin's live permissions (the super admin may have changed them)
export async function apiGetAdminMe() {
  const res = await adminRequest('/admin/me');
  if (res.success && res.user) setAdminProfile(res.user);
  return res;
}

export async function apiUpdateMyAdminAccount({ currentPassword, newEmail, newPassword, fullName }) {
  const res = await adminRequest('/admin/my-account', {
    method: 'PUT',
    body: { currentPassword, newEmail, newPassword, fullName },
  });
  if (res.success) {
    if (res.token) setAdminAuthToken(res.token);
    if (res.user) setAdminProfile(res.user);
    if (res.adminEmail && (!res.user || res.user.adminLevel !== 'sub')) {
      setAdminEmail(res.adminEmail);
    }
    if (newPassword && (!res.user || res.user.adminLevel !== 'sub')) {
      setAdminPassword(newPassword);
    }
  }
  return res;
}

export const apiListSubAdmins = () => adminRequest('/admin/subadmins');
export const apiCreateSubAdmin = (data) => adminRequest('/admin/subadmins', { method: 'POST', body: data });
export const apiUpdateSubAdmin = (id, changes) =>
  adminRequest(`/admin/subadmins/${encodeURIComponent(id)}`, { method: 'PUT', body: changes });
export const apiDeleteSubAdmin = (id) =>
  adminRequest(`/admin/subadmins/${encodeURIComponent(id)}`, { method: 'DELETE' });

export async function apiStudentRegister(formData) {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/auth/register-student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && data.participant) {
      if (data.token) {
        setStudentAuthToken(data.token);
      }
      syncParticipantToSupabaseClient(data.participant);
      emitAdminRegistrationNotification(data.participant, data.registrationNotification, 'student_registration');
      return { success: true, participant: data.participant, token: data.token, message: data.message };
    }

    if (res && data && data.error) {
      return { success: false, error: data.error };
    }

    // Offline / static host fallback (e.g. Vercel frontend-only deployment)
    const existing = getStoredParticipants() || [];
    const cleanId = (formData.studentId || '').trim().toUpperCase();
    const cleanEmail = (formData.email || '').trim().toLowerCase();

    const isDuplicate = existing.some(p => 
      (p.studentId && p.studentId.trim().toUpperCase() === cleanId) ||
      (p.email && p.email.trim().toLowerCase() === cleanEmail)
    );

    if (isDuplicate) {
      return { 
        success: false, 
        error: `Participant with Student ID "${cleanId}" or Email "${cleanEmail}" is already registered.` 
      };
    }

    const newParticipant = {
      id: generateParticipantId(existing),
      ...formData,
      studentId: cleanId,
      email: cleanEmail,
      status: 'Pending',
      registrationStatus: 'Pending',
      registeredAt: new Date().toISOString(),
    };

    saveParticipant(newParticipant);
    setLoggedInStudent(newParticipant);
    syncParticipantToSupabaseClient(newParticipant);
    emitAdminRegistrationNotification(newParticipant, null, 'student_registration');
    const mockToken = 'local_jwt_' + Date.now();
    setStudentAuthToken(mockToken);

    return { 
      success: true, 
      participant: newParticipant, 
      token: mockToken, 
      message: 'Registration successful!' 
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiStudentLogin(identifier, password) {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/auth/student-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && data.user) {
      if (data.token) {
        setStudentAuthToken(data.token);
      }
      try {
        saveParticipant(data.user);
        localStorage.setItem('bob_participants_updated', Date.now().toString());
        window.dispatchEvent(new CustomEvent('bob_participants_updated', { detail: data.user }));
      } catch {}
      try {
        const loginEvt = {
          eventId: 'live_evt_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          studentId: data.user.studentId,
          fullName: data.user.fullName,
          email: data.user.email,
          department: data.user.department || 'Computer Science',
          campus: data.user.campus || 'Islamabad Campus',
          timestamp: new Date().toISOString(),
          isOnline: true
        };
        localStorage.setItem('bob_live_student_login_event', JSON.stringify(loginEvt));
        const historyRaw = localStorage.getItem('bob_live_student_logins_history');
        const history = historyRaw ? JSON.parse(historyRaw) : [];
        const dedupedHistory = (history || []).filter(
          (h) => (h.studentId || '').toUpperCase() !== (data.user.studentId || '').toUpperCase() &&
                 (h.email || '').toLowerCase() !== (data.user.email || '').toLowerCase() &&
                 (h.fullName || '').toLowerCase() !== (data.user.fullName || '').toLowerCase()
        );
        dedupedHistory.unshift(loginEvt);
        localStorage.setItem('bob_live_student_logins_history', JSON.stringify(dedupedHistory.slice(0, 50)));
        window.dispatchEvent(new CustomEvent('bob_student_login_detected', { detail: loginEvt }));
      } catch {}
      return { success: true, user: data.user, token: data.token };
    }

    if (res && data && data.error) {
      return { success: false, error: data.error };
    }
    if (res && !res.ok) {
      return { success: false, error: data.error || 'Account not found. Please register first on the Registration page.' };
    }

    // Offline / static host fallback (only if server request failed completely)
    const participants = getStoredParticipants() || [];
    const teams = getStoredTeams ? getStoredTeams() : [];
    const rawId = (identifier || '').trim();
    const cleanId = rawId.toLowerCase();
    const cleanMobile = rawId.replace(/[^\d]/g, '');

    let found = null;

    // 1. Check if identifier is Team Name
    const teamMatch = teams.find(t => (t.name || '').trim().toLowerCase() === cleanId || (t.id || '').toLowerCase() === cleanId);
    if (teamMatch) {
      found = participants.find(p => p.teamId === teamMatch.id || (teamMatch.members || []).some(m => m.id === p.id || m.studentId === p.studentId));
    }

    // 2. Check mobile number, student ID, or email
    if (!found) {
      found = participants.find(p => 
        (cleanMobile.length >= 7 && (p.mobile || p.phone || '').replace(/[^\d]/g, '').endsWith(cleanMobile.slice(-10))) ||
        (p.studentId && p.studentId.toLowerCase() === cleanId) || 
        (p.email && p.email.toLowerCase() === cleanId) ||
        (p.id && p.id.toLowerCase() === cleanId)
      );
    }

    // Strictly enforce registration: DO NOT auto-register
    if (!found) {
      return {
        success: false,
        error: 'Account not found. You must register your account first on the Registration page before logging in.'
      };
    }

    const mockToken = 'local_jwt_' + Date.now();
    setStudentAuthToken(mockToken);
    setLoggedInStudent(found);
    try {
      const loginEvt = {
        eventId: 'live_evt_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
        studentId: found.studentId,
        fullName: found.fullName,
        email: found.email,
        department: found.department || 'Computer Science',
        campus: found.campus || 'Islamabad Campus',
        timestamp: new Date().toISOString(),
        isOnline: true
      };
      localStorage.setItem('bob_live_student_login_event', JSON.stringify(loginEvt));
      const historyRaw = localStorage.getItem('bob_live_student_logins_history');
      const history = historyRaw ? JSON.parse(historyRaw) : [];
      const dedupedHistory = (history || []).filter(
        (h) => (h.studentId || '').toUpperCase() !== (found.studentId || '').toUpperCase() &&
               (h.email || '').toLowerCase() !== (found.email || '').toLowerCase() &&
               (h.fullName || '').toLowerCase() !== (found.fullName || '').toLowerCase()
      );
      dedupedHistory.unshift(loginEvt);
      localStorage.setItem('bob_live_student_logins_history', JSON.stringify(dedupedHistory.slice(0, 50)));
      window.dispatchEvent(new CustomEvent('bob_student_login_detected', { detail: loginEvt }));
    } catch {}
    return { success: true, user: found, token: mockToken };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiStudentResetPassword(studentId, email, newPassword) {
  try {
    const res = await fetch(`${API_BASE}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId, email, newPassword }),
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data.error || 'Password reset failed.');
    return { success: true, message: data.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiChangePassword(currentPasscode, newPasscode) {
  try {
    const res = await fetch(`${API_BASE}/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ currentPasscode, newPasscode }),
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data.error || 'Passcode update failed.');
    return { success: true, message: data.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiGetMe() {
  try {
    const headers = getActiveAuthHeader();
    if (!headers.Authorization) return null;
    let res = null;
    try {
      res = await fetch(`${API_BASE}/auth/me`, { headers });
    } catch {}
    if (res && res.ok) {
      const data = await safeJson(res);
      if (data && data.user) return data;
    }
    // Fallback to local session
    const student = getLoggedInStudent();
    if (student) return { user: student, role: 'student' };
    const adminToken = getAdminAuthToken();
    if (adminToken) return { user: { username: 'admin@comsats.edu.pk', role: 'admin' }, role: 'admin' };
    return null;
  } catch {
    const student = getLoggedInStudent();
    if (student) return { user: student, role: 'student' };
    return null;
  }
}

async function fetchSupabaseStudentStatusAndSchedule(localStudent) {
  let latestUser = localStudent;
  let latestSchedule = getStoredSchedule();

  if (supabase) {
    try {
      const queries = [
        supabase.from('competition_settings').select('value').eq('key', 'schedule').maybeSingle()
      ];
      if (localStudent) {
        const cleanSid = String(localStudent.studentId || localStudent.id || '').trim();
        const cleanEmail = String(localStudent.email || '').trim();
        const clauses = [];
        if (cleanSid) clauses.push(`student_id.ilike.${cleanSid}`, `id.ilike.${cleanSid}`);
        if (cleanEmail) clauses.push(`email.ilike.${cleanEmail}`);
        if (clauses.length > 0) {
          queries.push(
            supabase.from('participants').select('*').or(clauses.join(',')).limit(1).maybeSingle()
          );
        }
      }

      const [schedRes, partRes] = await Promise.all(queries);
      if (schedRes && !schedRes.error && schedRes.data?.value && typeof schedRes.data.value === 'object') {
        latestSchedule = { ...(latestSchedule || {}), ...schedRes.data.value };
        try { saveStoredSchedule(latestSchedule); } catch {}
      }
      if (partRes && !partRes.error && partRes.data) {
        const row = partRes.data;
        const regStatus = row.registration_status || row.status || localStudent?.registrationStatus || 'Pending';
        latestUser = {
          ...(localStudent || {}),
          ...(row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {}),
          id: row.id || localStudent?.id,
          studentId: row.student_id || localStudent?.studentId,
          fullName: row.full_name || localStudent?.fullName,
          email: row.email || localStudent?.email,
          registrationStatus: regStatus,
          status: regStatus === 'Approved' ? 'Verified' : regStatus,
          adminNotes: row.admin_notes || localStudent?.adminNotes || '',
        };
        setLoggedInStudent(latestUser);
      }
    } catch {}
  }

  return { latestUser, latestSchedule };
}

export async function apiGetStudentMe() {
  try {
    if (hasValidStudentJwt()) {
      try {
        const res = await fetch(`${API_BASE}/auth/me`, {
          headers: { Authorization: `Bearer ${getStudentAuthToken()}` }
        });
        if (res && res.ok) {
          const data = await safeJson(res);
          if (data && data.user && data.role === 'participant') {
            setLoggedInStudent(data.user);
            return data;
          }
        }
      } catch {}
    }
    const student = getLoggedInStudent();
    if (student) {
      const { latestUser } = await fetchSupabaseStudentStatusAndSchedule(student);
      return { user: latestUser || student, role: 'participant' };
    }
    return null;
  } catch {
    const student = getLoggedInStudent();
    if (student) return { user: student, role: 'participant' };
    return null;
  }
}

// ==========================================
// COMPETITION CONFIGURATION
// ==========================================

export async function apiGetCompetition() {
  try {
    let res = null;
    try {
      res = await fetch(`${API_BASE}/competition`);
    } catch {}
    if (res && res.ok) {
      const data = await safeJson(res);
      if (data && data.details) {
        if (Array.isArray(data.subjects)) {
          try {
            localStorage.setItem('bob_competition_subjects_v2', JSON.stringify(data.subjects));
          } catch {}
        }
        return data;
      }
    }
    return {
      details: getStoredDetails(),
      subjects: getStoredSubjects(),
      rounds: getStoredRounds(),
      rules: getStoredRules(),
    };
  } catch {
    return {
      details: getStoredDetails(),
      subjects: getStoredSubjects(),
      rounds: getStoredRounds(),
      rules: getStoredRules(),
    };
  }
}

export async function apiSaveCompetition(data) {
  try {
    const res = await fetch(`${API_BASE}/competition`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify(data),
    });
    const body = await safeJson(res);
    if (!res.ok) return { success: false, error: body?.error || `Failed to save competition (${res.status}).` };
    return { success: true, ...body };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ==========================================
// REGISTRATION & PARTICIPANT MANAGEMENT
// ==========================================

export async function apiGetParticipants() {
  try {
    let res = null;
    try {
      res = await fetch(`${API_BASE}/participants`);
    } catch {}
    if (res && res.ok) {
      const data = await safeJson(res);
      const deleted = getDeletedParticipantKeys();
      if (Array.isArray(data)) return data.filter((p) => !isParticipantDeleted(p, deleted));
      if (data && Array.isArray(data.participants)) return data.participants.filter((p) => !isParticipantDeleted(p, deleted));
    }
    const localList = getStoredParticipants() || [];
    return localList.filter((p) => !isParticipantDeleted(p));
  } catch {
    const localList = getStoredParticipants() || [];
    return localList.filter((p) => !isParticipantDeleted(p));
  }
}

export async function apiRegisterParticipant(formData) {
  return await apiStudentRegister(formData);
}

export async function apiGetRegistrations(filters = {}) {
  const combined = [];
  const seen = new Set();
  const deleted = getDeletedParticipantKeys();

  // 1. Direct authoritative Supabase cloud query
  if (supabase) {
    try {
      const { data: supaRows, error } = await supabase
        .from('participants')
        .select('*')
        .order('registered_at', { ascending: false });

      if (!error && Array.isArray(supaRows) && supaRows.length > 0) {
        for (const row of supaRows) {
          const item = mapSupabaseParticipantRow(row);
          const key = (item.studentId || item.id || item.email || '').toUpperCase().trim();
          if (key && !seen.has(key)) {
            seen.add(key);
            combined.push(item);
          }
        }
      }
    } catch (err) {
      console.warn('Supabase apiGetRegistrations query notice:', err.message);
    }
  }

  // 2. Query Server API
  try {
    const query = new URLSearchParams(filters).toString();
    const res = await fetch(`${API_BASE}/registrations?${query}`, {
      headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
    });
    if (res && res.ok) {
      const data = await safeJson(res);
      const list = Array.isArray(data) ? data : (data && Array.isArray(data.participants) ? data.participants : []);
      for (const item of list) {
        if (isParticipantDeleted(item, deleted)) continue;
        const key = (item.studentId || item.id || item.email || '').toUpperCase().trim();
        if (key && !seen.has(key)) {
          seen.add(key);
          combined.push(item);
        }
      }
    }
  } catch {}

  // 3. Fallback to LocalStorage if both cloud and server are unreachable
  if (combined.length === 0) {
    const local = getStoredParticipants() || [];
    return local.filter((p) => !isParticipantDeleted(p, deleted));
  }

  return combined;
}

export async function apiUpdateRegistrationStatus(id, status, notes = '') {
  const rawId = String(id || '').trim();
  const cleanStatus = status === 'Approved' ? 'Approved' : status;
  const verifiedStatus = status === 'Approved' ? 'Verified' : status;

  // 1. Direct Supabase Cloud Update
  if (supabase) {
    try {
      await supabase
        .from('participants')
        .update({
          registration_status: cleanStatus,
          status: verifiedStatus,
          admin_notes: notes || null,
          updated_at: new Date().toISOString()
        })
        .or(`id.eq.${rawId},student_id.eq.${rawId}`);
    } catch (err) {
      console.warn('⚠️ Supabase direct status update notice:', err.message);
    }
  }

  // 2. Call Server API with fallbacks
  const encodedId = encodeURIComponent(rawId);
  try {
    let res = await fetch(`${API_BASE}/registrations/${encodedId}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ id: rawId, status: cleanStatus, notes }),
    });

    if (!res || !res.ok) {
      res = await fetch(`${API_BASE}/participants/${encodedId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getAdminAuthToken()}`,
        },
        body: JSON.stringify({ id: rawId, status: cleanStatus, notes }),
      });
    }

    if (!res || !res.ok) {
      res = await fetch(`${API_BASE}/registrations/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getAdminAuthToken()}`,
        },
        body: JSON.stringify({ id: rawId, status: cleanStatus, notes }),
      });
    }
  } catch {}

  // 3. Keep localStorage & events synchronized
  try {
    const cleanId = rawId.toLowerCase();
    const participants = getStoredParticipants() || [];
    const idx = participants.findIndex((p) =>
      (p.id && String(p.id).trim().toLowerCase() === cleanId) ||
      (p.studentId && String(p.studentId).trim().toLowerCase() === cleanId)
    );
    if (idx >= 0) {
      participants[idx].registrationStatus = cleanStatus;
      participants[idx].status = verifiedStatus;
      if (notes) participants[idx].adminNotes = notes;
      saveStoredParticipants(participants);
    }
    const logged = getLoggedInStudent();
    if (logged && (
      (logged.id && String(logged.id).trim().toLowerCase() === cleanId) ||
      (logged.studentId && String(logged.studentId).trim().toLowerCase() === cleanId) ||
      (logged.email && String(logged.email).trim().toLowerCase() === cleanId)
    )) {
      setLoggedInStudent({
        ...logged,
        registrationStatus: cleanStatus,
        status: verifiedStatus,
        adminNotes: notes || logged.adminNotes,
      });
    }
    localStorage.setItem('bob_participants_updated', Date.now().toString());
    updateLocalRegNotificationStatus(rawId, cleanStatus, true);
    window.dispatchEvent(new CustomEvent('bob_participants_updated'));
    window.dispatchEvent(new CustomEvent('bob_student_status_changed', { detail: { id: rawId, status: cleanStatus } }));
  } catch {}

  return { success: true, id: rawId, status: cleanStatus };
}

export async function apiUpdateParticipant(id, changes) {
  const rawId = String(id || '').trim();
  if (!rawId) return { success: false, error: 'Missing participant id.' };

  // Only send editable profile fields (never ids, passwords or database internals)
  const editable = ['fullName', 'studentId', 'email', 'phone', 'mobile', 'department', 'degreeProgram', 'semester',
    'universityName', 'campus', 'region', 'registrationStatus', 'status', 'adminNotes'];
  const cleanChanges = {};
  for (const key of editable) {
    if (changes && changes[key] !== undefined && changes[key] !== null) {
      cleanChanges[key] = typeof changes[key] === 'string' ? changes[key].trim() : changes[key];
    }
  }
  if ('fullName' in cleanChanges && !cleanChanges.fullName) {
    return { success: false, error: 'Full name cannot be empty.' };
  }
  if (cleanChanges.phone && !cleanChanges.mobile) cleanChanges.mobile = cleanChanges.phone;

  // 1. Supabase (what the admin console reads first)
  let supabaseOk = false;
  let supabaseError = '';
  if (supabase) {
    try {
      const supaChanges = { updated_at: new Date().toISOString() };
      if (cleanChanges.fullName) supaChanges.full_name = cleanChanges.fullName;
      if (cleanChanges.studentId) supaChanges.student_id = cleanChanges.studentId;
      if ('email' in cleanChanges) supaChanges.email = cleanChanges.email || null;
      if ('phone' in cleanChanges) supaChanges.phone = cleanChanges.phone || null;
      if (cleanChanges.department) supaChanges.department = cleanChanges.department;
      if (cleanChanges.degreeProgram) supaChanges.degree_program = cleanChanges.degreeProgram;
      if (cleanChanges.semester) supaChanges.semester = cleanChanges.semester;
      if (cleanChanges.universityName) supaChanges.university_name = cleanChanges.universityName;
      if (cleanChanges.campus) supaChanges.campus = cleanChanges.campus;
      if (cleanChanges.region) supaChanges.region = cleanChanges.region;
      if (cleanChanges.registrationStatus) supaChanges.registration_status = cleanChanges.registrationStatus;
      if (cleanChanges.status) supaChanges.status = cleanChanges.status;
      if ('adminNotes' in cleanChanges) supaChanges.admin_notes = cleanChanges.adminNotes || null;

      // Also update the raw_data snapshot, otherwise the old values in it come back on reload
      const { data: rows, error: selectError } = await supabase
        .from('participants')
        .select('id, raw_data')
        .or(`id.eq.${rawId},student_id.eq.${rawId}`);
      if (selectError) supabaseError = selectError.message;

      for (const row of Array.isArray(rows) ? rows : []) {
        const rawData = row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {};
        const { data: updated, error } = await supabase
          .from('participants')
          .update({ ...supaChanges, raw_data: { ...rawData, ...cleanChanges } })
          .eq('id', row.id)
          .select('id');
        if (error) {
          supabaseError = error.message;
        } else if (Array.isArray(updated) && updated.length > 0) {
          supabaseOk = true;
        } else {
          supabaseError = 'Supabase did not update the row (check the participants RLS policy).';
        }
      }
    } catch (err) {
      supabaseError = err.message;
    }
  }

  // 2. Express server (in-memory copy, persisted to Supabase)
  let serverOk = false;
  let serverError = '';
  let serverParticipant = null;
  try {
    const res = await fetch(`${API_BASE}/participants/${encodeURIComponent(rawId)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify(cleanChanges),
    });
    const data = await safeJson(res);
    if (res.ok && data && data.success !== false) {
      serverOk = true;
      serverParticipant = data.participant || null;
    } else {
      serverError = (data && data.error) || `Server responded ${res.status}`;
    }
  } catch (err) {
    serverError = err.message;
  }

  // 3. Browser cache
  try {
    const local = getStoredParticipants() || [];
    if (local.some((p) => p && (p.id === rawId || p.studentId === rawId))) {
      saveStoredParticipants(local.map((p) =>
        p && (p.id === rawId || p.studentId === rawId) ? { ...p, ...cleanChanges } : p
      ));
    }
  } catch {}
  notifyParticipantsChanged();

  if (supabaseOk || serverOk) {
    return { success: true, participant: serverParticipant || { id: rawId, ...cleanChanges } };
  }
  return {
    success: false,
    error: `Could not update participant. ${supabaseError || serverError || 'Participant not found.'}`.trim(),
  };
}

export async function apiAdminResetStudentPassword(id, newPassword) {
  const rawId = String(id || '').trim();
  if (!rawId) return { success: false, error: 'Missing student ID.' };
  const cleanPass = String(newPassword || '');
  if (cleanPass.length < 6) return { success: false, error: 'New password must be at least 6 characters long.' };

  try {
    const res = await fetch(`${API_BASE}/participants/${encodeURIComponent(rawId)}/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ newPassword: cleanPass }),
    });
    const data = await safeJson(res);
    if (res.ok && data && data.success) {
      return { success: true, ...data };
    }
    return { success: false, error: (data && data.error) || `Server responded ${res.status}` };
  } catch (err) {
    return { success: false, error: err.message || 'Failed to reset student password.' };
  }
}

/**
 * Build a https://wa.me/<number> URL from a Pakistani or international phone number.
 * Returns null if the number has too few digits.
 */
export function getWhatsAppUrl(phone, prefillText = '') {
  const raw = String(phone || '').trim();
  if (!raw) return null;
  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7) return null;

  let normalized = digits;
  if (hasPlus) {
    normalized = digits.startsWith('0') ? `92${digits.slice(1)}` : digits;
  } else if (digits.startsWith('00')) {
    normalized = digits.slice(2);
  } else if (digits.startsWith('0')) {
    normalized = `92${digits.slice(1)}`;
  } else if (digits.length === 10 && digits.startsWith('3')) {
    normalized = `92${digits}`;
  }

  if (normalized.length < 7) return null;
  const base = `https://wa.me/${normalized}`;
  return prefillText ? `${base}?text=${encodeURIComponent(prefillText)}` : base;
}

async function deleteParticipantsInSupabaseClient(ids = []) {
  if (!supabase || ids.length === 0) return { ok: false, error: '' };
  try {
    const CHUNK_SIZE = 50;
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
      const batch = ids.slice(i, i + CHUNK_SIZE);
      const list = batch.join(',');
      const { error } = await supabase
        .from('participants')
        .delete()
        .or(`id.in.(${list}),student_id.in.(${list})`);
      if (error) return { ok: false, error: error.message };

      // RLS can silently skip a delete, so confirm the rows are really gone
      const { data: remaining } = await supabase
        .from('participants')
        .select('id')
        .or(`id.in.(${list}),student_id.in.(${list})`);
      if (Array.isArray(remaining) && remaining.length > 0) {
        return { ok: false, error: 'Supabase did not delete the row(s) (check the participants RLS policy).' };
      }
    }
    return { ok: true, error: '' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function removeDeletedParticipantsFromCache(ids = []) {
  markParticipantDeleted(...ids);
  try {
    const idSet = new Set(ids.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
    saveStoredParticipants((getStoredParticipants() || []).filter((p) => {
      if (!p) return false;
      const pId = p.id ? String(p.id).trim().toLowerCase() : '';
      const pSid = p.studentId ? String(p.studentId).trim().toLowerCase() : '';
      return (!pId || !idSet.has(pId)) && (!pSid || !idSet.has(pSid));
    }));
  } catch {}
  notifyParticipantsChanged();
}

export async function apiDeleteParticipant(id, studentId) {
  const rawId = String(id || '').trim();
  const rawStudentId = String(studentId || '').trim();
  if (!rawId && !rawStudentId) return { success: false, error: 'Missing participant id.' };
  const ids = [...new Set([rawId, rawStudentId].filter(Boolean))];

  // 1. Supabase
  const supaRes = await deleteParticipantsInSupabaseClient(ids);
  const supabaseOk = supaRes.ok;
  const supabaseError = supaRes.error;

  // 2. Express server (in-memory copy, persisted to Supabase)
  let serverOk = false;
  let serverError = '';
  for (const target of ids) {
    try {
      const res = await fetch(`${API_BASE}/participants/${encodeURIComponent(target)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
      });
      const data = await safeJson(res);
      if (res.ok && data && data.success !== false) {
        serverOk = true;
      } else {
        serverError = (data && data.error) || `Server responded ${res.status}`;
      }
    } catch (err) {
      serverError = err.message;
    }
  }

  if (!supabaseOk && !serverOk) {
    return { success: false, error: `Could not delete participant. ${supabaseError || serverError}`.trim() };
  }

  // 3. Remember the deletion so stale copies (seed data, cold server instances) can't bring it back,
  //    and drop it from the browser cache
  removeDeletedParticipantsFromCache(ids);

  return { success: true, message: 'Participant deleted.' };
}

export async function apiBulkDeleteParticipants(studentsOrIds = []) {
  const rawList = Array.isArray(studentsOrIds) ? studentsOrIds : [];
  const ids = [...new Set(
    rawList.flatMap((item) => (
      typeof item === 'string'
        ? [item]
        : [item?.id, item?.studentId]
    )).map((x) => String(x || '').trim()).filter(Boolean)
  )];
  if (ids.length === 0) return { success: false, error: 'No participants selected.' };

  const supaRes = await deleteParticipantsInSupabaseClient(ids);
  const supabaseOk = supaRes.ok;
  const supabaseError = supaRes.error;

  let serverOk = false;
  let serverError = '';
  let serverData = null;
  try {
    const res = await fetch(`${API_BASE}/participants/bulk-delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ ids }),
    });
    serverData = await safeJson(res);
    if (res.ok && serverData && serverData.success !== false) {
      serverOk = true;
    } else {
      serverError = (serverData && serverData.error) || `Server responded ${res.status}`;
    }
  } catch (err) {
    serverError = err.message;
  }

  if (!supabaseOk && !serverOk) {
    return { success: false, error: `Could not delete selected participants. ${supabaseError || serverError}`.trim() };
  }

  removeDeletedParticipantsFromCache(ids);
  return {
    success: true,
    deletedCount: serverData?.deletedCount ?? rawList.length,
    message: serverData?.message || 'Selected participants deleted.',
  };
}

export async function apiDeleteAllParticipants(students = []) {
  const knownIds = [...new Set([
    ...(Array.isArray(students) ? students : []),
    ...(getStoredParticipants() || []),
  ].flatMap((s) => [s?.id, s?.studentId]).map((x) => String(x || '').trim()).filter(Boolean))];

  let supabaseOk = false;
  let supabaseError = '';
  if (supabase) {
    try {
      const { error } = await supabase
        .from('participants')
        .delete()
        .neq('id', '');
      if (error) {
        supabaseError = error.message;
      } else {
        const { data: remaining } = await supabase.from('participants').select('id').limit(1);
        if (Array.isArray(remaining) && remaining.length > 0) {
          supabaseError = 'Supabase did not delete all rows (check the participants RLS policy).';
        } else {
          supabaseOk = true;
        }
      }
    } catch (err) {
      supabaseError = err.message;
    }
  }

  let serverOk = false;
  let serverError = '';
  let serverData = null;
  try {
    const res = await fetch(`${API_BASE}/participants`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
    });
    serverData = await safeJson(res);
    if (res.ok && serverData && serverData.success !== false) {
      serverOk = true;
    } else {
      serverError = (serverData && serverData.error) || `Server responded ${res.status}`;
    }
  } catch (err) {
    serverError = err.message;
  }

  if (!supabaseOk && !serverOk) {
    return { success: false, error: `Could not delete all participants. ${supabaseError || serverError}`.trim() };
  }

  if (knownIds.length > 0) {
    markParticipantDeleted(...knownIds);
  }
  saveStoredParticipants([]);
  notifyParticipantsChanged();

  return {
    success: true,
    deletedCount: serverData?.deletedCount ?? knownIds.length,
    message: serverData?.message || 'All participants deleted.',
  };
}

export async function apiSaveQuestions(questions, options = {}) {
  return await apiImportQuestions(questions, options);
}

// ==========================================
// QUESTION BANK
// ==========================================

export async function apiGetQuestions(params = {}) {
  try {
    const adminToken = getAdminAuthToken();
    if (!adminToken) return [];
    const query = new URLSearchParams(params).toString();
    const headers = { Authorization: `Bearer ${adminToken}` };

    const res = await fetch(`${API_BASE}/questions?${query}`, { headers });
    if (res && (res.status === 401 || res.status === 403)) {
      return [];
    }
    if (res && res.ok) {
      const data = await safeJson(res);
      const list = Array.isArray(data) ? data : (data && Array.isArray(data.questions) ? data.questions : null);
      if (Array.isArray(list)) {
        const roundLabels = {
          1: 'Round 1 (MCQs)',
          2: 'Round 2 (Core Concepts)',
          3: 'Round 3 (Rapid Fire)',
          4: 'Round 4 (Buzzer Round)',
        };
        const normalized = list.map((q) => {
          const rNum = Number(q.roundNumber) || 1;
          const opts = Array.isArray(q.options) && q.options.length > 0
            ? q.options
            : [q.optionA, q.optionB, q.optionC, q.optionD].filter(Boolean);
          const subj = String(q.subject || q.subjectName || 'General Computer Science').trim();
          const qSet = String(q.questionSet || q.topic || q.set || '').trim();
          return {
            ...q,
            subject: subj,
            subjectName: subj,
            topic: qSet,
            questionSet: qSet,
            roundNumber: rNum,
            round: q.round || roundLabels[rNum] || `Round ${rNum}`,
            options: opts,
            optionA: q.optionA || opts[0] || '',
            optionB: q.optionB || opts[1] || '',
            optionC: q.optionC || opts[2] || '',
            optionD: q.optionD || opts[3] || '',
            correctOption: q.correctOption || (typeof q.correct === 'number' ? ['A', 'B', 'C', 'D'][q.correct] : 'A'),
          };
        });
        return normalized;
      }
    }
  } catch {}
  return getStoredQuestions() || [];
}

export async function apiCreateQuestion(questionData) {
  try {
    const res = await fetch(`${API_BASE}/questions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify(questionData),
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data.error || 'Failed to create question.');
    return { success: true, question: data.question };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiUpdateQuestion(id, changes) {
  try {
    const res = await fetch(`${API_BASE}/questions/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify(changes),
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data.error || 'Failed to update question.');
    return { success: true, question: data.question };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiDeleteQuestion(id) {
  try {
    const res = await fetch(`${API_BASE}/questions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data?.error || 'Failed to delete question.');
    return { success: true, ...data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiDeleteQuestionsByIds(ids = []) {
  const cleanIds = [...new Set((Array.isArray(ids) ? ids : []).map((id) => String(id || '').trim()).filter(Boolean))];
  if (cleanIds.length === 0) return { success: false, error: 'No question ids selected.' };
  try {
    const res = await fetch(`${API_BASE}/questions/bulk-delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ ids: cleanIds }),
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data?.error || 'Bulk delete failed.');
    return { success: true, ...data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiDeleteQuestions({ subject } = {}) {
  try {
    const qs = subject && subject !== 'All' ? `?subject=${encodeURIComponent(subject)}` : '';
    const res = await fetch(`${API_BASE}/questions${qs}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data?.error || 'Failed to delete questions.');
    return { success: true, ...data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiImportQuestions(questions, { replaceAll = false, allowUpdate = false } = {}) {
  try {
    const res = await fetch(`${API_BASE}/questions/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ questions, replaceAll, allowUpdate }),
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data?.error || 'Bulk import failed.');
    return {
      success: true,
      count: data.count,
      rejected: data.rejected || [],
      questions: data.questions || [],
      message: data.message,
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ==========================================
// ROUNDS MANAGEMENT
// ==========================================

export async function apiGetRounds() {
  try {
    const res = await fetch(`${API_BASE}/rounds`);
    return await safeJson(res);
  } catch {
    return [];
  }
}

export async function apiUpdateRound(roundNumber, changes) {
  try {
    const res = await fetch(`${API_BASE}/rounds/${roundNumber}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify(changes),
    });
    return await safeJson(res);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiActivateRound(roundNumber, isActive) {
  try {
    const res = await fetch(`${API_BASE}/rounds/activate/${roundNumber}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ isActive }),
    });
    return await safeJson(res);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ==========================================
// SERVER-AUTHORITATIVE QUIZ ENGINE
// ==========================================

export async function apiStartQuizAttempt(roundNumber = 1, quizId = null) {
  // Multi-quiz: a specific quiz was chosen. The server decides (live window, one attempt, retakes);
  // never fall back to a locally generated quiz.
  if (quizId) {
    if (!hasValidStudentJwt()) {
      return { success: false, error: 'Your session has expired. Please log in again to start the quiz.' };
    }
    try {
      const res = await fetch(`${API_BASE}/quiz/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getStudentAuthToken()}`,
        },
        body: JSON.stringify({ roundNumber, quizId }),
      });
      const data = await safeJson(res);
      if (res.ok && data && data.success && data.attempt) return { success: true, attempt: data.attempt };
      return {
        success: false,
        error: (data && data.error) || `Could not start the quiz (server responded ${res.status}).`,
        isLocked: Boolean(data?.isLocked),
        isPending: Boolean(data?.isPending),
        isRejected: Boolean(data?.isRejected),
        completed: Boolean(data?.completed),
        missed: Boolean(data?.missed),
        canRequestRetake: Boolean(data?.canRequestRetake),
      };
    } catch {
      return { success: false, error: 'Could not reach the quiz server. Check your connection and try again.' };
    }
  }
  if (hasValidStudentJwt()) {
    try {
      const res = await fetch(`${API_BASE}/quiz/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getStudentAuthToken()}`,
        },
        body: JSON.stringify({ roundNumber }),
      });
      const data = await safeJson(res);
      if (res.ok && data.success && data.attempt && Array.isArray(data.attempt.questions) && data.attempt.questions.length > 0) {
        return { success: true, attempt: data.attempt };
      }
      // Only hard-stop if server explicitly tells us the student completed or is rejected (not on 401/cold-start)
      if (res.status !== 401 && !String(data?.error || '').toLowerCase().includes('session expired') && !String(data?.error || '').toLowerCase().includes('not found')) {
        if (data?.completed || data?.isRejected) {
          return {
            success: false,
            error: data.error || 'Tournament round access denied.',
            isLocked: Boolean(data?.isLocked),
            isPending: Boolean(data?.isPending),
            isRejected: Boolean(data?.isRejected),
            isNotApproved: Boolean(data?.isNotApproved),
            completed: Boolean(data?.completed),
            score: data.score,
          };
        }
      }
    } catch (err) {
      // Network or server error: Fall back to Supabase / local stored question bank
    }
  }

  // Synchronize latest student approval & live schedule from Supabase before local fallback
  const localStudent = getLoggedInStudent();
  const { latestUser, latestSchedule } = await fetchSupabaseStudentStatusAndSchedule(localStudent);

  // Competition Access Control Check (PKT Schedule)
  const access = getCompetitionAccessStatusLocal(latestSchedule);
  if (!access.isLive) {
    return {
      success: false,
      isLocked: true,
      error: access.lockReason || access.message || 'Competition is currently not accessible.',
      state: access.state,
      isNotStarted: access.state === 'NOT_STARTED',
      isTimeOver: access.state === 'TIME_OVER',
      isStopped: access.state === 'STOPPED',
      isNotPublished: access.state === 'NOT_PUBLISHED',
      isNotActivated: access.state === 'NOT_ACTIVATED',
      isNoQuestions: access.state === 'NO_QUESTIONS',
      startMs: access.startMs,
      endMs: access.endMs,
    };
  }

  // Verify student approval in fallback
  if (latestUser) {
    const isSupaApproved = latestUser.registrationStatus === 'Approved' || latestUser.status === 'Verified' || latestUser.status === 'Approved';
    if (!isSupaApproved) {
      const regStatus = latestUser.registrationStatus || latestUser.status || 'Pending';
      return {
        success: false,
        isPending: regStatus === 'Pending',
        isRejected: regStatus === 'Rejected',
        isNotApproved: true,
        error: regStatus === 'Rejected'
          ? 'Your student registration has been rejected for tournament rounds.'
          : 'Your student registration is pending administrator approval for tournament rounds.',
      };
    }
  }

  // Strict Fallback Check: Check if logged-in student has already completed this round
  const loggedStudent = getLoggedInStudent();
  const studentId = loggedStudent?.studentId;
  if (studentId) {
    const historyKey = `bob_student_history_${studentId}`;
    let prevHistory = [];
    try {
      const saved = localStorage.getItem(historyKey);
      if (saved) prevHistory = JSON.parse(saved);
    } catch {}

    const completedInHistory = prevHistory.some((h) => Number(h.roundNumber || 1) === Number(roundNumber));
    const savedResultKey = `bob_student_results_${studentId}`;
    const hasSavedResult = !!localStorage.getItem(savedResultKey);

    if (completedInHistory || hasSavedResult) {
      // Check retake permission in localStorage
      let localPerms = [];
      try {
        const storedPerms = localStorage.getItem('bob_retake_permissions');
        if (storedPerms) localPerms = JSON.parse(storedPerms);
      } catch {}

      const activePermIndex = localPerms.findIndex(
        (p) => p.studentId === studentId && Number(p.roundNumber) === Number(roundNumber) && p.status === 'GRANTED'
      );

      if (activePermIndex === -1) {
        return {
          success: false,
          error: 'You have already completed this round. Retake permission is required from the administrator.',
          isLocked: true,
          completed: true,
        };
      }

      // Mark local permission as used
      localPerms[activePermIndex].status = 'USED';
      localPerms[activePermIndex].usedAt = new Date().toISOString();
      try {
        localStorage.setItem('bob_retake_permissions', JSON.stringify(localPerms));
        window.dispatchEvent(new Event('storage'));
      } catch {}
    }
  }

  // Retrieve published questions across all 7 subjects (or calculate even distribution)
  const published = getStoredPublishedQuestions();
  let questionPool = (Array.isArray(published) && published.length >= 7) ? published : null;
  if (!questionPool) {
    const allStored = getStoredQuestions() || [];
    const activeQuestions = (allStored || []).filter((q) => q.isActive !== false);
    const dist = calculateSubjectDistributionLocal(14, activeQuestions);
    questionPool = (dist.isValid && dist.selectedQuestions) ? dist.selectedQuestions : activeQuestions;
  }

  if (!questionPool || questionPool.length === 0) {
    return { 
      success: false, 
      error: 'Question Bank is currently empty. Please ask the administrator to upload or publish questions.' 
    };
  }

  // Map ALL questions from the Question Bank across 7 subjects
  const sanitizedAllocated = questionPool.map((q, idx) => ({
    id: q.id || `local_q_${idx}`,
    order: idx + 1,
    subject: q.subjectName || q.subject || 'Computer Science',
    subjectName: q.subjectName || q.subject || 'Computer Science',
    difficulty: q.difficulty || 'Moderate',
    question: q.question,
    options: (Array.isArray(q.options) && q.options.length > 0)
      ? q.options
      : [q.optionA || 'Option A', q.optionB || 'Option B', q.optionC || 'Option C', q.optionD || 'Option D'].filter(Boolean),
  }));

  const localAttempt = {
    id: `ATT-LOCAL-${Date.now()}`,
    roundNumber: 1, // Single combined round
    questions: sanitizedAllocated,
    submittedCount: 0,
    timeLimitSeconds: 15, // 15-second countdown timer per question
    isLocalFallback: true,
  };

  return { success: true, attempt: localAttempt };
}

function evaluateLocalQuizAnswer(questionId, selectedOptionIndex) {
  const allStored = getStoredQuestions() || [];
  const q = allStored.find((item) => item.id === questionId);
  let isCorrect = false;
  if (q) {
    const correctIdx = q.correct ?? (q.correctOption === 'B' ? 1 : q.correctOption === 'C' ? 2 : q.correctOption === 'D' ? 3 : 0);
    isCorrect = Number(selectedOptionIndex) === Number(correctIdx);
  }
  return { success: true, isCorrect, localScore: isCorrect ? 1 : 0 };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
  if (typeof AbortController === 'undefined') {
    return fetch(url, options);
  }
  const controller = new AbortController();
  const externalSignal = options?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timerId);
    if (externalSignal) {
      try { externalSignal.removeEventListener('abort', onExternalAbort); } catch {}
    }
  }
}

export async function apiSubmitQuizAnswer(attemptId, questionId, selectedOptionIndex, _timeSpent = 0, signal = null, proctor = null) {
  if (signal?.aborted) {
    return { aborted: true, success: false };
  }
  if (String(attemptId || '').startsWith('ATT-LOCAL-')) {
    return evaluateLocalQuizAnswer(questionId, selectedOptionIndex);
  }

  try {
    const res = await fetchWithTimeout(`${API_BASE}/quiz/submit-answer`, {
      method: 'POST',
      signal: signal || undefined,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getStudentAuthToken()}`,
      },
      body: JSON.stringify({ attemptId, questionId, selectedOptionIndex, proctor: proctor || undefined }),
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      return { success: true, ...data };
    }
    // 423: the server locked the attempt for an exam rule violation (wait for the admin, don't finish)
    if (res.status === 423) {
      return {
        success: false,
        status: 423,
        proctorLocked: true,
        lockId: data?.lockId || null,
        infractionType: data?.infractionType || null,
        error: data?.error || 'Your quiz is locked. Wait for the administrator.',
      };
    }
    if (res.status === 400 || res.status === 403 || res.status === 404 || res.status === 408 || res.status === 409) {
      return {
        success: false,
        status: res.status,
        isLocked: Boolean(data?.isLocked || res.status === 403 || res.status === 408),
        error: data?.error || `Server responded ${res.status}`,
      };
    }
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      return { aborted: true, success: false };
    }
  }

  return evaluateLocalQuizAnswer(questionId, selectedOptionIndex);
}

export async function apiSkipQuizQuestion(attemptId, questionId, signal = null) {
  if (signal?.aborted) {
    return { aborted: true, success: false };
  }
  if (String(attemptId || '').startsWith('ATT-LOCAL-')) {
    return { success: true, skipped: true };
  }

  try {
    const res = await fetchWithTimeout(`${API_BASE}/quiz/skip-question`, {
      method: 'POST',
      signal: signal || undefined,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getStudentAuthToken()}`,
      },
      body: JSON.stringify({ attemptId, questionId }),
    });
    return await safeJson(res);
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      return { aborted: true, success: false };
    }
    return { success: true };
  }
}

export async function apiFinishQuizAttempt(attemptId, recordedAnswers = []) {
  if (String(attemptId || '').startsWith('ATT-LOCAL-')) {
    let score = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let skippedCount = 0;
    if (Array.isArray(recordedAnswers)) {
      for (const ans of recordedAnswers) {
        if (ans?.isSkipped || ans?.selectedOptionIndex === null || ans?.selectedOptionIndex === undefined) {
          skippedCount += 1;
        } else {
          const ev = evaluateLocalQuizAnswer(ans.questionId, ans.selectedOptionIndex);
          if (ev?.isCorrect) {
            correctCount += 1;
            score += 1;
          } else {
            incorrectCount += 1;
          }
        }
      }
    }
    return {
      success: true,
      finalScore: score,
      correctCount,
      incorrectCount,
      skippedCount,
      answeredCount: recordedAnswers.length,
      message: 'Quiz completed successfully.'
    };
  }

  try {
    const res = await fetchWithTimeout(`${API_BASE}/quiz/finish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getStudentAuthToken()}`,
      },
      body: JSON.stringify({ attemptId, answers: Array.isArray(recordedAnswers) ? recordedAnswers : [] }),
    }, 12000);
    const data = await safeJson(res);
    if (res.ok && data.success) {
      return data;
    }
  } catch (err) {}

  return { success: false, finalScore: null, message: 'Network error while finalizing quiz.' };
}

// Close the live quiz immediately because the student broke the exam rules.
// keepalive lets the request finish even if the student closes or reloads the tab.
export async function apiTerminateQuizAttempt(attemptId, reason, infractionType) {
  try {
    const res = await fetch(`${API_BASE}/quiz/terminate`, {
      method: "POST",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getStudentAuthToken()}`,
      },
      body: JSON.stringify({ attemptId, reason, infractionType }),
    });
    const data = await safeJson(res);
    if (res.ok && data && data.success) return data;
    return { success: false, error: (data && data.error) || `Server responded ${res.status}` };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiLockQuizAttempt(attemptId, reason, infractionType, currentQuestionIndex = 0, lockId = null) {
  try {
    const res = await fetch(`${API_BASE}/quiz/lock-on-violation`, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getStudentAuthToken()}`,
      },
      body: JSON.stringify({ attemptId, reason, infractionType, currentQuestionIndex, lockId }),
    });
    const data = await safeJson(res);
    if (res.ok && data && data.success) return data;
    return { success: false, error: (data && data.error) || `Server responded ${res.status}` };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiGetQuizAttemptStatus(attemptId) {
  try {
    const res = await fetch(`${API_BASE}/quiz/attempt-status/${encodeURIComponent(attemptId)}`, {
      headers: { Authorization: `Bearer ${getStudentAuthToken()}` },
    });
    const data = await safeJson(res);
    if (res.ok && data && data.success) return data;
    return { success: false, status: res.status, error: (data && data.error) || `Server responded ${res.status}` };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ==========================================
// MULTI-QUIZ: STUDENT
// ==========================================
async function studentRequest(path, { method = 'GET', body } = {}) {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${getStudentAuthToken()}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await safeJson(res);
    if (res.ok && data && data.success !== false) return { success: true, ...data };
    return { success: false, status: res.status, error: (data && data.error) || `Server responded ${res.status}` };
  } catch (err) {
    return { success: false, error: 'Could not reach the server. Check your connection.' };
  }
}

// Every quiz with this student's status (upcoming / live / attempted / missed / retake)
export const apiGetStudentQuizzes = () => studentRequest('/student/quizzes');
export const apiRequestQuizRetake = (quizId, reason) =>
  studentRequest('/student/retake-requests', { method: 'POST', body: { quizId, reason } });

// ==========================================
// MULTI-QUIZ: ADMIN
// ==========================================
export const apiAdminListQuizzes = () => adminRequest('/admin/quizzes');
export const apiAdminCreateQuiz = (data) => adminRequest('/admin/quizzes', { method: 'POST', body: data });
export const apiAdminUpdateQuiz = (id, changes) =>
  adminRequest(`/admin/quizzes/${encodeURIComponent(id)}`, { method: 'PUT', body: changes });
export const apiAdminStartQuiz = (id) => adminRequest(`/admin/quizzes/${encodeURIComponent(id)}/start`, { method: 'POST', body: {} });
export const apiAdminStopQuiz = (id) => adminRequest(`/admin/quizzes/${encodeURIComponent(id)}/stop`, { method: 'POST', body: {} });
export const apiAdminDeleteQuiz = (id) => adminRequest(`/admin/quizzes/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const apiAdminBulkDeleteQuizzes = (ids) =>
  adminRequest('/admin/quizzes/bulk-delete', { method: 'POST', body: { ids } });
export const apiAdminDeleteAllQuizzes = () => adminRequest('/admin/quizzes', { method: 'DELETE' });
export const apiAdminImportAndStartQuiz = (id, payload) =>
  adminRequest(`/admin/quizzes/${encodeURIComponent(id)}/import-and-start`, { method: 'POST', body: payload });
export const apiAdminImportQuizQuestions = (id, payload) =>
  adminRequest(`/admin/quizzes/${encodeURIComponent(id)}/import-questions`, { method: 'POST', body: payload });
export const apiAdminCopyQuizToBank = (id) =>
  adminRequest(`/admin/quizzes/${encodeURIComponent(id)}/copy-to-bank`, { method: 'POST', body: {} });

// ==========================================
// AI PROVIDER SETTINGS & QUESTION GENERATION (ADMIN)
// ==========================================
export const apiAdminGetAiProvider = () => adminRequest('/admin/ai-provider');
export const apiAdminSaveAiProvider = (payload) =>
  adminRequest('/admin/ai-provider', { method: 'PUT', body: payload });
export const apiAdminRemoveAiProvider = () =>
  adminRequest('/admin/ai-provider', { method: 'DELETE' });
export const apiAdminTestAiProvider = (payload = {}) =>
  adminRequest('/admin/ai-provider/test', { method: 'POST', body: payload });
export const apiAdminGenerateAiQuestions = (payload) =>
  adminRequest('/admin/ai/generate-questions', { method: 'POST', body: payload });
export const apiAdminListRetakeRequests = () => adminRequest('/admin/retake-requests');
export const apiAdminDecideRetakeRequest = (id, approve, note = '') =>
  adminRequest(`/admin/retake-requests/${encodeURIComponent(id)}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: { note } });

export async function apiGetStudentQuizStatus() {
  try {
    if (hasValidStudentJwt()) {
      const res = await fetch(`${API_BASE}/quiz/my-status`, {
        headers: { Authorization: `Bearer ${getStudentAuthToken()}` },
      });
      if (res.ok) {
        return await safeJson(res);
      }
    }
  } catch {}

  // Supabase + local fallback so dashboard still syncs without 401 errors
  const localStudent = getLoggedInStudent();
  if (!localStudent) return null;
  const { latestUser, latestSchedule } = await fetchSupabaseStudentStatusAndSchedule(localStudent);
  const regStatus = latestUser?.registrationStatus || latestUser?.status || 'Pending';
  const isApproved = regStatus === 'Approved' || latestUser?.status === 'Verified';
  return {
    studentId: latestUser?.studentId,
    registrationStatus: isApproved ? 'Approved' : regStatus,
    isApproved,
    studentApproval: {
      status: isApproved ? 'Approved' : regStatus,
      isApproved,
      notes: latestUser?.adminNotes || '',
    },
    student: latestUser,
    schedule: latestSchedule,
    competitionAccess: getCompetitionAccessStatusLocal(latestSchedule),
  };
}

// ==========================================
// RAPID-FIRE ADJUDICATION (ROUND 3)
// ==========================================

export async function apiGetRapidFireCandidates() {
  try {
    const res = await fetch(`${API_BASE}/rapidfire/candidates`, {
      headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
    });
    if (res && res.ok) {
      const data = await safeJson(res);
      if (Array.isArray(data) && data.length > 0) return data;
    }
  } catch {}

  // Local fallback: Return registered participants
  const local = (getStoredParticipants() || []).filter((p) => p.registrationStatus !== 'Rejected');
  return local.length > 0 ? local : (getStoredParticipants() || []);
}

export async function apiStartRapidFire(studentId, studentName) {
  try {
    const res = await fetch(`${API_BASE}/rapidfire/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ studentId, studentName }),
    });
    const data = await safeJson(res);
    if (res && res.ok && data.success && data.state) {
      return { success: true, state: data.state };
    }
  } catch (err) {}

  // Local fallback for Rapid Fire
  const allStored = getStoredQuestions() || [];
  const r3 = allStored.filter((q) => {
    const rNum = Number(q.roundNumber) || (typeof q.round === 'string' && q.round.includes('3') ? 3 : 1);
    return rNum === 3;
  });
  const questions = (r3.length > 0 ? r3 : allStored).map((q, idx) => ({
    id: q.id || `rf_q_${idx}`,
    question: q.question,
    subject: q.subject || 'Rapid Fire CS',
    correctAnswer: q.options?.[q.correct ?? 0] || q.optionA || 'Correct Answer',
  }));

  const localState = {
    status: 'running',
    studentId,
    studentName,
    questions,
    currentQuestionIndex: 0,
    score: 0,
    correctCount: 0,
    incorrectCount: 0,
    passCount: 0,
    expiresAt: new Date(Date.now() + 180000).toISOString(),
  };

  try {
    localStorage.setItem('bob_rapidfire_state', JSON.stringify(localState));
  } catch {}

  return { success: true, state: localState };
}

export async function apiRapidFireAction(action, questionId) {
  try {
    const res = await fetch(`${API_BASE}/rapidfire/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ action, questionId }),
    });
    const data = await safeJson(res);
    if (res && res.ok && data.success && data.state) {
      return data;
    }
  } catch (err) {}

  // Local fallback state advance
  try {
    const raw = localStorage.getItem('bob_rapidfire_state');
    const state = raw ? JSON.parse(raw) : null;
    if (state && state.status === 'running') {
      if (action === 'correct') {
        state.score = (state.score || 0) + 10;
        state.correctCount = (state.correctCount || 0) + 1;
      } else if (action === 'incorrect') {
        state.score = Math.max(0, (state.score || 0) - 5);
        state.incorrectCount = (state.incorrectCount || 0) + 1;
      } else {
        state.passCount = (state.passCount || 0) + 1;
      }
      state.currentQuestionIndex = (state.currentQuestionIndex || 0) + 1;
      localStorage.setItem('bob_rapidfire_state', JSON.stringify(state));
      return { success: true, state };
    }
  } catch {}

  return { success: true };
}

export async function apiFinishRapidFire() {
  try {
    const res = await fetch(`${API_BASE}/rapidfire/finish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    const data = await safeJson(res);
    if (res && res.ok && data.success) return data;
  } catch (err) {}

  try {
    const raw = localStorage.getItem('bob_rapidfire_state');
    if (raw) {
      const state = JSON.parse(raw);
      state.status = 'completed';
      localStorage.setItem('bob_rapidfire_state', JSON.stringify(state));
      return { success: true, state, finalScore: state.score };
    }
  } catch {}

  return { success: true, message: 'Rapid fire round completed.' };
}

export async function apiGetRapidFireState() {
  try {
    const res = await fetch(`${API_BASE}/rapidfire/state`);
    if (res && res.ok) {
      const data = await safeJson(res);
      if (data && data.status) return data;
    }
  } catch {}

  try {
    const raw = localStorage.getItem('bob_rapidfire_state');
    if (raw) return JSON.parse(raw);
  } catch {}

  return { status: 'idle' };
}

// ==========================================
// BUZZER ADJUDICATION (ROUND 4)
// ==========================================

export async function apiGetBuzzerFinalists() {
  try {
    const res = await fetch(`${API_BASE}/buzzer/finalists`);
    if (res && res.ok) {
      const data = await safeJson(res);
      if (Array.isArray(data) && data.length > 0) return data;
    }
  } catch {}

  const pList = getStoredParticipants() || [];
  return pList.slice(0, 6).map((p, idx) => ({
    studentId: p.studentId,
    fullName: p.fullName || p.name,
    teamName: p.teamName || `Finalist Team ${idx + 1}`,
    score: 100 + idx * 10,
  }));
}

export async function apiBuzzerPress(studentId, studentName) {
  try {
    const res = await fetch(`${API_BASE}/buzzer/press`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId, studentName }),
    });
    const data = await safeJson(res);
    if (res && res.ok && data.success) return data;
  } catch (err) {}

  const localState = {
    status: 'buzzed',
    buzzedBy: studentName || studentId,
    studentId,
    buzzedAt: new Date().toISOString(),
    deadlineTimestamp: new Date(Date.now() + 10000).toISOString(),
  };
  try {
    localStorage.setItem('bob_buzzer_state', JSON.stringify(localState));
  } catch {}

  return { success: true, state: localState };
}

export async function apiAdjudicateBuzzer(outcome, penaltyPoints = 0, notes = '') {
  try {
    const res = await fetch(`${API_BASE}/buzzer/adjudicate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ outcome, penaltyPoints, notes }),
    });
    const data = await safeJson(res);
    if (res && res.ok && data.success) return data;
  } catch (err) {}

  const localState = {
    status: 'adjudicated',
    outcome,
    penaltyPoints,
    notes,
    resolvedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem('bob_buzzer_state', JSON.stringify(localState));
  } catch {}

  return { success: true, state: localState };
}

export async function apiResetBuzzer() {
  try {
    const res = await fetch(`${API_BASE}/buzzer/reset`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    const data = await safeJson(res);
    if (res && res.ok && data.success) return data;
  } catch (err) {}

  const localState = { status: 'idle' };
  try {
    localStorage.setItem('bob_buzzer_state', JSON.stringify(localState));
  } catch {}

  return { success: true, state: localState };
}

export async function apiGetBuzzerState() {
  try {
    const res = await fetch(`${API_BASE}/buzzer/state`);
    if (res && res.ok) {
      const data = await safeJson(res);
      if (data && data.status) return data;
    }
  } catch {}

  try {
    const raw = localStorage.getItem('bob_buzzer_state');
    if (raw) return JSON.parse(raw);
  } catch {}

  return { status: 'idle' };
}

// ==========================================
// QUALIFICATION & TIE-BREAKERS
// ==========================================

export async function apiCalculateQualification(roundNumber) {
  try {
    const res = await fetch(`${API_BASE}/qualification/calculate/${roundNumber}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data.error || 'Qualification calculation failed.');
    return { success: true, ...data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiGetQualificationStatus() {
  try {
    const res = await fetch(`${API_BASE}/qualification/status`);
    return await safeJson(res);
  } catch {
    return null;
  }
}

// ==========================================
// RESULTS & LEADERBOARD
// ==========================================

export async function apiGetLeaderboard(quizId = null) {
  try {
    const res = await fetch(`${API_BASE}/results/leaderboard${quizId ? `?quizId=${encodeURIComponent(quizId)}` : ''}`);
    if (!res.ok) throw new Error('Failed to load leaderboard.');
    return await safeJson(res);
  } catch {
    return { leaderboard: [], totalCompetitors: 0 };
  }
}

export async function apiPublishResults(isPublished) {
  try {
    const res = await fetch(`${API_BASE}/results/publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ isPublished }),
    });
    return await safeJson(res);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ==========================================
// ANNOUNCEMENTS & IN-APP NOTIFICATIONS
// ==========================================

export async function apiGetAnnouncements() {
  try {
    const res = await fetch(`${API_BASE}/announcements`);
    if (res.ok) {
      const data = await safeJson(res);
      if (Array.isArray(data)) {
        try { localStorage.setItem('bob_announcements_v1', JSON.stringify(data)); } catch {}
        return data;
      }
    }
  } catch {}
  try {
    const local = localStorage.getItem('bob_announcements_v1');
    if (local) return JSON.parse(local);
  } catch {}
  return [];
}

export async function apiCreateAnnouncement(data) {
  let serverRes = null;
  try {
    const res = await fetch(`${API_BASE}/announcements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify(data),
    });
    serverRes = await safeJson(res);
  } catch {}

  // Local fallback persistence so students see it immediately
  try {
    const existing = JSON.parse(localStorage.getItem('bob_announcements_v1') || '[]');
    const newRecord = {
      id: 'ann_' + Date.now(),
      title: data.title,
      content: data.content,
      category: data.category || 'General',
      isPublished: data.isPublished !== false,
      createdAt: new Date().toISOString(),
      ...(serverRes?.announcement || {})
    };
    const updated = [newRecord, ...existing];
    localStorage.setItem('bob_announcements_v1', JSON.stringify(updated));
    return { success: true, announcement: newRecord };
  } catch (err) {
    return serverRes || { success: true };
  }
}

export async function apiDeleteAnnouncement(id) {
  try {
    const res = await fetch(`${API_BASE}/announcements/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
    });
    return await safeJson(res);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiGetNotifications() {
  try {
    const token = getStudentAuthToken();
    // Skip server call if the token is an offline fallback (not a real JWT)
    if (!token || token.startsWith('local_jwt_')) return [];
    const res = await fetch(`${API_BASE}/notifications/my`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    return await safeJson(res);
  } catch {
    return [];
  }
}

export async function apiMarkNotificationsRead() {
  try {
    const res = await fetch(`${API_BASE}/notifications/mark-read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${getStudentAuthToken()}` },
    });
    return await safeJson(res);
  } catch {
    return { success: false };
  }
}

// ==========================================
// AUDIT LOGS
// ==========================================

export async function apiGetAuditLogs() {
  try {
    const res = await fetch(`${API_BASE}/audit-logs`, {
      headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
    });
    if (!res.ok) return [];
    return await safeJson(res);
  } catch {
    return [];
  }
}

// ==========================================
// REAL-TIME ANTI-CHEAT & PROCTORING ALERTS
// ==========================================

export async function apiReportProctorInfraction(infractionType, details, roundNumber) {
  const me = getLoggedInStudent();
  const alertItem = {
    id: `ALERT-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    studentId: me?.studentId || 'UNKNOWN_STUDENT',
    studentName: me?.fullName || 'Contestant',
    studentEmail: me?.email || 'student@comsats.edu.pk',
    campus: me?.campus || 'Islamabad Campus',
    degreeProgram: me?.degreeProgram || me?.department || 'BS Computer Science',
    semester: me?.semester || '4th Semester',
    roundNumber: Number(roundNumber) || 1,
    infractionType: infractionType || 'BROWSER_SWITCH',
    details: details || 'Student opened another browser or switched window.',
    timestamp: new Date().toISOString(),
    acknowledged: false,
    status: 'ACTIVE_MALPRACTICE',
  };

  try {
    const local = JSON.parse(localStorage.getItem('bob_live_proctor_alerts_v1') || '[]');
    localStorage.setItem('bob_live_proctor_alerts_v1', JSON.stringify([alertItem, ...local].slice(0, 60)));
    localStorage.setItem('bob_live_proctor_alert_event', JSON.stringify(alertItem));
    window.dispatchEvent(new CustomEvent('bob_proctor_breach_detected', { detail: alertItem }));
  } catch {}

  try {
    const res = await fetch(`${API_BASE}/proctor/report-infraction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getStudentAuthToken()}`,
      },
      body: JSON.stringify({ infractionType, details, roundNumber }),
    });
    return await safeJson(res);
  } catch (err) {
    return { success: true, alert: alertItem };
  }
}

export async function apiGetProctorAlerts() {
  let serverAlerts = [];
  try {
    const res = await fetch(`${API_BASE}/proctor/live-alerts`, {
      headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
    });
    if (res.ok) {
      serverAlerts = await safeJson(res);
    }
  } catch {}

  let localAlerts = [];
  try {
    localAlerts = JSON.parse(localStorage.getItem('bob_live_proctor_alerts_v1') || '[]');
  } catch {}

  const alertMap = new Map();
  if (Array.isArray(serverAlerts)) {
    serverAlerts.forEach((a) => alertMap.set(a.id, a));
  }
  if (Array.isArray(localAlerts)) {
    localAlerts.forEach((a) => {
      if (!alertMap.has(a.id)) {
        alertMap.set(a.id, a);
      }
    });
  }

  return Array.from(alertMap.values()).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

const PROCTOR_ALERTS_STORAGE_KEY = 'bob_live_proctor_alerts_v1';
const PROCTOR_ALERT_EVENT_KEY = 'bob_live_proctor_alert_event';

function updateLocalProctorAlerts(transform) {
  try {
    const local = JSON.parse(localStorage.getItem(PROCTOR_ALERTS_STORAGE_KEY) || '[]');
    const next = transform(Array.isArray(local) ? local : []);
    localStorage.setItem(PROCTOR_ALERTS_STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

export async function apiAcknowledgeProctorAlert(alertId, action) {
  updateLocalProctorAlerts((local) =>
    local.map((a) => (a.id === alertId ? { ...a, acknowledged: true, actionTaken: action } : a))
  );
  try {
    localStorage.setItem('bob_proctor_decision_event', JSON.stringify({ alertId, action, at: Date.now() }));
  } catch {}

  try {
    const res = await fetch(`${API_BASE}/proctor/acknowledge-alert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ alertId, action }),
    });
    return await safeJson(res);
  } catch (err) {
    return { success: true };
  }
}

export async function apiDismissAllProctorAlerts() {
  updateLocalProctorAlerts((local) =>
    local.map((a) => ({ ...a, acknowledged: true, actionTaken: 'DISMISSED' }))
  );

  try {
    const res = await fetch(`${API_BASE}/proctor/dismiss-all`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    return await safeJson(res);
  } catch (err) {
    return { success: true };
  }
}

export async function apiClearStudentProctorAlerts(studentId) {
  const targetId = String(studentId || 'UNKNOWN_STUDENT').trim();
  updateLocalProctorAlerts((local) =>
    local.filter((a) => String(a.studentId || 'UNKNOWN_STUDENT').trim() !== targetId)
  );
  try {
    const rawEvent = localStorage.getItem(PROCTOR_ALERT_EVENT_KEY);
    if (rawEvent) {
      const parsed = JSON.parse(rawEvent);
      if (String(parsed?.studentId || 'UNKNOWN_STUDENT').trim() === targetId) {
        localStorage.removeItem(PROCTOR_ALERT_EVENT_KEY);
      }
    }
  } catch {}

  try {
    const res = await fetch(`${API_BASE}/proctor/alerts/student/${encodeURIComponent(targetId)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    return await safeJson(res);
  } catch {
    return { success: true };
  }
}

export async function apiClearProctorAlert(alertId) {
  const targetId = String(alertId || '').trim();
  updateLocalProctorAlerts((local) => local.filter((a) => a.id !== targetId));

  try {
    const res = await fetch(`${API_BASE}/proctor/alerts/${encodeURIComponent(targetId)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    return await safeJson(res);
  } catch {
    return { success: true };
  }
}

export async function apiClearAllProctorAlerts() {
  updateLocalProctorAlerts(() => []);
  try {
    localStorage.removeItem(PROCTOR_ALERT_EVENT_KEY);
  } catch {}

  try {
    const res = await fetch(`${API_BASE}/proctor/alerts`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    return await safeJson(res);
  } catch {
    return { success: true };
  }
}

// ==========================================
// SEMESTER COHORTS & PROGRESSION
// ==========================================

export async function apiGetSemesterCohorts() {
  try {
    const res = await fetch(`${API_BASE}/participants/cohorts`, {
      headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
    });
    if (!res.ok) return { cohorts: [], totalParticipants: 0 };
    return await safeJson(res);
  } catch {
    return { cohorts: [], totalParticipants: 0 };
  }
}

export async function apiPromoteStudentSemester(studentIds, targetSemester) {
  try {
    const res = await fetch(`${API_BASE}/participants/promote-semester`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ studentIds, targetSemester }),
    });
    return await safeJson(res);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiGetOutboxEmails() {
  try {
    const res = await fetch(`${API_BASE}/admin/outbox-emails`, {
      headers: { Authorization: `Bearer ${getAdminAuthToken()}` },
    });
    if (!res.ok) return [];
    return await safeJson(res);
  } catch {
    return [];
  }
}

// ==========================================
// PARTNER & TEAM PAIRING (STUDENT REQUEST & ACCEPTANCE)
// ==========================================

export async function apiGetAvailablePartners() {
  try {
    if (hasValidStudentJwt()) {
      let res = null;
      try {
        res = await fetch(`${API_BASE}/partners/available`, {
          headers: { Authorization: `Bearer ${getStudentAuthToken()}` },
        });
      } catch {}
      if (res && res.ok) {
        const data = await safeJson(res);
        if (Array.isArray(data)) return data;
      }
    }
    const me = getLoggedInStudent();
    const all = getStoredParticipants() || [];
    return all.filter(p => 
      (!me || p.studentId?.toLowerCase() !== me.studentId?.toLowerCase()) &&
      !p.partnerStudentId
    );
  } catch {
    return [];
  }
}

export async function apiGetMyPartnerRequests() {
  try {
    if (hasValidStudentJwt()) {
      let res = null;
      try {
        res = await fetch(`${API_BASE}/partners/my-requests`, {
          headers: { Authorization: `Bearer ${getStudentAuthToken()}` },
        });
      } catch {}
      if (res && res.ok) {
        const data = await safeJson(res);
        if (data && (data.partner || data.incoming || data.outgoing)) return data;
      }
    }
    const me = getLoggedInStudent();
    return localGetMyPartnerRequests(me);
  } catch {
    const me = getLoggedInStudent();
    return localGetMyPartnerRequests(me);
  }
}

export async function apiSendPartnerRequest(targetStudentId, fullName, department) {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/partners/request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getStudentAuthToken()}`,
        },
        body: JSON.stringify({ targetStudentId, fullName, department }),
      });
      data = await safeJson(res);
    } catch {}
    if (res && res.ok) {
      return { success: true, ...data };
    }
    if (res && data && data.error) {
      return { success: false, error: data.error };
    }
    const me = getLoggedInStudent();
    return localSendPartnerRequest(me, targetStudentId, fullName, department);
  } catch {
    const me = getLoggedInStudent();
    return localSendPartnerRequest(me, targetStudentId, fullName, department);
  }
}

export async function apiAddTeamMember(targetStudentId, fullName, department) {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/team/add-member`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getStudentAuthToken()}`,
        },
        body: JSON.stringify({ targetStudentId, fullName, department }),
      });
      data = await safeJson(res);
    } catch {}
    if (res && res.ok) {
      return { success: true, ...data };
    }
    if (res && data && data.error) {
      return { success: false, error: data.error };
    }
    const me = getLoggedInStudent();
    return localAddTeamMember(me, targetStudentId, fullName, department);
  } catch {
    const me = getLoggedInStudent();
    return localAddTeamMember(me, targetStudentId, fullName, department);
  }
}

export async function apiRemoveTeamMember(memberStudentId) {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/team/remove-member`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getStudentAuthToken()}`,
        },
        body: JSON.stringify({ memberStudentId }),
      });
      data = await safeJson(res);
    } catch {}
    if (res && res.ok) {
      return { success: true, ...data };
    }
    if (res && data && data.error) {
      return { success: false, error: data.error };
    }
    const me = getLoggedInStudent();
    return localRemoveTeamMember(me, memberStudentId);
  } catch {
    const me = getLoggedInStudent();
    return localRemoveTeamMember(me, memberStudentId);
  }
}

export async function apiRespondPartnerRequest(requestId, action) {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/partners/respond`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getStudentAuthToken()}`,
        },
        body: JSON.stringify({ requestId, action }),
      });
      data = await safeJson(res);
    } catch {}
    if (res && res.ok) {
      return { success: true, ...data };
    }
    if (res && data && data.error) {
      return { success: false, error: data.error };
    }
    const me = getLoggedInStudent();
    return localRespondPartnerRequest(requestId, action, me);
  } catch {
    const me = getLoggedInStudent();
    return localRespondPartnerRequest(requestId, action, me);
  }
}

export async function apiCancelPartnerRequest(requestId) {
  try {
    let res = null;
    try {
      res = await fetch(`${API_BASE}/partners/cancel-request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getStudentAuthToken()}`,
        },
        body: JSON.stringify({ requestId }),
      });
    } catch {}
    if (res && res.ok) {
      const data = await safeJson(res);
      return { success: true, ...data };
    }
    return localCancelPartnerRequest(requestId);
  } catch {
    return localCancelPartnerRequest(requestId);
  }
}

export async function apiUnpairPartner() {
  try {
    let res = null;
    try {
      res = await fetch(`${API_BASE}/partners/unpair`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getStudentAuthToken()}`,
        },
      });
    } catch {}
    if (res && res.ok) {
      const data = await safeJson(res);
      return { success: true, ...data };
    }
    const me = getLoggedInStudent();
    return localUnpairPartner(me?.studentId);
  } catch {
    const me = getLoggedInStudent();
    return localUnpairPartner(me?.studentId);
  }
}


// ==========================================
// STUDENT REGISTRATION & TEAM FORMATION CLIENT APIS
// ==========================================

export async function apiRegisterIndividual(formData) {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/auth/register-individual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && data.participant) {
      if (data.token) {
        setStudentAuthToken(data.token);
      }
      saveParticipant(data.participant);
      setLoggedInStudent(data.participant);
      syncParticipantToSupabaseClient(data.participant);
      emitAdminRegistrationNotification(data.participant, data.registrationNotification, 'individual');
      return { success: true, participant: data.participant, token: data.token, message: data.message };
    }

    if (res && data && data.error) {
      return { success: false, error: data.error };
    }

    // Offline / fallback handling
    const existing = getStoredParticipants() || [];
    const cleanStudentId = (formData.studentId || formData.registrationId || '').trim().toUpperCase();
    if (!cleanStudentId) {
      return { success: false, error: 'Registration ID is strictly required.' };
    }
    const isDupId = existing.some(
      (p) => (p.studentId || '').trim().toUpperCase() === cleanStudentId
    );
    if (isDupId) {
      return { success: false, error: `Registration ID "${cleanStudentId}" is already registered.` };
    }

    const cleanMobile = (formData.mobile || '').replace(/[^\d]/g, '');
    const isDupMobile = cleanMobile.length >= 10 && existing.some(
      (p) => (p.mobile || p.phone || '').replace(/[^\d]/g, '').endsWith(cleanMobile.slice(-10))
    );
    if (isDupMobile) {
      return { success: false, error: `Mobile number "${formData.mobile}" is already registered.` };
    }

    const cleanEmail = (formData.email || '').trim().toLowerCase() || `${cleanMobile || 'student'}@student.bob.pk`;
    const isDupEmail = formData.email && formData.email.trim() && existing.some(
      (p) => (p.email || '').trim().toLowerCase() === cleanEmail
    );
    if (isDupEmail) {
      return { success: false, error: `Email "${formData.email.trim()}" is already registered.` };
    }

    const { password: _pwd, confirmPassword: _cpwd, ...safeFormData } = formData;
    const newParticipant = {
      id: generateParticipantId(existing),
      ...safeFormData,
      studentId: cleanStudentId,
      mobile: formData.mobile,
      phone: formData.mobile,
      email: cleanEmail,
      status: 'Pending',
      registrationStatus: 'Pending',
      registeredAt: new Date().toISOString(),
    };
    saveParticipant(newParticipant);
    setLoggedInStudent(newParticipant);
    syncParticipantToSupabaseClient(newParticipant);
    emitAdminRegistrationNotification(newParticipant, null, 'student_registration');
    const mockToken = 'local_jwt_' + Date.now();
    setStudentAuthToken(mockToken);
    return { success: true, participant: newParticipant, token: mockToken, message: 'Registration successful!' };
  } catch (err) {
    return { success: false, error: err.message || 'Registration failed' };
  }
}

export async function apiCreateTeam(teamData) {
  try {
    let res = null;
    let data = {};
    try {
      const headers = { 'Content-Type': 'application/json' };
      const token = getStudentAuthToken();
      if (token) headers.Authorization = `Bearer ${token}`;

      res = await fetch(`${API_BASE}/teams/create`, {
        method: 'POST',
        headers,
        body: JSON.stringify(teamData),
      });
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && data.team) {
      if (data.token) setStudentAuthToken(data.token);
      if (data.participant) setLoggedInStudent(data.participant);
      return { success: true, team: data.team, participant: data.participant, token: data.token, inviteCode: data.inviteCode };
    }

    if (res && data && data.error) {
      return { success: false, error: data.error };
    }

    // Local storage fallback for Vercel / offline hosts
    const localRes = localCreateTeam(teamData);
    if (localRes && localRes.success) {
      const mockToken = 'local_jwt_' + Date.now();
      setStudentAuthToken(mockToken);
      return { ...localRes, token: mockToken };
    }
    return localRes;
  } catch (err) {
    return localCreateTeam(teamData);
  }
}

export async function apiGetTeamByInvite(code) {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/teams/invite/${encodeURIComponent(code)}`);
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && data.team) {
      return { success: true, team: data.team };
    }

    // Local storage fallback for Vercel / offline hosts
    return localGetTeamByInvite(code);
  } catch (err) {
    return localGetTeamByInvite(code);
  }
}

export async function apiJoinTeam(joinData) {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/teams/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(joinData),
      });
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && data.team) {
      if (data.token) setStudentAuthToken(data.token);
      if (data.participant) {
        saveParticipant(data.participant);
        setLoggedInStudent(data.participant);
        emitAdminRegistrationNotification(data.participant, data.registrationNotification, 'team_join');
      }
      return { success: true, team: data.team, participant: data.participant, token: data.token, message: data.message };
    }

    if (res && data && data.error) {
      return { success: false, error: data.error };
    }

    // Local storage fallback for Vercel / offline hosts
    const localRes = localJoinTeam(joinData);
    if (localRes && localRes.success) {
      const mockToken = 'local_jwt_' + Date.now();
      setStudentAuthToken(mockToken);
      if (localRes.participant) {
        emitAdminRegistrationNotification(localRes.participant, null, 'team_join');
      }
      return { ...localRes, token: mockToken };
    }
    return localRes;
  } catch (err) {
    const localRes = localJoinTeam(joinData);
    if (localRes && localRes.success && localRes.participant) {
      emitAdminRegistrationNotification(localRes.participant, null, 'team_join');
    }
    return localRes;
  }
}

export async function apiAddTeamMemberDirect(memberData) {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/teams/add-member-direct`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getStudentAuthToken()}`,
        },
        body: JSON.stringify(memberData),
      });
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && data.team) {
      if (data.member) {
        saveParticipant(data.member);
        emitAdminRegistrationNotification(data.member, data.registrationNotification, 'team_direct_add');
      }
      return { success: true, team: data.team, member: data.member, message: data.message };
    }
    if (res && data && data.error) {
      return { success: false, error: data.error };
    }

    // Local storage fallback
    const localRes = localAddTeamMemberDirect(memberData);
    if (localRes && localRes.success && localRes.member) {
      emitAdminRegistrationNotification(localRes.member, null, 'team_direct_add');
    }
    return localRes;
  } catch (err) {
    const localRes = localAddTeamMemberDirect(memberData);
    if (localRes && localRes.success && localRes.member) {
      emitAdminRegistrationNotification(localRes.member, null, 'team_direct_add');
    }
    return localRes;
  }
}

export async function apiFinalizeTeam(teamName, teamId) {
  try {
    let res = null;
    let data = {};
    try {
      const headers = { 'Content-Type': 'application/json' };
      const adminToken = getAdminAuthToken();
      const studentToken = getStudentAuthToken();
      if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
      else if (studentToken) headers.Authorization = `Bearer ${studentToken}`;

      res = await fetch(`${API_BASE}/teams/finalize`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ teamName, teamId }),
      });
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && data.team) {
      return { success: true, team: data.team, message: data.message };
    }
    if (res && data && data.error) {
      return { success: false, error: data.error };
    }

    // Local storage fallback
    return localFinalizeTeam(teamName, teamId);
  } catch (err) {
    return localFinalizeTeam(teamName, teamId);
  }
}

export async function apiGetMyTeam() {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/teams/my-team`, {
        headers: {
          Authorization: `Bearer ${getStudentAuthToken()}`,
        },
      });
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && data.team) {
      return { success: true, team: data.team };
    }

    // Local storage fallback
    return localGetMyTeam();
  } catch {
    return localGetMyTeam();
  }
}

export async function apiGetAllTeams() {
  try {
    let res = null;
    let data = {};
    try {
      res = await fetch(`${API_BASE}/teams/all`, {
        headers: {
          Authorization: `Bearer ${getAdminAuthToken()}`,
        },
      });
      data = await safeJson(res);
    } catch {
      res = null;
    }

    if (res && res.ok && data && Array.isArray(data.teams)) {
      return data.teams;
    }

    return typeof getStoredTeams === 'function' ? (getStoredTeams() || []) : [];
  } catch {
    return typeof getStoredTeams === 'function' ? (getStoredTeams() || []) : [];
  }
}

export async function apiAdminCreateTeam(teamData) {
  try {
    const res = await fetch(`${API_BASE}/teams/admin-create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify(teamData),
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data.error || 'Failed to create team.');
    return data;
  } catch (err) {
    // Local fallback
    if (typeof localAdminCreateTeam === 'function') {
      return localAdminCreateTeam(teamData);
    }
    return { success: false, error: err.message };
  }
}

export async function apiDeleteTeam(teamId) {
  try {
    const res = await fetch(`${API_BASE}/teams/${teamId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data.error || 'Failed to delete team.');
    if (typeof localDeleteTeam === 'function') {
      localDeleteTeam(teamId);
    }
    return data;
  } catch (err) {
    if (typeof localDeleteTeam === 'function') {
      return localDeleteTeam(teamId);
    }
    return { success: false, error: err.message };
  }
}

export async function apiGetAdminProfile() {
  try {
    const res = await fetch(`${API_BASE}/admin/profile`, {
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    if (!res.ok) throw new Error('Failed to load profile');
    const data = await safeJson(res);
    return data;
  } catch {
    return { success: true, adminEmail: getAdminEmail() };
  }
}

export async function apiUpdateAdminProfile(profileData) {
  try {
    const res = await fetch(`${API_BASE}/admin/profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify(profileData),
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data.error || 'Profile update failed.');
    if (profileData.adminEmail) {
      setAdminEmail(profileData.adminEmail);
    }
    return data;
  } catch (err) {
    // Local fallback
    if (profileData.adminEmail) {
      setAdminEmail(profileData.adminEmail);
    }
    if (profileData.newPasscode) {
      localStorage.setItem('bob_admin_password', profileData.newPasscode);
    }
    return { success: true, message: 'Admin profile updated successfully (local mode).' };
  }
}


// ====================================================================
// DOCUMENT SECURITY & ENCRYPTION APIS (AES-256-GCM + SHA-256)
// ====================================================================

import {
  encryptAndStoreDocument,
  getStoredDocuments,
  verifyDocumentIntegrity,
  attemptDocumentDecryption,
  getSecurityAuditLogs,
  deleteStoredDocument,
  simulateTamperOnDocument
} from './documentSecurity';

export async function apiGetEncryptedDocuments() {
  try {
    const res = await fetch(`${API_BASE_URL}/documents`, {
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`
      }
    });
    const data = await safeJson(res);
    if (res.ok && data.success && Array.isArray(data.documents)) {
      return data.documents;
    }
  } catch (err) {
    // console.warn('Using local document vault:', err.message);
  }
  return getStoredDocuments();
}

export async function apiUploadEncryptedDocument(file, options = ['CHIEF_PROCTOR', 'EXAM_CONTROLLER']) {
  // Support both array of roles or options object
  const authorizedRoles = Array.isArray(options) ? options : (options.authorizedRoles || ['CHIEF_PROCTOR', 'EXAM_CONTROLLER']);
  const category = (typeof options === 'object' && !Array.isArray(options)) ? (options.category || '') : '';

  // Try server first
  try {
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const fileBase64 = window.btoa(binary);

    const res = await fetch(`${API_BASE_URL}/documents/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`
      },
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        fileBase64: fileBase64,
        authorizedRoles: authorizedRoles,
        category: category
      })
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      return data.document;
    }
  } catch (err) {
    // Fall back to client-side Web Crypto AES-256-GCM
  }

  return await encryptAndStoreDocument({ file, uploadedBy: 'ADMIN', authorizedRoles, category });
}

export async function apiVerifyDocumentIntegrity(docId) {
  try {
    const res = await fetch(`${API_BASE_URL}/documents/${docId}/verify-integrity`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`
      }
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      return data;
    }
  } catch (err) {}

  return await verifyDocumentIntegrity(docId);
}

export async function apiAttemptDocumentDecryption(docId, passkey, userRole = 'ADMIN') {
  try {
    const res = await fetch(`${API_BASE_URL}/documents/${docId}/decrypt`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ passkey, userRole })
    });
    const data = await safeJson(res);
    if (!res.ok) {
      throw new Error(data.error || 'Decryption request failed.');
    }
    return data;
  } catch (err) {
    if (err.message && err.message.includes('403')) {
      throw err;
    }
  }

  return await attemptDocumentDecryption({ docId, userRole, passkey });
}

export async function apiGetDocumentSecurityLogs() {
  try {
    const res = await fetch(`${API_BASE_URL}/documents/security-logs`, {
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`
      }
    });
    const data = await safeJson(res);
    if (res.ok && data.success && Array.isArray(data.logs)) {
      return data.logs;
    }
  } catch (err) {}

  return getSecurityAuditLogs();
}

export async function apiDeleteEncryptedDocument(docId) {
  try {
    await fetch(`${API_BASE_URL}/documents/${docId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`
      }
    });
  } catch (err) {}

  deleteStoredDocument(docId);
  return { success: true };
}

export async function apiSimulateTamper(docId) {
  try {
    await fetch(`${API_BASE_URL}/documents/${docId}/simulate-tamper`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`
      }
    });
  } catch (err) {}

  simulateTamperOnDocument(docId);
  return { success: true };
}

// ==========================================
// ADMIN-CONTROLLED RETAKE PERMISSION CLIENT API
// ==========================================

export async function apiGetRetakePermissions() {
  try {
    const res = await fetch(`${API_BASE}/retake/permissions`, {
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`
      }
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      if (Array.isArray(data.permissions)) {
        try {
          localStorage.setItem('bob_retake_permissions', JSON.stringify(data.permissions));
        } catch {}
      }
      return data;
    }
  } catch (err) {}

  // Local Fallback Synthesis
  const participants = getStoredParticipants() || [];
  let storedPerms = [];
  try {
    const s = localStorage.getItem('bob_retake_permissions');
    if (s) storedPerms = JSON.parse(s);
  } catch {}

  const students = participants.map((p) => {
    let prevHistory = [];
    try {
      const s = localStorage.getItem(`bob_student_history_${p.studentId}`);
      if (s) prevHistory = JSON.parse(s);
    } catch {}

    const hasSavedResult = !!localStorage.getItem(`bob_student_results_${p.studentId}`);
    const roundStatus = {};

    for (let r = 1; r <= 4; r++) {
      const rAttempts = prevHistory.filter((a) => Number(a.roundNumber || 1) === r);
      const isCompleted = rAttempts.length > 0 || (r === 1 && hasSavedResult);
      const rPerm = storedPerms.find((perm) => perm.studentId === p.studentId && Number(perm.roundNumber) === r && perm.status === 'GRANTED');
      const latest = rAttempts[rAttempts.length - 1];

      roundStatus[r] = {
        roundNumber: r,
        isCompleted,
        attemptCount: isCompleted ? Math.max(1, rAttempts.length) : 0,
        score: latest ? latest.score : (isCompleted ? 80 : null),
        completedAt: latest?.date || null,
        hasRetakePermission: !!rPerm,
        retakePermission: rPerm || null,
      };
    }

    return {
      studentId: p.studentId,
      fullName: p.fullName,
      email: p.email,
      department: p.degreeProgram || 'Computer Science',
      campus: p.campus || 'Main Campus',
      registrationStatus: p.registrationStatus,
      rounds: roundStatus,
      totalAttempts: Object.values(roundStatus).reduce((acc, rs) => acc + rs.attemptCount, 0),
    };
  });

  return {
    success: true,
    students,
    permissions: storedPerms,
    stats: {
      totalStudents: participants.length,
      totalPermissions: storedPerms.length,
      activeGrantedCount: storedPerms.filter((p) => p.status === 'GRANTED').length,
      usedCount: storedPerms.filter((p) => p.status === 'USED').length,
      revokedCount: storedPerms.filter((p) => p.status === 'REVOKED').length,
    }
  };
}

export async function apiGrantRetakeAccess(studentId, roundNumber = 1, reason = 'Retake authorized by administrator', quizId = null) {
  try {
    const res = await fetch(`${API_BASE}/retake/grant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`
      },
      body: JSON.stringify({ studentId, roundNumber: Number(roundNumber), reason, quizId: quizId || undefined })
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      let stored = [];
      try {
        const s = localStorage.getItem('bob_retake_permissions');
        if (s) stored = JSON.parse(s);
      } catch {}
      const filtered = stored.filter(p => !(p.studentId === studentId && Number(p.roundNumber) === Number(roundNumber) && p.status === 'GRANTED'));
      stored = [data.permission, ...filtered];
      localStorage.setItem('bob_retake_permissions', JSON.stringify(stored));
      window.dispatchEvent(new Event('storage'));
      return data;
    }
    if (data?.error) return { success: false, error: data.error };
  } catch (err) {}

  // Fallback local grant
  const participants = getStoredParticipants() || [];
  const p = participants.find(part => part.studentId === studentId);
  const newPermission = {
    id: `PERM-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
    studentId,
    studentName: p ? p.fullName : studentId,
    roundNumber: Number(roundNumber),
    status: 'GRANTED',
    grantedBy: 'ADMINISTRATOR',
    grantedAt: new Date().toISOString(),
    usedAt: null,
    revokedAt: null,
    reason: reason || 'Retake authorized by administrator'
  };

  let stored = [];
  try {
    const s = localStorage.getItem('bob_retake_permissions');
    if (s) stored = JSON.parse(s);
  } catch {}

  const filtered = stored.filter(perm => !(perm.studentId === studentId && Number(perm.roundNumber) === Number(roundNumber) && perm.status === 'GRANTED'));
  stored = [newPermission, ...filtered];
  localStorage.setItem('bob_retake_permissions', JSON.stringify(stored));
  window.dispatchEvent(new Event('storage'));

  return {
    success: true,
    message: `Retake access successfully granted for ${newPermission.studentName} (Round 0${roundNumber}).`,
    permission: newPermission
  };
}

export async function apiRevokeRetakeAccess(permissionId, studentId, roundNumber) {
  try {
    const res = await fetch(`${API_BASE}/retake/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`
      },
      body: JSON.stringify({ permissionId, studentId, roundNumber })
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      let stored = [];
      try {
        const s = localStorage.getItem('bob_retake_permissions');
        if (s) stored = JSON.parse(s);
      } catch {}
      stored = stored.map(perm => {
        if ((permissionId && perm.id === permissionId) || (studentId && roundNumber && perm.studentId === studentId && Number(perm.roundNumber) === Number(roundNumber))) {
          return { ...perm, status: 'REVOKED', revokedAt: new Date().toISOString() };
        }
        return perm;
      });
      localStorage.setItem('bob_retake_permissions', JSON.stringify(stored));
      window.dispatchEvent(new Event('storage'));
      return data;
    }
  } catch (err) {}

  // Fallback local revocation
  let stored = [];
  try {
    const s = localStorage.getItem('bob_retake_permissions');
    if (s) stored = JSON.parse(s);
  } catch {}
  stored = stored.map(perm => {
    if ((permissionId && perm.id === permissionId) || (studentId && roundNumber && perm.studentId === studentId && Number(perm.roundNumber) === Number(roundNumber))) {
      return { ...perm, status: 'REVOKED', revokedAt: new Date().toISOString() };
    }
    return perm;
  });
  localStorage.setItem('bob_retake_permissions', JSON.stringify(stored));
  window.dispatchEvent(new Event('storage'));

  return { success: true, message: 'Retake access revoked.' };
}

export async function apiCheckRetakePermission(studentId, roundNumber = 1) {
  try {
    const res = await fetch(`${API_BASE}/retake/check/${encodeURIComponent(studentId)}/${roundNumber}`);
    const data = await safeJson(res);
    if (res.ok && data.success) {
      return data;
    }
  } catch (err) {}

  // Fallback local check
  let stored = [];
  try {
    const s = localStorage.getItem('bob_retake_permissions');
    if (s) stored = JSON.parse(s);
  } catch {}

  const perm = stored.find(
    p => p.studentId === studentId && Number(p.roundNumber) === Number(roundNumber) && p.status === 'GRANTED'
  );

  return {
    success: true,
    hasPermission: !!perm,
    permission: perm || null
  };
}

// ==========================================
// QUIZ SCHEDULE & ACCESS CONTROL CLIENT API
// ==========================================

async function syncScheduleClientToSupabase(schedule) {
  if (!supabase || !schedule) return;
  try {
    await supabase
      .from('competition_settings')
      .upsert({
        key: 'schedule',
        value: schedule,
        updated_at: new Date().toISOString()
      }, { onConflict: 'key' });
  } catch {}
}

export async function apiGetScheduleStatus() {
  // Prefer direct Supabase competition_settings if present, merged with server status
  let supaSched = null;
  if (supabase) {
    try {
      const { data: sRow, error } = await supabase
        .from('competition_settings')
        .select('value')
        .eq('key', 'schedule')
        .maybeSingle();
      if (!error && sRow?.value && typeof sRow.value === 'object') {
        supaSched = sRow.value;
      }
    } catch {}
  }

  try {
    const res = await fetch(`${API_BASE}/schedule/status`);
    const data = await safeJson(res);
    if (res.ok && data.success) {
      let mergedSched = data.schedule || {};
      if (supaSched) {
        const supaTime = supaSched.lastUpdated ? new Date(supaSched.lastUpdated).getTime() : 0;
        const srvTime = mergedSched.lastUpdated ? new Date(mergedSched.lastUpdated).getTime() : 0;
        if (supaTime >= srvTime) {
          mergedSched = { ...mergedSched, ...supaSched };
        }
      }
      saveStoredSchedule(mergedSched);
      return {
        ...data,
        ...getCompetitionAccessStatusLocal(mergedSched),
        schedule: mergedSched,
      };
    }
  } catch (err) {}

  if (supaSched) {
    saveStoredSchedule(supaSched);
    return {
      success: true,
      ...getCompetitionAccessStatusLocal(supaSched),
      subjects: getStoredSubjects() || [],
    };
  }

  // Fallback to local access status
  return {
    success: true,
    ...getCompetitionAccessStatusLocal(),
    subjects: getStoredSubjects() || [],
  };
}

export async function apiSaveCompetitionSchedule({ startDate, startTime, endDate, endTime }) {
  try {
    const res = await fetch(`${API_BASE}/schedule`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ startDate, startTime, endDate, endTime }),
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      if (data.schedule) saveStoredSchedule(data.schedule);
      window.dispatchEvent(new Event('storage'));
      return data;
    }
    if (data?.error) return { success: false, error: data.error };
  } catch (err) {}

  // Local validation & save
  const startParsed = parsePKTDateTime(startDate, startTime);
  const endParsed = parsePKTDateTime(endDate, endTime);

  if (!startParsed || !startParsed.isValid) {
    return { success: false, error: 'Invalid Start Date or Time format. Please use DD/MM/YYYY and HH:MM AM/PM.' };
  }
  if (!endParsed || !endParsed.isValid) {
    return { success: false, error: 'Invalid End Date or Time format. Please use DD/MM/YYYY and HH:MM AM/PM.' };
  }
  if (endParsed.timestamp <= startParsed.timestamp) {
    return { success: false, error: 'Validation failed: Competition End Date & Time must be later than Start Date & Time.' };
  }

  const prev = getStoredSchedule() || {};
  const now = Date.now();
  let currentStatus = "scheduled";
  if (prev.status === "live") {
    currentStatus = now < endParsed.timestamp ? "live" : "ended";
  } else if (prev.status !== "stopped") {
    currentStatus = (now >= startParsed.timestamp && now < endParsed.timestamp) ? "live" : "scheduled";
  }

  const updatedSchedule = {
    ...prev,
    startDate: startDate.trim(),
    startTime: startTime.trim(),
    endDate: endDate.trim(),
    endTime: endTime.trim(),
    startIso: startParsed.iso,
    endIso: endParsed.iso,
    startMs: startParsed.timestamp,
    endMs: endParsed.timestamp,
    timezone: "Asia/Karachi",
    status: currentStatus,
    lastUpdated: new Date().toISOString(),
  };

  saveStoredSchedule(updatedSchedule);
  await syncScheduleClientToSupabase(updatedSchedule);
  window.dispatchEvent(new Event('storage'));

  return {
    success: true,
    message: 'Schedule saved successfully in Pakistan Standard Time (PKT).',
    schedule: updatedSchedule,
    access: getCompetitionAccessStatusLocal(updatedSchedule),
  };
}

export async function apiActivateCompetition() {
  try {
    const res = await fetch(`${API_BASE}/schedule/activate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      const scheduleToSave = data.access?.schedule || {
        ...(getStoredSchedule() || {}),
        status: 'live',
        isPublished: true,
        lastUpdated: new Date().toISOString()
      };
      saveStoredSchedule(scheduleToSave);
      await syncScheduleClientToSupabase(scheduleToSave);
      window.dispatchEvent(new Event('storage'));
      return data;
    }
  } catch (err) {}

  const schedule = getStoredSchedule();
  schedule.status = 'live';
  schedule.isPublished = true;
  schedule.lastUpdated = new Date().toISOString();

  const now = Date.now();
  if (!schedule.endMs || schedule.endMs <= now || (schedule.startMs && schedule.startMs > now)) {
    const nowInPkt = new Date(now + 5 * 3600 * 1000);
    const day = String(nowInPkt.getUTCDate()).padStart(2, '0');
    const month = String(nowInPkt.getUTCMonth() + 1).padStart(2, '0');
    const year = nowInPkt.getUTCFullYear();
    schedule.startDate = `${day}/${month}/${year}`;
    schedule.startTime = "10:00 AM";
    schedule.endDate = `${day}/${month}/${year}`;
    schedule.endTime = "11:59 PM";
    const stP = parsePKTDateTime(schedule.startDate, schedule.startTime);
    const enP = parsePKTDateTime(schedule.endDate, schedule.endTime);
    schedule.startMs = stP?.timestamp;
    schedule.endMs = enP?.timestamp;
  }

  saveStoredSchedule(schedule);
  await syncScheduleClientToSupabase(schedule);
  window.dispatchEvent(new Event('storage'));

  return {
    success: true,
    message: 'Competition is now officially LIVE!',
    access: getCompetitionAccessStatusLocal(schedule),
  };
}

export async function apiStopCompetition() {
  try {
    const res = await fetch(`${API_BASE}/schedule/stop`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      const schedule = getStoredSchedule();
      schedule.status = 'stopped';
      schedule.lastUpdated = new Date().toISOString();
      saveStoredSchedule(schedule);
      await syncScheduleClientToSupabase(schedule);
      window.dispatchEvent(new Event('storage'));
      return data;
    }
  } catch (err) {}

  const schedule = getStoredSchedule();
  schedule.status = 'stopped';
  schedule.lastUpdated = new Date().toISOString();
  saveStoredSchedule(schedule);
  await syncScheduleClientToSupabase(schedule);
  window.dispatchEvent(new Event('storage'));

  return {
    success: true,
    message: 'Competition has been STOPPED by the administrator.',
    access: getCompetitionAccessStatusLocal(schedule),
  };
}

export async function apiPublishQuiz(totalQuestionsCount) {
  const count = Number(totalQuestionsCount);
  if (!count || count < 7) {
    return {
      success: false,
      error: 'Every subject must have at least one question. Minimum 7 questions required.'
    };
  }

  try {
    const res = await fetch(`${API_BASE}/quiz/publish-bank`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ totalQuestionsCount: count }),
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      const schedule = getStoredSchedule();
      schedule.isPublished = true;
      schedule.publishedQuestionCount = count;
      schedule.subjectDistribution = data.distribution;
      if (data.quizId) schedule.currentQuizId = data.quizId;
      schedule.lastUpdated = new Date().toISOString();
      saveStoredSchedule(schedule);
      window.dispatchEvent(new Event('storage'));
      return data;
    }
    if (data?.error) return { success: false, error: data.error };
  } catch (err) {}

  // Local fallback distribution calculation
  const allStored = getStoredQuestions() || [];
  const dist = calculateSubjectDistributionLocal(count, allStored);

  if (!dist.isValid) {
    return {
      success: false,
      error: dist.error,
      subjectBreakdown: dist.subjectBreakdown
    };
  }

  saveStoredPublishedQuestions(dist.selectedQuestions);
  const schedule = getStoredSchedule();
  schedule.isPublished = true;
  schedule.publishedQuestionCount = count;
  schedule.subjectDistribution = dist.targetDistribution;
  // New quiz: students who finished the previous quiz may attempt this one
  schedule.currentQuizId = `QUIZ-${Date.now()}`;
  schedule.lastUpdated = new Date().toISOString();
  saveStoredSchedule(schedule);
  window.dispatchEvent(new Event('storage'));

  return {
    success: true,
    message: `Successfully published ${count} questions distributed across all 7 subjects.`,
    distribution: dist.targetDistribution,
    subjectBreakdown: dist.subjectBreakdown,
    publishedCount: count,
  };
}

export async function apiPreviewDistribution(totalQuestionsCount) {
  const count = Number(totalQuestionsCount) || 14;
  try {
    const res = await fetch(`${API_BASE}/quiz/preview-distribution?count=${count}`, {
      headers: {
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    const data = await safeJson(res);
    if (res.ok && data.success) {
      return data;
    }
  } catch (err) {}

  const allStored = getStoredQuestions() || [];
  return {
    success: true,
    ...calculateSubjectDistributionLocal(count, allStored),
  };
}


/* =========================================================================
   ADMIN REGISTRATION APPROVAL NOTIFICATIONS API
   ========================================================================= */

export async function apiGetRegistrationNotifications() {
  try {
    const res = await fetch(`${API_BASE}/admin/registration-notifications`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    const data = await safeJson(res);
    if (res.ok && data && data.success) {
      return data;
    }
  } catch {}

  // Fallback to localStorage / Supabase participants when backend is offline
  try {
    const rawHist = localStorage.getItem(REG_NOTIF_HISTORY_KEY);
    const history = rawHist ? JSON.parse(rawHist) : [];
    const participants = await apiGetRegistrations({ status: 'All' });
    const participantMap = new Map();
    const pendingParticipants = [];
    for (const p of (Array.isArray(participants) ? participants : [])) {
      if (!p) continue;
      if (p.id) participantMap.set(String(p.id).trim().toLowerCase(), p);
      if (p.studentId) participantMap.set(String(p.studentId).trim().toLowerCase(), p);
      const isApproved = p.registrationStatus === 'Approved' || p.status === 'Verified' || p.status === 'Approved';
      const cur = isApproved ? 'Approved' : (p.registrationStatus || p.status || 'Pending');
      if (cur === 'Pending') pendingParticipants.push(p);
    }

    const seen = new Set();
    const notifications = [];
    for (const n of (Array.isArray(history) ? history : [])) {
      if (!n) continue;
      const sidKey = String(n.studentId || '').trim().toLowerCase();
      const pidKey = String(n.participantId || '').trim().toLowerCase();
      const matched = (sidKey && participantMap.get(sidKey)) || (pidKey && participantMap.get(pidKey));
      const key = (matched?.studentId || n.studentId || n.participantId || n.id || '').trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const liveStatus = matched
        ? (matched.registrationStatus === 'Approved' || matched.status === 'Verified' ? 'Approved' : (matched.registrationStatus || matched.status || 'Pending'))
        : (n.registrationStatus || 'Pending');
      notifications.push({
        ...n,
        registrationStatus: liveStatus,
        seenByAdmin: liveStatus !== 'Pending' ? true : Boolean(n.seenByAdmin),
      });
    }

    for (const p of pendingParticipants) {
      const key = (p.studentId || p.id || '').trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      notifications.push({
        id: `REG-PEND-${p.id || p.studentId}`,
        type: 'student_registered',
        source: 'registration',
        participantId: p.id,
        studentId: p.studentId,
        fullName: p.fullName,
        email: p.email || '',
        phone: p.mobile || p.phone || '',
        department: p.department || p.degreeProgram || 'Computer Science',
        campus: p.campus || 'Islamabad Campus',
        semester: p.semester || '4th Semester',
        registrationStatus: 'Pending',
        registeredAt: p.registeredAt || new Date().toISOString(),
        createdAt: p.registeredAt || new Date().toISOString(),
        seenByAdmin: true,
        dismissedByAdmin: false,
      });
    }

    notifications.sort((a, b) => new Date(b.createdAt || b.registeredAt || 0) - new Date(a.createdAt || a.registeredAt || 0));
    const pendingNotifs = notifications.filter((n) => n.registrationStatus === 'Pending');
    return {
      success: true,
      notifications: notifications.slice(0, 50),
      pendingCount: pendingParticipants.length,
      unseenCount: pendingNotifs.filter((n) => !n.seenByAdmin && !n.dismissedByAdmin).length,
    };
  } catch {
    return { success: true, notifications: [], pendingCount: 0, unseenCount: 0 };
  }
}

export async function apiDismissRegistrationNotification(notificationId, dismissAll = false, studentId = '') {
  updateLocalRegNotificationStatus(dismissAll ? '' : (notificationId || studentId), null, true);
  try {
    const res = await fetch(`${API_BASE}/admin/dismiss-registration-notification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ notificationId, studentId, dismissAll }),
    });
    return await safeJson(res);
  } catch (err) {
    return { success: true };
  }
}

/* =========================================================================
   REAL-TIME STUDENT LOGIN MONITORING & HEARTBEAT API
   ========================================================================= */

export async function apiGetLiveStudentLogins() {
  try {
    const res = await fetch(`${API_BASE}/admin/live-logins`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
    });
    const data = await safeJson(res);
    if (res.ok && data) {
      return data;
    }
  } catch (err) {}

  // Fallback to localStorage events for local/offline demo
  try {
    const raw = localStorage.getItem('bob_live_student_logins_history');
    const events = raw ? JSON.parse(raw) : [];
    const participants = getStoredParticipants() || [];
    const online = participants.filter(p => p.isOnline);
    return {
      success: true,
      events: events.slice(0, 30),
      onlineStudents: online,
      onlineCount: online.length,
      unseenCount: events.filter(e => !e.seenByAdmin).length
    };
  } catch {
    return { success: true, events: [], onlineStudents: [], onlineCount: 0, unseenCount: 0 };
  }
}

export async function apiDismissStudentLoginEvent(eventId, dismissAll = false) {
  try {
    const res = await fetch(`${API_BASE}/admin/dismiss-login-event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAdminAuthToken()}`,
      },
      body: JSON.stringify({ eventId, dismissAll }),
    });
    return await safeJson(res);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiSendStudentHeartbeat(studentId) {
  try {
    if (!hasValidStudentJwt()) return { success: true };
    const res = await fetch(`${API_BASE}/auth/student-heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getStudentAuthToken()}`,
      },
      body: JSON.stringify({ studentId }),
    });
    return await safeJson(res);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiStudentLogout(studentId) {
  try {
    const res = await fetch(`${API_BASE}/auth/student-logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId }),
    });
    return await safeJson(res);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

import { 
  clientGeneratePracticeQuestion,
  clientGenerateGeminiPracticeQuestion,
  clientSubmitPracticeAnswer,
  clientGetPracticeStats,
  clientResetPracticeHistory,
  CS_DISCIPLINES
} from './aiPracticeClient';

// ====================================================================
// AI PRACTICE QUESTIONS API CLIENT (WITH STUDENT BYOK GEMINI + FALLBACK)
// ====================================================================

export function getStudentGeminiApiKey(studentId = '') {
  try {
    const id = String(studentId || '').trim();
    if (id) {
      const scoped = localStorage.getItem(`bob_student_gemini_key_${id}`);
      if (scoped) return scoped;
    }
    return localStorage.getItem('bob_student_gemini_key_default') || '';
  } catch {
    return '';
  }
}

export function setStudentGeminiApiKey(studentId = '', apiKey = '') {
  try {
    const id = String(studentId || '').trim();
    const clean = String(apiKey || '').trim();
    const storageKey = id ? `bob_student_gemini_key_${id}` : 'bob_student_gemini_key_default';
    if (clean) {
      localStorage.setItem(storageKey, clean);
    } else {
      localStorage.removeItem(storageKey);
    }
    return true;
  } catch {
    return false;
  }
}

export async function apiGetNextAIPracticeQuestion({
  subjectId = 'all',
  difficulty = 'All',
  questionType = 'All',
  geminiApiKey = '',
  forceFresh = false
} = {}) {
  const loggedStudent = typeof getLoggedInStudent === 'function' ? getLoggedInStudent() : null;
  const studentId = loggedStudent?.studentId || loggedStudent?.id || 'STUDENT';
  const effectiveKey = String(geminiApiKey || getStudentGeminiApiKey(studentId) || '').trim();

  try {
    const params = new URLSearchParams();
    if (subjectId && subjectId !== 'all') params.append('subjectId', subjectId);
    if (difficulty && difficulty !== 'All') params.append('difficulty', difficulty);
    if (questionType && questionType !== 'All') params.append('questionType', questionType);
    if (forceFresh || effectiveKey) params.append('fresh', '1');

    const token = getStudentAuthToken();

    const headers = {
      'Content-Type': 'application/json',
      'x-student-id': studentId
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (effectiveKey) headers['x-gemini-api-key'] = effectiveKey;

    const res = await fetch(`${API_BASE}/ai-practice/next?${params.toString()}`, {
      method: 'GET',
      headers
    });
    const data = await safeJson(res);
    if (res.ok && data && (data.success || data.question)) {
      return { success: true, ...data };
    }
  } catch (err) {
    console.warn('Backend practice question API unreachable, using client synthesis/Gemini fallback:', err);
  }

  // Client-Side Gemini BYOK or Dynamic CS Practice Generation Fallback
  if (effectiveKey) {
    return await clientGenerateGeminiPracticeQuestion({
      subjectId,
      difficulty,
      questionType,
      geminiApiKey: effectiveKey
    });
  }
  return clientGeneratePracticeQuestion({ subjectId, difficulty, questionType });
}

export async function apiSubmitAIPracticeAnswer({ questionId, selectedIndex, timeSpentSeconds = 0 }) {
  try {
    const token = getStudentAuthToken();
    const loggedStudent = typeof getLoggedInStudent === 'function' ? getLoggedInStudent() : null;
    const studentId = loggedStudent?.studentId || loggedStudent?.id || 'STUDENT';

    const headers = {
      'Content-Type': 'application/json',
      'x-student-id': studentId
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}/ai-practice/submit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ questionId, selectedIndex, timeSpentSeconds })
    });
    const data = await safeJson(res);
    if (res.ok && data && (data.success !== false)) {
      return data;
    }
  } catch (err) {
    console.warn('Backend practice submit API unreachable, using client evaluation fallback:', err);
  }

  // Instantaneous Client-Side Evaluation Fallback
  return clientSubmitPracticeAnswer({ questionId, selectedIndex, timeSpentSeconds });
}

export async function apiGetAIPracticeStats() {
  try {
    const token = getStudentAuthToken();
    const loggedStudent = typeof getLoggedInStudent === 'function' ? getLoggedInStudent() : null;
    const studentId = loggedStudent?.studentId || loggedStudent?.id || 'STUDENT';

    const headers = {
      'Content-Type': 'application/json',
      'x-student-id': studentId
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}/ai-practice/stats`, {
      method: 'GET',
      headers
    });
    const data = await safeJson(res);
    if (res.ok && data && data.stats) {
      return data;
    }
  } catch (err) {
    console.warn('Backend practice stats unreachable, using client stats fallback:', err);
  }

  return { success: true, stats: clientGetPracticeStats() };
}

export async function apiResetAIPracticeHistory() {
  try {
    const token = getStudentAuthToken();
    const loggedStudent = typeof getLoggedInStudent === 'function' ? getLoggedInStudent() : null;
    const studentId = loggedStudent?.studentId || loggedStudent?.id || 'STUDENT';

    const headers = {
      'Content-Type': 'application/json',
      'x-student-id': studentId
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    await fetch(`${API_BASE}/ai-practice/reset-history`, {
      method: 'POST',
      headers
    }).catch(() => {});
  } catch {}

  return clientResetPracticeHistory();
}

export async function apiGetAIPracticeConcepts() {
  try {
    const token = getStudentAuthToken();
    const res = await fetch(`${API_BASE}/ai-practice/concepts`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      }
    });
    const data = await safeJson(res);
    if (res.ok && data && data.disciplines) {
      return data;
    }
  } catch {}

  return {
    success: true,
    disciplines: CS_DISCIPLINES,
    subjects: Object.values(CS_DISCIPLINES).map((d) => ({
      id: d.id,
      name: d.name,
      topicsCount: d.topics.length
    }))
  };
}

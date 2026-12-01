import React, { useEffect, useState } from 'react';
import {
  UserCog,
  UserPlus,
  Trash2,
  Save,
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  KeyRound,
  Power,
} from 'lucide-react';
import {
  apiListSubAdmins,
  apiCreateSubAdmin,
  apiUpdateSubAdmin,
  apiDeleteSubAdmin,
} from '../../utils/api';

// Shown if the server can't be reached for the catalog (kept in sync with server.js ADMIN_PERMISSIONS)
const FALLBACK_CATALOG = {
  manage_quiz: 'Create & publish quizzes: question bank, subjects, schedule, live rounds',
  manage_students: 'Add, edit and remove students',
  approve_registrations: 'Approve, reject or request corrections on student registrations',
  manage_retakes: 'Grant and revoke quiz retake permissions',
  manage_results: 'View results & standings, publish results',
  manage_teams: 'Create and delete teams',
  manage_announcements: 'Post, edit and delete announcements',
  proctoring: 'Live proctoring alerts and live student logins',
  manage_documents: 'Encrypted document vault',
  view_audit_logs: 'View audit trail logs',
  manage_settings: 'General competition settings and rules',
};
const FALLBACK_DEFAULTS = ['manage_quiz', 'manage_students', 'approve_registrations'];

const PERMISSION_LABELS = {
  manage_quiz: 'Create quizzes',
  manage_students: 'Add / remove students',
  approve_registrations: 'Approve registrations',
  manage_retakes: 'Retake permissions',
  manage_results: 'Results & standings',
  manage_teams: 'Teams',
  manage_announcements: 'Announcements',
  proctoring: 'Live proctoring',
  manage_documents: 'Document vault',
  view_audit_logs: 'Audit logs',
  manage_settings: 'Settings & rules',
};

export default function SubAdminManager({ isDark }) {
  const [subAdmins, setSubAdmins] = useState([]);
  const [catalog, setCatalog] = useState(FALLBACK_CATALOG);
  const [defaults, setDefaults] = useState(FALLBACK_DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ text: '', isError: false });

  const [form, setForm] = useState({ fullName: '', email: '', password: '', permissions: FALLBACK_DEFAULTS });
  const [creating, setCreating] = useState(false);

  const [editing, setEditing] = useState(null); // { id, fullName, permissions, password }
  const [saving, setSaving] = useState(false);

  const card = isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900 shadow-sm';
  const input = isDark
    ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400';
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';

  const load = async () => {
    setLoading(true);
    const res = await apiListSubAdmins();
    if (res.success) {
      setSubAdmins(res.subAdmins || []);
      if (res.permissionCatalog) setCatalog(res.permissionCatalog);
      if (Array.isArray(res.defaultSubAdminPermissions)) {
        setDefaults(res.defaultSubAdminPermissions);
        setForm((f) => (f.fullName || f.email || f.password ? f : { ...f, permissions: res.defaultSubAdminPermissions }));
      }
    } else {
      setMessage({ text: res.error || 'Could not load sub-admins.', isError: true });
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const flash = (text, isError = false) => {
    setMessage({ text, isError });
    setTimeout(() => setMessage((m) => (m.text === text ? { text: '', isError: false } : m)), 4000);
  };

  const togglePerm = (list, perm) => (list.includes(perm) ? list.filter((p) => p !== perm) : [...list, perm]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    const res = await apiCreateSubAdmin(form);
    setCreating(false);
    if (res.success) {
      if (Array.isArray(res.subAdmins)) {
        setSubAdmins(res.subAdmins);
      } else if (res.subAdmin) {
        setSubAdmins((prev) => [res.subAdmin, ...prev.filter((x) => x.id !== res.subAdmin.id)]);
      }
      if (res.cloudWarning) {
        flash(res.cloudWarning, true);
      } else {
        flash(`Sub-admin ${res.subAdmin?.email || ''} created. They can now log in with this email and password.`);
      }
      setForm({ fullName: '', email: '', password: '', permissions: defaults });
    } else {
      flash(res.error || 'Failed to create sub-admin.', true);
    }
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    const changes = { fullName: editing.fullName, permissions: editing.permissions };
    if (editing.password) changes.password = editing.password;
    const res = await apiUpdateSubAdmin(editing.id, changes);
    setSaving(false);
    if (res.success) {
      if (Array.isArray(res.subAdmins)) setSubAdmins(res.subAdmins);
      else load();
      flash('Sub-admin updated. New permissions apply immediately.');
      setEditing(null);
    } else {
      flash(res.error || 'Failed to update sub-admin.', true);
    }
  };

  const handleToggleActive = async (sub) => {
    const res = await apiUpdateSubAdmin(sub.id, { isActive: sub.isActive === false });
    if (res.success) {
      if (Array.isArray(res.subAdmins)) setSubAdmins(res.subAdmins);
      else load();
      flash(sub.isActive === false ? 'Sub-admin enabled.' : 'Sub-admin disabled. They are signed out of the admin console.');
    } else {
      flash(res.error || 'Failed to change status.', true);
    }
  };

  const handleDelete = async (sub) => {
    if (!window.confirm(`Delete sub-admin "${sub.fullName}" (${sub.email})? They will lose all admin access.`)) return;
    const res = await apiDeleteSubAdmin(sub.id);
    if (res.success) {
      if (Array.isArray(res.subAdmins)) setSubAdmins(res.subAdmins);
      else load();
      flash('Sub-admin deleted.');
    } else {
      flash(res.error || 'Failed to delete sub-admin.', true);
    }
  };

  const PermissionChecklist = ({ selected, onToggle }) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {Object.entries(catalog).map(([key, description]) => (
        <label
          key={key}
          className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs ${
            selected.includes(key)
              ? isDark ? 'border-blue-500/50 bg-blue-500/10' : 'border-blue-300 bg-blue-50'
              : isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <input
            type="checkbox"
            checked={selected.includes(key)}
            onChange={() => onToggle(key)}
            className="mt-0.5 w-4 h-4 accent-blue-600 cursor-pointer"
          />
          <span>
            <span className="font-bold block">
              {PERMISSION_LABELS[key] || key}
              {defaults.includes(key) && <span className={`ml-1.5 text-[10px] font-semibold ${muted}`}>(default)</span>}
            </span>
            <span className={`text-[11px] ${muted}`}>{description}</span>
          </span>
        </label>
      ))}
    </div>
  );

  return (
    <div className="space-y-6 max-w-5xl">
      <div className={`pb-3 border-b ${isDark ? 'border-slate-800/80' : 'border-slate-200'}`}>
        <h1 className={`text-xl sm:text-2xl font-heading font-black flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
          <UserCog className="w-6 h-6 text-blue-500" />
          <span>Sub-Admins & Access Control</span>
        </h1>
        <p className={`text-xs sm:text-sm mt-1 ${muted}`}>
          Create sub-admin accounts and choose exactly what each one can do. Only you (the super admin) can see this page.
        </p>
      </div>

      {message.text && (
        <div className={`flex items-center gap-2 p-3 rounded-xl border text-xs font-semibold ${
          message.isError
            ? 'bg-rose-500/10 border-rose-500/30 text-rose-500'
            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600'
        }`}>
          {message.isError ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{message.text}</span>
        </div>
      )}

      {/* Create sub-admin */}
      <form onSubmit={handleCreate} className={`p-5 rounded-2xl border space-y-4 ${card}`}>
        <h2 className="font-heading font-bold text-sm flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-blue-500" />
          <span>Create Sub-Admin</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            placeholder="Full name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            className={`px-3 py-2.5 rounded-xl border text-sm ${input}`}
          />
          <input
            type="email"
            required
            placeholder="Login email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className={`px-3 py-2.5 rounded-xl border text-sm ${input}`}
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password (min 6 characters)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            autoComplete="new-password"
            className={`px-3 py-2.5 rounded-xl border text-sm ${input}`}
          />
        </div>
        <div className="space-y-2">
          <div className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>Permissions</div>
          <PermissionChecklist
            selected={form.permissions}
            onToggle={(perm) => setForm({ ...form, permissions: togglePerm(form.permissions, perm) })}
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-heading font-bold text-sm flex items-center gap-2 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>{creating ? 'Creating…' : 'Create Sub-Admin'}</span>
        </button>
      </form>

      {/* Sub-admin list */}
      <div className={`p-5 rounded-2xl border space-y-4 ${card}`}>
        <div className="flex items-center justify-between">
          <h2 className="font-heading font-bold text-sm">Sub-Admins ({subAdmins.length})</h2>
          <button
            type="button"
            onClick={load}
            className={`p-2 rounded-lg ${isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'} cursor-pointer`}
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {!loading && subAdmins.length === 0 && (
          <p className={`text-sm ${muted}`}>No sub-admins yet. Create one above.</p>
        )}

        <div className="space-y-3">
          {subAdmins.map((sub) => {
            const isEditing = editing?.id === sub.id;
            const disabled = sub.isActive === false;
            return (
              <div
                key={sub.id}
                className={`p-4 rounded-xl border space-y-3 ${isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50/60'} ${disabled ? 'opacity-70' : ''}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-heading font-bold text-sm flex items-center gap-2 flex-wrap">
                      <span className="truncate">{sub.fullName}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        disabled ? 'bg-rose-500/15 text-rose-500' : 'bg-emerald-500/15 text-emerald-600'
                      }`}>
                        {disabled ? 'Disabled' : 'Active'}
                      </span>
                    </div>
                    <div className={`text-xs ${muted} truncate`}>{sub.email}</div>
                    <div className={`text-[11px] ${muted}`}>
                      Last login: {sub.lastLoginAt ? new Date(sub.lastLoginAt).toLocaleString() : 'Never'}
                    </div>
                  </div>
                  {!isEditing && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setEditing({ id: sub.id, fullName: sub.fullName, permissions: sub.permissions || [], password: '' })}
                        className="px-3 py-1.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 text-xs font-bold cursor-pointer"
                      >
                        Edit access
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(sub)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                          disabled ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600' : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-600'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {disabled ? 'Enable' : 'Disable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(sub)}
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 cursor-pointer"
                        title="Delete sub-admin"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {!isEditing && (
                  <div className="flex flex-wrap gap-1.5">
                    {(sub.permissions || []).length === 0 && (
                      <span className={`text-xs ${muted}`}>No permissions (can only see the dashboard)</span>
                    )}
                    {(sub.permissions || []).map((p) => (
                      <span
                        key={p}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${isDark ? 'bg-slate-800 text-slate-300' : 'bg-white border border-slate-200 text-slate-700'}`}
                      >
                        {PERMISSION_LABELS[p] || p}
                      </span>
                    ))}
                  </div>
                )}

                {isEditing && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={editing.fullName}
                        onChange={(e) => setEditing({ ...editing, fullName: e.target.value })}
                        className={`px-3 py-2 rounded-xl border text-sm ${input}`}
                        placeholder="Full name"
                      />
                      <div className="relative">
                        <KeyRound className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
                        <input
                          type="password"
                          value={editing.password}
                          onChange={(e) => setEditing({ ...editing, password: e.target.value })}
                          className={`w-full pl-9 pr-3 py-2 rounded-xl border text-sm ${input}`}
                          placeholder="New password (leave empty to keep)"
                          autoComplete="new-password"
                        />
                      </div>
                    </div>
                    <PermissionChecklist
                      selected={editing.permissions}
                      onToggle={(perm) => setEditing({ ...editing, permissions: togglePerm(editing.permissions, perm) })}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleSaveEdit}
                        disabled={saving}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {saving ? 'Saving…' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700'}`}
                      >
                        <X className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

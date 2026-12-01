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
  CheckSquare,
  RotateCcw,
  Sparkles,
  GraduationCap,
  Layers,
} from 'lucide-react';
import {
  apiListSubAdmins,
  apiCreateSubAdmin,
  apiUpdateSubAdmin,
  apiDeleteSubAdmin,
} from '../../utils/api';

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
const FALLBACK_DEFAULTS = ['manage_quiz', 'manage_students', 'approve_registrations', 'manage_results'];

const PERMISSION_LABELS = {
  manage_quiz: 'Quiz Management',
  manage_students: 'Students Roster',
  approve_registrations: 'Approve Registrations',
  manage_retakes: 'Retake Access',
  manage_results: 'Results & Standings',
  manage_teams: 'Teams',
  manage_announcements: 'Announcements',
  proctoring: 'Live Proctoring',
  manage_documents: 'Document Vault',
  view_audit_logs: 'Audit Logs',
  manage_settings: 'Settings & Rules',
};

const PROGRAM_OPTIONS = [
  { value: 'BS Computer Science', short: 'BSCS' },
  { value: 'BS Software Engineering', short: 'BSSE' },
];
const SEMESTER_OPTIONS = ['7th Semester', '8th Semester'];

function BatchAndSemesterScopePicker({
  departments = [],
  semesters = [],
  onChangeDepartments,
  onChangeSemesters,
  isDark,
  muted,
}) {
  const cleanDepts = Array.isArray(departments) ? departments : [];
  const cleanSems = Array.isArray(semesters) ? semesters : [];

  const toggleDept = (val) => {
    const next = cleanDepts.includes(val) ? cleanDepts.filter((d) => d !== val) : [...cleanDepts, val];
    onChangeDepartments(next);
  };
  const toggleSem = (val) => {
    const next = cleanSems.includes(val) ? cleanSems.filter((s) => s !== val) : [...cleanSems, val];
    onChangeSemesters(next);
  };

  const pillCls = (active, color = 'indigo') => {
    const activeColors = {
      indigo: 'bg-indigo-600 border-indigo-600 text-white shadow-sm',
      cyan: 'bg-cyan-600 border-cyan-600 text-white shadow-sm',
    };
    return `px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
      active
        ? activeColors[color]
        : isDark
          ? 'border-slate-700 bg-slate-950/60 text-slate-300 hover:bg-slate-800'
          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
    }`;
  };

  return (
    <div className={`grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-xl border ${
      isDark ? 'border-slate-800 bg-slate-950/50' : 'border-slate-200 bg-slate-50/70'
    }`}>
      <div className="space-y-1.5">
        <div className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${muted}`}>
          <GraduationCap className="w-3.5 h-3.5 text-indigo-400" />
          <span>Assigned Batch (Program)</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => onChangeDepartments([])} className={pillCls(cleanDepts.length === 0, 'indigo')}>
            All Batches
          </button>
          {PROGRAM_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => toggleDept(opt.value)}
              className={pillCls(cleanDepts.includes(opt.value), 'indigo')}
            >
              {opt.short} • {opt.value.replace('BS ', '')}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${muted}`}>
          <Layers className="w-3.5 h-3.5 text-cyan-400" />
          <span>Assigned Semesters</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => onChangeSemesters([])} className={pillCls(cleanSems.length === 0, 'cyan')}>
            Both (7th & 8th)
          </button>
          {SEMESTER_OPTIONS.map((sem) => (
            <button
              key={sem}
              type="button"
              onClick={() => toggleSem(sem)}
              className={pillCls(cleanSems.includes(sem), 'cyan')}
            >
              {sem}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function SubAdminManager({ isDark }) {
  const [subAdmins, setSubAdmins] = useState([]);
  const [catalog, setCatalog] = useState(FALLBACK_CATALOG);
  const [defaults, setDefaults] = useState(FALLBACK_DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ text: '', isError: false });

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    permissions: FALLBACK_DEFAULTS,
    assignedDepartments: [],
    assignedSemesters: [],
  });
  const [creating, setCreating] = useState(false);

  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const card = isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900 shadow-sm';
  const input = isDark
    ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400';
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';

  const allPermKeys = Object.keys(catalog);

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
        flash(`Sub-admin ${res.subAdmin?.email || ''} created.`);
      }
      setForm({
        fullName: '',
        email: '',
        password: '',
        permissions: defaults,
        assignedDepartments: [],
        assignedSemesters: [],
      });
    } else {
      flash(res.error || 'Failed to create sub-admin.', true);
    }
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    const changes = {
      fullName: editing.fullName,
      permissions: editing.permissions,
      assignedDepartments: editing.assignedDepartments || [],
      assignedSemesters: editing.assignedSemesters || [],
    };
    if (editing.password) changes.password = editing.password;
    const res = await apiUpdateSubAdmin(editing.id, changes);
    setSaving(false);
    if (res.success) {
      if (Array.isArray(res.subAdmins)) setSubAdmins(res.subAdmins);
      else load();
      flash('Sub-admin updated. Changes apply immediately.');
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
      flash(sub.isActive === false ? 'Sub-admin enabled.' : 'Sub-admin disabled.');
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

  const PermissionChecklist = ({ selected, onSet }) => {
    const allSelected = allPermKeys.length > 0 && allPermKeys.every((k) => selected.includes(k));
    const quickBtn = `px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
      isDark
        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200'
        : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
    }`;
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>
            Roles & Responsibilities ({selected.length}/{allPermKeys.length} selected)
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSet(allSelected ? [] : [...allPermKeys])}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                allSelected
                  ? 'bg-slate-700 text-white hover:bg-slate-600'
                  : 'bg-blue-600 text-white hover:bg-blue-500'
              }`}
            >
              <CheckSquare className="w-3 h-3" />
              <span>{allSelected ? 'Clear All' : 'Select All Roles'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSet([...defaults])}
              className={quickBtn}
              title="Reset to default roles (Quiz, Students, Bulk Approve, Results)"
            >
              <RotateCcw className="w-3 h-3 text-emerald-500" />
              <span>Default</span>
            </button>
            <button
              type="button"
              onClick={() => onSet(['manage_quiz', 'manage_results', 'manage_retakes'])}
              className={quickBtn}
              title="Quiz, Results & Retakes Coordinator"
            >
              <Sparkles className="w-3 h-3 text-amber-500" />
              <span>Quiz & Results</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5">
          {Object.entries(catalog).map(([key, description]) => {
            const active = selected.includes(key);
            const isDef = defaults.includes(key);
            return (
              <label
                key={key}
                title={description}
                className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border cursor-pointer text-xs transition-colors ${
                  active
                    ? isDark ? 'border-blue-500/60 bg-blue-500/15 text-white' : 'border-blue-400 bg-blue-50 text-slate-900'
                    : isDark ? 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-700' : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => onSet(togglePerm(selected, key))}
                  className="w-3.5 h-3.5 accent-blue-600 cursor-pointer shrink-0"
                />
                <span className="truncate font-semibold flex-1">{PERMISSION_LABELS[key] || key}</span>
                {isDef && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/15 text-emerald-400 shrink-0">
                    def
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 max-w-6xl">
      <div className={`pb-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${isDark ? 'border-slate-800/80' : 'border-slate-200'}`}>
        <div>
          <h1 className={`text-lg sm:text-xl font-heading font-black flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
            <UserCog className="w-5 h-5 text-blue-500" />
            <span>Sub-Admins & Role Control</span>
          </h1>
          <p className={`text-xs mt-0.5 ${muted}`}>
            Assign Sub-Admins to BSCS / BSSE batches, specific semesters (7th / 8th), and exact roles in one compact screen.
          </p>
        </div>
      </div>

      {message.text && (
        <div className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-semibold ${
          message.isError
            ? 'bg-rose-500/10 border-rose-500/30 text-rose-500'
            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600'
        }`}>
          {message.isError ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{message.text}</span>
        </div>
      )}

      {/* Compact Create Sub-Admin Card */}
      <form onSubmit={handleCreate} className={`p-4 rounded-2xl border space-y-3 ${card}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-heading font-bold text-sm flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-500" />
            <span>Create Sub-Admin</span>
          </h2>
          <button
            type="submit"
            disabled={creating}
            className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-heading font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{creating ? 'Creating…' : 'Create Sub-Admin'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            required
            placeholder="Full name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            className={`px-3 py-2 rounded-xl border text-xs ${input}`}
          />
          <input
            type="email"
            required
            placeholder="Login email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className={`px-3 py-2 rounded-xl border text-xs ${input}`}
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password (min 6 chars)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            autoComplete="new-password"
            className={`px-3 py-2 rounded-xl border text-xs ${input}`}
          />
        </div>

        <BatchAndSemesterScopePicker
          departments={form.assignedDepartments}
          semesters={form.assignedSemesters}
          onChangeDepartments={(assignedDepartments) => setForm({ ...form, assignedDepartments })}
          onChangeSemesters={(assignedSemesters) => setForm({ ...form, assignedSemesters })}
          isDark={isDark}
          muted={muted}
        />

        <PermissionChecklist
          selected={form.permissions}
          onSet={(permissions) => setForm({ ...form, permissions })}
        />
      </form>

      {/* Compact Sub-Admin List */}
      <div className={`p-4 rounded-2xl border space-y-3 ${card}`}>
        <div className="flex items-center justify-between">
          <h2 className="font-heading font-bold text-sm">Active Sub-Admins ({subAdmins.length})</h2>
          <button
            type="button"
            onClick={load}
            className={`p-1.5 rounded-lg ${isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'} cursor-pointer`}
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {!loading && subAdmins.length === 0 && (
          <p className={`text-xs ${muted}`}>No sub-admins yet. Create one above.</p>
        )}

        <div className="space-y-2.5">
          {subAdmins.map((sub) => {
            const isEditing = editing?.id === sub.id;
            const disabled = sub.isActive === false;
            const depts = Array.isArray(sub.assignedDepartments) ? sub.assignedDepartments : [];
            const sems = Array.isArray(sub.assignedSemesters) ? sub.assignedSemesters : [];
            return (
              <div
                key={sub.id}
                className={`p-3.5 rounded-xl border space-y-2.5 ${
                  isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50/60'
                } ${disabled ? 'opacity-70' : ''}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-heading font-bold text-sm flex items-center gap-1.5 flex-wrap">
                      <span className="truncate">{sub.fullName}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        disabled ? 'bg-rose-500/15 text-rose-500' : 'bg-emerald-500/15 text-emerald-600'
                      }`}>
                        {disabled ? 'Disabled' : 'Active'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-400">
                        {depts.length > 0 ? depts.map((d) => (d.includes('Computer') ? 'BSCS' : 'BSSE')).join(', ') : 'All Batches'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-400">
                        {sems.length > 0 ? sems.join(', ') : '7th & 8th Sem'}
                      </span>
                    </div>
                    <div className={`text-[11px] ${muted} truncate`}>
                      {sub.email} • Last login: {sub.lastLoginAt ? new Date(sub.lastLoginAt).toLocaleString() : 'Never'}
                    </div>
                  </div>
                  {!isEditing && (
                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditing({
                          id: sub.id,
                          fullName: sub.fullName,
                          permissions: sub.permissions || [],
                          assignedDepartments: depts,
                          assignedSemesters: sems,
                          password: '',
                        })}
                        className="px-2.5 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 text-xs font-bold cursor-pointer"
                      >
                        Edit Roles
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(sub)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                          disabled ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600' : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-600'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        {disabled ? 'Enable' : 'Disable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(sub)}
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 cursor-pointer"
                        title="Delete sub-admin"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {!isEditing && (
                  <div className="flex flex-wrap gap-1">
                    {(sub.permissions || []).length === 0 && (
                      <span className={`text-xs ${muted}`}>No roles assigned (dashboard only)</span>
                    )}
                    {(sub.permissions || []).map((p) => (
                      <span
                        key={p}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${isDark ? 'bg-slate-800 text-slate-300' : 'bg-white border border-slate-200 text-slate-700'}`}
                      >
                        {PERMISSION_LABELS[p] || p}
                      </span>
                    ))}
                  </div>
                )}

                {isEditing && (
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={editing.fullName}
                        onChange={(e) => setEditing({ ...editing, fullName: e.target.value })}
                        className={`px-3 py-1.5 rounded-xl border text-xs ${input}`}
                        placeholder="Full name"
                      />
                      <div className="relative">
                        <KeyRound className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
                        <input
                          type="password"
                          value={editing.password}
                          onChange={(e) => setEditing({ ...editing, password: e.target.value })}
                          className={`w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs ${input}`}
                          placeholder="New password (leave empty to keep)"
                          autoComplete="new-password"
                        />
                      </div>
                    </div>
                    <BatchAndSemesterScopePicker
                      departments={editing.assignedDepartments || []}
                      semesters={editing.assignedSemesters || []}
                      onChangeDepartments={(assignedDepartments) => setEditing({ ...editing, assignedDepartments })}
                      onChangeSemesters={(assignedSemesters) => setEditing({ ...editing, assignedSemesters })}
                      isDark={isDark}
                      muted={muted}
                    />
                    <PermissionChecklist
                      selected={editing.permissions}
                      onSet={(permissions) => setEditing({ ...editing, permissions })}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleSaveEdit}
                        disabled={saving}
                        className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {saving ? 'Saving…' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700'}`}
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

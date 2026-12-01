import React, { useEffect, useState } from 'react';
import { Inbox, Check, X, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiAdminListRetakeRequests, apiAdminDecideRetakeRequest } from '../../utils/api';

const STATUS_STYLES = {
  PENDING: 'bg-amber-500/15 text-amber-600 border-amber-500/40',
  APPROVED: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/40',
  REJECTED: 'bg-rose-500/15 text-rose-500 border-rose-500/40',
};

// Students ask to retake a quiz they attempted or missed; the admin approves or rejects
export default function RetakeRequestsPanel({ isDark = true }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [notes, setNotes] = useState({});
  const [filter, setFilter] = useState('PENDING');
  const [message, setMessage] = useState({ text: '', isError: false });

  const card = isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900 shadow-sm';
  const input = isDark ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400';
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const res = await apiAdminListRetakeRequests();
    if (res.success) setRequests(res.requests || []);
    else if (!quiet) setMessage({ text: res.error || 'Could not load retake requests.', isError: true });
    setLoading(false);
  };

  useEffect(() => {
    load();
    const timer = setInterval(() => load(true), 20000);
    return () => clearInterval(timer);
  }, []);

  const decide = async (request, approve) => {
    setBusyId(request.id);
    const res = await apiAdminDecideRetakeRequest(request.id, approve, notes[request.id] || '');
    setBusyId(null);
    if (res.success) {
      setMessage({
        text: approve
          ? `Approved: ${request.studentName} can now take "${request.quizTitle}" again.`
          : `Rejected retake request from ${request.studentName}.`,
        isError: false,
      });
      load(true);
      try {
        window.dispatchEvent(new CustomEvent('bob_retake_updated'));
      } catch {}
    } else {
      setMessage({ text: res.error || 'Action failed.', isError: true });
    }
  };

  const pendingCount = requests.filter((r) => r.status === 'PENDING').length;
  const shown = filter === 'ALL' ? requests : requests.filter((r) => r.status === filter);

  return (
    <div className={`p-5 rounded-2xl border space-y-4 max-w-5xl ${card}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-heading font-black text-base flex items-center gap-2">
            <Inbox className="w-5 h-5 text-blue-500" />
            <span>Student Retake Requests</span>
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-amber-500 text-white">{pendingCount} pending</span>
            )}
          </h2>
          <p className={`text-xs mt-0.5 ${muted}`}>
            Students request a retake for a quiz they attempted or missed. Approving gives them one more attempt at that quiz.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                filter === f ? 'bg-blue-600 text-white' : isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {f === 'ALL' ? 'All' : f.charAt(0) + f.slice(1).toLowerCase()}
            </button>
          ))}
          <button type="button" onClick={() => load()} className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'}`} title="Refresh">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {message.text && (
        <div className={`flex items-center gap-2 p-3 rounded-xl border text-xs font-semibold ${
          message.isError ? 'bg-rose-500/10 border-rose-500/30 text-rose-500' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600'
        }`}>
          {message.isError ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      {!loading && shown.length === 0 && (
        <p className={`text-sm ${muted}`}>{filter === 'PENDING' ? 'No pending retake requests.' : 'No requests.'}</p>
      )}

      <div className="space-y-2.5">
        {shown.map((r) => (
          <div key={r.id} className={`p-3.5 rounded-xl border ${isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50/60'}`}>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <span className="font-bold">{r.studentName}</span>
                  <span className={`font-mono text-[11px] ${muted}`}>{r.studentId}</span>
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-black ${STATUS_STYLES[r.status] || ''}`}>{r.status}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${r.reasonType === 'MISSED' ? 'bg-purple-500/15 text-purple-500' : 'bg-blue-500/15 text-blue-500'}`}>
                    {r.reasonType === 'MISSED' ? 'Missed quiz' : 'Retake'}
                  </span>
                </div>
                <div className="text-xs">
                  Quiz: <strong>{r.quizTitle}</strong>
                  <span className={`ml-2 ${muted}`}>{r.requestedAt ? new Date(r.requestedAt).toLocaleString() : ''}</span>
                </div>
                {r.reason && <div className={`text-xs italic ${muted}`}>"{r.reason}"</div>}
                {r.status !== 'PENDING' && (
                  <div className={`text-[11px] ${muted}`}>
                    {r.status === 'APPROVED' ? 'Approved' : 'Rejected'} by {r.decidedBy || 'admin'}
                    {r.decidedAt ? ` on ${new Date(r.decidedAt).toLocaleString()}` : ''}
                    {r.adminNote ? ` — "${r.adminNote}"` : ''}
                  </div>
                )}
              </div>
              {r.status === 'PENDING' && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <input
                    type="text"
                    placeholder="Note to student (optional)"
                    value={notes[r.id] || ''}
                    onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs w-48 ${input}`}
                  />
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => decide(r, true)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => decide(r, false)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600/15 hover:bg-rose-600/25 text-rose-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

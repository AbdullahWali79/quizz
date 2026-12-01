import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  PlusCircle,
  Play,
  Square,
  Trash2,
  Pencil,
  Save,
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Users,
  Clock,
  ListChecks,
} from 'lucide-react';
import {
  apiAdminListQuizzes,
  apiAdminCreateQuiz,
  apiAdminUpdateQuiz,
  apiAdminStartQuiz,
  apiAdminStopQuiz,
  apiAdminDeleteQuiz,
  apiGetCompetition,
  apiGetQuestions,
} from '../../utils/api';

// <input type="datetime-local"> works in the browser's local time (PKT for the admins)
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (value) => (value ? new Date(value).toISOString() : null);
const formatWhen = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

const STATE_STYLES = {
  LIVE: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/40',
  UPCOMING: 'bg-amber-500/15 text-amber-600 border-amber-500/40',
  ENDED: 'bg-slate-500/15 text-slate-500 border-slate-500/30',
};

export default function QuizzesManager({ isDark = true }) {
  const [quizzes, setQuizzes] = useState([]);
  const [subjectsCatalog, setSubjectsCatalog] = useState([]);
  const [questionBank, setQuestionBank] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState({ text: '', isError: false });

  const [form, setForm] = useState({
    title: '',
    subject: 'all',
    questionSet: 'all',
    difficulty: 'All',
    questionCount: 14,
    startNow: false,
    startAt: '',
    endAt: '',
    timePerQuestionSeconds: 15,
  });
  const [creating, setCreating] = useState(false);
  const [breakdown, setBreakdown] = useState(null);

  const [editing, setEditing] = useState(null); // { id, title, startAt, endAt }

  const card = isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900 shadow-sm';
  const input = isDark
    ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400';
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';

  const flash = (text, isError = false) => {
    setMessage({ text, isError });
    setTimeout(() => setMessage((m) => (m.text === text ? { text: '', isError: false } : m)), 5000);
  };

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const [res, comp, qList] = await Promise.all([
      apiAdminListQuizzes(),
      apiGetCompetition().catch(() => null),
      apiGetQuestions().catch(() => []),
    ]);
    if (res.success) setQuizzes(res.quizzes || []);
    else if (!quiet) flash(res.error || 'Could not load quizzes.', true);
    if (comp && Array.isArray(comp.subjects)) setSubjectsCatalog(comp.subjects);
    if (Array.isArray(qList)) setQuestionBank(qList);
    setLoading(false);
  };

  useEffect(() => {
    load();
    const timer = setInterval(() => load(true), 15000);
    return () => clearInterval(timer);
  }, []);

  const subjectOptions = useMemo(() => {
    const map = new Map();
    (subjectsCatalog || []).forEach((s) => {
      if (s?.name) map.set(s.name.trim().toLowerCase(), s.name.trim());
    });
    (questionBank || []).forEach((q) => {
      const name = String(q?.subjectName || q?.subject || '').trim();
      if (name && !map.has(name.toLowerCase())) map.set(name.toLowerCase(), name);
    });
    return Array.from(map.values());
  }, [subjectsCatalog, questionBank]);

  const setTopicOptions = useMemo(() => {
    const sets = new Set();
    (questionBank || []).forEach((q) => {
      const qSubj = String(q?.subjectName || q?.subject || '').trim();
      if (form.subject !== 'all' && qSubj.toLowerCase() !== form.subject.toLowerCase()) return;
      const tag = String(q?.questionSet || q?.topic || '').trim();
      if (tag) sets.add(tag);
    });
    return Array.from(sets);
  }, [questionBank, form.subject]);

  const matchingQuestionsCount = useMemo(() => {
    return (questionBank || []).filter((q) => {
      if (!q || q.isActive === false) return false;
      const qSubj = String(q.subjectName || q.subject || '').trim();
      const qSet = String(q.questionSet || q.topic || '').trim();
      const qDiff = String(q.difficulty || 'Moderate').trim().toLowerCase();
      if (form.subject !== 'all' && qSubj.toLowerCase() !== form.subject.toLowerCase()) return false;
      if (form.questionSet !== 'all' && qSet.toLowerCase() !== form.questionSet.toLowerCase()) return false;
      if (form.difficulty !== 'All') {
        if (form.difficulty === 'Advance') {
          if (qDiff !== 'advance' && qDiff !== 'advanced' && qDiff !== 'hard') return false;
        } else if (form.difficulty === 'Moderate') {
          if (qDiff !== 'moderate' && qDiff !== 'medium' && qDiff !== 'intermediate') return false;
        } else if (qDiff !== form.difficulty.toLowerCase()) {
          return false;
        }
      }
      return true;
    }).length;
  }, [questionBank, form.subject, form.questionSet, form.difficulty]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setBreakdown(null);
    if (!form.startNow && !form.startAt) {
      flash('Choose a start date & time, or tick "Start immediately".', true);
      return;
    }
    setCreating(true);
    const startIso = form.startNow ? new Date().toISOString() : fromLocalInput(form.startAt);
    const res = await apiAdminCreateQuiz({
      title: form.title,
      subject: form.subject,
      questionSet: form.questionSet,
      difficulty: form.difficulty,
      questionCount: Number(form.questionCount),
      startAt: startIso,
      endAt: fromLocalInput(form.endAt),
      timePerQuestionSeconds: Number(form.timePerQuestionSeconds),
    });
    setCreating(false);
    if (res.success) {
      flash(`"${res.quiz?.title}" created. ${form.startNow ? 'It is live now.' : 'Students will be able to join when it starts.'}`);
      setForm((f) => ({ ...f, title: '', startAt: '', endAt: '', startNow: false }));
      load(true);
    } else {
      flash(res.error || 'Failed to create quiz.', true);
      if (res.subjectBreakdown) setBreakdown(res.subjectBreakdown);
    }
  };

  const runAction = async (id, fn, okText) => {
    setBusyId(id);
    const res = await fn();
    setBusyId(null);
    if (res.success) {
      flash(okText);
      load(true);
    } else {
      flash(res.error || 'Action failed.', true);
    }
  };

  const handleDelete = (quiz) => {
    if (!window.confirm(`Delete "${quiz.title}"? Students will no longer see it. Their past attempts and results are kept.`)) return;
    runAction(quiz.id, () => apiAdminDeleteQuiz(quiz.id), 'Quiz deleted.');
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    await runAction(
      editing.id,
      () => apiAdminUpdateQuiz(editing.id, {
        title: editing.title,
        startAt: fromLocalInput(editing.startAt),
        endAt: fromLocalInput(editing.endAt),
      }),
      'Quiz updated.'
    );
    setEditing(null);
  };

  const counts = {
    LIVE: quizzes.filter((q) => q.state === 'LIVE').length,
    UPCOMING: quizzes.filter((q) => q.state === 'UPCOMING').length,
    ENDED: quizzes.filter((q) => q.state === 'ENDED').length,
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className={`pb-3 border-b ${isDark ? 'border-slate-800/80' : 'border-slate-200'}`}>
        <h1 className={`text-xl sm:text-2xl font-heading font-black flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
          <CalendarClock className="w-6 h-6 text-blue-500" />
          <span>Quizzes</span>
        </h1>
        <p className={`text-xs sm:text-sm mt-1 ${muted}`}>
          Create as many quizzes as you need. Every approved student sees all quizzes, can take each one once while it is live,
          and needs your approval (Retake Permissions tab) to retake a quiz or take one they missed.
        </p>
        <div className="flex flex-wrap gap-2 mt-3 text-[11px] font-bold">
          <span className={`px-2.5 py-1 rounded-full border ${STATE_STYLES.LIVE}`}>{counts.LIVE} Live</span>
          <span className={`px-2.5 py-1 rounded-full border ${STATE_STYLES.UPCOMING}`}>{counts.UPCOMING} Upcoming</span>
          <span className={`px-2.5 py-1 rounded-full border ${STATE_STYLES.ENDED}`}>{counts.ENDED} Ended</span>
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

      {/* Create quiz */}
      <form onSubmit={handleCreate} className={`p-5 rounded-2xl border space-y-4 ${card}`}>
        <h2 className="font-heading font-bold text-sm flex items-center gap-2">
          <PlusCircle className="w-4 h-4 text-blue-500" />
          <span>Create New Quiz</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="sm:col-span-2 space-y-1">
            <span className={`text-[11px] font-bold uppercase ${muted}`}>Title</span>
            <input
              type="text"
              required
              maxLength={150}
              placeholder="e.g. Web Security - Set 1 (2026-12-01)"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={`w-full px-3 py-2.5 rounded-xl border text-sm ${input}`}
            />
          </label>
          <label className="space-y-1">
            <span className={`text-[11px] font-bold uppercase ${muted}`}>Questions (Avail: {matchingQuestionsCount})</span>
            <input
              type="number"
              min={1}
              max={200}
              required
              value={form.questionCount}
              onChange={(e) => setForm({ ...form, questionCount: e.target.value })}
              className={`w-full px-3 py-2.5 rounded-xl border text-sm ${input}`}
            />
          </label>
          <label className="space-y-1">
            <span className={`text-[11px] font-bold uppercase ${muted}`}>Seconds / question</span>
            <input
              type="number"
              min={5}
              max={300}
              value={form.timePerQuestionSeconds}
              onChange={(e) => setForm({ ...form, timePerQuestionSeconds: e.target.value })}
              className={`w-full px-3 py-2.5 rounded-xl border text-sm ${input}`}
            />
          </label>
          <label className="space-y-1">
            <span className={`text-[11px] font-bold uppercase ${muted}`}>Subject Scope</span>
            <select
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value, questionSet: 'all' })}
              className={`w-full px-3 py-2.5 rounded-xl border text-sm ${input}`}
            >
              <option value="all">All Active Subjects (Balanced)</option>
              {subjectOptions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className={`text-[11px] font-bold uppercase ${muted}`}>Set / Topic / Date</span>
            <select
              value={form.questionSet}
              onChange={(e) => setForm({ ...form, questionSet: e.target.value })}
              className={`w-full px-3 py-2.5 rounded-xl border text-sm ${input}`}
            >
              <option value="all">All Sets / Topics</option>
              {setTopicOptions.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className={`text-[11px] font-bold uppercase ${muted}`}>Difficulty Level</span>
            <select
              value={form.difficulty}
              onChange={(e) => setForm({ ...form, difficulty: e.target.value })}
              className={`w-full px-3 py-2.5 rounded-xl border text-sm ${input}`}
            >
              <option value="All">All Levels (Mixed)</option>
              <option value="Easy">Easy Only</option>
              <option value="Moderate">Moderate Only</option>
              <option value="Advance">Advance / Hard Only</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className={`text-[11px] font-bold uppercase ${muted}`}>Starts at</span>
            <input
              type="datetime-local"
              disabled={form.startNow}
              value={form.startAt}
              onChange={(e) => setForm({ ...form, startAt: e.target.value })}
              className={`w-full px-3 py-2.5 rounded-xl border text-sm ${input} ${form.startNow ? 'opacity-50' : ''}`}
            />
          </label>
          <label className="space-y-1">
            <span className={`text-[11px] font-bold uppercase ${muted}`}>Ends at (optional)</span>
            <input
              type="datetime-local"
              value={form.endAt}
              onChange={(e) => setForm({ ...form, endAt: e.target.value })}
              className={`w-full px-3 py-2.5 rounded-xl border text-sm ${input}`}
            />
          </label>
          <label className="sm:col-span-2 flex items-center gap-2 text-sm cursor-pointer self-end pb-2.5">
            <input
              type="checkbox"
              checked={form.startNow}
              onChange={(e) => setForm({ ...form, startNow: e.target.checked })}
              className="w-4 h-4 accent-blue-600"
            />
            <span>Start immediately</span>
          </label>
        </div>
        <p className={`text-[11px] ${muted}`}>
          Questions are picked from the question bank, spread evenly across your active subjects. Without an end time the quiz stays live until you stop it.
        </p>
        {breakdown && (
          <div className={`p-3 rounded-xl border text-xs ${isDark ? 'border-rose-500/30 bg-rose-500/5' : 'border-rose-200 bg-rose-50'}`}>
            <div className="font-bold mb-1.5">Questions available per subject:</div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(breakdown).map(([k, v]) => (
                <span
                  key={k}
                  className={`px-2 py-0.5 rounded-lg border font-mono text-[11px] ${
                    v && typeof v === 'object' && v.hasEnough === false
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-500 font-bold'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                  }`}
                >
                  {v && typeof v === 'object' ? `${v.name || k}: ${v.available} avail / ${v.required} req` : `${k}: ${v}`}
                </span>
              ))}
            </div>
          </div>
        )}
        <button
          type="submit"
          disabled={creating}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-heading font-bold text-sm flex items-center gap-2 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          <span>{creating ? 'Creating…' : 'Create Quiz'}</span>
        </button>
      </form>

      {/* Quiz list */}
      <div className={`p-5 rounded-2xl border space-y-4 ${card}`}>
        <div className="flex items-center justify-between">
          <h2 className="font-heading font-bold text-sm flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-blue-500" />
            <span>All Quizzes ({quizzes.length})</span>
          </h2>
          <button
            type="button"
            onClick={() => load()}
            className={`p-2 rounded-lg cursor-pointer ${isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'}`}
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {!loading && quizzes.length === 0 && <p className={`text-sm ${muted}`}>No quizzes yet. Create the first one above.</p>}

        <div className="space-y-3">
          {quizzes.map((quiz) => {
            const isEditing = editing?.id === quiz.id;
            const busy = busyId === quiz.id;
            return (
              <div key={quiz.id} className={`p-4 rounded-xl border space-y-3 ${isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50/60'}`}>
                {!isEditing ? (
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-heading font-bold text-sm">{quiz.title}</span>
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-black ${STATE_STYLES[quiz.state] || ''}`}>
                          {quiz.state}
                        </span>
                        {quiz.subjectFilter && quiz.subjectFilter !== 'All Subjects' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                            {quiz.subjectFilter}
                          </span>
                        )}
                        {quiz.questionSet && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-400 border border-purple-500/30">
                            {quiz.questionSet}
                          </span>
                        )}
                        {quiz.difficultyFilter && quiz.difficultyFilter !== 'All Levels' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                            {quiz.difficultyFilter}
                          </span>
                        )}
                        {quiz.stats?.pendingRetakeRequests > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-500/15 text-blue-500 border border-blue-500/40">
                            {quiz.stats.pendingRetakeRequests} retake request(s)
                          </span>
                        )}
                      </div>
                      <div className={`text-xs flex flex-wrap gap-x-4 gap-y-1 ${muted}`}>
                        <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> Start: {formatWhen(quiz.startAt)}</span>
                        <span>End: {quiz.endAt ? formatWhen(quiz.endAt) : 'until stopped'}</span>
                        <span>{quiz.questionCount} questions • {quiz.timePerQuestionSeconds}s each</span>
                        <span className="flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          {quiz.stats?.studentsFinished || 0} finished
                          {quiz.stats?.studentsInProgress ? ` • ${quiz.stats.studentsInProgress} taking it now` : ''}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {quiz.state !== 'LIVE' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => runAction(quiz.id, () => apiAdminStartQuiz(quiz.id), `"${quiz.title}" is live now.`)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" /> {quiz.state === 'ENDED' ? 'Re-open' : 'Start now'}
                        </button>
                      )}
                      {quiz.state === 'LIVE' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm(`Stop "${quiz.title}" now? Students still taking it will not be able to submit more answers.`)) {
                              runAction(quiz.id, () => apiAdminStopQuiz(quiz.id), `"${quiz.title}" stopped.`);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5" /> Stop
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditing({ id: quiz.id, title: quiz.title, startAt: toLocalInput(quiz.startAt), endAt: toLocalInput(quiz.endAt) })}
                        className="px-3 py-1.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(quiz)}
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 cursor-pointer"
                        title="Delete quiz"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={editing.title}
                        onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                        className={`px-3 py-2 rounded-xl border text-sm ${input}`}
                        placeholder="Title"
                      />
                      <input
                        type="datetime-local"
                        value={editing.startAt}
                        onChange={(e) => setEditing({ ...editing, startAt: e.target.value })}
                        className={`px-3 py-2 rounded-xl border text-sm ${input}`}
                        title="Starts at"
                      />
                      <input
                        type="datetime-local"
                        value={editing.endAt}
                        onChange={(e) => setEditing({ ...editing, endAt: e.target.value })}
                        className={`px-3 py-2 rounded-xl border text-sm ${input}`}
                        title="Ends at (empty = until stopped)"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleSaveEdit}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700'}`}
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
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

import React, { useEffect, useState } from 'react';
import { Sparkles, X, Download, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { apiAdminGenerateAiQuestions } from '../../utils/api';
import { downloadGeneratedQuestionsExcel } from '../../utils/storage';

export default function AiGenerateModal({
  isOpen,
  onClose,
  isDark = true,
  initialSubject = '',
  initialTopics = [],
  initialDifficulty = 'Moderate',
  initialCount = 10,
  quizId = '',
  quizTitle = '',
  subjects = [],
}) {
  const [subject, setSubject] = useState(initialSubject || 'Computer Science');
  const [topicsText, setTopicsText] = useState(Array.isArray(initialTopics) ? initialTopics.join(', ') : (initialTopics || ''));
  const [difficulty, setDifficulty] = useState(initialDifficulty || 'Moderate');
  const [count, setCount] = useState(Math.min(50, Math.max(1, Number(initialCount) || 10)));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setSubject(initialSubject && initialSubject !== 'All Subjects' ? initialSubject : (subjects?.[0]?.name || 'Computer Science'));
    setTopicsText(Array.isArray(initialTopics) ? initialTopics.join(', ') : (initialTopics || ''));
    const normDiff = initialDifficulty && initialDifficulty !== 'All Levels' && initialDifficulty !== 'All' ? initialDifficulty : 'Moderate';
    setDifficulty(normDiff);
    setCount(Math.min(50, Math.max(1, Number(initialCount) || 10)));
    setError('');
    setResult(null);
  }, [isOpen, initialSubject, initialDifficulty, initialCount, quizId]);

  if (!isOpen) return null;

  const card = isDark ? 'bg-[#0b1020] border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900';
  const input = isDark ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400';
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const topics = topicsText.split(',').map((t) => t.trim()).filter(Boolean);
    const res = await apiAdminGenerateAiQuestions({
      subject: subject.trim() || 'Computer Science',
      topics,
      difficulty,
      count: Number(count),
      quizId: quizId || undefined,
    });
    setLoading(false);
    if (res && res.success) {
      setResult(res);
    } else {
      setError(res?.error || 'Failed to generate questions.');
    }
  };

  const handleDownload = () => {
    if (!result?.questions?.length) return;
    downloadGeneratedQuestionsExcel(result.questions, {
      title: quizTitle || subject,
      quizId,
      subject,
    });
  };

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div className={`w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl border p-5 sm:p-6 shadow-2xl space-y-4 ${card}`}>
        <div className={`flex items-center justify-between pb-3 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-600/20 text-purple-400 border border-purple-500/30 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-black text-base">Generate Questions with AI (Offline Excel Review)</h3>
              <p className={`text-xs ${muted}`}>
                Generated questions are NOT saved on the server. Download as Excel, review locally, then import at start time.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleGenerate} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <label className="space-y-1">
            <span className={`text-[11px] font-bold uppercase ${muted}`}>Subject</span>
            <input
              type="text"
              list="ai-subject-list"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              className={`w-full px-3 py-2 rounded-xl border text-xs ${input}`}
            />
            <datalist id="ai-subject-list">
              {(subjects || []).map((s) => (
                <option key={s.id || s.name} value={s.name} />
              ))}
            </datalist>
          </label>

          <label className="sm:col-span-2 space-y-1">
            <span className={`text-[11px] font-bold uppercase ${muted}`}>Topics (comma-separated)</span>
            <input
              type="text"
              value={topicsText}
              onChange={(e) => setTopicsText(e.target.value)}
              placeholder="e.g. SQL Injection, XSS, CSRF"
              className={`w-full px-3 py-2 rounded-xl border text-xs ${input}`}
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className={`text-[11px] font-bold uppercase ${muted}`}>Difficulty</span>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className={`w-full px-2.5 py-2 rounded-xl border text-xs ${input}`}
              >
                <option value="Easy">Easy</option>
                <option value="Moderate">Moderate</option>
                <option value="Advance">Advance</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className={`text-[11px] font-bold uppercase ${muted}`}>Count (1-50)</span>
              <input
                type="number"
                min={1}
                max={50}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                required
                className={`w-full px-2.5 py-2 rounded-xl border text-xs ${input}`}
              />
            </label>
          </div>

          <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className={`text-[11px] ${muted}`}>
              Includes an automatic verification pass to flag uncertain answers as <strong>CHECK ANSWER</strong>.
            </span>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-heading font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{loading ? 'Generating & Verifying...' : 'Generate Questions'}</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && Array.isArray(result.questions) && (
          <div className="space-y-3">
            <div className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              <div className="text-xs flex flex-wrap items-center gap-3">
                <span className="font-bold text-emerald-500">
                  Generated {result.questions.length} question(s)
                </span>
                {result.needsReviewCount > 0 && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/30 font-bold">
                    {result.needsReviewCount} marked CHECK ANSWER
                  </span>
                )}
                <span className={muted}>Daily quota left: {result.remainingToday}</span>
              </div>

              <button
                type="button"
                onClick={handleDownload}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download as Excel (template format)</span>
              </button>
            </div>

            <div className={`rounded-xl border overflow-x-auto ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className={`border-b ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-400' : 'border-slate-200 bg-slate-100 text-slate-600'}`}>
                    <th className="p-2.5">#</th>
                    <th className="p-2.5">Question & Options</th>
                    <th className="p-2.5">Topic</th>
                    <th className="p-2.5">Answer</th>
                    <th className="p-2.5">Review</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                  {result.questions.map((q, idx) => (
                    <tr
                      key={idx}
                      className={q.needsReview ? (isDark ? 'bg-amber-950/25' : 'bg-amber-50') : ''}
                    >
                      <td className="p-2.5 font-mono font-bold align-top">{idx + 1}</td>
                      <td className="p-2.5 space-y-1">
                        <div className="font-semibold">{q.question}</div>
                        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] ${muted}`}>
                          {(q.options || []).map((opt, oIdx) => (
                            <span key={oIdx} className={oIdx === q.correctIndex ? 'text-emerald-500 font-bold' : ''}>
                              {['A', 'B', 'C', 'D'][oIdx]}. {opt}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="p-2.5 align-top">{q.topic || '—'}</td>
                      <td className="p-2.5 font-mono font-bold align-top text-emerald-500">
                        {['A', 'B', 'C', 'D'][q.correctIndex] || 'A'}
                      </td>
                      <td className="p-2.5 align-top whitespace-nowrap">
                        {q.needsReview ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-500 border border-amber-500/40 font-mono font-bold text-[10px]">
                            <AlertTriangle className="w-3 h-3" />
                            CHECK ANSWER
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Verified
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

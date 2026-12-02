import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiStudentResetPassword, apiUnifiedLogin } from '../utils/api';

export default function UnifiedLoginModal({
  isOpen,
  onClose,
  onLoginSuccess,
  onOpenRegister,
  currentTheme = 'dark',
}) {
  const [mode, setMode] = useState('login'); // 'login' | 'forgot'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slowNetworkHint, setSlowNetworkHint] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading) {
      setSlowNetworkHint(false);
      return;
    }
    const timer = setTimeout(() => setSlowNetworkHint(true), 4000);
    return () => clearTimeout(timer);
  }, [loading]);

  // Student Forgot Password states
  const [resetId, setResetId] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetPass, setResetPass] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState({ text: '', isError: false });

  if (!isOpen) return null;

  const isDark = currentTheme === 'dark';

  const handleClose = () => {
    setError('');
    setMode('login');
    setResetMessage({ text: '', isError: false });
    onClose && onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const cleanIdent = identifier.trim();
    if (!cleanIdent) {
      setError('Please enter your Email or Student Registration ID.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiUnifiedLogin(cleanIdent, password);
      if (res && res.success) {
        setIdentifier('');
        setPassword('');
        setError('');
        onLoginSuccess && onLoginSuccess(res.accountType, res.user);
      } else {
        setError((res && res.error) || 'Invalid email or password.');
      }
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetMessage({ text: '', isError: false });
    if (!resetId.trim() || !resetEmail.trim() || !resetPass.trim()) {
      setResetMessage({ text: 'All fields are required.', isError: true });
      return;
    }
    if (resetPass.length < 6) {
      setResetMessage({ text: 'New password must be at least 6 characters.', isError: true });
      return;
    }

    setResetLoading(true);
    try {
      const res = await apiStudentResetPassword(resetId.trim(), resetEmail.trim(), resetPass.trim());
      if (!res.success) {
        setResetMessage({ text: res.error || 'Password reset failed.', isError: true });
      } else {
        setResetMessage({ text: 'Password updated! You can now sign in with your email and new password.', isError: false });
        setResetId('');
        setResetEmail('');
        setResetPass('');
      }
    } catch (err) {
      setResetMessage({ text: err?.message || 'Password reset failed.', isError: true });
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-fadeIn">
      <div
        className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden transition-colors ${
          isDark
            ? 'bg-[#0b1528] border-[#22365e] text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Top Accent Header */}
        <div
          className={`px-6 py-5 border-b flex items-center justify-between ${
            isDark ? 'bg-[#0f1d36] border-[#22365e]' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <img
              src="/images/comsats-logo.jpg"
              alt="COMSATS University Islamabad Logo"
              className="w-10 h-10 rounded-full object-cover bg-white p-0.5 border border-slate-200 shadow-sm shrink-0"
            />
            <div>
              <h2 className={`font-heading font-black text-lg leading-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {mode === 'login' ? 'Sign In' : 'Reset Student Password'}
              </h2>
              <p className={`text-[11px] font-medium ${isDark ? 'text-slate-300' : 'text-slate-500'}`}>
                Battle of Brains 2026 • Unified Portal
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              isDark ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
            }`}
            aria-label="Close Login"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          {mode === 'login' ? (
            <>
              <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                Students, Sub-Admins, and Administrators sign in here with your email (or Student ID) and password.
              </p>

              {error && (
                <div
                  className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
                    isDark
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className={`block text-xs font-bold mb-1.5 ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                    Email or Student ID
                  </label>
                  <div className="relative">
                    <Mail className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-400'}`} />
                    <input
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="e.g. name@gmail.com or SP24-BSE-043"
                      autoComplete="username"
                      className={`w-full pl-10 pr-4 py-3 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 transition-all ${
                        isDark
                          ? 'bg-[#091224] border-[#294473] text-white placeholder-slate-500 focus:border-blue-500 focus:ring-blue-500/20'
                          : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-600 focus:ring-blue-500/15'
                      }`}
                      required
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className={`block text-xs font-bold ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setMode('forgot');
                      }}
                      className="text-xs font-semibold text-blue-500 hover:text-blue-400 cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-400'}`} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className={`w-full pl-10 pr-11 py-3 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 transition-all ${
                        isDark
                          ? 'bg-[#091224] border-[#294473] text-white placeholder-slate-500 focus:border-blue-500 focus:ring-blue-500/20'
                          : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-600 focus:ring-blue-500/15'
                      }`}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className={`absolute right-3 top-1/2 -translate-y-1/2 p-1 cursor-pointer ${
                        isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'
                      }`}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 px-4 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white font-heading font-bold text-sm shadow-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{loading ? (slowNetworkHint ? 'Slow internet — Signing In, please wait...' : 'Signing In...') : 'Login'}</span>
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>

              <div className={`pt-4 border-t text-center text-xs ${isDark ? 'border-[#22365e] text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                New participant?{' '}
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onOpenRegister && onOpenRegister();
                  }}
                  className="text-blue-500 font-bold hover:underline cursor-pointer"
                >
                  Register Now
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={handleResetPassword} className="space-y-3.5">
              {resetMessage.text && (
                <div
                  className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
                    resetMessage.isError
                      ? isDark
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                        : 'bg-rose-50 border-rose-200 text-rose-700'
                      : isDark
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  }`}
                >
                  {resetMessage.isError ? (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{resetMessage.text}</span>
                </div>
              )}

              <div>
                <label className={`block text-xs font-bold mb-1 ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                  Student Registration ID
                </label>
                <input
                  type="text"
                  value={resetId}
                  onChange={(e) => setResetId(e.target.value)}
                  placeholder="e.g. SP24-BSE-043"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${
                    isDark ? 'bg-[#091224] border-[#294473] text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div>
                <label className={`block text-xs font-bold mb-1 ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                  Registered Email
                </label>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="e.g. student@gmail.com"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${
                    isDark ? 'bg-[#091224] border-[#294473] text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div>
                <label className={`block text-xs font-bold mb-1 ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                  New Password (min 6 characters)
                </label>
                <input
                  type="password"
                  value={resetPass}
                  onChange={(e) => setResetPass(e.target.value)}
                  placeholder="Enter new password"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${
                    isDark ? 'bg-[#091224] border-[#294473] text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setResetMessage({ text: '', isError: false });
                    setMode('login');
                  }}
                  className={`w-1/2 py-2.5 rounded-xl text-xs font-bold cursor-pointer ${
                    isDark ? 'bg-slate-800 text-slate-200 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Back to Login
                </button>
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="w-1/2 py-2.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {resetLoading ? 'Saving...' : 'Save Password'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

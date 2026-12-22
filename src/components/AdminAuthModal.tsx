import { useState } from 'react';
import { X, ShieldCheck, Loader2 } from 'lucide-react';
import type { AdminBootstrapStatus, Language } from '../shared/tvTypes.ts';
import type { TvTranslations } from '../tv/i18n.ts';

interface AdminAuthModalProps {
  t: TvTranslations;
  language: Language;
  status: AdminBootstrapStatus;
  onClose: () => void;
  onLogin: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onSetup: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
}

export function AdminAuthModal({
  t,
  language,
  status,
  onClose,
  onLogin,
  onSetup,
}: AdminAuthModalProps) {
  const isSetup = !status.configured;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isSetup) {
      if (password !== confirmPassword) {
        setError(t.passwordsMismatch);
        return;
      }
      setBusy(true);
      const res = await onSetup(username.trim(), password);
      setBusy(false);
      if (!res.ok) setError(res.error || t.invalidCredentials);
    } else {
      setBusy(true);
      const res = await onLogin(username.trim(), password);
      setBusy(false);
      if (!res.ok) setError(t.invalidCredentials);
    }
  };

  return (
    <div
      dir={language === 'ckb' ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#131A22] border border-white/12 rounded-2xl p-6 md:p-7 space-y-5 animate-fade-in-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#D99B26] shrink-0" />
            <h2 className="font-display text-xl font-bold text-white">
              {isSetup ? t.adminSetupTitle : t.adminLoginTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-md border border-white/12 flex items-center justify-center text-[#94A3B8] hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isSetup && (
          <p className="text-sm text-[#94A3B8] leading-relaxed">{t.adminSetupDesc}</p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="adm-user" className="block text-xs font-medium text-[#CBD5E1]">
              {t.usernameLabel}
            </label>
            <input
              id="adm-user"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="..."
              dir="ltr"
              className="w-full h-11 px-3.5 rounded-lg bg-[#0B0F14] border border-white/14 focus:border-[#D99B26] focus:outline-none text-sm text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="adm-pass" className="block text-xs font-medium text-[#CBD5E1]">
              {t.passwordLabel}
            </label>
            <input
              id="adm-pass"
              type="password"
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              required
              minLength={isSetup ? 6 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              dir="ltr"
              className="w-full h-11 px-3.5 rounded-lg bg-[#0B0F14] border border-white/14 focus:border-[#D99B26] focus:outline-none text-sm text-white"
            />
          </div>

          {isSetup && (
            <div className="space-y-1.5">
              <label htmlFor="adm-pass2" className="block text-xs font-medium text-[#CBD5E1]">
                {t.confirmPasswordLabel}
              </label>
              <input
                id="adm-pass2"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                dir="ltr"
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B0F14] border border-white/14 focus:border-[#D99B26] focus:outline-none text-sm text-white"
              />
            </div>
          )}

          {error && <div className="text-sm text-[#FCA5A5]">{error}</div>}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] disabled:opacity-50 text-[#0B0F14] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isSetup ? t.claimAdminBtn : t.signInBtn}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

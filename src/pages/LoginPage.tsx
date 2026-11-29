import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Lock, Phone, LogIn } from 'lucide-react';
import { normalizeIraqiPhone, toLatinDigits } from '../lib/phone';
import { probeSupabase, supabaseConfig } from '../lib/supabase';
import { rawErrorText } from '../lib/errors';
import { useAuth } from '../contexts/AuthContext';
import { Spinner } from '../components/ui';

export default function LoginPage() {
  const { session, profile, loading, signIn, notice, clearNotice } = useAuth();
  const location = useLocation();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // تفاصيل تشخيص تظهر عند فشل الاتصال بالخادم (بدون كشف المفتاح)
  const [diag, setDiag] = useState<{ raw: string; probe: string | null } | null>(null);

  if (!loading && session && profile) {
    const from = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={from === '/login' ? '/' : from} replace />;
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDiag(null);
    clearNotice();
    const p = normalizeIraqiPhone(phone);
    if (!p.ok) {
      setError(p.error);
      return;
    }
    if (!password) {
      setError('أدخل كلمة السر');
      return;
    }
    setBusy(true);
    try {
      await signIn(phone, password);
    } catch (err) {
      const message = (err as Error).message;
      setError(message);
      // أخطاء رقم الهاتف/كلمة السر لا تحتاج تشخيصاً؛ أخطاء الخادم والاتصال نعم
      const raw = (err as { raw?: string }).raw ?? rawErrorText(err);
      if (!/Invalid login credentials|User is banned/.test(raw) && (err as { raw?: string }).raw !== undefined) {
        setDiag({ raw, probe: null });
        probeSupabase().then((probe) => setDiag((d) => (d ? { ...d, probe } : d)));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10 safe-top">
      <div className="w-full max-w-sm animate-fade-up">
        <div className="mb-8 text-center">
          <img src="/favicon.svg" alt="" className="mx-auto mb-4 h-24 w-24 rounded-[1.75rem] shadow-glow" />
          <h1 className="text-gradient text-3xl font-extrabold leading-snug">إجمالي حسابات المطاعم</h1>
          <p className="mt-2 text-muted">سجّل الدخول للمتابعة</p>
        </div>

        <form onSubmit={submit} className="card shine space-y-4 !p-6" noValidate>
          {notice && <div className="rounded-2xl border border-accent/40 bg-accent/10 p-3 text-sm">{notice}</div>}

          <div>
            <label htmlFor="phone" className="field-label">
              رقم الهاتف
            </label>
            <div className="relative">
              <Phone className="icon pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="phone"
                type="tel"
                inputMode="tel"
                dir="ltr"
                className="input num pr-12 text-left text-lg tracking-wide"
                placeholder="07XX XXX XXXX"
                autoComplete="username"
                autoCorrect="off"
                spellCheck={false}
                maxLength={20}
                value={phone}
                onChange={(e) => setPhone(toLatinDigits(e.target.value))}
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="field-label">
              كلمة السر
            </label>
            <div className="relative">
              <Lock className="icon pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="password"
                type={show ? 'text' : 'password'}
                className="input pl-12 pr-12"
                dir="ltr"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-fg"
                aria-label={show ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
              >
                {show ? <EyeOff className="icon" /> : <Eye className="icon" />}
              </button>
            </div>
          </div>

          {error && <p className="rounded-2xl border border-loss/40 bg-loss/10 p-3 text-sm text-loss">{error}</p>}

          {diag && (
            <div className="rounded-2xl border border-line/15 bg-fg/5 p-3 text-xs leading-relaxed" aria-label="تفاصيل التشخيص">
              <p className="mb-1.5 font-bold text-muted">تفاصيل التشخيص (أرسلها للدعم إن استمرت المشكلة):</p>
              <dl className="space-y-1" dir="ltr" style={{ textAlign: 'left' }}>
                <div>
                  <dt className="inline text-muted">host: </dt>
                  <dd className="inline break-all font-mono">{supabaseConfig.host ?? '—'}</dd>
                </div>
                <div>
                  <dt className="inline text-muted">key: </dt>
                  <dd className="inline font-mono">
                    {supabaseConfig.keyPrefix || '—'}… ({supabaseConfig.keyType})
                  </dd>
                </div>
                <div>
                  <dt className="inline text-muted">error: </dt>
                  <dd className="inline break-all font-mono">{diag.raw}</dd>
                </div>
                <div>
                  <dt className="inline text-muted">probe: </dt>
                  <dd className="inline break-all font-mono">{diag.probe ?? '…'}</dd>
                </div>
              </dl>
              {supabaseConfig.problems.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 ps-5 text-loss">
                  {supabaseConfig.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <button type="submit" className="btn-primary w-full text-lg" disabled={busy}>
            {busy ? <Spinner /> : <LogIn className="icon" />}
            دخول
          </button>
        </form>
        <p className="mt-6 text-center text-xs text-muted">الحسابات يُنشئها المالك فقط</p>
      </div>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Lock, User, LogIn } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Spinner } from '../components/ui';

export default function LoginPage() {
  const { session, profile, loading, signIn, notice, clearNotice } = useAuth();
  const location = useLocation();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && session && profile) {
    const from = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={from === '/login' ? '/' : from} replace />;
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    clearNotice();
    if (!login.trim() || !password) {
      setError('أدخل اسم المستخدم وكلمة السر');
      return;
    }
    setBusy(true);
    try {
      await signIn(login, password);
    } catch (err) {
      setError((err as Error).message);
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
            <label htmlFor="login" className="field-label">
              اسم المستخدم أو البريد
            </label>
            <div className="relative">
              <User className="icon pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="login"
                className="input pr-12"
                dir="ltr"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={login}
                onChange={(e) => setLogin(e.target.value)}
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

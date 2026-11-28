import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Fingerprint, KeyRound, LogOut } from 'lucide-react';
import { useAuth } from './AuthContext';
import { supabase } from '../lib/supabase';
import { authenticateBiometric, biometricPossible, isBiometricEnabledFor } from '../lib/native/biometric';
import { isNative } from '../lib/native/platform';
import { Spinner } from '../components/ui';

/** بعد كم ثانية في الخلفية يُقفل التطبيق عند العودة */
const RELOCK_AFTER_MS = 30_000;

interface Ctx {
  /** البصمة مفعّلة للمستخدم الحالي على هذا الجهاز */
  biometricEnabled: boolean;
  lockNow: () => void;
  refreshBiometric: () => Promise<void>;
}

const AppLockContext = createContext<Ctx | null>(null);

export function AppLockProvider({ children }: { children: ReactNode }) {
  const { profile, restoredSession } = useAuth();
  const uid = profile?.id ?? null;
  const possible = biometricPossible();
  const [enabled, setEnabled] = useState<boolean | null>(possible ? null : false);
  const [locked, setLocked] = useState(false);
  const checkedFor = useRef<string | null>(null);

  const refreshBiometric = useCallback(async () => {
    setEnabled(await isBiometricEnabledFor(uid));
  }, [uid]);

  // عند فتح التطبيق بجلسة محفوظة: قفل إن كانت البصمة مفعّلة
  useEffect(() => {
    if (!possible) return;
    if (!uid) {
      setEnabled(false);
      setLocked(false);
      checkedFor.current = null;
      return;
    }
    if (checkedFor.current === uid) return;
    checkedFor.current = uid;
    isBiometricEnabledFor(uid).then((e) => {
      setEnabled(e);
      if (e && restoredSession) setLocked(true);
    });
  }, [uid, possible, restoredSession]);

  // قفل عند العودة من الخلفية بعد 30 ثانية أو أكثر
  useEffect(() => {
    if (!isNative || !possible) return;
    let hiddenAt = 0;
    let remove: (() => void) | undefined;
    import('@capacitor/app').then(({ App }) =>
      App.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) hiddenAt = Date.now();
        else if (hiddenAt && Date.now() - hiddenAt >= RELOCK_AFTER_MS) {
          hiddenAt = 0;
          isBiometricEnabledFor(uid).then((e) => e && setLocked(true));
        }
      }).then((h) => (remove = () => h.remove())),
    );
    return () => remove?.();
  }, [uid, possible]);

  const lockNow = useCallback(() => setLocked(true), []);
  const value = useMemo(() => ({ biometricEnabled: enabled === true, lockNow, refreshBiometric }), [enabled, lockNow, refreshBiometric]);

  // أثناء التحقق الأول من حالة البصمة نُخفي المحتوى حتى لا يظهر قبل القفل
  const checking = possible && !!uid && restoredSession && enabled === null;

  return (
    <AppLockContext.Provider value={value}>
      {children}
      {(locked || checking) && <LockScreen checking={checking} onUnlock={() => setLocked(false)} />}
    </AppLockContext.Provider>
  );
}

export function useAppLock() {
  const ctx = useContext(AppLockContext);
  if (!ctx) throw new Error('useAppLock outside provider');
  return ctx;
}

function LockScreen({ checking, onUnlock }: { checking: boolean; onUnlock: () => void }) {
  const { profile, session, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState('');
  const prompted = useRef(false);

  const tryBiometric = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    const r = await authenticateBiometric();
    setBusy(false);
    if (r === 'ok') onUnlock();
    else if (r === 'error') setMessage('تعذّر التحقق بالبصمة. حاول مجدداً أو استخدم كلمة السر.');
  }, [onUnlock]);

  // نطلب البصمة تلقائياً مرة واحدة عند ظهور الشاشة
  useEffect(() => {
    if (checking || prompted.current) return;
    prompted.current = true;
    tryBiometric();
  }, [checking, tryBiometric]);

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    const email = session?.user.email;
    if (!email || !password) return;
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setMessage('كلمة السر غير صحيحة');
    else {
      setPassword('');
      onUnlock();
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-bg px-4 safe-top" role="dialog" aria-modal aria-label="التطبيق مقفل">
      {checking ? (
        <Spinner className="icon-lg text-accent" />
      ) : (
        <div className="w-full max-w-sm animate-fade-up text-center">
          <img src="/favicon.svg" alt="" className="mx-auto mb-4 h-20 w-20 rounded-[1.5rem] shadow-glow" />
          <h1 className="text-gradient text-2xl font-extrabold">إجمالي حسابات المطاعم</h1>
          <p className="mt-1 text-muted">مرحباً {profile?.full_name}</p>

          <div className="card shine mt-6 space-y-4 !p-6">
            <button className="btn-primary w-full text-lg" onClick={tryBiometric} disabled={busy}>
              {busy && !showPassword ? <Spinner /> : <Fingerprint className="icon-lg" />}
              فتح بالبصمة أو قفل الهاتف
            </button>

            {message && <p className="rounded-2xl border border-loss/40 bg-loss/10 p-3 text-sm text-loss">{message}</p>}

            {showPassword ? (
              <form onSubmit={submitPassword} className="space-y-3 text-start">
                <label htmlFor="lock-password" className="field-label">
                  كلمة السر
                </label>
                <input
                  id="lock-password"
                  type="password"
                  dir="ltr"
                  className="input"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="btn-ghost w-full" disabled={busy || !password}>
                  {busy ? <Spinner /> : <KeyRound className="icon" />} فتح بكلمة السر
                </button>
              </form>
            ) : (
              <button className="btn-ghost w-full" onClick={() => setShowPassword(true)}>
                <KeyRound className="icon" /> استخدام كلمة السر
              </button>
            )}
          </div>

          <button className="mt-6 inline-flex items-center gap-2 text-sm text-muted hover:text-loss" onClick={() => signOut()}>
            <LogOut className="icon-sm" /> تسجيل الخروج
          </button>
        </div>
      )}
    </div>
  );
}

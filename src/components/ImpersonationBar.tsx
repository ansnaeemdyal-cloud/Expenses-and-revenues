import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, Undo2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { touchImpersonationRpc } from '../lib/api';
import { IMPERSONATION_EXPIRED_EVENT, IMPERSONATION_IDLE_MS } from '../lib/impersonation';
import { Spinner } from './ui';

const ROLE_NAMES = { admin: 'أدمن', owner: 'المالك', supervisor: 'مشرف', shop_user: 'مستخدم محل' } as const;
const TOUCH_EVERY_MS = 60 * 1000;
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'] as const;

/**
 * شريط تحذيري ثابت أثناء "الدخول كمستخدم" + إنهاء تلقائي بعد 30 دقيقة خمول.
 * المهلة مفروضة أيضاً في القاعدة (last_activity_at)، فهذا للعرض والرجوع السلس فقط.
 */
export function ImpersonationBar() {
  const { impersonation, profile, realProfile, stopImpersonation } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const lastActivity = useRef(Date.now());
  const lastTouch = useRef(Date.now());
  const ending = useRef(false);
  const barRef = useRef<HTMLDivElement>(null);

  // الهيدر الثابت للصفحات ينزل تحت الشريط
  useLayoutEffect(() => {
    const el = barRef.current;
    const root = document.documentElement;
    if (!el) {
      root.style.removeProperty('--imp-offset');
      return;
    }
    const apply = () => root.style.setProperty('--imp-offset', `${el.offsetHeight}px`);
    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.style.removeProperty('--imp-offset');
    };
  }, [impersonation]);

  const end = useCallback(
    async (reason: 'manual' | 'idle', message: string) => {
      if (ending.current) return;
      ending.current = true;
      setBusy(true);
      try {
        await stopImpersonation(reason);
        toast(message, reason === 'manual' ? 'success' : 'error');
        navigate(reason === 'manual' ? '/users' : '/', { replace: true });
      } finally {
        ending.current = false;
        setBusy(false);
      }
    },
    [stopImpersonation, toast, navigate],
  );

  useEffect(() => {
    if (!impersonation) return;
    const sessionId = impersonation.sessionId;
    lastActivity.current = Date.now();
    lastTouch.current = Date.now();

    const idleOut = () => end('idle', 'انتهت جلسة الدخول كمستخدم بعد 30 دقيقة خمول — رجعت لحسابك');
    const check = () => {
      if (Date.now() - lastActivity.current >= IMPERSONATION_IDLE_MS) idleOut();
    };
    const onActivity = () => {
      const now = Date.now();
      // الرجوع للتطبيق بعد غياب طويل لا يُحسب نشاطاً قبل فحص المهلة
      if (now - lastActivity.current >= IMPERSONATION_IDLE_MS) return idleOut();
      lastActivity.current = now;
      if (now - lastTouch.current >= TOUCH_EVERY_MS) {
        lastTouch.current = now;
        touchImpersonationRpc(sessionId)
          .then((ok) => {
            if (!ok) idleOut();
          })
          .catch(() => undefined);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    const onExpired = () => end('idle', 'انتهت جلسة الدخول كمستخدم — رجعت لحسابك');

    ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(IMPERSONATION_EXPIRED_EVENT, onExpired);
    const timer = window.setInterval(check, 15 * 1000);
    return () => {
      ACTIVITY_EVENTS.forEach((ev) => window.removeEventListener(ev, onActivity));
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(IMPERSONATION_EXPIRED_EVENT, onExpired);
      window.clearInterval(timer);
    };
  }, [impersonation, end]);

  if (!impersonation) return null;
  const name = profile?.full_name ?? impersonation.targetName;
  const role = profile ? ROLE_NAMES[profile.role] : ROLE_NAMES[impersonation.targetRole];

  return (
    <div
      ref={barRef}
      role="alert"
      className="sticky top-0 z-[60] flex items-center gap-2 border-b-2 border-orange-600 bg-orange-500 px-3 py-2 text-sm font-bold text-black shadow-lg"
      style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
    >
      <ShieldAlert className="icon shrink-0" />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate">أنت تتحكم كـ {name}</div>
        <div className="truncate text-xs font-semibold opacity-80">
          {role} · يُسجَّل أنك ({realProfile?.full_name ?? 'الأدمن'}) نفّذت نيابةً عنه
        </div>
      </div>
      <button
        type="button"
        className="flex shrink-0 items-center gap-1 rounded-xl bg-black/85 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-black disabled:opacity-60"
        onClick={() => end('manual', 'رجعت لحسابك')}
        disabled={busy}
      >
        {busy ? <Spinner /> : <Undo2 className="icon-sm" />} رجوع لحسابي
      </button>
    </div>
  );
}

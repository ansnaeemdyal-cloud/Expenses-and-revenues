import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { isNative } from '../lib/native/platform';

interface VersionInfo {
  build: string;
  mandatory: boolean;
  message?: string;
}

const CHECK_EVERY_MS = 5 * 60 * 1000;
const COUNTDOWN_S = 5;
const RELOADED_KEY = 'web-update-reloaded-for';

/**
 * تحديثات الواجهة (Netlify) تصل للتطبيق والموقع دون انتظار إغلاقه:
 * يقارن رقم البناء الحالي مع /version.json المنشور.
 *  - إجباري (الافتراضي، من update-policy.json): يعيد التحميل فوراً عند العودة للتطبيق،
 *    أو بعد عدّ تنازلي قصير أثناء الاستخدام.
 *  - اختياري: تنبيه مع زر "تحديث الآن".
 */
export function WebUpdateGate() {
  const [update, setUpdate] = useState<VersionInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [count, setCount] = useState(COUNTDOWN_S);
  const resumedAt = useRef(0);

  const reload = useCallback((build: string) => {
    try {
      sessionStorage.setItem(RELOADED_KEY, build);
    } catch {
      /* تجاهل */
    }
    window.location.reload();
  }, []);

  const check = useCallback(async () => {
    if (__BUILD_ID__ === 'dev') return;
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const v = (await res.json()) as VersionInfo;
      if (!v?.build || v.build === __BUILD_ID__) return;
      // حماية من التكرار: إن أعدنا التحميل لهذا البناء ولم يتغير شيء (نسخة قديمة مخزّنة) نعرض تنبيهاً فقط
      let already = false;
      try {
        already = sessionStorage.getItem(RELOADED_KEY) === v.build;
      } catch {
        /* تجاهل */
      }
      if (v.mandatory && !already && Date.now() - resumedAt.current < 3000) {
        reload(v.build); // عائد للتو من الخلفية: لا يوجد عمل جارٍ على الشاشة
        return;
      }
      setUpdate({ ...v, mandatory: v.mandatory && !already });
    } catch {
      /* لا إنترنت */
    }
  }, [reload]);

  useEffect(() => {
    const first = window.setTimeout(check, 3000);
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        resumedAt.current = Date.now();
        check();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    let remove: (() => void) | undefined;
    if (isNative) {
      import('@capacitor/app').then(({ App }) =>
        App.addListener('appStateChange', ({ isActive }) => {
          if (isActive) {
            resumedAt.current = Date.now();
            check();
          }
        }).then((h) => (remove = () => h.remove())),
      );
    }
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      remove?.();
    };
  }, [check]);

  // عدّ تنازلي للتحديث الإجباري أثناء الاستخدام
  useEffect(() => {
    if (!update?.mandatory) return;
    if (count <= 0) {
      reload(update.build);
      return;
    }
    const t = window.setTimeout(() => setCount((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [update, count, reload]);

  if (!update) return null;

  if (update.mandatory) {
    return (
      <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm" role="alertdialog" aria-modal>
        <div className="card shine w-full max-w-sm animate-scale-in space-y-4 !p-6 text-center" style={{ background: 'rgb(var(--bg) / 0.96)' }}>
          <RefreshCw className="mx-auto h-12 w-12 animate-spin text-accent" style={{ animationDuration: '2s' }} />
          <h2 className="text-gradient text-xl font-extrabold">تحديث جديد</h2>
          <p className="text-muted">{update.message || 'يتم تحديث البرنامج إلى آخر نسخة.'}</p>
          <button className="btn-primary w-full" onClick={() => reload(update.build)}>
            تحديث الآن ({count})
          </button>
        </div>
      </div>
    );
  }

  if (dismissed) return null;
  return (
    <div className="fixed inset-x-0 bottom-3 z-[85] px-3 safe-bottom animate-fade-up" role="status">
      <div className="glass-strong shine mx-auto flex max-w-xl items-center gap-3 rounded-2xl p-3" style={{ background: 'rgb(var(--bg) / 0.94)' }}>
        <Sparkles className="icon-lg shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <p className="font-extrabold">يوجد تحديث جديد</p>
          {update.message && <p className="truncate text-xs text-muted">{update.message}</p>}
        </div>
        <button className="btn-primary !min-h-[2.5rem] !px-3 text-sm" onClick={() => reload(update.build)}>
          <RefreshCw className="icon-sm" /> تحديث
        </button>
        <button className="btn-icon !h-9 !w-9 text-muted hover:bg-fg/10" onClick={() => setDismissed(true)} aria-label="لاحقاً">
          <X className="icon-sm" />
        </button>
      </div>
    </div>
  );
}

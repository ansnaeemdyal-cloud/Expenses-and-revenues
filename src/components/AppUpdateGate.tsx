import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, X, Sparkles, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getAppConfig } from '../lib/api';
import { isNative, hasNativePlugin } from '../lib/native/platform';
import type { AppConfig } from '../types';

const DISMISS_KEY = 'update-dismissed-code';
const RECHECK_MS = 5 * 60 * 1000;

interface State {
  config: AppConfig;
  build: number;
  version: string;
}

/**
 * تحديث تطبيق Android عبر جدول app_config في Supabase (وليس GitHub):
 *  - رقم الـ APK (versionCode) أقل من min_version_code  => شاشة "تحديث إجباري" تمنع الاستخدام
 *  - أقل من latest_version_code فقط                    => تنبيه اختياري
 * الواجهة نفسها تتحدث فوراً عبر APP_URL (Netlify)، فهذا يخص الـ APK فقط.
 */
export function AppUpdateGate() {
  const { session, profile } = useAuth();
  const [state, setState] = useState<State | null>(null);
  const [dismissed, setDismissed] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(DISMISS_KEY)) || 0;
    } catch {
      return 0;
    }
  });
  const lastCheck = useRef(0);
  const enabled = isNative && hasNativePlugin('App') && !!session && !!profile;

  const check = useCallback(async () => {
    if (!enabled) return;
    lastCheck.current = Date.now();
    try {
      const { App } = await import('@capacitor/app');
      const [info, config] = await Promise.all([App.getInfo(), getAppConfig()]);
      if (!config) return;
      setState({ config, build: parseInt(info.build, 10) || 0, version: info.version });
    } catch {
      /* لا إنترنت — نحاول لاحقاً */
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setState(null);
      return;
    }
    check();
    let remove: (() => void) | undefined;
    import('@capacitor/app').then(({ App }) =>
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive && Date.now() - lastCheck.current > RECHECK_MS) check();
      }).then((h) => (remove = () => h.remove())),
    );
    return () => remove?.();
  }, [enabled, check]);

  const apkUrl = state?.config.apk_url;
  if (!state || !apkUrl) return null;
  const { config, build, version } = state;
  const forced = build < config.min_version_code;
  const optional = !forced && build < config.latest_version_code && dismissed !== config.latest_version_code;

  if (forced) {
    return (
      <div className="fixed inset-0 z-[150] flex items-center justify-center bg-bg px-4 safe-top" role="alertdialog" aria-modal aria-label="تحديث إجباري">
        <div className="card shine w-full max-w-sm animate-fade-up space-y-4 !p-6 text-center">
          <ShieldAlert className="mx-auto h-14 w-14 text-accent" />
          <h1 className="text-gradient text-2xl font-extrabold">تحديث إجباري</h1>
          <p className="leading-relaxed text-muted">
            هذا الإصدار من التطبيق (<span className="num">{version}</span>) لم يعد مدعوماً. نزّل الإصدار الجديد
            {config.latest_version_name && (
              <>
                {' '}
                (<span className="num">{config.latest_version_name}</span>)
              </>
            )}{' '}
            ثم ثبّته فوق الحالي — بياناتك محفوظة.
          </p>
          {config.release_notes && <p className="whitespace-pre-line rounded-2xl bg-fg/5 p-3 text-start text-sm">{config.release_notes}</p>}
          <a href={apkUrl} className="btn-primary w-full text-lg" rel="noopener noreferrer">
            <Download className="icon" /> تنزيل التحديث
          </a>
          <p className="text-xs text-muted">بعد اكتمال التنزيل افتح الملف واضغط «تثبيت». إن طُلب منك السماح بالتثبيت من هذا المصدر فاسمح به.</p>
        </div>
      </div>
    );
  }

  if (!optional) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(config.latest_version_code));
    } catch {
      /* تجاهل */
    }
    setDismissed(config.latest_version_code);
  };

  return (
    <div className="fixed inset-x-0 top-0 z-[80] px-3 pt-2 safe-top animate-fade-up" role="alert">
      <div className="glass-strong shine mx-auto flex max-w-xl items-center gap-3 rounded-2xl p-3" style={{ background: 'rgb(var(--bg) / 0.94)' }}>
        <Sparkles className="icon-lg shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <p className="font-extrabold">يوجد تحديث جديد</p>
          <p className="truncate text-xs text-muted">
            الإصدار <span className="num">{config.latest_version_name ?? config.latest_version_code}</span>
            {config.release_notes ? ` — ${config.release_notes}` : ''}
          </p>
        </div>
        <a href={apkUrl} className="btn-primary !min-h-[2.5rem] !px-3 text-sm" rel="noopener noreferrer">
          <Download className="icon-sm" /> تنزيل
        </a>
        <button className="btn-icon !h-9 !w-9 text-muted hover:bg-fg/10" onClick={dismiss} aria-label="لاحقاً">
          <X className="icon-sm" />
        </button>
      </div>
    </div>
  );
}

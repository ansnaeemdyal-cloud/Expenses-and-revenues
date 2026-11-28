import { useEffect, useRef } from 'react';

const LAST_ACTIVE_KEY = 'naeem-shops-last-active';
const EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll', 'mousemove'] as const;

/**
 * تسجيل خروج تلقائي بعد مدة خمول (بالدقائق).
 * يعمل حتى لو كان التطبيق في الخلفية: عند العودة نقارن بآخر نشاط محفوظ.
 */
export function useIdleLogout(enabled: boolean, minutes: number, onIdle: () => void) {
  const timer = useRef<number | null>(null);
  const lastWrite = useRef(0);
  const cb = useRef(onIdle);
  cb.current = onIdle;

  useEffect(() => {
    if (!enabled) return;
    const limit = Math.max(1, minutes) * 60_000;

    const markActive = () => {
      const now = Date.now();
      if (now - lastWrite.current > 5000) {
        lastWrite.current = now;
        try {
          localStorage.setItem(LAST_ACTIVE_KEY, String(now));
        } catch {
          /* تجاهل */
        }
      }
      schedule(limit);
    };

    const lastActive = () => {
      try {
        return Number(localStorage.getItem(LAST_ACTIVE_KEY)) || Date.now();
      } catch {
        return Date.now();
      }
    };

    const schedule = (ms: number) => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(check, ms);
    };

    const check = () => {
      const idle = Date.now() - Math.max(lastActive(), lastWrite.current);
      if (idle >= limit) cb.current();
      else schedule(limit - idle);
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };

    // عند فتح التطبيق بعد غياب طويل
    const expired = Date.now() - lastActive() >= limit && localStorage.getItem(LAST_ACTIVE_KEY);
    // نبدأ المراقبة دائماً (مهم عند القفل بالبصمة بدل الخروج)، ثم نطبّق انتهاء المدة إن وُجد
    markActive();
    EVENTS.forEach((e) => window.addEventListener(e, markActive, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    if (expired) cb.current();
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
      EVENTS.forEach((e) => window.removeEventListener(e, markActive));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, minutes]);
}

export function clearLastActive() {
  try {
    localStorage.removeItem(LAST_ACTIVE_KEY);
  } catch {
    /* تجاهل */
  }
}

/** يُستدعى عند تسجيل الدخول حتى لا يُحسب الخمول من جلسة سابقة */
export function touchLastActive() {
  try {
    localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
  } catch {
    /* تجاهل */
  }
}

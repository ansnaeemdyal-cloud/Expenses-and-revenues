import { useEffect, useState } from 'react';
import { makePeriod, type Period, type PeriodKind } from '../lib/dates';

/** فترة محفوظة في الجلسة حتى لا تضيع عند التنقل بين الصفحات */
export function usePeriod(key: string, defaultKind: PeriodKind) {
  const storageKey = `period:${key}`;
  const [period, setPeriod] = useState<Period>(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const p = JSON.parse(raw) as Period;
        if (p?.from && p?.to && p?.kind) return p;
      }
    } catch {
      /* تجاهل */
    }
    return makePeriod(defaultKind);
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(period));
    } catch {
      /* تجاهل */
    }
  }, [storageKey, period]);

  return [period, setPeriod] as const;
}

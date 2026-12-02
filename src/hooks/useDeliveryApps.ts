import { useCallback, useEffect, useState } from 'react';
import { listDeliveryApps } from '../lib/api';
import type { DeliveryApp } from '../types';

let cache: DeliveryApp[] | null = null;
const listeners = new Set<(a: DeliveryApp[]) => void>();

/** قائمة تطبيقات التوصيل (مخزّنة مؤقتاً للجلسة؛ تُحدَّث بعد تعديلها من الإعدادات) */
export function useDeliveryApps() {
  const [apps, setApps] = useState<DeliveryApp[] | null>(cache);

  const reload = useCallback(async () => {
    const list = await listDeliveryApps();
    cache = list;
    listeners.forEach((l) => l(list));
  }, []);

  useEffect(() => {
    listeners.add(setApps);
    if (!cache) reload().catch(() => undefined);
    return () => {
      listeners.delete(setApps);
    };
  }, [reload]);

  return { apps: apps ?? [], loaded: apps != null, reload };
}

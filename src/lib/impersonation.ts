/**
 * "الدخول كمستخدم": الواجهة لا تملك أي مفتاح أو جلسة للمستخدم المستهدف.
 * تحمل فقط رقم جلسة أنشأتها القاعدة للأدمن (start_impersonation)، وترسله في ترويسة
 * x-impersonation-session مع طلبات REST/RPC. القاعدة تتحقق منه في كل طلب (public.app_uid()).
 */
import type { Role } from '../types';

export interface Impersonation {
  sessionId: string;
  adminId: string;
  targetId: string;
  targetName: string;
  targetRole: Role;
  startedAt: string;
}

export const IMPERSONATION_HEADER = 'x-impersonation-session';
export const IMPERSONATION_IDLE_MS = 30 * 60 * 1000;
export const IMPERSONATION_EXPIRED_EVENT = 'impersonation-expired';

const KEY = 'naeem-impersonation';

function readStored(): Impersonation | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Impersonation;
    return v && typeof v.sessionId === 'string' && typeof v.adminId === 'string' ? v : null;
  } catch {
    return null;
  }
}

let active: Impersonation | null = readStored();

export function getImpersonation(): Impersonation | null {
  return active;
}

export function setImpersonation(v: Impersonation | null) {
  active = v;
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify(v));
    else localStorage.removeItem(KEY);
  } catch {
    /* التخزين غير متاح: تبقى في الذاكرة فقط */
  }
}

/** fetch يضيف ترويسة الجلسة لطلبات القاعدة والدوال فقط (ليس Auth ولا Storage) */
export function createImpersonationFetch(baseUrl: string): typeof fetch {
  const rest = `${baseUrl}/rest/v1/`;
  const fns = `${baseUrl}/functions/v1/`;
  return async (input, init) => {
    const imp = active;
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!imp || !(href.startsWith(rest) || href.startsWith(fns))) return fetch(input, init);

    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(IMPERSONATION_HEADER, imp.sessionId);
    const res = await fetch(input, { ...init, headers });
    if (!res.ok && active?.sessionId === imp.sessionId) {
      res
        .clone()
        .text()
        .then((t) => {
          if (t.includes('IMPERSONATION_EXPIRED')) window.dispatchEvent(new CustomEvent(IMPERSONATION_EXPIRED_EVENT));
        })
        .catch(() => undefined);
    }
    return res;
  };
}

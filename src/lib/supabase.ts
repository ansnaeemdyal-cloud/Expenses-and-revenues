import { createClient } from '@supabase/supabase-js';
import { DEFAULT_LOGIN_DOMAIN, normalizeIraqiPhone, phoneToEmail } from './phone';
import { checkSupabaseConfig } from './env';
import { authStorage } from './native/secureStorage';
import { createImpersonationFetch } from './impersonation';

// فحص الإعداد مرة واحدة: الرابط يُصحَّح تلقائياً إن نُسخ مع /rest/v1/ أو / زائدة
// (كان يسبب "Invalid path specified in request URL")، وتُكشف القيم التوضيحية مثل PROJECT_REF
export const supabaseConfig = checkSupabaseConfig(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
const url = supabaseConfig.url;
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const isConfigured = !supabaseConfig.blocking;

// فقط الرابط والمفتاح العام (anon) — كل الحماية عبر RLS في القاعدة
export const supabase = createClient(url || 'https://invalid.supabase.co', anonKey || 'invalid', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: 'naeem-shops-auth',
    // على Android: الجلسة مشفّرة في Keystore. في المتصفح: localStorage
    ...(authStorage ? { storage: authStorage } : {}),
  },
  // "الدخول كمستخدم": يضيف رقم الجلسة فقط — التحقق كله داخل القاعدة
  global: { fetch: createImpersonationFetch(url || 'https://invalid.supabase.co') },
});

/** نطاق البريد الداخلي — يجب أن يطابق LOGIN_DOMAIN في Edge Function */
export const LOGIN_DOMAIN = (import.meta.env.VITE_LOGIN_DOMAIN || DEFAULT_LOGIN_DOMAIN).trim().toLowerCase();

/**
 * رقم الهاتف => البريد الداخلي 964XXXXXXXXXX@LOGIN_DOMAIN (لا يظهر للمستخدم).
 * يرمي خطأً برسالة عربية إن كان الرقم غير صحيح.
 */
export function phoneToLoginEmail(phoneInput: string): string {
  const r = normalizeIraqiPhone(phoneInput);
  if (!r.ok) throw new Error(r.error);
  return phoneToEmail(r.phone, LOGIN_DOMAIN);
}

/**
 * فحص اتصال مباشر بخادم Supabase (للتشخيص في شاشة الدخول).
 * يميّز بين: نطاق غير موجود / حظر شبكة، ومفتاح مرفوض، وخادم يعمل.
 */
export async function probeSupabase(): Promise<string> {
  if (!url) return 'no URL configured';
  const started = Date.now();
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey }, cache: 'no-store' });
    const ms = Date.now() - started;
    if (res.ok) return `server reachable (HTTP ${res.status}, ${ms}ms)`;
    let body = '';
    try {
      body = (await res.text()).slice(0, 160);
    } catch {
      /* تجاهل */
    }
    return `HTTP ${res.status} ${body}`.trim();
  } catch (e) {
    return `network error: ${(e as Error)?.name ?? ''} ${(e as Error)?.message ?? String(e)} (host not found / blocked / offline)`;
  }
}

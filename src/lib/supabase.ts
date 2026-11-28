import { createClient } from '@supabase/supabase-js';
import { DEFAULT_LOGIN_DOMAIN, normalizeIraqiPhone, phoneToEmail } from './phone';
import { normalizeSupabaseUrl } from './env';
import { authStorage } from './native/secureStorage';

// يُصحَّح تلقائياً إن نُسخ الرابط مع /rest/v1/ أو / زائدة (يسبب "Invalid path specified in request URL")
const url = normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL);
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const isConfigured = Boolean(url && anonKey);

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

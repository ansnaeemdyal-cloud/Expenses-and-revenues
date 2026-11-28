import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && anonKey);

// فقط الرابط والمفتاح العام (anon) — كل الحماية عبر RLS في القاعدة
export const supabase = createClient(url || 'https://invalid.supabase.co', anonKey || 'invalid', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: 'naeem-shops-auth',
  },
});

export const LOGIN_DOMAIN = (import.meta.env.VITE_LOGIN_DOMAIN || 'shops.local').toLowerCase();

/** اسم مستخدم بدون @ يتحول إلى بريد وهمي على نطاق الدخول */
export function loginToEmail(login: string): string {
  const l = login.trim().toLowerCase();
  return l.includes('@') ? l : `${l}@${LOGIN_DOMAIN}`;
}

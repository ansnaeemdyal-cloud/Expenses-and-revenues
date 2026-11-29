/**
 * تطبيع رابط Supabase: يقبل الرابط حتى لو نُسخ مع مسار أو / زائدة أو مسافات أو علامات تنصيص
 * (مثل https://xxxx.supabase.co/rest/v1/) ويُرجع الأصل فقط: https://xxxx.supabase.co
 * يُرجع null إذا تعذّر فهمه كرابط.
 */
export function normalizeSupabaseUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = String(raw).trim().replace(/^['"`]+|['"`]+$/g, '').trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname || !u.hostname.includes('.')) return null;
    return `${u.protocol}//${u.host}`.toLowerCase();
  } catch {
    return null;
  }
}

/** هل الرابط بالصيغة القياسية لمشروع Supabase مستضاف؟ */
export function isStandardSupabaseUrl(url: string | null): boolean {
  return !!url && /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url);
}

/** مقارنة أرقام الإصدارات: "v1.2.0" > "1.1.9" => 1 */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split(/[.+-]/)
      .slice(0, 3)
      .map((p) => parseInt(p, 10) || 0);
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** قيم توضيحية تُنسخ أحياناً بدل القيمة الحقيقية */
const PLACEHOLDER = /(project[_-]?ref|your[_-]?project|xxxx|<|>|example)/i;

export interface SupabaseConfigCheck {
  ok: boolean;
  url: string | null;
  host: string | null;
  keyPrefix: string;
  keyType: 'publishable' | 'anon-jwt' | 'secret' | 'missing' | 'unknown';
  problems: string[];
  /** مشكلة تمنع العمل حتماً (قيمة ناقصة/توضيحية/مفتاح سرّي)، بخلاف نطاق غير قياسي قد يكون نطاقاً مخصصاً */
  blocking: boolean;
}

/**
 * فحص إعدادات Supabase للواجهة (يُستخدم وقت البناء في vite.config ووقت التشغيل للتشخيص).
 * لا يُرجع المفتاح كاملاً أبداً — أول 15 حرفاً فقط.
 */
export function checkSupabaseConfig(rawUrl: string | null | undefined, rawKey: string | null | undefined): SupabaseConfigCheck {
  const problems: string[] = [];
  let blocking = false;
  const url = normalizeSupabaseUrl(rawUrl);
  const key = (rawKey ?? '').trim();
  let host: string | null = null;

  if (!rawUrl || !rawUrl.trim()) {
    blocking = true;
    problems.push('VITE_SUPABASE_URL غير موجود');
  } else if (!url) {
    blocking = true;
    problems.push(`VITE_SUPABASE_URL ليس رابطاً صالحاً: "${rawUrl.trim()}"`);
  } else {
    host = new URL(url).host;
    if (PLACEHOLDER.test(host)) {
      blocking = true;
      problems.push(`VITE_SUPABASE_URL ما زال قيمة توضيحية (${host}) — ضع Project URL الحقيقي من Supabase > Project Settings > API`);
    } else if (!isStandardSupabaseUrl(url)) {
      problems.push(`VITE_SUPABASE_URL ليس بالشكل https://<20 حرفاً>.supabase.co (الحالي: ${host})`);
    }
  }

  let keyType: SupabaseConfigCheck['keyType'] = 'unknown';
  if (!key) {
    blocking = true;
    keyType = 'missing';
    problems.push('VITE_SUPABASE_ANON_KEY غير موجود');
  } else if (key.startsWith('sb_publishable_')) keyType = 'publishable';
  else if (key.startsWith('sb_secret_')) {
    keyType = 'secret';
    blocking = true;
    problems.push('VITE_SUPABASE_ANON_KEY مفتاح سرّي (sb_secret_) — ممنوع في الواجهة! استخدم Publishable key');
  } else if (/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) keyType = 'anon-jwt';
  else problems.push('VITE_SUPABASE_ANON_KEY بصيغة غير معروفة (المتوقع sb_publishable_... أو anon JWT)');

  return { ok: problems.length === 0, url, host, keyPrefix: key.slice(0, 15), keyType, problems, blocking };
}

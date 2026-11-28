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

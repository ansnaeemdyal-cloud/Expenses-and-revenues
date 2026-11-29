import { describe, expect, it } from 'vitest';
import { checkSupabaseConfig, compareVersions, isStandardSupabaseUrl, normalizeSupabaseUrl } from './env';

const REF = 'abcdefghijklmnopqrst';
const ORIGIN = `https://${REF}.supabase.co`;

describe('normalizeSupabaseUrl', () => {
  it.each([
    [ORIGIN, ORIGIN],
    [`${ORIGIN}/`, ORIGIN],
    [`${ORIGIN}/rest/v1/`, ORIGIN],
    [`${ORIGIN}/rest/v1`, ORIGIN],
    [`${ORIGIN}/auth/v1/token?grant_type=password`, ORIGIN],
    [`  ${ORIGIN}/  `, ORIGIN],
    [`"${ORIGIN}/"`, ORIGIN],
    [`${REF}.supabase.co`, ORIGIN],
    [`HTTPS://${REF.toUpperCase()}.SUPABASE.CO/rest/v1/`, ORIGIN],
  ])('%j => %s', (input, expected) => {
    expect(normalizeSupabaseUrl(input)).toBe(expected);
    expect(isStandardSupabaseUrl(normalizeSupabaseUrl(input))).toBe(true);
  });

  it.each(['', '   ', 'not a url', 'ftp://x.supabase.co', 'https://'])('يرفض %j', (input) => {
    expect(normalizeSupabaseUrl(input)).toBeNull();
  });

  it('يميّز الرابط غير القياسي', () => {
    expect(isStandardSupabaseUrl('https://example.com')).toBe(false);
    expect(isStandardSupabaseUrl('https://short.supabase.co')).toBe(false);
  });
});

describe('compareVersions', () => {
  it('يقارن أرقام الإصدارات', () => {
    expect(compareVersions('v1.2.0', '1.1.9')).toBe(1);
    expect(compareVersions('1.0.0', 'v1.0.0')).toBe(0);
    expect(compareVersions('1.0.0', '1.0.10')).toBe(-1);
    expect(compareVersions('v2', '1.9.9')).toBe(1);
    expect(compareVersions('1.10.0', '1.9.0')).toBe(1);
  });
});

describe('checkSupabaseConfig', () => {
  it('يقبل الإعداد الصحيح بمفتاح publishable', () => {
    const r = checkSupabaseConfig(`${ORIGIN}/rest/v1/`, 'sb_publishable_abcdefghijklmnopqrstuvwxyz0123456789');
    expect(r.ok).toBe(true);
    expect(r.host).toBe(`${REF}.supabase.co`);
    expect(r.keyPrefix).toBe('sb_publishable_');
    expect(r.keyType).toBe('publishable');
  });

  it('يكشف القيمة التوضيحية PROJECT_REF (سبب "تعذر الاتصال بالخادم")', () => {
    const r = checkSupabaseConfig('https://PROJECT_REF.supabase.co', 'sb_publishable_x');
    expect(r.ok).toBe(false);
    expect(r.problems.join()).toContain('قيمة توضيحية');
  });

  it('يمنع المفتاح السرّي في الواجهة', () => {
    const r = checkSupabaseConfig(ORIGIN, 'sb_secret_abc');
    expect(r.ok).toBe(false);
    expect(r.keyType).toBe('secret');
  });

  it('يكشف الإعداد الناقص', () => {
    expect(checkSupabaseConfig('', '').problems).toHaveLength(2);
    expect(checkSupabaseConfig(ORIGIN, 'eyJa.b.c').keyType).toBe('anon-jwt');
  });
});

import { describe, expect, it } from 'vitest';
import { compareVersions, isStandardSupabaseUrl, normalizeSupabaseUrl } from './env';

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

import { describe, expect, it } from 'vitest';
import { emailToPhone, formatIraqiPhone, normalizeIraqiPhone, phoneToEmail } from './phone';

const ok = (input: string) => {
  const r = normalizeIraqiPhone(input);
  if (!r.ok) throw new Error(`${input}: ${r.error}`);
  return r.phone;
};

export const VALID_CASES: [string, string][] = [
  ['07701234567', '9647701234567'],
  ['7701234567', '9647701234567'],
  ['+9647701234567', '9647701234567'],
  ['009647701234567', '9647701234567'],
  ['9647701234567', '9647701234567'],
  ['+964 0770 123 4567', '9647701234567'],
  ['0770-123-4567', '9647701234567'],
  ['(0780) 123 4567', '9647801234567'],
  ['٠٧٧٠١٢٣٤٥٦٧', '9647701234567'],
  ['۰۷۵۰۱۲۳۴۵۶۷', '9647501234567'],
  ['  +٩٦٤ ٧٩٠ ١٢٣ ٤٥٦٧ ', '9647901234567'],
];

export const INVALID_CASES = ['', 'abc', '0770123456', '077012345678', '06701234567', '9641234567', '+1 202 555 0100', '07201234567', '0770x234567'];

describe('normalizeIraqiPhone', () => {
  it.each(VALID_CASES)('%s => %s', (input, expected) => {
    expect(ok(input)).toBe(expected);
  });

  it.each(INVALID_CASES)('يرفض %j برسالة عربية', (input) => {
    const r = normalizeIraqiPhone(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/[؀-ۿ]/);
  });

  it('يحوّل إلى بريد داخلي والعكس', () => {
    expect(phoneToEmail('9647701234567', 'phone.example-shops.app')).toBe('9647701234567@phone.example-shops.app');
    expect(emailToPhone('9647701234567@phone.naeem-shops.app')).toBe('9647701234567');
    expect(emailToPhone('owner@gmail.com')).toBeNull();
    expect(formatIraqiPhone('9647701234567')).toBe('0770 123 4567');
  });
});

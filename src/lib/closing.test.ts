import { describe, expect, it } from 'vitest';
import { computeClosing } from './closing';

const base = { sales: 1000000, apps: 100000, wages: 50000, dayExpenses: 20000, extraIncome: 10000, deficit: 0, shortage: 0, surplus: 0, cashCounted: null };

describe('computeClosing', () => {
  it('النقد المتوقع بدون جرد', () => {
    const r = computeClosing(base);
    expect(r.expectedCash).toBe(840000);
    expect(r.cashHandover).toBe(840000);
    expect(r.fromCount).toBe(false);
  });

  it('نقص وزيادة يدويان كحقلين منفصلين', () => {
    const r = computeClosing({ ...base, shortage: 3000, surplus: 1000 });
    expect(r.totalRevenue).toBe(1011000);
    expect(r.totalExpenses).toBe(73000);
    expect(r.cashHandover).toBe(838000);
  });

  it('الجرد أقل من المتوقع => نقص في الصندوق (والإدخال اليدوي يُتجاهل)', () => {
    const r = computeClosing({ ...base, surplus: 999, cashCounted: 830000 });
    expect(r.countDiff).toBe(-10000);
    expect(r.shortage).toBe(10000);
    expect(r.surplus).toBe(0);
    expect(r.cashHandover).toBe(830000);
    expect(r.totalExpenses).toBe(80000);
  });

  it('الجرد أكثر من المتوقع => زيادة في الصندوق', () => {
    const r = computeClosing({ ...base, cashCounted: 845000 });
    expect(r.surplus).toBe(5000);
    expect(r.totalRevenue).toBe(1015000);
  });

  it('الجرد مطابق', () => {
    const r = computeClosing({ ...base, cashCounted: 840000 });
    expect(r.countDiff).toBe(0);
    expect(r.shortage + r.surplus).toBe(0);
  });

  it('العجز يُنقص النقد المتوقع ويُحسب مصروفاً', () => {
    const r = computeClosing({ ...base, deficit: 4000, cashCounted: 836000 });
    expect(r.expectedCash).toBe(836000);
    expect(r.countDiff).toBe(0);
    expect(r.totalExpenses).toBe(74000);
  });

  it('التطبيقات أكبر من المبيعات', () => {
    expect(computeClosing({ ...base, apps: 2000000 }).appsTooHigh).toBe(true);
  });
});

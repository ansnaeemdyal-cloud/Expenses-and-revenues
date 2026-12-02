import { describe, expect, it } from 'vitest';
import { computeClosing } from './closing';

describe('computeClosing', () => {
  const base = { sales: 1000000, apps: 150000, wages: 50000, dayExpenses: 30000, extraIncome: 20000 };

  it('نقص: يُحسب مصروفاً ويُنقص من النقد', () => {
    const r = computeClosing({ ...base, overShortType: 'shortage', overShortAmount: 10000 });
    expect(r.overShort).toBe(-10000);
    expect(r.totalRevenue).toBe(1020000);
    expect(r.totalExpenses).toBe(90000);
    expect(r.cashHandover).toBe(1000000 - 150000 - 50000 - 30000 + 20000 - 10000);
  });

  it('زيادة: تُحسب وارداً وتُضاف للنقد', () => {
    const r = computeClosing({ ...base, overShortType: 'surplus', overShortAmount: 5000 });
    expect(r.overShort).toBe(5000);
    expect(r.totalRevenue).toBe(1025000);
    expect(r.totalExpenses).toBe(80000);
    expect(r.cashHandover).toBe(795000);
  });

  it('التطبيقات أكبر من المبيعات', () => {
    expect(computeClosing({ ...base, apps: 2000000, overShortType: 'shortage', overShortAmount: 0 }).appsTooHigh).toBe(true);
  });
});

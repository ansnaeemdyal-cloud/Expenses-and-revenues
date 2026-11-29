import { describe, expect, it } from 'vitest';
import { buildDailyRows } from './daily';

const day = (d: string, revenue: number, expenses: number) => ({ d, revenue, expenses, net: revenue - expenses });

describe('buildDailyRows', () => {
  it('أسبوع السبت–الجمعة: كل الأيام بأسمائها مع الناتج', () => {
    const r = buildDailyRows([day('2026-11-28', 2000, 500), day('2026-11-29', 0, 0), day('2026-11-30', 3000, 4000)]);
    expect(r.rows.map((x) => x.dayName)).toEqual(['السبت', 'الأحد', 'الاثنين']);
    expect(r.rows[1].empty).toBe(true);
    expect(r.totals).toEqual({ revenue: 5000, expenses: 4500, net: 500 });
    expect(r.hiddenEmpty).toBe(0);
  });

  it('الفترات الطويلة تُخفي الأيام بلا حركة لكن الناتج يشمل الكل', () => {
    const days = Array.from({ length: 40 }, (_, i) => day(`2026-01-${String((i % 28) + 1).padStart(2, '0')}`, i === 3 ? 100 : 0, 0));
    const r = buildDailyRows(days);
    expect(r.rows).toHaveLength(1);
    expect(r.hiddenEmpty).toBe(39);
    expect(r.totals.revenue).toBe(100);
  });
});

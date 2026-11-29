import type { DailyPoint } from '../types';
import { formatDayName } from './dates';

export interface DayRow extends DailyPoint {
  dayName: string;
  empty: boolean;
}

export interface DailyTableData {
  rows: DayRow[];
  totals: { revenue: number; expenses: number; net: number };
  /** عدد الأيام بلا حركة التي أُخفيت (في الفترات الطويلة فقط) */
  hiddenEmpty: number;
}

/** حتى شهر كامل نعرض كل الأيام (حتى الفارغة) ليكون الجدول واضحاً؛ أطول من ذلك نعرض أيام الحركة فقط */
export const SHOW_ALL_DAYS_UP_TO = 31;

export function buildDailyRows(daily: DailyPoint[]): DailyTableData {
  const totals = daily.reduce(
    (a, d) => ({ revenue: a.revenue + d.revenue, expenses: a.expenses + d.expenses, net: a.net + d.net }),
    { revenue: 0, expenses: 0, net: 0 },
  );
  const all = daily.map((d) => ({ ...d, dayName: formatDayName(d.d), empty: !d.revenue && !d.expenses }));
  const rows = all.length <= SHOW_ALL_DAYS_UP_TO ? all : all.filter((r) => !r.empty);
  return { rows, totals, hiddenEmpty: all.length - rows.length };
}

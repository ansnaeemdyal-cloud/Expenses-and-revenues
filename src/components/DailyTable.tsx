import { CalendarDays } from 'lucide-react';
import { buildDailyRows } from '../lib/daily';
import { formatDate } from '../lib/dates';
import { formatNet, formatNumber } from '../lib/format';
import type { DailyPoint } from '../types';

/**
 * جدول الحركة اليومية: لكل يوم (السبت، الأحد...) الإيرادات والمصاريف والصافي، وفي الأخير الناتج.
 */
export function DailyTable({ daily, title = 'الحركة اليومية', bare }: { daily: DailyPoint[]; title?: string; bare?: boolean }) {
  const { rows, totals, hiddenEmpty } = buildDailyRows(daily);
  if (!daily.length) return null;

  const table = (
    <div className="overflow-x-auto scrollbar-thin">
      {/* مسافات مضغوطة حتى تظهر الأعمدة الأربعة كاملة على الهاتف */}
      <table className={`table ${bare ? '[&_td]:px-1.5 [&_th]:px-1.5 [&_tfoot_td]:px-1.5' : '[&_td]:px-2 [&_th]:px-2 [&_tfoot_td]:px-2'}`}>
        <thead>
          <tr>
            <th>اليوم</th>
            <th className="text-end">الإيرادات</th>
            <th className="text-end">المصاريف</th>
            <th className="text-end">الصافي</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.d} className={r.empty ? 'text-muted' : ''}>
              <td className="whitespace-nowrap">
                <div className="font-bold">{r.dayName}</div>
                <div className="num text-xs text-muted">{formatDate(r.d)}</div>
              </td>
              <td className="num text-end">{r.empty ? '—' : formatNumber(r.revenue)}</td>
              <td className="num text-end text-loss/90">{r.empty ? '—' : formatNumber(r.expenses)}</td>
              <td className={`num text-end font-bold ${r.empty ? '' : r.net >= 0 ? 'text-profit' : 'text-loss'}`}>{r.empty ? '—' : formatNet(r.net).replace(' د.ع', '')}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-accent/40 font-extrabold">
            <td className="py-3">الناتج</td>
            <td className="num text-end">{formatNumber(totals.revenue)}</td>
            <td className="num text-end text-loss">{formatNumber(totals.expenses)}</td>
            <td className={`num text-end ${totals.net >= 0 ? 'text-profit' : 'text-loss'}`}>{formatNet(totals.net).replace(' د.ع', '')}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-2 text-xs text-muted">
        المبالغ بالدينار العراقي.{hiddenEmpty > 0 && ` أُخفيت ${hiddenEmpty} يوماً بلا حركة (الناتج يشملها).`}
      </p>
    </div>
  );

  if (bare) return table;
  return (
    <div className="card">
      <h3 className="mb-3 flex items-center gap-2 font-extrabold">
        <CalendarDays className="icon text-accent" /> {title}
      </h3>
      {table}
    </div>
  );
}

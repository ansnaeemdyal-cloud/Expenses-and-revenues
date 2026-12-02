import { Link } from 'react-router-dom';
import { Trophy, Wallet, Receipt, TrendingUp, ChevronDown, CalendarDays } from 'lucide-react';
import { DailyTable } from '../components/DailyTable';
import { useAsync } from '../hooks/useAsync';
import { usePeriod } from '../hooks/usePeriod';
import { reportOverall } from '../lib/api';
import { formatIQD, formatNet, formatNumber } from '../lib/format';
import { overallReportToExcel } from '../lib/export/excel';
import { overallSummaryText } from '../lib/summary';
import { Page } from '../components/Layout';
import { PeriodPicker } from '../components/PeriodPicker';
import { ErrorBox, NetValue, PageLoader, StatCard } from '../components/ui';
import { DailyChart, DonutChart, ShopsCompareChart } from '../components/Charts';
import { ExportBar } from '../components/ExportBar';
import { PrintableOverallReport } from '../components/Printable';

export default function OverallReportPage() {
  const [period, setPeriod] = usePeriod('overall-v2', 'week');
  const { data: r, error, loading, reload } = useAsync(() => reportOverall(period.from, period.to), [period.from, period.to]);

  return (
    <Page title="التقرير الإجمالي" subtitle="كل المحلات" backTo="/">
      <div className="space-y-4">
        <PeriodPicker value={period} onChange={setPeriod} />

        {loading && !r ? (
          <PageLoader />
        ) : error ? (
          <ErrorBox message={error} onRetry={reload} />
        ) : r ? (
          <>
            <ExportBar
              baseName={`التقرير الإجمالي ${r.from} - ${r.to}`}
              printable={() => <PrintableOverallReport r={r} />}
              excel={() => overallReportToExcel(r)}
              summary={() => overallSummaryText(r)}
            />

            <div className={`card shine py-6 text-center ${r.totals.net >= 0 ? 'border-profit/40' : 'border-loss/40'}`}>
              <div className="mb-1 text-sm font-bold text-muted">
                {r.totals.net >= 0 ? 'الخلاصة النهائية: ربح' : 'الخلاصة النهائية: خسارة'}
              </div>
              <NetValue value={r.totals.net} className="text-4xl sm:text-5xl" />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <StatCard label="مجموع الإيرادات" value={formatIQD(r.totals.revenue)} tone="accent" icon={<Wallet className="icon-sm" />} />
              <StatCard label="مجموع المصاريف" value={formatIQD(r.totals.expenses)} tone="loss" icon={<Receipt className="icon-sm" />} />
              <StatCard label="نقد" value={formatIQD(r.totals.cash)} />
              <StatCard label="التطبيقات" value={formatIQD(r.totals.delivery)} />
              {r.totals.credit > 0 && <StatCard label="آجل (قديم)" value={formatIQD(r.totals.credit)} />}
              <StatCard label="عدد المحلات" value={formatNumber(r.totals.shops)} />
              <StatCard
                big
                label="مجموع الذمم للموردين (كل المحلات)"
                value={formatIQD(r.totals.payables ?? 0)}
                tone={r.totals.payables ? 'loss' : 'default'}
                sub="المتبقي حالياً من المشتريات الآجلة بعد التسديدات"
              />
            </div>

            <div className="card">
              <h3 className="mb-3 flex items-center gap-2 font-extrabold">
                <Trophy className="icon text-accent" /> مقارنة المحلات (من الأكثر ربحاً إلى الأكثر خسارة)
              </h3>
              {/* الجوال: بطاقات حتى يظهر الصافي دائماً */}
              <ul className="space-y-2 sm:hidden">
                {r.shops.map((s, i) => (
                  <li key={s.shop_id}>
                    <Link to={`/shop/${s.shop_id}?tab=report`} className="flex items-center gap-3 rounded-2xl bg-fg/5 p-3">
                      <span className="num w-6 text-center font-bold text-muted">{i === 0 && s.net > 0 ? '🏆' : i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold">{s.shop_name}</div>
                        <div className="text-xs text-muted">
                          إيراد <span className="num">{formatNumber(s.revenue)}</span> · مصروف <span className="num">{formatNumber(s.expenses)}</span>
                          {s.payables ? <> · ذمم <span className="num text-loss">{formatNumber(s.payables)}</span></> : null}
                        </div>
                      </div>
                      <NetValue value={s.net} className="text-sm" />
                    </Link>
                  </li>
                ))}
                <li className="flex items-center justify-between rounded-2xl border border-accent/30 p-3 font-extrabold">
                  <span>المجموع</span>
                  <NetValue value={r.totals.net} />
                </li>
              </ul>
              <div className="hidden overflow-x-auto scrollbar-thin sm:block">
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>المحل</th>
                      <th>الإيرادات</th>
                      <th>المصاريف</th>
                      <th>الصافي</th>
                      <th>الذمم</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.shops.map((s, i) => (
                      <tr key={s.shop_id}>
                        <td className="num">{i === 0 && s.net > 0 ? '🏆' : i + 1}</td>
                        <td>
                          <Link to={`/shop/${s.shop_id}?tab=report`} className="font-bold hover:text-accent">
                            {s.shop_name}
                          </Link>
                        </td>
                        <td className="num whitespace-nowrap">{formatNumber(s.revenue)}</td>
                        <td className="num whitespace-nowrap">{formatNumber(s.expenses)}</td>
                        <td className="whitespace-nowrap">
                          <NetValue value={s.net} />
                        </td>
                        <td className="num whitespace-nowrap text-loss">{formatNumber(s.payables ?? 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="font-extrabold">
                      <td colSpan={2} className="px-3 py-3">
                        المجموع
                      </td>
                      <td className="num px-3">{formatNumber(r.totals.revenue)}</td>
                      <td className="num px-3">{formatNumber(r.totals.expenses)}</td>
                      <td className="px-3">
                        <NetValue value={r.totals.net} />
                      </td>
                      <td className="num px-3 text-loss">{formatNumber(r.totals.payables ?? 0)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <DailyTable daily={r.daily} title="الحركة اليومية — مجموع كل المحلات" />

            <div className="card">
              <h3 className="mb-1 flex items-center gap-2 font-extrabold">
                <CalendarDays className="icon text-accent" /> الحركة اليومية لكل محل
              </h3>
              <p className="mb-3 text-xs text-muted">اضغط على المحل لعرض أيامه.</p>
              <div className="space-y-2">
                {(r.daily_by_shop ?? []).map((sh) => {
                  const net = sh.daily.reduce((a, d) => a + d.net, 0);
                  return (
                    <details key={sh.shop_id} className="group rounded-2xl border border-line/10 bg-fg/[0.03]">
                      <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
                        <span className="flex-1 font-bold">{sh.shop_name}</span>
                        <span className={`num font-extrabold ${net >= 0 ? 'text-profit' : 'text-loss'}`}>{formatNet(net)}</span>
                        <ChevronDown className="icon shrink-0 text-muted transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="border-t border-line/10 px-1 py-2">
                        <DailyTable daily={sh.daily} bare />
                      </div>
                    </details>
                  );
                })}
              </div>
            </div>

            <div className="card">
              <h3 className="mb-3 font-extrabold">الإيرادات والمصاريف والصافي لكل محل</h3>
              <ShopsCompareChart
                data={r.shops.map((s) => ({ name: s.shop_name.replace('مطعم ', ''), revenue: s.revenue, expenses: s.expenses, net: s.net }))}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="card">
                <h3 className="mb-3 font-extrabold">حصة كل محل من الإيرادات</h3>
                <DonutChart data={r.shops.map((s) => ({ name: s.shop_name, value: s.revenue }))} />
              </div>
              <div className="card">
                <h3 className="mb-3 font-extrabold">حصة كل محل من المصاريف</h3>
                <DonutChart data={r.shops.map((s) => ({ name: s.shop_name, value: s.expenses }))} />
              </div>
            </div>

            <div className="card">
              <h3 className="mb-3 flex items-center gap-2 font-extrabold">
                <TrendingUp className="icon text-accent" /> الحركة اليومية لكل المحلات
              </h3>
              <DailyChart data={r.daily} />
            </div>
          </>
        ) : null}
      </div>
    </Page>
  );
}

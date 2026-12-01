import { Link } from 'react-router-dom';
import { BarChart3, ChevronLeft, FileText, Receipt, Trophy, Users, Wallet } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { usePeriod } from '../hooks/usePeriod';
import { reportOverall, reportShop, shopsSummary } from '../lib/api';
import { formatIQD, formatNumber } from '../lib/format';
import type { Period } from '../lib/dates';
import { PeriodPicker } from './PeriodPicker';
import { DailyTable } from './DailyTable';
import { ErrorBox, NetLabel, NetValue, PageLoader, StatCard } from './ui';

/**
 * التقرير في أعلى الشاشة الرئيسية (أول ما يُفتح التطبيق)، افتراضياً على أسبوع (السبت–الجمعة).
 *  - من يرى الإجمالي (الأدمن، المالك، المشرف المخوّل): التقرير الإجمالي لكل المحلات
 *  - مستخدم محل واحد: تقرير محله
 *  - مشرف بعدة محلات بدون إجمالي: ملخص لكل محل
 */
export function HomeReport() {
  const { canViewTotal, shops } = useAuth();
  const [period, setPeriod] = usePeriod('home-report', 'week');

  return (
    <section className="mb-6 space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-bold text-muted">
        <BarChart3 className="icon-sm" /> التقرير
      </h2>
      <PeriodPicker value={period} onChange={setPeriod} />
      {canViewTotal ? (
        <OverallBlock period={period} />
      ) : shops.length === 1 ? (
        <ShopBlock period={period} shopId={shops[0].id} />
      ) : shops.length > 1 ? (
        <SummaryBlock period={period} />
      ) : null}
    </section>
  );
}

function NetCard({ net, title }: { net: number; title?: string }) {
  return (
    <div className={`card shine py-5 text-center ${net >= 0 ? 'border-profit/40' : 'border-loss/40'}`}>
      <div className="mb-1 text-sm font-bold text-muted">{title ?? <NetLabel value={net} />}</div>
      <NetValue value={net} className="text-4xl" />
    </div>
  );
}

function OverallBlock({ period }: { period: Period }) {
  const { data: r, error, loading, reload } = useAsync(() => reportOverall(period.from, period.to), [period.from, period.to]);
  if (loading && !r) return <PageLoader />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!r) return null;
  return (
    <div className="space-y-3">
      <NetCard net={r.totals.net} title={r.totals.net >= 0 ? 'الخلاصة: ربح' : 'الخلاصة: خسارة'} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="الإيرادات" value={formatIQD(r.totals.revenue)} tone="accent" icon={<Wallet className="icon-sm" />} />
        <StatCard label="المصاريف" value={formatIQD(r.totals.expenses)} tone="loss" icon={<Receipt className="icon-sm" />} />
        {r.totals.payables ? (
          <StatCard big label="ذمم الموردين" value={formatIQD(r.totals.payables)} tone="loss" icon={<Users className="icon-sm" />} />
        ) : null}
      </div>

      <div className="card">
        <h3 className="mb-2 flex items-center gap-2 font-extrabold">
          <Trophy className="icon text-accent" /> المحلات (من الأكثر ربحاً)
        </h3>
        <ul className="divide-y divide-line/10">
          {r.shops.map((s, i) => (
            <li key={s.shop_id}>
              <Link to={`/shop/${s.shop_id}?tab=report`} className="flex items-center gap-3 py-2.5">
                <span className="num w-6 text-center font-bold text-muted">{i === 0 && s.net > 0 ? '🏆' : i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{s.shop_name}</div>
                  <div className="text-xs text-muted">
                    إيراد <span className="num">{formatNumber(s.revenue)}</span> · مصروف <span className="num">{formatNumber(s.expenses)}</span>
                  </div>
                </div>
                <NetValue value={s.net} className="text-sm" />
                <ChevronLeft className="icon-sm shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <DailyTable daily={r.daily} title="الحركة اليومية — كل المحلات" />

      <Link to="/overall" className="btn-ghost w-full">
        <FileText className="icon text-accent" /> التقرير الكامل (لكل محل يومياً، رسوم، PDF، Excel)
      </Link>
    </div>
  );
}

function ShopBlock({ period, shopId }: { period: Period; shopId: number }) {
  const { data: r, error, loading, reload } = useAsync(() => reportShop(shopId, period.from, period.to), [shopId, period.from, period.to]);
  if (loading && !r) return <PageLoader />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!r) return null;
  return (
    <div className="space-y-3">
      <NetCard net={r.net} />
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="الإيرادات" value={formatIQD(r.revenue.total)} tone="accent" icon={<Wallet className="icon-sm" />} />
        <StatCard label="المصاريف" value={formatIQD(r.expenses.total)} tone="loss" icon={<Receipt className="icon-sm" />} />
      </div>
      <DailyTable daily={r.daily} title={`الحركة اليومية — ${r.shop.name}`} />
      <Link to={`/shop/${shopId}?tab=report`} className="btn-ghost w-full">
        <FileText className="icon text-accent" /> تقرير المحل الكامل (PDF، Excel)
      </Link>
    </div>
  );
}

function SummaryBlock({ period }: { period: Period }) {
  const { data, error, loading, reload } = useAsync(() => shopsSummary(period.from, period.to), [period.from, period.to]);
  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;
  const net = data.reduce((a, s) => a + s.net, 0);
  return (
    <div className="space-y-3">
      <NetCard net={net} />
      <div className="card">
        <ul className="divide-y divide-line/10">
          {data.map((s) => (
            <li key={s.shop_id}>
              <Link to={`/shop/${s.shop_id}?tab=report`} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{s.shop_name}</div>
                  <div className="text-xs text-muted">
                    إيراد <span className="num">{formatNumber(s.revenue)}</span> · مصروف <span className="num">{formatNumber(s.expenses)}</span>
                  </div>
                </div>
                <NetValue value={s.net} className="text-sm" />
                <ChevronLeft className="icon-sm shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

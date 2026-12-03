import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, FileSpreadsheet, Trash2, Pencil, Link2, Wallet, Receipt, TrendingUp, Clock, SlidersHorizontal, Users } from 'lucide-react';
import { SuppliersTab } from '../components/SuppliersTab';
import { ShopSettingsModal } from '../components/ShopSettingsModal';
import { BalanceCard } from '../components/BalanceCard';
import { DailyTable } from '../components/DailyTable';
import { RevenueStatusBadge } from '../components/RevenueStatusBadge';
import { ReviewActions } from '../components/ReviewActions';
import { canModifyRevenue } from '../lib/revenueStatus';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { usePeriod } from '../hooks/usePeriod';
import { deleteExpense, deleteRevenue, getShopPartner, listExpenses, listRevenues, reportShop } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { formatDate, formatDateLong } from '../lib/dates';
import { formatIQD, formatQty, formatNumber } from '../lib/format';
import { shopReportToExcel } from '../lib/export/excel';
import { shopSummaryText } from '../lib/summary';
import { Page } from '../components/Layout';
import { PeriodPicker } from '../components/PeriodPicker';
import { ConfirmDialog, EmptyState, ErrorBox, NetLabel, NetValue, PageLoader, Segmented, StatCard } from '../components/ui';
import { BarList, DailyChart, DonutChart } from '../components/Charts';
import { ExportBar } from '../components/ExportBar';
import { PrintableShopReport } from '../components/Printable';
import type { Expense, Revenue, ShopReport } from '../types';

type Tab = 'revenues' | 'expenses' | 'report' | 'suppliers';

export default function ShopPage() {
  const shopId = Number(useParams().shopId);
  const { shopById, canEditShop, isAdmin } = useAuth();
  const shop = shopById(shopId)!;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const canEdit = canEditShop(shopId);
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'revenues';
  const [period, setPeriod] = usePeriod('shop-v2', 'week');

  return (
    <Page
      title={shop.name}
      backTo="/"
      actions={
        isAdmin ? (
          <button className="btn-icon hover:bg-fg/10" onClick={() => setSettingsOpen(true)} aria-label="إعدادات المحل" title="إعدادات المحل (الرصيد الافتتاحي)">
            <SlidersHorizontal className="icon" />
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <Segmented
          value={tab}
          onChange={(t) => setParams({ tab: t }, { replace: true })}
          options={[
            { value: 'revenues', label: 'الإيرادات' },
            { value: 'expenses', label: 'المصاريف' },
            { value: 'report', label: 'التقرير' },
            { value: 'suppliers', label: 'الذمم' },
          ]}
        />
        {/* الذمم تراكمية (كل الفترات) فلا حاجة لاختيار فترة */}
        {tab !== 'suppliers' && <PeriodPicker value={period} onChange={setPeriod} />}

        {tab === 'revenues' && <RevenuesTab shopId={shopId} from={period.from} to={period.to} canEdit={canEdit} />}
        {tab === 'expenses' && <ExpensesTab shopId={shopId} from={period.from} to={period.to} canEdit={canEdit} />}
        {tab === 'report' && <ReportTab shopId={shopId} from={period.from} to={period.to} />}
        {tab === 'suppliers' && <SuppliersTab shopId={shopId} canEdit={canEdit} />}
      </div>
      {settingsOpen && <ShopSettingsModal shopId={shopId} onClose={() => setSettingsOpen(false)} />}
    </Page>
  );
}

// ======================= الإيرادات =======================
function RevenuesTab({ shopId, from, to, canEdit }: { shopId: number; from: string; to: string; canEdit: boolean }) {
  const toast = useToast();
  const navigate = useNavigate();
  const auth = useAuth();
  const { data, error, loading, reload } = useAsync(() => listRevenues(shopId, from, to), [shopId, from, to]);
  const [toDelete, setToDelete] = useState<Revenue | null>(null);
  const [busy, setBusy] = useState(false);

  const sum = (data ?? []).reduce(
    (a, r) => ({
      total: a.total + r.total,
      delivery: a.delivery + r.delivery,
      dayCosts: a.dayCosts + (r.wages ?? 0) + (r.day_expenses ?? 0),
      handover: a.handover + handoverOf(r),
    }),
    { total: 0, delivery: 0, dayCosts: 0, handover: 0 },
  );

  const doDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteRevenue(toDelete.id);
      toast('تم حذف الإيراد');
      setToDelete(null);
      reload();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="grid grid-cols-2 gap-3">
          <Link to={`/shop/${shopId}/revenue/new`} className="btn-primary">
            <Plus className="icon" /> إيراد يدوي
          </Link>
          <Link to={`/shop/${shopId}/import`} className="btn-ghost">
            <FileSpreadsheet className="icon text-profit" /> استيراد Excel
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="الإيرادات" value={formatIQD(sum.total)} tone="accent" />
        <StatCard label="التطبيقات" value={formatIQD(sum.delivery)} />
        <StatCard label="أجور + مصاريف اليوم" value={formatIQD(sum.dayCosts)} tone="loss" />
        <StatCard label="النقد المسلَّم" value={formatIQD(sum.handover)} />
      </div>

      {loading && !data ? (
        <PageLoader />
      ) : error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : !data?.length ? (
        <EmptyState text="لا توجد إيرادات في هذه الفترة" />
      ) : (
        <ul className="space-y-2">
          {data.map((r) => (
            <li key={r.id} className="card !p-4 animate-fade-up">
              <div className="flex items-start gap-3">
                <button
                  className="min-w-0 flex-1 text-start"
                  onClick={() => canModifyRevenue(r, auth) && navigate(`/shop/${shopId}/revenue/${r.id}`)}
                  disabled={!canModifyRevenue(r, auth)}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{formatDateLong(r.rev_date)}</span>
                    {r.source === 'excel' && <span className="badge-accent">Excel</span>}
                    {r.status && <RevenueStatusBadge status={r.status} />}
                  </div>
                  <div className="num mt-1 text-start text-xl font-extrabold text-gradient">{formatIQD(r.total)}</div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                    <span>المبيعات: <b className="num text-fg">{formatNumber(r.sales ?? r.total)}</b></span>
                    {r.delivery > 0 && <span>التطبيقات: <b className="num text-fg">{formatNumber(r.delivery)}</b></span>}
                    {r.wages > 0 && <span>أجور العمال: <b className="num text-loss">{formatNumber(r.wages)}</b></span>}
                    {r.day_expenses > 0 && <span>المصاريف: <b className="num text-loss">{formatNumber(r.day_expenses)}</b></span>}
                    {r.shortage > 0 && <span>نقص في الصندوق: <b className="num text-loss">{formatNumber(r.shortage)}</b></span>}
                    {r.surplus > 0 && <span>زيادة في الصندوق: <b className="num text-profit">{formatNumber(r.surplus)}</b></span>}
                    {r.cash_counted != null && <span>الجرد: <b className="num text-fg">{formatNumber(r.cash_counted)}</b></span>}
                    {r.extra_income > 0 && (
                      <span>
                        زيادة (وارد): <b className="num text-profit">{formatNumber(r.extra_income)}</b>
                        {r.extra_income_note && <span> ({r.extra_income_note})</span>}
                      </span>
                    )}
                    {r.deficit > 0 && <span>نقص (عجز): <b className="num text-loss">{formatNumber(r.deficit)}</b></span>}
                    {r.credit > 0 && <span>آجل (قديم): <b className="num text-fg">{formatNumber(r.credit)}</b></span>}
                  </div>
                  <div className="mt-1 text-sm">
                    النقد المسلَّم: <b className="num">{formatIQD(handoverOf(r))}</b>
                  </div>
                  {r.note && <p className="mt-1 line-clamp-2 text-sm text-muted">📝 {r.note}</p>}
                  {r.status === 'rejected' && (
                    <p className="mt-1 rounded-xl bg-loss/10 px-2 py-1 text-sm text-loss">
                      سبب الرفض: {r.review_note || 'بدون سبب'} — صحّحه واحفظ ليُعاد للاعتماد
                    </p>
                  )}
                </button>
                {canModifyRevenue(r, auth) && (
                  <div className="flex flex-col gap-1">
                    <Link to={`/shop/${shopId}/revenue/${r.id}`} className="btn-icon hover:bg-fg/10" aria-label="تعديل">
                      <Pencil className="icon-sm" />
                    </Link>
                    <button className="btn-icon text-loss hover:bg-loss/10" onClick={() => setToDelete(r)} aria-label="حذف">
                      <Trash2 className="icon-sm" />
                    </button>
                  </div>
                )}
              </div>
              {auth.seesAllShops && r.status && (
                <div className="mt-3 border-t border-line/10 pt-3">
                  <ReviewActions r={r} onDone={reload} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!toDelete}
        danger
        busy={busy}
        title="حذف الإيراد"
        message={toDelete && <>هل تريد حذف إيراد يوم <b>{formatDate(toDelete.rev_date)}</b> بمبلغ <b className="num">{formatIQD(toDelete.total)}</b>؟ يمكن للمالك استرجاعه لاحقاً.</>}
        confirmText="حذف"
        onConfirm={doDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

// ======================= المصاريف =======================
function ExpensesTab({ shopId, from, to, canEdit }: { shopId: number; from: string; to: string; canEdit: boolean }) {
  const toast = useToast();
  const navigate = useNavigate();
  const { shopById } = useAuth();
  const hasPartner = Boolean(shopById(shopId)?.share_partner_id);
  const { data: partner } = useAsync(() => (hasPartner ? getShopPartner(shopId) : Promise.resolve(null)), [shopId, hasPartner]);
  const { data, error, loading, reload } = useAsync(() => listExpenses(shopId, from, to), [shopId, from, to]);
  const [toDelete, setToDelete] = useState<Expense | null>(null);
  const [busy, setBusy] = useState(false);

  const sum = (data ?? []).reduce(
    (a, e) => ({
      total: a.total + e.amount,
      quick: a.quick + (e.kind === 'quick' ? e.amount : 0),
      purchase: a.purchase + (e.kind === 'purchase' ? e.amount : 0),
    }),
    { total: 0, quick: 0, purchase: 0 },
  );

  const doDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteExpense(toDelete.id);
      toast(toDelete.shared_group_id ? 'تم حذف المصروف من المحلين' : 'تم حذف المصروف');
      setToDelete(null);
      reload();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="grid grid-cols-2 gap-3">
          <Link to={`/shop/${shopId}/expense/new?kind=quick`} className="btn-primary">
            <Plus className="icon" /> مصروف سريع
          </Link>
          <Link to={`/shop/${shopId}/expense/new?kind=purchase`} className="btn-ghost">
            <Plus className="icon text-accent" /> مشتريات
          </Link>
        </div>
      )}
      <Link to={`/shop/${shopId}?tab=suppliers`} replace className="btn-ghost w-full">
        <Users className="icon text-accent" /> الموردون والذمم (المشتريات الآجلة والتسديدات)
      </Link>

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="الإجمالي" value={formatIQD(sum.total)} tone="loss" />
        <StatCard label="سريعة" value={formatIQD(sum.quick)} />
        <StatCard label="مشتريات" value={formatIQD(sum.purchase)} />
      </div>

      {loading && !data ? (
        <PageLoader />
      ) : error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : !data?.length ? (
        <EmptyState text="لا توجد مصاريف في هذه الفترة" />
      ) : (
        <ul className="space-y-2">
          {data.map((e) => (
            <li key={e.id} className="card !p-4 animate-fade-up">
              <div className="flex items-start gap-3">
                <button
                  className="min-w-0 flex-1 text-start"
                  onClick={() => canEdit && navigate(e.revenue_id ? `/shop/${shopId}/revenue/${e.revenue_id}` : `/shop/${shopId}/expense/${e.id}`)}
                  disabled={!canEdit}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-bold">{e.name}</span>
                    <span className="badge">{e.kind === 'quick' ? 'سريع' : 'مشتريات'}</span>
                    {e.payment_method === 'credit' && (
                      <span className="badge border-loss/40 bg-loss/10 text-loss">
                        <Clock className="icon-sm" /> آجل{e.supplier?.name ? ` — ${e.supplier.name}` : ''}
                      </span>
                    )}
                    {e.shared_group_id && (
                      <span className="badge-accent">
                        <Link2 className="icon-sm" /> مشترك{partner ? ` مع ${partner.name}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-muted">
                    <span>{formatDate(e.exp_date)}</span>
                    {e.kind === 'purchase' && e.quantity != null && (
                      <span>
                        <span className="num">{formatQty(e.quantity)}</span> {e.unit}
                        {' · '}سعر الوحدة <span className="num">{formatNumber(e.amount / e.quantity)}</span>
                      </span>
                    )}
                  </div>
                  {e.note && <p className="mt-1 line-clamp-2 text-sm text-muted">📝 {e.note}</p>}
                </button>
                <div className="flex flex-col items-end gap-1">
                  <span className="num whitespace-nowrap text-lg font-extrabold text-loss">{formatIQD(e.amount)}</span>
                  {e.revenue_id ? (
                    <Link to={`/shop/${shopId}/revenue/${e.revenue_id}`} className="badge-accent" title="يُعدَّل من إيراد ذلك اليوم">
                      من تسليم اليوم
                    </Link>
                  ) : canEdit && (
                    <div className="flex gap-1">
                      <Link to={`/shop/${shopId}/expense/${e.id}`} className="btn-icon hover:bg-fg/10" aria-label="تعديل">
                        <Pencil className="icon-sm" />
                      </Link>
                      <button className="btn-icon text-loss hover:bg-loss/10" onClick={() => setToDelete(e)} aria-label="حذف">
                        <Trash2 className="icon-sm" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!toDelete}
        danger
        busy={busy}
        title="حذف المصروف"
        message={
          toDelete && (
            <>
              هل تريد حذف <b>{toDelete.name}</b> بمبلغ <b className="num">{formatIQD(toDelete.amount)}</b>؟
              {toDelete.shared_group_id && (
                <p className="mt-2 text-accent">هذا مصروف مشترك — سيُحذف من المحلين معاً.</p>
              )}
            </>
          )
        }
        confirmText="حذف"
        onConfirm={doDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

// ======================= التقرير =======================
function ReportTab({ shopId, from, to }: { shopId: number; from: string; to: string }) {
  const { data, error, loading, reload } = useAsync(() => reportShop(shopId, from, to), [shopId, from, to]);
  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;
  return <ShopReportView r={data} />;
}

export function ShopReportView({ r }: { r: ShopReport }) {
  const [itemsView, setItemsView] = useState<'categories' | 'items'>('categories');
  return (
    <div className="space-y-4">
      <ExportBar
        baseName={`تقرير ${r.shop.name} ${r.from} - ${r.to}`}
        printable={() => <PrintableShopReport r={r} />}
        excel={() => shopReportToExcel(r)}
        summary={() => shopSummaryText(r)}
      />

      <div className={`card shine text-center ${r.net >= 0 ? 'border-profit/40' : 'border-loss/40'}`}>
        <div className="mb-1 text-sm font-bold text-muted">
          <NetLabel value={r.net} />
        </div>
        <NetValue value={r.net} className="text-4xl" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="إجمالي الإيرادات" value={formatIQD(r.revenue.total)} tone="accent" icon={<Wallet className="icon-sm" />} sub={`${r.revenue.days} يوم مسجّل`} />
        <StatCard label="نقد" value={formatIQD(r.revenue.cash)} />
        <StatCard label="التطبيقات" value={formatIQD(r.revenue.delivery)} />
        <StatCard label="المبيعات" value={formatIQD(r.revenue.sales ?? r.revenue.total)} />
        {r.revenue.extra_income > 0 && <StatCard label="زيادة (وارد)" value={formatIQD(r.revenue.extra_income)} tone="profit" />}
        {r.revenue.surplus > 0 && <StatCard label="زيادة في الصندوق" value={formatIQD(r.revenue.surplus)} tone="profit" />}
        {r.revenue.credit > 0 && <StatCard label="آجل (قديم)" value={formatIQD(r.revenue.credit)} />}
        {r.expenses.wages > 0 && <StatCard label="أجور العمال" value={formatIQD(r.expenses.wages)} tone="loss" />}
        {r.expenses.day_expenses > 0 && <StatCard label="مصاريف اليوم" value={formatIQD(r.expenses.day_expenses)} tone="loss" />}
        {r.expenses.shortage > 0 && <StatCard label="نقص في الصندوق" value={formatIQD(r.expenses.shortage)} tone="loss" />}
        {r.expenses.deficit > 0 && <StatCard label="نقص (عجز)" value={formatIQD(r.expenses.deficit)} tone="loss" />}
        <StatCard label="إجمالي المصاريف" value={formatIQD(r.expenses.total)} tone="loss" icon={<Receipt className="icon-sm" />} sub={`${r.expenses.count} حركة`} />
        <StatCard label="مصاريف سريعة" value={formatIQD(r.expenses.quick)} />
        <StatCard label="مشتريات" value={formatIQD(r.expenses.purchase)} />
        <StatCard label="منها مشتركة" value={formatIQD(r.expenses.shared)} />
      </div>

      <DailyTable daily={r.daily} title={`الحركة اليومية — ${r.shop.name}`} />

      {(r.apps?.length ?? 0) > 0 && (
        <div className="card">
          <h3 className="mb-3 font-extrabold">التطبيقات</h3>
          <BarList rows={r.apps.map((a) => ({ label: a.name, value: a.amount }))} />
        </div>
      )}

      <BalanceCard r={r} />

      <div className="grid grid-cols-2 gap-3">
        <StatCard label="مشتريات آجلة في الفترة" value={formatIQD(r.expenses.credit)} icon={<Clock className="icon-sm" />} sub="محسوبة ضمن المصاريف" />
        <StatCard label="تسديدات للموردين في الفترة" value={formatIQD(r.supplier_payments)} sub="ليست مصروفاً جديداً" />
        <StatCard big label="المتبقي للموردين الآن (الذمم)" value={formatIQD(r.payables)} tone={r.payables > 0 ? 'loss' : 'default'} />
      </div>

      <div className="card">
        <h3 className="mb-3 flex items-center gap-2 font-extrabold">
          <TrendingUp className="icon text-accent" /> الرسم البياني اليومي
        </h3>
        <DailyChart data={r.daily} />
      </div>

      {r.top_expenses.length > 0 && (
        <div className="card">
          <h3 className="mb-3 font-extrabold">أعلى بنود الصرف</h3>
          <BarList
            rows={r.top_expenses.map((e) => ({
              label: e.name,
              value: e.amount,
              sub: `${e.kind === 'quick' ? 'سريع' : 'مشتريات'} × ${e.count}`,
            }))}
          />
        </div>
      )}

      <div className="card">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-extrabold">المبيعات من ملفات Excel</h3>
          <Segmented
            className="!p-0.5"
            value={itemsView}
            onChange={setItemsView}
            options={[
              { value: 'categories', label: 'حسب القسم' },
              { value: 'items', label: 'حسب المادة' },
            ]}
          />
        </div>
        {r.categories.length === 0 ? (
          <p className="py-6 text-center text-muted">لا توجد بيانات مواد لهذه الفترة (تظهر عند استيراد ملفات الكاشير).</p>
        ) : itemsView === 'categories' ? (
          <>
            <DonutChart data={r.categories.map((c) => ({ name: c.category, value: c.amount }))} />
            <div className="overflow-x-auto scrollbar-thin">
              <table className="table">
                <thead>
                  <tr>
                    <th>القسم</th>
                    <th>عدد المواد</th>
                    <th>الكمية</th>
                    <th>المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  {r.categories.map((c) => (
                    <tr key={c.category}>
                      <td className="font-bold">{c.category}</td>
                      <td className="num">{c.items}</td>
                      <td className="num">{formatQty(c.qty)}</td>
                      <td className="num">{formatIQD(c.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="table">
              <thead>
                <tr>
                  <th>المادة</th>
                  <th>القسم</th>
                  <th>الكمية</th>
                  <th>المبلغ</th>
                </tr>
              </thead>
              <tbody>
                {r.items.map((i, k) => (
                  <tr key={k}>
                    <td className="font-bold">{i.item}</td>
                    <td className="text-muted">{i.category}</td>
                    <td className="num">{formatQty(i.qty)}</td>
                    <td className="num">{formatIQD(i.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/** النقد المسلَّم ليوم = الجرد إن وُجد، وإلا المبيعات − التطبيقات − الأجور − المصاريف + الوارد + الزيادة − النقص */
function handoverOf(r: Revenue): number {
  if (r.cash_counted != null) return r.cash_counted;
  return (r.sales ?? r.total) - r.delivery - (r.wages ?? 0) - (r.day_expenses ?? 0) + (r.extra_income ?? 0) - (r.deficit ?? 0) + (r.surplus ?? 0) - (r.shortage ?? 0) - (r.credit ?? 0);
}

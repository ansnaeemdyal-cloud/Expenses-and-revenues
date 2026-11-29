import { useState } from 'react';
import { RotateCcw, Link2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { listDeleted, restoreExpense, restoreRevenue, restoreSupplierPayment } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { formatDate, formatDateTime } from '../lib/dates';
import { formatIQD } from '../lib/format';
import { Page } from '../components/Layout';
import { EmptyState, ErrorBox, PageLoader, Segmented, Spinner } from '../components/ui';

export default function TrashPage() {
  const toast = useToast();
  const { shopById } = useAuth();
  const [tab, setTab] = useState<'revenues' | 'expenses' | 'payments'>('revenues');
  const { data, error, loading, reload } = useAsync(listDeleted, []);
  const [busyId, setBusyId] = useState<string | null>(null);

  const restore = async (kind: 'revenue' | 'expense' | 'payment', id: string) => {
    setBusyId(id);
    try {
      if (kind === 'revenue') await restoreRevenue(id);
      else if (kind === 'payment') await restoreSupplierPayment(id);
      else await restoreExpense(id);
      toast('تم الاسترجاع');
      reload();
    } catch (e) {
      const msg = errorMessage(e);
      toast(msg.includes('نفس اليوم') ? 'لا يمكن الاسترجاع: يوجد إيراد آخر لنفس المحل في نفس اليوم. احذفه أولاً.' : msg, 'error');
    } finally {
      setBusyId(null);
    }
  };

  // المصاريف المشتركة: نعرض كل مجموعة مرة واحدة
  const expenses = (data?.expenses ?? []).filter(
    (e, i, arr) => !e.shared_group_id || arr.findIndex((x) => x.shared_group_id === e.shared_group_id) === i,
  );

  return (
    <Page title="المحذوفات" subtitle="استرجاع السجلات المحذوفة" backTo="/">
      <div className="space-y-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'revenues', label: `الإيرادات (${data?.revenues.length ?? 0})` },
            { value: 'expenses', label: `المصاريف (${expenses.length})` },
            { value: 'payments', label: `التسديدات (${data?.payments.length ?? 0})` },
          ]}
        />
        {loading && !data ? (
          <PageLoader />
        ) : error ? (
          <ErrorBox message={error} onRetry={reload} />
        ) : tab === 'payments' ? (
          !data?.payments.length ? (
            <EmptyState text="لا توجد تسديدات محذوفة" />
          ) : (
            <ul className="space-y-2">
              {data.payments.map((p) => (
                <li key={p.id} className="card flex items-center gap-3 !p-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">تسديد — {p.supplier?.name}</div>
                    <div className="text-sm text-muted">
                      {shopById(p.shop_id)?.name} — {formatDate(p.pay_date)}
                    </div>
                    <div className="num text-start font-extrabold text-profit">{formatIQD(p.amount)}</div>
                    <div className="text-xs text-muted">
                      حُذف: <span className="num">{p.deleted_at && formatDateTime(p.deleted_at)}</span>
                    </div>
                  </div>
                  <button className="btn-ghost" onClick={() => restore('payment', p.id)} disabled={busyId !== null}>
                    {busyId === p.id ? <Spinner /> : <RotateCcw className="icon text-profit" />} استرجاع
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : tab === 'revenues' ? (
          !data?.revenues.length ? (
            <EmptyState text="لا توجد إيرادات محذوفة" />
          ) : (
            <ul className="space-y-2">
              {data.revenues.map((r) => (
                <li key={r.id} className="card flex items-center gap-3 !p-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">
                      {shopById(r.shop_id)?.name} — {formatDate(r.rev_date)}
                    </div>
                    <div className="num text-start font-extrabold text-gradient">{formatIQD(r.total)}</div>
                    <div className="text-xs text-muted">
                      حُذف: <span className="num">{r.deleted_at && formatDateTime(r.deleted_at)}</span>
                    </div>
                  </div>
                  <button className="btn-ghost" onClick={() => restore('revenue', r.id)} disabled={busyId !== null}>
                    {busyId === r.id ? <Spinner /> : <RotateCcw className="icon text-profit" />} استرجاع
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : !expenses.length ? (
          <EmptyState text="لا توجد مصاريف محذوفة" />
        ) : (
          <ul className="space-y-2">
            {expenses.map((e) => (
              <li key={e.id} className="card flex items-center gap-3 !p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-bold">
                    {e.name}
                    {e.shared_group_id && (
                      <span className="badge-accent">
                        <Link2 className="icon-sm" /> مشترك
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-muted">
                    {shopById(e.shop_id)?.name} — {formatDate(e.exp_date)}
                  </div>
                  <div className="num text-start font-extrabold text-loss">{formatIQD(e.amount)}</div>
                  <div className="text-xs text-muted">
                    حُذف: <span className="num">{e.deleted_at && formatDateTime(e.deleted_at)}</span>
                  </div>
                </div>
                <button className="btn-ghost" onClick={() => restore('expense', e.id)} disabled={busyId !== null}>
                  {busyId === e.id ? <Spinner /> : <RotateCcw className="icon text-profit" />} استرجاع
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Page>
  );
}

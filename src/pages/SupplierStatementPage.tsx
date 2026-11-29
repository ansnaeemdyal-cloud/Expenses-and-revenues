import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { HandCoins, Pencil, Trash2, Link2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { deleteSupplierPayment, supplierStatement } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { formatDate } from '../lib/dates';
import { formatIQD, formatNumber } from '../lib/format';
import { statementDescription, statementToExcel } from '../lib/export/excel';
import { statementSummaryText } from '../lib/summary';
import { Page } from '../components/Layout';
import { ConfirmDialog, EmptyState, ErrorBox, PageLoader, StatCard } from '../components/ui';
import { ExportBar } from '../components/ExportBar';
import { PrintableStatement } from '../components/Printable';
import { PaymentModal } from '../components/PaymentModal';
import type { StatementRow } from '../types';

/** كشف حساب مورد: مدين = شراء آجل، دائن = تسديد، مع الرصيد التراكمي */
export default function SupplierStatementPage() {
  const { shopId: sid, supplierId } = useParams();
  const shopId = Number(sid);
  const { canEditShop, shopById } = useAuth();
  const canEdit = canEditShop(shopId);
  const toast = useToast();
  const { data: st, error, loading, reload } = useAsync(() => supplierStatement(supplierId!), [supplierId]);
  const [paying, setPaying] = useState<StatementRow | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<StatementRow | null>(null);
  const [busy, setBusy] = useState(false);

  // الرصيد التراكمي، ثم العرض من الأحدث للأقدم
  const rows = useMemo(() => {
    let running = 0;
    return (st?.rows ?? []).map((r) => ({ ...r, running: (running += r.debit - r.credit) })).reverse();
  }, [st]);

  const doDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteSupplierPayment(toDelete.id);
      toast('تم حذف التسديد');
      setToDelete(null);
      reload();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title={st ? `كشف حساب: ${st.supplier.name}` : 'كشف حساب'} subtitle={shopById(shopId)?.name} backTo={`/shop/${shopId}?tab=suppliers`}>
      {loading && !st ? (
        <PageLoader />
      ) : error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : st ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard big label="المتبقي في الذمة" value={formatIQD(st.balance)} tone={st.balance > 0 ? 'loss' : 'profit'} />
            <StatCard label="المشتريات الآجلة (مدين)" value={formatIQD(st.purchases)} />
            <StatCard label="التسديدات (دائن)" value={formatIQD(st.payments)} />
          </div>

          {canEdit && st.balance > 0 && (
            <button className="btn-primary w-full text-lg" onClick={() => setPaying('new')}>
              <HandCoins className="icon" /> تسجيل تسديد
            </button>
          )}

          <ExportBar
            baseName={`كشف حساب ${st.supplier.name} - ${st.supplier.shop_name}`}
            printable={() => <PrintableStatement st={st} />}
            excel={() => statementToExcel(st)}
            summary={() => statementSummaryText(st)}
          />

          {!rows.length ? (
            <EmptyState text="لا توجد حركات" />
          ) : (
            <ul className="space-y-2">
              {rows.map((r) => (
                <li key={r.type + r.id} className="card !p-4 animate-fade-up">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`badge ${r.type === 'payment' ? 'border-profit/40 text-profit' : 'border-loss/40 text-loss'}`}>
                          {r.type === 'payment' ? 'تسديد (دائن)' : 'شراء آجل (مدين)'}
                        </span>
                        {r.shared && (
                          <span className="badge-accent">
                            <Link2 className="icon-sm" /> مشترك
                          </span>
                        )}
                        <span className="num text-sm text-muted">{formatDate(r.d)}</span>
                      </div>
                      <div className="mt-1 font-bold">{statementDescription(r)}</div>
                      {r.note && <p className="text-sm text-muted">📝 {r.note}</p>}
                      <div className="mt-1 text-xs text-muted">
                        الرصيد بعد الحركة: <span className="num font-bold text-fg">{formatNumber(r.running)}</span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className={`num whitespace-nowrap text-lg font-extrabold ${r.type === 'payment' ? 'text-profit' : 'text-loss'}`}>
                        {r.type === 'payment' ? `-${formatIQD(r.credit)}` : `+${formatIQD(r.debit)}`}
                      </span>
                      {canEdit &&
                        (r.type === 'payment' ? (
                          <div className="flex gap-1">
                            <button className="btn-icon hover:bg-fg/10" onClick={() => setPaying(r)} aria-label="تعديل التسديد">
                              <Pencil className="icon-sm" />
                            </button>
                            <button className="btn-icon text-loss hover:bg-loss/10" onClick={() => setToDelete(r)} aria-label="حذف التسديد">
                              <Trash2 className="icon-sm" />
                            </button>
                          </div>
                        ) : (
                          <Link to={`/shop/${shopId}/expense/${r.id}`} className="btn-icon hover:bg-fg/10" aria-label="تعديل الشراء">
                            <Pencil className="icon-sm" />
                          </Link>
                        ))}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {paying && st && (
        <PaymentModal
          supplierId={st.supplier.id}
          supplierName={st.supplier.name}
          remaining={st.balance}
          existing={paying === 'new' ? null : { id: paying.id, pay_date: paying.d, amount: paying.credit, note: paying.note }}
          onClose={() => setPaying(null)}
          onSaved={() => {
            setPaying(null);
            reload();
          }}
        />
      )}
      <ConfirmDialog
        open={!!toDelete}
        danger
        busy={busy}
        title="حذف التسديد"
        message={toDelete && <>حذف تسديد بمبلغ <b className="num">{formatIQD(toDelete.credit)}</b> بتاريخ {formatDate(toDelete.d)}؟ سيعود المبلغ إلى ذمة المورد. يمكن للمالك استرجاعه.</>}
        confirmText="حذف"
        onConfirm={doDelete}
        onCancel={() => setToDelete(null)}
      />
    </Page>
  );
}

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, HandCoins, Search, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { supplierBalances } from '../lib/api';
import { formatDate } from '../lib/dates';
import { formatIQD, formatNumber } from '../lib/format';
import { suppliersToExcel } from '../lib/export/excel';
import { suppliersSummaryText } from '../lib/summary';
import { EmptyState, ErrorBox, PageLoader, StatCard } from './ui';
import { ExportBar } from './ExportBar';
import { PrintableSuppliers } from './Printable';
import { PaymentModal } from './PaymentModal';
import type { SupplierBalance } from '../types';

/** الموردون والذمم لمحل: المتبقي = المشتريات الآجلة − التسديدات */
export function SuppliersTab({ shopId, canEdit }: { shopId: number; canEdit: boolean }) {
  const { shopById } = useAuth();
  const shopName = shopById(shopId)?.name ?? '';
  const { data, error, loading, reload } = useAsync(() => supplierBalances(shopId), [shopId]);
  const [q, setQ] = useState('');
  const [paying, setPaying] = useState<SupplierBalance | null>(null);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data ?? []).filter((r) => !t || r.name.toLowerCase().includes(t));
  }, [data, q]);

  const total = (data ?? []).reduce((a, r) => ({ p: a.p + r.purchases, pay: a.pay + r.payments, b: a.b + r.balance }), { p: 0, pay: 0, b: 0 });

  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard big label="المتبقي للموردين (الذمم)" value={formatIQD(total.b)} tone={total.b > 0 ? 'loss' : 'default'} icon={<Users className="icon-sm" />} />
        <StatCard label="المشتريات الآجلة" value={formatIQD(total.p)} />
        <StatCard label="التسديدات" value={formatIQD(total.pay)} />
      </div>

      {(data?.length ?? 0) > 0 && (
        <ExportBar
          baseName={`ذمم الموردين ${shopName}`}
          printable={() => <PrintableSuppliers shopName={shopName} rows={data ?? []} />}
          excel={() => suppliersToExcel(shopName, data ?? [])}
          summary={() => suppliersSummaryText(shopName, data ?? [])}
        />
      )}

      {(data?.length ?? 0) > 5 && (
        <div className="relative">
          <Search className="icon pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input pr-12" placeholder="بحث عن مورد" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}

      {!data?.length ? (
        <EmptyState text="لا يوجد موردون بعد. عند تسجيل مشتريات «آجل» يُضاف المورد هنا تلقائياً." />
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.supplier_id} className="card !p-4 animate-fade-up">
              <div className="flex items-center gap-3">
                <Link to={`/shop/${shopId}/suppliers/${r.supplier_id}`} className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-lg font-bold">{r.name}</span>
                    {r.balance === 0 && <span className="badge border-profit/40 text-profit">مسدَّد</span>}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    آجل <span className="num">{formatNumber(r.purchases)}</span> · مسدَّد <span className="num">{formatNumber(r.payments)}</span>
                    {r.last_date && <> · آخر حركة <span className="num">{formatDate(r.last_date)}</span></>}
                  </div>
                </Link>
                <div className="text-end">
                  <div className={`num text-lg font-extrabold ${r.balance > 0 ? 'text-loss' : 'text-profit'}`}>{formatIQD(r.balance)}</div>
                  <div className="text-xs text-muted">المتبقي</div>
                </div>
                <ChevronLeft className="icon shrink-0 text-muted" />
              </div>
              {canEdit && r.balance > 0 && (
                <button className="btn-ghost mt-3 w-full !min-h-[2.5rem] text-sm" onClick={() => setPaying(r)}>
                  <HandCoins className="icon-sm text-profit" /> تسجيل تسديد
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {paying && (
        <PaymentModal
          supplierId={paying.supplier_id}
          supplierName={paying.name}
          remaining={paying.balance}
          onClose={() => setPaying(null)}
          onSaved={() => {
            setPaying(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

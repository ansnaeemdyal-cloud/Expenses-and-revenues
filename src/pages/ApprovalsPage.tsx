import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { listRevenuesByStatus, postRevenues } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { formatDateLong } from '../lib/dates';
import { formatIQD, formatNumber } from '../lib/format';
import { Page } from '../components/Layout';
import { ConfirmDialog, EmptyState, ErrorBox, PageLoader, Segmented, Spinner } from '../components/ui';
import { RevenueStatusBadge } from '../components/RevenueStatusBadge';
import { ReviewActions } from '../components/ReviewActions';
import type { Revenue, RevenueStatus } from '../types';

type Tab = 'pending' | 'approved' | 'rejected';

/** الاعتماد والترحيل (المالك والأدمن): مراجعة ما يرسله العمال، ثم الترحيل لقفله */
export default function ApprovalsPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('pending');
  const { data, error, loading, reload } = useAsync(() => listRevenuesByStatus(['pending', 'approved', 'rejected']), []);
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const by = (s: RevenueStatus) => (data ?? []).filter((r) => r.status === s);
  const rows = by(tab);

  const postAll = async () => {
    setBusy(true);
    try {
      const n = await postRevenues(by('approved').map((r) => r.id));
      toast(`تم ترحيل ${n} يوم 🔒`);
      setConfirmAll(false);
      reload();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title="الاعتماد والترحيل" backTo="/">
      <div className="space-y-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pending', label: `بانتظار (${by('pending').length})` },
            { value: 'approved', label: `معتمد (${by('approved').length})` },
            { value: 'rejected', label: `مرفوض (${by('rejected').length})` },
          ]}
        />
        <p className="text-xs text-muted">
          {tab === 'pending' && 'أيام أرسلها العمال: اعتمد أو ارفض مع السبب، أو رحّل مباشرة.'}
          {tab === 'approved' && 'أيام معتمدة جاهزة للترحيل. بعد الترحيل لا يعدّلها إلا الأدمن.'}
          {tab === 'rejected' && 'أيام مرفوضة تنتظر تصحيح العامل.'}
        </p>

        {tab === 'approved' && by('approved').length > 1 && (
          <button className="btn-primary w-full" onClick={() => setConfirmAll(true)} disabled={busy}>
            {busy ? <Spinner /> : <Lock className="icon" />} ترحيل كل المعتمد ({by('approved').length})
          </button>
        )}

        {loading && !data ? (
          <PageLoader />
        ) : error ? (
          <ErrorBox message={error} onRetry={reload} />
        ) : rows.length === 0 ? (
          <EmptyState text={tab === 'pending' ? 'لا يوجد شيء بانتظار الاعتماد 👍' : 'لا يوجد'} />
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <ApprovalCard key={r.id} r={r} onDone={reload} />
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={confirmAll}
        title="ترحيل كل المعتمد"
        message={<>سيتم ترحيل {by('approved').length} يوم، وبعدها لا يعدّلها إلا الأدمن. متابعة؟</>}
        confirmText="ترحيل الكل"
        busy={busy}
        onConfirm={postAll}
        onCancel={() => setConfirmAll(false)}
      />
    </Page>
  );
}

function ApprovalCard({ r, onDone }: { r: Revenue; onDone: () => void }) {
  return (
    <li className="card !p-4 animate-fade-up">
      <Link to={`/shop/${r.shop_id}/revenue/${r.id}`} className="block">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-extrabold">{r.shop?.name}</span>
          <RevenueStatusBadge status={r.status} />
        </div>
        <div className="text-sm text-muted">{formatDateLong(r.rev_date)}</div>
        <div className="num mt-1 text-start text-xl font-extrabold text-gradient">{formatIQD(r.total)}</div>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <span>المبيعات <b className="num text-fg">{formatNumber(r.sales)}</b></span>
          {r.day_expenses > 0 && <span>المصاريف <b className="num text-loss">{formatNumber(r.day_expenses)}</b></span>}
          {r.wages > 0 && <span>الأجور <b className="num text-loss">{formatNumber(r.wages)}</b></span>}
          {r.delivery > 0 && <span>التطبيقات <b className="num text-fg">{formatNumber(r.delivery)}</b></span>}
          {r.shortage > 0 && <span>نقص بالصندوق <b className="num text-loss">{formatNumber(r.shortage)}</b></span>}
          {r.surplus > 0 && <span>زيادة بالصندوق <b className="num text-profit">{formatNumber(r.surplus)}</b></span>}
          {r.cash_counted != null && <span>الجرد <b className="num text-fg">{formatNumber(r.cash_counted)}</b></span>}
        </div>
        {r.status === 'rejected' && r.review_note && <p className="mt-1 text-sm text-loss">سبب الرفض: {r.review_note}</p>}
      </Link>
      <div className="mt-3 border-t border-line/10 pt-3">
        <ReviewActions r={r} onDone={onDone} />
      </div>
    </li>
  );
}

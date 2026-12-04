import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronLeft, Filter } from 'lucide-react';
import { useAsync } from '../hooks/useAsync';
import { listAudit } from '../lib/api';
import { supabase } from '../lib/supabase';
import { formatDateTime } from '../lib/dates';
import { Page } from '../components/Layout';
import { EmptyState, ErrorBox, PageLoader } from '../components/ui';
import type { AuditEntry } from '../types';

const TABLES: Record<string, string> = {
  revenues: 'الإيرادات',
  expenses: 'المصاريف',
  shops: 'المحلات',
  users: 'المستخدمون',
  suppliers: 'الموردون',
  supplier_payments: 'تسديدات الموردين',
  app_config: 'تحديث التطبيق',
  delivery_apps: 'تطبيقات التوصيل',
  impersonation_sessions: 'الدخول كمستخدم',
};

const END_REASONS: Record<string, string> = {
  manual: 'رجوع لحسابه',
  logout: 'تسجيل خروج',
  idle: 'خمول 30 دقيقة',
  replaced: 'بدأ جلسة أخرى',
};

const ACTIONS: Record<AuditEntry['action'], { label: string; cls: string }> = {
  INSERT: { label: 'إضافة', cls: 'border-profit/40 bg-profit/15 text-profit' },
  UPDATE: { label: 'تعديل', cls: 'border-accent/40 bg-accent/15 text-accent' },
  DELETE: { label: 'حذف', cls: 'border-loss/40 bg-loss/15 text-loss' },
  RESTORE: { label: 'استرجاع', cls: 'border-sky-400/40 bg-sky-400/15 text-sky-400' },
  ADMIN: { label: 'إدارة', cls: 'border-fuchsia-400/40 bg-fuchsia-400/15 text-fuchsia-400' },
  IMPERSONATE_START: { label: 'بدء دخول كمستخدم', cls: 'border-orange-400/50 bg-orange-400/15 text-orange-400' },
  IMPERSONATE_END: { label: 'نهاية دخول كمستخدم', cls: 'border-orange-400/50 bg-orange-400/10 text-orange-400' },
};

/** من نفّذ العملية: نصٌّ واضح عند التنفيذ نيابةً عن مستخدم */
function actorText(e: AuditEntry): string {
  const user = e.user_name ?? 'غير معروف';
  const admin = e.acted_by_name ?? 'الأدمن';
  if (e.action === 'IMPERSONATE_START') return `${admin} دخل كـ ${user}`;
  if (e.action === 'IMPERSONATE_END') {
    const reason = END_REASONS[(e.new_data?.end_reason as string) ?? ''];
    return `${admin} أنهى الدخول كـ ${user}${reason ? ` (${reason})` : ''}`;
  }
  if (e.acted_by) return `نفّذها ${admin} نيابةً عن ${user}`;
  return user;
}

const FIELD_NAMES: Record<string, string> = {
  rev_date: 'التاريخ',
  exp_date: 'التاريخ',
  total: 'الإجمالي',
  delivery: 'التطبيقات',
  sales: 'المبيعات',
  wages: 'أجور العمال',
  day_expenses: 'مجموع المصاريف',
  shortage: 'نقص في الصندوق',
  surplus: 'زيادة في الصندوق',
  cash_counted: 'جرد النقد',
  extra_income: 'زيادة (وارد)',
  deficit: 'نقص (عجز)',
  status: 'الحالة',
  review_note: 'ملاحظة المراجعة',
  reviewed_at: 'وقت الاعتماد',
  posted_at: 'وقت الترحيل',
  extra_income_note: 'ملاحظة الوارد',
  auto_kind: 'من تسليم اليوم',
  revenue_id: 'إيراد اليوم',
  credit: 'آجل',
  cash: 'نقد',
  note: 'ملاحظة',
  source: 'المصدر',
  name: 'الاسم',
  kind: 'النوع',
  quantity: 'الكمية',
  unit: 'الوحدة',
  amount: 'المبلغ',
  shop_id: 'المحل',
  shared_group_id: 'مجموعة المشترك',
  admin_name: 'الأدمن',
  target_name: 'المستخدم',
  started_at: 'البداية',
  ended_at: 'النهاية',
  end_reason: 'سبب الانتهاء',
  deleted_at: 'وقت الحذف',
  full_name: 'الاسم',
  role: 'الدور',
  active: 'مفعّل',
  can_view_total: 'يرى الإجمالي',
  shops: 'المحلات',
  op: 'العملية',
  payment_method: 'طريقة الدفع',
  supplier_id: 'المورد',
  pay_date: 'تاريخ التسديد',
  opening_debit: 'رصيد افتتاحي مدين',
  opening_credit: 'رصيد افتتاحي دائن',
  opening_date: 'تاريخ الرصيد الافتتاحي',
  latest_version_code: 'آخر إصدار',
  latest_version_name: 'اسم الإصدار',
  min_version_code: 'أقل إصدار مسموح',
  apk_url: 'رابط APK',
  release_notes: 'ملاحظات الإصدار',
};
const HIDDEN = new Set(['updated_at', 'updated_by', 'created_at', 'created_by', 'deleted_by', 'id', 'acted_by', 'admin_id', 'target_id']);
const PAGE_SIZE = 40;

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function Diff({ e }: { e: AuditEntry }) {
  const keys = [...new Set([...Object.keys(e.old_data ?? {}), ...Object.keys(e.new_data ?? {})])].filter((k) => !HIDDEN.has(k));
  const changed = keys.filter((k) => e.action !== 'UPDATE' || JSON.stringify(e.old_data?.[k]) !== JSON.stringify(e.new_data?.[k]));
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="table text-xs">
        <thead>
          <tr>
            <th>الحقل</th>
            <th>القيمة القديمة</th>
            <th>القيمة الجديدة</th>
          </tr>
        </thead>
        <tbody>
          {changed.map((k) => (
            <tr key={k}>
              <td className="font-bold">{FIELD_NAMES[k] ?? k}</td>
              <td className="max-w-[14rem] break-words text-loss/90">{show(e.old_data?.[k])}</td>
              <td className="max-w-[14rem] break-words text-profit">{show(e.new_data?.[k])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AuditLogPage() {
  const [table, setTable] = useState('');
  const [action, setAction] = useState('');
  const [userId, setUserId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [users, setUsers] = useState<{ id: string; full_name: string }[]>([]);

  useEffect(() => {
    supabase
      .from('profiles')
      .select('id, full_name')
      .order('full_name')
      .then(({ data }) => setUsers((data ?? []) as { id: string; full_name: string }[]));
  }, []);

  useEffect(() => setPage(0), [table, action, userId, from, to]);

  const { data, error, loading, reload } = useAsync(
    () => listAudit({ table, action, userId, from, to, page, pageSize: PAGE_SIZE }),
    [table, action, userId, from, to, page],
  );
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <Page title="سجل التعديلات" backTo="/">
      <div className="space-y-4">
        <div className="card space-y-3 !p-3">
          <div className="flex items-center gap-2 text-sm font-bold text-muted">
            <Filter className="icon-sm" /> تصفية
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <select className="input" value={table} onChange={(e) => setTable(e.target.value)} aria-label="الجدول">
              <option value="">كل الجداول</option>
              {Object.entries(TABLES).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select className="input" value={action} onChange={(e) => setAction(e.target.value)} aria-label="العملية">
              <option value="">كل العمليات</option>
              {Object.entries(ACTIONS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
            <select className="input col-span-2 sm:col-span-1" value={userId} onChange={(e) => setUserId(e.target.value)} aria-label="المستخدم">
              <option value="">كل المستخدمين</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.full_name}</option>
              ))}
            </select>
            <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="من تاريخ" />
            <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="إلى تاريخ" />
          </div>
        </div>

        {loading && !data ? (
          <PageLoader />
        ) : error ? (
          <ErrorBox message={error} onRetry={reload} />
        ) : !data?.rows.length ? (
          <EmptyState text="لا توجد سجلات" />
        ) : (
          <>
            <ul className="space-y-2">
              {data.rows.map((e) => {
                const a = ACTIONS[e.action];
                const label = e.table_name === 'impersonation_sessions' ? '' :
                  (e.new_data?.name as string) ??
                  (e.old_data?.name as string) ??
                  (e.new_data?.full_name as string) ??
                  (e.old_data?.full_name as string) ??
                  (e.new_data?.rev_date as string) ??
                  (e.old_data?.rev_date as string) ??
                  '';
                const amount = (e.new_data?.total ?? e.new_data?.amount ?? e.old_data?.total ?? e.old_data?.amount) as number | undefined;
                return (
                  <li key={e.id} className="card !p-0">
                    <button className="flex w-full items-center gap-3 p-3 text-start" onClick={() => setOpen(open === e.id ? null : e.id)}>
                      <span className={`badge ${a.cls}`}>{a.label}</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold">
                          {TABLES[e.table_name] ?? e.table_name}
                          {label && <span className="font-normal text-muted"> — {label}</span>}
                          {amount != null && <span className="num ms-2 text-sm text-muted">({Number(amount).toLocaleString('en-US')})</span>}
                        </div>
                        <div className={`text-xs ${e.acted_by ? 'font-bold text-orange-400' : 'text-muted'}`}>
                          {actorText(e)} · <span className="num">{formatDateTime(e.at)}</span>
                        </div>
                      </div>
                      <ChevronDown className={`icon shrink-0 text-muted transition-transform ${open === e.id ? 'rotate-180' : ''}`} />
                    </button>
                    {open === e.id && (
                      <div className="border-t border-line/10 p-3">
                        <Diff e={e} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-center gap-3">
              <button className="btn-icon glass" disabled={page === 0} onClick={() => setPage((p) => p - 1)} aria-label="السابق">
                <ChevronRight className="icon" />
              </button>
              <span className="text-sm text-muted">
                صفحة <span className="num">{page + 1}</span> من <span className="num">{pages}</span> (<span className="num">{data.total}</span> سجل)
              </span>
              <button className="btn-icon glass" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)} aria-label="التالي">
                <ChevronLeft className="icon" />
              </button>
            </div>
          </>
        )}
      </div>
    </Page>
  );
}

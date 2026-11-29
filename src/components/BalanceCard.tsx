import { Scale, Info } from 'lucide-react';
import { formatDate } from '../lib/dates';
import { formatIQD } from '../lib/format';
import type { ShopReport } from '../types';

/** رصيد بصيغة مدين/دائن: الموجب لصالح المحل (مدين)، والسالب على المحل (دائن) */
export function balanceLabel(n: number): string {
  if (n === 0) return 'متوازن';
  return n > 0 ? 'مدين — لصالح المحل' : 'دائن — على المحل';
}

export const BALANCE_EXPLANATION =
  'مدين = ما للمحل (نقد وأرصدة وأموال عند الآخرين). دائن = ما على المحل (ديون والتزامات). ' +
  'الرصيد = المدين − الدائن: إن كان موجباً فهو لصالح المحل (مدين)، وإن كان سالباً فهو على المحل (دائن).';

function Row({ label, value, sub, strong }: { label: string; value: number; sub?: string; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-2.5 ${strong ? 'text-lg' : ''}`}>
      <div className="min-w-0">
        <div className={strong ? 'font-extrabold' : 'font-bold'}>{label}</div>
        {sub && <div className="text-xs text-muted">{sub}</div>}
      </div>
      <div className="text-end">
        <div className={`num font-extrabold ${value > 0 ? 'text-profit' : value < 0 ? 'text-loss' : ''}`}>
          {value < 0 ? `-${formatIQD(-value)}` : formatIQD(value)}
        </div>
        <div className="text-xs text-muted">{balanceLabel(value)}</div>
      </div>
    </div>
  );
}

export function BalanceCard({ r }: { r: ShopReport }) {
  const b = r.balance;
  if (!b) return null;
  const openingSub = b.opening_date
    ? `بتاريخ ${formatDate(b.opening_date)} — مدين ${formatIQD(b.opening_debit)} / دائن ${formatIQD(b.opening_credit)}`
    : `بدون تاريخ (من البداية) — مدين ${formatIQD(b.opening_debit)} / دائن ${formatIQD(b.opening_credit)}`;

  return (
    <div className="card">
      <h3 className="mb-1 flex items-center gap-2 font-extrabold">
        <Scale className="icon text-accent" /> الرصيد (افتتاحي ← صافي الفترة ← ختامي)
      </h3>

      {b.before_opening ? (
        <p className="py-3 text-sm text-muted">
          هذه الفترة قبل تاريخ الرصيد الافتتاحي ({b.opening_date && formatDate(b.opening_date)})، لذلك لا يُحسب لها رصيد.
        </p>
      ) : (
        <div className="divide-y divide-line/10">
          <Row label="الرصيد الافتتاحي" value={b.opening_net} sub={openingSub} />
          {b.carried_net !== 0 && (
            <Row
              label="الحركة قبل بداية الفترة"
              value={b.carried_net}
              sub={b.opening_date ? `من ${formatDate(b.opening_date)} حتى ${formatDate(r.from)} (غير شامل)` : `كل ما قبل ${formatDate(r.from)}`}
            />
          )}
          <Row
            label="صافي الفترة"
            value={b.period_net}
            sub={b.clamped && b.effective_from ? `من تاريخ الرصيد الافتتاحي ${formatDate(b.effective_from)}` : 'الإيرادات − المصاريف'}
          />
          <Row label="الرصيد الختامي" value={b.closing ?? 0} sub={`في نهاية ${formatDate(r.to)}`} strong />
        </div>
      )}

      <p className="mt-2 flex items-start gap-2 rounded-2xl bg-fg/5 p-3 text-xs leading-relaxed text-muted">
        <Info className="icon-sm mt-0.5 shrink-0" />
        <span>{BALANCE_EXPLANATION}</span>
      </p>
    </div>
  );
}

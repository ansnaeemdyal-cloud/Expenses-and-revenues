import { CheckCircle2, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { computeClosing } from '../lib/closing';
import { formatIQD, formatNumber, parseAmount } from '../lib/format';
import { Field, MoneyInput } from './ui';

/** قيم الحقول كما يكتبها المستخدم (نصوص بفواصل) */
export interface ClosingDraft {
  apps: string;
  wages: string;
  dayExpenses: string;
  extraIncome: string;
  extraIncomeNote: string;
  /** نقص في الصندوق (يدوي) */
  shortage: string;
  /** زيادة في الصندوق (يدوي) */
  surplus: string;
  /** النقد الموجود فعلاً في الصندوق (الجرد) — اختياري */
  cashCounted: string;
}

export const EMPTY_CLOSING: ClosingDraft = {
  apps: '',
  wages: '',
  dayExpenses: '',
  extraIncome: '',
  extraIncomeNote: '',
  shortage: '',
  surplus: '',
  cashCounted: '',
};

/** من سجل محفوظ إلى قيم الحقول */
export function closingFromRevenue(r: {
  delivery: number;
  wages: number;
  day_expenses: number;
  shortage: number;
  surplus: number;
  cash_counted: number | null;
  extra_income: number;
  extra_income_note: string | null;
}): ClosingDraft {
  const f = (n: number | null | undefined) => (n ? formatNumber(n) : '');
  return {
    apps: f(r.delivery),
    wages: f(r.wages),
    dayExpenses: f(r.day_expenses),
    extraIncome: f(r.extra_income),
    extraIncomeNote: r.extra_income_note ?? '',
    // مع الجرد يُحسب النقص/الزيادة تلقائياً، فلا نملأ الحقول اليدوية
    shortage: r.cash_counted == null ? f(r.shortage) : '',
    surplus: r.cash_counted == null ? f(r.surplus) : '',
    cashCounted: r.cash_counted == null ? '' : formatNumber(r.cash_counted),
  };
}

const num = (s: string) => parseAmount(s) || 0;

export function closingNumbers(d: ClosingDraft, sales: number) {
  const counted = parseAmount(d.cashCounted);
  const input = {
    sales,
    apps: num(d.apps),
    wages: num(d.wages),
    dayExpenses: num(d.dayExpenses),
    extraIncome: num(d.extraIncome),
    shortage: num(d.shortage),
    surplus: num(d.surplus),
    cashCounted: counted == null || Number.isNaN(counted) ? null : counted,
  };
  return { input, result: computeClosing(input) };
}

/** هل في الحقول قيمة غير صالحة (أحرف بدل أرقام)؟ */
export function closingInvalid(d: ClosingDraft): boolean {
  return [d.apps, d.wages, d.dayExpenses, d.extraIncome, d.shortage, d.surplus, d.cashCounted].some((s) =>
    Number.isNaN(parseAmount(s)),
  );
}

/**
 * حقول تسليم اليوم: التطبيقات، أجور العمال، مجموع المصاريف، وارد + ملاحظة،
 * جرد النقد (مقارنة مع المتوقع)، نقص في الصندوق، زيادة في الصندوق، وملخص النقد المسلَّم.
 */
export function DayClosingFields({
  value,
  onChange,
  sales,
  disabled,
}: {
  value: ClosingDraft;
  onChange: (patch: Partial<ClosingDraft>) => void;
  sales: number;
  disabled?: boolean;
}) {
  const { input, result } = closingNumbers(value, sales);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="منه التطبيقات" error={result.appsTooHigh ? 'أكبر من المبيعات' : undefined}>
          {(id) => <MoneyInput id={id} value={value.apps} onChange={(v) => onChange({ apps: v })} disabled={disabled} placeholder="0" invalid={result.appsTooHigh} />}
        </Field>
        <Field label="أجور العمال">
          {(id) => <MoneyInput id={id} value={value.wages} onChange={(v) => onChange({ wages: v })} disabled={disabled} placeholder="0" />}
        </Field>
      </div>

      <Field label="مجموع المصاريف" hint="مصاريف اليوم الأخرى المدفوعة من الصندوق">
        {(id) => <MoneyInput id={id} value={value.dayExpenses} onChange={(v) => onChange({ dayExpenses: v })} disabled={disabled} placeholder="0" />}
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="وارد">
          {(id) => <MoneyInput id={id} value={value.extraIncome} onChange={(v) => onChange({ extraIncome: v })} disabled={disabled} placeholder="0" />}
        </Field>
        <Field label="ملاحظة الوارد">
          {(id) => (
            <input
              id={id}
              className="input"
              maxLength={500}
              value={value.extraIncomeNote}
              onChange={(e) => onChange({ extraIncomeNote: e.target.value })}
              disabled={disabled}
              placeholder="مثال: بيع كراتين"
            />
          )}
        </Field>
      </div>

      {/* جرد النقد والمقارنة */}
      <div className="space-y-3 rounded-2xl border border-accent/30 bg-accent/5 p-3">
        <Field label="كم عندك نقد في الصندوق؟ (الجرد)" hint="اختياري: اكتب النقد الموجود فعلاً، والبرنامج يقارنه بالمتوقع ويحسب النقص أو الزيادة">
          {(id) => (
            <MoneyInput id={id} value={value.cashCounted} onChange={(v) => onChange({ cashCounted: v })} disabled={disabled} placeholder="—" />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-2 text-center text-sm">
          <div className="rounded-xl bg-fg/5 p-2">
            <div className="text-xs text-muted">النقد المتوقع</div>
            <div className="num font-extrabold">{formatNumber(result.expectedCash)}</div>
          </div>
          <div className="rounded-xl bg-fg/5 p-2">
            <div className="text-xs text-muted">النقد الموجود</div>
            <div className="num font-extrabold">{input.cashCounted == null ? '—' : formatNumber(input.cashCounted)}</div>
          </div>
        </div>
        {result.countDiff != null && (
          <div
            className={`flex items-center justify-center gap-2 rounded-xl p-2.5 font-extrabold ${
              result.countDiff < 0 ? 'bg-loss/15 text-loss' : result.countDiff > 0 ? 'bg-profit/15 text-profit' : 'bg-profit/10 text-profit'
            }`}
            role="status"
          >
            {result.countDiff < 0 ? (
              <>
                <TrendingDown className="icon" /> نقص في الصندوق: <span className="num">{formatIQD(-result.countDiff)}</span>
              </>
            ) : result.countDiff > 0 ? (
              <>
                <TrendingUp className="icon" /> زيادة في الصندوق: <span className="num">{formatIQD(result.countDiff)}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="icon" /> الصندوق مطابق
              </>
            )}
          </div>
        )}
      </div>

      {/* نقص وزيادة: حقلان منفصلان (محسوبان من الجرد إن أُدخل) */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="نقص في الصندوق" hint={result.fromCount ? 'محسوب من الجرد' : 'يُسجَّل مصروفاً'}>
          {(id) => (
            <MoneyInput
              id={id}
              value={result.fromCount ? (result.shortage ? formatNumber(result.shortage) : '') : value.shortage}
              onChange={(v) => onChange({ shortage: v })}
              disabled={disabled || result.fromCount}
              placeholder="0"
            />
          )}
        </Field>
        <Field label="زيادة في الصندوق" hint={result.fromCount ? 'محسوبة من الجرد' : 'تُسجَّل وارداً'}>
          {(id) => (
            <MoneyInput
              id={id}
              value={result.fromCount ? (result.surplus ? formatNumber(result.surplus) : '') : value.surplus}
              onChange={(v) => onChange({ surplus: v })}
              disabled={disabled || result.fromCount}
              placeholder="0"
            />
          )}
        </Field>
      </div>

      <div className="space-y-1.5 rounded-2xl border border-line/10 bg-fg/5 p-3 text-sm">
        <Line label="المبيعات" value={input.sales} />
        {input.apps > 0 && <Line label="− التطبيقات" value={input.apps} />}
        {input.wages > 0 && <Line label="− أجور العمال" value={input.wages} />}
        {input.dayExpenses > 0 && <Line label="− مجموع المصاريف" value={input.dayExpenses} />}
        {input.extraIncome > 0 && <Line label="+ وارد" value={input.extraIncome} />}
        {result.shortage > 0 && <Line label="− نقص في الصندوق" value={result.shortage} />}
        {result.surplus > 0 && <Line label="+ زيادة في الصندوق" value={result.surplus} />}
        <div className={`flex items-center justify-between border-t border-line/15 pt-2 text-base font-extrabold ${result.cashHandover < 0 ? 'text-loss' : 'text-profit'}`}>
          <span className="flex items-center gap-1.5">
            <Wallet className="icon-sm" /> النقد المسلَّم
          </span>
          <span className="num">{result.cashHandover < 0 ? `-${formatIQD(-result.cashHandover)}` : formatIQD(result.cashHandover)}</span>
        </div>
        <p className="text-xs text-muted">
          يُسجَّل: إيرادات <span className="num">{formatNumber(result.totalRevenue)}</span> · مصاريف{' '}
          <span className="num">{formatNumber(result.totalExpenses)}</span>
        </p>
      </div>
    </div>
  );
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted">{label}</span>
      <span className="num">{formatNumber(value)}</span>
    </div>
  );
}

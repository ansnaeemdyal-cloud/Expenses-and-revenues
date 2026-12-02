import { computeClosing, type OverShortType } from '../lib/closing';
import { formatIQD, formatNumber, parseAmount } from '../lib/format';
import { Field, MoneyInput, Segmented } from './ui';

/** قيم الحقول كما يكتبها المستخدم (نصوص بفواصل) */
export interface ClosingDraft {
  apps: string;
  wages: string;
  dayExpenses: string;
  overShortType: OverShortType;
  overShortAmount: string;
  extraIncome: string;
  extraIncomeNote: string;
}

export const EMPTY_CLOSING: ClosingDraft = {
  apps: '',
  wages: '',
  dayExpenses: '',
  overShortType: 'shortage',
  overShortAmount: '',
  extraIncome: '',
  extraIncomeNote: '',
};

/** من سجل محفوظ إلى قيم الحقول */
export function closingFromRevenue(r: {
  delivery: number;
  wages: number;
  day_expenses: number;
  over_short: number;
  extra_income: number;
  extra_income_note: string | null;
}): ClosingDraft {
  const f = (n: number) => (n ? formatNumber(n) : '');
  return {
    apps: f(r.delivery),
    wages: f(r.wages),
    dayExpenses: f(r.day_expenses),
    overShortType: r.over_short > 0 ? 'surplus' : 'shortage',
    overShortAmount: f(Math.abs(r.over_short)),
    extraIncome: f(r.extra_income),
    extraIncomeNote: r.extra_income_note ?? '',
  };
}

const num = (s: string) => parseAmount(s) || 0;

export function closingNumbers(d: ClosingDraft, sales: number) {
  const input = {
    sales,
    apps: num(d.apps),
    wages: num(d.wages),
    dayExpenses: num(d.dayExpenses),
    overShortType: d.overShortType,
    overShortAmount: num(d.overShortAmount),
    extraIncome: num(d.extraIncome),
  };
  return { input, result: computeClosing(input) };
}

/** هل في الحقول قيمة غير صالحة (أحرف بدل أرقام)؟ */
export function closingInvalid(d: ClosingDraft): boolean {
  return [d.apps, d.wages, d.dayExpenses, d.overShortAmount, d.extraIncome].some((s) => Number.isNaN(parseAmount(s)));
}

/**
 * حقول تسليم اليوم: التطبيقات، أجور العمال، مجموع المصاريف، نقص/زيادة، وارد + ملاحظة،
 * مع ملخص: إجمالي الإيرادات، المصاريف، والنقد المسلَّم.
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

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="field-label !mb-0">نقص أو زيادة</span>
          <Segmented<OverShortType>
            className="!p-0.5 text-xs"
            value={value.overShortType}
            onChange={(t) => !disabled && onChange({ overShortType: t })}
            options={[
              { value: 'shortage', label: 'نقص' },
              { value: 'surplus', label: 'زيادة' },
            ]}
          />
        </div>
        <MoneyInput
          value={value.overShortAmount}
          onChange={(v) => onChange({ overShortAmount: v })}
          disabled={disabled}
          placeholder="0"
          aria-label={value.overShortType === 'shortage' ? 'مبلغ النقص' : 'مبلغ الزيادة'}
        />
        <p className="mt-1 text-xs text-muted">
          {value.overShortType === 'shortage' ? 'النقص يُسجَّل مصروفاً.' : 'الزيادة تُسجَّل وارداً.'}
        </p>
      </div>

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

      <div className="space-y-1.5 rounded-2xl border border-line/10 bg-fg/5 p-3 text-sm">
        <Line label="المبيعات" value={input.sales} />
        {input.apps > 0 && <Line label="− التطبيقات" value={-input.apps} />}
        {input.wages > 0 && <Line label="− أجور العمال" value={-input.wages} />}
        {input.dayExpenses > 0 && <Line label="− مجموع المصاريف" value={-input.dayExpenses} />}
        {input.extraIncome > 0 && <Line label="+ وارد" value={input.extraIncome} />}
        {result.overShort > 0 && <Line label="+ زيادة" value={result.overShort} />}
        {result.overShort < 0 && <Line label="− نقص" value={result.overShort} />}
        <div className={`flex items-center justify-between border-t border-line/15 pt-2 text-base font-extrabold ${result.cashHandover < 0 ? 'text-loss' : 'text-profit'}`}>
          <span>النقد المسلَّم</span>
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
      <span className="num">{formatNumber(Math.abs(value))}</span>
    </div>
  );
}

import { CheckCircle2, Plus, Smartphone, TrendingDown, TrendingUp, Wallet, X } from 'lucide-react';
import { computeClosing } from '../lib/closing';
import { formatIQD, formatNumber, parseAmount } from '../lib/format';
import { useDeliveryApps } from '../hooks/useDeliveryApps';
import { Field, MoneyInput, Segmented, Spinner } from './ui';
import type { ExtraKind } from '../types';

export interface ExtraDraft {
  key: string;
  kind: ExtraKind;
  amount: string;
  note: string;
}

/** قيم الحقول كما يكتبها المستخدم (نصوص بفواصل) */
export interface ClosingDraft {
  dayExpenses: string;
  wages: string;
  /** مبلغ كل تطبيق: app_id => المبلغ */
  apps: Record<string, string>;
  /** النقد الموجود فعلاً في الصندوق (الجرد) — اختياري */
  cashCounted: string;
  /** نقص في الصندوق (يدوي) */
  shortage: string;
  /** زيادة في الصندوق (يدوي) */
  surplus: string;
  /** إضافات اختيارية: زيادة (وارد) أو نقص/عجز (مصروف) */
  extras: ExtraDraft[];
}

export const EMPTY_CLOSING: ClosingDraft = {
  dayExpenses: '',
  wages: '',
  apps: {},
  cashCounted: '',
  shortage: '',
  surplus: '',
  extras: [],
};

let keySeq = 0;
const newKey = () => `x${Date.now()}-${keySeq++}`;

/** من سجل محفوظ إلى قيم الحقول */
export function closingFromRevenue(r: {
  wages: number;
  day_expenses: number;
  shortage: number;
  surplus: number;
  cash_counted: number | null;
  revenue_apps?: { app_id: number; amount: number }[];
  revenue_extras?: { kind: ExtraKind; amount: number; note: string | null; sort_order: number }[];
}): ClosingDraft {
  const f = (n: number | null | undefined) => (n ? formatNumber(n) : '');
  return {
    dayExpenses: f(r.day_expenses),
    wages: f(r.wages),
    apps: Object.fromEntries((r.revenue_apps ?? []).map((a) => [String(a.app_id), f(a.amount)])),
    cashCounted: r.cash_counted == null ? '' : formatNumber(r.cash_counted),
    // مع الجرد يُحسب النقص/الزيادة تلقائياً، فلا نملأ الحقول اليدوية
    shortage: r.cash_counted == null ? f(r.shortage) : '',
    surplus: r.cash_counted == null ? f(r.surplus) : '',
    extras: [...(r.revenue_extras ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((x) => ({ key: newKey(), kind: x.kind, amount: f(x.amount), note: x.note ?? '' })),
  };
}

const num = (s: string) => parseAmount(s) || 0;

export function closingNumbers(d: ClosingDraft, sales: number) {
  const counted = parseAmount(d.cashCounted);
  const appLines = Object.entries(d.apps).map(([id, v]) => ({ app_id: Number(id), amount: num(v) }));
  const extraLines = d.extras.map((x) => ({ kind: x.kind, amount: num(x.amount), note: x.note.trim() || null }));
  const input = {
    sales,
    apps: appLines.reduce((s, a) => s + a.amount, 0),
    wages: num(d.wages),
    dayExpenses: num(d.dayExpenses),
    extraIncome: extraLines.filter((x) => x.kind === 'income').reduce((s, x) => s + x.amount, 0),
    deficit: extraLines.filter((x) => x.kind === 'deficit').reduce((s, x) => s + x.amount, 0),
    shortage: num(d.shortage),
    surplus: num(d.surplus),
    cashCounted: counted == null || Number.isNaN(counted) ? null : counted,
  };
  return { input, result: computeClosing(input), appLines, extraLines };
}

/** ما يُرسل للحفظ (مشترك بين الإدخال اليدوي واستيراد Excel) */
export function closingPayload(d: ClosingDraft, sales: number) {
  const { input, result, appLines, extraLines } = closingNumbers(d, sales);
  return {
    apps: appLines.filter((a) => a.amount > 0),
    wages: input.wages,
    dayExpenses: input.dayExpenses,
    shortage: result.shortage,
    surplus: result.surplus,
    cashCounted: input.cashCounted,
    extras: extraLines.filter((x) => x.amount > 0),
  };
}

/** هل في الحقول قيمة غير صالحة (أحرف بدل أرقام)؟ */
export function closingInvalid(d: ClosingDraft): boolean {
  const values = [d.dayExpenses, d.wages, d.cashCounted, d.shortage, d.surplus, ...Object.values(d.apps), ...d.extras.map((x) => x.amount)];
  return values.some((s) => Number.isNaN(parseAmount(s))) || d.extras.some((x) => x.note.length > 500);
}

/**
 * حقول تسليم اليوم بالترتيب: مجموع المصاريف، أجور العمال، التطبيقات (بالتفصيل)،
 * جرد النقد مع المقارنة، نقص/زيادة في الصندوق، ثم الإضافات الاختيارية (زيادة / نقص-عجز) والملخص.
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
  const { apps, loaded } = useDeliveryApps();
  const { input, result } = closingNumbers(value, sales);
  // التطبيقات الفعّالة + أي تطبيق معطّل له مبلغ في هذا اليوم (مثل "غير محدد" للبيانات القديمة)
  const shownApps = apps.filter((a) => a.active || num(value.apps[String(a.id)] ?? '') > 0);

  const setExtra = (key: string, patch: Partial<ExtraDraft>) =>
    onChange({ extras: value.extras.map((x) => (x.key === key ? { ...x, ...patch } : x)) });

  return (
    <div className="space-y-4">
      <Field label="مجموع المصاريف" hint="مصاريف اليوم المدفوعة من الصندوق">
        {(id) => <MoneyInput id={id} value={value.dayExpenses} onChange={(v) => onChange({ dayExpenses: v })} disabled={disabled} placeholder="0" />}
      </Field>

      <Field label="أجور العمال">
        {(id) => <MoneyInput id={id} value={value.wages} onChange={(v) => onChange({ wages: v })} disabled={disabled} placeholder="0" />}
      </Field>

      {/* التطبيقات بالتفصيل */}
      <div className="space-y-2 rounded-2xl border border-line/10 bg-fg/[0.03] p-3">
        <div className="flex items-center gap-2 font-bold">
          <Smartphone className="icon-sm text-accent" /> التطبيقات
        </div>
        {!loaded ? (
          <Spinner className="text-accent" />
        ) : shownApps.length === 0 ? (
          <p className="text-sm text-muted">لا توجد تطبيقات. يضيفها الأدمن من الإعدادات.</p>
        ) : (
          shownApps.map((a) => (
            <div key={a.id} className="flex items-center gap-3">
              <label htmlFor={`app-${a.id}`} className="w-24 shrink-0 truncate text-sm font-bold">
                {a.name}
              </label>
              <div className="flex-1">
                <MoneyInput
                  id={`app-${a.id}`}
                  value={value.apps[String(a.id)] ?? ''}
                  onChange={(v) => onChange({ apps: { ...value.apps, [String(a.id)]: v } })}
                  disabled={disabled}
                  placeholder="0"
                />
              </div>
            </div>
          ))
        )}
        <div className={`flex items-center justify-between border-t border-line/10 pt-2 font-extrabold ${result.appsTooHigh ? 'text-loss' : ''}`}>
          <span>مجموع التطبيقات</span>
          <span className="num">{formatIQD(input.apps)}</span>
        </div>
        {result.appsTooHigh && <p className="text-sm text-loss">مجموع التطبيقات أكبر من المبيعات</p>}
      </div>

      {/* جرد النقد والمقارنة */}
      <div className="space-y-3 rounded-2xl border border-accent/30 bg-accent/5 p-3">
        <Field label="كم عندك نقد في الصندوق؟ (الجرد)" hint="اختياري: اكتب النقد الموجود فعلاً، والبرنامج يقارنه بالمتوقع ويحسب النقص أو الزيادة">
          {(id) => <MoneyInput id={id} value={value.cashCounted} onChange={(v) => onChange({ cashCounted: v })} disabled={disabled} placeholder="—" />}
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
              result.countDiff < 0 ? 'bg-loss/15 text-loss' : 'bg-profit/15 text-profit'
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

      {/* إضافات اختيارية: زيادة (وارد) / نقص-عجز (مصروف) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold">
            إضافات <span className="text-sm font-normal text-muted">(اختياري)</span>
          </span>
          {!disabled && (
            <button
              type="button"
              className="btn-ghost !min-h-[2.4rem] !px-3 text-sm"
              onClick={() => onChange({ extras: [...value.extras, { key: newKey(), kind: 'income', amount: '', note: '' }] })}
            >
              <Plus className="icon-sm text-accent" /> إضافة
            </button>
          )}
        </div>
        {value.extras.length === 0 ? (
          <p className="text-xs text-muted">زيادة تُسجَّل وارداً، ونقص (عجز) يُسجَّل مصروفاً. أضف أكثر من واحدة، ولكل واحدة ملاحظتها.</p>
        ) : (
          value.extras.map((x) => (
            <div key={x.key} className={`space-y-2 rounded-2xl border p-3 ${x.kind === 'income' ? 'border-profit/30 bg-profit/5' : 'border-loss/30 bg-loss/5'}`}>
              <div className="flex items-center gap-2">
                <Segmented<ExtraKind>
                  className="flex-1 !p-0.5 text-xs"
                  value={x.kind}
                  onChange={(k) => !disabled && setExtra(x.key, { kind: k })}
                  options={[
                    { value: 'income', label: 'زيادة (وارد)' },
                    { value: 'deficit', label: 'نقص (عجز)' },
                  ]}
                />
                {!disabled && (
                  <button
                    type="button"
                    className="btn-icon !h-9 !w-9 text-muted hover:bg-loss/10 hover:text-loss"
                    onClick={() => onChange({ extras: value.extras.filter((e) => e.key !== x.key) })}
                    aria-label="حذف الإضافة"
                  >
                    <X className="icon-sm" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <MoneyInput value={x.amount} onChange={(v) => setExtra(x.key, { amount: v })} disabled={disabled} placeholder="0" aria-label="المبلغ" />
                <input
                  className="input"
                  maxLength={500}
                  value={x.note}
                  onChange={(e) => setExtra(x.key, { note: e.target.value })}
                  disabled={disabled}
                  placeholder="ملاحظة"
                  aria-label="ملاحظة"
                />
              </div>
            </div>
          ))
        )}
      </div>

      <div className="space-y-1.5 rounded-2xl border border-line/10 bg-fg/5 p-3 text-sm">
        <Line label="المبيعات" value={input.sales} />
        {input.dayExpenses > 0 && <Line label="− مجموع المصاريف" value={input.dayExpenses} />}
        {input.wages > 0 && <Line label="− أجور العمال" value={input.wages} />}
        {input.apps > 0 && <Line label="− التطبيقات" value={input.apps} />}
        {input.extraIncome > 0 && <Line label="+ زيادة (وارد)" value={input.extraIncome} />}
        {input.deficit > 0 && <Line label="− نقص (عجز)" value={input.deficit} />}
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

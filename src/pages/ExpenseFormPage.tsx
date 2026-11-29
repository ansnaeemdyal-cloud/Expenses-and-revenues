import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Save, Link2, Zap, ShoppingCart, Banknote, Clock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { getExpense, getExpenseGroupTotal, getShopPartner, getSuggestions, listSuppliers, saveExpense } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { todayISO } from '../lib/dates';
import { formatIQD, formatNumber, formatQty, parseAmount, parseDecimal } from '../lib/format';
import { expenseSchema, fieldErrors } from '../lib/schemas';
import { Page } from '../components/Layout';
import { Autocomplete } from '../components/Autocomplete';
import { ErrorBox, Field, MoneyInput, PageLoader, Segmented, Spinner, Toggle } from '../components/ui';
import type { Expense, ExpenseKind, PaymentMethod, Suggestions } from '../types';

const DEFAULT_UNITS = ['كغم', 'غرام', 'قطعة', 'كارتون', 'لتر', 'كيس', 'طبقة', 'علبة', 'ربطة', 'صندوق', 'قنينة', 'درزن'];
const DEFAULT_QUICK = ['إيجار', 'أجور بلدية', 'كهرباء', 'مولدة', 'غاز', 'ماء', 'رواتب', 'صيانة', 'نقل', 'إنترنت'];

export default function ExpenseFormPage() {
  const { shopId: sid, id } = useParams();
  const [params] = useSearchParams();
  const shopId = Number(sid);
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { shopById } = useAuth();
  const shop = shopById(shopId)!;
  // اسم المحل الشريك (عبر RPC لأن مستخدم المحل لا يرى صف المحل الآخر)
  const [partnerName, setPartnerName] = useState<string | null>(null);

  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [original, setOriginal] = useState<Expense | null>(null);
  const [kind, setKind] = useState<ExpenseKind>(params.get('kind') === 'purchase' ? 'purchase' : 'quick');
  const [date, setDate] = useState(todayISO());
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [shared, setShared] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [supplierName, setSupplierName] = useState('');
  const [supplierNames, setSupplierNames] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sugg, setSugg] = useState<Suggestions>({ quick: [], purchase: [], units: [] });

  useEffect(() => {
    getSuggestions().then(setSugg).catch(() => undefined);
  }, []);

  // موردو هذا المحل للإكمال التلقائي
  useEffect(() => {
    listSuppliers(shopId)
      .then((l) => setSupplierNames(l.map((x) => x.name)))
      .catch(() => undefined);
  }, [shopId]);

  useEffect(() => {
    if (!shop.share_partner_id) return;
    getShopPartner(shopId)
      .then((p) => setPartnerName(p?.name ?? null))
      .catch(() => setPartnerName(null));
  }, [shopId, shop.share_partner_id]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const e = await getExpense(id);
        if (!e || e.shop_id !== shopId) {
          setLoadError('المصروف غير موجود');
          return;
        }
        const group = await getExpenseGroupTotal(id);
        setOriginal(e);
        setKind(e.kind);
        setDate(e.exp_date);
        setName(e.name);
        setUnit(e.unit ?? '');
        setNote(e.note ?? '');
        setShared(group.shared);
        setPaymentMethod(e.payment_method ?? 'cash');
        setSupplierName(e.supplier?.name ?? '');
        // في المشترك نعرض المبلغ والكمية الكليين (مجموع المحلين)
        setAmount(formatNumber(group.amount));
        const q = group.shared ? group.quantity : e.quantity;
        setQuantity(q != null ? String(Number(q)) : '');
      } catch (err) {
        setLoadError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    })();
  }, [id, shopId]);

  const quickNames = useMemo(() => [...sugg.quick, ...DEFAULT_QUICK], [sugg.quick]);
  const purchaseNames = useMemo(() => sugg.purchase.map((p) => p.name), [sugg.purchase]);
  const units = useMemo(() => [...sugg.units, ...DEFAULT_UNITS], [sugg.units]);

  const nAmount = parseAmount(amount) ?? 0;
  const nQty = parseDecimal(quantity);
  const unitPrice = kind === 'purchase' && nQty && nQty > 0 && nAmount > 0 ? nAmount / nQty : null;
  const partnerShare = Math.floor(nAmount / 2);
  const myShare = nAmount - partnerShare;
  // عند التعديل: الباقي يبقى للسجل الأصلي (الذي أُدخل منه المصروف)
  const iAmOrigin = !original?.shared_group_id || original.shared_origin;

  const onSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    const parsed = expenseSchema.safeParse({
      exp_date: date,
      kind,
      name,
      quantity: kind === 'purchase' ? (Number.isNaN(nQty) ? -1 : nQty) : null,
      unit: kind === 'purchase' ? unit.trim() || null : null,
      amount: parseAmount(amount) ?? undefined,
      note: note.trim() || null,
      shared: Boolean(partnerName) && shared,
      payment_method: kind === 'purchase' ? paymentMethod : 'cash',
      supplier_name: kind === 'purchase' && paymentMethod === 'credit' ? supplierName.trim() || null : null,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    const v = parsed.data;
    setBusy(true);
    try {
      await saveExpense({
        id: original?.id ?? null,
        shopId,
        date: v.exp_date,
        kind: v.kind,
        name: v.name,
        quantity: v.kind === 'purchase' ? v.quantity : null,
        unit: v.kind === 'purchase' ? v.unit : null,
        amount: v.amount,
        note: v.note ?? null,
        shared: v.shared,
        paymentMethod: v.payment_method,
        supplierName: v.supplier_name,
      });
      toast(v.shared ? `تم الحفظ وقسمة المبلغ مع ${partnerName}` : isEdit ? 'تم حفظ التعديل' : 'تم حفظ المصروف');
      navigate(`/shop/${shopId}?tab=expenses`, { replace: true });
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title={isEdit ? 'تعديل مصروف' : kind === 'quick' ? 'مصروف سريع' : 'مشتريات'} subtitle={shop.name}>
      {loading ? (
        <PageLoader />
      ) : loadError ? (
        <ErrorBox message={loadError} />
      ) : (
        <form onSubmit={onSubmit} className="mx-auto max-w-lg space-y-4" noValidate>
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: 'quick', label: <span className="inline-flex items-center gap-1.5"><Zap className="icon-sm" /> مصروف سريع</span> },
              { value: 'purchase', label: <span className="inline-flex items-center gap-1.5"><ShoppingCart className="icon-sm" /> مشتريات</span> },
            ]}
          />

          <div className="card space-y-4">
            <Field label={kind === 'quick' ? 'اسم المصروف' : 'اسم المادة'} error={errors.name}>
              {(fid) => (
                <Autocomplete
                  id={fid}
                  value={name}
                  onChange={setName}
                  onPick={(v) => {
                    if (kind === 'purchase' && !unit) {
                      const u = sugg.purchase.find((p) => p.name === v)?.unit;
                      if (u) setUnit(u);
                    }
                  }}
                  suggestions={kind === 'quick' ? quickNames : purchaseNames}
                  placeholder={kind === 'quick' ? 'مثال: إيجار' : 'مثال: لحم'}
                  invalid={!!errors.name}
                />
              )}
            </Field>

            {kind === 'purchase' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="الكمية" error={errors.quantity}>
                  {(fid) => (
                    <input
                      id={fid}
                      className={`input num text-left ${errors.quantity ? 'input-error' : ''}`}
                      inputMode="decimal"
                      dir="ltr"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      placeholder="0"
                    />
                  )}
                </Field>
                <Field label="الوحدة" error={errors.unit}>
                  {(fid) => (
                    <Autocomplete id={fid} value={unit} onChange={setUnit} suggestions={units} placeholder="كغم" invalid={!!errors.unit} maxLength={30} />
                  )}
                </Field>
              </div>
            )}

            <Field label={kind === 'quick' ? 'المبلغ' : 'السعر الإجمالي'} error={errors.amount}>
              {(fid) => <MoneyInput id={fid} value={amount} onChange={setAmount} invalid={!!errors.amount} placeholder="0" />}
            </Field>

            {unitPrice != null && (
              <p className="rounded-2xl bg-fg/5 px-4 py-2 text-sm text-muted">
                سعر الوحدة (للمعلومة): <b className="num text-fg">{formatNumber(unitPrice)}</b> د.ع لكل {unit || 'وحدة'}
              </p>
            )}

            {kind === 'purchase' && (
              <div className="space-y-3">
                <div>
                  <p className="field-label">طريقة الدفع</p>
                  <Segmented<PaymentMethod>
                    value={paymentMethod}
                    onChange={setPaymentMethod}
                    options={[
                      { value: 'cash', label: <span className="inline-flex items-center gap-1.5"><Banknote className="icon-sm" /> نقد</span> },
                      { value: 'credit', label: <span className="inline-flex items-center gap-1.5"><Clock className="icon-sm" /> آجل</span> },
                    ]}
                  />
                </div>
                {paymentMethod === 'credit' && (
                  <div className="animate-fade-up space-y-2">
                    <Field label="اسم المورد" error={errors.supplier_name}>
                      {(fid) => (
                        <Autocomplete
                          id={fid}
                          value={supplierName}
                          onChange={setSupplierName}
                          suggestions={supplierNames}
                          placeholder="مثال: أبو علي للدواجن"
                          invalid={!!errors.supplier_name}
                        />
                      )}
                    </Field>
                    <p className="rounded-2xl bg-accent/10 px-4 py-2 text-xs leading-relaxed text-muted">
                      يُحسب مصروفاً في تاريخ الشراء، ويُضاف المبلغ إلى ذمة المورد. التسديد لاحقاً من شاشة «الموردون والذمم» لا يُحسب مصروفاً مرة ثانية.
                    </p>
                  </div>
                )}
              </div>
            )}

            <Field label="التاريخ" error={errors.exp_date}>
              {(fid) => <input id={fid} type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />}
            </Field>

            <Field label="ملاحظة (اختياري)" error={errors.note}>
              {(fid) => <textarea id={fid} className="input min-h-[4.5rem]" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />}
            </Field>
          </div>

          {partnerName && (
            <div className="space-y-2">
              <Toggle
                checked={shared}
                onChange={setShared}
                label={
                  <span className="inline-flex items-center gap-2">
                    <Link2 className="icon text-accent" /> مشترك مع {partnerName}
                  </span>
                }
                description="يُقسم المبلغ مناصفة بين المحلين"
              />
              {shared && nAmount > 0 && (
                <div className="card grid grid-cols-2 gap-2 !p-3 text-center text-sm animate-fade-up">
                  <div className="rounded-xl bg-fg/5 p-2">
                    <div className="text-muted">{shop.name}</div>
                    <div className="num font-extrabold">{formatIQD(iAmOrigin ? myShare : partnerShare)}</div>
                    {kind === 'purchase' && nQty ? <div className="text-xs text-muted"><span className="num">{formatQty(nQty / 2)}</span> {unit}</div> : null}
                  </div>
                  <div className="rounded-xl bg-fg/5 p-2">
                    <div className="text-muted">{partnerName}</div>
                    <div className="num font-extrabold">{formatIQD(iAmOrigin ? partnerShare : myShare)}</div>
                    {kind === 'purchase' && nQty ? <div className="text-xs text-muted"><span className="num">{formatQty(nQty / 2)}</span> {unit}</div> : null}
                  </div>
                  {kind === 'purchase' && paymentMethod === 'credit' && (
                    <p className="col-span-2 text-xs text-muted">آجل: نصف الدين في ذمة كل محل للمورد نفسه.</p>
                  )}
                  {isEdit && original?.shared_group_id && (
                    <p className="col-span-2 text-xs text-accent">التعديل يُطبّق على السجلين في المحلين.</p>
                  )}
                </div>
              )}
            </div>
          )}

          <button type="submit" className="btn-primary w-full text-lg" disabled={busy}>
            {busy ? <Spinner /> : <Save className="icon" />} حفظ
          </button>
        </form>
      )}
    </Page>
  );
}

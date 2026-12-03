import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Save, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { getRevenue, saveRevenue } from '../lib/api';
import { errorMessage, isDuplicateDay } from '../lib/errors';
import { formatDate, todayISO } from '../lib/dates';
import { formatNumber, parseAmount } from '../lib/format';
import { Page } from '../components/Layout';
import { ConfirmDialog, ErrorBox, Field, MoneyInput, PageLoader, Spinner } from '../components/ui';
import { DayClosingFields, EMPTY_CLOSING, closingFromRevenue, closingInvalid, closingNumbers, closingPayload, type ClosingDraft } from '../components/DayClosingFields';
import type { Revenue } from '../types';
import { canModifyRevenue, lockReason } from '../lib/revenueStatus';
import { RevenueStatusBadge } from '../components/RevenueStatusBadge';
import { Lock } from 'lucide-react';

/** إيراد اليوم (تسليم اليوم): المبيعات + التطبيقات + أجور العمال + المصاريف + نقص/زيادة + وارد */
export default function RevenueFormPage() {
  const { shopId: sid, id } = useParams();
  const shopId = Number(sid);
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const auth = useAuth();
  const { shopById, seesAllShops } = auth;
  const shop = shopById(shopId)!;

  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [original, setOriginal] = useState<Revenue | null>(null);
  const [date, setDate] = useState(todayISO());
  const [sales, setSales] = useState('');
  const [closing, setClosing] = useState<ClosingDraft>(EMPTY_CLOSING);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [askReplace, setAskReplace] = useState(false);

  useEffect(() => {
    if (!id) return;
    getRevenue(id)
      .then((r) => {
        if (!r || r.shop_id !== shopId) {
          setLoadError('الإيراد غير موجود');
          return;
        }
        setOriginal(r);
        setDate(r.rev_date);
        setSales(formatNumber(r.sales ?? r.total));
        setClosing(closingFromRevenue(r));
        setNote(r.note ?? '');
      })
      .catch((e) => setLoadError(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [id, shopId]);

  const nSales = parseAmount(sales);
  const locked = !!original && !canModifyRevenue(original, auth);
  const { result } = closingNumbers(closing, nSales || 0);

  const validate = (): string | null => {
    const errs: Record<string, string> = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errs.date = 'التاريخ غير صالح';
    if (nSales == null) errs.sales = 'المبيعات مطلوبة';
    else if (Number.isNaN(nSales)) errs.sales = 'أدخل رقماً صحيحاً';
    if (closingInvalid(closing)) errs.closing = 'تحقق من الأرقام في الحقول';
    if (result.appsTooHigh) errs.closing = 'مبلغ التطبيقات أكبر من المبيعات';
    if (note.length > 2000) errs.note = 'الملاحظة طويلة جداً';
    setErrors(errs);
    return Object.values(errs)[0] ?? null;
  };

  const save = async (replace = false) => {
    if (validate()) return;
    setBusy(true);
    try {
      // عند تعديل سجل Excel نحافظ على مصدره وتفاصيل مواده
      const keepExcel = original?.source === 'excel';
      await saveRevenue({
        id: original?.id ?? null,
        shopId,
        date,
        sales: nSales || 0,
        ...closingPayload(closing, nSales || 0),
        note: note.trim() || null,
        source: keepExcel ? 'excel' : 'manual',
        excelGrandTotal: keepExcel ? original?.excel_grand_total : null,
        excelFileName: keepExcel ? original?.excel_file_name : null,
        items: null,
        replace,
      });
      toast(
        !seesAllShops
          ? 'تم الإرسال — بانتظار اعتماد المالك أو الأدمن'
          : replace ? 'تم استبدال إيراد اليوم' : isEdit ? 'تم حفظ التعديل' : 'تم حفظ إيراد اليوم',
      );
      navigate(`/shop/${shopId}?tab=revenues`, { replace: true });
    } catch (e) {
      if (isDuplicateDay(e) && !replace) setAskReplace(true);
      else toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save(false);
  };

  return (
    <Page title={isEdit ? 'تعديل إيراد اليوم' : 'إيراد اليوم'} subtitle={shop.name}>
      {loading ? (
        <PageLoader />
      ) : loadError ? (
        <ErrorBox message={loadError} />
      ) : (
        <form onSubmit={onSubmit} className="mx-auto max-w-lg space-y-4" noValidate>
          {original?.status && (
            <div className="card flex flex-wrap items-center gap-2 !p-3 text-sm">
              <span className="font-bold">الحالة:</span> <RevenueStatusBadge status={original.status} />
              {original.status === 'rejected' && original.review_note && <span className="text-loss">— {original.review_note}</span>}
            </div>
          )}
          {locked && original && (
            <div className="card flex items-center gap-2 border-sky-400/40 !p-3 text-sm">
              <Lock className="icon-sm shrink-0 text-sky-400" /> {lockReason(original.status)}
            </div>
          )}
          {!seesAllShops && !locked && (
            <p className="rounded-2xl bg-accent/10 px-4 py-2 text-xs text-muted">بعد الحفظ يُرسل للمالك أو الأدمن للاعتماد.</p>
          )}
          {original?.source === 'excel' && (
            <div className="card flex items-center gap-3 !p-3 text-sm">
              <FileSpreadsheet className="icon shrink-0 text-profit" />
              <span>
                مستورد من ملف Excel {original.excel_file_name && <b dir="ltr">{original.excel_file_name}</b>} — تفاصيل المواد محفوظة ولن تتغير.
              </span>
            </div>
          )}
          <div className="card space-y-4">
            <Field label="التاريخ" error={errors.date}>
              {(fid) => <input id={fid} type="date" className="input" value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value)} required />}
            </Field>
            <Field label="إجمالي المبيعات" error={errors.sales}>
              {(fid) => <MoneyInput id={fid} value={sales} onChange={setSales} invalid={!!errors.sales} placeholder="0" autoFocus={!isEdit} />}
            </Field>

            <DayClosingFields value={closing} onChange={(p) => setClosing((c) => ({ ...c, ...p }))} sales={nSales || 0} />
            {errors.closing && <p className="field-error">{errors.closing}</p>}

            <Field label="ملاحظة (اختياري)" error={errors.note}>
              {(fid) => <textarea id={fid} className="input min-h-[5rem]" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />}
            </Field>
          </div>

          <button type="submit" className="btn-primary w-full text-lg" disabled={busy || result.appsTooHigh || locked}>
            {busy ? <Spinner /> : <Save className="icon" />} {seesAllShops ? 'حفظ' : 'حفظ وإرسال للاعتماد'}
          </button>
        </form>
      )}

      <ConfirmDialog
        open={askReplace}
        title="يوجد إيراد لهذا اليوم"
        message={
          <>
            يوجد إيراد مسجّل لـ <b>{shop.name}</b> بتاريخ <b>{formatDate(date)}</b>.
            <br />
            هل تريد <b>استبداله</b> بالقيم الجديدة؟
          </>
        }
        confirmText="استبدال"
        cancelText="إلغاء"
        busy={busy}
        onConfirm={() => {
          setAskReplace(false);
          save(true);
        }}
        onCancel={() => setAskReplace(false)}
      />
    </Page>
  );
}

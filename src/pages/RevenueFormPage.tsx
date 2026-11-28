import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Save, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { getRevenue, saveRevenue } from '../lib/api';
import { errorMessage, isDuplicateDay } from '../lib/errors';
import { formatDate, todayISO } from '../lib/dates';
import { formatIQD, formatNumber, parseAmount } from '../lib/format';
import { fieldErrors, revenueSchema } from '../lib/schemas';
import { Page } from '../components/Layout';
import { ConfirmDialog, ErrorBox, Field, MoneyInput, PageLoader, Spinner } from '../components/ui';
import type { Revenue } from '../types';

export default function RevenueFormPage() {
  const { shopId: sid, id } = useParams();
  const shopId = Number(sid);
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { shopById } = useAuth();
  const shop = shopById(shopId)!;

  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [original, setOriginal] = useState<Revenue | null>(null);
  const [date, setDate] = useState(todayISO());
  const [total, setTotal] = useState('');
  const [delivery, setDelivery] = useState('');
  const [credit, setCredit] = useState('');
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
        setTotal(formatNumber(r.total));
        setDelivery(r.delivery ? formatNumber(r.delivery) : '');
        setCredit(r.credit ? formatNumber(r.credit) : '');
        setNote(r.note ?? '');
      })
      .catch((e) => setLoadError(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [id, shopId]);

  const nTotal = parseAmount(total) ?? 0;
  const nDelivery = parseAmount(delivery) ?? 0;
  const nCredit = parseAmount(credit) ?? 0;
  const cash = nTotal - nDelivery - nCredit;

  const validate = () => {
    const parsed = revenueSchema.safeParse({
      rev_date: date,
      total: parseAmount(total) ?? undefined,
      delivery: parseAmount(delivery) ?? 0,
      credit: parseAmount(credit) ?? 0,
      note: note.trim() || null,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return null;
    }
    setErrors({});
    return parsed.data;
  };

  const save = async (replace = false) => {
    const v = validate();
    if (!v) return;
    setBusy(true);
    try {
      // عند تعديل سجل Excel نحافظ على مصدره وتفاصيل مواده
      const keepExcel = original?.source === 'excel';
      await saveRevenue({
        id: original?.id ?? null,
        shopId,
        date: v.rev_date,
        total: v.total,
        delivery: v.delivery,
        credit: v.credit,
        note: v.note ?? null,
        source: keepExcel ? 'excel' : 'manual',
        excelGrandTotal: keepExcel ? original?.excel_grand_total : null,
        excelFileName: keepExcel ? original?.excel_file_name : null,
        items: null,
        replace,
      });
      toast(replace ? 'تم استبدال إيراد اليوم' : isEdit ? 'تم حفظ التعديل' : 'تم حفظ الإيراد');
      navigate(`/shop/${shopId}?tab=revenues`, { replace: true });
    } catch (e) {
      if (isDuplicateDay(e) && !replace) {
        setAskReplace(true);
      } else {
        toast(errorMessage(e), 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save(false);
  };

  return (
    <Page title={isEdit ? 'تعديل إيراد' : 'إضافة إيراد'} subtitle={shop.name}>
      {loading ? (
        <PageLoader />
      ) : loadError ? (
        <ErrorBox message={loadError} />
      ) : (
        <form onSubmit={onSubmit} className="mx-auto max-w-lg space-y-4" noValidate>
          {original?.source === 'excel' && (
            <div className="card flex items-center gap-3 !p-3 text-sm">
              <FileSpreadsheet className="icon shrink-0 text-profit" />
              <span>
                مستورد من ملف Excel {original.excel_file_name && <b dir="ltr">{original.excel_file_name}</b>} — تفاصيل المواد محفوظة ولن تتغير.
              </span>
            </div>
          )}
          <div className="card space-y-4">
            <Field label="التاريخ" error={errors.rev_date}>
              {(fid) => (
                <input id={fid} type="date" className="input" value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value)} required />
              )}
            </Field>
            <Field label="الإجمالي" error={errors.total}>
              {(fid) => <MoneyInput id={fid} value={total} onChange={setTotal} invalid={!!errors.total} placeholder="0" autoFocus={!isEdit} />}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="منه توصيل" error={errors.delivery}>
                {(fid) => <MoneyInput id={fid} value={delivery} onChange={setDelivery} invalid={!!errors.delivery} placeholder="0" />}
              </Field>
              <Field label="منه آجل" error={errors.credit}>
                {(fid) => <MoneyInput id={fid} value={credit} onChange={setCredit} invalid={!!errors.credit} placeholder="0" />}
              </Field>
            </div>

            <div className={`rounded-2xl border p-4 ${cash < 0 ? 'border-loss/50 bg-loss/10' : 'border-profit/30 bg-profit/10'}`}>
              <div className="text-sm font-bold text-muted">النقد (يُحسب تلقائياً)</div>
              <div className={`num text-start text-2xl font-extrabold ${cash < 0 ? 'text-loss' : 'text-profit'}`}>
                {cash < 0 ? `-${formatIQD(-cash)}` : formatIQD(cash)}
              </div>
              {cash < 0 && <p className="mt-1 text-sm text-loss">التوصيل + الآجل أكبر من الإجمالي</p>}
            </div>

            <Field label="ملاحظة (اختياري)" error={errors.note}>
              {(fid) => (
                <textarea id={fid} className="input min-h-[5rem]" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
              )}
            </Field>
          </div>

          <button type="submit" className="btn-primary w-full text-lg" disabled={busy || cash < 0}>
            {busy ? <Spinner /> : <Save className="icon" />} حفظ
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

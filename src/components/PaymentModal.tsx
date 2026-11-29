import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { saveSupplierPayment } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { todayISO } from '../lib/dates';
import { formatIQD, formatNumber, parseAmount } from '../lib/format';
import { fieldErrors, paymentSchema } from '../lib/schemas';
import { Field, Modal, MoneyInput, Spinner } from './ui';

/**
 * تسجيل/تعديل تسديد لمورد. لا يُحسب مصروفاً؛ يقلل الذمة فقط.
 * remaining = المتبقي الحالي (لا يشمل مبلغ هذا التسديد عند التعديل).
 */
export function PaymentModal({
  supplierId,
  supplierName,
  remaining,
  existing,
  onClose,
  onSaved,
}: {
  supplierId: string;
  supplierName: string;
  remaining: number;
  existing?: { id: string; pay_date: string; amount: number; note: string | null } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const max = remaining + (existing?.amount ?? 0);
  const [date, setDate] = useState(existing?.pay_date ?? todayISO());
  const [amount, setAmount] = useState(existing ? formatNumber(existing.amount) : '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const n = parseAmount(amount) || 0;
  const over = n > max;

  const save = async () => {
    const parsed = paymentSchema.safeParse({ pay_date: date, amount: parseAmount(amount) ?? undefined, note: note.trim() || null });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    if (over) {
      setErrors({ amount: `أكبر من المتبقي (${formatIQD(max)})` });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await saveSupplierPayment({ id: existing?.id, supplierId, date: parsed.data.pay_date, amount: parsed.data.amount, note: parsed.data.note });
      toast(existing ? 'تم تعديل التسديد' : 'تم تسجيل التسديد');
      onSaved();
    } catch (e) {
      const d = (e as { details?: string }).details;
      toast(d && /^\d+$/.test(d) ? `${errorMessage(e)} — المتبقي ${formatIQD(Number(d))}` : errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`${existing ? 'تعديل تسديد' : 'تسديد'} — ${supplierName}`}
      footer={
        <>
          <button className="btn-primary flex-1" onClick={save} disabled={busy || over || n <= 0}>
            {busy && <Spinner />} حفظ التسديد
          </button>
          <button className="btn-ghost flex-1" onClick={onClose} disabled={busy}>
            إلغاء
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl bg-accent/10 p-3 text-sm">
          المتبقي في الذمة: <b className="num">{formatIQD(max)}</b>
          <button type="button" className="ms-2 text-xs font-bold text-accent underline" onClick={() => setAmount(formatNumber(max))} disabled={max <= 0}>
            تسديد كامل المتبقي
          </button>
        </div>
        <Field label="المبلغ" error={errors.amount}>
          {(id) => <MoneyInput id={id} value={amount} onChange={setAmount} placeholder="0" invalid={over || !!errors.amount} autoFocus />}
        </Field>
        {over && (
          <p className="flex items-center gap-2 rounded-2xl border border-loss/40 bg-loss/10 p-3 text-sm text-loss">
            <AlertTriangle className="icon-sm shrink-0" /> المبلغ أكبر من المتبقي ({formatIQD(max)}). لا يمكن تسديد أكثر من الدين.
          </p>
        )}
        <Field label="التاريخ" error={errors.pay_date}>
          {(id) => <input id={id} type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <Field label="ملاحظة (اختياري)" error={errors.note}>
          {(id) => <textarea id={id} className="input min-h-[4rem]" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        <p className="text-xs text-muted">التسديد لا يُحسب مصروفاً، فالشراء الآجل حُسب مصروفاً في تاريخ الشراء.</p>
      </div>
    </Modal>
  );
}

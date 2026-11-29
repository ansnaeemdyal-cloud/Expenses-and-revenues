import { useState } from 'react';
import { Scale } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { updateShopOpening } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { formatIQD, formatNumber, parseAmount } from '../lib/format';
import { fieldErrors, openingSchema } from '../lib/schemas';
import { Field, Modal, MoneyInput, Spinner } from './ui';
import { BALANCE_EXPLANATION, balanceLabel } from './BalanceCard';

/** إعدادات المحل للمالك: الرصيد الافتتاحي (مدين / دائن) وتاريخه */
export function ShopSettingsModal({ shopId, onClose }: { shopId: number; onClose: () => void }) {
  const { shopById, refresh } = useAuth();
  const toast = useToast();
  const shop = shopById(shopId)!;
  const [debit, setDebit] = useState(shop.opening_debit ? formatNumber(shop.opening_debit) : '');
  const [credit, setCredit] = useState(shop.opening_credit ? formatNumber(shop.opening_credit) : '');
  const [date, setDate] = useState(shop.opening_date ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const net = (parseAmount(debit) || 0) - (parseAmount(credit) || 0);

  const save = async () => {
    const parsed = openingSchema.safeParse({
      opening_debit: parseAmount(debit) ?? 0,
      opening_credit: parseAmount(credit) ?? 0,
      opening_date: date || null,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    if ((parsed.data.opening_debit || parsed.data.opening_credit) && !parsed.data.opening_date) {
      setErrors({ opening_date: 'حدّد تاريخ الرصيد الافتتاحي' });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await updateShopOpening(shopId, parsed.data);
      await refresh();
      toast('تم حفظ الرصيد الافتتاحي');
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`إعدادات ${shop.name}`}
      footer={
        <>
          <button className="btn-primary flex-1" onClick={save} disabled={busy}>
            {busy && <Spinner />} حفظ
          </button>
          <button className="btn-ghost flex-1" onClick={onClose} disabled={busy}>
            إلغاء
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <h3 className="flex items-center gap-2 font-extrabold">
          <Scale className="icon text-accent" /> الرصيد الافتتاحي
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <Field label="مدين (ما للمحل)" error={errors.opening_debit}>
            {(id) => <MoneyInput id={id} value={debit} onChange={setDebit} placeholder="0" invalid={!!errors.opening_debit} />}
          </Field>
          <Field label="دائن (ما على المحل)" error={errors.opening_credit}>
            {(id) => <MoneyInput id={id} value={credit} onChange={setCredit} placeholder="0" invalid={!!errors.opening_credit} />}
          </Field>
        </div>
        <Field label="تاريخ الرصيد الافتتاحي" error={errors.opening_date} hint="الحسابات تبدأ من هذا اليوم">
          {(id) => <input id={id} type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <div className="rounded-2xl bg-fg/5 p-3 text-sm">
          صافي الرصيد الافتتاحي:{' '}
          <b className={`num ${net > 0 ? 'text-profit' : net < 0 ? 'text-loss' : ''}`}>{net < 0 ? `-${formatIQD(-net)}` : formatIQD(net)}</b>{' '}
          <span className="text-muted">({balanceLabel(net)})</span>
        </div>
        <p className="text-xs leading-relaxed text-muted">{BALANCE_EXPLANATION}</p>
      </div>
    </Modal>
  );
}

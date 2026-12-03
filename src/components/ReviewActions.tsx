import { useState } from 'react';
import { CheckCircle2, Lock, LockOpen, XCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { postRevenues, reviewRevenue, unpostRevenue } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { formatDate } from '../lib/dates';
import { ConfirmDialog, Field, Modal, Spinner } from './ui';
import type { Revenue } from '../types';

/** أزرار المراجع (المالك/الأدمن): اعتماد، رفض بسبب، ترحيل — وإلغاء الترحيل للأدمن */
export function ReviewActions({ r, onDone, compact }: { r: Revenue; onDone: () => void; compact?: boolean }) {
  const { seesAllShops, isAdmin } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmPost, setConfirmPost] = useState(false);

  if (!seesAllShops) return null;

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast(ok);
      onDone();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const cls = `btn-ghost !min-h-[2.3rem] !px-3 text-sm ${compact ? '' : 'flex-1'}`;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {(r.status === 'pending' || r.status === 'rejected') && (
          <button className={cls} disabled={busy !== null} onClick={() => run('approve', () => reviewRevenue(r.id, true), 'تم الاعتماد')}>
            {busy === 'approve' ? <Spinner /> : <CheckCircle2 className="icon-sm text-profit" />} اعتماد
          </button>
        )}
        {(r.status === 'pending' || r.status === 'approved') && (
          <button className={cls} disabled={busy !== null} onClick={() => setRejecting(true)}>
            <XCircle className="icon-sm text-loss" /> رفض
          </button>
        )}
        {(r.status === 'pending' || r.status === 'approved') && (
          <button className={cls} disabled={busy !== null} onClick={() => setConfirmPost(true)}>
            {busy === 'post' ? <Spinner /> : <Lock className="icon-sm text-sky-400" />} ترحيل
          </button>
        )}
        {r.status === 'posted' && isAdmin && (
          <button className={cls} disabled={busy !== null} onClick={() => run('unpost', () => unpostRevenue(r.id), 'تم إلغاء الترحيل')}>
            {busy === 'unpost' ? <Spinner /> : <LockOpen className="icon-sm text-accent" />} إلغاء الترحيل
          </button>
        )}
      </div>

      <Modal
        open={rejecting}
        onClose={() => setRejecting(false)}
        title={`رفض إيراد ${formatDate(r.rev_date)}`}
        footer={
          <>
            <button
              className="btn-danger flex-1"
              disabled={busy !== null}
              onClick={() =>
                run('reject', () => reviewRevenue(r.id, false, reason), 'تم الرفض — سيظهر للعامل مع السبب').then(() => {
                  setRejecting(false);
                  setReason('');
                })
              }
            >
              {busy === 'reject' && <Spinner />} رفض
            </button>
            <button className="btn-ghost flex-1" onClick={() => setRejecting(false)}>
              إلغاء
            </button>
          </>
        }
      >
        <Field label="سبب الرفض (يظهر للعامل)">
          {(id) => <textarea id={id} className="input min-h-[5rem]" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />}
        </Field>
      </Modal>

      <ConfirmDialog
        open={confirmPost}
        title="ترحيل اليوم"
        message={
          <>
            بعد ترحيل يوم <b>{formatDate(r.rev_date)}</b> لا يستطيع أحد تعديله أو حذفه <b>إلا الأدمن</b>. متابعة؟
          </>
        }
        confirmText="ترحيل"
        busy={busy === 'post'}
        onConfirm={() => {
          setConfirmPost(false);
          run('post', () => postRevenues([r.id]), 'تم الترحيل 🔒');
        }}
        onCancel={() => setConfirmPost(false)}
      />
    </>
  );
}

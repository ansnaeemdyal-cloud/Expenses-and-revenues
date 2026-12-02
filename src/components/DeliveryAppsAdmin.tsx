import { useState } from 'react';
import { Check, Pencil, Plus, Smartphone, X } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { useDeliveryApps } from '../hooks/useDeliveryApps';
import { addDeliveryApp, updateDeliveryApp } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { Spinner } from './ui';

/** إدارة قائمة التطبيقات (للأدمن): إضافة، إعادة تسمية، إيقاف/تفعيل */
export function DeliveryAppsAdmin() {
  const toast = useToast();
  const { apps, loaded, reload } = useDeliveryApps();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      toast(ok);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    const n = name.trim();
    if (!n) return;
    run(async () => {
      await addDeliveryApp(n, Math.max(0, ...apps.filter((a) => a.sort_order < 999).map((a) => a.sort_order)) + 1);
      setName('');
    }, `تمت إضافة ${n}`);
  };

  return (
    <section className="card space-y-3">
      <h2 className="flex items-center gap-2 font-extrabold">
        <Smartphone className="icon text-accent" /> تطبيقات التوصيل
      </h2>
      <p className="text-xs text-muted">تظهر في إيراد اليوم، ويُكتب مبلغ كل تطبيق ثم يُجمع.</p>
      {!loaded ? (
        <Spinner className="text-accent" />
      ) : (
        <ul className="space-y-2">
          {apps
            .filter((a) => a.name !== 'غير محدد')
            .map((a) => (
              <li key={a.id} className={`flex items-center gap-2 rounded-2xl bg-fg/5 p-2 ${a.active ? '' : 'opacity-60'}`}>
                {editing?.id === a.id ? (
                  <>
                    <input className="input flex-1 !min-h-[2.4rem]" value={editing.name} maxLength={60} onChange={(e) => setEditing({ ...editing, name: e.target.value })} autoFocus />
                    <button className="btn-icon !h-9 !w-9 text-profit" disabled={busy || !editing.name.trim()} aria-label="حفظ"
                      onClick={() => run(async () => { await updateDeliveryApp(a.id, { name: editing.name.trim() }); setEditing(null); }, 'تم تعديل الاسم')}>
                      <Check className="icon-sm" />
                    </button>
                    <button className="btn-icon !h-9 !w-9 text-muted" onClick={() => setEditing(null)} aria-label="إلغاء">
                      <X className="icon-sm" />
                    </button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 px-2 font-bold">{a.name}</span>
                    {!a.active && <span className="badge">متوقف</span>}
                    <button className="btn-icon !h-9 !w-9 text-muted hover:bg-fg/10" onClick={() => setEditing({ id: a.id, name: a.name })} aria-label="إعادة تسمية">
                      <Pencil className="icon-sm" />
                    </button>
                    <button className="btn-ghost !min-h-[2.2rem] !px-3 text-xs" disabled={busy}
                      onClick={() => run(() => updateDeliveryApp(a.id, { active: !a.active }), a.active ? `تم إيقاف ${a.name}` : `تم تفعيل ${a.name}`)}>
                      {a.active ? 'إيقاف' : 'تفعيل'}
                    </button>
                  </>
                )}
              </li>
            ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input className="input flex-1" placeholder="اسم تطبيق جديد" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn-primary" onClick={add} disabled={busy || !name.trim()}>
          {busy ? <Spinner /> : <Plus className="icon" />} إضافة
        </button>
      </div>
      <p className="text-xs text-muted">الإيقاف يخفي التطبيق من الإدخال الجديد فقط، وتبقى مبالغه القديمة في التقارير.</p>
    </section>
  );
}

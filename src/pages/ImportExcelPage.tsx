import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, X, ChevronDown, Save, Ban } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { parseCashierFile, diffNote, type CashierReport } from '../lib/excel/cashier';
import { saveRevenue } from '../lib/api';
import { errorMessage, isDuplicateDay } from '../lib/errors';
import { formatDate, formatDateLong } from '../lib/dates';
import { formatIQD, formatNumber, formatQty, parseAmount } from '../lib/format';
import { Page } from '../components/Layout';
import { ConfirmDialog, MoneyInput, Spinner } from '../components/ui';

type Status = 'ready' | 'saving' | 'saved' | 'skipped' | 'error';

interface Entry {
  key: string;
  fileName: string;
  report: CashierReport | null;
  parseError: string | null;
  date: string;
  delivery: string;
  credit: string;
  status: Status;
  message?: string;
  open: boolean;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export default function ImportExcelPage() {
  const shopId = Number(useParams().shopId);
  const { shopById } = useAuth();
  const shop = shopById(shopId)!;
  const toast = useToast();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [parsing, setParsing] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  // نافذة الاستبدال: تُحل بوعد حتى نكمل الحفظ المتسلسل
  const [dup, setDup] = useState<{ entry: Entry; resolve: (replace: boolean) => void } | null>(null);

  const update = (key: string, patch: Partial<Entry>) =>
    setEntries((list) => list.map((e) => (e.key === key ? { ...e, ...patch } : e)));

  const addFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => /\.(xls|xlsx)$/i.test(f.name));
    if (!arr.length) {
      toast('اختر ملفات Excel بصيغة .xls أو .xlsx', 'error');
      return;
    }
    setParsing(true);
    const parsed: Entry[] = [];
    for (const f of arr) {
      const key = `${f.name}-${f.size}-${f.lastModified}`;
      if (entries.some((e) => e.key === key)) continue;
      if (f.size > MAX_FILE_BYTES) {
        parsed.push(blank(key, f.name, 'حجم الملف كبير جداً (الحد 10 ميغابايت)'));
        continue;
      }
      try {
        const report = await parseCashierFile(await f.arrayBuffer(), f.name);
        parsed.push({
          key,
          fileName: f.name,
          report,
          parseError: null,
          date: report.date ?? '',
          delivery: '',
          credit: '',
          status: 'ready',
          open: arr.length === 1,
        });
      } catch (e) {
        parsed.push(blank(key, f.name, errorMessage(e)));
      }
    }
    // ترتيب حسب التاريخ
    setEntries((list) => [...list, ...parsed].sort((a, b) => (a.date || '9').localeCompare(b.date || '9')));
    setParsing(false);
  };

  const askReplace = (entry: Entry) => new Promise<boolean>((resolve) => setDup({ entry, resolve }));

  const validateEntry = (e: Entry): string | null => {
    if (!e.report) return 'الملف غير صالح';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return 'حدّد التاريخ';
    const d = parseAmount(e.delivery) ?? 0;
    const c = parseAmount(e.credit) ?? 0;
    if (Number.isNaN(d) || Number.isNaN(c)) return 'قيمة التوصيل أو الآجل غير صحيحة';
    if (d + c > e.report.itemsTotal) return 'التوصيل + الآجل أكبر من الإجمالي';
    return null;
  };

  const saveEntry = async (e: Entry): Promise<boolean> => {
    const invalid = validateEntry(e);
    if (invalid) {
      update(e.key, { status: 'error', message: invalid, open: true });
      return false;
    }
    const r = e.report!;
    update(e.key, { status: 'saving', message: undefined });
    const payload = {
      shopId,
      date: e.date,
      total: r.itemsTotal,
      delivery: parseAmount(e.delivery) ?? 0,
      credit: parseAmount(e.credit) ?? 0,
      note: diffNote(r),
      source: 'excel' as const,
      excelGrandTotal: r.grandTotal,
      excelFileName: e.fileName.slice(0, 255),
      items: r.items,
    };
    try {
      await saveRevenue({ ...payload, replace: false });
      update(e.key, { status: 'saved', open: false });
      return true;
    } catch (err) {
      if (isDuplicateDay(err)) {
        const replace = await askReplace(e);
        if (!replace) {
          update(e.key, { status: 'skipped', message: 'أُلغي — يوجد إيراد لهذا اليوم' });
          return false;
        }
        try {
          await saveRevenue({ ...payload, replace: true });
          update(e.key, { status: 'saved', message: 'تم الاستبدال', open: false });
          return true;
        } catch (err2) {
          update(e.key, { status: 'error', message: errorMessage(err2) });
          return false;
        }
      }
      update(e.key, { status: 'error', message: errorMessage(err) });
      return false;
    }
  };

  const saveAll = async () => {
    setSavingAll(true);
    let ok = 0;
    // نقرأ القائمة الحالية مرة واحدة ونحفظ بالتسلسل
    const pending = entries.filter((e) => e.report && (e.status === 'ready' || e.status === 'error'));
    for (const e of pending) {
      if (await saveEntry(e)) ok++;
    }
    setSavingAll(false);
    if (ok) toast(`تم حفظ ${ok} من ${pending.length} ملف`);
  };

  const pendingCount = entries.filter((e) => e.report && (e.status === 'ready' || e.status === 'error')).length;
  const allDone = entries.length > 0 && entries.every((e) => e.status === 'saved' || e.status === 'skipped' || !e.report);
  const dupDates = new Set(
    entries.filter((e) => e.date).map((e) => e.date).filter((d, i, arr) => arr.indexOf(d) !== i),
  );

  return (
    <Page title="استيراد Excel" subtitle={shop.name}>
      <div className="mx-auto max-w-2xl space-y-4">
        <div
          className={`card shine flex cursor-pointer flex-col items-center gap-3 border-2 border-dashed py-10 text-center transition-all ${
            dragOver ? 'border-accent shadow-glow' : 'border-transparent'
          }`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            addFiles(e.dataTransfer.files);
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
        >
          {parsing ? <Spinner className="icon-lg text-accent" /> : <Upload className="h-12 w-12 text-accent" />}
          <div>
            <p className="text-lg font-extrabold">اختر ملفات تقرير الكاشير</p>
            <p className="text-sm text-muted">Sales By Menu Category By Item — ملف لكل يوم، ويمكن اختيار عدة ملفات معاً</p>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {entries.map((e) => (
          <EntryCard
            key={e.key}
            entry={e}
            duplicateInBatch={!!e.date && dupDates.has(e.date)}
            onChange={(patch) => update(e.key, patch)}
            onRemove={() => setEntries((l) => l.filter((x) => x.key !== e.key))}
            onSave={() => saveEntry(e).then((ok) => ok && toast('تم حفظ الإيراد'))}
            busy={savingAll}
          />
        ))}

        {entries.length > 0 && (
          <div className="sticky bottom-3 z-30 grid gap-2 sm:grid-cols-2">
            {pendingCount > 0 && (
              <button className="btn-primary text-lg" onClick={saveAll} disabled={savingAll}>
                {savingAll ? <Spinner /> : <Save className="icon" />} حفظ الكل ({pendingCount})
              </button>
            )}
            {allDone && (
              <button className="btn-primary text-lg" onClick={() => navigate(`/shop/${shopId}?tab=revenues`)}>
                <CheckCircle2 className="icon" /> تم — عرض الإيرادات
              </button>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!dup}
        title="يوجد إيراد لهذا اليوم"
        message={
          dup && (
            <>
              يوجد إيراد مسجّل لـ <b>{shop.name}</b> بتاريخ <b>{formatDate(dup.entry.date)}</b>.
              <br />
              هل تريد استبداله ببيانات الملف <b dir="ltr">{dup.entry.fileName}</b>؟
            </>
          )
        }
        confirmText="استبدال"
        cancelText="إلغاء"
        onConfirm={() => {
          dup?.resolve(true);
          setDup(null);
        }}
        onCancel={() => {
          dup?.resolve(false);
          setDup(null);
        }}
      />
    </Page>
  );
}

function blank(key: string, fileName: string, error: string): Entry {
  return { key, fileName, report: null, parseError: error, date: '', delivery: '', credit: '', status: 'error', open: true };
}

function EntryCard({
  entry: e,
  duplicateInBatch,
  onChange,
  onRemove,
  onSave,
  busy,
}: {
  entry: Entry;
  duplicateInBatch: boolean;
  onChange: (p: Partial<Entry>) => void;
  onRemove: () => void;
  onSave: () => void;
  busy: boolean;
}) {
  const r = e.report;
  const total = r?.itemsTotal ?? 0;
  const cash = total - (parseAmount(e.delivery) || 0) - (parseAmount(e.credit) || 0);
  const locked = e.status === 'saved' || e.status === 'saving' || e.status === 'skipped';

  return (
    <div
      className={`card animate-fade-up !p-0 ${
        e.status === 'saved' ? 'border-profit/50' : e.status === 'error' ? 'border-loss/50' : ''
      }`}
    >
      <div className="flex items-center gap-3 p-4">
        <FileSpreadsheet className={`icon-lg shrink-0 ${r ? 'text-profit' : 'text-loss'}`} />
        <button className="min-w-0 flex-1 text-start" onClick={() => onChange({ open: !e.open })} disabled={!r}>
          <div className="truncate font-bold" dir="ltr" style={{ textAlign: 'right' }}>
            {e.fileName}
          </div>
          {r ? (
            <div className="text-sm text-muted">
              {e.date ? formatDateLong(e.date) : 'بدون تاريخ'} — <b className="num text-fg">{formatIQD(total)}</b>
            </div>
          ) : (
            <div className="text-sm text-loss">{e.parseError}</div>
          )}
        </button>
        {e.status === 'saved' && <CheckCircle2 className="icon shrink-0 text-profit" />}
        {e.status === 'skipped' && <Ban className="icon shrink-0 text-muted" />}
        {e.status === 'saving' && <Spinner className="text-accent" />}
        {r && <ChevronDown className={`icon shrink-0 text-muted transition-transform ${e.open ? 'rotate-180' : ''}`} />}
        {!locked && (
          <button className="btn-icon text-muted hover:bg-fg/10" onClick={onRemove} aria-label="إزالة">
            <X className="icon-sm" />
          </button>
        )}
      </div>

      {e.message && (
        <p className={`px-4 pb-3 text-sm ${e.status === 'error' ? 'text-loss' : 'text-muted'}`}>{e.message}</p>
      )}

      {r && e.open && (
        <div className="space-y-4 border-t border-line/10 p-4">
          {duplicateInBatch && (
            <p className="flex items-center gap-2 rounded-2xl bg-accent/10 p-3 text-sm">
              <AlertTriangle className="icon-sm shrink-0 text-accent" /> يوجد أكثر من ملف بنفس التاريخ في هذه الدفعة.
            </p>
          )}
          {r.warnings.map((w, i) => (
            <p key={i} className="flex items-start gap-2 rounded-2xl bg-loss/10 p-3 text-sm">
              <AlertTriangle className="icon-sm mt-0.5 shrink-0 text-loss" /> {w}
            </p>
          ))}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="field-label">التاريخ (من سطر From)</label>
              <input type="date" className="input" value={e.date} disabled={locked} onChange={(ev) => onChange({ date: ev.target.value })} />
            </div>
            <div className="rounded-2xl bg-accent/10 p-3">
              <div className="text-sm font-bold text-muted">مجموع المواد (الإيراد المعتمد)</div>
              <div className="num text-start text-xl font-extrabold text-gradient">{formatIQD(total)}</div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-xl bg-fg/5 p-2">
              <div className="text-muted">Grand Total</div>
              <div className="num font-bold">{r.grandTotal != null ? formatNumber(r.grandTotal) : '—'}</div>
            </div>
            <div className={`rounded-xl p-2 ${r.grandTotalDiff ? 'bg-loss/10' : 'bg-fg/5'}`}>
              <div className="text-muted">الفرق</div>
              <div className={`num font-bold ${r.grandTotalDiff ? 'text-loss' : ''}`}>
                {r.grandTotalDiff != null ? formatNumber(r.grandTotalDiff) : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-fg/5 p-2">
              <div className="text-muted">خصم / توصيل</div>
              <div className="num font-bold">
                {formatNumber(r.discount ?? 0)} / {formatNumber(r.deliveryCharge ?? 0)}
              </div>
            </div>
          </div>
          {r.grandTotalDiff ? (
            <p className="text-xs text-muted">الفرق مع Grand Total يُحفظ كملاحظة فقط ولا يدخل في الحساب.</p>
          ) : null}

          <div>
            <h4 className="mb-2 font-bold">الأقسام</h4>
            <div className="overflow-x-auto scrollbar-thin">
              <table className="table">
                <thead>
                  <tr>
                    <th>القسم</th>
                    <th>المواد</th>
                    <th>الكمية</th>
                    <th>المجموع</th>
                  </tr>
                </thead>
                <tbody>
                  {r.categories.map((c) => (
                    <tr key={c.category}>
                      <td className="font-bold">{c.category}</td>
                      <td className="num">{c.itemCount}</td>
                      <td className="num">{formatQty(c.qty)}</td>
                      <td className="num">{formatNumber(c.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="field-label">منه توصيل</label>
              <MoneyInput value={e.delivery} onChange={(v) => onChange({ delivery: v })} disabled={locked} placeholder="0" />
            </div>
            <div>
              <label className="field-label">منه آجل</label>
              <MoneyInput value={e.credit} onChange={(v) => onChange({ credit: v })} disabled={locked} placeholder="0" />
            </div>
          </div>
          <div className={`rounded-2xl p-3 ${cash < 0 ? 'bg-loss/10' : 'bg-profit/10'}`}>
            <span className="text-sm font-bold text-muted">النقد: </span>
            <span className={`num font-extrabold ${cash < 0 ? 'text-loss' : 'text-profit'}`}>
              {cash < 0 ? `-${formatIQD(-cash)}` : formatIQD(cash)}
            </span>
          </div>

          {!locked && (
            <button className="btn-primary w-full" onClick={onSave} disabled={busy || cash < 0 || !e.date}>
              <Save className="icon" /> حفظ هذا اليوم
            </button>
          )}
        </div>
      )}
    </div>
  );
}

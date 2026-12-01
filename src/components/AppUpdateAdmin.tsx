import { useRef, useState } from 'react';
import { Upload, Smartphone, ShieldAlert, ShieldCheck, ExternalLink } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { getAppConfig, updateAppConfig, uploadApk } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { formatDateTime } from '../lib/dates';
import { Field, Spinner, Toggle } from './ui';

const MAX_APK_BYTES = 100 * 1024 * 1024;

/** من اسم الملف الذي يولّده GitHub Actions: naeem-shops-finance-v1.2.0-code15.apk */
export function parseApkFileName(name: string): { versionName: string | null; versionCode: number | null } {
  const v = name.match(/-v(\d+(?:\.\d+){0,3})/i);
  const c = name.match(/-code(\d+)/i);
  return { versionName: v ? v[1] : null, versionCode: c ? Number(c[1]) : null };
}

/** شاشة المالك: رفع APK جديد إلى Supabase Storage وتحديد الإصدار والإجبار */
export function AppUpdateAdmin() {
  const toast = useToast();
  const { data: cfg, reload } = useAsync(getAppConfig, []);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [versionName, setVersionName] = useState('');
  const [versionCode, setVersionCode] = useState('');
  const [notes, setNotes] = useState('');
  const [forced, setForced] = useState(true); // إجباري افتراضياً
  const [busy, setBusy] = useState<'upload' | 'force' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = (f: File | null) => {
    setError(null);
    setFile(f);
    if (!f) return;
    const p = parseApkFileName(f.name);
    if (p.versionName) setVersionName(p.versionName);
    if (p.versionCode) setVersionCode(String(p.versionCode));
  };

  const publish = async () => {
    setError(null);
    const code = Number(versionCode);
    if (!file) return setError('اختر ملف APK');
    if (!/\.apk$/i.test(file.name)) return setError('الملف يجب أن يكون بصيغة .apk');
    if (file.size > MAX_APK_BYTES) return setError('حجم الملف أكبر من 100 ميغابايت');
    if (!Number.isInteger(code) || code <= 0) return setError('رقم الإصدار (versionCode) يجب أن يكون عدداً صحيحاً موجباً');
    if (versionName.length > 30) return setError('اسم الإصدار طويل جداً');
    if (cfg && code < cfg.latest_version_code && !confirm(`رقم الإصدار ${code} أقل من الإصدار الحالي ${cfg.latest_version_code}. متابعة؟`)) return;

    setBusy('upload');
    try {
      const path = `naeem-shops-finance-${code}.apk`;
      const url = await uploadApk(file, path);
      const currentMin = cfg?.min_version_code ?? 0;
      await updateAppConfig({
        latest_version_code: code,
        latest_version_name: versionName.trim() || null,
        apk_url: url,
        apk_path: path,
        release_notes: notes.trim() || null,
        min_version_code: forced ? code : Math.min(currentMin, code),
      });
      toast(forced ? 'تم نشر التحديث كتحديث إجباري' : 'تم نشر التحديث (اختياري)');
      setFile(null);
      setNotes('');
      setForced(true);
      if (fileRef.current) fileRef.current.value = '';
      reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const setMin = async (min: number) => {
    setBusy('force');
    try {
      await updateAppConfig({ min_version_code: min });
      toast(min > 0 ? 'أصبح الإصدار الحالي إجبارياً' : 'تم إلغاء التحديث الإجباري', 'info');
      reload();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="card space-y-4">
      <h2 className="flex items-center gap-2 font-extrabold">
        <Smartphone className="icon text-accent" /> تحديث تطبيق Android (للمالك)
      </h2>

      {cfg && (
        <div className="space-y-1 rounded-2xl bg-fg/5 p-3 text-sm">
          <div>
            آخر إصدار منشور:{' '}
            <b className="num">
              {cfg.latest_version_name ?? '—'} (code {cfg.latest_version_code})
            </b>
          </div>
          <div>
            أقل إصدار مسموح: <b className="num">{cfg.min_version_code}</b>{' '}
            {cfg.min_version_code > 0 && cfg.min_version_code === cfg.latest_version_code && <span className="badge-accent">إجباري</span>}
          </div>
          {cfg.apk_url && (
            <a href={cfg.apk_url} className="inline-flex items-center gap-1 text-accent underline" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="icon-sm" /> رابط التنزيل الحالي
            </a>
          )}
          <div className="text-xs text-muted">
            آخر تعديل: <span className="num">{formatDateTime(cfg.updated_at)}</span>
          </div>
          {cfg.latest_version_code > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {cfg.min_version_code < cfg.latest_version_code ? (
                <button className="btn-ghost !min-h-[2.4rem] text-sm" disabled={busy !== null} onClick={() => setMin(cfg.latest_version_code)}>
                  <ShieldAlert className="icon-sm text-loss" /> اجعل الإصدار الحالي إجبارياً
                </button>
              ) : (
                cfg.min_version_code > 0 && (
                  <button className="btn-ghost !min-h-[2.4rem] text-sm" disabled={busy !== null} onClick={() => setMin(0)}>
                    <ShieldCheck className="icon-sm text-profit" /> إلغاء الإجبار
                  </button>
                )
              )}
            </div>
          )}
        </div>
      )}

      <div className="space-y-3">
        <p className="text-sm font-bold">نشر إصدار جديد</p>
        <input
          ref={fileRef}
          type="file"
          accept=".apk,application/vnd.android.package-archive"
          className="input file:me-3 file:rounded-xl file:border-0 file:bg-accent/20 file:px-3 file:py-1.5 file:font-bold file:text-fg"
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
        />
        <p className="text-xs text-muted">
          نزّل الـ APK من GitHub Actions (Artifact) ثم ارفعه هنا. يُقرأ رقم الإصدار تلقائياً من اسم الملف (مثل <span dir="ltr">...-v1.2.0-code15.apk</span>).
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="اسم الإصدار">
            {(id) => <input id={id} className="input num" dir="ltr" placeholder="1.2.0" value={versionName} onChange={(e) => setVersionName(e.target.value)} />}
          </Field>
          <Field label="رقم الإصدار (versionCode)">
            {(id) => (
              <input id={id} className="input num" dir="ltr" inputMode="numeric" placeholder="15" value={versionCode} onChange={(e) => setVersionCode(e.target.value.replace(/\D/g, ''))} />
            )}
          </Field>
        </div>
        <Field label="ملاحظات الإصدار (تظهر للمستخدمين)">
          {(id) => <textarea id={id} className="input min-h-[4rem]" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        <Toggle checked={forced} onChange={setForced} label="تحديث إجباري (الافتراضي)" description="يمنع استخدام أي إصدار أقدم حتى يُحدَّث. أطفئه ليصبح التحديث اختيارياً" />
        {error && <p className="rounded-2xl border border-loss/40 bg-loss/10 p-3 text-sm text-loss">{error}</p>}
        <button className="btn-primary w-full" onClick={publish} disabled={busy !== null || !file}>
          {busy === 'upload' ? <Spinner /> : <Upload className="icon" />} رفع ونشر التحديث
        </button>
      </div>
    </section>
  );
}

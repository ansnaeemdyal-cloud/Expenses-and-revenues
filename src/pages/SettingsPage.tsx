import { useEffect, useState, type FormEvent } from 'react';
import { Check, Palette, Type, Timer, KeyRound, Info, Fingerprint } from 'lucide-react';
import { useAppLock } from '../contexts/AppLockContext';
import { isNative } from '../lib/native/platform';
import { AppUpdateAdmin } from '../components/AppUpdateAdmin';
import { DeliveryAppsAdmin } from '../components/DeliveryAppsAdmin';
import { biometricPossible, biometricStatus, disableBiometric, enableBiometric } from '../lib/native/biometric';
import { useAuth } from '../contexts/AuthContext';
import { FONT_SIZES, THEMES, useSettings } from '../contexts/SettingsContext';
import { useToast } from '../contexts/ToastContext';
import { supabase } from '../lib/supabase';
import { formatIraqiPhone } from '../lib/phone';
import { errorMessage } from '../lib/errors';
import { fieldErrors, passwordSchema } from '../lib/schemas';
import { Page } from '../components/Layout';
import { Field, Segmented, Spinner, Toggle } from '../components/ui';
import type { FontSize } from '../types';

const IDLE_OPTIONS = [5, 10, 15, 30, 60, 120];

export default function SettingsPage() {
  const { settings, update } = useSettings();
  const { profile, session, isAdmin, impersonation } = useAuth();
  const toast = useToast();

  const save = async (patch: Parameters<typeof update>[0]) => {
    try {
      await update(patch);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <Page title="الإعدادات">
      <div className="mx-auto max-w-2xl space-y-4">
        <section className="card space-y-3">
          <h2 className="flex items-center gap-2 font-extrabold">
            <Palette className="icon text-accent" /> ثيم الألوان
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {THEMES.map((t) => (
              <button
                key={t.id}
                onClick={() => save({ theme: t.id })}
                className={`glass relative flex items-center gap-3 rounded-2xl p-3 text-start transition-all ${
                  settings.theme === t.id ? 'border-accent shadow-glow' : ''
                }`}
                aria-pressed={settings.theme === t.id}
              >
                <span
                  className="h-10 w-10 shrink-0 rounded-xl border border-white/20"
                  style={{ background: `linear-gradient(135deg, ${t.swatch[0]} 50%, ${t.swatch[1]} 50%)` }}
                />
                <span className="text-sm font-bold">{t.name}</span>
                {settings.theme === t.id && <Check className="icon-sm absolute left-2 top-2 text-accent" />}
              </button>
            ))}
          </div>
        </section>

        <section className="card space-y-3">
          <h2 className="flex items-center gap-2 font-extrabold">
            <Type className="icon text-accent" /> حجم الخط
          </h2>
          <Segmented<FontSize>
            value={settings.font_size}
            onChange={(v) => save({ font_size: v })}
            options={FONT_SIZES.map((f) => ({ value: f.id, label: f.name }))}
          />
          <p className="text-sm text-muted">يتغير معه حجم كل عناصر البرنامج: النصوص والأزرار والجداول والأيقونات.</p>
        </section>

        {/* في تطبيق الجوال لا يوجد خروج تلقائي، فيُخفى هذا الخيار */}
        {!isNative && (
          <section className="card space-y-3">
            <h2 className="flex items-center gap-2 font-extrabold">
              <Timer className="icon text-accent" /> الخروج التلقائي عند عدم الاستخدام (الموقع)
            </h2>
            <select className="input" value={settings.idle_minutes} onChange={(e) => save({ idle_minutes: Number(e.target.value) })}>
              {IDLE_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  بعد {m} دقيقة
                </option>
              ))}
            </select>
            <p className="text-xs text-muted">ينطبق على الموقع فقط. تطبيق الجوال يبقى مسجّلاً الدخول.</p>
          </section>
        )}

        {/* أثناء الدخول كمستخدم: لا تغيير لكلمة السر أو البصمة (تخص حساب الأدمن الحقيقي) */}
        {impersonation && (
          <section className="card border-orange-400/50 text-sm text-orange-400">
            تغيير كلمة السر والبصمة غير متاح أثناء الدخول كمستخدم. ارجع لحسابك أولاً.
          </section>
        )}

        {!impersonation && <BiometricSettings userId={profile?.id ?? ''} />}

        {isAdmin && <DeliveryAppsAdmin />}

        {isAdmin && <AppUpdateAdmin />}

        {!impersonation && <ChangePassword email={session?.user.email ?? ''} />}

        <section className="card text-sm text-muted">
          <h2 className="mb-2 flex items-center gap-2 font-extrabold text-fg">
            <Info className="icon text-accent" /> الحساب
          </h2>
          <p>
            الاسم: <b className="text-fg">{profile?.full_name}</b>
          </p>
          <p>
            رقم الهاتف: <b className="num text-fg">{profile?.phone ? formatIraqiPhone(profile.phone) : '—'}</b>
          </p>
          <p className="mt-2">الإصدار {__APP_VERSION__}</p>
        </section>
      </div>
    </Page>
  );
}

function ChangePassword({ email }: { email: string }) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = passwordSchema.safeParse({ current, next, confirm });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      // التحقق من كلمة السر الحالية أولاً
      const { error: authErr } = await supabase.auth.signInWithPassword({ email, password: current });
      if (authErr) {
        setErrors({ current: 'كلمة السر الحالية غير صحيحة' });
        return;
      }
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) throw error;
      toast('تم تغيير كلمة السر');
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-3" noValidate>
      <h2 className="flex items-center gap-2 font-extrabold">
        <KeyRound className="icon text-accent" /> تغيير كلمة السر
      </h2>
      <Field label="كلمة السر الحالية" error={errors.current}>
        {(id) => <input id={id} type="password" className="input" dir="ltr" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="كلمة السر الجديدة" error={errors.next}>
          {(id) => <input id={id} type="password" className="input" dir="ltr" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
        </Field>
        <Field label="تأكيد كلمة السر" error={errors.confirm}>
          {(id) => <input id={id} type="password" className="input" dir="ltr" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
        </Field>
      </div>
      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {busy && <Spinner />} تغيير كلمة السر
      </button>
    </form>
  );
}

/** الدخول بالبصمة — Android فقط (يُخفى في المتصفح) */
function BiometricSettings({ userId }: { userId: string }) {
  const toast = useToast();
  const { biometricEnabled, refreshBiometric } = useAppLock();
  const [status, setStatus] = useState<{ supported: boolean; message?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (biometricPossible()) biometricStatus().then(setStatus);
  }, []);

  if (!biometricPossible() || !status) return null;

  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      if (on) {
        const r = await enableBiometric(userId);
        if (r === 'ok') toast('تم تفعيل الدخول بالبصمة');
        else if (r === 'error') toast('تعذّر التحقق بالبصمة', 'error');
      } else {
        await disableBiometric();
        toast('تم إلغاء الدخول بالبصمة', 'info');
      }
      await refreshBiometric();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card space-y-3">
      <h2 className="flex items-center gap-2 font-extrabold">
        <Fingerprint className="icon text-accent" /> الدخول بالبصمة
      </h2>
      <Toggle
        checked={biometricEnabled}
        onChange={toggle}
        disabled={busy || !status.supported}
        label="فتح التطبيق بالبصمة أو قفل الهاتف"
        description={
          status.supported
            ? 'عند فتح التطبيق يُطلب التحقق، مع إمكانية الدخول بكلمة السر بدلاً منه'
            : status.message ?? 'غير متاح على هذا الجهاز'
        }
      />
      <p className="text-xs text-muted">الجلسة محفوظة مشفّرة على الهاتف. تسجيل الخروج يُلغي التفعيل.</p>
    </section>
  );
}

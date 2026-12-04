import { useEffect, useState } from 'react';
import { UserPlus, KeyRound, Pencil, Trash2, ShieldCheck, Eye, PenLine, Phone, LogIn } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { createUser, deleteUser, listUsers, setUserPassword, updateUser } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { formatDateTime } from '../lib/dates';
import { fieldErrors, phoneField, userSchema } from '../lib/schemas';
import { formatIraqiPhone, toLatinDigits } from '../lib/phone';
import { Page } from '../components/Layout';
import { ConfirmDialog, EmptyState, ErrorBox, Field, Modal, PageLoader, Spinner, Toggle } from '../components/ui';
import type { ManagedUser, Role, ShopAccess } from '../types';

const ROLE_LABELS: Record<Role, string> = { admin: 'أدمن', owner: 'المالك', supervisor: 'مشرف', shop_user: 'مستخدم محل' };

const ROLE_HINTS: Record<Role, string> = {
  admin: 'كل الصلاحيات: إدارة المستخدمين، سجل التعديلات، المحذوفات، تحديث التطبيق، الرصيد الافتتاحي.',
  owner: 'يرى ويعدّل الإيرادات والمصاريف والتسديدات لكل المحلات، ويرى كل التقارير والتقرير الإجمالي. بدون إدارة المستخدمين أو النظام.',
  supervisor: 'يرى المحلات المحددة له فقط، بصلاحية عرض أو عرض + تعديل لكل محل.',
  shop_user: 'يرى ويعدّل محله فقط، ولا يرى أي محل آخر ولا التقرير الإجمالي.',
};

/** الأدمن والمالك يريان كل المحلات فلا تُحدَّد لهما محلات */
const allShops = (r: Role) => r === 'admin' || r === 'owner';

function displayPhone(u: ManagedUser) {
  return u.phone ? formatIraqiPhone(u.phone) : 'بدون رقم (حساب ببريد)';
}

export default function UsersPage() {
  const toast = useToast();
  const { profile, startImpersonation } = useAuth();
  const navigate = useNavigate();
  const [impFor, setImpFor] = useState<ManagedUser | null>(null);
  const { data, error, loading, reload } = useAsync(listUsers, []);
  const [editing, setEditing] = useState<ManagedUser | 'new' | null>(null);
  const [pwFor, setPwFor] = useState<ManagedUser | null>(null);
  const [delFor, setDelFor] = useState<ManagedUser | null>(null);
  const [busy, setBusy] = useState(false);
  const { shops } = useAuth();
  const shopName = (id: number) => shops.find((s) => s.id === id)?.name ?? `#${id}`;

  const doDelete = async () => {
    if (!delFor) return;
    setBusy(true);
    try {
      await deleteUser(delFor.id);
      toast('تم حذف المستخدم');
      setDelFor(null);
      reload();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const doImpersonate = async () => {
    if (!impFor) return;
    setBusy(true);
    try {
      await startImpersonation(impFor.id);
      toast(`أنت الآن تتحكم كـ ${impFor.full_name}`);
      setImpFor(null);
      navigate('/', { replace: true });
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page
      title="المستخدمون"
      backTo="/"
      actions={
        <button className="btn-primary !min-h-[2.6rem] !px-3" onClick={() => setEditing('new')}>
          <UserPlus className="icon" /> <span className="hidden sm:inline">مستخدم جديد</span>
        </button>
      }
    >
      {loading && !data ? (
        <PageLoader />
      ) : error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : !data?.length ? (
        <EmptyState text="لا يوجد مستخدمون" />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {data.map((u) => (
            <li key={u.id} className={`card animate-fade-up ${!u.active ? 'opacity-60' : ''}`}>
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-extrabold">{u.full_name}</h3>
                    <span className={allShops(u.role) ? 'badge-accent' : 'badge'}>{ROLE_LABELS[u.role]}</span>
                    {!u.active && <span className="badge border-loss/40 text-loss">معطّل</span>}
                  </div>
                  <p className="flex items-center gap-1.5 text-sm text-muted">
                    <Phone className="icon-sm" />
                    <span className="num">{displayPhone(u)}</span>
                  </p>
                </div>
              </div>
              {!allShops(u.role) && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {u.shops.map((s) => (
                    <span key={s.shop_id} className="badge">
                      {s.can_edit ? <PenLine className="icon-sm text-profit" /> : <Eye className="icon-sm text-muted" />}
                      {shopName(s.shop_id)}
                    </span>
                  ))}
                  {u.role === 'supervisor' && u.can_view_total && (
                    <span className="badge-accent">
                      <ShieldCheck className="icon-sm" /> التقرير الإجمالي
                    </span>
                  )}
                </div>
              )}
              <p className="mb-3 text-xs text-muted">
                آخر دخول: {u.last_sign_in_at ? <span className="num">{formatDateTime(u.last_sign_in_at)}</span> : 'لم يدخل بعد'}
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button className="btn-ghost !px-2 text-sm" onClick={() => setEditing(u)}>
                  <Pencil className="icon-sm" /> تعديل
                </button>
                <button className="btn-ghost !px-2 text-sm" onClick={() => setPwFor(u)}>
                  <KeyRound className="icon-sm" /> كلمة السر
                </button>
                <button className="btn-danger !px-2 text-sm" onClick={() => setDelFor(u)} disabled={u.id === profile?.id}>
                  <Trash2 className="icon-sm" /> حذف
                </button>
              </div>
              {u.active && u.role !== 'admin' && u.id !== profile?.id && (
                <button
                  className="btn-ghost mt-2 w-full border border-orange-400/50 !min-h-[2.4rem] text-sm text-orange-400"
                  onClick={() => setImpFor(u)}
                >
                  <LogIn className="icon-sm" /> الدخول كمستخدم
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!impFor}
        title="الدخول كمستخدم"
        message={
          <>
            ستتحكم كـ <b>{impFor?.full_name}</b> بصلاحياته ومحلاته فقط (إضافة، تعديل، حذف، استيراد، تسديد...).
            <br />
            كل عملية تُسجَّل باسمه مع أنك نفّذتها نيابةً عنه. تنتهي الجلسة بعد 30 دقيقة خمول أو بالضغط على «رجوع لحسابي».
          </>
        }
        confirmText="دخول"
        cancelText="إلغاء"
        busy={busy}
        onConfirm={doImpersonate}
        onCancel={() => setImpFor(null)}
      />

      {editing && (
        <UserModal
          user={editing === 'new' ? null : editing}
          selfId={profile?.id ?? ''}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {pwFor && <PasswordModal user={pwFor} onClose={() => setPwFor(null)} />}
      <ConfirmDialog
        open={!!delFor}
        danger
        busy={busy}
        title="حذف مستخدم"
        message={delFor && <>سيتم حذف حساب <b>{delFor.full_name}</b> نهائياً ولن يتمكن من الدخول. (البيانات المالية التي أدخلها تبقى محفوظة.) يمكنك بدلاً من ذلك تعطيل الحساب من زر التعديل.</>}
        confirmText="حذف نهائي"
        onConfirm={doDelete}
        onCancel={() => setDelFor(null)}
      />
    </Page>
  );
}

function UserModal({ user, selfId, onClose, onSaved }: { user: ManagedUser | null; selfId: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { shops } = useAuth();
  const isNew = !user;
  const isSelf = user?.id === selfId;
  const [phone, setPhone] = useState(user?.phone ? formatIraqiPhone(user.phone) : '');
  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(user?.role ?? 'shop_user');
  const [canViewTotal, setCanViewTotal] = useState(user?.can_view_total ?? false);
  const [active, setActive] = useState(user?.active ?? true);
  const [access, setAccess] = useState<ShopAccess[]>(user?.shops ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // مستخدم المحل: محل واحد فقط ومع صلاحية تعديل افتراضياً
  useEffect(() => {
    if (role === 'shop_user' && access.length > 1) setAccess(access.slice(0, 1));
  }, [role, access]);

  const toggleShop = (id: number) => {
    const has = access.find((a) => a.shop_id === id);
    if (role === 'shop_user') {
      setAccess(has ? [] : [{ shop_id: id, can_edit: true }]);
    } else {
      setAccess(has ? access.filter((a) => a.shop_id !== id) : [...access, { shop_id: id, can_edit: false }]);
    }
  };

  const setEdit = (id: number, can_edit: boolean) => setAccess(access.map((a) => (a.shop_id === id ? { ...a, can_edit } : a)));

  const submit = async () => {
    const errs: Record<string, string> = {};
    if (isNew) {
      const parsed = userSchema.safeParse({ phone, full_name: fullName, password, role });
      if (!parsed.success) Object.assign(errs, fieldErrors(parsed.error));
    } else {
      if (!fullName.trim()) errs.full_name = 'الاسم مطلوب';
      if (phone.trim() || !user.phone) {
        const p = phoneField.safeParse(phone);
        if (!p.success) errs.phone = p.error.issues[0].message;
      }
    }
    if (!allShops(role) && access.length === 0) errs.shops = 'اختر محلاً واحداً على الأقل';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    try {
      const payload = { full_name: fullName.trim(), role, can_view_total: role === 'supervisor' && canViewTotal, shops: allShops(role) ? [] : access };
      if (isNew) {
        await createUser({ ...payload, phone: phone.trim(), password });
        toast('تم إنشاء الحساب — يدخل المستخدم برقم هاتفه وكلمة السر');
      } else {
        await updateUser(user.id, { ...payload, active, phone: phone.trim() || undefined });
        toast('تم حفظ التعديلات');
      }
      onSaved();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={isNew ? 'مستخدم جديد' : `تعديل: ${user.full_name}`}
      footer={
        <>
          <button className="btn-primary flex-1" onClick={submit} disabled={busy}>
            {busy && <Spinner />} حفظ
          </button>
          <button className="btn-ghost flex-1" onClick={onClose} disabled={busy}>
            إلغاء
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="الاسم" error={errors.full_name}>
          {(id) => <input id={id} className="input" value={fullName} maxLength={100} onChange={(e) => setFullName(e.target.value)} />}
        </Field>
        <Field
          label="رقم الهاتف (يُستخدم للدخول)"
          error={errors.phone}
          hint={isNew ? 'رقم موبايل عراقي، مثال: 07701234567' : 'غيّره فقط إذا تغيّر رقم المستخدم'}
        >
          {(id) => (
            <input
              id={id}
              type="tel"
              inputMode="tel"
              dir="ltr"
              className={`input num text-left ${errors.phone ? 'input-error' : ''}`}
              placeholder="07XX XXX XXXX"
              autoComplete="off"
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(toLatinDigits(e.target.value))}
            />
          )}
        </Field>
        {isNew && (
          <Field label="كلمة السر" error={errors.password} hint="8 أحرف على الأقل">
            {(id) => <input id={id} className="input" dir="ltr" type="text" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
        )}
        <Field label="الدور" error={errors.role} hint={ROLE_HINTS[role]}>
          {(id) => (
            <select id={id} className="input" value={role} disabled={isSelf} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="shop_user">مستخدم محل — يرى محله فقط</option>
              <option value="supervisor">مشرف — يرى المحلات المحددة</option>
              <option value="owner">المالك — يرى ويعدّل بيانات كل المحلات والتقارير</option>
              <option value="admin">أدمن — كل الصلاحيات وإدارة النظام</option>
            </select>
          )}
        </Field>

        {!allShops(role) && (
          <div>
            <p className="field-label">{role === 'shop_user' ? 'المحل (واحد فقط)' : 'المحلات المسموحة'}</p>
            <div className="space-y-2">
              {shops.map((s) => {
                const a = access.find((x) => x.shop_id === s.id);
                return (
                  <div key={s.id} className={`glass flex flex-wrap items-center gap-2 rounded-2xl p-2 ${a ? 'border-accent/50' : ''}`}>
                    <label className="flex flex-1 cursor-pointer items-center gap-3 px-2 py-1">
                      <input
                        type={role === 'shop_user' ? 'radio' : 'checkbox'}
                        name="shop"
                        className="h-5 w-5 accent-[rgb(var(--accent))]"
                        checked={!!a}
                        onChange={() => toggleShop(s.id)}
                      />
                      <span className="font-bold">{s.name}</span>
                    </label>
                    {a && (
                      <div className="seg !p-0.5 text-xs">
                        <button type="button" className="seg-item !py-1.5" aria-selected={!a.can_edit} onClick={() => setEdit(s.id, false)}>
                          عرض فقط
                        </button>
                        <button type="button" className="seg-item !py-1.5" aria-selected={a.can_edit} onClick={() => setEdit(s.id, true)}>
                          عرض + تعديل
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {errors.shops && <p className="field-error">{errors.shops}</p>}
          </div>
        )}

        {role === 'supervisor' && (
          <Toggle checked={canViewTotal} onChange={setCanViewTotal} label="يرى التقرير الإجمالي" description="لمجموع محلاته المسموحة" />
        )}
        {!isNew && (
          <Toggle
            checked={active}
            onChange={setActive}
            disabled={isSelf}
            label="الحساب مفعّل"
            description={active ? 'يستطيع الدخول' : 'ممنوع من الدخول'}
          />
        )}
      </div>
    </Modal>
  );
}

function PasswordModal({ user, onClose }: { user: ManagedUser; onClose: () => void }) {
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    if (pw.length < 8) {
      setErr('كلمة السر 8 أحرف على الأقل');
      return;
    }
    setBusy(true);
    try {
      await setUserPassword(user.id, pw);
      toast('تم تغيير كلمة السر');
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
      title={`كلمة سر جديدة: ${user.full_name}`}
      footer={
        <>
          <button className="btn-primary flex-1" onClick={submit} disabled={busy}>
            {busy && <Spinner />} حفظ
          </button>
          <button className="btn-ghost flex-1" onClick={onClose}>
            إلغاء
          </button>
        </>
      }
    >
      <Field label="كلمة السر الجديدة" error={err ?? undefined}>
        {(id) => <input id={id} className="input" dir="ltr" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />}
      </Field>
    </Modal>
  );
}

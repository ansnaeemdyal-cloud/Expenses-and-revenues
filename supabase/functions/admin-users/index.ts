// =====================================================================
// Edge Function: admin-users — إدارة المستخدمين (للأدمن فقط)
// مفتاح service_role يُقرأ من متغيرات بيئة الدالة فقط ولا يصل للواجهة أبداً.
// الأوامر: list | create | update | set_password | delete
// الدخول برقم الهاتف: الرقم الموحّد 964XXXXXXXXXX يُخزَّن داخلياً كبريد 964XXXXXXXXXX@LOGIN_DOMAIN
// =====================================================================
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { DEFAULT_LOGIN_DOMAIN, normalizeIraqiPhone, phoneToEmail } from '../_shared/phone.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;

/**
 * مفتاح الخادم: service_role القديم، أو المفتاح السرّي الجديد (sb_secret_...) من SUPABASE_SECRET_KEYS
 * (المشاريع التي تستخدم المفاتيح الجديدة وقد عطّلت المفاتيح القديمة).
 */
function serverKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS') ?? '';
  try {
    const parsed = JSON.parse(raw) as Record<string, string> | string[];
    const values = Array.isArray(parsed) ? parsed : Object.values(parsed);
    const k = (parsed as Record<string, string>).default ?? values[0];
    if (k) return k;
  } catch {
    if (raw.startsWith('sb_secret_')) return raw;
  }
  throw new Error('لا يوجد مفتاح خادم (SUPABASE_SERVICE_ROLE_KEY أو SUPABASE_SECRET_KEYS)');
}
const SERVICE_KEY = serverKey();
// يجب أن يطابق VITE_LOGIN_DOMAIN في الواجهة
const LOGIN_DOMAIN = (Deno.env.get('LOGIN_DOMAIN') || DEFAULT_LOGIN_DOMAIN).trim().toLowerCase();
// أصول مسموحة لـ CORS (مفصولة بفواصل). الافتراضي * لأن الحماية بالتوكن وليست بالكوكيز
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '*').split(',').map((s) => s.trim());

// admin: كل الصلاحيات وإدارة النظام — owner (المالك): يرى ويعدّل بيانات كل المحلات بدون إدارة النظام
type Role = 'admin' | 'owner' | 'supervisor' | 'shop_user';
const ROLES: Role[] = ['admin', 'owner', 'supervisor', 'shop_user'];

/** الأدمن والمالك يريان كل المحلات فلا تُحدَّد لهما محلات */
const ALL_SHOPS = (r: Role) => r === 'admin' || r === 'owner';

interface ShopAccess {
  shop_id: number;
  can_edit: boolean;
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function corsHeaders(origin: string | null): Record<string, string> {
  const allow =
    ALLOWED_ORIGINS.includes('*') ? '*' : origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-impersonation-session',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json; charset=utf-8' },
  });
}

// ---------- التحقق من المدخلات ----------
function str(v: unknown, field: string, min = 1, max = 200): string {
  if (typeof v !== 'string') throw new HttpError(400, `الحقل ${field} مطلوب`);
  const s = v.trim();
  if (s.length < min || s.length > max) throw new HttpError(400, `طول الحقل ${field} غير صحيح`);
  return s;
}

function uuid(v: unknown, field = 'user_id'): string {
  const s = str(v, field, 36, 36);
  if (!/^[0-9a-f-]{36}$/i.test(s)) throw new HttpError(400, `${field} غير صالح`);
  return s;
}

function password(v: unknown): string {
  if (typeof v !== 'string' || v.length < 8 || v.length > 72) {
    throw new HttpError(400, 'كلمة السر يجب أن تكون 8 أحرف على الأقل');
  }
  return v;
}

function role(v: unknown): Role {
  if (typeof v !== 'string' || !ROLES.includes(v as Role)) throw new HttpError(400, 'الدور غير صالح');
  return v as Role;
}

function shops(v: unknown, r: Role): ShopAccess[] {
  if (ALL_SHOPS(r)) return [];
  if (!Array.isArray(v)) throw new HttpError(400, 'قائمة المحلات مطلوبة');
  const out: ShopAccess[] = [];
  const seen = new Set<number>();
  for (const x of v) {
    const id = Number((x as ShopAccess)?.shop_id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'معرّف محل غير صالح');
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ shop_id: id, can_edit: Boolean((x as ShopAccess).can_edit) });
  }
  if (out.length === 0) throw new HttpError(400, 'يجب اختيار محل واحد على الأقل');
  if (r === 'shop_user' && out.length !== 1) throw new HttpError(400, 'مستخدم المحل يرتبط بمحل واحد فقط');
  return out;
}

/** رقم الهاتف => الرقم الموحّد + البريد الداخلي (نفس دالة الواجهة) */
function phoneLogin(v: unknown): { phone: string; email: string } {
  const r = normalizeIraqiPhone(typeof v === 'string' ? v : '');
  if (!r.ok) throw new HttpError(400, r.error);
  return { phone: r.phone, email: phoneToEmail(r.phone, LOGIN_DOMAIN) };
}

async function assertPhoneFree(admin: SupabaseClient, phone: string, exceptId?: string) {
  let q = admin.from('profiles').select('id').eq('phone', phone);
  if (exceptId) q = q.neq('id', exceptId);
  const { data } = await q.maybeSingle();
  if (data) throw new HttpError(409, 'رقم الهاتف مسجّل لمستخدم آخر');
}

async function audit(admin: SupabaseClient, actor: { id: string; name: string }, recordId: string, action: string, oldData: unknown, newData: unknown) {
  await admin.from('audit_log').insert({
    user_id: actor.id,
    user_name: actor.name,
    table_name: 'users',
    record_id: recordId,
    action: 'ADMIN',
    old_data: oldData ? { op: action, ...(oldData as object) } : null,
    new_data: newData ? { op: action, ...(newData as object) } : { op: action },
  });
}

async function replaceShops(admin: SupabaseClient, userId: string, list: ShopAccess[]) {
  const { error: delErr } = await admin.from('user_shops').delete().eq('user_id', userId);
  if (delErr) throw new HttpError(500, delErr.message);
  if (list.length) {
    const { error } = await admin.from('user_shops').insert(list.map((s) => ({ user_id: userId, ...s })));
    if (error) throw new HttpError(400, 'تعذر حفظ المحلات: ' + error.message);
  }
}

async function snapshot(admin: SupabaseClient, userId: string) {
  const { data: p } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle();
  const { data: s } = await admin.from('user_shops').select('shop_id, can_edit').eq('user_id', userId);
  return p ? { ...p, shops: s ?? [] } : null;
}

// ---------- المعالج ----------
Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, origin);

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) throw new HttpError(401, 'غير مصرح');
    // أثناء "الدخول كمستخدم" ممنوع أي تغيير للحسابات أو الصلاحيات أو كلمات السر
    if (req.headers.get('x-impersonation-session')) {
      throw new HttpError(403, 'غير مسموح أثناء الدخول كمستخدم — ارجع لحسابك أولاً');
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 1) التحقق من هوية المنادي بتوكنه لدى Supabase Auth
    //    (يعمل مع المفاتيح القديمة والجديدة، ومع مفاتيح توقيع JWT الجديدة)
    const token = authHeader.slice('Bearer '.length).trim();
    const { data: userData, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userData.user) throw new HttpError(401, 'جلسة غير صالحة، سجّل الدخول من جديد');

    // 2) التأكد أنه أدمن فعّال
    const { data: caller } = await admin
      .from('profiles')
      .select('id, full_name, role, active')
      .eq('id', userData.user.id)
      .maybeSingle();
    if (!caller || !caller.active || caller.role !== 'admin') throw new HttpError(403, 'هذه العملية للأدمن فقط');
    const actor = { id: caller.id as string, name: caller.full_name as string };

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.action !== 'string') throw new HttpError(400, 'طلب غير صالح');

    switch (body.action) {
      // ---------------- قائمة المستخدمين ----------------
      case 'list': {
        const { data: profiles, error } = await admin
          .from('profiles')
          .select('id, username, phone, full_name, role, can_view_total, active, created_at, user_shops(shop_id, can_edit)')
          .order('created_at');
        if (error) throw new HttpError(500, error.message);
        const authUsers = new Map<string, { last_sign_in_at?: string }>();
        let page = 1;
        for (;;) {
          const { data, error: le } = await admin.auth.admin.listUsers({ page, perPage: 200 });
          if (le) throw new HttpError(500, le.message);
          for (const u of data.users) authUsers.set(u.id, { last_sign_in_at: u.last_sign_in_at });
          if (data.users.length < 200) break;
          page++;
        }
        // البريد الداخلي لا يُرسل للواجهة؛ نعرض الرقم فقط
        const users = (profiles ?? []).map(({ user_shops, ...p }) => ({
          ...p,
          shops: (user_shops as ShopAccess[]) ?? [],
          last_sign_in_at: authUsers.get(p.id)?.last_sign_in_at ?? null,
        }));
        return json({ users }, 200, origin);
      }

      // ---------------- إنشاء مستخدم ----------------
      case 'create': {
        const { phone, email } = phoneLogin(body.phone);
        const fullName = str(body.full_name, 'الاسم', 1, 100);
        const pw = password(body.password);
        const r = role(body.role);
        const list = shops(body.shops, r);
        const canViewTotal = ALL_SHOPS(r) ? true : r === 'supervisor' ? Boolean(body.can_view_total) : false;

        await assertPhoneFree(admin, phone);

        const { data: created, error: ce } = await admin.auth.admin.createUser({
          email,
          password: pw,
          email_confirm: true,
          user_metadata: { full_name: fullName },
        });
        if (ce || !created.user) {
          const msg = ce?.message?.includes('already') ? 'رقم الهاتف مسجّل مسبقاً' : ce?.message ?? 'تعذر إنشاء الحساب';
          throw new HttpError(400, msg);
        }
        const uid = created.user.id;
        try {
          const { error: pe } = await admin.from('profiles').insert({
            id: uid,
            username: phone,
            phone,
            full_name: fullName,
            role: r,
            can_view_total: canViewTotal,
            active: true,
          });
          if (pe) throw new HttpError(400, 'تعذر حفظ الملف: ' + pe.message);
          const { error: se } = await admin.from('user_settings').insert({ user_id: uid });
          if (se) throw new HttpError(400, se.message);
          await replaceShops(admin, uid, list);
        } catch (e) {
          // تراجع: حذف حساب المصادقة حتى لا يبقى حساب بلا ملف
          await admin.auth.admin.deleteUser(uid);
          throw e;
        }
        await audit(admin, actor, uid, 'create_user', null, await snapshot(admin, uid));
        return json({ id: uid, phone }, 200, origin);
      }

      // ---------------- تعديل مستخدم ----------------
      case 'update': {
        const uid = uuid(body.user_id);
        const before = await snapshot(admin, uid);
        if (!before) throw new HttpError(404, 'المستخدم غير موجود');
        const r = role(body.role);
        const active = body.active === undefined ? before.active : Boolean(body.active);
        if (uid === actor.id && (r !== 'admin' || !active)) {
          throw new HttpError(400, 'لا يمكنك إلغاء صلاحية الأدمن عن حسابك أو تعطيله بنفسك');
        }
        const list = shops(body.shops, r);
        const fullName = body.full_name === undefined ? before.full_name : str(body.full_name, 'الاسم', 1, 100);
        const canViewTotal = ALL_SHOPS(r) ? true : r === 'supervisor' ? Boolean(body.can_view_total) : false;

        // تغيير رقم الهاتف (اختياري): يتغير بريد الدخول الداخلي معه
        let phone: string | null = before.phone ?? null;
        if (body.phone !== undefined && body.phone !== null && body.phone !== '') {
          const next = phoneLogin(body.phone);
          if (next.phone !== before.phone) {
            await assertPhoneFree(admin, next.phone, uid);
            const { error: ee } = await admin.auth.admin.updateUserById(uid, { email: next.email, email_confirm: true });
            if (ee) throw new HttpError(400, ee.message.includes('already') ? 'رقم الهاتف مسجّل مسبقاً' : ee.message);
            phone = next.phone;
          }
        }

        const { error: ue } = await admin
          .from('profiles')
          .update({ full_name: fullName, role: r, can_view_total: canViewTotal, active, phone, username: phone ?? before.username })
          .eq('id', uid);
        if (ue) throw new HttpError(400, ue.message);
        await replaceShops(admin, uid, list);

        if (active !== before.active) {
          // تعطيل الحساب يمنع تسجيل الدخول ويُبطل الجلسات الجديدة
          const { error: be } = await admin.auth.admin.updateUserById(uid, {
            ban_duration: active ? 'none' : '876000h',
          });
          if (be) throw new HttpError(400, be.message);
        }
        await audit(admin, actor, uid, 'update_user', before, await snapshot(admin, uid));
        return json({ ok: true }, 200, origin);
      }

      // ---------------- تغيير كلمة سر مستخدم ----------------
      case 'set_password': {
        const uid = uuid(body.user_id);
        const pw = password(body.password);
        const { error } = await admin.auth.admin.updateUserById(uid, { password: pw });
        if (error) throw new HttpError(400, error.message);
        await audit(admin, actor, uid, 'set_password', null, { user_id: uid });
        return json({ ok: true }, 200, origin);
      }

      // ---------------- حذف مستخدم ----------------
      case 'delete': {
        const uid = uuid(body.user_id);
        if (uid === actor.id) throw new HttpError(400, 'لا يمكنك حذف حسابك');
        const before = await snapshot(admin, uid);
        const { error } = await admin.auth.admin.deleteUser(uid);
        if (error) throw new HttpError(400, error.message);
        await audit(admin, actor, uid, 'delete_user', before, null);
        return json({ ok: true }, 200, origin);
      }

      default:
        throw new HttpError(400, 'أمر غير معروف');
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status, origin);
    console.error(e);
    return json({ error: 'خطأ داخلي في الخادم' }, 500, origin);
  }
});

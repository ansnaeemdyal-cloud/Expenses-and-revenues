-- =====================================================================
-- الأدوار:
--   admin (أدمن)      : كل الصلاحيات — إدارة المستخدمين، سجل التعديلات، المحذوفات والاسترجاع،
--                       تحديث التطبيق، الرصيد الافتتاحي، وكل البيانات.
--   owner (المالك)    : يرى ويعدّل البيانات المالية لكل المحلات (إيرادات، مصاريف، تسديدات)
--                       ويرى كل التقارير والتقرير الإجمالي — بدون أي صلاحيات إدارة النظام.
--   supervisor / shop_user : كما هي.
-- =====================================================================

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active and p.role = 'admin'
  );
$$;

-- اسم تاريخي: كل السياسات والدوال السابقة التي تستدعي is_owner() كانت لصلاحيات إدارة النظام
-- (المستخدمون، سجل التعديلات، الاسترجاع، تحديث التطبيق، الرصيد الافتتاحي)، فأصبحت للأدمن فقط.
create or replace function public.is_owner()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_admin();
$$;

-- الأدمن والمالك يريان ويعدّلان كل المحلات
create or replace function public.can_view_shop(p_shop_id integer)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (
        p.role in ('admin', 'owner')
        or exists (select 1 from public.user_shops us where us.user_id = p.id and us.shop_id = p_shop_id)
      )
  );
$$;

create or replace function public.can_edit_shop(p_shop_id integer)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (
        p.role in ('admin', 'owner')
        or exists (
          select 1 from public.user_shops us
          where us.user_id = p.id and us.shop_id = p_shop_id and us.can_edit
        )
      )
  );
$$;

create or replace function public.can_view_total()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (p.role in ('admin', 'owner') or (p.role = 'supervisor' and p.can_view_total))
  );
$$;

-- الحسابات التي كانت "owner" (أصحاب النظام الحاليون) تصبح "admin" — مرة واحدة فقط:
-- لا يُنفَّذ إن وُجد أدمن، حتى لا يُرقّى حساب "المالك" الجديد إن أُعيد تشغيل الملف لاحقاً.
update public.profiles set role = 'admin', can_view_total = true
where role = 'owner'
  and not exists (select 1 from public.profiles where role = 'admin');

-- إنشاء أول أدمن من محرر SQL (برقم الهاتف أو البريد)
create or replace function public.make_admin(
  p_login     text,
  p_full_name text default 'الأدمن',
  p_domain    text default 'phone.naeem-shops.app'
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_uid   uuid;
  v_email text;
  v_phone text;
begin
  if position('@' in coalesce(p_login, '')) > 0 then
    v_email := lower(btrim(p_login));
    v_phone := public.normalize_iraqi_phone(split_part(v_email, '@', 1));
  else
    v_phone := public.normalize_iraqi_phone(p_login);
    if v_phone is null then
      raise exception 'رقم الهاتف غير صحيح: % (مثال صحيح: 07701234567)', p_login;
    end if;
    v_email := v_phone || '@' || lower(btrim(p_domain));
  end if;

  select id into v_uid from auth.users where lower(email) = v_email;
  if v_uid is null then
    raise exception 'لا يوجد مستخدم في Authentication > Users بالبريد: %  — أنشئه أولاً بهذا البريد بالضبط', v_email;
  end if;

  insert into public.profiles (id, username, full_name, role, can_view_total, active, phone)
  values (v_uid, coalesce(v_phone, v_email), p_full_name, 'admin', true, true, v_phone)
  on conflict (id) do update
    set role = 'admin', active = true, can_view_total = true,
        full_name = excluded.full_name, phone = coalesce(excluded.phone, public.profiles.phone);

  insert into public.user_settings (user_id) values (v_uid) on conflict (user_id) do nothing;
  return v_uid;
end;
$$;

-- للتوافق مع الخطوات القديمة: make_owner تنشئ أدمن أيضاً (أول حساب يجب أن يدير النظام)
create or replace function public.make_owner(p_login text, p_full_name text default 'الأدمن', p_domain text default 'phone.naeem-shops.app')
returns uuid
language sql security definer set search_path = public
as $$
  select public.make_admin(p_login, p_full_name, p_domain);
$$;

revoke execute on function public.make_admin(text, text, text), public.make_owner(text, text, text) from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- =====================================================================
-- الدخول برقم الهاتف (داخلياً Email/Password: 964XXXXXXXXXX@<LOGIN_DOMAIN>)
-- =====================================================================

-- رقم الهاتف الموحّد لكل مستخدم: فريد ومتحقق من صيغته
alter table public.profiles add column if not exists phone text;
do $$ begin
  alter table public.profiles add constraint profiles_phone_format check (phone is null or phone ~ '^9647[3-9][0-9]{8}$');
exception when duplicate_object then null; end $$;
create unique index if not exists profiles_phone_uniq on public.profiles (phone) where phone is not null;

-- نفس قواعد supabase/functions/_shared/phone.ts (تُستخدم في make_owner فقط)
-- تُرجع 964XXXXXXXXXX أو null إن كان الرقم غير صالح
create or replace function public.normalize_iraqi_phone(p_input text)
returns text
language plpgsql immutable set search_path = public
as $$
declare
  s text;
  loc text;
begin
  if p_input is null then return null; end if;
  -- الأرقام العربية والفارسية => إنجليزية
  s := translate(p_input, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  s := regexp_replace(btrim(s), '[\s\-().‎‏‪-‮]', '', 'g');
  if left(s, 1) = '+' then s := substr(s, 2);
  elsif left(s, 2) = '00' then s := substr(s, 3);
  end if;
  if s !~ '^[0-9]+$' then return null; end if;
  if left(s, 3) = '964' then
    loc := substr(s, 4);
    if left(loc, 1) = '0' then loc := substr(loc, 2); end if;
  elsif left(s, 1) = '0' then
    loc := substr(s, 2);
  else
    loc := s;
  end if;
  if loc !~ '^7[3-9][0-9]{8}$' then return null; end if;
  return '964' || loc;
end;
$$;

-- إنشاء/ترقية المالك: يقبل رقم هاتف (الطريقة المعتمدة) أو بريداً
drop function if exists public.make_owner(text, text);
create or replace function public.make_owner(
  p_login     text,
  p_full_name text default 'المالك',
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
  values (v_uid, coalesce(v_phone, v_email), p_full_name, 'owner', true, true, v_phone)
  on conflict (id) do update
    set role = 'owner', active = true, can_view_total = true,
        full_name = excluded.full_name, phone = coalesce(excluded.phone, public.profiles.phone);

  insert into public.user_settings (user_id) values (v_uid) on conflict (user_id) do nothing;
  return v_uid;
end;
$$;

revoke execute on function public.make_owner(text, text, text) from public, anon, authenticated;
revoke execute on function public.normalize_iraqi_phone(text) from public, anon, authenticated;

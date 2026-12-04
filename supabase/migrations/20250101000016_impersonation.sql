-- =====================================================================
-- الدخول كمستخدم (Impersonation) — تحكّم كامل بصلاحيات المستخدم المستهدف فقط
--
-- كيف يعمل (بدون service_role في الواجهة وبدون أي دخول فعلي بحساب المستخدم):
--   1) الأدمن يستدعي start_impersonation(المستخدم) فتُنشأ "جلسة" في impersonation_sessions
--      مربوطة بحساب الأدمن الحقيقي (auth.uid() من JWT الموقّع).
--   2) الواجهة ترسل رقم الجلسة في الترويسة x-impersonation-session مع طلبات REST/RPC.
--   3) public.app_uid() = "المستخدم الفعلي": إن وُجدت الترويسة لا تُقبل إلا إذا كانت الجلسة
--      للأدمن نفسه (admin_id = auth.uid())، مفتوحة، نشطة خلال آخر 30 دقيقة، والأدمن ما زال أدمن
--      فعّالاً والمستهدف فعّالاً وليس أدمن. غير ذلك => خطأ IMPERSONATION_EXPIRED (لا رجوع صامت
--      لصلاحيات الأدمن). رقم الجلسة وحده لا قيمة له لأي حساب آخر.
--   4) كل دوال الصلاحيات (can_view_shop / can_edit_shop / is_admin / ...) تعتمد app_uid()،
--      فتُطبَّق صلاحيات ومحلات المستخدم المستهدف حرفياً في RLS والدوال.
--   5) created_by / updated_by / deleted_by = المستخدم المستهدف، و acted_by = الأدمن،
--      وسجل التعديلات يحفظ الاثنين. بداية ونهاية كل جلسة تُسجَّل.
-- =====================================================================

-- ---------- جدول الجلسات ----------
create table if not exists public.impersonation_sessions (
  id               uuid primary key default gen_random_uuid(),
  admin_id         uuid not null references public.profiles (id) on delete cascade,
  target_id        uuid not null references public.profiles (id) on delete cascade,
  started_at       timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  ended_at         timestamptz,
  end_reason       text check (end_reason in ('manual', 'logout', 'idle', 'replaced')),
  constraint impersonation_not_self check (admin_id <> target_id)
);
create index if not exists impersonation_open_idx on public.impersonation_sessions (admin_id) where ended_at is null;

alter table public.impersonation_sessions enable row level security;
drop policy if exists impersonation_sessions_select on public.impersonation_sessions;
create policy impersonation_sessions_select on public.impersonation_sessions for select to authenticated
  using (admin_id = auth.uid());
revoke all on public.impersonation_sessions from anon, authenticated;
grant select on public.impersonation_sessions to authenticated;

-- ---------- أعمدة "نُفِّذ بواسطة" ----------
alter table public.revenues          add column if not exists acted_by uuid;
alter table public.expenses          add column if not exists acted_by uuid;
alter table public.supplier_payments add column if not exists acted_by uuid;
alter table public.suppliers         add column if not exists acted_by uuid;
alter table public.audit_log         add column if not exists acted_by uuid;
alter table public.audit_log         add column if not exists acted_by_name text;

do $$ begin
  alter table public.audit_log drop constraint if exists audit_log_action_check;
  alter table public.audit_log add constraint audit_log_action_check
    check (action in ('INSERT', 'UPDATE', 'DELETE', 'RESTORE', 'ADMIN', 'IMPERSONATE_START', 'IMPERSONATE_END'));
end $$;

-- ---------- المستخدم الفعلي ----------
create or replace function public.impersonation_header()
returns uuid
language plpgsql stable set search_path = public
as $$
declare v text;
begin
  v := nullif(btrim(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-impersonation-session', '')), '');
  if v is null then return null; end if;
  return v::uuid;
exception when invalid_text_representation then
  raise exception 'IMPERSONATION_EXPIRED' using errcode = '42501';
end;
$$;

create or replace function public.app_uid()
returns uuid
language plpgsql stable security definer set search_path = public
as $$
declare
  v_sid    uuid := public.impersonation_header();
  v_target uuid;
begin
  if v_sid is null or auth.uid() is null then
    return auth.uid();
  end if;
  select s.target_id into v_target
  from public.impersonation_sessions s
  join public.profiles a on a.id = s.admin_id and a.active and a.role = 'admin'
  join public.profiles t on t.id = s.target_id and t.active and t.role <> 'admin'
  where s.id = v_sid
    and s.admin_id = auth.uid()
    and s.ended_at is null
    and s.last_activity_at > now() - interval '30 minutes';
  if v_target is null then
    raise exception 'IMPERSONATION_EXPIRED' using errcode = '42501', hint = 'انتهت جلسة الدخول كمستخدم';
  end if;
  return v_target;
end;
$$;

-- الأدمن المنفِّذ أثناء الدخول كمستخدم (وإلا null)
create or replace function public.acting_admin()
returns uuid
language sql stable security definer set search_path = public
as $$
  select case when public.app_uid() is distinct from auth.uid() then auth.uid() end;
$$;

alter table public.suppliers alter column created_by set default public.app_uid();
alter table public.suppliers alter column acted_by set default public.acting_admin();

-- ---------- دوال الصلاحيات (نفسها، لكن على المستخدم الفعلي) ----------
create or replace function public.current_app_role()
returns public.app_role
language sql stable security definer set search_path = public
as $$
  select p.role from public.profiles p where p.id = public.app_uid() and p.active;
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = public.app_uid() and p.active and p.role = 'admin'
  );
$$;

create or replace function public.can_view_shop(p_shop_id integer)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = public.app_uid() and p.active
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
    where p.id = public.app_uid() and p.active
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
    where p.id = public.app_uid() and p.active
      and (p.role in ('admin', 'owner') or (p.role = 'supervisor' and p.can_view_total))
  );
$$;

create or replace function public.is_reviewer()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = public.app_uid() and p.active and p.role in ('admin', 'owner'));
$$;

create or replace function public.revenue_status_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_review   boolean := coalesce(current_setting('app.revenue_review', true), '') = 'on';
  v_system   boolean := auth.uid() is null;                  -- محرر SQL / service role
  v_admin    boolean := public.is_admin();
  v_reviewer boolean := public.is_reviewer();
begin
  if tg_op = 'INSERT' then
    if v_review or v_system then return new; end if;
    new.status := case when v_reviewer then 'approved' else 'pending' end;
    new.reviewed_by := case when v_reviewer then public.app_uid() end;
    new.reviewed_at := case when v_reviewer then now() end;
    new.review_note := null;
    new.posted_by := null;
    new.posted_at := null;
    return new;
  end if;

  -- UPDATE: إجراءات الاعتماد/الترحيل تمر من دوالها فقط
  if v_review or v_system then return new; end if;

  if old.status = 'posted' and not v_admin then
    raise exception 'POSTED_LOCKED' using errcode = 'P0001', hint = 'هذا اليوم مُرحَّل؛ التعديل للأدمن فقط';
  end if;
  if old.status = 'approved' and not v_reviewer then
    raise exception 'APPROVED_LOCKED' using errcode = 'P0001', hint = 'هذا اليوم معتمد؛ التعديل للمالك أو الأدمن';
  end if;

  -- لا يغيّر أحد الحالة أو بيانات المراجعة بتعديل مباشر
  new.status := old.status;
  new.review_note := old.review_note;
  new.reviewed_by := old.reviewed_by;
  new.reviewed_at := old.reviewed_at;
  new.posted_by := old.posted_by;
  new.posted_at := old.posted_at;

  -- تعديل من العامل/المشرف يعيده "بانتظار الاعتماد"
  if not v_reviewer and new.deleted_at is null then
    new.status := 'pending';
    new.reviewed_by := null;
    new.reviewed_at := null;
  end if;
  return new;
end;
$$;

create or replace function public.review_revenue(p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_row public.revenues;
begin
  if not public.is_reviewer() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_row from public.revenues where id = p_id and deleted_at is null for update;
  if not found or not public.can_view_shop(v_row.shop_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_row.status = 'posted' then
    raise exception 'POSTED_LOCKED' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_note, '')) > 500 then
    raise exception 'INVALID_NOTE' using errcode = '22023';
  end if;

  perform set_config('app.revenue_review', 'on', true);
  update public.revenues set
    status = case when p_approve then 'approved' else 'rejected' end,
    review_note = nullif(btrim(coalesce(p_note, '')), ''),
    reviewed_by = public.app_uid(),
    reviewed_at = now()
  where id = p_id;
  perform set_config('app.revenue_review', 'off', true);
end;
$$;

create or replace function public.post_revenues(p_ids uuid[])
returns integer
language plpgsql security definer set search_path = public
as $$
declare v_count integer;
begin
  if not public.is_reviewer() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if exists (select 1 from public.revenues where id = any(p_ids) and deleted_at is null and status = 'rejected') then
    raise exception 'REJECTED_NOT_POSTABLE' using errcode = 'P0001';
  end if;

  perform set_config('app.revenue_review', 'on', true);
  update public.revenues set
    status = 'posted',
    reviewed_by = coalesce(reviewed_by, public.app_uid()),
    reviewed_at = coalesce(reviewed_at, now()),
    posted_by = public.app_uid(),
    posted_at = now()
  where id = any(p_ids) and deleted_at is null and status in ('pending', 'approved') and public.can_view_shop(shop_id);
  get diagnostics v_count = row_count;
  perform set_config('app.revenue_review', 'off', true);
  return v_count;
end;
$$;


-- ---------- بيانات الإنشاء/التعديل: باسم المستخدم الفعلي + acted_by ----------
create or replace function public.set_row_meta()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_uid uuid := public.app_uid();
begin
  new.acted_by := public.acting_admin();
  if tg_op = 'INSERT' then
    new.created_by := coalesce(v_uid, new.created_by);
    new.created_at := now();
    new.updated_at := now();
    new.updated_by := coalesce(v_uid, new.created_by);
    new.deleted_at := null;
    new.deleted_by := null;
    return new;
  end if;

  -- UPDATE
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  new.updated_by := coalesce(v_uid, new.updated_by);

  if new.shop_id is distinct from old.shop_id then
    raise exception 'SHOP_IMMUTABLE' using errcode = 'P0001', hint = 'لا يمكن نقل السجل إلى محل آخر';
  end if;

  if old.deleted_at is null and new.deleted_at is not null then
    new.deleted_by := coalesce(v_uid, new.deleted_by);
  elsif old.deleted_at is not null and new.deleted_at is null then
    -- الاسترجاع للأدمن فقط (أو من محرر SQL / service role حيث لا يوجد مستخدم)
    if auth.uid() is not null and not public.is_owner() then
      raise exception 'RESTORE_FORBIDDEN' using errcode = '42501';
    end if;
    new.deleted_by := null;
  elsif old.deleted_at is not null and new.deleted_at is not null then
    if auth.uid() is not null then
      raise exception 'RECORD_DELETED' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

-- ---------- سجل التعديلات: المستخدم الفعلي + الأدمن المنفِّذ ----------
create or replace function public.audit_trigger()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_uid    uuid := public.app_uid();
  v_actor  uuid := public.acting_admin();
  v_name   text;
  v_aname  text;
  v_action text;
  v_old    jsonb;
  v_new    jsonb;
  v_id     text;
begin
  if tg_op = 'INSERT' then
    v_action := 'INSERT';
    v_new := to_jsonb(new);
    v_id := new.id::text;
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_id := new.id::text;
    if (v_old - 'updated_at' - 'updated_by' - 'acted_by') = (v_new - 'updated_at' - 'updated_by' - 'acted_by') then
      return null;
    end if;
    if (v_old ->> 'deleted_at') is null and (v_new ->> 'deleted_at') is not null then
      v_action := 'DELETE';
    elsif (v_old ->> 'deleted_at') is not null and (v_new ->> 'deleted_at') is null then
      v_action := 'RESTORE';
    else
      v_action := 'UPDATE';
    end if;
  else
    v_action := 'DELETE';
    v_old := to_jsonb(old);
    v_id := old.id::text;
  end if;

  if v_uid is not null then
    select full_name into v_name from public.profiles where id = v_uid;
  end if;
  if v_actor is not null then
    select full_name into v_aname from public.profiles where id = v_actor;
  end if;

  insert into public.audit_log (user_id, user_name, acted_by, acted_by_name, table_name, record_id, action, old_data, new_data)
  values (v_uid, coalesce(v_name, case when v_uid is null then 'النظام' end), v_actor, v_aname,
          tg_table_name, v_id, v_action, v_old, v_new);
  return null;
end;
$$;

-- ---------- السياسات التي تعتمد هوية المستخدم مباشرة ----------
-- (إعدادات المظهر user_settings تبقى للحساب الحقيقي: الأدمن يحتفظ بمظهره)
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or id = public.app_uid() or public.is_owner());

drop policy if exists user_shops_select on public.user_shops;
create policy user_shops_select on public.user_shops for select to authenticated
  using (user_id = public.app_uid() or public.is_owner());

-- ---------- تسجيل بداية/نهاية الجلسة ----------
create or replace function public.log_impersonation(p_session public.impersonation_sessions, p_action text)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_admin text; v_target text;
begin
  select full_name into v_admin from public.profiles where id = p_session.admin_id;
  select full_name into v_target from public.profiles where id = p_session.target_id;
  insert into public.audit_log (user_id, user_name, acted_by, acted_by_name, table_name, record_id, action, new_data)
  values (p_session.target_id, v_target, p_session.admin_id, v_admin, 'impersonation_sessions', p_session.id::text, p_action,
          jsonb_build_object(
            'admin_id', p_session.admin_id, 'admin_name', v_admin,
            'target_id', p_session.target_id, 'target_name', v_target,
            'started_at', p_session.started_at, 'ended_at', p_session.ended_at,
            'end_reason', p_session.end_reason));
end;
$$;
revoke all on function public.log_impersonation(public.impersonation_sessions, text) from public, anon, authenticated;

-- إغلاق الجلسات المنتهية بالخمول (التي لم تُغلق من الواجهة: إغلاق التطبيق مثلاً)
create or replace function public.close_expired_impersonations()
returns integer
language plpgsql security definer set search_path = public
as $$
declare r public.impersonation_sessions; n integer := 0;
begin
  for r in
    update public.impersonation_sessions
       set ended_at = last_activity_at + interval '30 minutes', end_reason = 'idle'
     where ended_at is null and last_activity_at <= now() - interval '30 minutes'
    returning *
  loop
    perform public.log_impersonation(r, 'IMPERSONATE_END');
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------- بدء الدخول كمستخدم ----------
create or replace function public.start_impersonation(p_target uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_target public.profiles;
  r        public.impersonation_sessions;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
  end if;
  -- لا دخول متداخل: يجب الرجوع للحساب أولاً
  if public.impersonation_header() is not null then
    raise exception 'IMPERSONATION_ACTIVE' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and active and role = 'admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_target from public.profiles where id = p_target;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_target.id = auth.uid() or v_target.role = 'admin' or not v_target.active then
    raise exception 'IMPERSONATE_FORBIDDEN' using errcode = '42501';
  end if;

  perform public.close_expired_impersonations();
  -- جلسة واحدة مفتوحة لكل أدمن
  for r in
    update public.impersonation_sessions set ended_at = now(), end_reason = 'replaced'
     where admin_id = auth.uid() and ended_at is null
    returning *
  loop
    perform public.log_impersonation(r, 'IMPERSONATE_END');
  end loop;

  insert into public.impersonation_sessions (admin_id, target_id) values (auth.uid(), v_target.id)
  returning * into r;
  perform public.log_impersonation(r, 'IMPERSONATE_START');

  return jsonb_build_object(
    'session_id', r.id,
    'target_id', v_target.id,
    'target_name', v_target.full_name,
    'target_role', v_target.role,
    'started_at', r.started_at);
end;
$$;

-- ---------- نشاط (يمدد مهلة الخمول) ----------
create or replace function public.touch_impersonation(p_session uuid)
returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  update public.impersonation_sessions s set last_activity_at = now()
   where s.id = p_session and s.admin_id = auth.uid() and s.ended_at is null
     and s.last_activity_at > now() - interval '30 minutes'
     and exists (select 1 from public.profiles a where a.id = s.admin_id and a.active and a.role = 'admin')
     and exists (select 1 from public.profiles t where t.id = s.target_id and t.active and t.role <> 'admin');
  return found;
end;
$$;

-- ---------- إنهاء (رجوع لحسابي / تسجيل خروج / خمول) ----------
create or replace function public.stop_impersonation(p_session uuid, p_reason text default 'manual')
returns void
language plpgsql security definer set search_path = public
as $$
declare r public.impersonation_sessions;
begin
  if p_reason not in ('manual', 'logout', 'idle') then
    p_reason := 'manual';
  end if;
  update public.impersonation_sessions s set
    ended_at   = case when s.last_activity_at <= now() - interval '30 minutes'
                      then s.last_activity_at + interval '30 minutes' else now() end,
    end_reason = case when s.last_activity_at <= now() - interval '30 minutes' then 'idle' else p_reason end
   where s.id = p_session and s.admin_id = auth.uid() and s.ended_at is null
  returning * into r;
  if found then
    perform public.log_impersonation(r, 'IMPERSONATE_END');
  end if;
end;
$$;

revoke all on function public.start_impersonation(uuid) from public, anon;
revoke all on function public.touch_impersonation(uuid) from public, anon;
revoke all on function public.stop_impersonation(uuid, text) from public, anon;
revoke all on function public.close_expired_impersonations() from public, anon;
grant execute on function public.close_expired_impersonations() to authenticated;
grant execute on function public.start_impersonation(uuid) to authenticated;
grant execute on function public.touch_impersonation(uuid) to authenticated;
grant execute on function public.stop_impersonation(uuid, text) to authenticated;
grant execute on function public.app_uid(), public.acting_admin(), public.impersonation_header() to authenticated;

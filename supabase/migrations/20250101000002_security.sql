-- =====================================================================
-- الأمان: دوال الصلاحيات (security definer) + RLS على كل الجداول + السياسات
-- =====================================================================

-- ---------- دوال مساعدة ----------
-- كلها security definer مع search_path ثابت، وتعتمد على auth.uid() فقط

create or replace function public.current_app_role()
returns public.app_role
language sql stable security definer set search_path = public
as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.active;
$$;

create or replace function public.is_owner()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active and p.role = 'owner'
  );
$$;

create or replace function public.can_view_shop(p_shop_id integer)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (
        p.role = 'owner'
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
        p.role = 'owner'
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
      and (p.role = 'owner' or (p.role = 'supervisor' and p.can_view_total))
  );
$$;

-- ---------- Trigger: بيانات الإنشاء/التعديل/الحذف الناعم ----------
create or replace function public.set_row_meta()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
    new.updated_at := now();
    new.updated_by := coalesce(auth.uid(), new.created_by);
    new.deleted_at := null;
    new.deleted_by := null;
    return new;
  end if;

  -- UPDATE
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);

  if new.shop_id is distinct from old.shop_id then
    raise exception 'SHOP_IMMUTABLE' using errcode = 'P0001', hint = 'لا يمكن نقل السجل إلى محل آخر';
  end if;

  if old.deleted_at is null and new.deleted_at is not null then
    new.deleted_by := coalesce(auth.uid(), new.deleted_by);
  elsif old.deleted_at is not null and new.deleted_at is null then
    -- الاسترجاع للمالك فقط (أو من محرر SQL / service role حيث لا يوجد مستخدم)
    if auth.uid() is not null and not public.is_owner() then
      raise exception 'RESTORE_FORBIDDEN' using errcode = '42501';
    end if;
    new.deleted_by := null;
  elsif old.deleted_at is not null and new.deleted_at is not null then
    -- لا تعديل على سجل محذوف
    if auth.uid() is not null then
      raise exception 'RECORD_DELETED' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists revenues_meta on public.revenues;
create trigger revenues_meta before insert or update on public.revenues
  for each row execute function public.set_row_meta();

drop trigger if exists expenses_meta on public.expenses;
create trigger expenses_meta before insert or update on public.expenses
  for each row execute function public.set_row_meta();

-- تحديث updated_at للجداول الأخرى
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists user_settings_touch on public.user_settings;
create trigger user_settings_touch before update on public.user_settings
  for each row execute function public.touch_updated_at();

-- مواد الإيراد يجب أن تتبع نفس محل الإيراد
create or replace function public.revenue_items_check_shop()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_shop integer;
begin
  select shop_id into v_shop from public.revenues where id = new.revenue_id;
  if v_shop is null or v_shop <> new.shop_id then
    raise exception 'ITEM_SHOP_MISMATCH' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists revenue_items_shop on public.revenue_items;
create trigger revenue_items_shop before insert or update on public.revenue_items
  for each row execute function public.revenue_items_check_shop();

-- ---------- تفعيل RLS على كل الجداول بلا استثناء ----------
alter table public.shops         enable row level security;
alter table public.profiles      enable row level security;
alter table public.user_shops    enable row level security;
alter table public.user_settings enable row level security;
alter table public.revenues      enable row level security;
alter table public.revenue_items enable row level security;
alter table public.expenses      enable row level security;
alter table public.audit_log     enable row level security;


-- ---------- السياسات ----------

-- المحلات: كل مستخدم يرى محلاته المسموحة فقط، والتعديل للمالك
drop policy if exists shops_select on public.shops;
create policy shops_select on public.shops for select to authenticated
  using (public.can_view_shop(id));
drop policy if exists shops_insert on public.shops;
create policy shops_insert on public.shops for insert to authenticated
  with check (public.is_owner());
drop policy if exists shops_update on public.shops;
create policy shops_update on public.shops for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

-- الملفات: المستخدم يرى ملفه، والمالك يرى الكل. الإنشاء/التعديل عبر Edge Function (service role) فقط
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_owner());

-- محلات المستخدم
drop policy if exists user_shops_select on public.user_shops;
create policy user_shops_select on public.user_shops for select to authenticated
  using (user_id = auth.uid() or public.is_owner());

-- الإعدادات: كل مستخدم لإعداداته فقط
drop policy if exists user_settings_select on public.user_settings;
create policy user_settings_select on public.user_settings for select to authenticated
  using (user_id = auth.uid());
drop policy if exists user_settings_insert on public.user_settings;
create policy user_settings_insert on public.user_settings for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.active));
drop policy if exists user_settings_update on public.user_settings;
create policy user_settings_update on public.user_settings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- الإيرادات: العرض حسب المحل (المحذوف يظهر للمالك فقط)، الإضافة والتعديل لمن يملك التعديل
-- لا توجد سياسة DELETE: الحذف ناعم فقط عبر دالة soft_delete_revenue
drop policy if exists revenues_select on public.revenues;
create policy revenues_select on public.revenues for select to authenticated
  using (public.can_view_shop(shop_id) and (deleted_at is null or public.is_owner()));
drop policy if exists revenues_insert on public.revenues;
create policy revenues_insert on public.revenues for insert to authenticated
  with check (public.can_edit_shop(shop_id) and deleted_at is null);
drop policy if exists revenues_update on public.revenues;
create policy revenues_update on public.revenues for update to authenticated
  using (public.can_edit_shop(shop_id) and deleted_at is null)
  with check (public.can_edit_shop(shop_id) and deleted_at is null);

-- مواد الإيراد
drop policy if exists revenue_items_select on public.revenue_items;
create policy revenue_items_select on public.revenue_items for select to authenticated
  using (public.can_view_shop(shop_id));
drop policy if exists revenue_items_insert on public.revenue_items;
create policy revenue_items_insert on public.revenue_items for insert to authenticated
  with check (public.can_edit_shop(shop_id));
drop policy if exists revenue_items_delete on public.revenue_items;
create policy revenue_items_delete on public.revenue_items for delete to authenticated
  using (public.can_edit_shop(shop_id));

-- المصاريف: الإضافة/التعديل/الحذف عبر دوال save_expense / delete_expense (لدعم المشترك)
drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses for select to authenticated
  using (public.can_view_shop(shop_id) and (deleted_at is null or public.is_owner()));

-- سجل التعديلات: قراءة للمالك فقط. الكتابة عبر Triggers (security definer) فقط
drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log for select to authenticated
  using (public.is_owner());

-- =====================================================================
-- سجل التعديلات (Triggers) + دوال الكتابة (إيراد، مصروف مشترك، حذف ناعم، استرجاع)
-- =====================================================================

-- ---------- Trigger سجل التعديلات ----------
create or replace function public.audit_trigger()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_name   text;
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
    -- تجاهل التحديثات التي لم تغيّر شيئاً سوى حقول التتبع
    if (v_old - 'updated_at' - 'updated_by') = (v_new - 'updated_at' - 'updated_by') then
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

  insert into public.audit_log (user_id, user_name, table_name, record_id, action, old_data, new_data)
  values (v_uid, coalesce(v_name, case when v_uid is null then 'النظام' end), tg_table_name, v_id, v_action, v_old, v_new);
  return null;
end;
$$;

drop trigger if exists revenues_audit on public.revenues;
create trigger revenues_audit after insert or update or delete on public.revenues
  for each row execute function public.audit_trigger();

drop trigger if exists expenses_audit on public.expenses;
create trigger expenses_audit after insert or update or delete on public.expenses
  for each row execute function public.audit_trigger();

drop trigger if exists shops_audit on public.shops;
create trigger shops_audit after insert or update or delete on public.shops
  for each row execute function public.audit_trigger();

-- ---------- حفظ إيراد يومي (إضافة / تعديل / استبدال) ----------
-- security invoker: تُطبّق RLS على كل العمليات
-- إذا وُجد سجل لنفس المحل ونفس اليوم ولم يُطلب الاستبدال => خطأ DUPLICATE_DAY
create or replace function public.save_revenue(
  p_shop_id           integer,
  p_date              date,
  p_total             bigint,
  p_delivery          bigint,
  p_credit            bigint,
  p_note              text default null,
  p_source            public.revenue_source default 'manual',
  p_excel_grand_total bigint default null,
  p_excel_file_name   text default null,
  p_items             jsonb default null,
  p_replace           boolean default false,
  p_id                uuid default null
)
returns uuid
language plpgsql security invoker set search_path = public
as $$
declare
  v_existing uuid;
  v_id       uuid;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
  end if;
  if not public.can_edit_shop(p_shop_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_total is null or p_total < 0 or coalesce(p_delivery, 0) < 0 or coalesce(p_credit, 0) < 0 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;
  if coalesce(p_delivery, 0) + coalesce(p_credit, 0) > p_total then
    raise exception 'CASH_NEGATIVE' using errcode = '22023';
  end if;
  if p_items is not null and jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS' using errcode = '22023';
  end if;

  select r.id into v_existing
  from public.revenues r
  where r.shop_id = p_shop_id and r.rev_date = p_date and r.deleted_at is null
    and (p_id is null or r.id <> p_id)
  for update;

  if v_existing is not null then
    if not coalesce(p_replace, false) then
      raise exception 'DUPLICATE_DAY' using errcode = 'P0001', detail = v_existing::text;
    end if;
    if p_id is not null then
      -- تعديل سجل ونقله إلى يوم مشغول: يُحذف السجل القديم لذلك اليوم حذفاً ناعماً
      perform public.soft_delete_revenue(v_existing);
      v_id := p_id;
    else
      v_id := v_existing;
    end if;
  else
    v_id := p_id;
  end if;

  if v_id is null then
    insert into public.revenues (shop_id, rev_date, total, delivery, credit, note, source, excel_grand_total, excel_file_name)
    values (p_shop_id, p_date, p_total, coalesce(p_delivery, 0), coalesce(p_credit, 0), nullif(btrim(p_note), ''),
            coalesce(p_source, 'manual'), p_excel_grand_total, p_excel_file_name)
    returning id into v_id;
  else
    update public.revenues set
      rev_date          = p_date,
      total             = p_total,
      delivery          = coalesce(p_delivery, 0),
      credit            = coalesce(p_credit, 0),
      note              = nullif(btrim(p_note), ''),
      source            = coalesce(p_source, 'manual'),
      excel_grand_total = case when p_source = 'excel' then p_excel_grand_total else null end,
      excel_file_name   = case when p_source = 'excel' then p_excel_file_name else null end
    where id = v_id and shop_id = p_shop_id and deleted_at is null;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;

  if p_items is not null then
    delete from public.revenue_items where revenue_id = v_id;
    insert into public.revenue_items (revenue_id, shop_id, category, item, qty, amount)
    select v_id, p_shop_id,
           left(coalesce(nullif(btrim(x.category), ''), 'بدون قسم'), 200),
           left(btrim(x.item), 300),
           coalesce(x.qty, 0),
           coalesce(x.amount, 0)
    from jsonb_to_recordset(p_items) as x(category text, item text, qty numeric, amount bigint)
    where nullif(btrim(x.item), '') is not null;
  elsif coalesce(p_source, 'manual') = 'manual' then
    -- إيراد يدوي ليس له تفاصيل مواد
    delete from public.revenue_items where revenue_id = v_id;
  end if;

  return v_id;
end;
$$;

-- ---------- حذف ناعم للإيراد ----------
create or replace function public.soft_delete_revenue(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_shop integer;
begin
  select shop_id into v_shop from public.revenues where id = p_id and deleted_at is null;
  if v_shop is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not public.can_edit_shop(v_shop) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.revenues set deleted_at = now() where id = p_id;
end;
$$;

-- ---------- استرجاع إيراد (المالك فقط) ----------
create or replace function public.restore_revenue(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_row public.revenues;
begin
  if not public.is_owner() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_row from public.revenues where id = p_id and deleted_at is not null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.revenues where shop_id = v_row.shop_id and rev_date = v_row.rev_date and deleted_at is null) then
    raise exception 'DUPLICATE_DAY' using errcode = 'P0001';
  end if;
  update public.revenues set deleted_at = null where id = p_id;
end;
$$;

-- ---------- حفظ مصروف (سريع / مشتريات) مع دعم المشترك مناصفة ----------
-- security definer لأن المصروف المشترك يُنشئ سجلاً في المحل الشريك.
-- التحقق: المنادي يملك صلاحية تعديل المحل الذي يُدخل منه، والشريك هو الشريك المعرّف في جدول المحلات فقط.
create or replace function public.save_expense(
  p_id       uuid,
  p_shop_id  integer,
  p_date     date,
  p_kind     public.expense_kind,
  p_name     text,
  p_quantity numeric,
  p_unit     text,
  p_amount   bigint,
  p_note     text,
  p_shared   boolean default false
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_row        public.expenses;
  v_other      public.expenses;
  v_partner    integer;
  v_group      uuid;
  v_origin_amt bigint;
  v_part_amt   bigint;
  v_origin_qty numeric;
  v_part_qty   numeric;
  v_name       text := btrim(coalesce(p_name, ''));
  v_unit       text := nullif(btrim(coalesce(p_unit, '')), '');
  v_note       text := nullif(btrim(coalesce(p_note, '')), '');
  v_qty        numeric := p_quantity;
  v_id         uuid;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000000000 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;
  if char_length(v_name) = 0 then
    raise exception 'INVALID_NAME' using errcode = '22023';
  end if;
  if p_kind = 'quick' then
    v_qty := null;
    v_unit := null;
  elsif v_qty is null or v_qty <= 0 or v_unit is null then
    raise exception 'INVALID_QUANTITY' using errcode = '22023';
  end if;
  if coalesce(p_shared, false) and p_amount < 2 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;

  if p_id is null then
    -- ===== إضافة جديدة =====
    if not public.can_edit_shop(p_shop_id) then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;

    if coalesce(p_shared, false) then
      select share_partner_id into v_partner from public.shops where id = p_shop_id and active;
      if v_partner is null then
        raise exception 'NOT_SHAREABLE' using errcode = 'P0001';
      end if;
      v_group := gen_random_uuid();
      v_part_amt := p_amount / 2;            -- القسمة الصحيحة
      v_origin_amt := p_amount - v_part_amt; -- الباقي للمحل الذي أُدخل منه
      v_part_qty := case when v_qty is null then null else round(v_qty / 2, 3) end;
      v_origin_qty := case when v_qty is null then null else v_qty - v_part_qty end;

      insert into public.expenses (shop_id, exp_date, kind, name, quantity, unit, amount, note, shared_group_id, shared_origin)
      values (p_shop_id, p_date, p_kind, v_name, v_origin_qty, v_unit, v_origin_amt, v_note, v_group, true)
      returning id into v_id;

      insert into public.expenses (shop_id, exp_date, kind, name, quantity, unit, amount, note, shared_group_id, shared_origin)
      values (v_partner, p_date, p_kind, v_name, v_part_qty, v_unit, v_part_amt, v_note, v_group, false);
    else
      insert into public.expenses (shop_id, exp_date, kind, name, quantity, unit, amount, note)
      values (p_shop_id, p_date, p_kind, v_name, v_qty, v_unit, p_amount, v_note)
      returning id into v_id;
    end if;
    return v_id;
  end if;

  -- ===== تعديل =====
  select * into v_row from public.expenses where id = p_id and deleted_at is null for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not public.can_edit_shop(v_row.shop_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_row.shared_group_id is not null then
    select * into v_other from public.expenses
    where shared_group_id = v_row.shared_group_id and id <> v_row.id and deleted_at is null
    for update;
  end if;

  if coalesce(p_shared, false) then
    if v_row.shared_group_id is not null and v_other.id is not null then
      -- إعادة القسمة على السجلين، والباقي للسجل الأصلي
      v_part_amt := p_amount / 2;
      v_origin_amt := p_amount - v_part_amt;
      v_part_qty := case when v_qty is null then null else round(v_qty / 2, 3) end;
      v_origin_qty := case when v_qty is null then null else v_qty - v_part_qty end;

      update public.expenses set
        exp_date = p_date, kind = p_kind, name = v_name, unit = v_unit, note = v_note,
        amount   = case when shared_origin then v_origin_amt else v_part_amt end,
        quantity = case when shared_origin then v_origin_qty else v_part_qty end
      where shared_group_id = v_row.shared_group_id and deleted_at is null;
    else
      -- تحويل مصروف عادي إلى مشترك
      select share_partner_id into v_partner from public.shops where id = v_row.shop_id and active;
      if v_partner is null then
        raise exception 'NOT_SHAREABLE' using errcode = 'P0001';
      end if;
      v_group := gen_random_uuid();
      v_part_amt := p_amount / 2;
      v_origin_amt := p_amount - v_part_amt;
      v_part_qty := case when v_qty is null then null else round(v_qty / 2, 3) end;
      v_origin_qty := case when v_qty is null then null else v_qty - v_part_qty end;

      update public.expenses set
        exp_date = p_date, kind = p_kind, name = v_name, quantity = v_origin_qty, unit = v_unit,
        amount = v_origin_amt, note = v_note, shared_group_id = v_group, shared_origin = true
      where id = v_row.id;

      insert into public.expenses (shop_id, exp_date, kind, name, quantity, unit, amount, note, shared_group_id, shared_origin)
      values (v_partner, p_date, p_kind, v_name, v_part_qty, v_unit, v_part_amt, v_note, v_group, false);
    end if;
  else
    -- إلغاء المشاركة (إن وُجدت): حذف ناعم للسجل الآخر، وهذا السجل يأخذ المبلغ كاملاً
    if v_other.id is not null then
      update public.expenses set deleted_at = now() where id = v_other.id;
    end if;
    update public.expenses set
      exp_date = p_date, kind = p_kind, name = v_name, quantity = v_qty, unit = v_unit,
      amount = p_amount, note = v_note, shared_group_id = null, shared_origin = true
    where id = v_row.id;
  end if;

  return v_row.id;
end;
$$;

-- ---------- حذف ناعم لمصروف (يشمل الطرف الآخر للمشترك) ----------
create or replace function public.delete_expense(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_row public.expenses;
begin
  select * into v_row from public.expenses where id = p_id and deleted_at is null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not public.can_edit_shop(v_row.shop_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_row.shared_group_id is not null then
    update public.expenses set deleted_at = now()
    where shared_group_id = v_row.shared_group_id and deleted_at is null;
  else
    update public.expenses set deleted_at = now() where id = p_id;
  end if;
end;
$$;

-- ---------- استرجاع مصروف (المالك فقط، يشمل المجموعة المشتركة) ----------
create or replace function public.restore_expense(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_row public.expenses;
begin
  if not public.is_owner() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_row from public.expenses where id = p_id and deleted_at is not null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_row.shared_group_id is not null then
    -- لا نسترجع المجموعة إن كان أحد طرفيها ما زال فعّالاً (حالة إلغاء المشاركة سابقاً)
    if exists (select 1 from public.expenses where shared_group_id = v_row.shared_group_id and deleted_at is null) then
      update public.expenses set deleted_at = null, shared_group_id = null, shared_origin = true where id = p_id;
    else
      update public.expenses set deleted_at = null
      where shared_group_id = v_row.shared_group_id and deleted_at is not null;
    end if;
  else
    update public.expenses set deleted_at = null where id = p_id;
  end if;
end;
$$;

-- ---------- المبلغ الكلي لمصروف مشترك (للتعديل من أي طرف) ----------
-- security definer لأن مستخدم المحل لا يرى نصف المحل الشريك، لكنه يحتاج المجموع ليعدّله
create or replace function public.expense_group_total(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_row public.expenses;
begin
  select * into v_row from public.expenses where id = p_id and deleted_at is null;
  if not found or not public.can_view_shop(v_row.shop_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_row.shared_group_id is null then
    return jsonb_build_object('amount', v_row.amount, 'quantity', v_row.quantity, 'shared', false);
  end if;
  return (
    select jsonb_build_object('amount', sum(amount), 'quantity', sum(quantity), 'shared', count(*) > 1)
    from public.expenses where shared_group_id = v_row.shared_group_id and deleted_at is null
  );
end;
$$;

-- ---------- اسم المحل الشريك (يظهر في مفتاح "مشترك مع ...") ----------
-- مستخدم المحل لا يرى صف المحل الشريك عبر RLS؛ هذه الدالة تعطي الاسم فقط دون أي بيانات مالية
create or replace function public.shop_partner(p_shop_id integer)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select case when public.can_view_shop(p_shop_id) then (
    select jsonb_build_object('id', p.id, 'name', p.name)
    from public.shops s join public.shops p on p.id = s.share_partner_id
    where s.id = p_shop_id and p.active
  ) end;
$$;

-- ---------- اقتراحات الإكمال التلقائي (من المصاريف المرئية للمستخدم) ----------
create or replace function public.expense_suggestions()
returns jsonb
language sql stable security invoker set search_path = public
as $$
  select jsonb_build_object(
    'quick', coalesce((
      select jsonb_agg(name order by cnt desc, name) from (
        select name, count(*) cnt from public.expenses
        where kind = 'quick' and deleted_at is null group by name order by count(*) desc limit 300
      ) q), '[]'::jsonb),
    'purchase', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'unit', unit) order by cnt desc, name) from (
        select distinct on (name) name, unit, count(*) over (partition by name) cnt
        from public.expenses
        where kind = 'purchase' and deleted_at is null
        order by name, created_at desc
        limit 500
      ) p), '[]'::jsonb),
    'units', coalesce((
      select jsonb_agg(unit order by cnt desc, unit) from (
        select unit, count(*) cnt from public.expenses
        where unit is not null and deleted_at is null group by unit order by count(*) desc limit 100
      ) u), '[]'::jsonb)
  );
$$;

-- ---------- إنشاء أول حساب مالك (من محرر SQL فقط) ----------
create or replace function public.make_owner(p_email text, p_full_name text default 'المالك')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_uid uuid; v_username text;
begin
  select id into v_uid from auth.users where lower(email) = lower(btrim(p_email));
  if v_uid is null then
    raise exception 'لا يوجد مستخدم بهذا البريد في Authentication > Users: %', p_email;
  end if;
  v_username := regexp_replace(split_part(lower(btrim(p_email)), '@', 1), '[^a-z0-9._-]', '', 'g');
  if char_length(v_username) < 3 then v_username := 'owner'; end if;
  if exists (select 1 from public.profiles where username = v_username and id <> v_uid) then
    v_username := lower(btrim(p_email));
  end if;

  insert into public.profiles (id, username, full_name, role, can_view_total, active)
  values (v_uid, v_username, p_full_name, 'owner', true, true)
  on conflict (id) do update set role = 'owner', active = true, can_view_total = true, full_name = excluded.full_name;

  insert into public.user_settings (user_id) values (v_uid) on conflict (user_id) do nothing;
  return v_uid;
end;
$$;

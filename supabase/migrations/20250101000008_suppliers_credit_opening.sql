-- =====================================================================
-- المشتريات نقداً أو آجلاً + الموردون والتسديدات + الرصيد الافتتاحي لكل محل
--
-- القاعدة المحاسبية:
--  * المشتريات (نقداً أو آجلاً) تُحسب مصروفاً في تاريخ الشراء.
--  * تسديد المورد لا يُحسب مصروفاً مرة ثانية؛ يقلل الذمة فقط.
--  * ذمة المورد = مجموع المشتريات الآجلة − مجموع التسديدات (لا تصبح سالبة أبداً).
-- =====================================================================

-- ---------- الرصيد الافتتاحي ----------
alter table public.shops add column if not exists opening_debit bigint not null default 0;
alter table public.shops add column if not exists opening_credit bigint not null default 0;
alter table public.shops add column if not exists opening_date date;
do $$ begin
  alter table public.shops add constraint shops_opening_debit_range check (opening_debit between 0 and 100000000000000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.shops add constraint shops_opening_credit_range check (opening_credit between 0 and 100000000000000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.shops add constraint shops_opening_date_range check (opening_date is null or opening_date between date '2000-01-01' and date '2100-12-31');
exception when duplicate_object then null; end $$;

-- المالك فقط (سياسة shops_update) يعدّل هذه الأعمدة
grant update (opening_debit, opening_credit, opening_date) on public.shops to authenticated;

-- ---------- الموردون (لكل محل) ----------
create table if not exists public.suppliers (
  id         uuid primary key default gen_random_uuid(),
  shop_id    integer not null references public.shops (id),
  name       text not null check (char_length(btrim(name)) between 1 and 150),
  phone      text check (phone is null or char_length(phone) <= 30),
  note       text check (note is null or char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create unique index if not exists suppliers_shop_name_uniq on public.suppliers (shop_id, lower(btrim(name)));

alter table public.suppliers enable row level security;
drop policy if exists suppliers_select on public.suppliers;
create policy suppliers_select on public.suppliers for select to authenticated
  using (public.can_view_shop(shop_id));
revoke all on public.suppliers from anon;
grant select on public.suppliers to authenticated;

drop trigger if exists suppliers_audit on public.suppliers;
create trigger suppliers_audit after insert or update or delete on public.suppliers
  for each row execute function public.audit_trigger();

-- ---------- طريقة الدفع في المصاريف ----------
alter table public.expenses add column if not exists payment_method text not null default 'cash';
alter table public.expenses add column if not exists supplier_id uuid references public.suppliers (id);
do $$ begin
  alter table public.expenses add constraint expenses_payment_method_check check (payment_method in ('cash', 'credit'));
exception when duplicate_object then null; end $$;
do $$ begin
  -- الآجل للمشتريات فقط، ويتطلب مورداً
  alter table public.expenses add constraint expenses_credit_supplier check (
    payment_method = 'cash' or (kind = 'purchase' and supplier_id is not null)
  );
exception when duplicate_object then null; end $$;
create index if not exists expenses_supplier_idx on public.expenses (supplier_id) where supplier_id is not null;

-- ---------- تسديدات الموردين ----------
create table if not exists public.supplier_payments (
  id          uuid primary key default gen_random_uuid(),
  shop_id     integer not null references public.shops (id),
  supplier_id uuid not null references public.suppliers (id),
  pay_date    date not null check (pay_date between date '2000-01-01' and date '2100-12-31'),
  amount      bigint not null check (amount > 0 and amount <= 100000000000000),
  note        text check (note is null or char_length(note) <= 2000),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  deleted_by  uuid
);
create index if not exists supplier_payments_supplier_idx on public.supplier_payments (supplier_id);
create index if not exists supplier_payments_shop_date_idx on public.supplier_payments (shop_id, pay_date);

drop trigger if exists supplier_payments_meta on public.supplier_payments;
create trigger supplier_payments_meta before insert or update on public.supplier_payments
  for each row execute function public.set_row_meta();
drop trigger if exists supplier_payments_audit on public.supplier_payments;
create trigger supplier_payments_audit after insert or update or delete on public.supplier_payments
  for each row execute function public.audit_trigger();

-- المورد يجب أن يتبع نفس المحل (للمصاريف والتسديدات)
create or replace function public.check_supplier_shop()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.supplier_id is not null and not exists (
    select 1 from public.suppliers where id = new.supplier_id and shop_id = new.shop_id
  ) then
    raise exception 'SUPPLIER_SHOP_MISMATCH' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists expenses_supplier_shop on public.expenses;
create trigger expenses_supplier_shop before insert or update of supplier_id, shop_id on public.expenses
  for each row execute function public.check_supplier_shop();
drop trigger if exists supplier_payments_supplier_shop on public.supplier_payments;
create trigger supplier_payments_supplier_shop before insert or update of supplier_id, shop_id on public.supplier_payments
  for each row execute function public.check_supplier_shop();

alter table public.supplier_payments enable row level security;
drop policy if exists supplier_payments_select on public.supplier_payments;
create policy supplier_payments_select on public.supplier_payments for select to authenticated
  using (public.can_view_shop(shop_id) and (deleted_at is null or public.is_owner()));
revoke all on public.supplier_payments from anon;
grant select on public.supplier_payments to authenticated;

-- ---------- دوال مساعدة داخلية ----------
create or replace function public.ensure_supplier(p_shop_id integer, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_name text := btrim(coalesce(p_name, ''));
begin
  if char_length(v_name) = 0 or char_length(v_name) > 150 then
    raise exception 'SUPPLIER_REQUIRED' using errcode = '22023';
  end if;
  select id into v_id from public.suppliers where shop_id = p_shop_id and lower(btrim(name)) = lower(v_name);
  if v_id is null then
    insert into public.suppliers (shop_id, name) values (p_shop_id, v_name)
    on conflict (shop_id, lower(btrim(name))) do update set name = public.suppliers.name
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.supplier_balance(p_supplier_id uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce((select sum(amount) from public.expenses
                   where supplier_id = p_supplier_id and payment_method = 'credit' and deleted_at is null), 0)::bigint
       - coalesce((select sum(amount) from public.supplier_payments
                   where supplier_id = p_supplier_id and deleted_at is null), 0)::bigint;
$$;

-- يمنع أن تصبح الذمة سالبة (تسديدات أكثر من المشتريات الآجلة)
create or replace function public.assert_supplier_balance(p_supplier_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_bal bigint;
begin
  if p_supplier_id is null then return; end if;
  v_bal := public.supplier_balance(p_supplier_id);
  if v_bal < 0 then
    raise exception 'SUPPLIER_OVERPAID' using errcode = 'P0001', detail = v_bal::text;
  end if;
end;
$$;

-- ---------- حفظ مصروف (يحل محل النسخة السابقة) ----------
drop function if exists public.save_expense(uuid, integer, date, public.expense_kind, text, numeric, text, bigint, text, boolean);

create or replace function public.save_expense(
  p_id             uuid,
  p_shop_id        integer,
  p_date           date,
  p_kind           public.expense_kind,
  p_name           text,
  p_quantity       numeric,
  p_unit           text,
  p_amount         bigint,
  p_note           text,
  p_shared         boolean default false,
  p_payment_method text default 'cash',
  p_supplier_name  text default null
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
  v_pm         text := coalesce(p_payment_method, 'cash');
  v_sup        text := nullif(btrim(coalesce(p_supplier_name, '')), '');
  v_old_sups   uuid[] := '{}';
  v_s          uuid;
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
  if v_pm not in ('cash', 'credit') then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023';
  end if;
  if p_kind = 'quick' then
    v_qty := null;
    v_unit := null;
    v_pm := 'cash';         -- الآجل للمشتريات فقط
  elsif v_qty is null or v_qty <= 0 or v_unit is null then
    raise exception 'INVALID_QUANTITY' using errcode = '22023';
  end if;
  if v_pm = 'credit' and v_sup is null then
    raise exception 'SUPPLIER_REQUIRED' using errcode = '22023';
  end if;
  if v_pm = 'cash' then v_sup := null; end if;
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
      v_part_amt := p_amount / 2;
      v_origin_amt := p_amount - v_part_amt;
      v_part_qty := case when v_qty is null then null else round(v_qty / 2, 3) end;
      v_origin_qty := case when v_qty is null then null else v_qty - v_part_qty end;

      -- في الآجل المشترك: نصف الدين على كل محل، لكل محل سجل المورد الخاص به
      insert into public.expenses (shop_id, exp_date, kind, name, quantity, unit, amount, note, shared_group_id, shared_origin, payment_method, supplier_id)
      values (p_shop_id, p_date, p_kind, v_name, v_origin_qty, v_unit, v_origin_amt, v_note, v_group, true, v_pm,
              case when v_pm = 'credit' then public.ensure_supplier(p_shop_id, v_sup) end)
      returning id into v_id;

      insert into public.expenses (shop_id, exp_date, kind, name, quantity, unit, amount, note, shared_group_id, shared_origin, payment_method, supplier_id)
      values (v_partner, p_date, p_kind, v_name, v_part_qty, v_unit, v_part_amt, v_note, v_group, false, v_pm,
              case when v_pm = 'credit' then public.ensure_supplier(v_partner, v_sup) end);
    else
      insert into public.expenses (shop_id, exp_date, kind, name, quantity, unit, amount, note, payment_method, supplier_id)
      values (p_shop_id, p_date, p_kind, v_name, v_qty, v_unit, p_amount, v_note, v_pm,
              case when v_pm = 'credit' then public.ensure_supplier(p_shop_id, v_sup) end)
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
  v_old_sups := array_remove(array[v_row.supplier_id, v_other.supplier_id], null);

  if coalesce(p_shared, false) then
    v_part_amt := p_amount / 2;
    v_origin_amt := p_amount - v_part_amt;
    v_part_qty := case when v_qty is null then null else round(v_qty / 2, 3) end;
    v_origin_qty := case when v_qty is null then null else v_qty - v_part_qty end;

    if v_row.shared_group_id is not null and v_other.id is not null then
      update public.expenses set
        exp_date = p_date, kind = p_kind, name = v_name, unit = v_unit, note = v_note,
        amount   = case when shared_origin then v_origin_amt else v_part_amt end,
        quantity = case when shared_origin then v_origin_qty else v_part_qty end,
        payment_method = v_pm,
        supplier_id = case when v_pm = 'credit' then public.ensure_supplier(shop_id, v_sup) end
      where shared_group_id = v_row.shared_group_id and deleted_at is null;
    else
      select share_partner_id into v_partner from public.shops where id = v_row.shop_id and active;
      if v_partner is null then
        raise exception 'NOT_SHAREABLE' using errcode = 'P0001';
      end if;
      v_group := gen_random_uuid();

      update public.expenses set
        exp_date = p_date, kind = p_kind, name = v_name, quantity = v_origin_qty, unit = v_unit,
        amount = v_origin_amt, note = v_note, shared_group_id = v_group, shared_origin = true,
        payment_method = v_pm,
        supplier_id = case when v_pm = 'credit' then public.ensure_supplier(v_row.shop_id, v_sup) end
      where id = v_row.id;

      insert into public.expenses (shop_id, exp_date, kind, name, quantity, unit, amount, note, shared_group_id, shared_origin, payment_method, supplier_id)
      values (v_partner, p_date, p_kind, v_name, v_part_qty, v_unit, v_part_amt, v_note, v_group, false, v_pm,
              case when v_pm = 'credit' then public.ensure_supplier(v_partner, v_sup) end);
    end if;
  else
    if v_other.id is not null then
      update public.expenses set deleted_at = now() where id = v_other.id;
    end if;
    update public.expenses set
      exp_date = p_date, kind = p_kind, name = v_name, quantity = v_qty, unit = v_unit,
      amount = p_amount, note = v_note, shared_group_id = null, shared_origin = true,
      payment_method = v_pm,
      supplier_id = case when v_pm = 'credit' then public.ensure_supplier(v_row.shop_id, v_sup) end
    where id = v_row.id;
  end if;

  -- تقليل دين مورد سبق تسديده يجب ألا يجعل ذمته سالبة
  foreach v_s in array v_old_sups loop
    perform public.assert_supplier_balance(v_s);
  end loop;

  return v_row.id;
end;
$$;

-- حذف مصروف: نفس السابق + منع جعل ذمة المورد سالبة
create or replace function public.delete_expense(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_row public.expenses; v_sups uuid[]; v_s uuid;
begin
  select * into v_row from public.expenses where id = p_id and deleted_at is null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not public.can_edit_shop(v_row.shop_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_row.shared_group_id is not null then
    select array_agg(distinct supplier_id) filter (where supplier_id is not null) into v_sups
    from public.expenses where shared_group_id = v_row.shared_group_id and deleted_at is null;
    update public.expenses set deleted_at = now()
    where shared_group_id = v_row.shared_group_id and deleted_at is null;
  else
    v_sups := array_remove(array[v_row.supplier_id], null);
    update public.expenses set deleted_at = now() where id = p_id;
  end if;
  foreach v_s in array coalesce(v_sups, '{}') loop
    perform public.assert_supplier_balance(v_s);
  end loop;
end;
$$;

-- ---------- تسديدات الموردين ----------
create or replace function public.save_supplier_payment(
  p_id          uuid,
  p_supplier_id uuid,
  p_date        date,
  p_amount      bigint,
  p_note        text
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_shop    integer;
  v_balance bigint;
  v_id      uuid;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
  end if;
  -- قفل سجل المورد حتى لا يتجاوز تسديدان متزامنان المتبقي
  select shop_id into v_shop from public.suppliers where id = p_supplier_id for update;
  if v_shop is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not public.can_edit_shop(v_shop) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000000000 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;
  if p_date is null then
    raise exception 'INVALID_DATE' using errcode = '22023';
  end if;

  v_balance := public.supplier_balance(p_supplier_id)
    + coalesce((select amount from public.supplier_payments
                where id = p_id and supplier_id = p_supplier_id and deleted_at is null), 0);
  if p_amount > v_balance then
    raise exception 'OVERPAY' using errcode = 'P0001', detail = v_balance::text;
  end if;

  if p_id is null then
    insert into public.supplier_payments (shop_id, supplier_id, pay_date, amount, note)
    values (v_shop, p_supplier_id, p_date, p_amount, nullif(btrim(coalesce(p_note, '')), ''))
    returning id into v_id;
  else
    update public.supplier_payments
       set pay_date = p_date, amount = p_amount, note = nullif(btrim(coalesce(p_note, '')), '')
     where id = p_id and supplier_id = p_supplier_id and deleted_at is null
    returning id into v_id;
    if v_id is null then
      raise exception 'NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_supplier_payment(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_shop integer;
begin
  select shop_id into v_shop from public.supplier_payments where id = p_id and deleted_at is null;
  if v_shop is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not public.can_edit_shop(v_shop) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.supplier_payments set deleted_at = now() where id = p_id;
end;
$$;

create or replace function public.restore_supplier_payment(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_sup uuid;
begin
  if not public.is_owner() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select supplier_id into v_sup from public.supplier_payments where id = p_id and deleted_at is not null;
  if v_sup is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  update public.supplier_payments set deleted_at = null where id = p_id;
  -- إن كان الاسترجاع يجعل التسديدات أكبر من الدين يُرفض
  perform public.assert_supplier_balance(v_sup);
end;
$$;

-- ---------- قراءة الذمم ----------
create or replace function public.supplier_balances(p_shop_id integer)
returns table (supplier_id uuid, name text, purchases bigint, payments bigint, balance bigint, last_date date)
language plpgsql stable security invoker set search_path = public
as $$
begin
  if not public.can_view_shop(p_shop_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return query
  with p as (
    select e.supplier_id sid, sum(e.amount)::bigint t, max(e.exp_date) last
    from public.expenses e
    where e.shop_id = p_shop_id and e.payment_method = 'credit' and e.deleted_at is null
    group by e.supplier_id
  ),
  pay as (
    select sp.supplier_id sid, sum(sp.amount)::bigint t, max(sp.pay_date) last
    from public.supplier_payments sp
    where sp.shop_id = p_shop_id and sp.deleted_at is null
    group by sp.supplier_id
  )
  select s.id, s.name, coalesce(p.t, 0), coalesce(pay.t, 0), coalesce(p.t, 0) - coalesce(pay.t, 0),
         greatest(p.last, pay.last)
  from public.suppliers s
  left join p on p.sid = s.id
  left join pay on pay.sid = s.id
  where s.shop_id = p_shop_id
  order by coalesce(p.t, 0) - coalesce(pay.t, 0) desc, s.name;
end;
$$;

-- كشف حساب مورد: المشتريات الآجلة (مدين) والتسديدات (دائن) بالترتيب الزمني
create or replace function public.supplier_statement(p_supplier_id uuid)
returns jsonb
language plpgsql stable security invoker set search_path = public
as $$
declare v_sup public.suppliers; v_rows jsonb; v_p bigint; v_pay bigint;
begin
  select * into v_sup from public.suppliers where id = p_supplier_id;
  if not found or not public.can_view_shop(v_sup.shop_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_agg(r order by r.d, r.created_at), '[]'::jsonb) into v_rows from (
    select 'purchase' as type, e.id, e.exp_date d, e.created_at,
           e.name as description, e.quantity, e.unit, e.note,
           e.amount as debit, 0::bigint as credit, (e.shared_group_id is not null) as shared
    from public.expenses e
    where e.supplier_id = p_supplier_id and e.payment_method = 'credit' and e.deleted_at is null
    union all
    select 'payment', sp.id, sp.pay_date, sp.created_at,
           'تسديد', null, null, sp.note,
           0::bigint, sp.amount, false
    from public.supplier_payments sp
    where sp.supplier_id = p_supplier_id and sp.deleted_at is null
  ) r;

  select coalesce(sum(amount), 0) into v_p from public.expenses
   where supplier_id = p_supplier_id and payment_method = 'credit' and deleted_at is null;
  select coalesce(sum(amount), 0) into v_pay from public.supplier_payments
   where supplier_id = p_supplier_id and deleted_at is null;

  return jsonb_build_object(
    'supplier', jsonb_build_object('id', v_sup.id, 'name', v_sup.name, 'shop_id', v_sup.shop_id,
                                   'shop_name', (select name from public.shops where id = v_sup.shop_id)),
    'rows', v_rows,
    'purchases', v_p,
    'payments', v_pay,
    'balance', v_p - v_pay
  );
end;
$$;

-- ---------- التقارير: الرصيد الافتتاحي والذمم ----------
-- صافي (إيرادات − مصاريف) لمحل بين تاريخين (p_from = null يعني من البداية)
create or replace function public.shop_net_between(p_shop_id integer, p_from date, p_to date)
returns bigint language sql stable security invoker set search_path = public as $$
  select coalesce((select sum(total) from public.revenues
                   where shop_id = p_shop_id and deleted_at is null
                     and (p_from is null or rev_date >= p_from) and rev_date <= p_to), 0)::bigint
       - coalesce((select sum(amount) from public.expenses
                   where shop_id = p_shop_id and deleted_at is null
                     and (p_from is null or exp_date >= p_from) and exp_date <= p_to), 0)::bigint;
$$;

-- نُبقي الدوال السابقة كـ *_core ونضيف فوقها الحقول الجديدة (آمن عند إعادة التشغيل)
do $$ begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'report_shop_core') then
    alter function public.report_shop(integer, date, date) rename to report_shop_core;
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'report_overall_core') then
    alter function public.report_overall(date, date) rename to report_overall_core;
  end if;
end $$;

create or replace function public.report_shop(p_shop_id integer, p_from date, p_to date)
returns jsonb
language plpgsql stable security invoker set search_path = public
as $$
declare
  v_core      jsonb;
  v_shop      public.shops;
  v_open_net  bigint;
  v_carried   bigint := 0;
  v_period    bigint := 0;
  v_eff_from  date;
  v_clamped   boolean := false;
  v_before    boolean := false;
  v_payables  bigint;
  v_paid      bigint;
  v_credit    bigint;
begin
  v_core := public.report_shop_core(p_shop_id, p_from, p_to); -- يتحقق من الصلاحية والفترة
  select * into v_shop from public.shops where id = p_shop_id;

  v_open_net := v_shop.opening_debit - v_shop.opening_credit;
  if v_shop.opening_date is not null and p_to < v_shop.opening_date then
    v_before := true; -- الفترة كلها قبل تاريخ الرصيد الافتتاحي
  else
    v_eff_from := greatest(p_from, coalesce(v_shop.opening_date, p_from));
    v_clamped := v_eff_from > p_from;
    if v_shop.opening_date is null or p_from > v_shop.opening_date then
      v_carried := public.shop_net_between(p_shop_id, v_shop.opening_date, p_from - 1);
    end if;
    v_period := public.shop_net_between(p_shop_id, v_eff_from, p_to);
  end if;

  select coalesce(sum(b.balance), 0) into v_payables from public.supplier_balances(p_shop_id) b;
  select coalesce(sum(amount), 0) into v_paid from public.supplier_payments
   where shop_id = p_shop_id and deleted_at is null and pay_date between p_from and p_to;
  select coalesce(sum(amount), 0) into v_credit from public.expenses
   where shop_id = p_shop_id and deleted_at is null and payment_method = 'credit' and exp_date between p_from and p_to;

  return v_core
    || jsonb_build_object(
      'expenses', (v_core -> 'expenses') || jsonb_build_object('credit', v_credit),
      'balance', jsonb_build_object(
        'opening_debit', v_shop.opening_debit,
        'opening_credit', v_shop.opening_credit,
        'opening_date', v_shop.opening_date,
        'opening_net', v_open_net,
        'carried_net', v_carried,
        'period_net', v_period,
        'effective_from', v_eff_from,
        'clamped', v_clamped,
        'before_opening', v_before,
        'closing', case when v_before then null else v_open_net + v_carried + v_period end
      ),
      'payables', v_payables,
      'supplier_payments', v_paid
    );
end;
$$;

create or replace function public.report_overall(p_from date, p_to date)
returns jsonb
language plpgsql stable security invoker set search_path = public
as $$
declare v_core jsonb; v_pay jsonb; v_total bigint;
begin
  v_core := public.report_overall_core(p_from, p_to); -- يتحقق من الصلاحية

  -- الذمم الحالية لكل محل مرئي (مجموع المتبقي للموردين)
  select coalesce(jsonb_object_agg(shop_id::text, bal), '{}'::jsonb), coalesce(sum(bal), 0)
    into v_pay, v_total
  from (
    select s.id shop_id,
           coalesce((select sum(e.amount) from public.expenses e
                     where e.shop_id = s.id and e.payment_method = 'credit' and e.deleted_at is null), 0)
         - coalesce((select sum(sp.amount) from public.supplier_payments sp
                     where sp.shop_id = s.id and sp.deleted_at is null), 0) bal
    from public.shops s
    where s.active and public.can_view_shop(s.id)
  ) x;

  return v_core || jsonb_build_object(
    'totals', (v_core -> 'totals') || jsonb_build_object('payables', v_total),
    'shops', coalesce((
      select jsonb_agg(sh || jsonb_build_object('payables', coalesce((v_pay ->> (sh ->> 'shop_id'))::bigint, 0)))
      from jsonb_array_elements(v_core -> 'shops') sh), '[]'::jsonb)
  );
end;
$$;

-- ---------- الصلاحيات ----------
revoke execute on function
  public.ensure_supplier(integer, text),
  public.supplier_balance(uuid),
  public.assert_supplier_balance(uuid),
  public.check_supplier_shop()
from public, anon, authenticated;
-- الدوال الأساسية للتقارير تُستدعى من الأغلفة (security invoker) فتبقى متاحة للمستخدم المسجّل
revoke execute on function public.report_shop_core(integer, date, date), public.report_overall_core(date, date) from public, anon;
grant execute on function public.report_shop_core(integer, date, date), public.report_overall_core(date, date) to authenticated;

grant execute on function
  public.save_expense(uuid, integer, date, public.expense_kind, text, numeric, text, bigint, text, boolean, text, text),
  public.delete_expense(uuid),
  public.save_supplier_payment(uuid, uuid, date, bigint, text),
  public.delete_supplier_payment(uuid),
  public.restore_supplier_payment(uuid),
  public.supplier_balances(integer),
  public.supplier_statement(uuid),
  public.shop_net_between(integer, date, date),
  public.report_shop(integer, date, date),
  public.report_overall(date, date)
to authenticated;
revoke execute on function
  public.save_expense(uuid, integer, date, public.expense_kind, text, numeric, text, bigint, text, boolean, text, text),
  public.save_supplier_payment(uuid, uuid, date, bigint, text),
  public.delete_supplier_payment(uuid),
  public.restore_supplier_payment(uuid),
  public.supplier_balances(integer),
  public.supplier_statement(uuid),
  public.shop_net_between(integer, date, date)
from public, anon;

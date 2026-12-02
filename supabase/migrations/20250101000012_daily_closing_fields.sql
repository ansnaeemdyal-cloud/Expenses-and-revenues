-- =====================================================================
-- تسليم اليوم: حقول جديدة في إيراد اليوم
--   المبيعات (من Excel أو يدوياً)، منه التطبيقات (عمود delivery نفسه)،
--   أجور العمال، مجموع المصاريف، نقص/زيادة، وارد + ملاحظته.
-- القواعد:
--   * total (إجمالي الإيرادات) = المبيعات + الوارد + الزيادة   ← فتشملها كل التقارير تلقائياً
--   * أجور العمال ومجموع المصاريف والنقص تُسجَّل مصاريف حقيقية مرتبطة بإيراد اليوم (revenue_id)
--     وتُحدَّث/تُحذف معه تلقائياً، ولا تُعدَّل من شاشة المصاريف مباشرة.
--   * "الآجل" أُلغي من الشاشات؛ العمود يبقى للبيانات القديمة.
-- =====================================================================

alter table public.revenues add column if not exists sales bigint;
alter table public.revenues add column if not exists wages bigint not null default 0;
alter table public.revenues add column if not exists day_expenses bigint not null default 0;
-- موجب = زيادة (وارد)، سالب = نقص (مصروف)
alter table public.revenues add column if not exists over_short bigint not null default 0;
alter table public.revenues add column if not exists extra_income bigint not null default 0;
alter table public.revenues add column if not exists extra_income_note text;

update public.revenues set sales = total - extra_income - greatest(over_short, 0) where sales is null;
alter table public.revenues alter column sales set not null;

do $$ begin
  alter table public.revenues add constraint revenues_closing_ranges check (
    sales between 0 and 100000000000000
    and wages between 0 and 100000000000000
    and day_expenses between 0 and 100000000000000
    and over_short between -100000000000000 and 100000000000000
    and extra_income between 0 and 100000000000000
    and (extra_income_note is null or char_length(extra_income_note) <= 500)
  );
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.revenues add constraint revenues_total_composition
    check (total = sales + extra_income + greatest(over_short, 0));
exception when duplicate_object then null; end $$;

-- ---------- المصاريف المرتبطة بإيراد اليوم ----------
alter table public.expenses add column if not exists revenue_id uuid references public.revenues (id);
alter table public.expenses add column if not exists auto_kind text;
do $$ begin
  alter table public.expenses add constraint expenses_auto_kind_check
    check (auto_kind is null or auto_kind in ('wages', 'day_expenses', 'shortage'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.expenses add constraint expenses_auto_pair check ((revenue_id is null) = (auto_kind is null));
exception when duplicate_object then null; end $$;
create unique index if not exists expenses_revenue_auto_uniq
  on public.expenses (revenue_id, auto_kind) where deleted_at is null and revenue_id is not null;

-- حماية: لا تُعدَّل أو تُحذف المصاريف المرتبطة إلا من خلال إيراد اليوم
create or replace function public.protect_auto_expenses()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.revenue_id is not null and coalesce(current_setting('app.sync_revenue', true), '') <> 'on' then
    raise exception 'AUTO_EXPENSE' using errcode = 'P0001',
      hint = 'هذا المصروف من تسليم اليوم؛ عدّله من شاشة إيراد ذلك اليوم';
  end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists expenses_protect_auto on public.expenses;
create trigger expenses_protect_auto before update or delete on public.expenses
  for each row execute function public.protect_auto_expenses();

-- مزامنة مصاريف اليوم مع إيراد اليوم (أجور العمال، مجموع المصاريف، النقص)
create or replace function public.sync_revenue_expenses(p_revenue_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_rev  public.revenues;
  v_eid  uuid;
  v_kind text;
  v_name text;
  v_amt  bigint;
begin
  select * into v_rev from public.revenues where id = p_revenue_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if auth.uid() is not null and not public.can_edit_shop(v_rev.shop_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  perform set_config('app.sync_revenue', 'on', true);

  foreach v_kind in array array['wages', 'day_expenses', 'shortage'] loop
    v_name := case v_kind when 'wages' then 'أجور العمال' when 'day_expenses' then 'مصاريف اليوم' else 'نقص الصندوق' end;
    v_amt := case
      when v_rev.deleted_at is not null then 0
      when v_kind = 'wages' then v_rev.wages
      when v_kind = 'day_expenses' then v_rev.day_expenses
      else greatest(-v_rev.over_short, 0)
    end;

    select id into v_eid from public.expenses
     where revenue_id = p_revenue_id and auto_kind = v_kind and deleted_at is null;

    if v_amt > 0 then
      if v_eid is null then
        insert into public.expenses (shop_id, exp_date, kind, name, amount, note, payment_method, revenue_id, auto_kind)
        values (v_rev.shop_id, v_rev.rev_date, 'quick', v_name, v_amt, 'من تسليم اليوم', 'cash', p_revenue_id, v_kind);
      else
        update public.expenses set amount = v_amt, exp_date = v_rev.rev_date, name = v_name where id = v_eid;
      end if;
    elsif v_eid is not null then
      update public.expenses set deleted_at = now() where id = v_eid;
    end if;
  end loop;

  perform set_config('app.sync_revenue', 'off', true);
end;
$$;

-- ---------- حفظ إيراد اليوم (يحل محل النسخة السابقة) ----------
drop function if exists public.save_revenue(integer, date, bigint, bigint, bigint, text, public.revenue_source, bigint, text, jsonb, boolean, uuid);

create or replace function public.save_revenue(
  p_shop_id           integer,
  p_date              date,
  p_sales             bigint,
  p_delivery          bigint,
  p_wages             bigint default 0,
  p_day_expenses      bigint default 0,
  p_over_short        bigint default 0,
  p_extra_income      bigint default 0,
  p_extra_income_note text default null,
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
  v_total    bigint;
  v_wages    bigint := coalesce(p_wages, 0);
  v_dayexp   bigint := coalesce(p_day_expenses, 0);
  v_os       bigint := coalesce(p_over_short, 0);
  v_extra    bigint := coalesce(p_extra_income, 0);
  v_deliv    bigint := coalesce(p_delivery, 0);
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
  end if;
  if not public.can_edit_shop(p_shop_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_sales is null or p_sales < 0 or v_deliv < 0 or v_wages < 0 or v_dayexp < 0 or v_extra < 0 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;
  if v_deliv > p_sales then
    raise exception 'APPS_GT_SALES' using errcode = '22023';
  end if;
  if p_items is not null and jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS' using errcode = '22023';
  end if;
  v_total := p_sales + v_extra + greatest(v_os, 0);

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
      perform public.soft_delete_revenue(v_existing);
      v_id := p_id;
    else
      v_id := v_existing;
    end if;
  else
    v_id := p_id;
  end if;

  if v_id is null then
    insert into public.revenues (shop_id, rev_date, total, sales, delivery, credit, wages, day_expenses, over_short,
                                 extra_income, extra_income_note, note, source, excel_grand_total, excel_file_name)
    values (p_shop_id, p_date, v_total, p_sales, v_deliv, 0, v_wages, v_dayexp, v_os,
            v_extra, nullif(btrim(p_extra_income_note), ''), nullif(btrim(p_note), ''),
            coalesce(p_source, 'manual'), p_excel_grand_total, p_excel_file_name)
    returning id into v_id;
  else
    update public.revenues set
      rev_date          = p_date,
      total             = v_total,
      sales             = p_sales,
      delivery          = v_deliv,
      credit            = 0,
      wages             = v_wages,
      day_expenses      = v_dayexp,
      over_short        = v_os,
      extra_income      = v_extra,
      extra_income_note = nullif(btrim(p_extra_income_note), ''),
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
    delete from public.revenue_items where revenue_id = v_id;
  end if;

  -- أجور العمال ومجموع المصاريف والنقص => مصاريف اليوم
  perform public.sync_revenue_expenses(v_id);
  return v_id;
end;
$$;

-- حذف/استرجاع إيراد اليوم يشمل مصاريفه المرتبطة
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
  perform public.sync_revenue_expenses(p_id);
end;
$$;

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
  perform public.sync_revenue_expenses(p_id);
end;
$$;

-- لا يُسترجع مصروف مرتبط بمفرده (يتبع إيراد يومه)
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
  if v_row.revenue_id is not null then
    raise exception 'AUTO_EXPENSE' using errcode = 'P0001';
  end if;
  if v_row.shared_group_id is not null then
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

-- ---------- تقرير المحل: تفصيل الإيرادات والمصاريف الجديدة ----------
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
  v_rev_extra jsonb;
  v_exp_extra jsonb;
begin
  v_core := public.report_shop_core(p_shop_id, p_from, p_to); -- يتحقق من الصلاحية والفترة
  select * into v_shop from public.shops where id = p_shop_id;

  v_open_net := v_shop.opening_debit - v_shop.opening_credit;
  if v_shop.opening_date is not null and p_to < v_shop.opening_date then
    v_before := true;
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

  select jsonb_build_object(
           'sales', coalesce(sum(sales), 0),
           'extra_income', coalesce(sum(extra_income), 0),
           'surplus', coalesce(sum(greatest(over_short, 0)), 0))
    into v_rev_extra
  from public.revenues
  where shop_id = p_shop_id and deleted_at is null and rev_date between p_from and p_to;

  select jsonb_build_object(
           'wages', coalesce(sum(amount) filter (where auto_kind = 'wages'), 0),
           'day_expenses', coalesce(sum(amount) filter (where auto_kind = 'day_expenses'), 0),
           'shortage', coalesce(sum(amount) filter (where auto_kind = 'shortage'), 0))
    into v_exp_extra
  from public.expenses
  where shop_id = p_shop_id and deleted_at is null and exp_date between p_from and p_to;

  return v_core
    || jsonb_build_object(
      'revenue', (v_core -> 'revenue') || v_rev_extra,
      'expenses', (v_core -> 'expenses') || jsonb_build_object('credit', v_credit) || v_exp_extra,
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

-- ---------- الصلاحيات ----------
revoke execute on function public.protect_auto_expenses() from public, anon, authenticated;
-- save_revenue (security invoker) يستدعيها باسم المستخدم؛ هي تتحقق من صلاحية التعديل وتطابق المصاريف مع إيراد اليوم فقط
revoke execute on function public.sync_revenue_expenses(uuid) from public, anon;
grant execute on function public.sync_revenue_expenses(uuid) to authenticated;
grant execute on function
  public.save_revenue(integer, date, bigint, bigint, bigint, bigint, bigint, bigint, text, text, public.revenue_source, bigint, text, jsonb, boolean, uuid),
  public.soft_delete_revenue(uuid),
  public.restore_revenue(uuid),
  public.restore_expense(uuid),
  public.report_shop(integer, date, date)
to authenticated;
revoke execute on function
  public.save_revenue(integer, date, bigint, bigint, bigint, bigint, bigint, bigint, text, text, public.revenue_source, bigint, text, jsonb, boolean, uuid)
from public, anon;

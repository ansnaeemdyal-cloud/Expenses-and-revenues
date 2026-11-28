-- =====================================================================
-- دوال التقارير (RPC) — security invoker لتُطبَّق RLS، مع تحقق صريح إضافي
-- =====================================================================

-- ملخص كل المحلات المرئية للمستخدم خلال فترة (تُستخدم في الرئيسية والتقرير الإجمالي)
create or replace function public.shops_summary(p_from date, p_to date)
returns table (
  shop_id     integer,
  shop_name   text,
  sort_order  integer,
  revenue     bigint,
  cash        bigint,
  delivery    bigint,
  credit      bigint,
  expenses    bigint,
  net         bigint,
  rev_days    integer
)
language sql stable security invoker set search_path = public
as $$
  with r as (
    select shop_id,
           sum(total)::bigint t, sum(cash)::bigint c, sum(delivery)::bigint d, sum(credit)::bigint cr,
           count(*)::int n
    from public.revenues
    where deleted_at is null and rev_date between p_from and p_to
    group by shop_id
  ),
  e as (
    select shop_id, sum(amount)::bigint t
    from public.expenses
    where deleted_at is null and exp_date between p_from and p_to
    group by shop_id
  )
  select s.id, s.name, s.sort_order,
         coalesce(r.t, 0), coalesce(r.c, 0), coalesce(r.d, 0), coalesce(r.cr, 0),
         coalesce(e.t, 0),
         coalesce(r.t, 0) - coalesce(e.t, 0),
         coalesce(r.n, 0)
  from public.shops s
  left join r on r.shop_id = s.id
  left join e on e.shop_id = s.id
  where s.active and public.can_view_shop(s.id)
  order by s.sort_order, s.id;
$$;

-- تقرير محل واحد
create or replace function public.report_shop(p_shop_id integer, p_from date, p_to date)
returns jsonb
language plpgsql stable security invoker set search_path = public
as $$
declare
  v_result jsonb;
  v_rev    bigint;
  v_exp    bigint;
begin
  if not public.can_view_shop(p_shop_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'INVALID_RANGE' using errcode = '22023';
  end if;
  if p_to - p_from > 1830 then
    raise exception 'RANGE_TOO_LARGE' using errcode = '22023';
  end if;

  with rev as (
    select * from public.revenues
    where shop_id = p_shop_id and deleted_at is null and rev_date between p_from and p_to
  ),
  exp as (
    select * from public.expenses
    where shop_id = p_shop_id and deleted_at is null and exp_date between p_from and p_to
  ),
  items as (
    select ri.* from public.revenue_items ri join rev on rev.id = ri.revenue_id
  ),
  days as (
    select gs::date d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') gs
  )
  select jsonb_build_object(
    'shop', (select jsonb_build_object('id', s.id, 'name', s.name) from public.shops s where s.id = p_shop_id),
    'from', p_from,
    'to', p_to,
    'revenue', (
      select jsonb_build_object(
        'total', coalesce(sum(total), 0), 'cash', coalesce(sum(cash), 0),
        'delivery', coalesce(sum(delivery), 0), 'credit', coalesce(sum(credit), 0),
        'days', count(*),
        'excel_days', count(*) filter (where source = 'excel')
      ) from rev),
    'expenses', (
      select jsonb_build_object(
        'total', coalesce(sum(amount), 0),
        'quick', coalesce(sum(amount) filter (where kind = 'quick'), 0),
        'purchase', coalesce(sum(amount) filter (where kind = 'purchase'), 0),
        'shared', coalesce(sum(amount) filter (where shared_group_id is not null), 0),
        'count', count(*)
      ) from exp),
    'top_expenses', coalesce((
      select jsonb_agg(t) from (
        select name, kind, sum(amount)::bigint amount, count(*)::int count
        from exp group by name, kind order by sum(amount) desc limit 10
      ) t), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('d', x.d, 'revenue', x.rv, 'expenses', x.ex, 'net', x.rv - x.ex) order by x.d)
      from (
        select days.d,
               coalesce((select sum(total) from rev where rev.rev_date = days.d), 0)::bigint rv,
               coalesce((select sum(amount) from exp where exp.exp_date = days.d), 0)::bigint ex
        from days
      ) x), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(c) from (
        select category, sum(qty)::numeric qty, sum(amount)::bigint amount, count(distinct item)::int items
        from items group by category order by sum(amount) desc
      ) c), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(i) from (
        select category, item, sum(qty)::numeric qty, sum(amount)::bigint amount
        from items group by category, item order by sum(amount) desc limit 100
      ) i), '[]'::jsonb)
  ) into v_result;

  v_rev := (v_result -> 'revenue' ->> 'total')::bigint;
  v_exp := (v_result -> 'expenses' ->> 'total')::bigint;
  return v_result || jsonb_build_object('net', v_rev - v_exp);
end;
$$;

-- التقرير الإجمالي (المالك والمشرف المخوّل فقط) — يشمل المحلات المسموحة للمنادي
create or replace function public.report_overall(p_from date, p_to date)
returns jsonb
language plpgsql stable security invoker set search_path = public
as $$
declare v_result jsonb;
begin
  if not public.can_view_total() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'INVALID_RANGE' using errcode = '22023';
  end if;
  if p_to - p_from > 1830 then
    raise exception 'RANGE_TOO_LARGE' using errcode = '22023';
  end if;

  with s as (
    select * from public.shops_summary(p_from, p_to)
  ),
  days as (
    select gs::date d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') gs
  ),
  rv as (
    select rev_date d, sum(total)::bigint t from public.revenues r
    where r.deleted_at is null and r.rev_date between p_from and p_to
      and r.shop_id in (select shop_id from s)
    group by rev_date
  ),
  ex as (
    select exp_date d, sum(amount)::bigint t from public.expenses e
    where e.deleted_at is null and e.exp_date between p_from and p_to
      and e.shop_id in (select shop_id from s)
    group by exp_date
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'totals', (
      select jsonb_build_object(
        'revenue', coalesce(sum(revenue), 0), 'cash', coalesce(sum(cash), 0),
        'delivery', coalesce(sum(delivery), 0), 'credit', coalesce(sum(credit), 0),
        'expenses', coalesce(sum(expenses), 0), 'net', coalesce(sum(net), 0),
        'shops', count(*)
      ) from s),
    'shops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'shop_id', shop_id, 'shop_name', shop_name, 'revenue', revenue, 'cash', cash,
        'delivery', delivery, 'credit', credit, 'expenses', expenses, 'net', net, 'rev_days', rev_days
      ) order by net desc, revenue desc) from s), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'd', days.d, 'revenue', coalesce(rv.t, 0), 'expenses', coalesce(ex.t, 0),
        'net', coalesce(rv.t, 0) - coalesce(ex.t, 0)) order by days.d)
      from days left join rv on rv.d = days.d left join ex on ex.d = days.d), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- =====================================================================
-- الصلاحيات على مستوى الكائنات: لا شيء للمستخدم المجهول (anon)
-- =====================================================================
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;

grant usage on schema public to authenticated;
grant select on public.shops, public.profiles, public.user_shops, public.audit_log to authenticated;
grant select, insert, update on public.user_settings to authenticated;
grant select, insert, update on public.revenues to authenticated;
grant select, insert, delete on public.revenue_items to authenticated;
grant select on public.expenses to authenticated;
revoke insert, update, delete, truncate on public.audit_log from authenticated;
revoke insert, update, delete, truncate on public.profiles, public.user_shops from authenticated;
revoke insert, update, delete, truncate on public.expenses from authenticated;
revoke delete, truncate on public.revenues from authenticated;

grant execute on function
  public.current_app_role(),
  public.is_owner(),
  public.can_view_shop(integer),
  public.can_edit_shop(integer),
  public.can_view_total(),
  public.save_revenue(integer, date, bigint, bigint, bigint, text, public.revenue_source, bigint, text, jsonb, boolean, uuid),
  public.soft_delete_revenue(uuid),
  public.restore_revenue(uuid),
  public.save_expense(uuid, integer, date, public.expense_kind, text, numeric, text, bigint, text, boolean),
  public.delete_expense(uuid),
  public.restore_expense(uuid),
  public.expense_suggestions(),
  public.expense_group_total(uuid),
  public.shop_partner(integer),
  public.shops_summary(date, date),
  public.report_shop(integer, date, date),
  public.report_overall(date, date)
to authenticated;

-- دالة إنشاء المالك: من محرر SQL فقط (لا يمكن مناداتها من الواجهة)
revoke execute on function public.make_owner(text, text) from public, anon, authenticated;

-- Triggers: لا تُنادى مباشرة
revoke execute on function public.audit_trigger(), public.set_row_meta(), public.touch_updated_at(), public.revenue_items_check_shop()
  from public, anon, authenticated;

-- الدوال الجديدة مستقبلاً لا تُمنح لـ anon تلقائياً
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public revoke all on tables from anon;

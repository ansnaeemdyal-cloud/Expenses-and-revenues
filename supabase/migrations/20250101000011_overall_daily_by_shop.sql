-- =====================================================================
-- التقرير الإجمالي: الحركة اليومية لكل محل على حدة (إيرادات / مصاريف / صافي لكل يوم)
-- =====================================================================
create or replace function public.report_overall(p_from date, p_to date)
returns jsonb
language plpgsql stable security invoker set search_path = public
as $$
declare v_core jsonb; v_pay jsonb; v_total bigint; v_by_shop jsonb;
begin
  v_core := public.report_overall_core(p_from, p_to); -- يتحقق من الصلاحية والفترة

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

  -- الحركة اليومية لكل محل
  select coalesce(jsonb_agg(jsonb_build_object(
           'shop_id', s.id,
           'shop_name', s.name,
           'daily', (
             select jsonb_agg(jsonb_build_object(
                      'd', days.d, 'revenue', coalesce(rv.t, 0), 'expenses', coalesce(ex.t, 0),
                      'net', coalesce(rv.t, 0) - coalesce(ex.t, 0)) order by days.d)
             from (select gs::date d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') gs) days
             left join (select rev_date d, sum(total)::bigint t from public.revenues
                        where shop_id = s.id and deleted_at is null and rev_date between p_from and p_to
                        group by rev_date) rv on rv.d = days.d
             left join (select exp_date d, sum(amount)::bigint t from public.expenses
                        where shop_id = s.id and deleted_at is null and exp_date between p_from and p_to
                        group by exp_date) ex on ex.d = days.d
           )
         ) order by s.sort_order, s.id), '[]'::jsonb)
    into v_by_shop
  from public.shops s
  where s.active and public.can_view_shop(s.id);

  return v_core || jsonb_build_object(
    'totals', (v_core -> 'totals') || jsonb_build_object('payables', v_total),
    'shops', coalesce((
      select jsonb_agg(sh || jsonb_build_object('payables', coalesce((v_pay ->> (sh ->> 'shop_id'))::bigint, 0)))
      from jsonb_array_elements(v_core -> 'shops') sh), '[]'::jsonb),
    'daily_by_shop', v_by_shop
  );
end;
$$;

revoke execute on function public.report_overall(date, date) from public, anon;
grant execute on function public.report_overall(date, date) to authenticated;

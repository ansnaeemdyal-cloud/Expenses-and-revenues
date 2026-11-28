-- اختبارات الأمان والمنطق (تُشغّل بعد الـ migrations على قاعدة الاختبار)
\set ON_ERROR_STOP 1
insert into auth.users values
 ('00000000-0000-0000-0000-000000000001','9647701234567@phone.naeem-shops.app'),
 ('00000000-0000-0000-0000-000000000002','sup@shops.local'),
 ('00000000-0000-0000-0000-000000000003','sk@shops.local');
-- توحيد الرقم في SQL يطابق الواجهة/الـ Edge Function
do $$ begin
  assert public.normalize_iraqi_phone('07701234567') = '9647701234567';
  assert public.normalize_iraqi_phone('7701234567') = '9647701234567';
  assert public.normalize_iraqi_phone('+9647701234567') = '9647701234567';
  assert public.normalize_iraqi_phone('009647701234567') = '9647701234567';
  assert public.normalize_iraqi_phone('+964 0770 123 4567') = '9647701234567';
  assert public.normalize_iraqi_phone('0770-123-4567') = '9647701234567';
  assert public.normalize_iraqi_phone('٠٧٧٠١٢٣٤٥٦٧') = '9647701234567';
  assert public.normalize_iraqi_phone('۰۷۵۰۱۲۳۴۵۶۷') = '9647501234567';
  assert public.normalize_iraqi_phone('0770123456') is null;
  assert public.normalize_iraqi_phone('06701234567') is null;
  assert public.normalize_iraqi_phone('07201234567') is null;
  assert public.normalize_iraqi_phone('abc') is null;
end $$;
select public.make_owner('٠٧٧٠ ١٢٣ ٤٥٦٧', 'الوالد');
do $$ begin assert (select phone from public.profiles where role = 'owner') = '9647701234567', 'owner phone'; end $$;
-- منع تكرار الرقم
do $$ begin
  begin
    insert into public.profiles (id, username, full_name, role, phone) values ('00000000-0000-0000-0000-000000000002','dup','x','supervisor','9647701234567');
    raise exception 'duplicate phone allowed';
  exception when unique_violation then null; end;
end $$;
insert into public.profiles (id, username, full_name, role, can_view_total) values
 ('00000000-0000-0000-0000-000000000002','sup','مشرف','supervisor', false),
 ('00000000-0000-0000-0000-000000000003','skuser','كاشير سومر','shop_user', false);
insert into public.user_shops values
 ('00000000-0000-0000-0000-000000000002', 3, false),
 ('00000000-0000-0000-0000-000000000002', 4, true),
 ('00000000-0000-0000-0000-000000000003', 1, true);

create or replace function pg_temp.login(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(p::text,''), false); end $$;
create or replace function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'EXPECTED ERROR % NOT RAISED for: %', p_like, p_sql;
exception when others then
  if sqlerrm not like p_like and sqlstate not like p_like then raise exception 'wrong error: % (%), expected %', sqlerrm, sqlstate, p_like; end if;
  raise notice 'OK error: % [%]', sqlerrm, p_like;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ===== مستخدم محل سومر كنج =====
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
do $$ begin assert (select count(*) from public.shops) = 1, 'shop user sees 1 shop'; assert public.shop_partner(1)->>'name' = 'مطعم اللفات', 'partner name'; assert public.shop_partner(3) is null, 'no partner for hidden shop'; end $$;
select public.save_revenue(1, '2025-11-25', 1000000, 200000, 50000, 'test');
do $$ begin assert (select cash from public.revenues where shop_id=1) = 750000, 'cash computed'; end $$;
select pg_temp.expect_error($q$select public.save_revenue(1, '2025-11-25', 5, 0, 0)$q$, 'DUPLICATE_DAY');
select public.save_revenue(1, '2025-11-25', 2000000, 0, 0, null, 'excel', 2100000, 'a.xls',
  '[{"category":"شاورما","item":"لفة","qty":3,"amount":1500000},{"category":"بدون قسم","item":"ماء","qty":1,"amount":500000}]', true);
do $$ begin assert (select count(*) from public.revenues where shop_id=1) = 1, 'replaced'; assert (select count(*) from public.revenue_items) = 2, 'items'; end $$;
select pg_temp.expect_error($q$select public.save_revenue(2, '2025-11-25', 5, 0, 0)$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select public.save_revenue(1, '2025-11-26', 5, 3, 3)$q$, 'CASH_NEGATIVE');
select pg_temp.expect_error($q$insert into public.revenues(shop_id, rev_date, total) values (3,'2025-11-01',5)$q$, '%row-level security%');
select pg_temp.expect_error($q$delete from public.revenues$q$, '%permission denied%');
do $$ begin assert (select count(*) from public.audit_log) = 0, 'shop user cannot read audit'; end $$;
-- مصروف مشترك فردي: 1001 => 501 لسومر و500 للفات
select public.save_expense(null, 1, '2025-11-25', 'quick', 'إيجار', null, null, 1001, null, true);
reset role;
do $$ begin
  assert (select amount from public.expenses where shop_id=1) = 501, 'origin 501';
  assert (select amount from public.expenses where shop_id=2) = 500, 'partner 500';
end $$;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
do $$ begin assert (select count(*) from public.expenses) = 1, 'shop user sees own half only'; end $$;
do $$ begin assert (public.expense_group_total((select id from public.expenses limit 1))->>'amount')::bigint = 1001, 'group total'; end $$;
select public.save_expense((select id from public.expenses limit 1), 1, '2025-11-25', 'purchase', 'لحم', 10, 'كغم', 3000, null, true);
reset role;
do $$ begin
  assert (select amount from public.expenses where shop_id=1 and deleted_at is null) = 1500, 'edit both 1500';
  assert (select quantity from public.expenses where shop_id=2 and deleted_at is null) = 5, 'qty half';
end $$;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
select public.delete_expense((select id from public.expenses limit 1));
reset role;
do $$ begin assert (select count(*) from public.expenses where deleted_at is null) = 0, 'both deleted'; end $$;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
select pg_temp.expect_error($q$select public.restore_expense(gen_random_uuid())$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select public.report_overall('2025-11-01','2025-11-30')$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select public.report_shop(2,'2025-11-01','2025-11-30')$q$, 'FORBIDDEN');
select public.report_shop(1,'2025-11-24','2025-11-26')->'revenue';
insert into public.user_settings (user_id, theme) values ('00000000-0000-0000-0000-000000000003', 'royal');
select pg_temp.expect_error($q$update public.user_settings set theme='hack'$q$, '%check constraint%');
select pg_temp.expect_error($q$insert into public.user_settings (user_id) values ('00000000-0000-0000-0000-000000000002')$q$, '%row-level security%');
select pg_temp.expect_error($q$select public.restore_revenue(gen_random_uuid())$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$update public.profiles set role='owner'$q$, '%permission denied%');

-- ===== المشرف (عرض 3، تعديل 4) =====
select pg_temp.login('00000000-0000-0000-0000-000000000002');
do $$ begin assert (select count(*) from public.shops) = 2, 'sup sees 2'; assert (select count(*) from public.revenues) = 0, 'sup sees no shop1 revenues'; end $$;
select pg_temp.expect_error($q$select public.save_revenue(3, '2025-11-25', 5, 0, 0)$q$, 'FORBIDDEN');
select public.save_revenue(4, '2025-11-25', 5000, 0, 0);
select pg_temp.expect_error($q$select public.save_expense(null, 4, '2025-11-25', 'quick', 'غاز', null, null, 100, null, true)$q$, 'NOT_SHAREABLE');
select pg_temp.expect_error($q$select public.report_overall('2025-11-01','2025-11-30')$q$, 'FORBIDDEN');

-- ===== المالك =====
select pg_temp.login('00000000-0000-0000-0000-000000000001');
do $$ begin assert (select count(*) from public.shops) = 5, 'owner sees 5'; end $$;
select public.restore_expense((select id from public.expenses where shop_id = 1 limit 1));
do $$ begin assert (select count(*) from public.expenses where deleted_at is null) = 2, 'group restored'; end $$;
select public.soft_delete_revenue((select id from public.revenues where shop_id=4));
select public.restore_revenue((select id from public.revenues where shop_id=4));
select jsonb_pretty(public.report_overall('2025-11-24','2025-11-26') - 'daily');
select * from public.shops_summary('2025-11-25','2025-11-25');
select table_name, action, user_name from public.audit_log order by id;
select jsonb_pretty(public.expense_suggestions());
select jsonb_pretty(public.report_shop(1,'2025-11-25','2025-11-25') - 'daily');
select pg_temp.expect_error($q$update public.revenues set shop_id = 2 where shop_id = 1$q$, 'SHOP_IMMUTABLE');
reset role;
-- anon
set role anon;
select pg_temp.expect_error($q$select * from public.shops$q$, '%permission denied%');
reset role;
\echo ALL TESTS PASSED

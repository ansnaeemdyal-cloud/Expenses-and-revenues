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
do $$ begin assert (select phone from public.profiles where role = 'admin') = '9647701234567', 'admin phone'; end $$;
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
select public.save_revenue(p_shop_id => 1, p_date => '2025-11-25', p_sales => 1000000, p_apps => '[{"app_id":1,"amount":200000}]', p_note => 'test');
do $$ begin assert (select cash from public.revenues where shop_id=1) = 800000, 'cash computed'; end $$;
select pg_temp.expect_error($q$select public.save_revenue(p_shop_id => 1, p_date => '2025-11-25', p_sales => 5, p_apps => '[]')$q$, 'DUPLICATE_DAY');
select public.save_revenue(p_shop_id => 1, p_date => '2025-11-25', p_sales => 2000000, p_apps => '[]', p_source => 'excel',
  p_excel_grand_total => 2100000, p_excel_file_name => 'a.xls',
  p_items => '[{"category":"شاورما","item":"لفة","qty":3,"amount":1500000},{"category":"بدون قسم","item":"ماء","qty":1,"amount":500000}]', p_replace => true);
do $$ begin assert (select count(*) from public.revenues where shop_id=1) = 1, 'replaced'; assert (select count(*) from public.revenue_items) = 2, 'items'; end $$;
select pg_temp.expect_error($q$select public.save_revenue(p_shop_id => 2, p_date => '2025-11-25', p_sales => 5, p_apps => '[]')$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select public.save_revenue(p_shop_id => 1, p_date => '2025-11-26', p_sales => 5, p_apps => '[{"app_id":1,"amount":6}]')$q$, 'APPS_GT_SALES');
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
select pg_temp.expect_error($q$select public.save_revenue(p_shop_id => 3, p_date => '2025-11-25', p_sales => 5, p_apps => '[]')$q$, 'FORBIDDEN');
select public.save_revenue(p_shop_id => 4, p_date => '2025-11-25', p_sales => 5000, p_apps => '[]');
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

-- ======================= الآجل والموردون والرصيد الافتتاحي وتحديث التطبيق =======================
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003'); -- مستخدم سومر كنج (تعديل)
select pg_temp.expect_error($q$select public.save_expense(null, 1, '2025-11-27', 'purchase', 'دجاج', 10, 'كغم', 100000, null, false, 'credit', null)$q$, 'SUPPLIER_REQUIRED');
-- آجل مشترك 100001: نصف الدين على كل محل، والباقي للمحل المُدخِل
select public.save_expense(null, 1, '2025-11-27', 'purchase', 'دجاج', 10, 'كغم', 100001, null, true, 'credit', ' أبو علي ');
-- مصروف سريع "آجل" يتحول نقداً تلقائياً
select public.save_expense(null, 1, '2025-11-27', 'quick', 'كهرباء', null, null, 5000, null, false, 'credit', 'x');
reset role;
do $$ begin
  assert (select count(*) from public.suppliers where name = 'أبو علي') = 2, 'supplier per shop';
  assert (select amount from public.expenses where name='دجاج' and shop_id=1) = 50001, 'credit origin half';
  assert (select amount from public.expenses where name='دجاج' and shop_id=2) = 50000, 'credit partner half';
  assert (select bool_and(payment_method='credit' and supplier_id is not null) from public.expenses where name='دجاج'), 'credit rows';
  assert (select payment_method from public.expenses where name='كهرباء') = 'cash', 'quick forced cash';
end $$;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
do $$ begin assert (select balance from public.supplier_balances(1) where name='أبو علي') = 50001, 'balance 50001'; end $$;
select pg_temp.expect_error($q$select * from public.supplier_balances(2)$q$, 'FORBIDDEN');
select public.save_supplier_payment(null, (select id from public.suppliers where shop_id=1 and name='أبو علي'), '2025-11-28', 30000, 'دفعة');
select pg_temp.expect_error($q$select public.save_supplier_payment(null, (select id from public.suppliers where shop_id=1 and name='أبو علي'), '2025-11-28', 30000, null)$q$, 'OVERPAY');
do $$ begin
  assert (select balance from public.supplier_balances(1) where name='أبو علي') = 20001, 'balance after payment';
  assert jsonb_array_length(public.supplier_statement((select id from public.suppliers where shop_id=1 and name='أبو علي'))->'rows') = 2, 'statement rows';
end $$;
-- تحويل الشراء الآجل إلى نقد بعد تسديد جزء منه => ذمة سالبة => مرفوض
select pg_temp.expect_error($q$select public.save_expense((select id from public.expenses where name='دجاج' and shop_id=1), 1, '2025-11-27', 'purchase', 'دجاج', 10, 'كغم', 100001, null, true, 'cash', null)$q$, 'SUPPLIER_OVERPAID');
select pg_temp.expect_error($q$select public.delete_expense((select id from public.expenses where name='دجاج' and shop_id=1))$q$, 'SUPPLIER_OVERPAID');
-- الرصيد الافتتاحي: المالك فقط
update public.shops set opening_debit = 999 where id = 1;
reset role;
do $$ begin assert (select opening_debit from public.shops where id=1) = 0, 'shop user cannot set opening'; end $$;
set role authenticated;
-- المشرف لا يسدد لمورد محل غير مسموح له
select pg_temp.login('00000000-0000-0000-0000-000000000002');
select pg_temp.expect_error($q$select public.save_supplier_payment(null, (select id from public.suppliers where shop_id=1 limit 1), '2025-11-28', 1, null)$q$, '%');
-- المالك
select pg_temp.login('00000000-0000-0000-0000-000000000001');
update public.shops set opening_debit = 1000000, opening_credit = 200000, opening_date = '2025-11-01' where id = 1;
do $$
declare r jsonb := public.report_shop(1, '2025-11-26', '2025-11-30');
begin
  assert (r->'balance'->>'opening_net')::bigint = 800000, 'opening net';
  assert (r->'balance'->>'carried_net')::bigint = public.shop_net_between(1, '2025-11-01', '2025-11-25'), 'carried';
  assert (r->'balance'->>'closing')::bigint = 800000 + (r->'balance'->>'carried_net')::bigint + (r->'balance'->>'period_net')::bigint, 'closing';
  assert (r->'balance'->>'period_net')::bigint = (r->>'net')::bigint, 'period net equals report net';
  assert (r->>'payables')::bigint = 20001, 'shop payables';
  assert (r->>'supplier_payments')::bigint = 30000, 'payments in period';
  assert (r->'expenses'->>'credit')::bigint = 50001, 'credit purchases';
  assert (public.report_shop(1, '2025-10-01', '2025-10-31')->'balance'->>'before_opening')::boolean, 'before opening';
  assert ((public.report_overall('2025-11-01', '2025-11-30')->'totals'->>'payables')::bigint) = 70001, 'overall payables';
end $$;
-- حذف واسترجاع تسديد
select public.delete_supplier_payment((select id from public.supplier_payments limit 1));
select public.restore_supplier_payment((select id from public.supplier_payments limit 1));
-- إعدادات التطبيق
update public.app_config set latest_version_code = 12, latest_version_name = '1.2.0', min_version_code = 10, apk_url = 'https://x.supabase.co/storage/v1/object/public/apk/a.apk';
select pg_temp.expect_error($q$update public.app_config set min_version_code = 99$q$, '%check constraint%');
insert into storage.objects (bucket_id, name) values ('apk', 'a.apk');
select pg_temp.login('00000000-0000-0000-0000-000000000003');
do $$ begin assert (select min_version_code from public.app_config) = 10, 'shop user reads config'; end $$;
update public.app_config set min_version_code = 0;
select pg_temp.expect_error($q$insert into storage.objects (bucket_id, name) values ('apk', 'evil.apk')$q$, '%row-level security%');
reset role;
do $$ begin
  assert (select min_version_code from public.app_config) = 10, 'shop user cannot update config';
  assert (select count(*) from public.audit_log where table_name in ('supplier_payments','suppliers','app_config')) >= 5, 'audited';
end $$;

-- ======================= دور المالك (يرى ويعدّل البيانات، بدون إدارة النظام) =======================
insert into auth.users values ('00000000-0000-0000-0000-000000000004','9647801112222@phone.naeem-shops.app');
insert into public.profiles (id, username, full_name, role, phone) values ('00000000-0000-0000-0000-000000000004','9647801112222','المالك','owner','9647801112222');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000004');
do $$ begin
  assert (select count(*) from public.shops) = 5, 'owner sees all shops';
  assert public.can_view_total(), 'owner sees total';
  assert not public.is_admin() and not public.is_owner(), 'owner is not admin';
  assert (select count(*) from public.audit_log) = 0, 'owner cannot read audit';
  assert (select count(*) from public.profiles) = 1, 'owner sees only own profile';
end $$;
select public.save_revenue(p_shop_id => 5, p_date => '2025-11-28', p_sales => 777, p_apps => '[]');          -- يعدّل أي محل
select public.save_expense(null, 4, '2025-11-28', 'quick', 'غاز', null, null, 100, null);
select public.report_overall('2025-11-01', '2025-11-30') is not null;
select pg_temp.expect_error($q$select public.restore_revenue(gen_random_uuid())$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select public.restore_supplier_payment(gen_random_uuid())$q$, 'FORBIDDEN');
update public.shops set opening_debit = 1 where id = 5;            -- RLS: لا يتغير شيء
update public.app_config set min_version_code = 0;                -- RLS: لا يتغير شيء
select pg_temp.expect_error($q$insert into storage.objects (bucket_id, name) values ('apk', 'x.apk')$q$, '%row-level security%');
reset role;
do $$ begin
  assert (select opening_debit from public.shops where id = 5) = 0, 'owner cannot set opening';
  assert (select min_version_code from public.app_config) = 10, 'owner cannot change app config';
  assert (select count(*) from public.revenues where shop_id = 5 and rev_date = '2025-11-28') = 1, 'owner edited shop 5';
end $$;

-- التقرير الإجمالي: الحركة اليومية لكل محل
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000001');
do $$
declare r jsonb := public.report_overall('2025-11-24', '2025-11-30'); sh jsonb;
begin
  assert jsonb_array_length(r->'daily_by_shop') = 5, 'daily per shop for 5 shops';
  select x into sh from jsonb_array_elements(r->'daily_by_shop') x where (x->>'shop_id')::int = 1;
  assert jsonb_array_length(sh->'daily') = 7, '7 days';
  -- مجموع الأيام لكل محل = صافي المحل في المقارنة
  assert (select sum((d->>'net')::bigint) from jsonb_array_elements(sh->'daily') d)
       = (select (x->>'net')::bigint from jsonb_array_elements(r->'shops') x where (x->>'shop_id')::int = 1), 'daily sums match';
end $$;
select pg_temp.login('00000000-0000-0000-0000-000000000002');
reset role;

-- ======================= تسليم اليوم: أجور العمال، المصاريف، نقص/زيادة، وارد =======================
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003'); -- مستخدم سومر كنج
select public.save_revenue(p_shop_id => 1, p_date => '2025-11-29', p_sales => 1000000, p_apps => '[{"app_id":1,"amount":150000}]',
  p_wages => 50000, p_day_expenses => 30000, p_shortage => 10000, p_extras => '[{"kind":"income","amount":20000,"note":"بيع كراتين"}]');
reset role;
do $$
declare v_id uuid := (select id from public.revenues where shop_id = 1 and rev_date = '2025-11-29');
begin
  assert (select total from public.revenues where id = v_id) = 1020000, 'total = sales + extra';
  assert (select cash from public.revenues where id = v_id) = 870000, 'cash = total - apps';
  assert (select count(*) from public.expenses where revenue_id = v_id and deleted_at is null) = 3, '3 auto expenses';
  assert (select amount from public.expenses where revenue_id = v_id and auto_kind = 'wages') = 50000, 'wages';
  assert (select amount from public.expenses where revenue_id = v_id and auto_kind = 'shortage') = 10000, 'shortage';
  assert (select name from public.expenses where revenue_id = v_id and auto_kind = 'day_expenses') = 'مصاريف اليوم', 'name';
end $$;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
-- لا يُحذف أو يُعدَّل مصروف مرتبط من شاشة المصاريف
select pg_temp.expect_error($q$select public.delete_expense((select id from public.expenses where auto_kind = 'wages' and deleted_at is null))$q$, 'AUTO_EXPENSE');
select pg_temp.expect_error($q$select public.save_expense((select id from public.expenses where auto_kind = 'wages' and deleted_at is null), 1, '2025-11-29', 'quick', 'x', null, null, 1, null)$q$, 'AUTO_EXPENSE');
-- تعديل الإيراد: بلا أجور، وزيادة بدل النقص
select public.save_revenue(p_shop_id => 1, p_date => '2025-11-29', p_sales => 1000000, p_apps => '[{"app_id":1,"amount":150000}]',
  p_wages => 0, p_day_expenses => 30000, p_surplus => 5000, p_extras => '[{"kind":"income","amount":20000}]', p_replace => true);
reset role;
do $$
declare v_id uuid := (select id from public.revenues where shop_id = 1 and rev_date = '2025-11-29');
begin
  assert (select total from public.revenues where id = v_id) = 1025000, 'total includes surplus';
  assert (select count(*) from public.expenses where revenue_id = v_id and deleted_at is null) = 1, 'only day expenses left';
end $$;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
do $$ declare r jsonb := public.report_shop(1, '2025-11-29', '2025-11-29'); begin
  assert (r->'revenue'->>'sales')::bigint = 1000000 and (r->'revenue'->>'extra_income')::bigint = 20000 and (r->'revenue'->>'surplus')::bigint = 5000, 'report revenue parts';
  assert (r->'expenses'->>'day_expenses')::bigint = 30000 and (r->'expenses'->>'wages')::bigint = 0, 'report expense parts';
  assert (r->>'net')::bigint = 1025000 - 30000, 'net';
end $$;
-- حذف الإيراد يحذف مصاريفه، والاسترجاع (أدمن) يعيدها
select public.soft_delete_revenue((select id from public.revenues where shop_id = 1 and rev_date = '2025-11-29' and deleted_at is null));
reset role;
do $$ begin assert (select count(*) from public.expenses e join public.revenues r on r.id = e.revenue_id
                    where r.rev_date = '2025-11-29' and e.deleted_at is null) = 0, 'autos deleted with revenue'; end $$;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000001');
select public.restore_revenue((select id from public.revenues where shop_id = 1 and rev_date = '2025-11-29'));
select pg_temp.expect_error($q$select public.restore_expense((select id from public.expenses where auto_kind = 'day_expenses' and deleted_at is not null limit 1))$q$, 'AUTO_EXPENSE');
reset role;
do $$ begin assert (select count(*) from public.expenses e join public.revenues r on r.id = e.revenue_id
                    where r.rev_date = '2025-11-29' and e.deleted_at is null) = 1, 'autos back after restore'; end $$;

-- ======================= جرد النقد: المقارنة تحسب النقص/الزيادة =======================
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
-- المتوقع = 1,000,000 − 100,000 − 50,000 − 20,000 + 10,000 = 840,000 ؛ الموجود 830,000 => نقص 10,000 (الإدخال اليدوي يُتجاهل)
select public.save_revenue(p_shop_id => 1, p_date => '2025-11-30', p_sales => 1000000, p_apps => '[{"app_id":1,"amount":100000}]', p_wages => 50000,
  p_day_expenses => 20000, p_extras => '[{"kind":"income","amount":10000}]', p_cash_counted => 830000, p_surplus => 999);
reset role;
do $$ declare r public.revenues := (select x from public.revenues x where shop_id = 1 and rev_date = '2025-11-30');
begin
  assert r.shortage = 10000 and r.surplus = 0, 'shortage from count';
  assert r.cash_counted = 830000, 'count stored';
  assert r.total = 1010000, 'total = sales + extra';
  assert (select name from public.expenses where revenue_id = r.id and auto_kind = 'shortage' and deleted_at is null) = 'نقص في الصندوق', 'shortage expense name';
end $$;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
-- الموجود 845,000 => زيادة 5,000 (تُضاف للإيرادات)، ويُحذف مصروف النقص
select public.save_revenue(p_shop_id => 1, p_date => '2025-11-30', p_sales => 1000000, p_apps => '[{"app_id":1,"amount":100000}]', p_wages => 50000,
  p_day_expenses => 20000, p_extras => '[{"kind":"income","amount":10000}]', p_cash_counted => 845000, p_replace => true);
reset role;
do $$ declare r public.revenues := (select x from public.revenues x where shop_id = 1 and rev_date = '2025-11-30');
begin
  assert r.shortage = 0 and r.surplus = 5000 and r.total = 1015000, 'surplus from count';
  assert (select count(*) from public.expenses where revenue_id = r.id and auto_kind = 'shortage' and deleted_at is null) = 0, 'no shortage expense';
end $$;

-- ======================= التطبيقات بالتفصيل + إضافات متعددة (زيادة / عجز) =======================
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
do $$ begin assert (select count(*) from public.delivery_apps where active) = 3, 'seeded apps visible'; end $$;
select pg_temp.expect_error($q$insert into public.delivery_apps (name) values ('تطبيق مستخدم')$q$, '%row-level security%');
-- بلي 500 + توترز 250 ؛ زيادتان وعجز واحد ؛ جرد مطابق للمتوقع
-- المتوقع = 100,000 − 750 − 0 − 0 + (2,000 + 1,000) − 4,000 = 98,250
select public.save_revenue(p_shop_id => 1, p_date => '2025-12-01', p_sales => 100000,
  p_apps => '[{"app_id":1,"amount":500},{"app_id":2,"amount":250}]',
  p_extras => '[{"kind":"income","amount":2000,"note":"بيع كراتين"},{"kind":"income","amount":1000,"note":"إكرامية"},{"kind":"deficit","amount":4000,"note":"سلفة عامل"}]',
  p_cash_counted => 98250);
select pg_temp.expect_error($q$select public.save_revenue(p_shop_id => 1, p_date => '2025-12-02', p_sales => 10, p_apps => '[{"app_id":9999,"amount":5}]')$q$, 'INVALID_APP');
select pg_temp.expect_error($q$select public.save_revenue(p_shop_id => 1, p_date => '2025-12-02', p_sales => 10, p_extras => '[{"kind":"x","amount":5}]')$q$, 'INVALID_EXTRA');
reset role;
do $$ declare r public.revenues := (select x from public.revenues x where shop_id = 1 and rev_date = '2025-12-01');
begin
  assert r.delivery = 750, 'apps total';
  assert (select count(*) from public.revenue_apps where revenue_id = r.id) = 2, 'apps rows';
  assert r.extra_income = 3000 and r.deficit = 4000, 'extras sums';
  assert r.extra_income_note = 'بيع كراتين — إكرامية', 'income notes';
  assert r.shortage = 0 and r.surplus = 0, 'count matches';
  assert r.total = 103000, 'total = sales + income';
  assert (select amount from public.expenses where revenue_id = r.id and auto_kind = 'deficit' and deleted_at is null) = 4000, 'deficit expense';
  assert (select name || '|' || note from public.expenses where revenue_id = r.id and auto_kind = 'deficit' and deleted_at is null) = 'عجز|سلفة عامل', 'deficit name/note';
end $$;
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
do $$ declare r jsonb := public.report_shop(1, '2025-12-01', '2025-12-01'); begin
  assert (r->'expenses'->>'deficit')::bigint = 4000, 'report deficit';
  assert jsonb_array_length(r->'apps') = 2 and (r->'apps'->0->>'name') = 'بلي', 'report apps breakdown';
  assert (r->>'net')::bigint = 103000 - 4000, 'net';
end $$;
-- الأدمن يضيف تطبيقاً ويعطّل آخر
select pg_temp.login('00000000-0000-0000-0000-000000000001');
insert into public.delivery_apps (name, sort_order) values ('كريم', 4);
update public.delivery_apps set active = false where name = 'يمك';
reset role;
do $$ begin assert (select count(*) from public.delivery_apps where active) = 3, 'admin manages apps'; end $$;

-- ======================= الاعتماد والترحيل =======================
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000000003'); -- عامل سومر كنج
select public.save_revenue(p_shop_id => 1, p_date => '2025-12-05', p_sales => 500000);
do $$ begin assert (select status from public.revenues where shop_id = 1 and rev_date = '2025-12-05') = 'pending', 'worker entry is pending'; end $$;
select pg_temp.expect_error($q$select public.review_revenue((select id from public.revenues where shop_id = 1 and rev_date = '2025-12-05'), true)$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select public.post_revenues(array(select id from public.revenues where shop_id = 1 and rev_date = '2025-12-05'))$q$, 'FORBIDDEN');
-- المالك يرفض مع سبب
select pg_temp.login('00000000-0000-0000-0000-000000000004');
select public.review_revenue((select id from public.revenues where shop_id = 1 and rev_date = '2025-12-05'), false, 'المبلغ ناقص');
select pg_temp.expect_error($q$select public.post_revenues(array(select id from public.revenues where shop_id = 1 and rev_date = '2025-12-05'))$q$, 'REJECTED_NOT_POSTABLE');
-- العامل يصحّح ويعيد الإرسال => بانتظار الاعتماد
select pg_temp.login('00000000-0000-0000-0000-000000000003');
do $$ begin assert (select status || '|' || review_note from public.revenues where shop_id = 1 and rev_date = '2025-12-05') = 'rejected|المبلغ ناقص', 'rejected with note'; end $$;
select public.save_revenue(p_shop_id => 1, p_date => '2025-12-05', p_sales => 550000, p_replace => true);
do $$ begin assert (select status from public.revenues where shop_id = 1 and rev_date = '2025-12-05') = 'pending', 'resubmitted'; end $$;
-- المالك يعتمد => العامل لا يعدّل ولا يحذف
select pg_temp.login('00000000-0000-0000-0000-000000000004');
select public.review_revenue((select id from public.revenues where shop_id = 1 and rev_date = '2025-12-05'), true);
select pg_temp.login('00000000-0000-0000-0000-000000000003');
select pg_temp.expect_error($q$select public.save_revenue(p_shop_id => 1, p_date => '2025-12-05', p_sales => 1, p_replace => true)$q$, 'APPROVED_LOCKED');
select pg_temp.expect_error($q$select public.soft_delete_revenue((select id from public.revenues where shop_id = 1 and rev_date = '2025-12-05'))$q$, 'APPROVED_LOCKED');
-- المالك يعدّل المعتمد (يبقى معتمداً) ثم يرحّل
select pg_temp.login('00000000-0000-0000-0000-000000000004');
select public.save_revenue(p_shop_id => 1, p_date => '2025-12-05', p_sales => 560000, p_replace => true);
do $$ begin assert (select status from public.revenues where shop_id = 1 and rev_date = '2025-12-05') = 'approved', 'owner edit keeps approved'; end $$;
do $$ begin assert public.post_revenues(array(select id from public.revenues where shop_id = 1 and rev_date = '2025-12-05')) = 1, 'posted 1'; end $$;
-- بعد الترحيل: المالك لا يعدّل، والعامل لا يعدّل، وإلغاء الترحيل للأدمن فقط
select pg_temp.expect_error($q$select public.save_revenue(p_shop_id => 1, p_date => '2025-12-05', p_sales => 1, p_replace => true)$q$, 'POSTED_LOCKED');
select pg_temp.expect_error($q$select public.unpost_revenue((select id from public.revenues where shop_id = 1 and rev_date = '2025-12-05'))$q$, 'FORBIDDEN');
select pg_temp.login('00000000-0000-0000-0000-000000000003');
select pg_temp.expect_error($q$select public.save_revenue(p_shop_id => 1, p_date => '2025-12-05', p_sales => 1, p_replace => true)$q$, 'POSTED_LOCKED');
-- الأدمن يعدّل المُرحَّل (يبقى مرحّلاً)، ويلغي الترحيل
select pg_temp.login('00000000-0000-0000-0000-000000000001');
select public.save_revenue(p_shop_id => 1, p_date => '2025-12-05', p_sales => 570000, p_replace => true);
do $$ begin assert (select status || '|' || sales from public.revenues where shop_id = 1 and rev_date = '2025-12-05') = 'posted|570000', 'admin edits posted'; end $$;
select public.unpost_revenue((select id from public.revenues where shop_id = 1 and rev_date = '2025-12-05'));
do $$ begin assert (select status from public.revenues where shop_id = 1 and rev_date = '2025-12-05') = 'approved', 'unposted'; end $$;
-- إدخال الأدمن معتمد مباشرة
select public.save_revenue(p_shop_id => 3, p_date => '2025-12-05', p_sales => 1000);
do $$ begin assert (select status from public.revenues where shop_id = 3 and rev_date = '2025-12-05') = 'approved', 'admin entry approved'; end $$;

-- ===================== الدخول كمستخدم =====================
create or replace function pg_temp.imp(p text) returns void language plpgsql as $$
begin perform set_config('request.headers', case when p is null then '' else json_build_object('x-impersonation-session', p)::text end, false); end $$;
-- غير الأدمن لا يبدأ، ولا دخول كأدمن أو كنفسه
select pg_temp.login('00000000-0000-0000-0000-000000000004');
select pg_temp.expect_error($q$select public.start_impersonation('00000000-0000-0000-0000-000000000003')$q$, 'FORBIDDEN');
select pg_temp.login('00000000-0000-0000-0000-000000000001');
select pg_temp.expect_error($q$select public.start_impersonation('00000000-0000-0000-0000-000000000001')$q$, 'IMPERSONATE_FORBIDDEN');
reset role;
insert into auth.users values ('00000000-0000-0000-0000-000000000005','admin2@shops.local');
insert into public.profiles (id, username, full_name, role) values ('00000000-0000-0000-0000-000000000005','admin2','أدمن ثاني','admin');
set role authenticated;
select pg_temp.expect_error($q$select public.start_impersonation('00000000-0000-0000-0000-000000000005')$q$, 'IMPERSONATE_FORBIDDEN');
-- الأدمن يدخل ككاشير سومر (محل 1 فقط، تعديل)
select set_config('test.sid', public.start_impersonation('00000000-0000-0000-0000-000000000003') ->> 'session_id', false);
select pg_temp.imp(current_setting('test.sid'));
do $$ begin
  assert public.app_uid() = '00000000-0000-0000-0000-000000000003', 'acts as target';
  assert public.acting_admin() = '00000000-0000-0000-0000-000000000001', 'acting admin';
  assert not public.is_admin() and not public.is_reviewer(), 'no admin rights';
  assert public.can_edit_shop(1) and not public.can_view_shop(2), 'target shops only';
  assert (select count(*) from public.shops) = 1, 'sees target shops only';
  assert (select count(*) from public.profiles where id <> '00000000-0000-0000-0000-000000000001') = 1, 'sees target profile only';
end $$;
select pg_temp.expect_error($q$select public.save_revenue(p_shop_id => 3, p_date => '2025-12-10', p_sales => 5)$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select public.review_revenue((select id from public.revenues where shop_id = 1 limit 1), true)$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select public.start_impersonation('00000000-0000-0000-0000-000000000002')$q$, 'IMPERSONATION_ACTIVE');
select pg_temp.expect_error($q$select public.restore_revenue(gen_random_uuid())$q$, 'FORBIDDEN');
select public.save_revenue(p_shop_id => 1, p_date => '2025-12-10', p_sales => 7000);
do $$ begin
  assert (select status || '|' || created_by || '|' || acted_by from public.revenues where shop_id = 1 and rev_date = '2025-12-10')
    = 'pending|00000000-0000-0000-0000-000000000003|00000000-0000-0000-0000-000000000001', 'saved as target, acted_by admin';
end $$;
-- نفس رقم الجلسة لا يفيد أي حساب آخر، ورقم عشوائي/تالف مرفوض
select pg_temp.login('00000000-0000-0000-0000-000000000005');
select pg_temp.expect_error($q$select public.app_uid()$q$, 'IMPERSONATION_EXPIRED');
select pg_temp.expect_error($q$select count(*) from public.revenues$q$, 'IMPERSONATION_EXPIRED');
select pg_temp.login('00000000-0000-0000-0000-000000000001');
select pg_temp.imp('not-a-uuid');
select pg_temp.expect_error($q$select count(*) from public.revenues$q$, 'IMPERSONATION_EXPIRED');
select pg_temp.imp(gen_random_uuid()::text);
select pg_temp.expect_error($q$select count(*) from public.revenues$q$, 'IMPERSONATION_EXPIRED');
-- النشاط يمدد، والخمول 30 دقيقة ينهي الجلسة (بلا رجوع صامت لصلاحيات الأدمن)
select pg_temp.imp(current_setting('test.sid'));
do $$ begin assert public.touch_impersonation(current_setting('test.sid')::uuid), 'touch ok'; end $$;
reset role;
update public.impersonation_sessions set last_activity_at = now() - interval '31 minutes' where id = current_setting('test.sid')::uuid;
set role authenticated;
select pg_temp.expect_error($q$select count(*) from public.revenues$q$, 'IMPERSONATION_EXPIRED');
do $$ begin assert not public.touch_impersonation(current_setting('test.sid')::uuid), 'touch expired'; end $$;
select public.stop_impersonation(current_setting('test.sid')::uuid, 'manual');
select pg_temp.imp(null);
do $$ begin
  assert (select end_reason from public.impersonation_sessions where id = current_setting('test.sid')::uuid) = 'idle', 'ended idle';
  assert public.app_uid() = '00000000-0000-0000-0000-000000000001' and public.is_admin(), 'back to admin';
  assert (select count(*) from public.audit_log where record_id = current_setting('test.sid') and action in ('IMPERSONATE_START', 'IMPERSONATE_END')) = 2, 'start/end logged';
  assert exists (select 1 from public.audit_log where table_name = 'revenues' and action = 'INSERT'
                 and user_id = '00000000-0000-0000-0000-000000000003' and acted_by = '00000000-0000-0000-0000-000000000001'
                 and acted_by_name = 'الوالد' and user_name = 'كاشير سومر'), 'audit on behalf';
end $$;
-- جلسة كمالك: يعتمد باسمه، وتعطيل الأدمن ينهيها فوراً، والرجوع اليدوي يُسجَّل
select set_config('test.sid', public.start_impersonation('00000000-0000-0000-0000-000000000004') ->> 'session_id', false);
select pg_temp.imp(current_setting('test.sid'));
select public.review_revenue((select id from public.revenues where shop_id = 1 and rev_date = '2025-12-10'), true);
do $$ begin assert (select reviewed_by from public.revenues where shop_id = 1 and rev_date = '2025-12-10') = '00000000-0000-0000-0000-000000000004', 'reviewed as owner'; end $$;
select public.stop_impersonation(current_setting('test.sid')::uuid, 'logout');
select pg_temp.expect_error($q$select count(*) from public.revenues$q$, 'IMPERSONATION_EXPIRED');
select pg_temp.imp(null);
do $$ begin assert (select end_reason from public.impersonation_sessions where id = current_setting('test.sid')::uuid) = 'logout', 'ended logout'; end $$;
select set_config('test.sid', public.start_impersonation('00000000-0000-0000-0000-000000000003') ->> 'session_id', false);
reset role;
update public.profiles set active = false where id = '00000000-0000-0000-0000-000000000003';
set role authenticated;
select pg_temp.imp(current_setting('test.sid'));
select pg_temp.expect_error($q$select public.app_uid()$q$, 'IMPERSONATION_EXPIRED');
select pg_temp.imp(null);
reset role;
update public.profiles set active = true where id = '00000000-0000-0000-0000-000000000003';
reset role;
\echo ALL TESTS PASSED

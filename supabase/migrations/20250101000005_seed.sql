-- =====================================================================
-- البيانات الأولية: المحلات الخمسة
-- سومر كنج واللفات شريكان في المصاريف المشتركة
-- =====================================================================
insert into public.shops (id, name, sort_order) values
  (1, 'مطعم سومر كنج', 1),
  (2, 'مطعم اللفات', 2),
  (3, 'مطعم الذهبي', 3),
  (4, 'مطعم لحم بعجين', 4),
  (5, 'الفرن', 5)
on conflict (id) do update set name = excluded.name, sort_order = excluded.sort_order;

update public.shops set share_partner_id = 2 where id = 1;
update public.shops set share_partner_id = 1 where id = 2;

-- مزامنة عدّاد الهوية بعد إدخال معرفات صريحة
select setval(pg_get_serial_sequence('public.shops', 'id'), (select max(id) from public.shops));

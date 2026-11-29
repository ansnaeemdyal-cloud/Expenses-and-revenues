-- =====================================================================
-- تصفير البيانات المالية (للتخلص من بيانات التجربة) — يُشغَّل يدوياً من SQL Editor فقط
--
-- يحذف نهائياً (لا يمكن الاسترجاع):
--   • كل الإيرادات وتفاصيل مواد ملفات Excel
--   • كل المصاريف والمشتريات (النقد والآجل)
--   • كل الموردين وتسديداتهم
--   • سجل التعديلات
--   • الرصيد الافتتاحي لكل المحلات (يرجع 0)
-- يُبقي كما هو:
--   • المحلات الخمسة
--   • كل الحسابات وأدوارها وصلاحياتها وإعداداتها
--   • إعدادات تحديث التطبيق وملفات الـ APK
-- =====================================================================
begin;

-- أولاً: الرصيد الافتتاحي (قبل تفريغ سجل التعديلات حتى لا يبقى أثر له)
update public.shops set opening_debit = 0, opening_credit = 0, opening_date = null;

-- ثانياً: البيانات المالية وسجل التعديلات (TRUNCATE لا يُشغّل Triggers السجل)
truncate table
  public.revenue_items,
  public.revenues,
  public.supplier_payments,
  public.expenses,
  public.suppliers,
  public.audit_log
restart identity;

commit;

-- للتأكد: كل الأعداد يجب أن تكون 0، والمحلات 5
select
  (select count(*) from public.revenues)          as revenues,
  (select count(*) from public.expenses)          as expenses,
  (select count(*) from public.suppliers)         as suppliers,
  (select count(*) from public.supplier_payments) as payments,
  (select count(*) from public.audit_log)         as audit_log,
  (select count(*) from public.shops)             as shops,
  (select count(*) from public.profiles)          as accounts;

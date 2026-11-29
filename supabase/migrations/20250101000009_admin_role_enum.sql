-- دور "أدمن" (admin): كل الصلاحيات وإدارة النظام.
-- في ملف مستقل لأن Postgres لا يسمح باستخدام قيمة enum جديدة في نفس المعاملة التي أُضيفت فيها.
alter type public.app_role add value if not exists 'admin' before 'owner';

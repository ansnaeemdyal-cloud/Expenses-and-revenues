/** admin: كل الصلاحيات وإدارة النظام — owner (المالك): يرى ويعدّل بيانات كل المحلات بدون إدارة النظام */
export type Role = 'admin' | 'owner' | 'supervisor' | 'shop_user';
export type Theme = 'gold' | 'royal' | 'night' | 'emerald' | 'light';
export type FontSize = 'sm' | 'md' | 'lg';
export type RevenueSource = 'manual' | 'excel';
export type ExpenseKind = 'quick' | 'purchase';
export type PaymentMethod = 'cash' | 'credit';
/** حالة إيراد اليوم: بانتظار الاعتماد، معتمد، مرفوض، مُرحَّل (مقفل) */
export type RevenueStatus = 'pending' | 'approved' | 'rejected' | 'posted';
/** إضافة في تسليم اليوم: زيادة (وارد) أو نقص/عجز (مصروف) */
export type ExtraKind = 'income' | 'deficit';

export interface DeliveryApp {
  id: number;
  name: string;
  sort_order: number;
  active: boolean;
}

export interface Shop {
  id: number;
  name: string;
  sort_order: number;
  share_partner_id: number | null;
  active: boolean;
  /** رصيد افتتاحي: مدين (ما للمحل) ودائن (ما على المحل) */
  opening_debit: number;
  opening_credit: number;
  opening_date: string | null;
}

export interface Profile {
  id: string;
  username: string;
  /** الرقم الموحّد 964XXXXXXXXXX */
  phone: string | null;
  full_name: string;
  role: Role;
  can_view_total: boolean;
  active: boolean;
}

export interface ShopAccess {
  shop_id: number;
  can_edit: boolean;
}

export interface UserSettings {
  theme: Theme;
  font_size: FontSize;
  idle_minutes: number;
}

export interface Revenue {
  id: string;
  shop_id: number;
  rev_date: string;
  /** إجمالي الإيرادات = المبيعات + الوارد + الزيادة */
  total: number;
  /** المبيعات (من ملف الكاشير أو يدوياً) */
  sales: number;
  /** منه التطبيقات (تطبيقات التوصيل) */
  delivery: number;
  /** آجل — أُلغي من الشاشات، يبقى للبيانات القديمة */
  credit: number;
  cash: number;
  wages: number;
  day_expenses: number;
  /** نقص في الصندوق (يُسجَّل مصروفاً) */
  shortage: number;
  /** زيادة في الصندوق (تُسجَّل وارداً) */
  surplus: number;
  /** النقد الموجود فعلاً (الجرد)، إن أُدخل */
  cash_counted: number | null;
  /** مجموع إضافات "زيادة" (وارد) */
  extra_income: number;
  extra_income_note: string | null;
  /** مجموع إضافات "نقص (عجز)" (مصروف) */
  deficit: number;
  /** تفصيل التطبيقات (عند تحميل إيراد واحد) */
  revenue_apps?: { app_id: number; amount: number }[];
  /** الإضافات (عند تحميل إيراد واحد) */
  revenue_extras?: { kind: ExtraKind; amount: number; note: string | null; sort_order: number }[];
  note: string | null;
  status: RevenueStatus;
  /** سبب الرفض أو ملاحظة المراجع */
  review_note: string | null;
  reviewed_at: string | null;
  posted_at: string | null;
  /** اسم المحل (في شاشة الاعتماد) */
  shop?: { name: string } | null;
  source: RevenueSource;
  excel_grand_total: number | null;
  excel_file_name: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Expense {
  id: string;
  shop_id: number;
  exp_date: string;
  kind: ExpenseKind;
  name: string;
  quantity: number | null;
  unit: string | null;
  amount: number;
  note: string | null;
  shared_group_id: string | null;
  shared_origin: boolean;
  payment_method: PaymentMethod;
  supplier_id: string | null;
  supplier?: { name: string } | null;
  /** مصروف ناتج تلقائياً من تسليم اليوم (أجور العمال، مصاريف اليوم، النقص) */
  revenue_id: string | null;
  auto_kind: 'wages' | 'day_expenses' | 'shortage' | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ShopSummaryRow {
  shop_id: number;
  shop_name: string;
  sort_order?: number;
  revenue: number;
  cash: number;
  delivery: number;
  credit: number;
  expenses: number;
  net: number;
  rev_days: number;
}

export interface DailyPoint {
  d: string;
  revenue: number;
  expenses: number;
  net: number;
}

export interface ShopReport {
  shop: { id: number; name: string };
  from: string;
  to: string;
  net: number;
  revenue: {
    total: number;
    cash: number;
    delivery: number;
    credit: number;
    days: number;
    excel_days: number;
    sales: number;
    extra_income: number;
    surplus: number;
  };
  expenses: {
    total: number;
    quick: number;
    purchase: number;
    shared: number;
    count: number;
    credit: number;
    wages: number;
    day_expenses: number;
    shortage: number;
    deficit: number;
  };
  /** تفصيل التطبيقات خلال الفترة */
  apps: { name: string; amount: number }[];
  balance: ShopBalance;
  /** المتبقي للموردين حالياً (كل الفترات) */
  payables: number;
  /** تسديدات الموردين خلال الفترة (ليست مصروفاً) */
  supplier_payments: number;
  top_expenses: { name: string; kind: ExpenseKind; amount: number; count: number }[];
  daily: DailyPoint[];
  categories: { category: string; qty: number; amount: number; items: number }[];
  items: { category: string; item: string; qty: number; amount: number }[];
}

export interface ShopBalance {
  opening_debit: number;
  opening_credit: number;
  opening_date: string | null;
  opening_net: number;
  carried_net: number;
  period_net: number;
  effective_from: string | null;
  clamped: boolean;
  before_opening: boolean;
  closing: number | null;
}

export interface OverallReport {
  from: string;
  to: string;
  totals: {
    revenue: number;
    cash: number;
    delivery: number;
    credit: number;
    expenses: number;
    net: number;
    shops: number;
    payables: number;
  };
  shops: (ShopSummaryRow & { payables: number })[];
  /** الحركة اليومية لكل محل على حدة */
  daily_by_shop: { shop_id: number; shop_name: string; daily: DailyPoint[] }[];
  daily: DailyPoint[];
}

export interface ManagedUser extends Profile {
  last_sign_in_at: string | null;
  created_at: string;
  shops: ShopAccess[];
}

export interface AuditEntry {
  id: number;
  at: string;
  user_id: string | null;
  user_name: string | null;
  /** الأدمن المنفِّذ أثناء "الدخول كمستخدم" */
  acted_by: string | null;
  acted_by_name: string | null;
  table_name: string;
  record_id: string | null;
  action: 'INSERT' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'ADMIN' | 'IMPERSONATE_START' | 'IMPERSONATE_END';
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export interface Suggestions {
  quick: string[];
  purchase: { name: string; unit: string | null }[];
  units: string[];
}

export interface Supplier {
  id: string;
  shop_id: number;
  name: string;
}

export interface SupplierBalance {
  supplier_id: string;
  name: string;
  purchases: number;
  payments: number;
  balance: number;
  last_date: string | null;
}

export interface StatementRow {
  type: 'purchase' | 'payment';
  id: string;
  d: string;
  created_at: string;
  description: string;
  quantity: number | null;
  unit: string | null;
  note: string | null;
  debit: number;
  credit: number;
  shared: boolean;
}

export interface SupplierStatement {
  supplier: { id: string; name: string; shop_id: number; shop_name: string };
  rows: StatementRow[];
  purchases: number;
  payments: number;
  balance: number;
}

export interface SupplierPayment {
  id: string;
  shop_id: number;
  supplier_id: string;
  pay_date: string;
  amount: number;
  note: string | null;
  deleted_at: string | null;
  supplier?: { name: string } | null;
}

export interface AppConfig {
  latest_version_code: number;
  latest_version_name: string | null;
  min_version_code: number;
  apk_url: string | null;
  apk_path: string | null;
  release_notes: string | null;
  updated_at: string;
}

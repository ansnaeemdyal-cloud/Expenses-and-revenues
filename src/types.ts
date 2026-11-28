export type Role = 'owner' | 'supervisor' | 'shop_user';
export type Theme = 'gold' | 'royal' | 'night' | 'emerald' | 'light';
export type FontSize = 'sm' | 'md' | 'lg';
export type RevenueSource = 'manual' | 'excel';
export type ExpenseKind = 'quick' | 'purchase';

export interface Shop {
  id: number;
  name: string;
  sort_order: number;
  share_partner_id: number | null;
  active: boolean;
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
  total: number;
  delivery: number;
  credit: number;
  cash: number;
  note: string | null;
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
  revenue: { total: number; cash: number; delivery: number; credit: number; days: number; excel_days: number };
  expenses: { total: number; quick: number; purchase: number; shared: number; count: number };
  top_expenses: { name: string; kind: ExpenseKind; amount: number; count: number }[];
  daily: DailyPoint[];
  categories: { category: string; qty: number; amount: number; items: number }[];
  items: { category: string; item: string; qty: number; amount: number }[];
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
  };
  shops: ShopSummaryRow[];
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
  table_name: string;
  record_id: string | null;
  action: 'INSERT' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'ADMIN';
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export interface Suggestions {
  quick: string[];
  purchase: { name: string; unit: string | null }[];
  units: string[];
}

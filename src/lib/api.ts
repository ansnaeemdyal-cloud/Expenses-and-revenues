import { supabase } from './supabase';
import { functionErrorMessage } from './errors';
import type {
  AuditEntry,
  Expense,
  ExpenseKind,
  ManagedUser,
  OverallReport,
  Revenue,
  RevenueSource,
  ShopAccess,
  ShopReport,
  ShopSummaryRow,
  Suggestions,
  Role,
} from '../types';

function check<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data as T;
}

// ---------------- الإيرادات ----------------
export async function listRevenues(shopId: number, from: string, to: string): Promise<Revenue[]> {
  return check(
    await supabase
      .from('revenues')
      .select('*')
      .eq('shop_id', shopId)
      .is('deleted_at', null)
      .gte('rev_date', from)
      .lte('rev_date', to)
      .order('rev_date', { ascending: false }),
  ) as Revenue[];
}

export async function getRevenue(id: string): Promise<Revenue | null> {
  return check(await supabase.from('revenues').select('*').eq('id', id).is('deleted_at', null).maybeSingle()) as Revenue | null;
}

export async function getRevenueItemCount(revenueId: string): Promise<number> {
  const { count, error } = await supabase
    .from('revenue_items')
    .select('id', { count: 'exact', head: true })
    .eq('revenue_id', revenueId);
  if (error) throw error;
  return count ?? 0;
}

export interface SaveRevenueParams {
  id?: string | null;
  shopId: number;
  date: string;
  total: number;
  delivery: number;
  credit: number;
  note?: string | null;
  source: RevenueSource;
  excelGrandTotal?: number | null;
  excelFileName?: string | null;
  items?: { category: string; item: string; qty: number; amount: number }[] | null;
  replace?: boolean;
}

export async function saveRevenue(p: SaveRevenueParams): Promise<string> {
  return check(
    await supabase.rpc('save_revenue', {
      p_shop_id: p.shopId,
      p_date: p.date,
      p_total: p.total,
      p_delivery: p.delivery,
      p_credit: p.credit,
      p_note: p.note ?? null,
      p_source: p.source,
      p_excel_grand_total: p.excelGrandTotal ?? null,
      p_excel_file_name: p.excelFileName ?? null,
      p_items: p.items ?? null,
      p_replace: p.replace ?? false,
      p_id: p.id ?? null,
    }),
  ) as string;
}

export async function deleteRevenue(id: string): Promise<void> {
  check(await supabase.rpc('soft_delete_revenue', { p_id: id }));
}

export async function restoreRevenue(id: string): Promise<void> {
  check(await supabase.rpc('restore_revenue', { p_id: id }));
}

// ---------------- المصاريف ----------------
export async function listExpenses(shopId: number, from: string, to: string): Promise<Expense[]> {
  return check(
    await supabase
      .from('expenses')
      .select('*')
      .eq('shop_id', shopId)
      .is('deleted_at', null)
      .gte('exp_date', from)
      .lte('exp_date', to)
      .order('exp_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ) as Expense[];
}

export async function getExpense(id: string): Promise<Expense | null> {
  return check(await supabase.from('expenses').select('*').eq('id', id).is('deleted_at', null).maybeSingle()) as Expense | null;
}

export interface SaveExpenseParams {
  id?: string | null;
  shopId: number;
  date: string;
  kind: ExpenseKind;
  name: string;
  quantity: number | null;
  unit: string | null;
  amount: number;
  note: string | null;
  shared: boolean;
}

export async function saveExpense(p: SaveExpenseParams): Promise<string> {
  return check(
    await supabase.rpc('save_expense', {
      p_id: p.id ?? null,
      p_shop_id: p.shopId,
      p_date: p.date,
      p_kind: p.kind,
      p_name: p.name,
      p_quantity: p.quantity,
      p_unit: p.unit,
      p_amount: p.amount,
      p_note: p.note,
      p_shared: p.shared,
    }),
  ) as string;
}

export async function deleteExpense(id: string): Promise<void> {
  check(await supabase.rpc('delete_expense', { p_id: id }));
}

export async function restoreExpense(id: string): Promise<void> {
  check(await supabase.rpc('restore_expense', { p_id: id }));
}

export async function getSuggestions(): Promise<Suggestions> {
  return check(await supabase.rpc('expense_suggestions')) as Suggestions;
}

// ---------------- التقارير ----------------
export async function shopsSummary(from: string, to: string): Promise<ShopSummaryRow[]> {
  return check(await supabase.rpc('shops_summary', { p_from: from, p_to: to })) as ShopSummaryRow[];
}

export async function reportShop(shopId: number, from: string, to: string): Promise<ShopReport> {
  return check(await supabase.rpc('report_shop', { p_shop_id: shopId, p_from: from, p_to: to })) as ShopReport;
}

export async function reportOverall(from: string, to: string): Promise<OverallReport> {
  return check(await supabase.rpc('report_overall', { p_from: from, p_to: to })) as OverallReport;
}

// ---------------- سلة المحذوفات (المالك) ----------------
export async function listDeleted(): Promise<{ revenues: Revenue[]; expenses: Expense[] }> {
  const [r, e] = await Promise.all([
    supabase.from('revenues').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).limit(200),
    supabase.from('expenses').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).limit(300),
  ]);
  return { revenues: check(r) as Revenue[], expenses: check(e) as Expense[] };
}

// ---------------- سجل التعديلات (المالك) ----------------
export interface AuditFilter {
  table?: string;
  action?: string;
  userId?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

export async function listAudit(f: AuditFilter): Promise<{ rows: AuditEntry[]; total: number }> {
  let q = supabase.from('audit_log').select('*', { count: 'exact' }).order('at', { ascending: false });
  if (f.table) q = q.eq('table_name', f.table);
  if (f.action) q = q.eq('action', f.action);
  if (f.userId) q = q.eq('user_id', f.userId);
  if (f.from) q = q.gte('at', `${f.from}T00:00:00`);
  if (f.to) q = q.lte('at', `${f.to}T23:59:59.999`);
  const start = f.page * f.pageSize;
  const { data, error, count } = await q.range(start, start + f.pageSize - 1);
  if (error) throw error;
  return { rows: (data ?? []) as AuditEntry[], total: count ?? 0 };
}

// ---------------- إدارة المستخدمين (Edge Function) ----------------
async function adminCall<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin-users', { body });
  if (error) throw new Error(await functionErrorMessage(error));
  if (data?.error) throw new Error(data.error);
  return data as T;
}

export async function listUsers(): Promise<ManagedUser[]> {
  return (await adminCall<{ users: ManagedUser[] }>({ action: 'list' })).users;
}

export interface UserPayload {
  full_name: string;
  role: Role;
  can_view_total: boolean;
  shops: ShopAccess[];
  active?: boolean;
}

export async function createUser(p: UserPayload & { phone: string; password: string }) {
  return adminCall<{ id: string; phone: string }>({ action: 'create', ...p });
}

export async function updateUser(userId: string, p: UserPayload & { phone?: string }) {
  return adminCall<{ ok: true }>({ action: 'update', user_id: userId, ...p });
}

export async function setUserPassword(userId: string, password: string) {
  return adminCall<{ ok: true }>({ action: 'set_password', user_id: userId, password });
}

export async function deleteUser(userId: string) {
  return adminCall<{ ok: true }>({ action: 'delete', user_id: userId });
}

/** المبلغ والكمية الكليّان لمصروف (مجموع الطرفين إن كان مشتركاً) */
export async function getExpenseGroupTotal(id: string): Promise<{ amount: number; quantity: number | null; shared: boolean }> {
  return check(await supabase.rpc('expense_group_total', { p_id: id })) as { amount: number; quantity: number | null; shared: boolean };
}

/** المحل الشريك للمصاريف المشتركة (الاسم فقط) */
export async function getShopPartner(shopId: number): Promise<{ id: number; name: string } | null> {
  return check(await supabase.rpc('shop_partner', { p_shop_id: shopId })) as { id: number; name: string } | null;
}

import { supabase } from './supabase';
import { functionErrorMessage } from './errors';
import type {
  AppConfig,
  DeliveryApp,
  ExtraKind,
  AuditEntry,
  Expense,
  PaymentMethod,
  Supplier,
  SupplierBalance,
  SupplierPayment,
  SupplierStatement,
  ExpenseKind,
  ManagedUser,
  OverallReport,
  Revenue,
  RevenueSource,
  RevenueStatus,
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
  return check(
    await supabase
      .from('revenues')
      .select('*, revenue_apps(app_id, amount), revenue_extras(kind, amount, note, sort_order)')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle(),
  ) as Revenue | null;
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
  /** المبيعات */
  sales: number;
  /** التطبيقات بالتفصيل (المجموع = منه التطبيقات) */
  apps: { app_id: number; amount: number }[];
  wages: number;
  dayExpenses: number;
  shortage: number;
  surplus: number;
  /** النقد الموجود (الجرد): إن أُرسل يحسب الخادم النقص/الزيادة منه */
  cashCounted: number | null;
  /** إضافات: زيادة (وارد) أو نقص/عجز (مصروف)، لكل واحدة ملاحظتها */
  extras: { kind: ExtraKind; amount: number; note: string | null }[];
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
      p_sales: p.sales,
      p_apps: p.apps.filter((a) => a.amount > 0),
      p_wages: p.wages,
      p_day_expenses: p.dayExpenses,
      p_shortage: p.shortage,
      p_surplus: p.surplus,
      p_cash_counted: p.cashCounted,
      p_extras: p.extras.filter((x) => x.amount > 0),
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
      .select('*, supplier:suppliers(name)')
      .eq('shop_id', shopId)
      .is('deleted_at', null)
      .gte('exp_date', from)
      .lte('exp_date', to)
      .order('exp_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ) as Expense[];
}

export async function getExpense(id: string): Promise<Expense | null> {
  return check(
    await supabase.from('expenses').select('*, supplier:suppliers(name)').eq('id', id).is('deleted_at', null).maybeSingle(),
  ) as Expense | null;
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
  paymentMethod: PaymentMethod;
  supplierName: string | null;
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
      p_payment_method: p.paymentMethod,
      p_supplier_name: p.paymentMethod === 'credit' ? p.supplierName : null,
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
export async function listDeleted(): Promise<{ revenues: Revenue[]; expenses: Expense[]; payments: SupplierPayment[] }> {
  const [r, e, p] = await Promise.all([
    supabase.from('revenues').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).limit(200),
    supabase.from('expenses').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).limit(300),
    supabase
      .from('supplier_payments')
      .select('*, supplier:suppliers(name)')
      .not('deleted_at', 'is', null)
      .order('deleted_at', { ascending: false })
      .limit(200),
  ]);
  return { revenues: check(r) as Revenue[], expenses: check(e) as Expense[], payments: check(p) as SupplierPayment[] };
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
  // تسجيل نهاية جلسات "الدخول كمستخدم" التي انتهت بالخمول دون إغلاق (إغلاق التطبيق مثلاً)
  if (f.page === 0) await supabase.rpc('close_expired_impersonations').then(() => undefined, () => undefined);
  let q = supabase.from('audit_log').select('*', { count: 'exact' }).order('at', { ascending: false });
  if (f.table) q = q.eq('table_name', f.table);
  if (f.action) q = q.eq('action', f.action);
  if (f.userId) q = q.or(`user_id.eq.${f.userId},acted_by.eq.${f.userId}`);
  if (f.from) q = q.gte('at', `${f.from}T00:00:00`);
  if (f.to) q = q.lte('at', `${f.to}T23:59:59.999`);
  const start = f.page * f.pageSize;
  const { data, error, count } = await q.range(start, start + f.pageSize - 1);
  if (error) throw error;
  return { rows: (data ?? []) as AuditEntry[], total: count ?? 0 };
}

// ---------------- الدخول كمستخدم ----------------
export interface ImpersonationStart {
  session_id: string;
  target_id: string;
  target_name: string;
  target_role: Role;
  started_at: string;
}

export async function startImpersonationRpc(targetId: string): Promise<ImpersonationStart> {
  const { data, error } = await supabase.rpc('start_impersonation', { p_target: targetId });
  if (error) throw error;
  return data as ImpersonationStart;
}

export async function touchImpersonationRpc(sessionId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('touch_impersonation', { p_session: sessionId });
  if (error) throw error;
  return Boolean(data);
}

export async function stopImpersonationRpc(sessionId: string, reason: 'manual' | 'logout' | 'idle'): Promise<void> {
  const { error } = await supabase.rpc('stop_impersonation', { p_session: sessionId, p_reason: reason });
  if (error) throw error;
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

// ---------------- الموردون والذمم ----------------
export async function listSuppliers(shopId: number): Promise<Supplier[]> {
  return check(await supabase.from('suppliers').select('id, shop_id, name').eq('shop_id', shopId).order('name')) as Supplier[];
}

export async function supplierBalances(shopId: number): Promise<SupplierBalance[]> {
  return check(await supabase.rpc('supplier_balances', { p_shop_id: shopId })) as SupplierBalance[];
}

export async function supplierStatement(supplierId: string): Promise<SupplierStatement> {
  return check(await supabase.rpc('supplier_statement', { p_supplier_id: supplierId })) as SupplierStatement;
}

export async function saveSupplierPayment(p: { id?: string | null; supplierId: string; date: string; amount: number; note: string | null }) {
  return check(
    await supabase.rpc('save_supplier_payment', {
      p_id: p.id ?? null,
      p_supplier_id: p.supplierId,
      p_date: p.date,
      p_amount: p.amount,
      p_note: p.note,
    }),
  ) as string;
}

export async function deleteSupplierPayment(id: string): Promise<void> {
  check(await supabase.rpc('delete_supplier_payment', { p_id: id }));
}

export async function restoreSupplierPayment(id: string): Promise<void> {
  check(await supabase.rpc('restore_supplier_payment', { p_id: id }));
}

// ---------------- الرصيد الافتتاحي (المالك) ----------------
export async function updateShopOpening(shopId: number, v: { opening_debit: number; opening_credit: number; opening_date: string | null }) {
  const { data, error } = await supabase.from('shops').update(v).eq('id', shopId).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('FORBIDDEN');
}

// ---------------- تحديث التطبيق ----------------
export async function getAppConfig(): Promise<AppConfig | null> {
  return check(await supabase.from('app_config').select('*').eq('id', 1).maybeSingle()) as AppConfig | null;
}

export async function updateAppConfig(patch: Partial<Omit<AppConfig, 'updated_at'>>) {
  const { data, error } = await supabase.from('app_config').update(patch).eq('id', 1).select('*');
  if (error) throw error;
  if (!data?.length) throw new Error('FORBIDDEN');
  return data[0] as AppConfig;
}

/** رفع ملف APK إلى bucket التخزين العام "apk" (المالك فقط) ويُرجع الرابط العام */
export async function uploadApk(file: File, path: string): Promise<string> {
  const { error } = await supabase.storage.from('apk').upload(path, file, {
    contentType: 'application/vnd.android.package-archive',
    upsert: true,
    cacheControl: '3600',
  });
  if (error) throw error;
  return supabase.storage.from('apk').getPublicUrl(path).data.publicUrl;
}

// ---------------- تطبيقات التوصيل ----------------
export async function listDeliveryApps(): Promise<DeliveryApp[]> {
  return check(await supabase.from('delivery_apps').select('id, name, sort_order, active').order('sort_order').order('id')) as DeliveryApp[];
}

export async function addDeliveryApp(name: string, sortOrder: number): Promise<void> {
  check(await supabase.from('delivery_apps').insert({ name: name.trim(), sort_order: sortOrder }));
}

export async function updateDeliveryApp(id: number, patch: Partial<Pick<DeliveryApp, 'name' | 'active' | 'sort_order'>>): Promise<void> {
  const { data, error } = await supabase.from('delivery_apps').update(patch).eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('FORBIDDEN');
}

// ---------------- الاعتماد والترحيل ----------------
export async function listRevenuesByStatus(statuses: RevenueStatus[], limit = 300): Promise<Revenue[]> {
  return check(
    await supabase
      .from('revenues')
      .select('*, shop:shops(name)')
      .in('status', statuses)
      .is('deleted_at', null)
      .order('rev_date', { ascending: false })
      .limit(limit),
  ) as Revenue[];
}

export async function countPendingRevenues(): Promise<number> {
  const { count, error } = await supabase
    .from('revenues')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending')
    .is('deleted_at', null);
  if (error) throw error;
  return count ?? 0;
}

export async function reviewRevenue(id: string, approve: boolean, note?: string | null): Promise<void> {
  check(await supabase.rpc('review_revenue', { p_id: id, p_approve: approve, p_note: note ?? null }));
}

export async function postRevenues(ids: string[]): Promise<number> {
  return check(await supabase.rpc('post_revenues', { p_ids: ids })) as number;
}

export async function unpostRevenue(id: string): Promise<void> {
  check(await supabase.rpc('unpost_revenue', { p_id: id }));
}

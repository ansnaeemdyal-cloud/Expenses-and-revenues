import type { Revenue, RevenueStatus } from '../types';

export const STATUS_LABELS: Record<RevenueStatus, string> = {
  pending: 'بانتظار الاعتماد',
  approved: 'معتمد',
  rejected: 'مرفوض',
  posted: 'مُرحَّل 🔒',
};

/**
 * من يعدّل أو يحذف إيراد اليوم (نفس قواعد قاعدة البيانات):
 *  مُرحَّل => الأدمن فقط | معتمد => المالك أو الأدمن | بانتظار/مرفوض => من يملك تعديل المحل
 */
export function canModifyRevenue(
  r: Pick<Revenue, 'status' | 'shop_id'>,
  auth: { isAdmin: boolean; seesAllShops: boolean; canEditShop: (id: number) => boolean },
): boolean {
  if (r.status === 'posted') return auth.isAdmin;
  if (r.status === 'approved') return auth.seesAllShops;
  return auth.canEditShop(r.shop_id);
}

/** سبب عدم السماح بالتعديل (للعرض) */
export function lockReason(status: RevenueStatus): string {
  return status === 'posted' ? 'هذا اليوم مُرحَّل — التعديل للأدمن فقط' : 'هذا اليوم معتمد — التعديل للمالك أو الأدمن';
}

import type { OverallReport, ShopReport } from '../types';
import { formatDate } from './dates';
import { formatIQD, formatNet } from './format';

/** ملخص نصي للواتساب */
export function shopSummaryText(r: ShopReport): string {
  return [
    `📊 *إجمالي حسابات المطاعم*`,
    `🏪 ${r.shop.name}`,
    `📅 ${formatDate(r.from)} — ${formatDate(r.to)}`,
    ``,
    `💰 الإيرادات: ${formatIQD(r.revenue.total)}`,
    `   • نقد: ${formatIQD(r.revenue.cash)}`,
    `   • توصيل: ${formatIQD(r.revenue.delivery)}`,
    `   • آجل: ${formatIQD(r.revenue.credit)}`,
    `🧾 المصاريف: ${formatIQD(r.expenses.total)}`,
    ``,
    `${r.net >= 0 ? '✅ صافي الربح' : '🔻 صافي الخسارة'}: ${formatNet(r.net)}`,
  ].join('\n');
}

export function overallSummaryText(r: OverallReport): string {
  return [
    `📊 *إجمالي حسابات المطاعم — التقرير الإجمالي*`,
    `📅 ${formatDate(r.from)} — ${formatDate(r.to)}`,
    ``,
    ...r.shops.map((s, i) => `${i + 1}. ${s.shop_name}: ${formatNet(s.net)}`),
    ``,
    `💰 مجموع الإيرادات: ${formatIQD(r.totals.revenue)}`,
    `🧾 مجموع المصاريف: ${formatIQD(r.totals.expenses)}`,
    `${r.totals.net >= 0 ? '✅ الخلاصة: ربح' : '🔻 الخلاصة: خسارة'} ${formatNet(r.totals.net)}`,
  ].join('\n');
}

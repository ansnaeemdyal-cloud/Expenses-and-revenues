import type { OverallReport, ShopReport, SupplierBalance, SupplierStatement } from '../types';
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
    `   • المبيعات: ${formatIQD(r.revenue.sales ?? r.revenue.total)}`,
    `   • منه التطبيقات: ${formatIQD(r.revenue.delivery)}`,
    ...(r.revenue.extra_income ? [`   • زيادة (وارد): ${formatIQD(r.revenue.extra_income)}`] : []),
    ...(r.revenue.surplus ? [`   • زيادة في الصندوق: ${formatIQD(r.revenue.surplus)}`] : []),
    `🧾 المصاريف: ${formatIQD(r.expenses.total)}`,
    ``,
    `${r.net >= 0 ? '✅ صافي الربح' : '🔻 صافي الخسارة'}: ${formatNet(r.net)}`,
    ...(r.payables ? [`📌 المتبقي للموردين: ${formatIQD(r.payables)}`] : []),
    ...(r.balance && r.balance.closing != null ? [`⚖️ الرصيد الختامي: ${formatNet(r.balance.closing)}`] : []),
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
    ...(r.totals.payables ? [`📌 مجموع الذمم للموردين: ${formatIQD(r.totals.payables)}`] : []),
  ].join('\n');
}

export function suppliersSummaryText(shopName: string, rows: SupplierBalance[]): string {
  const owed = rows.filter((r) => r.balance > 0);
  return [
    `📒 *الموردون والذمم — ${shopName}*`,
    ``,
    ...owed.map((r) => `• ${r.name}: ${formatIQD(r.balance)}`),
    ``,
    `📌 المجموع: ${formatIQD(owed.reduce((s, r) => s + r.balance, 0))}`,
  ].join('\n');
}

export function statementSummaryText(st: SupplierStatement): string {
  return [
    `📒 *كشف حساب: ${st.supplier.name}*`,
    `🏪 ${st.supplier.shop_name}`,
    ``,
    `🧾 المشتريات الآجلة: ${formatIQD(st.purchases)}`,
    `💵 التسديدات: ${formatIQD(st.payments)}`,
    `📌 المتبقي: ${formatIQD(st.balance)}`,
  ].join('\n');
}

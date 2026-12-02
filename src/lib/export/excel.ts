import type { OverallReport, ShopReport, StatementRow, SupplierBalance, SupplierStatement } from '../../types';
import { formatDate } from '../dates';
import { buildDailyRows } from '../daily';
import type { DailyPoint } from '../../types';

type Row = (string | number | null)[];

async function build(sheets: { name: string; rows: Row[]; widths?: number[] }[]): Promise<Blob> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    ws['!cols'] = (s.widths ?? []).map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function shopReportToExcel(r: ShopReport): Promise<Blob> {
  const period = `${formatDate(r.from)} - ${formatDate(r.to)}`;
  return build([
    {
      name: 'الملخص',
      widths: [28, 20],
      rows: [
        ['إجمالي حسابات المطاعم'],
        ['المحل', r.shop.name],
        ['الفترة', period],
        [],
        ['إجمالي الإيرادات', r.revenue.total],
        ['منه نقد', r.revenue.cash],
        ['المبيعات', r.revenue.sales ?? r.revenue.total],
        ['منه التطبيقات', r.revenue.delivery],
        ...(r.apps ?? []).map((a) => [`  • ${a.name}`, a.amount] as Row),
        ['زيادة (وارد)', r.revenue.extra_income ?? 0],
        ['زيادة في الصندوق', r.revenue.surplus ?? 0],
        ...(r.revenue.credit ? [['آجل (قديم)', r.revenue.credit] as Row] : []),
        ['أيام مسجلة', r.revenue.days],
        [],
        ['إجمالي المصاريف', r.expenses.total],
        ['أجور العمال', r.expenses.wages ?? 0],
        ['مصاريف اليوم', r.expenses.day_expenses ?? 0],
        ['نقص في الصندوق', r.expenses.shortage ?? 0],
        ['نقص (عجز)', r.expenses.deficit ?? 0],
        ['مصاريف سريعة', r.expenses.quick],
        ['مشتريات', r.expenses.purchase],
        ['منها مشتركة', r.expenses.shared],
        [],
        [r.net >= 0 ? 'صافي الربح' : 'صافي الخسارة', r.net],
        [],
        ['مشتريات آجلة في الفترة', r.expenses.credit ?? 0],
        ['تسديدات للموردين في الفترة (ليست مصروفاً)', r.supplier_payments ?? 0],
        ['المتبقي للموردين الآن', r.payables ?? 0],
        [],
        ['الرصيد الافتتاحي — مدين', r.balance?.opening_debit ?? 0],
        ['الرصيد الافتتاحي — دائن', r.balance?.opening_credit ?? 0],
        ['تاريخ الرصيد الافتتاحي', r.balance?.opening_date ?? 'من البداية'],
        ['صافي الرصيد الافتتاحي', r.balance?.opening_net ?? 0],
        ['الحركة قبل بداية الفترة', r.balance?.carried_net ?? 0],
        ['صافي الفترة (للرصيد)', r.balance?.period_net ?? 0],
        ['الرصيد الختامي (موجب = مدين لصالح المحل، سالب = دائن على المحل)', r.balance?.closing ?? ''],
      ],
    },
    { name: 'يومي', widths: [12, 14, 16, 16, 16], rows: dailyRows(r.daily) },
    {
      name: 'أعلى المصاريف',
      widths: [30, 12, 16, 10],
      rows: [
        ['البند', 'النوع', 'المبلغ', 'العدد'],
        ...r.top_expenses.map((e) => [e.name, e.kind === 'quick' ? 'سريع' : 'مشتريات', e.amount, e.count]),
      ],
    },
    {
      name: 'حسب القسم',
      widths: [24, 12, 16],
      rows: [['القسم', 'الكمية', 'المبلغ'], ...r.categories.map((c) => [c.category, Number(c.qty), c.amount])],
    },
    {
      name: 'حسب المادة',
      widths: [20, 30, 12, 16],
      rows: [['القسم', 'المادة', 'الكمية', 'المبلغ'], ...r.items.map((i) => [i.category, i.item, Number(i.qty), i.amount])],
    },
  ]);
}

export function overallReportToExcel(r: OverallReport): Promise<Blob> {
  const period = `${formatDate(r.from)} - ${formatDate(r.to)}`;
  return build([
    {
      name: 'الخلاصة',
      widths: [28, 20],
      rows: [
        ['إجمالي حسابات المطاعم — التقرير الإجمالي'],
        ['الفترة', period],
        [],
        ['مجموع الإيرادات', r.totals.revenue],
        ['منه نقد', r.totals.cash],
        ['منه التطبيقات', r.totals.delivery],
        ...(r.totals.credit ? [['آجل (قديم)', r.totals.credit] as Row] : []),
        ['مجموع المصاريف', r.totals.expenses],
        [r.totals.net >= 0 ? 'الخلاصة: ربح' : 'الخلاصة: خسارة', r.totals.net],
        ['مجموع الذمم للموردين (كل المحلات)', r.totals.payables ?? 0],
      ],
    },
    {
      name: 'مقارنة المحلات',
      widths: [6, 22, 16, 16, 16, 16, 16],
      rows: [
        ['#', 'المحل', 'الإيرادات', 'التطبيقات', 'المصاريف', 'الصافي', 'ذمم الموردين'],
        ...r.shops.map((s, i) => [i + 1, s.shop_name, s.revenue, s.delivery, s.expenses, s.net, s.payables ?? 0]),
        [],
        ['', 'المجموع', r.totals.revenue, r.totals.delivery, r.totals.expenses, r.totals.net, r.totals.payables ?? 0],
      ],
    },
    { name: 'يومي - كل المحلات', widths: [12, 14, 16, 16, 16], rows: dailyRows(r.daily) },
    ...(r.daily_by_shop ?? []).map((sh) => ({
      name: `يومي - ${sh.shop_name}`.slice(0, 31),
      widths: [12, 14, 16, 16, 16],
      rows: [[sh.shop_name], [], ...dailyRows(sh.daily)],
    })),
  ]);
}

export function suppliersToExcel(shopName: string, rows: SupplierBalance[]): Promise<Blob> {
  const total = rows.reduce((s, r) => s + r.balance, 0);
  return build([
    {
      name: 'الذمم',
      widths: [28, 16, 16, 16, 14],
      rows: [
        ['إجمالي حسابات المطاعم — الموردون والذمم'],
        ['المحل', shopName],
        [],
        ['المورد', 'المشتريات الآجلة', 'التسديدات', 'المتبقي', 'آخر حركة'],
        ...rows.map((r) => [r.name, r.purchases, r.payments, r.balance, r.last_date ?? '']),
        [],
        ['المجموع', rows.reduce((s, r) => s + r.purchases, 0), rows.reduce((s, r) => s + r.payments, 0), total, ''],
      ],
    },
  ]);
}

export function statementToExcel(st: SupplierStatement): Promise<Blob> {
  let running = 0;
  return build([
    {
      name: 'كشف حساب',
      widths: [14, 34, 16, 16, 16, 24],
      rows: [
        ['إجمالي حسابات المطاعم — كشف حساب مورد'],
        ['المورد', st.supplier.name],
        ['المحل', st.supplier.shop_name],
        [],
        ['التاريخ', 'البيان', 'مدين (شراء آجل)', 'دائن (تسديد)', 'الرصيد', 'ملاحظة'],
        ...st.rows.map((r) => {
          running += r.debit - r.credit;
          return [r.d, statementDescription(r), r.debit || null, r.credit || null, running, r.note ?? ''];
        }),
        [],
        ['', 'المجموع', st.purchases, st.payments, st.balance, ''],
      ],
    },
  ]);
}

export function statementDescription(r: StatementRow): string {
  if (r.type === 'payment') return 'تسديد';
  const qty = r.quantity != null ? ` (${Number(r.quantity)} ${r.unit ?? ''})` : '';
  return `شراء آجل: ${r.description}${qty}${r.shared ? ' — مشترك' : ''}`;
}

/** صفوف الحركة اليومية: اليوم، التاريخ، الإيرادات، المصاريف، الصافي، ثم الناتج */
function dailyRows(daily: DailyPoint[]): Row[] {
  const { rows, totals } = buildDailyRows(daily);
  return [
    ['اليوم', 'التاريخ', 'الإيرادات', 'المصاريف', 'الصافي'],
    ...rows.map((d) => [d.dayName, d.d, d.revenue, d.expenses, d.net]),
    [],
    ['الناتج', '', totals.revenue, totals.expenses, totals.net],
  ];
}

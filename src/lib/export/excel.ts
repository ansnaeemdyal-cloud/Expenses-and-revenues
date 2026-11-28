import type { OverallReport, ShopReport } from '../../types';
import { formatDate } from '../dates';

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
        ['منه توصيل', r.revenue.delivery],
        ['منه آجل', r.revenue.credit],
        ['أيام مسجلة', r.revenue.days],
        [],
        ['إجمالي المصاريف', r.expenses.total],
        ['مصاريف سريعة', r.expenses.quick],
        ['مشتريات', r.expenses.purchase],
        ['منها مشتركة', r.expenses.shared],
        [],
        [r.net >= 0 ? 'صافي الربح' : 'صافي الخسارة', r.net],
      ],
    },
    {
      name: 'يومي',
      widths: [14, 16, 16, 16],
      rows: [['التاريخ', 'الإيرادات', 'المصاريف', 'الصافي'], ...r.daily.map((d) => [d.d, d.revenue, d.expenses, d.net])],
    },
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
        ['منه توصيل', r.totals.delivery],
        ['منه آجل', r.totals.credit],
        ['مجموع المصاريف', r.totals.expenses],
        [r.totals.net >= 0 ? 'الخلاصة: ربح' : 'الخلاصة: خسارة', r.totals.net],
      ],
    },
    {
      name: 'مقارنة المحلات',
      widths: [6, 22, 16, 16, 16, 16, 16, 16],
      rows: [
        ['#', 'المحل', 'الإيرادات', 'نقد', 'توصيل', 'آجل', 'المصاريف', 'الصافي'],
        ...r.shops.map((s, i) => [i + 1, s.shop_name, s.revenue, s.cash, s.delivery, s.credit, s.expenses, s.net]),
        [],
        ['', 'المجموع', r.totals.revenue, r.totals.cash, r.totals.delivery, r.totals.credit, r.totals.expenses, r.totals.net],
      ],
    },
    {
      name: 'يومي',
      widths: [14, 16, 16, 16],
      rows: [['التاريخ', 'الإيرادات', 'المصاريف', 'الصافي'], ...r.daily.map((d) => [d.d, d.revenue, d.expenses, d.net])],
    },
  ]);
}

import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseCashierFile, parseCashierRows, excelSerialToISO, toNumber, diffNote, NO_CATEGORY } from './cashier';

// يحاكي شكل تقرير الكاشير الحقيقي (أعمدة فارغة بينية + قسم بلا اسم في البداية)
const SAMPLE: (string | number | null)[][] = [
  [null, 'Sales By Menu Category By Item'],
  [],
  [null, 'From', '11/25/2025', null, 'To', '11/25/2025'],
  [],
  [null, 'Category', null, 'Item', 'Item Qty', null, 'Total'],
  [null, null, null, 'ماء صغير', 10, null, '5,000'],
  [null, null, null, 'Total', null, null, 5000],
  [null, 'شاورما', null, 'لفة شاورما دجاج', 20, null, 60000],
  [null, null, null, 'صحن شاورما', 5, null, 37500],
  [null, null, null, 'Total', 25, null, 97500],
  [null, 'مشويات', null, 'كباب', 3, null, 45000],
  [null, null, null, 'Total', 3, null, 45000],
  [null, 'Total', null, null, 38, null, 147500],
  [],
  [null, 'Discount', null, null, null, null, 2500],
  [null, 'delivery charge', null, null, null, null, 4000],
  [null, 'Grand Total', null, null, null, null, 149000],
];

describe('cashier parser', () => {
  it('parses categories, totals and date', () => {
    const r = parseCashierRows(SAMPLE, 'x.xls');
    expect(r.date).toBe('2025-11-25');
    expect(r.items).toHaveLength(4);
    expect(r.items[0]).toEqual({ category: NO_CATEGORY, item: 'ماء صغير', qty: 10, amount: 5000 });
    expect(r.items[2].category).toBe('شاورما');
    expect(r.itemsTotal).toBe(147500);
    expect(r.reportedItemsTotal).toBe(147500);
    expect(r.categories.map((c) => [c.category, c.amount])).toEqual([
      [NO_CATEGORY, 5000],
      ['شاورما', 97500],
      ['مشويات', 45000],
    ]);
    expect(r.discount).toBe(2500);
    expect(r.deliveryCharge).toBe(4000);
    expect(r.grandTotal).toBe(149000);
    expect(r.grandTotalDiff).toBe(1500);
    expect(r.warnings).toEqual([]);
    expect(diffNote(r)).toContain('1,500');
  });

  it('reads a real BIFF8 .xls file with columns in a different order', async () => {
    const rows = [
      ['Sales By Menu Category By Item'],
      ['From 3/7/2026  To 3/7/2026'],
      ['Item Qty', 'Total', 'Category', 'Item'],
      [2, 3000, 'غربي', 'برگر'],
      [1, 1500, null, 'بطاطا'],
      [null, 4500, null, 'Total'],
      [3, 4500, 'Total', null],
      [null, 4500, 'Grand Total', null],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'biff8' }) as ArrayBuffer;
    const r = await parseCashierFile(buf, 'test.xls');
    expect(r.date).toBe('2026-03-07');
    expect(r.itemsTotal).toBe(4500);
    expect(r.items.map((i) => i.category)).toEqual(['غربي', 'غربي']);
    expect(r.grandTotalDiff).toBe(0);
  });

  it('handles date as Excel serial and missing header', () => {
    expect(excelSerialToISO(45986)).toBe('2025-11-25');
    expect(() => parseCashierRows([['a', 'b']])).toThrow();
    expect(toNumber('(1,200)')).toBe(-1200);
    expect(toNumber('١٢٣')).toBe(123);
  });
});

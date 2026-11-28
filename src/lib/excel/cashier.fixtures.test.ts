import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseCashierFile, diffNote, NO_CATEGORY } from './cashier';

// ملفات كاشير حقيقية من مطعم سومر كنج (Essential XlsIO / BIFF8)
function load(name: string): ArrayBuffer {
  const b = readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

const CATEGORY_ORDER = [NO_CATEGORY, 'المطعم', 'شاورما', 'شرقي', 'غربي', 'مرطبات', 'مشويات', 'مقرمشات'];

const CASES = [
  {
    file: 'somar-king-2026-11-25.xls',
    date: '2026-11-25',
    itemsTotal: 2_792_750,
    grandTotal: 2_792_750,
    diff: 0,
    itemCount: 99,
    categories: [30_000, 264_250, 224_500, 775_500, 603_000, 140_000, 729_500, 26_000],
  },
  {
    file: 'somar-king-2026-11-26.xls',
    date: '2026-11-26',
    itemsTotal: 3_898_000,
    grandTotal: 3_902_000,
    diff: 4_000,
    itemCount: 119,
    categories: [41_000, 243_500, 419_500, 1_000_500, 859_000, 185_500, 1_139_000, 10_000],
  },
  {
    file: 'somar-king-2026-11-27.xls',
    date: '2026-11-27',
    itemsTotal: 3_926_500,
    grandTotal: 3_922_500,
    diff: -4_000,
    itemCount: 109,
    categories: [30_000, 274_500, 393_500, 662_500, 977_500, 143_500, 1_433_000, 12_000],
  },
];

describe('ملفات كاشير سومر كنج الحقيقية', () => {
  for (const c of CASES) {
    it(`${c.date}: التاريخ والأقسام والمواد والمجاميع`, async () => {
      const r = await parseCashierFile(load(c.file), c.file);

      expect(r.date).toBe(c.date);
      expect(r.itemsTotal).toBe(c.itemsTotal);
      expect(r.reportedItemsTotal).toBe(c.itemsTotal); // يطابق سطر Category = Total
      expect(r.grandTotal).toBe(c.grandTotal);
      expect(r.grandTotalDiff).toBe(c.diff);
      expect(r.items).toHaveLength(c.itemCount);
      expect(r.items.reduce((s, i) => s + i.amount, 0)).toBe(c.itemsTotal);

      // الأقسام بالترتيب، ومجموع كل قسم يطابق سطر Total الخاص به في الملف
      expect(r.categories.map((x) => x.category)).toEqual(CATEGORY_ORDER);
      expect(r.categories.map((x) => x.amount)).toEqual(c.categories);
      for (const cat of r.categories) expect(cat.reportedTotal).toBe(cat.amount);

      // التذييل: Total Discount و Total delivery charge (قيمتهما في عمود مختلف)
      expect(r.discount).toBe(0);
      expect(r.deliveryCharge).toBe(0);

      // لا توجد أسطر مجاميع ضمن المواد
      expect(r.items.some((i) => i.item.toLowerCase() === 'total')).toBe(false);
      expect(r.warnings).toEqual([]);

      // الفرق يُحفظ كملاحظة فقط
      if (c.diff === 0) expect(diffNote(r)).toBeNull();
      else expect(diffNote(r)).toContain(Math.abs(c.diff).toLocaleString('en-US'));
    });
  }

  it('أول مجموعة بلا اسم قسم تصبح "بدون قسم"، والمواد ذات الأسماء الرقمية تُقرأ', async () => {
    const r = await parseCashierFile(load('somar-king-2026-11-26.xls'), 'x');
    expect(r.items[0]).toEqual({ category: NO_CATEGORY, item: 'تمن ومرق2000', qty: 1, amount: 2000 });
    expect(r.items.find((i) => i.item === '5000')).toEqual({ category: 'مشويات', item: '5000', qty: 11, amount: 55000 });
    expect(r.items.find((i) => i.item === 'معلاق دجاج')?.category).toBe('المطعم');
  });
});

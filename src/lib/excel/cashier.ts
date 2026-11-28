/**
 * قارئ تقرير الكاشير "Sales By Menu Category By Item" (.xls / .xlsx)
 *
 * القواعد:
 *  - التاريخ من سطر "From" بصيغة M/D/YYYY (أو رقم تاريخ Excel).
 *  - سطر الرأس يُكتشف بالنص: Category | Item | Item Qty | Total (المواقع قد تختلف).
 *  - Category يُكتب في أول سطر من القسم فقط؛ الأسطر التالية تابعة له. أول مجموعة بلا قسم => "بدون قسم".
 *  - Item = "Total" مجموع قسم (لا يُحسب). Category = "Total" المجموع الكلي للمواد.
 *  - أسفل الملف: Total Discount, Total delivery charge, Grand Total (التسمية والقيمة في أعمدة مختلفة).
 *  - الإيراد المعتمد = مجموع مبالغ المواد، وليس Grand Total.
 */

export const NO_CATEGORY = 'بدون قسم';

export interface ParsedItem {
  category: string;
  item: string;
  qty: number;
  amount: number;
}

export interface ParsedCategory {
  category: string;
  qty: number;
  amount: number;
  /** مجموع القسم كما ورد في الملف (سطر Item = Total) إن وُجد */
  reportedTotal: number | null;
  itemCount: number;
}

export interface CashierReport {
  fileName: string;
  date: string | null; // yyyy-MM-dd
  items: ParsedItem[];
  categories: ParsedCategory[];
  /** مجموع المواد المحسوب = الإيراد المعتمد */
  itemsTotal: number;
  /** سطر Category = Total كما ورد في الملف */
  reportedItemsTotal: number | null;
  discount: number | null;
  deliveryCharge: number | null;
  grandTotal: number | null;
  /** Grand Total − مجموع المواد */
  grandTotalDiff: number | null;
  warnings: string[];
}

export class CashierParseError extends Error {}

type Cell = string | number | boolean | Date | null | undefined;

const norm = (v: Cell): string =>
  v == null ? '' : String(v instanceof Date ? v.toISOString() : v).replace(/\s+/g, ' ').trim().toLowerCase();

const text = (v: Cell): string => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

export function toNumber(v: Cell): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean' || v instanceof Date) return null;
  let s = String(v).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,\s٬]/g, '')
    .replace(/(IQD|د\.ع|ع\.د)/gi, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return negative ? -n : n;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function isoFromParts(y: number, m: number, d: number): string | null {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** رقم تاريخ Excel (1900 date system) => ISO */
export function excelSerialToISO(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 30000 || serial > 80000) return null;
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return isoFromParts(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** M/D/YYYY (مع وقت اختياري) => ISO */
export function parseUSDate(s: string): string | null {
  const m = s.match(/(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/);
  if (m) return isoFromParts(Number(m[3]), Number(m[1]), Number(m[2]));
  const iso = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return isoFromParts(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  return null;
}

function cellToDate(v: Cell): string | null {
  if (v instanceof Date) return isoFromParts(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'number') return excelSerialToISO(v);
  if (typeof v === 'string') return parseUSDate(v);
  return null;
}

function findDate(rows: Cell[][]): string | null {
  for (const row of rows) {
    for (let c = 0; c < row.length; c++) {
      const t = norm(row[c]);
      if (!t.startsWith('from')) continue;
      // التاريخ في نفس الخلية: "From 11/25/2025" أو "From: 11/25/2025 To: ..."
      const inCell = parseUSDate(t);
      if (inCell) return inCell;
      // أو في أول خلية غير فارغة بعدها
      for (let k = c + 1; k < row.length; k++) {
        if (row[k] == null || text(row[k]) === '') continue;
        const d = cellToDate(row[k]);
        if (d) return d;
        if (norm(row[k]).startsWith('to')) break;
      }
    }
  }
  return null;
}

interface HeaderInfo {
  row: number;
  category: number;
  item: number;
  qty: number;
  total: number;
}

function findHeader(rows: Cell[][]): HeaderInfo | null {
  for (let r = 0; r < Math.min(rows.length, 60); r++) {
    const row = rows[r] ?? [];
    let category = -1;
    let item = -1;
    let qty = -1;
    let total = -1;
    row.forEach((v, c) => {
      const t = norm(v);
      if (t === 'category' && category < 0) category = c;
      else if (t === 'item' && item < 0) item = c;
      else if ((t === 'item qty' || t === 'qty' || t === 'quantity' || t.includes('qty')) && qty < 0) qty = c;
      else if ((t === 'total' || t === 'total amount' || t === 'amount') && total < 0) total = c;
    });
    if (category >= 0 && item >= 0 && total >= 0) return { row: r, category, item, qty, total };
  }
  return null;
}

/** آخر خلية رقمية في السطر (لسطور Discount / Grand Total) */
function lastNumber(row: Cell[], preferCol?: number): number | null {
  if (preferCol != null && preferCol >= 0) {
    const n = toNumber(row[preferCol]);
    if (n != null) return n;
  }
  for (let c = row.length - 1; c >= 0; c--) {
    const n = toNumber(row[c]);
    if (n != null) return n;
  }
  return null;
}

/** يقرأ صفوف الورقة (مصفوفة ثنائية) ويطبّق القواعد */
export function parseCashierRows(rows: Cell[][], fileName = ''): CashierReport {
  const warnings: string[] = [];
  const header = findHeader(rows);
  if (!header) {
    throw new CashierParseError('لم يُعثر على سطر الرأس (Category | Item | Item Qty | Total). تأكد أن الملف هو تقرير المبيعات حسب القسم والمادة.');
  }
  const date = findDate(rows);
  if (!date) warnings.push('لم يُعثر على التاريخ في سطر From — اختره يدوياً.');

  const items: ParsedItem[] = [];
  const catMap = new Map<string, ParsedCategory>();
  let current = NO_CATEGORY;
  let reportedItemsTotal: number | null = null;
  let discount: number | null = null;
  let deliveryCharge: number | null = null;
  let grandTotal: number | null = null;
  let itemsEnded = false;

  const getCat = (name: string) => {
    let c = catMap.get(name);
    if (!c) {
      c = { category: name, qty: 0, amount: 0, reportedTotal: null, itemCount: 0 };
      catMap.set(name, c);
    }
    return c;
  };

  for (let r = header.row + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const catText = text(row[header.category]);
    const itemText = text(row[header.item]);
    const catNorm = catText.toLowerCase();
    const itemNorm = itemText.toLowerCase();

    // سطور التذييل (Total Discount / Total delivery charge / Grand Total):
    // التسمية قد تكون في أي عمود والقيمة في عمود آخر، لكنها لا تكون أبداً في سطر مادة.
    if (itemsEnded || !itemText) {
      const labels = row.map(norm);
      const has = (pred: (t: string) => boolean) => labels.some(pred);
      if (has((t) => /^grand\s*total:?$/.test(t))) {
        grandTotal = lastNumber(row, header.total);
        itemsEnded = true;
        continue;
      }
      if (has((t) => /^(total\s+)?discount:?$/.test(t))) {
        discount = lastNumber(row, header.total);
        itemsEnded = true;
        continue;
      }
      if (has((t) => /^(total\s+)?delivery(\s+charges?)?:?$/.test(t))) {
        deliveryCharge = lastNumber(row, header.total);
        itemsEnded = true;
        continue;
      }
    }

    if (itemsEnded) continue;

    // المجموع الكلي للمواد
    if (catNorm === 'total' || catNorm === 'total:') {
      reportedItemsTotal = toNumber(row[header.total]) ?? lastNumber(row);
      itemsEnded = true;
      continue;
    }

    // قسم جديد
    if (catText) current = catText;

    // مجموع قسم
    if (itemNorm === 'total' || itemNorm === 'total:') {
      const t = toNumber(row[header.total]);
      if (t != null) getCat(current).reportedTotal = t;
      continue;
    }

    if (!itemText) continue;
    const amount = toNumber(row[header.total]);
    if (amount == null) continue;
    const qty = header.qty >= 0 ? toNumber(row[header.qty]) ?? 0 : 0;
    const rounded = Math.round(amount);
    items.push({ category: current, item: itemText, qty, amount: rounded });
    const c = getCat(current);
    c.qty += qty;
    c.amount += rounded;
    c.itemCount += 1;
  }

  if (items.length === 0) {
    throw new CashierParseError('الملف لا يحتوي على أي مواد مبيعة.');
  }

  const itemsTotal = items.reduce((s, i) => s + i.amount, 0);
  const categories = [...catMap.values()].filter((c) => c.itemCount > 0);

  for (const c of categories) {
    if (c.reportedTotal != null && Math.round(c.reportedTotal) !== c.amount) {
      warnings.push(`مجموع قسم "${c.category}" في الملف (${Math.round(c.reportedTotal)}) يختلف عن مجموع مواده (${c.amount}).`);
    }
  }
  if (reportedItemsTotal != null && Math.round(reportedItemsTotal) !== itemsTotal) {
    warnings.push(`سطر Total في الملف (${Math.round(reportedItemsTotal)}) يختلف عن مجموع المواد المحسوب (${itemsTotal}).`);
  }
  if (grandTotal == null) warnings.push('لم يُعثر على Grand Total في الملف.');

  const grand = grandTotal != null ? Math.round(grandTotal) : null;
  return {
    fileName,
    date,
    items,
    categories,
    itemsTotal,
    reportedItemsTotal: reportedItemsTotal != null ? Math.round(reportedItemsTotal) : null,
    discount: discount != null ? Math.round(discount) : null,
    deliveryCharge: deliveryCharge != null ? Math.round(deliveryCharge) : null,
    grandTotal: grand,
    grandTotalDiff: grand != null ? grand - itemsTotal : null,
    warnings,
  };
}

/** يقرأ ملف .xls/.xlsx (ArrayBuffer) — مكتبة SheetJS تُحمَّل عند الحاجة فقط */
export async function parseCashierFile(data: ArrayBuffer, fileName: string): Promise<CashierReport> {
  const XLSX = await import('xlsx');
  let wb;
  try {
    wb = XLSX.read(data, { type: 'array', cellDates: true, raw: false });
  } catch {
    throw new CashierParseError('تعذرت قراءة الملف. تأكد أنه ملف Excel صالح (.xls أو .xlsx).');
  }
  let lastError: unknown = null;
  // نجرّب كل الأوراق ونأخذ أول ورقة بالشكل المطلوب
  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<Cell[]>(sheet, { header: 1, raw: true, defval: null, blankrows: false });
    try {
      return parseCashierRows(rows, fileName);
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new CashierParseError('شكل الملف غير معروف.');
}

/** ملاحظة تُحفظ مع الإيراد عند وجود فرق مع Grand Total */
export function diffNote(r: CashierReport): string | null {
  const parts: string[] = [];
  if (r.grandTotalDiff != null && r.grandTotalDiff !== 0) {
    parts.push(
      `Grand Total في ملف الكاشير = ${r.grandTotal?.toLocaleString('en-US')}، والفرق عن مجموع المواد = ${r.grandTotalDiff.toLocaleString('en-US')}`,
    );
  }
  if (r.discount) parts.push(`Discount = ${r.discount.toLocaleString('en-US')}`);
  if (r.deliveryCharge) parts.push(`Delivery charge = ${r.deliveryCharge.toLocaleString('en-US')}`);
  return parts.length ? parts.join(' — ') : null;
}

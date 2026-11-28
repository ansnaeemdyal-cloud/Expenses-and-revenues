const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf3 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

/** 1500000 => "1,500,000" */
export function formatNumber(n: number | null | undefined): string {
  return nf.format(Math.round(Number(n ?? 0)));
}

/** كمية قد تحتوي كسوراً */
export function formatQty(n: number | null | undefined): string {
  return nf3.format(Number(n ?? 0));
}

/** 1500000 => "1,500,000 د.ع" */
export function formatIQD(n: number | null | undefined): string {
  return `${formatNumber(n)} د.ع`;
}

/** مع إشارة للصافي */
export function formatNet(n: number): string {
  return n < 0 ? `-${formatIQD(Math.abs(n))}` : formatIQD(n);
}

/** يحوّل نصاً فيه أرقام عربية/فارسية وفواصل إلى عدد صحيح، أو null */
export function parseAmount(input: string): number | null {
  const normalized = toLatinDigits(input).replace(/[,\s٬،]/g, '').trim();
  if (normalized === '') return null;
  if (!/^\d+$/.test(normalized)) return NaN;
  const n = Number(normalized);
  return Number.isSafeInteger(n) ? n : NaN;
}

/** كمية عشرية موجبة */
export function parseDecimal(input: string): number | null {
  const normalized = toLatinDigits(input).replace(/[,\s٬]/g, '').replace('٫', '.').trim();
  if (normalized === '') return null;
  if (!/^\d+(\.\d+)?$/.test(normalized)) return NaN;
  return Number(normalized);
}

export function toLatinDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** تنسيق أثناء الكتابة: "1500000" => "1,500,000" */
export function formatAmountInput(input: string): string {
  const digits = toLatinDigits(input).replace(/[^\d]/g, '');
  if (!digits) return '';
  return nf.format(Number(digits.slice(0, 15)));
}

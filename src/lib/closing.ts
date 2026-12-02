/** تسليم اليوم: الحساب المشترك بين الإدخال اليدوي واستيراد Excel */

export interface ClosingInput {
  sales: number;
  /** منه التطبيقات (مجموع كل التطبيقات) */
  apps: number;
  wages: number;
  dayExpenses: number;
  /** مجموع إضافات "زيادة" (وارد) */
  extraIncome: number;
  /** مجموع إضافات "نقص (عجز)" (مصروف) */
  deficit: number;
  /** نقص في الصندوق (يدوي) */
  shortage: number;
  /** زيادة في الصندوق (يدوي) */
  surplus: number;
  /** النقد الموجود فعلاً في الصندوق (الجرد) — إن وُجد يُحسب النقص/الزيادة منه */
  cashCounted: number | null;
}

export interface ClosingResult {
  /** النقد المتوقع = المبيعات − التطبيقات − الأجور − المصاريف + الزيادات − العجز */
  expectedCash: number;
  /** الفرق بين الموجود والمتوقع (موجب زيادة، سالب نقص)؛ null إن لم يُدخل الجرد */
  countDiff: number | null;
  /** النقص والزيادة الفعليان (من الجرد إن وُجد، وإلا اليدويان) */
  shortage: number;
  surplus: number;
  fromCount: boolean;
  /** إجمالي الإيرادات = المبيعات + الوارد + الزيادة */
  totalRevenue: number;
  /** ما يُسجَّل مصروفاً = أجور العمال + مجموع المصاريف + النقص + العجز */
  totalExpenses: number;
  /** النقد المسلَّم: الموجود في الصندوق إن أُدخل، وإلا المتوقع − النقص + الزيادة */
  cashHandover: number;
  appsTooHigh: boolean;
}

export function computeClosing(v: ClosingInput): ClosingResult {
  const expectedCash = v.sales - v.apps - v.wages - v.dayExpenses + v.extraIncome - v.deficit;
  const fromCount = v.cashCounted != null;
  const countDiff = fromCount ? (v.cashCounted as number) - expectedCash : null;
  const shortage = fromCount ? Math.max(-(countDiff as number), 0) : v.shortage;
  const surplus = fromCount ? Math.max(countDiff as number, 0) : v.surplus;
  return {
    expectedCash,
    countDiff,
    shortage,
    surplus,
    fromCount,
    totalRevenue: v.sales + v.extraIncome + surplus,
    totalExpenses: v.wages + v.dayExpenses + shortage + v.deficit,
    cashHandover: fromCount ? (v.cashCounted as number) : expectedCash - shortage + surplus,
    appsTooHigh: v.apps > v.sales,
  };
}

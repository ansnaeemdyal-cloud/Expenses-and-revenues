/** تسليم اليوم: الحساب المشترك بين الإدخال اليدوي واستيراد Excel */

export type OverShortType = 'shortage' | 'surplus';

export interface ClosingInput {
  sales: number;
  /** منه التطبيقات */
  apps: number;
  wages: number;
  dayExpenses: number;
  overShortType: OverShortType;
  overShortAmount: number;
  extraIncome: number;
}

export interface ClosingResult {
  /** إجمالي الإيرادات = المبيعات + الوارد + الزيادة */
  totalRevenue: number;
  /** مجموع ما يُسجَّل مصروفاً = أجور العمال + مجموع المصاريف + النقص */
  totalExpenses: number;
  /** القيمة المخزّنة: موجب زيادة، سالب نقص */
  overShort: number;
  /** النقد المسلَّم = المبيعات − التطبيقات − الأجور − المصاريف + الوارد + الزيادة − النقص */
  cashHandover: number;
  appsTooHigh: boolean;
}

export function computeClosing(v: ClosingInput): ClosingResult {
  const overShort = v.overShortType === 'surplus' ? v.overShortAmount : -v.overShortAmount;
  const surplus = Math.max(overShort, 0);
  const shortage = Math.max(-overShort, 0);
  return {
    totalRevenue: v.sales + v.extraIncome + surplus,
    totalExpenses: v.wages + v.dayExpenses + shortage,
    overShort,
    cashHandover: v.sales - v.apps - v.wages - v.dayExpenses + v.extraIncome + surplus - shortage,
    appsTooHigh: v.apps > v.sales,
  };
}

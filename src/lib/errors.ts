import { FunctionsHttpError } from '@supabase/supabase-js';

const MESSAGES: Record<string, string> = {
  DUPLICATE_DAY: 'يوجد إيراد مسجّل لهذا المحل في نفس اليوم',
  FORBIDDEN: 'ليست لديك صلاحية لهذه العملية',
  NOT_AUTHENTICATED: 'انتهت الجلسة، سجّل الدخول من جديد',
  CASH_NEGATIVE: 'التوصيل + الآجل أكبر من الإجمالي',
  INVALID_AMOUNT: 'المبلغ غير صالح',
  INVALID_NAME: 'الاسم مطلوب',
  INVALID_QUANTITY: 'الكمية والوحدة مطلوبتان للمشتريات',
  NOT_SHAREABLE: 'هذا المحل لا يدعم المصاريف المشتركة',
  NOT_FOUND: 'السجل غير موجود أو محذوف',
  RESTORE_FORBIDDEN: 'الاسترجاع للمالك فقط',
  RECORD_DELETED: 'لا يمكن تعديل سجل محذوف',
  SHOP_IMMUTABLE: 'لا يمكن نقل السجل إلى محل آخر',
  RANGE_TOO_LARGE: 'الفترة طويلة جداً (الحد 5 سنوات)',
  INVALID_RANGE: 'تاريخ البداية بعد تاريخ النهاية',
  'Invalid login credentials': 'اسم المستخدم أو كلمة السر غير صحيحة',
  'User is banned': 'هذا الحساب معطّل، راجع المالك',
  'Failed to fetch': 'تعذر الاتصال بالخادم، تحقق من الإنترنت',
};

export function isDuplicateDay(err: unknown): boolean {
  return typeof err === 'object' && err !== null && String((err as { message?: string }).message).includes('DUPLICATE_DAY');
}

export function errorMessage(err: unknown): string {
  if (!err) return 'حدث خطأ غير متوقع';
  const msg = typeof err === 'string' ? err : (err as { message?: string }).message ?? String(err);
  for (const [key, ar] of Object.entries(MESSAGES)) {
    if (msg.includes(key)) return ar;
  }
  if (msg.includes('row-level security') || msg.includes('permission denied')) return MESSAGES.FORBIDDEN;
  if (msg.includes('JWT')) return MESSAGES.NOT_AUTHENTICATED;
  return msg;
}

/** يستخرج رسالة الخطأ العربية التي ترجعها Edge Function */
export async function functionErrorMessage(err: unknown): Promise<string> {
  if (err instanceof FunctionsHttpError) {
    try {
      const body = await err.context.json();
      if (body?.error) return String(body.error);
    } catch {
      /* تجاهل */
    }
  }
  return errorMessage(err);
}

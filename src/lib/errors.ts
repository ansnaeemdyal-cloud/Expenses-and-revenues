import { FunctionsHttpError } from '@supabase/supabase-js';

const MESSAGES: Record<string, string> = {
  DUPLICATE_DAY: 'يوجد إيراد مسجّل لهذا المحل في نفس اليوم',
  FORBIDDEN: 'ليست لديك صلاحية لهذه العملية',
  NOT_AUTHENTICATED: 'انتهت الجلسة، سجّل الدخول من جديد',
  CASH_NEGATIVE: 'التوصيل + الآجل أكبر من الإجمالي',
  APPS_GT_SALES: 'مبلغ التطبيقات أكبر من المبيعات',
  IMPERSONATION_EXPIRED: 'انتهت جلسة الدخول كمستخدم — رجعت لحسابك',
  IMPERSONATION_ACTIVE: 'ارجع لحسابك أولاً قبل الدخول كمستخدم آخر',
  IMPERSONATE_FORBIDDEN: 'لا يمكن الدخول كهذا المستخدم (أدمن أو معطّل)',
  POSTED_LOCKED: 'هذا اليوم مُرحَّل 🔒 — التعديل والحذف للأدمن فقط',
  APPROVED_LOCKED: 'هذا اليوم معتمد — التعديل للمالك أو الأدمن فقط',
  REJECTED_NOT_POSTABLE: 'لا يمكن ترحيل يوم مرفوض؛ يجب تصحيحه واعتماده أولاً',
  INVALID_APP: 'تطبيق غير معروف',
  INVALID_EXTRA: 'إضافة غير صالحة',
  delivery_apps_name_uniq: 'يوجد تطبيق بنفس الاسم',
  AUTO_EXPENSE: 'هذا المصروف من تسليم اليوم (أجور العمال / مصاريف اليوم / النقص) — عدّله من شاشة إيراد ذلك اليوم',
  INVALID_AMOUNT: 'المبلغ غير صالح',
  INVALID_NAME: 'الاسم مطلوب',
  INVALID_QUANTITY: 'الكمية والوحدة مطلوبتان للمشتريات',
  NOT_SHAREABLE: 'هذا المحل لا يدعم المصاريف المشتركة',
  NOT_FOUND: 'السجل غير موجود أو محذوف',
  RESTORE_FORBIDDEN: 'الاسترجاع للمالك فقط',
  RECORD_DELETED: 'لا يمكن تعديل سجل محذوف',
  SHOP_IMMUTABLE: 'لا يمكن نقل السجل إلى محل آخر',
  SUPPLIER_REQUIRED: 'اسم المورد مطلوب عند الشراء بالآجل',
  INVALID_PAYMENT_METHOD: 'طريقة الدفع غير صحيحة',
  OVERPAY: 'مبلغ التسديد أكبر من المتبقي في ذمة المورد',
  SUPPLIER_OVERPAID: 'لا يمكن: سبق تسديد جزء من هذا الدين، والتعديل سيجعل التسديدات أكبر من المشتريات الآجلة. احذف أو عدّل التسديد أولاً',
  SUPPLIER_SHOP_MISMATCH: 'المورد لا يتبع هذا المحل',
  INVALID_DATE: 'التاريخ غير صالح',
  RANGE_TOO_LARGE: 'الفترة طويلة جداً (الحد 5 سنوات)',
  INVALID_RANGE: 'تاريخ البداية بعد تاريخ النهاية',
  'Invalid login credentials': 'رقم الهاتف أو كلمة السر غير صحيحة',
  'User is banned': 'هذا الحساب معطّل، راجع المالك',
  'Invalid path specified in request URL': 'رابط Supabase غير صحيح (فيه مسار زائد مثل /rest/v1/)',
  'Invalid API key': 'مفتاح Supabase غير صحيح (VITE_SUPABASE_ANON_KEY)',
  'No API key found': 'مفتاح Supabase غير موجود في الطلب',
  'Failed to fetch': 'تعذر الاتصال بخادم Supabase — تحقق من الإنترنت ومن رابط Supabase',
  'Load failed': 'تعذر الاتصال بخادم Supabase — تحقق من الإنترنت ومن رابط Supabase',
  'NetworkError': 'تعذر الاتصال بخادم Supabase — تحقق من الإنترنت ومن رابط Supabase',
};

/** نص الخطأ الأصلي كما جاء من Supabase/المتصفح (للتشخيص) */
export function rawErrorText(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  const e = err as { name?: string; message?: string; status?: number; code?: string };
  const parts = [e.name && e.name !== 'Error' ? e.name : '', e.message ?? String(err)];
  if (e.status) parts.push(`(HTTP ${e.status})`);
  if (e.code) parts.push(`[${e.code}]`);
  return parts.filter(Boolean).join(' ');
}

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

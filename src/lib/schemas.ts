import { z } from 'zod';
import { normalizeIraqiPhone } from './phone';

const MAX = 100_000_000_000_000;

export const money = (label: string) =>
  z
    .number({ invalid_type_error: `${label}: أدخل رقماً صحيحاً`, required_error: `${label} مطلوب` })
    .int(`${label}: بدون كسور`)
    .min(0, `${label} لا يمكن أن يكون سالباً`)
    .max(MAX, `${label} كبير جداً`);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'التاريخ غير صالح');

export const revenueSchema = z
  .object({
    rev_date: isoDate,
    total: money('الإجمالي'),
    delivery: money('التوصيل'),
    credit: money('الآجل'),
    note: z.string().max(2000, 'الملاحظة طويلة جداً').optional().nullable(),
  })
  .refine((v) => v.delivery + v.credit <= v.total, {
    message: 'التوصيل + الآجل أكبر من الإجمالي (النقد سيكون سالباً)',
    path: ['credit'],
  });

export type RevenueInput = z.infer<typeof revenueSchema>;

export const expenseSchema = z
  .object({
    exp_date: isoDate,
    kind: z.enum(['quick', 'purchase']),
    name: z.string().trim().min(1, 'اسم المصروف مطلوب').max(150, 'الاسم طويل جداً'),
    quantity: z.number().positive('الكمية يجب أن تكون أكبر من صفر').max(1e9).nullable(),
    unit: z.string().trim().max(30).nullable(),
    amount: money('المبلغ').refine((n) => n > 0, 'المبلغ يجب أن يكون أكبر من صفر'),
    note: z.string().max(2000, 'الملاحظة طويلة جداً').optional().nullable(),
    shared: z.boolean(),
    payment_method: z.enum(['cash', 'credit']),
    supplier_name: z.string().trim().max(150, 'اسم المورد طويل جداً').nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.payment_method === 'credit') {
      if (v.kind !== 'purchase') ctx.addIssue({ code: 'custom', path: ['payment_method'], message: 'الآجل للمشتريات فقط' });
      if (!v.supplier_name) ctx.addIssue({ code: 'custom', path: ['supplier_name'], message: 'اسم المورد مطلوب عند الشراء بالآجل' });
    }
    if (v.kind === 'purchase') {
      if (v.quantity == null) ctx.addIssue({ code: 'custom', path: ['quantity'], message: 'الكمية مطلوبة' });
      if (!v.unit) ctx.addIssue({ code: 'custom', path: ['unit'], message: 'الوحدة مطلوبة' });
    }
    if (v.shared && v.amount < 2) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'مبلغ صغير جداً للقسمة' });
  });

export type ExpenseInput = z.infer<typeof expenseSchema>;

/** رقم موبايل عراقي، يُحوَّل إلى الصيغة الموحّدة 964XXXXXXXXXX */
export const phoneField = z.string().transform((v, ctx) => {
  const r = normalizeIraqiPhone(v);
  if (!r.ok) {
    ctx.addIssue({ code: 'custom', message: r.error });
    return z.NEVER;
  }
  return r.phone;
});

export const userSchema = z.object({
  phone: phoneField,
  full_name: z.string().trim().min(1, 'الاسم مطلوب').max(100),
  password: z.string().min(8, 'كلمة السر 8 أحرف على الأقل').max(72),
  role: z.enum(['admin', 'owner', 'supervisor', 'shop_user']),
});

export const passwordSchema = z
  .object({
    current: z.string().min(1, 'أدخل كلمة السر الحالية'),
    next: z.string().min(8, 'كلمة السر الجديدة 8 أحرف على الأقل').max(72),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { message: 'كلمتا السر غير متطابقتين', path: ['confirm'] });

/** أول رسالة خطأ من zod لكل حقل */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const k = issue.path.join('.') || '_';
    if (!out[k]) out[k] = issue.message;
  }
  return out;
}

export const paymentSchema = z.object({
  pay_date: isoDate,
  amount: money('المبلغ').refine((n) => n > 0, 'المبلغ يجب أن يكون أكبر من صفر'),
  note: z.string().max(2000, 'الملاحظة طويلة جداً').nullable(),
});

export const openingSchema = z.object({
  opening_debit: money('المدين'),
  opening_credit: money('الدائن'),
  opening_date: isoDate.nullable(),
});

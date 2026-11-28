// =====================================================================
// توحيد أرقام الموبايل العراقية — ملف واحد مشترك بين الواجهة (Vite) والـ Edge Function (Deno)
// بدون أي import حتى يعمل في البيئتين كما هو.
//
// يقبل: 07701234567 | 7701234567 | +9647701234567 | 009647701234567 | 9647701234567
//        مع مسافات أو شرطات أو أقواس، وبالأرقام العربية/الفارسية (٠١٢٣ / ۰۱۲۳).
// الناتج دائماً: 964 + عشرة أرقام تبدأ بـ 7  ← مثال: 9647701234567
// =====================================================================

/** نطاق البريد الداخلي الافتراضي (لا يُرسل إليه أي بريد، ولا يظهر للمستخدم).
 *  تجنّبنا .local/.test/.example/.invalid و example.com لأن Supabase Auth يرفضها في التحقق الموسّع. */
export const DEFAULT_LOGIN_DOMAIN = 'phone.naeem-shops.app';

/** شبكات الموبايل العراقية: 75 كورك، 77 آسياسيل، 78/79 زين، وما يُستجد ضمن 73–79 */
const IRAQI_MOBILE = /^7[3-9]\d{8}$/;

export type PhoneResult = { ok: true; phone: string } | { ok: false; error: string };

export function toLatinDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function normalizeIraqiPhone(input: string): PhoneResult {
  const raw = toLatinDigits(String(input ?? '')).trim();
  if (!raw) return { ok: false, error: 'أدخل رقم الهاتف' };

  // إزالة المسافات والشرطات والأقواس والنقاط وعلامات الاتجاه
  let s = raw.replace(/[\s\-().‎‏‪-‮]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  else if (s.startsWith('00')) s = s.slice(2);

  if (!/^\d+$/.test(s)) return { ok: false, error: 'رقم الهاتف يجب أن يحتوي أرقاماً فقط' };

  let local: string;
  if (s.startsWith('964')) {
    local = s.slice(3);
    if (local.startsWith('0')) local = local.slice(1); // +964 0770...
  } else if (s.startsWith('0')) {
    local = s.slice(1);
  } else {
    local = s;
  }

  if (!local.startsWith('7')) {
    return { ok: false, error: 'رقم الموبايل العراقي يبدأ بـ 07 (مثال: 07701234567)' };
  }
  if (local.length !== 10) {
    return { ok: false, error: 'رقم الموبايل العراقي يتكون من 11 رقماً تبدأ بـ 07 (مثال: 07701234567)' };
  }
  if (!IRAQI_MOBILE.test(local)) {
    return { ok: false, error: 'رقم الموبايل غير صحيح، تأكد من رمز الشبكة (075، 077، 078، 079...)' };
  }
  return { ok: true, phone: `964${local}` };
}

/** 9647701234567 => 9647701234567@phone.naeem-shops.app */
export function phoneToEmail(phone964: string, domain: string = DEFAULT_LOGIN_DOMAIN): string {
  return `${phone964}@${domain.trim().toLowerCase()}`;
}

/** العكس: يستخرج الرقم من البريد الداخلي، أو null */
export function emailToPhone(email: string | null | undefined, domain: string = DEFAULT_LOGIN_DOMAIN): string | null {
  if (!email) return null;
  const m = email.toLowerCase().match(/^(9647\d{9})@(.+)$/);
  return m && m[2] === domain.trim().toLowerCase() ? m[1] : null;
}

/** 9647701234567 => "0770 123 4567" للعرض */
export function formatIraqiPhone(phone964: string | null | undefined): string {
  if (!phone964) return '';
  const m = phone964.match(/^964(7\d{2})(\d{3})(\d{4})$/);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : phone964;
}

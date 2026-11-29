# إجمالي حسابات المطاعم

برنامج لتسجيل إيرادات ومصاريف 5 محلات يملكها شخص واحد، وحساب الربح/الخسارة لكل محل وللكل.
يعمل كموقع ويب (Netlify) + PWA قابل للتثبيت + تطبيق Android (APK) من نفس الكود.

**التقنيات:** Vite + React + TypeScript + Tailwind CSS (واجهة عربية RTL) · Supabase (Postgres + Auth + RLS + Edge Functions) · Capacitor · SheetJS · Recharts · zod · date-fns.

---

## المحتويات

1. [الميزات](#الميزات)
2. [هيكل المشروع](#هيكل-المشروع)
3. [الخطوة 1: إنشاء مشروع Supabase وتشغيل الـ migrations](#الخطوة-1-إنشاء-مشروع-supabase-وتشغيل-الـ-migrations)
4. [الخطوة 2: نشر Edge Function لإدارة المستخدمين](#الخطوة-2-نشر-edge-function-لإدارة-المستخدمين)
5. [الخطوة 3: إنشاء أول حساب owner](#الخطوة-3-إنشاء-أول-حساب-owner)
6. [الخطوة 4: التشغيل على جهازك](#الخطوة-4-التشغيل-على-جهازك-اختياري)
7. [الخطوة 5: رفع الكود إلى GitHub](#الخطوة-5-رفع-الكود-إلى-github)
8. [الخطوة 6: ربط Netlify](#الخطوة-6-ربط-netlify-والنشر-التلقائي)
9. [الخطوة 7: أسرار GitHub لبناء APK](#الخطوة-7-أسرار-github-لبناء-apk)
10. [الخطوة 8: تنزيل الـ APK وتثبيته](#الخطوة-8-تنزيل-الـ-apk-وتثبيته)
11. [الصلاحيات](#الصلاحيات)
12. [استيراد ملف الكاشير (Excel)](#استيراد-ملف-الكاشير-excel)
13. [الأمان](#الأمان)
14. [الاختبارات](#الاختبارات)
15. [حل المشاكل الشائعة](#حل-المشاكل-الشائعة)

---

## الميزات

- **الإيرادات:** سجل واحد لكل محل لكل يوم (الإجمالي، منه توصيل، منه آجل، والنقد يُحسب تلقائياً ولا يقبل السالب). إدخال نفس اليوم مرة ثانية ← تنبيه مع خيار (إلغاء / استبدال).
- **استيراد Excel** لتقرير الكاشير `Sales By Menu Category By Item` (.xls/.xlsx)، عدة ملفات دفعة واحدة، مع شاشة معاينة.
- **المصاريف:** مصروف سريع (اسم + مبلغ) أو مشتريات (مادة + كمية + وحدة + سعر إجمالي، مع عرض سعر الوحدة)، مع إكمال تلقائي من الأسماء والوحدات السابقة.
- **المصاريف المشتركة** بين سومر كنج واللفات: تُقسم مناصفة في سجلّين مرتبطين، والتعديل/الحذف يطبّق على الاثنين.
- **التقارير:** يومي / أسبوعي (السبت–الجمعة) / شهري / من–إلى. تقرير المحل، والتقرير الإجمالي مع مقارنة المحلات مرتبة من الأكثر ربحاً للأكثر خسارة، ورسوم بيانية. كل الحسابات داخل قاعدة البيانات (RPC).
- **تصدير** PDF (عربي RTL صحيح) وExcel، و**مشاركة واتساب** (Android: ملف PDF، الويب: Web Share، وإلا رابط wa.me بملخص نصي).
- **الدخول برقم الهاتف + كلمة السر** (بدون SMS). المستخدمون: owner / supervisor / shop_user. التسجيل الذاتي مغلق، والمالك ينشئ الحسابات من داخل البرنامج.
- **الأمان:** RLS على كل الجداول، حذف ناعم مع استرجاع للمالك، سجل تعديلات كامل، خروج تلقائي عند الخمول، ترويسات أمان.
- **التصميم:** Glassmorphism فاخر، 5 ثيمات (ذهبي على أسود، بنفسجي ملكي، أزرق ليلي، زمردي، فاتح)، 3 أحجام خط، خط Tajawal، Mobile-first.

---

## هيكل المشروع

```
├── .github/workflows/android.yml     # بناء APK يدوياً (debug + release موقّع اختياري)
├── scripts/prepare-android.mjs       # يجهّز APP_URL قبل cap sync
├── .github/workflows/deploy-supabase.yml  # نشر migrations ودالة admin-users
├── capacitor.config.ts               # إعداد تطبيق Android
├── netlify.toml                      # البناء + إعادة توجيه SPA + ترويسات الأمان (CSP...)
├── index.html
├── public/                           # الأيقونات (favicon + PWA) + offline.html لصفحة انقطاع الاتصال
├── scripts/generate-icons.mjs        # توليد أيقونات PNG من favicon.svg
├── supabase/
│   ├── config.toml
│   ├── migrations/
│   │   ├── 20250101000001_schema.sql          # الجداول والقيود والفهارس
│   │   ├── 20250101000002_security.sql        # دوال الصلاحيات + RLS + السياسات
│   │   ├── 20250101000003_audit_and_writes.sql# سجل التعديلات + دوال الحفظ والحذف والاسترجاع
│   │   ├── 20250101000004_reports.sql         # دوال التقارير + صلاحيات الكائنات
│   │   ├── 20250101000005_seed.sql            # المحلات الخمسة
│   │   └── 20250101000006_phone_login.sql     # عمود رقم الهاتف + make_owner برقم الهاتف
│   ├── functions/admin-users/index.ts         # Edge Function لإدارة المستخدمين (owner فقط)
│   ├── functions/_shared/phone.ts             # توحيد رقم الهاتف — مشترك بين الواجهة والـ Edge Function
│   └── tests/                                 # اختبارات SQL للأمان والمنطق (Postgres محلي)
└── src/
    ├── main.tsx, App.tsx, index.css
    ├── types.ts
    ├── contexts/      # Auth, Settings (الثيم/الخط/الخمول), Toast
    ├── hooks/         # useAsync, usePeriod, useIdleLogout
    ├── components/    # Layout, Guards, ui, Charts, PeriodPicker, Autocomplete, ExportBar, Printable
    ├── lib/
    │   ├── supabase.ts, api.ts, errors.ts, schemas.ts (zod), format.ts, dates.ts, share.ts, summary.ts
    │   ├── phone.ts (+ phone.test.ts)             # يعيد تصدير دالة التوحيد المشتركة
    │   ├── excel/cashier.ts (+ اختبارات)          # قارئ تقرير الكاشير
    │   ├── excel/__fixtures__/                    # ملفات كاشير حقيقية (سومر كنج 25–27/11/2026) للاختبار
    │   └── export/pdf.ts, export/excel.ts
    └── pages/         # Login, Home, Shop, RevenueForm, ImportExcel, ExpenseForm,
                       # OverallReport, Users, AuditLog, Trash, Settings
```

---

## الخطوة 1: إنشاء مشروع Supabase وتشغيل الـ migrations

1. ادخل إلى <https://supabase.com> وأنشئ حساباً، ثم **New project**. اختر اسماً (مثل `naeem-shops-finance`) وكلمة سر قوية لقاعدة البيانات، ومنطقة قريبة (مثل Frankfurt).
2. بعد اكتمال الإنشاء افتح **SQL Editor** ← **New query**.
3. افتح ملفات المجلد `supabase/migrations/` **بالترتيب** (من 1 إلى 6)، وانسخ محتوى كل ملف كاملاً والصقه واضغط **Run**. يجب أن يظهر `Success` لكل ملف.
   - **بديل (Supabase CLI):** `npx supabase login` ثم `npx supabase link --project-ref <REF>` ثم `npx supabase db push`.
4. **إغلاق التسجيل الذاتي (مهم):** من **Authentication ← Sign In / Providers ← Email** أطفئ خيار **Allow new users to sign up**. اترك مزوّد Email مفعّلاً (للدخول).
5. من **Project Settings ← API** انسخ:
   - `Project URL` ← سيكون `VITE_SUPABASE_URL`
   - `anon public` key ← سيكون `VITE_SUPABASE_ANON_KEY`
   - ⚠️ **لا تنسخ `service_role` إلى أي مكان في الواجهة أو GitHub أو Netlify.** هو موجود تلقائياً داخل Edge Functions فقط.

---

## الخطوة 2: نشر Edge Function لإدارة المستخدمين

هذه الدالة هي الطريقة الوحيدة لإنشاء/تعديل/حذف المستخدمين، وتتحقق أن المنادي **owner** فعّال.

على جهاز فيه Node.js:

```bash
npx supabase login
npx supabase link --project-ref <PROJECT_REF>        # REF هو الجزء قبل .supabase.co في الرابط
npx supabase functions deploy admin-users            # يرفع معها تلقائياً الملف المشترك _shared/phone.ts
# (اختياري) تغيير نطاق البريد الداخلي — يجب أن يطابق VITE_LOGIN_DOMAIN في الواجهة:
npx supabase secrets set LOGIN_DOMAIN=phone.naeem-shops.app
# (اختياري) تقييد CORS على موقعك:
npx supabase secrets set ALLOWED_ORIGINS=https://your-site.netlify.app,https://localhost
```

> المتغيرات `SUPABASE_URL` و`SUPABASE_ANON_KEY` و`SUPABASE_SERVICE_ROLE_KEY` تُحقن تلقائياً في الدالة، فلا تضعها أنت.
>
> استخدم الـ CLI للنشر، لأن الدالة تستورد الملف المشترك `supabase/functions/_shared/phone.ts`. محرّر الويب في لوحة Supabase لا يرفعه تلقائياً.

### كيف يعمل الدخول برقم الهاتف؟

- لا يوجد SMS ولا Phone Auth. داخلياً يبقى Supabase على **Email/Password**.
- المستخدم يكتب رقمه بأي صيغة: `07701234567` أو `7701234567` أو `+9647701234567` أو `009647701234567`، مع مسافات أو شرطات، وبالأرقام العربية أيضاً (`٠٧٧٠...`).
- البرنامج يوحّده دائماً إلى `964` + عشرة أرقام تبدأ بـ 7 (مثال: `9647701234567`)، ويتحقق أنه موبايل عراقي (075، 077، 078، 079...).
- ثم يحوّله إلى بريد داخلي: `9647701234567@phone.naeem-shops.app`. **هذا البريد لا يظهر للمستخدم في أي مكان.**
- دالة التوحيد ملف واحد (`supabase/functions/_shared/phone.ts`) تستخدمه الواجهة والـ Edge Function معاً. وفي القاعدة نسخة مطابقة لها (`normalize_iraqi_phone`)، والاختبارات تتأكد أن النسختين تعطيان نفس النتيجة.
- الرقم فريد: لا يمكن تسجيل نفس الرقم لمستخدمين اثنين (فحص في الـ Edge Function + فهرس فريد في القاعدة).

### لماذا النطاق `phone.naeem-shops.app`؟

Supabase Auth يرفض في التحقق الموسّع النطاقات المحجوزة مثل `.local` و`.test` و`.example` و`.invalid`، ونطاقات مثل `example.com` و`test.com`. لذلك اخترنا نطاقاً عادياً. **لن يُرسل إليه أي بريد إطلاقاً**: الحسابات تُنشأ مؤكدة مسبقاً، وتغيير كلمة السر يتم من داخل البرنامج. لذلك لا يلزم أن يكون النطاق موجوداً أو مملوكاً لك.

- إن كان لديك نطاق خاص، يمكنك استخدام نطاق فرعي منه (مثل `users.yourdomain.com`). ضعه في `LOGIN_DOMAIN` (الدالة) و`VITE_LOGIN_DOMAIN` (Netlify وGitHub) **قبل** إنشاء أي حساب، لأن تغييره لاحقاً يمنع الحسابات القديمة من الدخول.
- ⚠️ لا تستخدم زر **Send password recovery** من لوحة Supabase لهذه الحسابات. غيّر كلمات السر من شاشة **المستخدمين** داخل البرنامج.

---

## الخطوة 3: إنشاء أول حساب owner (برقم الهاتف)

مثال: رقم المالك `0770 123 4567`.

**1) حوّل الرقم إلى البريد الداخلي:** احذف الصفر الأول وأضف `964` في البداية، ثم `@phone.naeem-shops.app`:

| الرقم كما تكتبه | البريد الداخلي |
|---|---|
| `0770 123 4567` | `9647701234567@phone.naeem-shops.app` |
| `0780 555 6666` | `9647805556666@phone.naeem-shops.app` |

(إن غيّرت `LOGIN_DOMAIN` فاستخدم نطاقك بعد `@`.)

**2) أنشئ المستخدم في Supabase:** **Authentication ← Users ← Add user ← Create new user**:
- Email: `9647701234567@phone.naeem-shops.app`
- Password: كلمة سر قوية (8 أحرف على الأقل)
- فعّل **Auto Confirm User** ← **Create user**

**3) اجعله مالكاً:** من **SQL Editor** نفّذ (تكتب الرقم بأي صيغة، والدالة توحّده بنفسها):

```sql
select public.make_owner('07701234567', 'أبو أحمد');
-- إن غيّرت LOGIN_DOMAIN:  select public.make_owner('07701234567', 'أبو أحمد', 'users.yourdomain.com');
```

إن لم يجد المستخدم، تظهر رسالة فيها **البريد الذي يجب إنشاؤه بالضبط**. أنشئه بذلك البريد ثم أعد التنفيذ.

**4) ادخل إلى البرنامج:** اكتب رقم الهاتف `07701234567` وكلمة السر.

**5) أنشئ باقي الحسابات من داخل البرنامج:** من **المستخدمون ← مستخدم جديد**: الاسم + رقم الهاتف + كلمة السر + الدور + المحلات. ومن نفس الشاشة يمكنك تغيير كلمة سر أي مستخدم، أو تغيير رقمه، أو تعطيل حسابه.

> دالة `make_owner` لا يمكن مناداتها من الواجهة إطلاقاً، فقط من SQL Editor.

---

## الخطوة 4: التشغيل على جهازك (اختياري)

يحتاج Node.js 20 أو أحدث.

```bash
npm install
cp .env.example .env.local      # ثم ضع قيم VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY
npm run dev                      # يفتح على http://localhost:5173
npm test                         # اختبارات قارئ ملفات الكاشير
npm run build                    # بناء الإنتاج في dist/
```

---

## الخطوة 5: رفع الكود إلى GitHub

1. في GitHub: **New repository** ← الاسم `naeem-shops-finance` ← اختر **Private** ← Create (بدون README).
2. من مجلد المشروع:

```bash
git init
git add .
git commit -m "إجمالي حسابات المطاعم"
git branch -M main
git remote add origin https://github.com/<USERNAME>/naeem-shops-finance.git
git push -u origin main
```

> الملف `.gitignore` يمنع رفع `.env.local` وملفات keystore تلقائياً.

---

## الخطوة 6: ربط Netlify والنشر التلقائي

1. ادخل إلى <https://app.netlify.com> ← **Add new site ← Import an existing project ← GitHub** ← اختر `naeem-shops-finance`.
2. إعدادات البناء تُقرأ تلقائياً من `netlify.toml` (Build: `npm ci && npm run build`، Publish: `dist`).
3. قبل النشر افتح **Site configuration ← Environment variables** وأضف:

| المتغير | القيمة |
|---|---|
| `VITE_SUPABASE_URL` | رابط المشروع من Supabase **فقط**، مثل `https://abcd...xyz.supabase.co` (بدون `/rest/v1/` أو أي مسار) |
| `VITE_SUPABASE_ANON_KEY` | مفتاح anon public |
| `VITE_LOGIN_DOMAIN` | `phone.naeem-shops.app` (أو نفس قيمة LOGIN_DOMAIN في الدالة) |

4. **Deploy site**. بعدها كل `git push` إلى `main` يُنشر تلقائياً (البناء من `netlify.toml`).
5. (اختياري) غيّر اسم الموقع من **Domain management**، وانسخ رابط الموقع النهائي (مثل `https://naeem-shops.netlify.app`). ستحتاجه كـ `APP_URL` لتطبيق Android.

> ⚠️ عند استخدام `APP_URL` يحمّل تطبيق Android الواجهة من Netlify، **فيأخذ إعدادات Supabase من متغيرات Netlify هذه** وليس من أسرار GitHub. لذلك تأكد أنها صحيحة هنا.
>
> البرنامج يصحّح الرابط تلقائياً إن نُسخ مع مسار مثل `/rest/v1/` (كان هذا سبب الخطأ "Invalid path specified in request URL")، لكن الأفضل حفظه صحيحاً.

**تثبيت كـ PWA:** افتح الموقع من الجوال ← قائمة المتصفح ← **إضافة إلى الشاشة الرئيسية**.

---

## الخطوة 7: أسرار GitHub لبناء APK

يُبنى الـ APK عبر GitHub Actions **يدوياً عند الطلب** (لتوفير دقائق Actions)، باستخدام Java 21 وCapacitor 7. افتح المستودع ← **Settings ← Secrets and variables ← Actions ← New repository secret** وأضف:

**إلزامي (لأن عناوين Supabase تُدمج داخل التطبيق):**

| السر | القيمة |
|---|---|
| `VITE_SUPABASE_URL` | رابط المشروع |
| `VITE_SUPABASE_ANON_KEY` | مفتاح anon public |
| `VITE_LOGIN_DOMAIN` | (اختياري) `phone.naeem-shops.app` — نفس قيمة Netlify |
| `APP_URL` | (موصى به) رابط موقعك على Netlify، مثل `https://naeem-shops.netlify.app` — انظر القسم التالي |

بهذا تحصل على **APK debug** يعمل ويمكن تثبيته مباشرة.

> الـ workflow يتحقق من `VITE_SUPABASE_URL` قبل البناء. إذا لم يكن بالشكل `https://<project-ref>.supabase.co`، أو كان فيه مسار زائد مثل `/rest/v1/`، يتوقف البناء برسالة تحدد القيمة الصحيحة التي يجب وضعها.

### التحديث التلقائي عبر Netlify (`APP_URL`)

1. انسخ رابط موقعك على Netlify (من الخطوة 6)، مثل `https://naeem-shops.netlify.app`.
2. في GitHub: **Settings ← Secrets and variables ← Actions ← New repository secret** ← الاسم `APP_URL` والقيمة الرابط (يجب أن يبدأ بـ `https://`).
3. ابنِ APK جديداً مرة واحدة (**Actions ← Build Android APK ← Run workflow**) وثبّته.

بعدها:
- **التطبيق يفتح نسخة Netlify مباشرة.** أي تعديل يُرفع إلى `main` يُنشر على Netlify ويصل للتطبيق عند فتحه التالي، **بدون APK جديد**.
- **عند انقطاع الإنترنت** تظهر صفحة عربية "لا يوجد اتصال بالإنترنت" مع زر **إعادة المحاولة**. التطبيق يعيد المحاولة تلقائياً أيضاً عند عودة الاتصال.
- **تسجيل الدخول والجلسة** يعملان كالمعتاد داخل التطبيق، والجلسة محفوظة مشفّرة على الهاتف.
- **إذا لم تضع `APP_URL`**، يعمل التطبيق من الملفات المضمّنة كما كان (ويحتاج كل تحديث APK جديداً).

**متى أحتاج APK جديداً رغم ذلك؟** فقط عند تغيير أشياء "أصلية" في التطبيق، مثل إضافة plugin جديد لـ Capacitor، أو تغيير الأيقونة أو `APP_URL` نفسه. عندها:
- ابنِ الـ APK مع كتابة اسم إصدار أعلى (مثل `v1.1.0`) في خانة **release_tag**.
- سيظهر للمستخدمين داخل التطبيق تنبيه **"يوجد تحديث جديد"** مع زر **تنزيل**. التنبيه يقارن رقم الإصدار المثبّت بأحدث Release على GitHub، ويعمل لأن المستودع عام.

### الدخول بالبصمة (Android فقط)

- بعد أول دخول برقم الهاتف وكلمة السر: **الإعدادات ← الدخول بالبصمة ← تفعيل** (يطلب البصمة للتأكيد).
- عند فتح التطبيق، أو العودة إليه بعد 30 ثانية أو أكثر في الخلفية، يُطلب **البصمة أو قفل الهاتف** (PIN/نمط). ويوجد زر **استخدام كلمة السر** كبديل.
- عند انتهاء مدة الخمول يُقفل التطبيق بالبصمة بدل تسجيل الخروج.
- الجلسة محفوظة **مشفّرة بمفتاح في Android Keystore**.
- **تسجيل الخروج يُلغي تفعيل البصمة**، ويجب تفعيلها من جديد بعد الدخول التالي.
- في المتصفح لا يظهر هذا الخيار.

**اختياري — APK release موقّع (للتوزيع الدائم والتحديث فوق النسخة القديمة):**

1. أنشئ keystore مرة واحدة على جهازك (يحتاج Java):

```bash
keytool -genkeypair -v -keystore release.jks -alias naeem -keyalg RSA -keysize 2048 -validity 10000
```

احفظ الملف وكلمات السر في مكان آمن. **إذا ضاع لن تستطيع تحديث التطبيق المثبّت.**

2. حوّله إلى نص base64:

```bash
base64 -w 0 release.jks > release.jks.b64        # على macOS: base64 -i release.jks -o release.jks.b64
```

3. أضف الأسرار:

| السر | القيمة |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | محتوى ملف `release.jks.b64` |
| `ANDROID_KEYSTORE_PASSWORD` | كلمة سر الـ keystore |
| `ANDROID_KEY_ALIAS` | `naeem` (أو الاسم الذي اخترته) |
| `ANDROID_KEY_PASSWORD` | كلمة سر المفتاح |

---

### (اختياري) نشر Supabase تلقائياً من GitHub

الملف `.github/workflows/deploy-supabase.yml` يعمل عند كل push إلى `main` يغيّر شيئاً داخل `supabase/`، أو يدوياً من **Actions ← Deploy Supabase ← Run workflow**. ينفّذ ثلاث خطوات:
1. `supabase link`
2. `supabase db push` (يطبّق الـ migrations الجديدة فقط)
3. `supabase functions deploy admin-users --use-api`

أضف هذه الأسرار:

| السر | من أين |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | <https://supabase.com/dashboard/account/tokens> ← Generate new token |
| `SUPABASE_PROJECT_REF` | الجزء قبل `.supabase.co` في رابط المشروع |
| `SUPABASE_DB_PASSWORD` | كلمة سر قاعدة البيانات (Project Settings ← Database) |

> الـ migrations مكتوبة بحيث يمكن إعادة تشغيلها بأمان. لذلك لا مشكلة إن كنت شغّلتها يدوياً من SQL Editor قبل تفعيل هذا النشر.

---

## الخطوة 8: تنزيل الـ APK وتثبيته

- **بناء APK:** المستودع ← **Actions** ← **Build Android APK** ← **Run workflow** ← اختر الفرع `main` ← **Run workflow**. يستغرق البناء نحو 5–8 دقائق.
- **التنزيل:** افتح التشغيل بعد نجاحه ← قسم **Artifacts** في الأسفل ← نزّل الملف المضغوط وفكّه. ستجد `...-debug-N.apk`، و`...-release-N.apk` إن أضفت أسرار keystore.
- **كإصدار رسمي:** عند الضغط على **Run workflow** اكتب اسم إصدار في الخانة (مثل `v1.0.0`). سيظهر في **Releases** مع ملفات الـ APK مرفقة، ويمكن مشاركة الرابط مباشرة.

- **التثبيت على الجوال:** انقل الـ APK إلى الجوال وافتحه، واسمح بـ **التثبيت من مصادر غير معروفة** عند الطلب.

> نسخة debug وrelease موقّعتان بمفتاحين مختلفين: لا يمكن تثبيت إحداهما فوق الأخرى دون حذف الأولى.

---

## الصلاحيات

| الدور | ماذا يرى ويفعل |
|---|---|
| **owner (المالك)** | كل المحلات وكل شيء، إدارة المستخدمين، سجل التعديلات، المحذوفات والاسترجاع. |
| **supervisor (مشرف)** | المحلات التي يحددها المالك فقط، لكل محل: **عرض فقط** أو **عرض + تعديل**. التقرير الإجمالي فقط إذا فعّله المالك (ويشمل محلاته المسموحة). |
| **shop_user (مستخدم محل)** | محل واحد فقط. لا يرى أي محل آخر ولا التقرير الإجمالي. |

كل المستخدمين يدخلون **برقم الهاتف وكلمة السر**.

- تعطيل حساب من شاشة المستخدمين يمنع الدخول فوراً، وحتى لو بقيت له جلسة مفتوحة تمنعه القاعدة من رؤية أي بيانات.
- المصروف المشترك: مستخدم سومر كنج يستطيع إدخال مصروف مشترك، فيُسجَّل نصفه تلقائياً على اللفات (دون أن يرى بيانات اللفات).

---

## استيراد ملف الكاشير (Excel)

من صفحة المحل ← **الإيرادات ← استيراد Excel** ← اختر ملفاً أو عدة ملفات (يوم لكل ملف).

القواعد المطبّقة:

- التاريخ يُستخرج من سطر **From** (صيغة M/D/YYYY).
- سطر الرأس **Category | Item | Item Qty | Total** يُكتشف بالنص، لذلك لا يهم ترتيب الأعمدة أو وجود أعمدة فارغة.
- اسم القسم يُكتب في أول سطر من القسم فقط، والأسطر التالية تتبعه. المجموعة الأولى بلا اسم ← **بدون قسم**.
- أسطر `Item = Total` مجاميع أقسام (لا تُحسب)، وسطر `Category = Total` المجموع الكلي (يُستخدم للتدقيق فقط).
- التذييل `Total Discount` و`Total delivery charge` و`Grand Total` يُقرأ أينما كانت التسمية والقيمة.
- **الإيراد المعتمد = مجموع مبالغ المواد** وليس Grand Total. الفرق مع Grand Total (والخصم وأجور التوصيل) يُعرض ويُحفظ كملاحظة فقط.
- بعد المعاينة تكتب يدوياً **كم منه توصيل وكم آجل**، ثم احفظ يوماً يوماً أو **حفظ الكل**.
- تفاصيل المواد (القسم، المادة، الكمية، المبلغ) تُحفظ لتقارير المبيعات حسب القسم والمادة.

---

## الأمان

- **RLS مفعّل على كل الجداول** بلا استثناء، والسياسات مبنية على دوال `security definer`: `is_owner()` و`can_view_shop()` و`can_edit_shop()` و`can_view_total()`.
- المستخدم المجهول (anon) لا يملك أي صلاحية على أي جدول أو دالة.
- الواجهة لا تحتوي إلا `VITE_SUPABASE_URL` و`VITE_SUPABASE_ANON_KEY`. مفتاح `service_role` داخل الـ Edge Function فقط.
- المبالغ `bigint` بالدينار العراقي (بلا كسور)، مع تحقق zod في الواجهة وقيود `CHECK` في القاعدة (لا سالب، التوصيل + الآجل ≤ الإجمالي، يوم واحد لكل محل).
- **حذف ناعم**: لا أحد يستطيع الحذف النهائي من البرنامج، والمالك يسترجع من صفحة **المحذوفات**.
- **سجل التعديلات** عبر Triggers: من، متى، أي جدول، العملية (إضافة/تعديل/حذف/استرجاع)، والقيم القديمة والجديدة (JSON). وعمليات إدارة المستخدمين تُسجَّل من الـ Edge Function.
- `netlify.toml`: CSP صارم، `X-Frame-Options: DENY`، `Referrer-Policy`، `Permissions-Policy`، HSTS، `nosniff`.
- **خروج تلقائي** بعد مدة خمول يختارها كل مستخدم من الإعدادات (يعمل حتى لو كان التطبيق في الخلفية).

---

## الاختبارات

```bash
npm test     # Vitest: قارئ الكاشير (يشمل 3 ملفات حقيقية لسومر كنج) + توحيد رقم الهاتف
```

ملفات الكاشير الحقيقية في `src/lib/excel/__fixtures__/`، والقيم المتوقعة مثبّتة في `cashier.fixtures.test.ts`:

| اليوم | مجموع المواد | Grand Total | الفرق |
|---|---|---|---|
| 25/11/2026 | 2,792,750 | 2,792,750 | 0 |
| 26/11/2026 | 3,898,000 | 3,902,000 | 4,000 |
| 27/11/2026 | 3,926,500 | 3,922,500 | −4,000 |

اختبارات القاعدة (RLS، القسمة المشتركة، الاستبدال، الاسترجاع، التقارير) على Postgres محلي فارغ:

```bash
PGHOST=localhost PGPORT=5432 PGUSER=postgres ./supabase/tests/run_local_tests.sh
```

> الملف `00_supabase_stub.sql` يحاكي جزء Auth من Supabase للاختبار المحلي فقط — **لا تشغّله على مشروع Supabase الحقيقي**.

---

## حل المشاكل الشائعة

| المشكلة | الحل |
|---|---|
| "تعذر الاتصال بخادم Supabase" والإنترنت يعمل | افتح **تفاصيل التشخيص** تحت رسالة الخطأ. إذا كان `host` مثل `project_ref.supabase.co` أو أي قيمة توضيحية، فقيمة `VITE_SUPABASE_URL` في Netlify ليست رابط مشروعك. ضع **Project URL** الحقيقي (Supabase ← Project Settings ← API) ثم **Trigger deploy**. البناء على Netlify وGitHub يرفض الآن هذه القيم تلقائياً. |
| مفتاح `sb_publishable_...` | مدعوم. ضعه في `VITE_SUPABASE_ANON_KEY`. **لا تضع أبداً** `sb_secret_...` في الواجهة، فالبناء يرفضه. |
| "Invalid path specified in request URL" | `VITE_SUPABASE_URL` محفوظ مع مسار (مثل `/rest/v1/`). البرنامج يصحّحه تلقائياً الآن. صحّح القيمة في Netlify وGitHub Secrets إلى `https://<ref>.supabase.co` فقط. |
| التطبيق لا يتحدث بعد نشر تعديل | تأكد أن الـ APK مبني مع `APP_URL`، وأن نشر Netlify نجح. أغلق التطبيق تماماً وافتحه من جديد. |
| شاشة "الإعداد غير مكتمل" | متغيرات `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` غير موجودة في Netlify أو `.env.local`. بعد إضافتها أعد النشر (**Trigger deploy**). |
| "الحساب غير مُعدّ بعد" عند الدخول | المستخدم موجود في Auth بدون ملف. للمالك الأول نفّذ `make_owner`، والباقون يُنشؤون من شاشة المستخدمين. |
| "رقم الهاتف أو كلمة السر غير صحيحة" والرقم صحيح | تأكد أن `VITE_LOGIN_DOMAIN` (Netlify/GitHub) يطابق `LOGIN_DOMAIN` (الدالة) والنطاق المستخدم عند إنشاء المالك. |
| خطأ عند إنشاء مستخدم | تأكد من نشر `admin-users` بالـ CLI. "رقم الهاتف مسجّل" يعني أن الرقم مستخدم لحساب آخر. |
| فشل بناء APK بخطأ الأسرار | أضف `VITE_SUPABASE_URL` و`VITE_SUPABASE_ANON_KEY` في GitHub Secrets. |
| ملف Excel لم يُقرأ | تأكد أنه تقرير **Sales By Menu Category By Item** وفيه سطر الرأس `Category / Item / Total`. يمكن اختيار التاريخ يدوياً إن لم يُعثر على سطر From. |

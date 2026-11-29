#!/usr/bin/env bash
# يفك ترميز ANDROID_KEYSTORE_BASE64 إلى ملف keystore بطريقة متسامحة مع أخطاء النسخ من الهاتف:
#  - يحذف المسافات والأسطر الجديدة و\r والتاب
#  - يحذف بادئة "ANDROID_KEYSTORE_BASE64=" وعلامات التنصيص إن وُجدت
#  - يحوّل base64url (- و _) إلى base64 العادي، ويحذف أي حرف غير مرئي، ويُكمل الحشو (=)
# ثم يتحقق أن الملف keystore صالح وأن كلمة السر والاسم صحيحان.
# لا يطبع القيمة أبداً — فقط أطوالاً وبصمة الشهادة العامة.
#
# الاستخدام: scripts/decode-keystore.sh <ملف الإخراج>
# المتغيرات: ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS
#            EXPECTED_KEYSTORE_B64_LEN (اختياري: الطول المتوقع للتشخيص)
set -uo pipefail

OUT="${1:?usage: decode-keystore.sh <output.jks>}"
RAW="${ANDROID_KEYSTORE_BASE64-}"
EXPECTED="${EXPECTED_KEYSTORE_B64_LEN:-}"

V="$(printf '%s' "$RAW" | tr -d ' \t\r\n')"
V="${V#ANDROID_KEYSTORE_BASE64=}"
V="${V#ANDROID_KEYSTORE_BASE64:}"
V="${V#\"}"; V="${V%\"}"; V="${V#\'}"; V="${V%\'}"
V="$(printf '%s' "$V" | tr -- '-_' '+/' | LC_ALL=C tr -cd 'A-Za-z0-9+/=')"
# '=' مسموح في الآخر فقط
V="${V%%=*}"
while [ $(( ${#V} % 4 )) -ne 0 ]; do V="${V}="; done

report() {
  echo "  الطول المستلم (كما في السر): ${#RAW} حرفاً"
  echo "  الطول بعد التنظيف: ${#V} حرفاً"
  if [ -n "$EXPECTED" ]; then
    echo "  الطول المتوقع: $EXPECTED حرفاً"
    if [ "${#V}" -lt "$EXPECTED" ]; then echo "  ⇐ القيمة ناقصة $(( EXPECTED - ${#V} )) حرفاً: غالباً لم يُنسخ السطر كاملاً"; fi
    if [ "${#V}" -gt "$EXPECTED" ]; then echo "  ⇐ القيمة أطول من المتوقع بـ $(( ${#V} - EXPECTED )) حرفاً: ربما نُسخ نص إضافي"; fi
  fi
}

if [ -z "$V" ] || [ "$V" = "====" ]; then
  echo "::error title=ANDROID_KEYSTORE_BASE64 فارغ::السر غير موجود أو لا يحتوي أحرف base64"
  report; exit 1
fi

if ! printf '%s' "$V" | base64 -d > "$OUT" 2>/dev/null; then
  echo "::error title=تعذر فك ANDROID_KEYSTORE_BASE64::القيمة ليست base64 صالحاً"
  report; rm -f "$OUT"; exit 1
fi

SIZE=$(wc -c < "$OUT")
echo "✓ فُك الترميز: ${#V} حرفاً ← ملف keystore بحجم $SIZE بايت"
[ -n "$EXPECTED" ] && [ "${#V}" -ne "$EXPECTED" ] && echo "::warning::طول القيمة ${#V} يختلف عن المتوقع $EXPECTED"

# التحقق أن الملف keystore فعلاً وأن كلمة السر والاسم صحيحان
if ! LIST="$(keytool -list -v -keystore "$OUT" -storepass "${ANDROID_KEYSTORE_PASSWORD-}" -alias "${ANDROID_KEY_ALIAS-}" 2>&1)"; then
  if printf '%s' "$LIST" | grep -qi "password was incorrect\|keystore password was incorrect\|tag number over 30\|mac check"; then
    echo "::error title=كلمة سر الـ keystore خاطئة::ANDROID_KEYSTORE_PASSWORD لا يطابق الملف (أو الملف تالف من النسخ)"
  elif printf '%s' "$LIST" | grep -qi "does not exist"; then
    echo "::error title=اسم المفتاح خاطئ::ANDROID_KEY_ALIAS غير موجود في الـ keystore (المتوقع: naeem)"
  else
    echo "::error title=الملف ليس keystore صالحاً::$(printf '%s' "$LIST" | grep -v 'Picked up' | head -1)"
  fi
  report; rm -f "$OUT"; exit 1
fi
echo "✓ كلمة السر والاسم صحيحان"
printf '%s\n' "$LIST" | grep -E "SHA256:" | head -1 | sed 's/^[[:space:]]*/  بصمة الشهادة (عامة، للمقارنة): /'

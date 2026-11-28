import { BiometricAuth, BiometryError, BiometryErrorType } from '@aparajita/capacitor-biometric-auth';
import { isAndroid, hasNativePlugin } from './platform';
import { secureGet, secureRemove, secureSet, secureStorageAvailable } from './secureStorage';

/** يخزّن معرّف المستخدم الذي فعّل البصمة (في التخزين الآمن) */
const FLAG_KEY = 'biometric-user';

export type BiometricResult = 'ok' | 'cancel' | 'error';

/** البصمة على Android فقط، وتحتاج الـ plugins داخل الـ APK */
export function biometricPossible(): boolean {
  return isAndroid && secureStorageAvailable && hasNativePlugin('BiometricAuthNative');
}

/** هل الهاتف فيه بصمة/وجه أو على الأقل قفل شاشة (PIN/نمط/كلمة سر)؟ */
export async function biometricStatus(): Promise<{ supported: boolean; message?: string }> {
  if (!biometricPossible()) return { supported: false };
  try {
    const r = await BiometricAuth.checkBiometry();
    if (r.isAvailable || r.deviceIsSecure) return { supported: true };
    return { supported: false, message: 'فعّل البصمة أو قفل الشاشة في إعدادات الهاتف أولاً' };
  } catch {
    return { supported: false };
  }
}

export async function authenticateBiometric(reason = 'افتح التطبيق بالبصمة أو قفل الهاتف'): Promise<BiometricResult> {
  try {
    await BiometricAuth.authenticate({
      reason,
      cancelTitle: 'إلغاء',
      allowDeviceCredential: true, // يسمح بقفل الهاتف (PIN/نمط) كبديل للبصمة
      androidTitle: 'إجمالي حسابات المطاعم',
      androidSubtitle: reason,
      androidConfirmationRequired: false,
    });
    return 'ok';
  } catch (e) {
    if (e instanceof BiometryError) {
      if (
        e.code === BiometryErrorType.userCancel ||
        e.code === BiometryErrorType.appCancel ||
        e.code === BiometryErrorType.systemCancel ||
        e.code === BiometryErrorType.userFallback
      ) {
        return 'cancel';
      }
    }
    return 'error';
  }
}

export async function isBiometricEnabledFor(userId: string | null | undefined): Promise<boolean> {
  if (!userId || !biometricPossible()) return false;
  return (await secureGet(FLAG_KEY)) === userId;
}

/** التفعيل يتطلب نجاح البصمة أولاً */
export async function enableBiometric(userId: string): Promise<BiometricResult> {
  const r = await authenticateBiometric('أكّد هويتك لتفعيل الدخول بالبصمة');
  if (r === 'ok') await secureSet(FLAG_KEY, userId);
  return r;
}

export async function disableBiometric(): Promise<void> {
  await secureRemove(FLAG_KEY);
}

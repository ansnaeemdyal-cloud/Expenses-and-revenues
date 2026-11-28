import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { hasNativePlugin } from './platform';

/** التخزين الآمن متاح فقط داخل تطبيق Android الذي يحتوي الـ plugin (مشفّر بمفتاح في Android Keystore) */
export const secureStorageAvailable = hasNativePlugin('SecureStorage');

export async function secureGet(key: string): Promise<string | null> {
  if (!secureStorageAvailable) return null;
  try {
    return await SecureStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function secureSet(key: string, value: string): Promise<void> {
  if (!secureStorageAvailable) return;
  await SecureStorage.setItem(key, value);
}

export async function secureRemove(key: string): Promise<void> {
  if (!secureStorageAvailable) return;
  try {
    await SecureStorage.removeItem(key);
  } catch {
    /* تجاهل */
  }
}

/**
 * مخزن جلسة Supabase: على Android تُحفظ الجلسة مشفّرة في Keystore بدل localStorage.
 * في المتصفح (أو APK قديم بدون الـ plugin) يُرجع undefined فيستخدم Supabase التخزين الافتراضي.
 */
export const authStorage = secureStorageAvailable
  ? {
      async getItem(key: string): Promise<string | null> {
        const value = await secureGet(key);
        if (value != null) return value;
        // ترحيل جلسة قديمة من localStorage (نسخ سابقة من التطبيق) ثم حذفها
        try {
          const legacy = localStorage.getItem(key);
          if (legacy != null) {
            await secureSet(key, legacy);
            localStorage.removeItem(key);
          }
          return legacy;
        } catch {
          return null;
        }
      },
      setItem: (key: string, value: string) => secureSet(key, value),
      removeItem: (key: string) => secureRemove(key),
    }
  : undefined;

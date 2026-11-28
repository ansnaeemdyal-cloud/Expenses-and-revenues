import { Capacitor } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();
export const isAndroid = Capacitor.getPlatform() === 'android';

/**
 * هل الـ plugin موجود فعلاً في الـ APK المثبّت؟
 * مهم لأن الواجهة قد تُحمَّل من Netlify (server.url) وهي أحدث من الـ APK القديم.
 */
export function hasNativePlugin(name: string): boolean {
  return isNative && Capacitor.isPluginAvailable(name);
}

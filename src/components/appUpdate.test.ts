import { describe, expect, it } from 'vitest';
import { parseApkFileName } from './AppUpdateAdmin';

describe('parseApkFileName', () => {
  it('يقرأ الإصدار من اسم ملف GitHub Actions', () => {
    expect(parseApkFileName('naeem-shops-finance-v1.2.0-code15.apk')).toEqual({ versionName: '1.2.0', versionCode: 15 });
    expect(parseApkFileName('app.apk')).toEqual({ versionName: null, versionCode: null });
  });
});

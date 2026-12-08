import { describe, expect, it } from 'vitest';
import { injetarIntentFilterOAuth } from '../scripts/configurar-android-oauth.mjs';

const MANIFEST_CAPACITOR_EXEMPLO = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:allowBackup="true"
        android:label="@string/app_name">
        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>`;

describe('configurar-android-oauth', () => {
  it('injeta o intent-filter com scheme com.delogofin.mobile na MainActivity', () => {
    const resultado = injetarIntentFilterOAuth(MANIFEST_CAPACITOR_EXEMPLO);

    expect(resultado).toContain('android:scheme="com.delogofin.mobile"');
    expect(resultado).toContain('android.intent.action.VIEW');
    expect(resultado).toContain('android.intent.category.BROWSABLE');
    expect(resultado).toContain('</activity>');
  });

  it('é idempotente e não duplica o intent-filter ao rodar duas vezes', () => {
    const primeira = injetarIntentFilterOAuth(MANIFEST_CAPACITOR_EXEMPLO);
    const segunda = injetarIntentFilterOAuth(primeira);

    expect(segunda).toBe(primeira);
    const ocorrencias = segunda.match(/android:scheme="com\.delogofin\.mobile"/g) ?? [];
    expect(ocorrencias).toHaveLength(1);
  });
});

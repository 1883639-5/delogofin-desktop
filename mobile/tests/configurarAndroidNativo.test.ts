import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  aplicarIconesAndroid,
  atualizarBuildGradleAndroid,
  calcularVersionCode,
  gerarAppUpdaterPluginJava,
  gerarMainActivityJava,
  gerarOAuthLoopbackPluginJava,
  gerarQuickAddWidgetProviderJava,
  gerarRecursosXmlWidget,
  injetarManifestoAndroid,
  injetarStringsWidget,
} from '../scripts/configurar-android-nativo.mjs';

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

const STRINGS_EXEMPLO = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">DelogoFin</string>
</resources>`;

describe('configurar-android-nativo', () => {
  it('injeta intent-filter de deep link e receiver do Widget 2x1 de forma idempotente', () => {
    const primeiro = injetarManifestoAndroid(MANIFEST_CAPACITOR_EXEMPLO);

    expect(primeiro).toContain('android:scheme="com.delogofin.mobile"');
    expect(primeiro).toContain('android:name=".QuickAddWidgetProvider"');
    expect(primeiro).toContain('android.appwidget.action.APPWIDGET_UPDATE');
    expect(primeiro).toContain('@xml/widget_quick_add_info');
    expect(primeiro).toContain('android.permission.REQUEST_INSTALL_PACKAGES');

    const segundo = injetarManifestoAndroid(primeiro);
    expect(segundo).toBe(primeiro);
  });

  it('injeta descrição do widget em strings.xml de forma idempotente', () => {
    const primeiro = injetarStringsWidget(STRINGS_EXEMPLO);
    expect(primeiro).toContain('name="widget_quick_add_desc"');
    expect(injetarStringsWidget(primeiro)).toBe(primeiro);
  });

  it('gera classes Java para MainActivity, OAuthLoopbackPlugin e QuickAddWidgetProvider', () => {
    const main = gerarMainActivityJava();
    expect(main).toContain('package com.delogofin.mobile;');
    expect(main).toContain('registerPlugin(OAuthLoopbackPlugin.class);');
    expect(main).toContain('registerPlugin(AppUpdaterPlugin.class);');

    const updater = gerarAppUpdaterPluginJava();
    expect(updater).toContain('@CapacitorPlugin(name = "AppUpdater")');
    expect(updater).toContain('FileProvider.getUriForFile');
    expect(updater).toContain('Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES');
    expect(updater).toContain('application/vnd.android.package-archive');
    expect(updater).toContain('abrirConexaoComRedirects');
    expect(updater).toContain('header[0] == 0x50 && header[1] == 0x4B');

    const oauth = gerarOAuthLoopbackPluginJava();
    expect(oauth).toContain('@CapacitorPlugin(name = "OAuthLoopback")');
    expect(oauth).toContain('InetAddress.getByName("127.0.0.1")');
    expect(oauth).toContain('newCachedThreadPool');
    expect(oauth).toContain('setSoTimeout(5000)');
    expect(oauth).toContain('AtomicBoolean');
    expect(oauth).toContain('FLAG_ACTIVITY_CLEAR_TOP');
    expect(oauth).toContain('intent://oauth-done#Intent;scheme=com.delogofin.mobile');

    const widget = gerarQuickAddWidgetProviderJava();
    expect(widget).toContain('com.delogofin.mobile://novo?tipo=despesa');
    expect(widget).toContain('com.delogofin.mobile://novo?tipo=receita');
    expect(widget).toContain('com.delogofin.mobile://novo?tipo=cartao');
    expect(widget).toContain('btn_widget_despesa');
    expect(widget).toContain('btn_widget_receita');
    expect(widget).toContain('btn_widget_cartao');
  });

  it('gera recursos XML completos para o Widget 2x1', () => {
    const recursos = gerarRecursosXmlWidget();

    expect(recursos['xml/widget_quick_add_info.xml']).toContain('android:targetCellWidth="2"');
    expect(recursos['xml/widget_quick_add_info.xml']).toContain('android:targetCellHeight="1"');
    expect(recursos['layout/widget_quick_add.xml']).toContain('btn_widget_despesa');
    expect(recursos['layout/widget_quick_add.xml']).toContain('btn_widget_receita');
    expect(recursos['layout/widget_quick_add.xml']).toContain('btn_widget_cartao');
    expect(recursos['drawable/widget_bg.xml']).toBeTruthy();
    expect(recursos['drawable/ic_widget_card.xml']).toBeTruthy();
    expect(recursos['values/ic_launcher_background.xml']).toContain('#0F1519');
    expect(recursos['mipmap-anydpi-v26/ic_launcher.xml']).toContain('@mipmap/ic_launcher_foreground');
    expect(recursos['mipmap-anydpi-v26/ic_launcher_round.xml']).toContain('@mipmap/ic_launcher_foreground');
  });

  it('copia ícones PNG oficiais para res/mipmap-* e remove foreground vetorial padrão', () => {
    const tmpRes = fs.mkdtempSync(path.join(os.tmpdir(), 'delogofin-icons-'));
    try {
      const drawableDir = path.join(tmpRes, 'drawable-v24');
      fs.mkdirSync(drawableDir, { recursive: true });
      const antigoXml = path.join(drawableDir, 'ic_launcher_foreground.xml');
      fs.writeFileSync(antigoXml, '<vector />', 'utf8');

      const origemIcons = path.resolve(process.cwd(), 'assets/android-icons');
      const copiados = aplicarIconesAndroid(origemIcons, tmpRes);

      expect(copiados).toBe(15);
      expect(fs.existsSync(antigoXml)).toBe(false);
      expect(fs.existsSync(path.join(tmpRes, 'mipmap-xxxhdpi', 'ic_launcher.png'))).toBe(true);
      expect(fs.existsSync(path.join(tmpRes, 'mipmap-xxxhdpi', 'ic_launcher_round.png'))).toBe(true);
      expect(fs.existsSync(path.join(tmpRes, 'mipmap-xxxhdpi', 'ic_launcher_foreground.png'))).toBe(true);
    } finally {
      fs.rmSync(tmpRes, { recursive: true, force: true });
    }
  });

  it('calcula versionCode e atualiza build.gradle com signingConfigs opcional de forma idempotente', () => {
    expect(calcularVersionCode('1.5.1')).toBe(10501);
    expect(calcularVersionCode('2.0.10')).toBe(20010);

    const gradleExemplo = `android {
    defaultConfig {
        versionCode 1
        versionName "1.0"
    }
    buildTypes {
        release {
            minifyEnabled false
        }
    }
}`;

    const primeiro = atualizarBuildGradleAndroid(gradleExemplo, '1.5.1');
    expect(primeiro).toContain('versionCode 10501');
    expect(primeiro).toContain('versionName "1.5.1"');
    expect(primeiro).toContain('signingConfigs');
    expect(primeiro).toContain('signingConfig signingConfigs.release');

    const segundo = atualizarBuildGradleAndroid(primeiro, '1.5.1');
    expect(segundo).toBe(primeiro);
  });
});

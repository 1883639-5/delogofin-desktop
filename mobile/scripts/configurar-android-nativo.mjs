import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PACKAGE_ID = 'com.delogofin.mobile';
const PACKAGE_DIR = 'com/delogofin/mobile';

const INTENT_FILTER_DEEP_LINK = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${PACKAGE_ID}" />
            </intent-filter>`;

const WIDGET_RECEIVER_XML = `
        <receiver
            android:name=".QuickAddWidgetProvider"
            android:label="DelogoFin Rápido"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/widget_quick_add_info" />
        </receiver>`;

/**
 * Injeta o `<intent-filter>` de deep link (`com.delogofin.mobile://...`) na MainActivity
 * e o `<receiver>` do Widget 2x1 no `AndroidManifest.xml`, de forma idempotente.
 * @param {string} manifestXml
 * @returns {string}
 */
export function injetarManifestoAndroid(manifestXml) {
  let xml = manifestXml;

  if (!xml.includes(`android:scheme="${PACKAGE_ID}"`)) {
    const idxActivity = xml.indexOf('</activity>');
    if (idxActivity === -1) {
      throw new Error('Tag </activity> não encontrada em AndroidManifest.xml.');
    }
    xml =
      xml.slice(0, idxActivity) +
      INTENT_FILTER_DEEP_LINK +
      '\n        ' +
      xml.slice(idxActivity);
  }

  if (!xml.includes('QuickAddWidgetProvider')) {
    const idxApp = xml.lastIndexOf('</application>');
    if (idxApp === -1) {
      throw new Error('Tag </application> não encontrada em AndroidManifest.xml.');
    }
    xml = xml.slice(0, idxApp) + WIDGET_RECEIVER_XML + '\n    ' + xml.slice(idxApp);
  }

  if (!xml.includes('android.permission.REQUEST_INSTALL_PACKAGES')) {
    const idxManifest = xml.lastIndexOf('</manifest>');
    if (idxManifest === -1) {
      throw new Error('Tag </manifest> não encontrada em AndroidManifest.xml.');
    }
    xml =
      xml.slice(0, idxManifest) +
      '    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n' +
      xml.slice(idxManifest);
  }

  return xml;
}

/**
 * Injeta a descrição do widget em `res/values/strings.xml`, de forma idempotente.
 * @param {string} stringsXml
 * @returns {string}
 */
export function injetarStringsWidget(stringsXml) {
  if (stringsXml.includes('widget_quick_add_desc')) {
    return stringsXml;
  }
  const idx = stringsXml.lastIndexOf('</resources>');
  if (idx === -1) {
    throw new Error('Tag </resources> não encontrada em strings.xml.');
  }
  return (
    stringsXml.slice(0, idx) +
    '    <string name="widget_quick_add_desc">Lançar despesa, receita ou compra no cartão rapidamente</string>\n' +
    stringsXml.slice(idx)
  );
}

/**
 * @returns {string}
 */
export function gerarMainActivityJava() {
  return `package ${PACKAGE_ID};

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OAuthLoopbackPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
}

/**
 * Gera o plugin nativo `AppUpdaterPlugin.java` para baixar o APK de atualização
 * no cache do app e abrir o instalador nativo do Android via FileProvider.
 * @returns {string}
 */
export function gerarAppUpdaterPluginJava() {
  return `package ${PACKAGE_ID};

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final String DEFAULT_APK_NAME = "DelogoFin-Mobile.apk";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String urlStr = call.getString("url", "");
        String rawName = call.getString("fileName", DEFAULT_APK_NAME);
        String fileName = (rawName == null || rawName.trim().isEmpty()) ? DEFAULT_APK_NAME : new File(rawName).getName();

        if (urlStr == null || !urlStr.startsWith("https://")) {
            call.reject("URL de atualização inválida. É necessário usar HTTPS.");
            return;
        }

        executor.execute(() -> {
            File updatesDir = new File(getContext().getCacheDir(), "updates");
            if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                call.reject("Não foi possível preparar a pasta de cache para atualização.");
                return;
            }

            File tempFile = new File(updatesDir, fileName + ".part");
            File finalFile = new File(updatesDir, fileName);
            HttpURLConnection conn = null;

            try {
                conn = abrirConexaoComRedirects(urlStr, 5);
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("Falha ao baixar atualização (HTTP " + status + ").");
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                long receivedBytes = 0;
                long ultimoEmitMs = 0;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(tempFile)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        receivedBytes += read;
                        long agora = System.currentTimeMillis();
                        if (totalBytes > 0 && (agora - ultimoEmitMs >= 150 || receivedBytes >= totalBytes)) {
                            ultimoEmitMs = agora;
                            int percent = (int) Math.min(100, Math.round((receivedBytes * 100.0) / totalBytes));
                            emitirProgresso(percent, receivedBytes, totalBytes);
                        }
                    }
                    out.flush();
                }

                if (!validarArquivoApk(tempFile)) {
                    if (tempFile.exists()) {
                        tempFile.delete();
                    }
                    call.reject("O arquivo APK baixado está corrompido ou inválido.");
                    return;
                }

                if (finalFile.exists() && !finalFile.delete()) {
                    call.reject("Não foi possível substituir o APK anterior no cache.");
                    return;
                }
                if (!tempFile.renameTo(finalFile)) {
                    call.reject("Não foi possível finalizar o arquivo APK baixado.");
                    return;
                }

                emitirProgresso(100, receivedBytes, totalBytes > 0 ? totalBytes : receivedBytes);
                String resultado = abrirInstalador(getContext(), finalFile);
                JSObject ret = new JSObject();
                ret.put("status", resultado);
                call.resolve(ret);
            } catch (Exception e) {
                if (tempFile.exists()) {
                    tempFile.delete();
                }
                call.reject("Erro ao baixar atualização: " + e.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        File finalFile = new File(new File(getContext().getCacheDir(), "updates"), DEFAULT_APK_NAME);
        if (!finalFile.exists() || !validarArquivoApk(finalFile)) {
            JSObject ret = new JSObject();
            ret.put("status", "missing_file");
            call.resolve(ret);
            return;
        }
        try {
            String resultado = abrirInstalador(getContext(), finalFile);
            JSObject ret = new JSObject();
            ret.put("status", resultado);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Erro ao abrir instalador do Android: " + e.getMessage());
        }
    }

    private HttpURLConnection abrirConexaoComRedirects(String urlStr, int maxRedirects) throws IOException {
        String atual = urlStr;
        for (int i = 0; i <= maxRedirects; i++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(atual).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("User-Agent", "DelogoFin-Mobile");

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_SEE_OTHER
                || code == 307
                || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IOException("Redirecionamento sem destino.");
                }
                atual = new URL(new URL(atual), location).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("Muitos redirecionamentos ao baixar APK.");
    }

    private boolean validarArquivoApk(File file) {
        if (file == null || !file.exists() || file.length() < 100000) {
            return false;
        }
        byte[] header = new byte[2];
        try (FileInputStream fis = new FileInputStream(file)) {
            if (fis.read(header) < 2) {
                return false;
            }
        } catch (IOException e) {
            return false;
        }
        return header[0] == 0x50 && header[1] == 0x4B;
    }

    private String abrirInstalador(Context context, File apkFile) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && !context.getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + context.getPackageName())
            );
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(permIntent);
            return "needs_permission";
        }

        Uri apkUri = FileProvider.getUriForFile(
            context,
            context.getPackageName() + ".fileprovider",
            apkFile
        );
        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        context.startActivity(installIntent);
        return "installing";
    }

    private void emitirProgresso(int percent, long receivedBytes, long totalBytes) {
        JSObject payload = new JSObject();
        payload.put("percent", percent);
        payload.put("receivedBytes", receivedBytes);
        payload.put("totalBytes", totalBytes);
        notifyListeners("downloadProgress", payload);
    }
}
`;
}

/**
 * Converte versão semver (ex.: '1.5.1') em versionCode inteiro (ex.: 10501).
 * @param {string} versao
 * @returns {number}
 */
export function calcularVersionCode(versao) {
  const match = String(versao ?? '').match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return 10001;
  return Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]);
}

/**
 * Atualiza `versionCode`, `versionName` e injeta `signingConfigs.release` opcional
 * em `android/app/build.gradle` de forma idempotente.
 * @param {string} gradleContent
 * @param {string} versao
 * @returns {string}
 */
export function atualizarBuildGradleAndroid(gradleContent, versao) {
  const versionCode = calcularVersionCode(versao);
  let out = gradleContent
    .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
    .replace(/versionName\s+"[^"]*"/, `versionName "${versao}"`);

  if (!out.includes('signingConfigs')) {
    const signingBlock = `    signingConfigs {
        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
`;
    const idxBuildTypes = out.indexOf('    buildTypes {');
    if (idxBuildTypes !== -1) {
      out = out.slice(0, idxBuildTypes) + signingBlock + out.slice(idxBuildTypes);
    }
  }

  if (!out.includes('signingConfig signingConfigs.release')) {
    out = out.replace(
      /buildTypes\s*\{\s*\n\s*release\s*\{/,
      (m) =>
        `${m}\n            if (System.getenv("ANDROID_KEYSTORE_PATH")) {\n                signingConfig signingConfigs.release\n            }`
    );
  }

  return out;
}

/**
 * @returns {string}
 */
export function gerarOAuthLoopbackPluginJava() {
  return `package ${PACKAGE_ID};

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "OAuthLoopback")
public class OAuthLoopbackPlugin extends Plugin {
    private ServerSocket serverSocket;
    private int currentPort = 0;
    private final ExecutorService acceptExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService clientExecutor = Executors.newCachedThreadPool();

    @PluginMethod
    public void startServer(PluginCall call) {
        fecharServidorSilencioso();
        try {
            serverSocket = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
            serverSocket.setSoTimeout(180000);
            currentPort = serverSocket.getLocalPort();

            JSObject ret = new JSObject();
            ret.put("port", currentPort);
            ret.put("redirectUri", "http://127.0.0.1:" + currentPort + "/callback");
            call.resolve(ret);
        } catch (IOException e) {
            call.reject("Não foi possível iniciar o servidor OAuth local: " + e.getMessage());
        }
    }

    @PluginMethod
    public void waitForCallback(PluginCall call) {
        final ServerSocket ss = this.serverSocket;
        final int port = this.currentPort;
        if (ss == null || ss.isClosed()) {
            call.reject("Servidor OAuth local não está ativo.");
            return;
        }

        final AtomicBoolean concluido = new AtomicBoolean(false);

        acceptExecutor.execute(() -> {
            try {
                while (!concluido.get() && !ss.isClosed()) {
                    final Socket client = ss.accept();
                    clientExecutor.execute(() -> processarCliente(client, port, call, concluido));
                }
            } catch (IOException e) {
                if (!concluido.getAndSet(true)) {
                    call.reject("Erro aguardando retorno do Google: " + e.getMessage());
                }
            } finally {
                fecharServidorSilencioso();
            }
        });
    }

    private void processarCliente(Socket client, int port, PluginCall call, AtomicBoolean concluido) {
        try (Socket socket = client) {
            socket.setSoTimeout(5000);
            BufferedReader reader = new BufferedReader(
                new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8)
            );
            String requestLine = reader.readLine();
            if (requestLine == null || requestLine.isEmpty()) {
                return;
            }

            String line;
            while ((line = reader.readLine()) != null && !line.isEmpty()) {
                // Consome cabeçalhos HTTP
            }

            String[] parts = requestLine.split(" ");
            String reqPath = parts.length >= 2 ? parts[1] : "/";

            if (!reqPath.startsWith("/callback")) {
                OutputStream outEmpty = socket.getOutputStream();
                outEmpty.write("HTTP/1.1 204 No Content\\r\\nConnection: close\\r\\n\\r\\n".getBytes(StandardCharsets.UTF_8));
                outEmpty.flush();
                return;
            }

            String html = "<!DOCTYPE html><html lang=\\"pt-BR\\"><head><meta charset=\\"utf-8\\">"
                + "<meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1\\">"
                + "<title>DelogoFin</title></head>"
                + "<body style=\\"font-family:sans-serif;text-align:center;padding:36px 20px;background:#0c1216;color:#f1f6f4;\\">"
                + "<h2 style=\\"margin-bottom:8px;\\">Google Drive conectado!</h2>"
                + "<p style=\\"color:#8ea19b;margin-bottom:24px;\\">Pode voltar ao DelogoFin agora.</p>"
                + "<a href=\\"intent://oauth-done#Intent;scheme=${PACKAGE_ID};package=${PACKAGE_ID};end\\" "
                + "style=\\"display:inline-block;padding:14px 24px;border-radius:14px;background:#1f8a6e;color:#fff;text-decoration:none;font-weight:bold;\\">"
                + "Voltar para o DelogoFin</a>"
                + "</body></html>";

            byte[] bodyBytes = html.getBytes(StandardCharsets.UTF_8);
            String headers = "HTTP/1.1 200 OK\\r\\n"
                + "Content-Type: text/html; charset=utf-8\\r\\n"
                + "Content-Length: " + bodyBytes.length + "\\r\\n"
                + "Connection: close\\r\\n\\r\\n";

            OutputStream out = socket.getOutputStream();
            out.write(headers.getBytes(StandardCharsets.UTF_8));
            out.write(bodyBytes);
            out.flush();

            if (concluido.compareAndSet(false, true)) {
                JSObject ret = new JSObject();
                ret.put("url", "http://127.0.0.1:" + port + reqPath);
                call.resolve(ret);

                if (getActivity() != null) {
                    getActivity().runOnUiThread(() -> {
                        try {
                            Intent bringToFront = new Intent(getContext(), MainActivity.class);
                            bringToFront.addFlags(
                                Intent.FLAG_ACTIVITY_NEW_TASK |
                                Intent.FLAG_ACTIVITY_CLEAR_TOP |
                                Intent.FLAG_ACTIVITY_SINGLE_TOP
                            );
                            getActivity().startActivity(bringToFront);
                        } catch (Exception ignored) {
                        }
                    });
                }

                fecharServidorSilencioso();
            }
        } catch (IOException ignored) {
            // Ignora sockets preconnect ociosos do Chrome que fecham ou dão timeout sem enviar requisição
        }
    }

    @PluginMethod
    public void stopServer(PluginCall call) {
        fecharServidorSilencioso();
        call.resolve();
    }

    private void fecharServidorSilencioso() {
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException ignored) {
            }
            serverSocket = null;
        }
    }
}
`;
}

/**
 * @returns {string}
 */
export function gerarQuickAddWidgetProviderJava() {
  return `package ${PACKAGE_ID};

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

public class QuickAddWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_add);

            views.setOnClickPendingIntent(
                R.id.btn_widget_despesa,
                criarPendingIntent(context, 101, "${PACKAGE_ID}://novo?tipo=despesa")
            );
            views.setOnClickPendingIntent(
                R.id.btn_widget_receita,
                criarPendingIntent(context, 102, "${PACKAGE_ID}://novo?tipo=receita")
            );
            views.setOnClickPendingIntent(
                R.id.btn_widget_cartao,
                criarPendingIntent(context, 103, "${PACKAGE_ID}://novo?tipo=cartao")
            );

            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }

    private PendingIntent criarPendingIntent(Context context, int requestCode, String uriString) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(uriString), context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
`;
}

/**
 * @returns {Record<string, string>}
 */
export function gerarRecursosXmlWidget() {
  return {
    'xml/widget_quick_add_info.xml': `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="110dp"
    android:minHeight="40dp"
    android:targetCellWidth="2"
    android:targetCellHeight="1"
    android:resizeMode="horizontal"
    android:updatePeriodMillis="0"
    android:initialLayout="@layout/widget_quick_add"
    android:description="@string/widget_quick_add_desc"
    android:widgetCategory="home_screen" />
`,
    'layout/widget_quick_add.xml': `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="horizontal"
    android:gravity="center"
    android:padding="6dp"
    android:background="@drawable/widget_bg">

    <LinearLayout
        android:id="@+id/btn_widget_despesa"
        android:layout_width="0dp"
        android:layout_height="match_parent"
        android:layout_weight="1"
        android:layout_marginEnd="5dp"
        android:orientation="vertical"
        android:gravity="center"
        android:clickable="true"
        android:focusable="true"
        android:background="@drawable/widget_btn_despesa">

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="-"
            android:textColor="#FF7A68"
            android:textSize="20sp"
            android:textStyle="bold"
            android:includeFontPadding="false" />

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="Desp."
            android:textColor="#F1F6F4"
            android:textSize="10sp"
            android:textStyle="bold" />
    </LinearLayout>

    <LinearLayout
        android:id="@+id/btn_widget_receita"
        android:layout_width="0dp"
        android:layout_height="match_parent"
        android:layout_weight="1"
        android:layout_marginEnd="5dp"
        android:orientation="vertical"
        android:gravity="center"
        android:clickable="true"
        android:focusable="true"
        android:background="@drawable/widget_btn_receita">

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="+"
            android:textColor="#5CE0A0"
            android:textSize="19sp"
            android:textStyle="bold"
            android:includeFontPadding="false" />

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="Rec."
            android:textColor="#F1F6F4"
            android:textSize="10sp"
            android:textStyle="bold" />
    </LinearLayout>

    <LinearLayout
        android:id="@+id/btn_widget_cartao"
        android:layout_width="0dp"
        android:layout_height="match_parent"
        android:layout_weight="1"
        android:orientation="vertical"
        android:gravity="center"
        android:clickable="true"
        android:focusable="true"
        android:background="@drawable/widget_btn_cartao">

        <ImageView
            android:layout_width="18dp"
            android:layout_height="18dp"
            android:src="@drawable/ic_widget_card"
            android:contentDescription="Cartão" />

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="Cartão"
            android:textColor="#FFFFFF"
            android:textSize="10sp"
            android:textStyle="bold" />
    </LinearLayout>
</LinearLayout>
`,
    'drawable/widget_bg.xml': `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#151F26" />
    <corners android:radius="18dp" />
    <stroke android:width="1dp" android:color="#253540" />
</shape>
`,
    'drawable/widget_btn_despesa.xml': `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#2A1C1D" />
    <corners android:radius="12dp" />
</shape>
`,
    'drawable/widget_btn_receita.xml': `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#172D26" />
    <corners android:radius="12dp" />
</shape>
`,
    'drawable/widget_btn_cartao.xml': `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#1F8A6E" />
    <corners android:radius="12dp" />
</shape>
`,
    'drawable/ic_widget_card.xml': `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M20,4H4C2.89,4 2.01,4.89 2.01,6L2,18C2,19.11 2.89,20 4,20H20C21.11,20 22,19.11 22,18V6C22,4.89 21.11,4 20,4ZM20,18H4V12H20V18ZM20,8H4V6H20V8Z" />
</vector>
`,
    'values/ic_launcher_background.xml': `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0F1519</color>
</resources>
`,
    'mipmap-anydpi-v26/ic_launcher.xml': `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`,
    'mipmap-anydpi-v26/ic_launcher_round.xml': `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`,
  };
}

/**
 * Copia os ícones PNG oficiais do DelogoFin (`mobile/assets/android-icons/mipmap-*`)
 * para `android/app/src/main/res/`, substituindo o ícone genérico do Capacitor.
 * @param {string} origemIconsDir
 * @param {string} resDir
 * @returns {number} quantidade de arquivos copiados
 */
export function aplicarIconesAndroid(origemIconsDir, resDir) {
  if (!fs.existsSync(origemIconsDir)) {
    return 0;
  }
  let copiados = 0;
  const densidades = fs.readdirSync(origemIconsDir, { withFileTypes: true });
  for (const entrada of densidades) {
    if (!entrada.isDirectory()) continue;
    const pastaOrigem = path.join(origemIconsDir, entrada.name);
    const pastaDestino = path.join(resDir, entrada.name);
    fs.mkdirSync(pastaDestino, { recursive: true });

    for (const arquivo of fs.readdirSync(pastaOrigem)) {
      if (!arquivo.endsWith('.png')) continue;
      fs.copyFileSync(path.join(pastaOrigem, arquivo), path.join(pastaDestino, arquivo));
      copiados++;
    }
  }

  // Remove o foreground vetorial padrão do Capacitor caso exista em drawable-v24/drawable
  for (const antigo of [
    path.join(resDir, 'drawable', 'ic_launcher_foreground.xml'),
    path.join(resDir, 'drawable-v24', 'ic_launcher_foreground.xml'),
  ]) {
    if (fs.existsSync(antigo)) {
      fs.rmSync(antigo, { force: true });
    }
  }

  return copiados;
}

const ehExecucaoDireta =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (ehExecucaoDireta) {
  const androidMainDir = path.resolve(process.cwd(), 'android/app/src/main');
  const caminhoManifest = path.join(androidMainDir, 'AndroidManifest.xml');

  if (!fs.existsSync(caminhoManifest)) {
    throw new Error(`AndroidManifest.xml não encontrado em: ${caminhoManifest}`);
  }

  // 1. AndroidManifest.xml
  const manifestOriginal = fs.readFileSync(caminhoManifest, 'utf8');
  const manifestAtualizado = injetarManifestoAndroid(manifestOriginal);
  if (manifestAtualizado !== manifestOriginal) {
    fs.writeFileSync(caminhoManifest, manifestAtualizado, 'utf8');
  }

  // 2. strings.xml
  const caminhoStrings = path.join(androidMainDir, 'res/values/strings.xml');
  if (fs.existsSync(caminhoStrings)) {
    const stringsOrig = fs.readFileSync(caminhoStrings, 'utf8');
    const stringsAtu = injetarStringsWidget(stringsOrig);
    if (stringsAtu !== stringsOrig) {
      fs.writeFileSync(caminhoStrings, stringsAtu, 'utf8');
    }
  }

  // 3. Classes Java (MainActivity + OAuthLoopbackPlugin + AppUpdaterPlugin + QuickAddWidgetProvider)
  const javaDir = path.join(androidMainDir, 'java', PACKAGE_DIR);
  fs.mkdirSync(javaDir, { recursive: true });
  fs.writeFileSync(path.join(javaDir, 'MainActivity.java'), gerarMainActivityJava(), 'utf8');
  fs.writeFileSync(
    path.join(javaDir, 'OAuthLoopbackPlugin.java'),
    gerarOAuthLoopbackPluginJava(),
    'utf8'
  );
  fs.writeFileSync(
    path.join(javaDir, 'AppUpdaterPlugin.java'),
    gerarAppUpdaterPluginJava(),
    'utf8'
  );
  fs.writeFileSync(
    path.join(javaDir, 'QuickAddWidgetProvider.java'),
    gerarQuickAddWidgetProviderJava(),
    'utf8'
  );

  // 3b. build.gradle (versionCode, versionName e signingConfigs opcional)
  const caminhoBuildGradle = path.resolve(process.cwd(), 'android/app/build.gradle');
  const caminhoPkg = path.resolve(process.cwd(), 'package.json');
  if (fs.existsSync(caminhoBuildGradle) && fs.existsSync(caminhoPkg)) {
    const pkg = JSON.parse(fs.readFileSync(caminhoPkg, 'utf8'));
    const gradleOrig = fs.readFileSync(caminhoBuildGradle, 'utf8');
    const gradleAtu = atualizarBuildGradleAndroid(gradleOrig, pkg.version || '1.5.1');
    if (gradleAtu !== gradleOrig) {
      fs.writeFileSync(caminhoBuildGradle, gradleAtu, 'utf8');
    }
  }

  // 4. Recursos XML do Widget 2x1 e Adaptive Icon
  const resDir = path.join(androidMainDir, 'res');
  const recursos = gerarRecursosXmlWidget();
  for (const [relPath, conteudo] of Object.entries(recursos)) {
    const destino = path.join(resDir, relPath);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, conteudo, 'utf8');
  }

  // 5. Ícones oficiais do DelogoFin (substitui o ícone genérico do Capacitor)
  const origemIconsDir = path.resolve(process.cwd(), 'assets/android-icons');
  const totalIcones = aplicarIconesAndroid(origemIconsDir, resDir);

  console.log(
    `Configuração nativa Android (OAuth Loopback + Widget 2x1 + ${totalIcones} ícones DelogoFin) aplicada com sucesso.`
  );
}

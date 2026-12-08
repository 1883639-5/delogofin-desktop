import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SCHEME_OAUTH = 'com.delogofin.mobile';

const INTENT_FILTER_OAUTH = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${SCHEME_OAUTH}" />
            </intent-filter>`;

/**
 * Injeta o `<intent-filter>` de retorno OAuth (`com.delogofin.mobile:/oauth2redirect`)
 * dentro da primeira `<activity>` do AndroidManifest.xml, de forma idempotente.
 * @param {string} manifestXml
 * @returns {string}
 */
export function injetarIntentFilterOAuth(manifestXml) {
  if (manifestXml.includes(`android:scheme="${SCHEME_OAUTH}"`)) {
    return manifestXml;
  }

  const idxFechamentoActivity = manifestXml.indexOf('</activity>');
  if (idxFechamentoActivity === -1) {
    throw new Error('Tag </activity> não encontrada em AndroidManifest.xml.');
  }

  return (
    manifestXml.slice(0, idxFechamentoActivity) +
    INTENT_FILTER_OAUTH +
    '\n        ' +
    manifestXml.slice(idxFechamentoActivity)
  );
}

const ehExecucaoDireta =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (ehExecucaoDireta) {
  const caminhoManifest = path.resolve(
    process.cwd(),
    'android/app/src/main/AndroidManifest.xml'
  );
  if (!fs.existsSync(caminhoManifest)) {
    throw new Error(`AndroidManifest.xml não encontrado em: ${caminhoManifest}`);
  }
  const original = fs.readFileSync(caminhoManifest, 'utf8');
  const atualizado = injetarIntentFilterOAuth(original);
  if (atualizado !== original) {
    fs.writeFileSync(caminhoManifest, atualizado, 'utf8');
    console.log('Intent-filter OAuth adicionado ao AndroidManifest.xml.');
  } else {
    console.log('Intent-filter OAuth já configurado em AndroidManifest.xml.');
  }
}

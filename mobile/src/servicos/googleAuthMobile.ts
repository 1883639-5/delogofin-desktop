import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import {
  lerCredenciaisGoogle,
  lerOAuthPendente,
  salvarCredenciaisGoogle,
  salvarOAuthPendente,
} from '@/servicos/armazenamento';
import type { CredenciaisGoogleMobile } from '@/tipos/sync';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';

export const REDIRECT_URI_ANDROID = 'com.delogofin.mobile:/oauth2redirect';

const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

function bytesParaBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function gerarPkce(): Promise<{ verifier: string; challenge: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const verifier = bytesParaBase64Url(bytes);
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier)
  );
  const challenge = bytesParaBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

function gerarState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesParaBase64Url(bytes);
}

export function obterRedirectUriMobile(): string {
  if (Capacitor.isNativePlatform()) {
    return REDIRECT_URI_ANDROID;
  }
  return `${window.location.origin}${window.location.pathname}`;
}

async function trocarCodigoPorTokens(params: {
  code: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  verifier: string;
}): Promise<CredenciaisGoogleMobile> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: params.verifier,
  });
  if (params.clientSecret?.trim()) {
    body.set('client_secret', params.clientSecret.trim());
  }

  const resp = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const json = (await resp.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!resp.ok || !json.access_token) {
    throw new Error(
      json.error_description ?? json.error ?? 'Falha ao autenticar com o Google.'
    );
  }

  if (json.scope && !json.scope.includes('drive')) {
    throw new Error(
      'Marque a permissão do Google Drive na tela do Google ao autorizar o DelogoFin.'
    );
  }

  const atual = await lerCredenciaisGoogle();
  const expiraEm = Date.now() + (json.expires_in ?? 3600) * 1000 - 60_000;

  let email = atual?.email ?? 'Conta Google conectada';
  try {
    const userResp = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${json.access_token}` },
    });
    if (userResp.ok) {
      const userJson = (await userResp.json()) as { email?: string };
      if (userJson.email) email = userJson.email;
    }
  } catch {
    // E-mail é opcional
  }

  const credenciais: CredenciaisGoogleMobile = {
    clientId: params.clientId,
    clientSecret: params.clientSecret?.trim() || undefined,
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? atual?.refreshToken,
    expiraEm,
    email,
  };
  await salvarCredenciaisGoogle(credenciais);
  return credenciais;
}

/**
 * Inicia o fluxo OAuth 2.0 PKCE.
 * - No Android nativo: abre Custom Tabs via `@capacitor/browser` e aguarda `appUrlOpen`.
 * - No navegador web: redireciona a página para o Google e conclui no retorno via `concluirRedirectOAuthWebSePresente()`.
 */
export async function iniciarLoginGoogleMobile(
  clientIdInput: string,
  clientSecretInput?: string
): Promise<CredenciaisGoogleMobile | null> {
  const clientId = clientIdInput.trim();
  const clientSecret = clientSecretInput?.trim() || undefined;
  if (clientId.length < 10) {
    throw new Error('Informe um Client ID do Google Cloud válido.');
  }

  const { verifier, challenge } = await gerarPkce();
  const state = gerarState();
  const redirectUri = obterRedirectUriMobile();

  await salvarCredenciaisGoogle({
    ...(await lerCredenciaisGoogle()),
    clientId,
    clientSecret,
  });

  const authParams = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPES,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    access_type: 'offline',
    prompt: 'consent',
  });
  const authUrl = `${GOOGLE_AUTH_URL}?${authParams.toString()}`;

  if (!Capacitor.isNativePlatform()) {
    await salvarOAuthPendente({
      verifier,
      state,
      redirectUri,
      clientId,
      clientSecret,
    });
    window.location.assign(authUrl);
    return null;
  }

  return new Promise<CredenciaisGoogleMobile>((resolve, reject) => {
    let concluido = false;
    let listenerHandle: { remove: () => Promise<void> } | null = null;

    const limpar = async () => {
      if (listenerHandle) {
        await listenerHandle.remove();
        listenerHandle = null;
      }
      await Browser.close().catch(() => undefined);
    };

    const timeout = window.setTimeout(() => {
      if (!concluido) {
        concluido = true;
        void limpar();
        reject(new Error('Tempo esgotado aguardando login com o Google.'));
      }
    }, 180_000);

    void App.addListener('appUrlOpen', async (evento) => {
      if (concluido) return;
      if (!evento.url.startsWith(REDIRECT_URI_ANDROID)) return;

      concluido = true;
      window.clearTimeout(timeout);
      await limpar();

      try {
        const parsed = new URL(evento.url);
        const erro = parsed.searchParams.get('error');
        const code = parsed.searchParams.get('code');
        const retState = parsed.searchParams.get('state');

        if (erro) {
          reject(new Error(`Login cancelado no Google: ${erro}`));
          return;
        }
        if (!code || retState !== state) {
          reject(new Error('Retorno OAuth inválido (state divergente).'));
          return;
        }

        const cred = await trocarCodigoPorTokens({
          code,
          clientId,
          clientSecret,
          redirectUri,
          verifier,
        });
        resolve(cred);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    }).then((handle) => {
      listenerHandle = handle;
      return Browser.open({ url: authUrl });
    }).catch((err) => {
      if (!concluido) {
        concluido = true;
        window.clearTimeout(timeout);
        void limpar();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}

/**
 * Captura o retorno OAuth `?code=...&state=...` quando executado em navegador web.
 */
export async function concluirRedirectOAuthWebSePresente(): Promise<CredenciaisGoogleMobile | null> {
  if (Capacitor.isNativePlatform()) return null;
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const erro = params.get('error');
  const retState = params.get('state');

  if (!code && !erro) return null;

  const pendente = await lerOAuthPendente();
  await salvarOAuthPendente(null);

  // Limpa parâmetros sensíveis da URL
  const urlLimpa = `${window.location.origin}${window.location.pathname}`;
  window.history.replaceState({}, document.title, urlLimpa);

  if (erro) {
    throw new Error(`Login cancelado no Google: ${erro}`);
  }
  if (!pendente || !code || retState !== pendente.state) {
    throw new Error('Sessão OAuth expirada ou inválida. Tente conectar novamente.');
  }

  return trocarCodigoPorTokens({
    code,
    clientId: pendente.clientId,
    clientSecret: pendente.clientSecret,
    redirectUri: pendente.redirectUri,
    verifier: pendente.verifier,
  });
}

/**
 * Retorna um access token válido, renovando via `refresh_token` se expirado.
 */
export async function obterAccessTokenValidoMobile(): Promise<string> {
  const cred = await lerCredenciaisGoogle();
  if (!cred?.clientId || (!cred.accessToken && !cred.refreshToken)) {
    throw new Error('Conecte sua conta Google Drive primeiro.');
  }

  if (cred.accessToken && cred.expiraEm && Date.now() < cred.expiraEm) {
    return cred.accessToken;
  }

  if (!cred.refreshToken) {
    throw new Error('Sessão do Google expirada. Clique em Conectar novamente.');
  }

  const body = new URLSearchParams({
    client_id: cred.clientId,
    refresh_token: cred.refreshToken,
    grant_type: 'refresh_token',
  });
  if (cred.clientSecret) {
    body.set('client_secret', cred.clientSecret);
  }

  const resp = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const json = (await resp.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!resp.ok || !json.access_token) {
    throw new Error(
      json.error_description ?? json.error ?? 'Sessão Google expirada. Reconecte.'
    );
  }

  const expiraEm = Date.now() + (json.expires_in ?? 3600) * 1000 - 60_000;
  await salvarCredenciaisGoogle({
    ...cred,
    accessToken: json.access_token,
    expiraEm,
  });

  return json.access_token;
}

export async function desconectarGoogleMobile(): Promise<CredenciaisGoogleMobile | null> {
  const atual = await lerCredenciaisGoogle();
  const limpa: CredenciaisGoogleMobile = {
    clientId: atual?.clientId ?? '',
    clientSecret: atual?.clientSecret,
  };
  await salvarCredenciaisGoogle(limpa);
  return limpa;
}

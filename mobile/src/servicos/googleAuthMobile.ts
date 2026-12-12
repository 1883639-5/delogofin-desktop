import { Browser } from '@capacitor/browser';
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import {
  lerCredenciaisGoogle,
  lerOAuthPendente,
  salvarCredenciaisGoogle,
  salvarOAuthPendente,
} from '@/servicos/armazenamento';
import type { CredenciaisGoogleMobile } from '@/tipos/sync';

interface OAuthLoopbackPluginInterface {
  startServer(): Promise<{ port: number; redirectUri: string }>;
  waitForCallback(): Promise<{ url: string }>;
  stopServer(): Promise<void>;
}

const OAuthLoopback = registerPlugin<OAuthLoopbackPluginInterface>('OAuthLoopback');

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';

export const REDIRECT_URI_ANDROID = 'com.delogofin.mobile:/oauth2redirect';
export const PREFIXO_PAREAMENTO = 'DFMOB1:';

const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

export function obterCredenciaisEmbutidas(): {
  clientId: string;
  clientSecret?: string;
} {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const clientId = (env?.VITE_GOOGLE_CLIENT_ID ?? '').trim();
  const clientSecret = (env?.VITE_GOOGLE_CLIENT_SECRET ?? '').trim() || undefined;
  return { clientId, clientSecret };
}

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

async function postFormUrlEncoded<T>(
  url: string,
  body: URLSearchParams
): Promise<{ ok: boolean; status: number; json: T }> {
  if (Capacitor.isNativePlatform()) {
    const resp = await CapacitorHttp.post({
      url,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: body.toString(),
    });
    const parsed =
      typeof resp.data === 'string'
        ? (JSON.parse(resp.data) as T)
        : (resp.data as T);
    return {
      ok: resp.status >= 200 && resp.status < 300,
      status: resp.status,
      json: parsed,
    };
  }

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const json = (await resp.json()) as T;
  return { ok: resp.ok, status: resp.status, json };
}

async function buscarEmailGoogle(accessToken: string): Promise<string | null> {
  try {
    if (Capacitor.isNativePlatform()) {
      const resp = await CapacitorHttp.get({
        url: GOOGLE_USERINFO_URL,
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (resp.status >= 200 && resp.status < 300) {
        const data =
          typeof resp.data === 'string'
            ? (JSON.parse(resp.data) as { email?: string })
            : (resp.data as { email?: string });
        return data?.email ?? null;
      }
      return null;
    }

    const userResp = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (userResp.ok) {
      const userJson = (await userResp.json()) as { email?: string };
      return userJson.email ?? null;
    }
  } catch {
    // E-mail é opcional
  }
  return null;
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

  const { ok, json } = await postFormUrlEncoded<{
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  }>(GOOGLE_TOKEN_URL, body);

  if (!ok || !json.access_token) {
    throw new Error(
      json.error_description ?? json.error ?? 'Falha ao autenticar com o Google.'
    );
  }

  if (json.scope && !json.scope.includes('drive')) {
    throw new Error(
      'A permissão do Google Drive não veio autorizada. Acesse myaccount.google.com/connections, remova o acesso antigo do DelogoFin e conecte novamente marcando a permissão do Drive.'
    );
  }

  const atual = await lerCredenciaisGoogle();
  const expiraEm = Date.now() + (json.expires_in ?? 3600) * 1000 - 60_000;
  const emailObtido = await buscarEmailGoogle(json.access_token);
  const email = emailObtido ?? atual?.email ?? 'Conta Google conectada';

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
 * Usa automaticamente as credenciais embutidas via GitHub Secrets quando não informadas manualmente.
 */
export async function iniciarLoginGoogleMobile(
  clientIdInput?: string,
  clientSecretInput?: string
): Promise<CredenciaisGoogleMobile | null> {
  const embutidas = obterCredenciaisEmbutidas();
  const clientId = (clientIdInput?.trim() || embutidas.clientId).trim();
  const clientSecret =
    (clientSecretInput?.trim() || embutidas.clientSecret || '').trim() || undefined;

  if (clientId.length < 10) {
    throw new Error('Informe um Client ID do Google Cloud válido.');
  }

  const { verifier, challenge } = await gerarPkce();
  const state = gerarState();

  await salvarCredenciaisGoogle({
    ...(await lerCredenciaisGoogle()),
    clientId,
    clientSecret,
  });

  if (!Capacitor.isNativePlatform()) {
    const redirectUri = obterRedirectUriMobile();
    const authParams = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: SCOPES,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      access_type: 'offline',
      include_granted_scopes: 'true',
      prompt: 'consent',
    });
    const authUrl = `${GOOGLE_AUTH_URL}?${authParams.toString()}`;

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

  const { redirectUri } = await OAuthLoopback.startServer();
  const authParams = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPES,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
  });
  const authUrl = `${GOOGLE_AUTH_URL}?${authParams.toString()}`;

  try {
    const esperaCallback = OAuthLoopback.waitForCallback();
    await Browser.open({ url: authUrl });
    const { url } = await esperaCallback;

    const parsed = new URL(url);
    const erro = parsed.searchParams.get('error');
    const code = parsed.searchParams.get('code');
    const retState = parsed.searchParams.get('state');

    if (erro) {
      throw new Error(`Login cancelado no Google: ${erro}`);
    }
    if (!code || retState !== state) {
      throw new Error('Retorno OAuth inválido (state divergente).');
    }

    return await trocarCodigoPorTokens({
      code,
      clientId,
      clientSecret,
      redirectUri,
      verifier,
    });
  } finally {
    await Browser.close().catch(() => undefined);
    await OAuthLoopback.stopServer().catch(() => undefined);
  }
}

/**
 * Decodifica um Código Rápido gerado pelo DelogoFin Desktop (`DFMOB1:<base64>`).
 */
export function decodificarCodigoPareamento(codigoBruto: string): {
  clientId: string;
  clientSecret?: string;
  refreshToken: string;
  email?: string;
} {
  const limpo = codigoBruto.trim();
  if (!limpo.startsWith(PREFIXO_PAREAMENTO)) {
    throw new Error('Código inválido. Ele deve começar com DFMOB1:');
  }
  const b64 = limpo
    .slice(PREFIXO_PAREAMENTO.length)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  let jsonStr = '';
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    jsonStr = new TextDecoder().decode(bytes);
  } catch {
    throw new Error('Não foi possível ler o código de pareamento.');
  }

  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(jsonStr) as Record<string, unknown>;
  } catch {
    throw new Error('Formato interno do código de pareamento inválido.');
  }

  const clientId = typeof obj.clientId === 'string' ? obj.clientId.trim() : '';
  const clientSecret =
    typeof obj.clientSecret === 'string' && obj.clientSecret.trim()
      ? obj.clientSecret.trim()
      : undefined;
  const refreshToken =
    typeof obj.refreshToken === 'string' ? obj.refreshToken.trim() : '';
  const email =
    typeof obj.email === 'string' && obj.email.trim() ? obj.email.trim() : undefined;

  if (clientId.length < 10 || refreshToken.length < 10) {
    throw new Error('Código de pareamento incompleto. Gere um novo código no Desktop.');
  }

  return { clientId, clientSecret, refreshToken, email };
}

/**
 * Conecta diretamente usando o Código Rápido do Desktop (sem precisar abrir navegador).
 */
export async function conectarComCodigoPareamento(
  codigoBruto: string
): Promise<CredenciaisGoogleMobile> {
  const dados = decodificarCodigoPareamento(codigoBruto);
  await salvarCredenciaisGoogle({
    clientId: dados.clientId,
    clientSecret: dados.clientSecret,
    refreshToken: dados.refreshToken,
    email: dados.email,
  });

  const token = await obterAccessTokenValidoMobile();
  const atual = await lerCredenciaisGoogle();
  const emailFinal = atual?.email ?? (await buscarEmailGoogle(token)) ?? 'Conta Google conectada';

  const finalCred: CredenciaisGoogleMobile = {
    ...(atual ?? { clientId: dados.clientId }),
    email: emailFinal,
  };
  await salvarCredenciaisGoogle(finalCred);
  return finalCred;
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
  const embutidas = obterCredenciaisEmbutidas();
  const clientId = cred?.clientId?.trim() || embutidas.clientId;
  const clientSecret = cred?.clientSecret?.trim() || embutidas.clientSecret;

  if (!clientId || (!cred?.accessToken && !cred?.refreshToken)) {
    throw new Error('Conecte sua conta Google Drive primeiro.');
  }

  if (cred.accessToken && cred.expiraEm && Date.now() < cred.expiraEm) {
    return cred.accessToken;
  }

  if (!cred.refreshToken) {
    throw new Error('Sessão do Google expirada. Clique em Conectar novamente.');
  }

  const body = new URLSearchParams({
    client_id: clientId,
    refresh_token: cred.refreshToken,
    grant_type: 'refresh_token',
  });
  if (clientSecret) {
    body.set('client_secret', clientSecret);
  }

  const { ok, json } = await postFormUrlEncoded<{
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  }>(GOOGLE_TOKEN_URL, body);

  if (!ok || !json.access_token) {
    throw new Error(
      json.error_description ?? json.error ?? 'Sessão Google expirada. Reconecte.'
    );
  }

  const expiraEm = Date.now() + (json.expires_in ?? 3600) * 1000 - 60_000;
  await salvarCredenciaisGoogle({
    ...cred,
    clientId,
    clientSecret,
    accessToken: json.access_token,
    expiraEm,
  });

  return json.access_token;
}

export async function desconectarGoogleMobile(): Promise<CredenciaisGoogleMobile | null> {
  const atual = await lerCredenciaisGoogle();
  const embutidas = obterCredenciaisEmbutidas();
  const limpa: CredenciaisGoogleMobile = {
    clientId: atual?.clientId || embutidas.clientId,
    clientSecret: atual?.clientSecret || embutidas.clientSecret,
  };
  await salvarCredenciaisGoogle(limpa);
  return limpa;
}

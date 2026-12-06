import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CofreCredenciais } from '@/main/seguranca/cofre';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';

// Escopo mínimo: acesso SOMENTE aos arquivos criados pelo próprio DelogoFin + e-mail para exibir na UI
const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function gerarPkce(): { verifier: string; challenge: string } {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

export interface ResultadoLoginGoogle {
  email: string;
  accessToken: string;
  refreshToken: string;
  expiraEm: number;
}

/**
 * Executa o fluxo OAuth 2.0 Desktop (RFC 8252) com PKCE e callback local em 127.0.0.1.
 * `abrirNavegador` recebe a URL de autorização do Google (no Electron: `shell.openExternal`).
 */
export async function iniciarLoginGoogleDesktop(
  cofre: CofreCredenciais,
  abrirNavegador: (url: string) => Promise<void> | void,
  timeoutMs = 180_000
): Promise<ResultadoLoginGoogle> {
  const dados = cofre.ler();
  const clientId = dados.googleClientId?.trim();
  const clientSecret = dados.googleClientSecret?.trim();

  if (!clientId) {
    throw new Error(
      'Configure primeiro o Client ID do Google Cloud em Configurações → Google Drive.'
    );
  }

  const { verifier, challenge } = gerarPkce();
  const state = base64Url(crypto.randomBytes(16));

  return new Promise<ResultadoLoginGoogle>((resolve, reject) => {
    let finalizado = false;

    const server = http.createServer(async (req, res) => {
      if (finalizado) return;
      try {
        const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404);
          res.end('Não encontrado');
          return;
        }

        const erro = reqUrl.searchParams.get('error');
        const code = reqUrl.searchParams.get('code');
        const returnedState = reqUrl.searchParams.get('state');

        if (erro) {
          finalizado = true;
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(paginaRetornoHtml(false, 'Autorização cancelada no Google. Pode fechar esta aba.'));
          cleanup();
          reject(new Error(`Login Google cancelado: ${erro}`));
          return;
        }

        if (!code || returnedState !== state) {
          finalizado = true;
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(paginaRetornoHtml(false, 'Retorno inválido. Tente conectar novamente pelo DelogoFin.'));
          cleanup();
          reject(new Error('Retorno OAuth inválido (state divergente).'));
          return;
        }

        const addr = server.address() as AddressInfo;
        const redirectUri = `http://127.0.0.1:${addr.port}/callback`;

        const body = new URLSearchParams({
          code,
          client_id: clientId,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
          code_verifier: verifier,
        });
        if (clientSecret) {
          body.set('client_secret', clientSecret);
        }

        const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        });

        const tokenJson = (await tokenResp.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          scope?: string;
          error?: string;
          error_description?: string;
        };

        if (!tokenResp.ok || !tokenJson.access_token) {
          throw new Error(
            tokenJson.error_description ?? tokenJson.error ?? 'Falha ao trocar código por token.'
          );
        }

        if (tokenJson.scope && !tokenJson.scope.includes('drive')) {
          finalizado = true;
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            paginaRetornoHtml(
              false,
              'Você não marcou a caixinha de permissão do Google Drive na tela do Google. Volte ao DelogoFin, clique em Conectar novamente e marque a permissão de arquivos.'
            )
          );
          cleanup();
          reject(
            new Error(
              'A caixinha de permissão do Google Drive não foi marcada na tela do Google. Clique em Conectar novamente e marque a opção de acesso aos arquivos do DelogoFin.'
            )
          );
          return;
        }

        const accessToken = tokenJson.access_token;
        const refreshToken = tokenJson.refresh_token ?? dados.googleRefreshToken ?? '';
        const expiraEm = Date.now() + (tokenJson.expires_in ?? 3600) * 1000 - 60_000;

        // Buscar e-mail da conta conectada
        let email = 'Conta Google conectada';
        try {
          const userResp = await fetch(GOOGLE_USERINFO_URL, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (userResp.ok) {
            const userJson = (await userResp.json()) as { email?: string };
            if (userJson.email) email = userJson.email;
          }
        } catch {
          // Opcional
        }

        cofre.salvar({
          googleAccessToken: accessToken,
          googleRefreshToken: refreshToken || undefined,
          googleTokenExpiraEm: expiraEm,
          googleEmail: email,
        });

        finalizado = true;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          paginaRetornoHtml(
            true,
            `Conta ${email} conectada com sucesso ao DelogoFin. Você já pode fechar esta aba e voltar para o aplicativo.`
          )
        );
        cleanup();
        resolve({ email, accessToken, refreshToken, expiraEm });
      } catch (err) {
        finalizado = true;
        res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(paginaRetornoHtml(false, 'Erro ao concluir conexão com o Google. Volte ao DelogoFin.'));
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });

    const timer = setTimeout(() => {
      if (!finalizado) {
        finalizado = true;
        cleanup();
        reject(new Error('Tempo esgotado aguardando autorização no navegador. Tente novamente.'));
      }
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timer);
      server.close();
    };

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      const redirectUri = `http://127.0.0.1:${addr.port}/callback`;

      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: SCOPES,
        access_type: 'offline',
        prompt: 'consent',
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      });

      const authUrl = `${GOOGLE_AUTH_URL}?${params.toString()}`;
      Promise.resolve(abrirNavegador(authUrl)).catch((err) => {
        if (!finalizado) {
          finalizado = true;
          cleanup();
          reject(err);
        }
      });
    });
  });
}

/**
 * Obtém um access_token válido do cofre, renovando automaticamente via refresh_token quando expirado.
 */
export async function obterAccessTokenValido(cofre: CofreCredenciais): Promise<string> {
  const dados = cofre.ler();
  if (
    dados.googleAccessToken &&
    dados.googleTokenExpiraEm &&
    Date.now() < dados.googleTokenExpiraEm
  ) {
    return dados.googleAccessToken;
  }

  if (!dados.googleRefreshToken || !dados.googleClientId) {
    throw new Error('Sessão do Google Drive desconectada. Faça login novamente.');
  }

  const body = new URLSearchParams({
    client_id: dados.googleClientId,
    refresh_token: dados.googleRefreshToken,
    grant_type: 'refresh_token',
  });
  if (dados.googleClientSecret) {
    body.set('client_secret', dados.googleClientSecret);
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
      json.error_description ??
        'Não foi possível renovar o acesso ao Google Drive. Conecte sua conta novamente.'
    );
  }

  const expiraEm = Date.now() + (json.expires_in ?? 3600) * 1000 - 60_000;
  cofre.salvar({
    googleAccessToken: json.access_token,
    googleTokenExpiraEm: expiraEm,
  });

  return json.access_token;
}

function paginaRetornoHtml(sucesso: boolean, mensagem: string): string {
  const cor = sucesso ? '#1F6F5C' : '#E2553F';
  const titulo = sucesso ? 'DelogoFin conectado' : 'Não foi possível conectar';
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${titulo}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #EEF0EC; color: #16202B; display: grid; place-items: center; min-height: 100vh; margin: 0; }
    .card { background: #fff; border: 1px solid #DDE1DC; border-radius: 16px; padding: 32px 36px; max-width: 440px; text-align: center; box-shadow: 0 12px 32px rgba(22,32,43,0.08); }
    .badge { width: 48px; height: 48px; border-radius: 999px; background: ${cor}; color: #fff; display: grid; place-items: center; margin: 0 auto 16px; font-size: 24px; font-weight: 700; }
    h1 { margin: 0 0 10px; font-size: 22px; }
    p { margin: 0; color: #6B7680; line-height: 1.5; font-size: 15px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${sucesso ? '✓' : '!'}</div>
    <h1>${titulo}</h1>
    <p>${mensagem}</p>
  </div>
</body>
</html>`;
}

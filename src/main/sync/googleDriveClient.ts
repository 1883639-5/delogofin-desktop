import type { BackupRemotoInfo } from '@/compartilhado/tipos';
import type { CofreCredenciais } from '@/main/seguranca/cofre';
import { obterAccessTokenValido } from './googleOAuth';
import type { AdaptadorDrive, MetaSyncRemoto } from './tiposSync';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

const NOME_PASTA_RAIZ = 'DelogoFin';
const NOME_PASTA_BACKUPS = 'backups';
const NOME_ARQUIVO_DB = 'delogofin.db';
const NOME_ARQUIVO_META = 'sync-meta.json';
const MIME_PASTA = 'application/vnd.google-apps.folder';

interface DriveFileEntry {
  id: string;
  name: string;
  modifiedTime?: string;
  createdTime?: string;
  size?: string;
}

/**
 * Cliente REST para o Google Drive API v3 (escopo mínimo `drive.file`).
 * Mantém os dados isolados em `DelogoFin/` no Google Drive pessoal do usuário.
 */
export class GoogleDriveClient implements AdaptadorDrive {
  private cofre: CofreCredenciais;
  private pastaRaizId: string | null = null;
  private pastaBackupsId: string | null = null;

  constructor(cofre: CofreCredenciais) {
    this.cofre = cofre;
  }

  public limparCacheIds(): void {
    this.pastaRaizId = null;
    this.pastaBackupsId = null;
  }

  private async fetchDrive(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await obterAccessTokenValido(this.cofre);
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    return fetch(url, { ...init, headers });
  }

  private async lancarErroDriveDetalhado(resp: Response, acao: string): Promise<never> {
    let corpoTexto = '';
    try {
      corpoTexto = await resp.text();
    } catch {
      // ignore
    }

    const clientId = this.cofre.ler().googleClientId ?? '';
    const projNumMatch = clientId.match(/^(\d{6,})-/);
    const projNum = projNumMatch ? projNumMatch[1] : null;

    let reason = '';
    let message = '';
    try {
      const parsed = JSON.parse(corpoTexto) as {
        error?: {
          message?: string;
          status?: string;
          errors?: Array<{ reason?: string; message?: string }>;
          details?: Array<{ reason?: string }>;
        };
      };
      message = parsed.error?.message ?? '';
      reason =
        parsed.error?.errors?.[0]?.reason ??
        parsed.error?.details?.[0]?.reason ??
        parsed.error?.status ??
        '';
    } catch {
      message = corpoTexto.slice(0, 220);
    }

    if (resp.status === 403) {
      const combinado = `${reason} ${message}`.toLowerCase();
      if (
        combinado.includes('accessnotconfigured') ||
        combinado.includes('service_disabled') ||
        combinado.includes('has not been used in project') ||
        combinado.includes('is disabled')
      ) {
        const urlMatch = message.match(/https:\/\/console\.developers\.google\.com\/[^\s"]+/)?.[0];
        const urlAtivar =
          urlMatch ??
          (projNum
            ? `https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=${projNum}`
            : 'https://console.cloud.google.com/apis/library/drive.googleapis.com');
        throw new Error(
          `A "Google Drive API" ainda está desativada no seu projeto do Google Cloud (HTTP 403). Ative-a no link: ${urlAtivar} , aguarde 1 minuto e clique em Sincronizar agora.`
        );
      }

      if (
        combinado.includes('insufficientpermissions') ||
        combinado.includes('access_token_scope_insufficient') ||
        combinado.includes('insufficient authentication scopes')
      ) {
        throw new Error(
          'Permissão do Google Drive não foi marcada no login (HTTP 403). Vá em Configurações → Google Drive, clique em "Reconectar e autorizar" e marque a caixinha de permissão do Google Drive na tela do Google.'
        );
      }
    }

    const sufixo = message ? `: ${message}` : '.';
    throw new Error(`${acao} (HTTP ${resp.status})${sufixo}`);
  }

  private async buscarArquivoPorNome(
    nome: string,
    parentId?: string,
    mimeType?: string
  ): Promise<DriveFileEntry | null> {
    const filtros = [`name = '${nome.replace(/'/g, "\\'")}'`, 'trashed = false'];
    if (parentId) filtros.push(`'${parentId}' in parents`);
    if (mimeType) filtros.push(`mimeType = '${mimeType}'`);

    const q = encodeURIComponent(filtros.join(' and '));
    const resp = await this.fetchDrive(
      `${DRIVE_API}/files?q=${q}&fields=files(id,name,modifiedTime,createdTime,size)&orderBy=modifiedTime%20desc&pageSize=10`
    );

    if (!resp.ok) {
      await this.lancarErroDriveDetalhado(resp, 'Erro ao consultar Google Drive');
    }

    const data = (await resp.json()) as { files?: DriveFileEntry[] };
    return data.files?.[0] ?? null;
  }

  private async garantirPasta(nome: string, parentId?: string): Promise<string> {
    const existente = await this.buscarArquivoPorNome(nome, parentId, MIME_PASTA);
    if (existente) return existente.id;

    const metadata: Record<string, unknown> = {
      name: nome,
      mimeType: MIME_PASTA,
    };
    if (parentId) metadata.parents = [parentId];

    const resp = await this.fetchDrive(`${DRIVE_API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    });

    if (!resp.ok) {
      await this.lancarErroDriveDetalhado(
        resp,
        `Não foi possível criar a pasta "${nome}" no Google Drive`
      );
    }
    const created = (await resp.json()) as { id: string };
    return created.id;
  }

  private async garantirPastaRaiz(): Promise<string> {
    if (!this.pastaRaizId) {
      this.pastaRaizId = await this.garantirPasta(NOME_PASTA_RAIZ);
    }
    return this.pastaRaizId;
  }

  private async garantirPastaBackups(): Promise<string> {
    if (!this.pastaBackupsId) {
      const raiz = await this.garantirPastaRaiz();
      this.pastaBackupsId = await this.garantirPasta(NOME_PASTA_BACKUPS, raiz);
    }
    return this.pastaBackupsId;
  }

  private async upsertArquivoBinario(
    nome: string,
    parentId: string,
    conteudo: Buffer,
    contentType: string
  ): Promise<string> {
    const existente = await this.buscarArquivoPorNome(nome, parentId);
    const boundary = `delogofin_${Date.now().toString(36)}`;

    const meta = existente
      ? { name: nome }
      : { name: nome, parents: [parentId] };

    const corpo = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
        'utf8'
      ),
      conteudo,
      Buffer.from(`\r\n--${boundary}--`, 'utf8'),
    ]);

    const url = existente
      ? `${DRIVE_UPLOAD_API}/files/${existente.id}?uploadType=multipart&fields=id`
      : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`;

    const resp = await this.fetchDrive(url, {
      method: existente ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: new Uint8Array(corpo),
    });

    if (!resp.ok) {
      await this.lancarErroDriveDetalhado(
        resp,
        `Falha ao enviar "${nome}" para o Google Drive`
      );
    }
    const json = (await resp.json()) as { id: string };
    return json.id;
  }

  private async baixarPorId(fileId: string): Promise<Buffer> {
    const resp = await this.fetchDrive(`${DRIVE_API}/files/${fileId}?alt=media`);
    if (!resp.ok) {
      await this.lancarErroDriveDetalhado(resp, 'Falha ao baixar arquivo do Google Drive');
    }
    const ab = await resp.arrayBuffer();
    return Buffer.from(ab);
  }

  public async lerMeta(): Promise<MetaSyncRemoto | null> {
    const raiz = await this.garantirPastaRaiz();
    const arq = await this.buscarArquivoPorNome(NOME_ARQUIVO_META, raiz);
    if (!arq) return null;

    const buf = await this.baixarPorId(arq.id);
    return JSON.parse(buf.toString('utf8')) as MetaSyncRemoto;
  }

  public async baixarBanco(): Promise<Buffer | null> {
    const raiz = await this.garantirPastaRaiz();
    const arq = await this.buscarArquivoPorNome(NOME_ARQUIVO_DB, raiz);
    if (!arq) return null;
    return this.baixarPorId(arq.id);
  }

  public async enviarBancoEMeta(banco: Buffer, meta: MetaSyncRemoto): Promise<void> {
    const raiz = await this.garantirPastaRaiz();
    // Sobe primeiro o banco e só depois atualiza o meta (ponto de commit lógico)
    await this.upsertArquivoBinario(
      NOME_ARQUIVO_DB,
      raiz,
      banco,
      'application/x-sqlite3'
    );
    await this.upsertArquivoBinario(
      NOME_ARQUIVO_META,
      raiz,
      Buffer.from(JSON.stringify(meta, null, 2), 'utf8'),
      'application/json'
    );
  }

  public async salvarBackup(
    nomeArquivo: string,
    banco: Buffer,
    maxBackups = 10
  ): Promise<void> {
    const pastaBackups = await this.garantirPastaBackups();
    await this.upsertArquivoBinario(
      nomeArquivo,
      pastaBackups,
      banco,
      'application/x-sqlite3'
    );

    // Rotação: mantém apenas os `maxBackups` mais recentes
    const lista = await this.listarBackups();
    if (lista.length > maxBackups) {
      const excedentes = lista.slice(maxBackups);
      for (const antigo of excedentes) {
        await this.fetchDrive(`${DRIVE_API}/files/${antigo.id}`, {
          method: 'DELETE',
        });
      }
    }
  }

  public async listarBackups(): Promise<BackupRemotoInfo[]> {
    const pastaBackups = await this.garantirPastaBackups();
    const q = encodeURIComponent(`'${pastaBackups}' in parents and trashed = false`);
    const resp = await this.fetchDrive(
      `${DRIVE_API}/files?q=${q}&fields=files(id,name,createdTime,modifiedTime,size)&orderBy=createdTime%20desc&pageSize=30`
    );

    if (!resp.ok) {
      await this.lancarErroDriveDetalhado(resp, 'Não foi possível listar backups');
    }

    const data = (await resp.json()) as { files?: DriveFileEntry[] };
    return (data.files ?? []).map((f) => ({
      id: f.id,
      nome: f.name,
      criadoEm: f.createdTime ?? f.modifiedTime ?? new Date().toISOString(),
      tamanhoBytes: Number.parseInt(f.size ?? '0', 10) || 0,
    }));
  }

  public async baixarBackup(backupId: string): Promise<Buffer> {
    return this.baixarPorId(backupId);
  }

  public async lerJson(nomeArquivo: string): Promise<unknown | null> {
    const raiz = await this.garantirPastaRaiz();
    const arq = await this.buscarArquivoPorNome(nomeArquivo, raiz);
    if (!arq) return null;
    const buf = await this.baixarPorId(arq.id);
    const texto = buf.toString('utf8').trim();
    if (!texto) return null;
    return JSON.parse(texto) as unknown;
  }

  public async escreverJson(nomeArquivo: string, dados: unknown): Promise<void> {
    const raiz = await this.garantirPastaRaiz();
    const conteudo = Buffer.from(JSON.stringify(dados, null, 2), 'utf8');
    await this.upsertArquivoBinario(nomeArquivo, raiz, conteudo, 'application/json');
  }
}

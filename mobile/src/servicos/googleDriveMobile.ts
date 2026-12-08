import { obterAccessTokenValidoMobile } from '@/servicos/googleAuthMobile';
import type {
  FilaMobile,
  ItemFilaMobile,
  ResultadoSyncMobile,
  ResumoMobile,
} from '@/tipos/sync';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

const NOME_PASTA = 'DelogoFin';
const NOME_ARQ_RESUMO = 'resumo-mobile.json';
const NOME_ARQ_FILA = 'fila-mobile.json';
const MIME_PASTA = 'application/vnd.google-apps.folder';

export type FetchLike = typeof fetch;

interface DriveFileEntry {
  id: string;
  name: string;
}

async function fetchComAuth(
  url: string,
  accessToken: string,
  init: RequestInit = {},
  fetchImpl: FetchLike = fetch
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  return fetchImpl(url, { ...init, headers });
}

async function extrairErroDrive(resp: Response, acao: string): Promise<Error> {
  let detalhe = '';
  try {
    const txt = await resp.text();
    const parsed = JSON.parse(txt) as { error?: { message?: string } };
    detalhe = parsed.error?.message ?? txt.slice(0, 180);
  } catch {
    // ignore
  }
  return new Error(`${acao} (HTTP ${resp.status})${detalhe ? `: ${detalhe}` : '.'}`);
}

async function buscarArquivo(
  accessToken: string,
  nome: string,
  parentId?: string,
  mimeType?: string,
  fetchImpl: FetchLike = fetch
): Promise<DriveFileEntry | null> {
  const filtros = [`name = '${nome.replace(/'/g, "\\'")}'`, 'trashed = false'];
  if (parentId) filtros.push(`'${parentId}' in parents`);
  if (mimeType) filtros.push(`mimeType = '${mimeType}'`);

  const q = encodeURIComponent(filtros.join(' and '));
  const resp = await fetchComAuth(
    `${DRIVE_API}/files?q=${q}&fields=files(id,name)&orderBy=modifiedTime%20desc&pageSize=10`,
    accessToken,
    {},
    fetchImpl
  );
  if (!resp.ok) {
    throw await extrairErroDrive(resp, `Erro ao buscar ${nome} no Google Drive`);
  }
  const data = (await resp.json()) as { files?: DriveFileEntry[] };
  return data.files?.[0] ?? null;
}

export async function garantirPastaDelogoFin(
  accessToken: string,
  fetchImpl: FetchLike = fetch
): Promise<string> {
  const existente = await buscarArquivo(
    accessToken,
    NOME_PASTA,
    undefined,
    MIME_PASTA,
    fetchImpl
  );
  if (existente) return existente.id;

  const resp = await fetchComAuth(
    `${DRIVE_API}/files?fields=id`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: NOME_PASTA, mimeType: MIME_PASTA }),
    },
    fetchImpl
  );
  if (!resp.ok) {
    throw await extrairErroDrive(resp, 'Não foi possível criar a pasta DelogoFin no Drive');
  }
  const json = (await resp.json()) as { id: string };
  return json.id;
}

export async function lerJsonDrive<T>(
  accessToken: string,
  pastaId: string,
  nomeArquivo: string,
  fetchImpl: FetchLike = fetch
): Promise<T | null> {
  const arq = await buscarArquivo(
    accessToken,
    nomeArquivo,
    pastaId,
    undefined,
    fetchImpl
  );
  if (!arq) return null;

  const resp = await fetchComAuth(
    `${DRIVE_API}/files/${arq.id}?alt=media`,
    accessToken,
    {},
    fetchImpl
  );
  if (!resp.ok) {
    throw await extrairErroDrive(resp, `Erro ao baixar ${nomeArquivo}`);
  }
  const texto = await resp.text();
  if (!texto.trim()) return null;
  return JSON.parse(texto) as T;
}

export async function escreverJsonDrive(
  accessToken: string,
  pastaId: string,
  nomeArquivo: string,
  dados: unknown,
  fetchImpl: FetchLike = fetch
): Promise<string> {
  const existente = await buscarArquivo(
    accessToken,
    nomeArquivo,
    pastaId,
    undefined,
    fetchImpl
  );

  const boundary = `delogofin_mob_${Date.now().toString(36)}`;
  const meta = existente
    ? { name: nomeArquivo }
    : { name: nomeArquivo, parents: [pastaId] };

  const corpo =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(dados, null, 2)}\r\n` +
    `--${boundary}--`;

  const url = existente
    ? `${DRIVE_UPLOAD_API}/files/${existente.id}?uploadType=multipart&fields=id`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`;

  const resp = await fetchComAuth(
    url,
    accessToken,
    {
      method: existente ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: corpo,
    },
    fetchImpl
  );

  if (!resp.ok) {
    throw await extrairErroDrive(resp, `Falha ao gravar ${nomeArquivo} no Google Drive`);
  }
  const json = (await resp.json()) as { id: string };
  return json.id;
}

export interface ResultadoReconciliacaoFila {
  filaParaSubir: ItemFilaMobile[] | null;
  filaLocalAtualizada: ItemFilaMobile[];
  consumidosPeloDesktop: number;
}

/**
 * Reconcilia a fila offline local com o `fila-mobile.json` do Drive:
 * - Itens que já haviam sido enviados (`sincronizadoDrive: true`) e não constam mais no remoto
 *   foram consumidos pelo Desktop e são removidos do aparelho.
 * - Novos itens locais (`!sincronizadoDrive`) são mesclados aos pendentes do remoto e enviados.
 */
export function reconciliarFilaComRemoto(
  filaLocal: ItemFilaMobile[],
  filaRemota: FilaMobile | null
): ResultadoReconciliacaoFila {
  const itensRemotos = Array.isArray(filaRemota?.itens) ? filaRemota.itens : [];
  const idsRemotos = new Set(itensRemotos.map((i) => i.id));

  let consumidosPeloDesktop = 0;
  const novosLocais: ItemFilaMobile[] = [];

  for (const item of filaLocal) {
    if (item.sincronizadoDrive && !idsRemotos.has(item.id)) {
      consumidosPeloDesktop += 1;
      continue;
    }
    if (!idsRemotos.has(item.id)) {
      novosLocais.push({ ...item, sincronizadoDrive: true });
    }
  }

  const combinados: ItemFilaMobile[] = [
    ...itensRemotos.map((i) => ({ ...i, sincronizadoDrive: true })),
    ...novosLocais,
  ];

  return {
    filaParaSubir: novosLocais.length > 0 ? combinados : null,
    filaLocalAtualizada: combinados,
    consumidosPeloDesktop,
  };
}

export async function sincronizarMobileComDrive(params: {
  filaLocal: ItemFilaMobile[];
  deviceId: string;
  accessTokenCustom?: string;
  fetchImpl?: FetchLike;
}): Promise<ResultadoSyncMobile> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const accessToken =
    params.accessTokenCustom ?? (await obterAccessTokenValidoMobile());

  const pastaId = await garantirPastaDelogoFin(accessToken, fetchImpl);
  const [filaRemota, resumoRemoto] = await Promise.all([
    lerJsonDrive<FilaMobile>(accessToken, pastaId, NOME_ARQ_FILA, fetchImpl),
    lerJsonDrive<ResumoMobile>(accessToken, pastaId, NOME_ARQ_RESUMO, fetchImpl),
  ]);

  const reconciliado = reconciliarFilaComRemoto(params.filaLocal, filaRemota);
  const sincronizadoEm = new Date().toISOString();

  if (reconciliado.filaParaSubir) {
    const payloadFila: FilaMobile = {
      schemaVersion: 1,
      atualizadoEm: sincronizadoEm,
      deviceId: params.deviceId,
      itens: reconciliado.filaParaSubir,
    };
    await escreverJsonDrive(
      accessToken,
      pastaId,
      NOME_ARQ_FILA,
      payloadFila,
      fetchImpl
    );
  }

  return {
    resumoRemoto,
    filaAtualizada: reconciliado.filaLocalAtualizada,
    consumidosPeloDesktop: reconciliado.consumidosPeloDesktop,
    sincronizadoEm,
  };
}

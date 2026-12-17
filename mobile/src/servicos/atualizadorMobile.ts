import { Browser } from '@capacitor/browser';
import {
  Capacitor,
  CapacitorHttp,
  registerPlugin,
  type PluginListenerHandle,
} from '@capacitor/core';

export const REPOSITORIO_GITHUB_RELEASES =
  'https://github.com/1883639-5/delogofin-desktop/releases';
export const API_GITHUB_RELEASES =
  'https://api.github.com/repos/1883639-5/delogofin-desktop/releases?per_page=10';
export const VERSAO_APP_MOBILE =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.5.1';

export type EstadoAtualizacaoMobile =
  | 'ocioso'
  | 'verificando'
  | 'atualizado'
  | 'disponivel'
  | 'baixando'
  | 'permissao_pendente'
  | 'instalando'
  | 'erro';

export interface StatusAtualizacaoMobile {
  estado: EstadoAtualizacaoMobile;
  versaoAtual: string;
  versaoDisponivel: string | null;
  tagDisponivel: string | null;
  apkUrl: string | null;
  tamanhoBytes: number | null;
  notasVersao: string | null;
  urlRelease: string;
  progressoPercentual: number;
  mensagem: string | null;
  verificadoEm: string | null;
}

export interface GitHubReleaseAssetApi {
  name: string;
  browser_download_url: string;
  size?: number;
}

export interface GitHubReleaseApi {
  tag_name: string;
  name?: string | null;
  body?: string | null;
  html_url?: string | null;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAssetApi[];
}

export interface ReleaseApkSelecionada {
  versao: string;
  tag: string;
  apkUrl: string;
  tamanhoBytes: number | null;
  notasVersao: string | null;
  urlRelease: string;
}

interface AppUpdaterPluginInterface {
  downloadAndInstall(opcoes: {
    url: string;
    fileName?: string;
  }): Promise<{ status: 'installing' | 'needs_permission' }>;
  installDownloadedApk(): Promise<{
    status: 'installing' | 'needs_permission' | 'missing_file';
  }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (evento: {
      percent: number;
      receivedBytes: number;
      totalBytes: number;
    }) => void
  ): Promise<PluginListenerHandle>;
}

const AppUpdater = registerPlugin<AppUpdaterPluginInterface>('AppUpdater');

export function normalizarVersao(texto: string): string {
  const match = String(texto ?? '').match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return '0.0.0';
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`;
}

export function compararVersoes(a: string, b: string): number {
  const pa = normalizarVersao(a).split('.').map(Number);
  const pb = normalizarVersao(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff > 0) return 1;
    if (diff < 0) return -1;
  }
  return 0;
}

function limparNotas(body: string | null | undefined): string | null {
  if (!body) return null;
  const limpo = body.replace(/\r\n/g, '\n').trim();
  return limpo || null;
}

export function selecionarReleaseComApk(
  releases: GitHubReleaseApi[]
): ReleaseApkSelecionada | null {
  let melhor: ReleaseApkSelecionada | null = null;

  for (const rel of releases) {
    if (rel.draft || rel.prerelease) continue;
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const assetApk =
      assets.find((a) => a.name === 'DelogoFin-Mobile.apk') ??
      assets.find((a) => a.name.toLowerCase().endsWith('.apk'));

    if (!assetApk?.browser_download_url) continue;

    const versao = normalizarVersao(rel.tag_name || rel.name || '');
    if (versao === '0.0.0') continue;

    if (!melhor || compararVersoes(versao, melhor.versao) > 0) {
      melhor = {
        versao,
        tag: rel.tag_name,
        apkUrl: assetApk.browser_download_url,
        tamanhoBytes: typeof assetApk.size === 'number' ? assetApk.size : null,
        notasVersao: limparNotas(rel.body),
        urlRelease: rel.html_url || REPOSITORIO_GITHUB_RELEASES,
      };
    }
  }

  return melhor;
}

export function traduzirErroAtualizacaoMobile(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();

  if (lower.includes('404') || lower.includes('not found')) {
    return 'Nenhuma Release pública encontrada no GitHub ainda.';
  }
  if (lower.includes('403') || lower.includes('rate limit')) {
    return 'Limite de consultas do GitHub atingido temporariamente. Tente em alguns minutos.';
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('unknownhost') ||
    lower.includes('unable to resolve host') ||
    lower.includes('timeout') ||
    lower.includes('offline')
  ) {
    return 'Sem conexão com a internet para verificar atualizações.';
  }
  if (lower.includes('apk') && (lower.includes('inválid') || lower.includes('corrompid'))) {
    return msg;
  }
  return msg || 'Não foi possível verificar atualizações agora.';
}

export function criarStatusAtualizacaoInicial(
  versaoAtual = VERSAO_APP_MOBILE
): StatusAtualizacaoMobile {
  return {
    estado: 'ocioso',
    versaoAtual,
    versaoDisponivel: null,
    tagDisponivel: null,
    apkUrl: null,
    tamanhoBytes: null,
    notasVersao: null,
    urlRelease: REPOSITORIO_GITHUB_RELEASES,
    progressoPercentual: 0,
    mensagem: null,
    verificadoEm: null,
  };
}

async function buscarReleasesGitHub(): Promise<GitHubReleaseApi[]> {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'DelogoFin-Mobile',
  };

  if (Capacitor.isNativePlatform()) {
    const resp = await CapacitorHttp.get({
      url: API_GITHUB_RELEASES,
      headers,
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new Error(`HTTP ${resp.status} ao consultar GitHub Releases`);
    }
    const data =
      typeof resp.data === 'string'
        ? (JSON.parse(resp.data) as GitHubReleaseApi[])
        : (resp.data as GitHubReleaseApi[]);
    return Array.isArray(data) ? data : [];
  }

  const resp = await fetch(API_GITHUB_RELEASES, { headers });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} ao consultar GitHub Releases`);
  }
  const data = (await resp.json()) as GitHubReleaseApi[];
  return Array.isArray(data) ? data : [];
}

export async function verificarAtualizacaoMobile(
  versaoAtual = VERSAO_APP_MOBILE
): Promise<StatusAtualizacaoMobile> {
  const verificadoEm = new Date().toISOString();
  try {
    const releases = await buscarReleasesGitHub();
    const selecionada = selecionarReleaseComApk(releases);

    if (!selecionada) {
      return {
        ...criarStatusAtualizacaoInicial(versaoAtual),
        estado: 'erro',
        mensagem: 'Nenhum APK público encontrado no GitHub Releases ainda.',
        verificadoEm,
      };
    }

    const temNova = compararVersoes(selecionada.versao, versaoAtual) > 0;
    return {
      estado: temNova ? 'disponivel' : 'atualizado',
      versaoAtual,
      versaoDisponivel: selecionada.versao,
      tagDisponivel: selecionada.tag,
      apkUrl: selecionada.apkUrl,
      tamanhoBytes: selecionada.tamanhoBytes,
      notasVersao: selecionada.notasVersao,
      urlRelease: selecionada.urlRelease,
      progressoPercentual: 0,
      mensagem: temNova
        ? `Nova versão v${selecionada.versao} disponível para instalar.`
        : `Você já está na versão mais recente (v${versaoAtual}).`,
      verificadoEm,
    };
  } catch (err) {
    return {
      ...criarStatusAtualizacaoInicial(versaoAtual),
      estado: 'erro',
      mensagem: traduzirErroAtualizacaoMobile(err),
      verificadoEm,
    };
  }
}

export async function baixarEInstalarAtualizacaoMobile(
  apkUrl: string,
  onProgresso?: (pct: number) => void
): Promise<{ status: 'installing' | 'needs_permission' | 'opened_browser' }> {
  if (!Capacitor.isNativePlatform()) {
    window.open(apkUrl, '_blank', 'noopener');
    return { status: 'opened_browser' };
  }

  let handle: PluginListenerHandle | null = null;
  try {
    if (onProgresso) {
      handle = await AppUpdater.addListener('downloadProgress', (ev) => {
        onProgresso(Math.max(0, Math.min(100, Math.round(ev.percent))));
      });
    }
    return await AppUpdater.downloadAndInstall({
      url: apkUrl,
      fileName: 'DelogoFin-Mobile.apk',
    });
  } finally {
    if (handle) {
      await handle.remove().catch(() => undefined);
    }
  }
}

export async function instalarApkBaixadoMobile(): Promise<{
  status: 'installing' | 'needs_permission' | 'missing_file';
}> {
  if (!Capacitor.isNativePlatform()) {
    return { status: 'missing_file' };
  }
  return AppUpdater.installDownloadedApk();
}

export async function abrirReleasesNoNavegador(
  url = REPOSITORIO_GITHUB_RELEASES
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url });
    return;
  }
  window.open(url, '_blank', 'noopener');
}

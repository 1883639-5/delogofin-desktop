import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { autoUpdater, type UpdateInfo } from 'electron-updater';
import type { StatusAtualizacaoApp } from '@/compartilhado/tipos';

export const REPOSITORIO_GITHUB_RELEASES =
  'https://github.com/1883639-5/delogofin-desktop/releases';

export interface AdaptadorAtualizacaoApp {
  obterStatus(): StatusAtualizacaoApp;
  verificarAtualizacoes(): Promise<StatusAtualizacaoApp>;
  baixarAtualizacao(): Promise<StatusAtualizacaoApp>;
  instalarAtualizacao(): Promise<void>;
}

function extrairNotasTexto(releaseNotes: UpdateInfo['releaseNotes']): string | null {
  if (!releaseNotes) return null;
  if (typeof releaseNotes === 'string') {
    const limpo = releaseNotes.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return limpo || null;
  }
  if (Array.isArray(releaseNotes)) {
    const joined = releaseNotes
      .map((item) => (typeof item?.note === 'string' ? item.note : ''))
      .join(' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return joined || null;
  }
  return null;
}

function traduzirErroAtualizacao(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();

  if (lower.includes('404') || lower.includes('not found') || lower.includes('latest.yml')) {
    return 'Nenhuma versão pública encontrada no GitHub Releases ainda. Verifique se o repositório está público e com uma Release publicada.';
  }
  if (
    lower.includes('err_internet_disconnected') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('network')
  ) {
    return 'Sem conexão com a internet para consultar o GitHub Releases.';
  }
  if (lower.includes('403') || lower.includes('rate limit')) {
    return 'Limite de consultas do GitHub atingido temporariamente. Tente novamente em alguns minutos.';
  }
  return msg || 'Não foi possível verificar atualizações agora.';
}

/**
 * Gerencia verificação, download e instalação de novas versões via GitHub Releases
 * usando `electron-updater` (NSIS + latest.yml).
 */
export class GerenciadorAtualizacaoElectron implements AdaptadorAtualizacaoApp {
  private status: StatusAtualizacaoApp;
  private aoMudarStatus?: (status: StatusAtualizacaoApp) => void;
  private antesDeInstalar?: () => Promise<void>;
  private ouvintesRegistrados = false;

  constructor(opcoes?: {
    aoMudarStatus?: (status: StatusAtualizacaoApp) => void;
    antesDeInstalar?: () => Promise<void>;
  }) {
    this.aoMudarStatus = opcoes?.aoMudarStatus;
    this.antesDeInstalar = opcoes?.antesDeInstalar;

    const versaoAtual = app.getVersion();
    const suportado = this.verificarSuporteNativo();

    this.status = {
      estado: suportado ? 'ocioso' : 'indisponivel',
      versaoAtual,
      versaoDisponivel: null,
      notasVersao: null,
      progressoPercentual: 0,
      mensagem: suportado
        ? null
        : 'Atualização automática disponível apenas no aplicativo instalado pelo DelogoFin Setup (.exe).',
      verificadoEm: null,
      suportado,
      urlRelease: REPOSITORIO_GITHUB_RELEASES,
    };

    if (suportado) {
      this.configurarAutoUpdater();
    }
  }

  private verificarSuporteNativo(): boolean {
    if (!app.isPackaged) return false;
    const caminhoAppUpdateYml = path.join(process.resourcesPath ?? '', 'app-update.yml');
    return fs.existsSync(caminhoAppUpdateYml);
  }

  private emitir(parcial: Partial<StatusAtualizacaoApp>): StatusAtualizacaoApp {
    this.status = { ...this.status, ...parcial };
    this.aoMudarStatus?.(this.status);
    return this.status;
  }

  private configurarAutoUpdater(): void {
    if (this.ouvintesRegistrados) return;
    this.ouvintesRegistrados = true;

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;

    autoUpdater.on('checking-for-update', () => {
      this.emitir({
        estado: 'verificando',
        mensagem: 'Consultando novas versões no GitHub Releases...',
        progressoPercentual: 0,
      });
    });

    autoUpdater.on('update-available', (info) => {
      this.emitir({
        estado: 'disponivel',
        versaoDisponivel: info.version,
        notasVersao: extrairNotasTexto(info.releaseNotes),
        progressoPercentual: 0,
        verificadoEm: new Date().toISOString(),
        mensagem: `Nova versão v${info.version} disponível para download.`,
      });
    });

    autoUpdater.on('update-not-available', () => {
      this.emitir({
        estado: 'atualizado',
        versaoDisponivel: null,
        notasVersao: null,
        progressoPercentual: 0,
        verificadoEm: new Date().toISOString(),
        mensagem: `Você já está na versão mais recente (v${this.status.versaoAtual}).`,
      });
    });

    autoUpdater.on('download-progress', (prog) => {
      const pct = Math.max(0, Math.min(100, Math.round(prog.percent)));
      this.emitir({
        estado: 'baixando',
        progressoPercentual: pct,
        mensagem: `Baixando atualização... ${pct}%`,
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      this.emitir({
        estado: 'pronto',
        versaoDisponivel: info.version,
        progressoPercentual: 100,
        verificadoEm: new Date().toISOString(),
        mensagem: `Versão v${info.version} baixada e pronta para instalar.`,
      });
    });

    autoUpdater.on('error', (err) => {
      this.emitir({
        estado: 'erro',
        mensagem: traduzirErroAtualizacao(err),
      });
    });
  }

  public obterStatus(): StatusAtualizacaoApp {
    return { ...this.status };
  }

  public async verificarAtualizacoes(): Promise<StatusAtualizacaoApp> {
    if (!this.status.suportado) {
      return this.emitir({
        estado: 'indisponivel',
        verificadoEm: new Date().toISOString(),
        mensagem:
          'Atualização direta requer o instalador Windows (DelogoFin Setup .exe). No modo portátil ou desenvolvimento, baixe pelo GitHub Releases.',
      });
    }

    if (this.status.estado === 'baixando') {
      return this.obterStatus();
    }

    this.emitir({
      estado: 'verificando',
      mensagem: 'Consultando novas versões no GitHub Releases...',
    });

    try {
      await autoUpdater.checkForUpdates();
      return this.obterStatus();
    } catch (err) {
      return this.emitir({
        estado: 'erro',
        verificadoEm: new Date().toISOString(),
        mensagem: traduzirErroAtualizacao(err),
      });
    }
  }

  public async baixarAtualizacao(): Promise<StatusAtualizacaoApp> {
    if (!this.status.suportado) {
      return this.obterStatus();
    }
    if (this.status.estado === 'pronto' || this.status.estado === 'baixando') {
      return this.obterStatus();
    }

    this.emitir({
      estado: 'baixando',
      progressoPercentual: 0,
      mensagem: 'Iniciando download da atualização...',
    });

    try {
      await autoUpdater.downloadUpdate();
      return this.obterStatus();
    } catch (err) {
      return this.emitir({
        estado: 'erro',
        mensagem: traduzirErroAtualizacao(err),
      });
    }
  }

  public async instalarAtualizacao(): Promise<void> {
    if (!this.status.suportado || this.status.estado !== 'pronto') {
      throw new Error('Nenhuma atualização baixada pronta para instalar.');
    }
    if (this.antesDeInstalar) {
      await this.antesDeInstalar();
    }
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
  }
}

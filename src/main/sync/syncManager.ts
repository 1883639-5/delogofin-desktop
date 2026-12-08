import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  BackupRemotoInfo,
  ConflitoSyncInfo,
  EstadoSync,
  StatusSyncInfo,
} from '@/compartilhado/tipos';
import { SCHEMA_VERSION } from '@/main/db/schema';
import type { RepositorioDelogoFin } from '@/main/db/repositorio';
import type { CofreCredenciais } from '@/main/seguranca/cofre';
import type { AdaptadorDrive, MetaSyncRemoto } from './tiposSync';
import type { FilaMobile, ResumoMobile } from '@/compartilhado/tiposMobileSync';

export interface PonteMobileSync {
  gerarResumo: () => ResumoMobile;
  consumirFila: (fila: FilaMobile) => { aplicados: number; filaRestante: FilaMobile };
}

export interface OpcoesSyncManager {
  caminhoBancoLocal: string;
  getRepositorio: () => RepositorioDelogoFin;
  reabrirRepositorio: () => void;
  cofre: CofreCredenciais;
  drive: AdaptadorDrive;
  debounceMs?: number;
  aoMudarStatus?: (status: StatusSyncInfo) => void;
  ponteMobile?: PonteMobileSync;
}

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function validarIntegridadeSqlite(caminhoArquivo: string): void {
  const tempDb = new Database(caminhoArquivo, { readonly: true });
  try {
    const res = tempDb.pragma('integrity_check') as Array<{ integrity_check: string }>;
    if (!res.length || res[0].integrity_check !== 'ok') {
      throw new Error('O arquivo baixado falhou na verificação de integridade do SQLite.');
    }
  } finally {
    tempDb.close();
  }
}

/**
 * Orquestrador de sincronização PC A ↔ PC B via Google Drive.
 *
 * Garantias:
 * - Gera snapshots atômicos via `VACUUM INTO` (nunca envia banco aberto ou `-wal`).
 * - Verifica SHA-256 + `PRAGMA integrity_check` antes de substituir o banco local.
 * - Controle otimista de versão: detecta edições simultâneas offline nos dois PCs
 *   e aciona resolução de conflito com backup automático antes de qualquer sobrescrita.
 */
export class SyncManager {
  private opcoes: OpcoesSyncManager;
  private estado: EstadoSync = 'desconectado';
  private mensagemErro: string | null = null;
  private conflito: ConflitoSyncInfo | null = null;
  private timerDebounce: NodeJS.Timeout | null = null;
  private emAndamento = false;
  private debounceMs: number;

  constructor(opcoes: OpcoesSyncManager) {
    this.opcoes = opcoes;
    this.debounceMs = opcoes.debounceMs ?? 3000;
    this.atualizarEstadoInicial();
  }

  private estaConectado(): boolean {
    const dados = this.opcoes.cofre.ler();
    return Boolean(dados.googleRefreshToken || dados.googleAccessToken);
  }

  private atualizarEstadoInicial(): void {
    if (!this.estaConectado()) {
      this.estado = 'desconectado';
    } else {
      const cfg = this.opcoes.getRepositorio().obterConfig();
      this.estado = cfg.alteracoesPendentes ? 'pendente' : 'sincronizado';
    }
  }

  public obterStatus(): StatusSyncInfo {
    const dadosCofre = this.opcoes.cofre.ler();
    const cfg = this.opcoes.getRepositorio().obterConfig();
    const conectado = this.estaConectado();

    return {
      estado: conectado ? this.estado : 'desconectado',
      conectado,
      emailGoogle: dadosCofre.googleEmail ?? null,
      clientIdConfigurado: Boolean(dadosCofre.googleClientId),
      ultimaSyncEm: cfg.ultimaSyncEm,
      versaoLocal: cfg.ultimaVersaoSync,
      alteracoesPendentes: cfg.alteracoesPendentes,
      mensagemErro: this.mensagemErro,
      conflito: this.conflito,
    };
  }

  private notificar(): void {
    this.opcoes.aoMudarStatus?.(this.obterStatus());
  }

  public notificarAlteracaoLocal(): void {
    if (!this.estaConectado() || this.estado === 'conflito') return;
    this.estado = 'pendente';
    this.notificar();

    if (this.timerDebounce) clearTimeout(this.timerDebounce);
    this.timerDebounce = setTimeout(() => {
      void this.sincronizarAgora();
    }, this.debounceMs);
  }

  public cancelarAgendamento(): void {
    if (this.timerDebounce) {
      clearTimeout(this.timerDebounce);
      this.timerDebounce = null;
    }
  }

  public marcarConectado(): void {
    this.mensagemErro = null;
    this.conflito = null;
    this.estado = 'pendente';
    this.notificar();
  }

  public desconectar(): void {
    this.cancelarAgendamento();
    this.opcoes.cofre.limparGoogleTokens();
    this.estado = 'desconectado';
    this.mensagemErro = null;
    this.conflito = null;
    this.notificar();
  }

  private criarSnapshotAtomico(): Buffer {
    const tempPath = path.join(
      os.tmpdir(),
      `delogofin-snap-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.db`
    );
    try {
      const db = this.opcoes.getRepositorio().getDb();
      const escaped = tempPath.replace(/'/g, "''");
      db.exec(`VACUUM INTO '${escaped}'`);
      return fs.readFileSync(tempPath);
    } finally {
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
    }
  }

  private substituirBancoLocalComSeguranca(bufferRemoto: Buffer, shaEsperado?: string): void {
    if (shaEsperado) {
      const real = sha256Buffer(bufferRemoto);
      if (real !== shaEsperado) {
        throw new Error('Falha de integridade: o hash SHA-256 do banco baixado não confere.');
      }
    }

    const dir = path.dirname(this.opcoes.caminhoBancoLocal);
    fs.mkdirSync(dir, { recursive: true });

    const tmpDownload = `${this.opcoes.caminhoBancoLocal}.download.${Date.now()}.db`;
    fs.writeFileSync(tmpDownload, bufferRemoto);

    try {
      validarIntegridadeSqlite(tmpDownload);

      // Salva backup local rápido antes de trocar
      const backupLocal = `${this.opcoes.caminhoBancoLocal}.bak`;
      if (fs.existsSync(this.opcoes.caminhoBancoLocal)) {
        const snapAtual = this.criarSnapshotAtomico();
        fs.writeFileSync(backupLocal, snapAtual);
      }

      // Fecha conexão atual, remove WAL/SHM antigos, troca arquivo atomicamente e reabre
      this.opcoes.getRepositorio().fechar();
      for (const sufixo of ['-wal', '-shm']) {
        const aux = `${this.opcoes.caminhoBancoLocal}${sufixo}`;
        if (fs.existsSync(aux)) fs.unlinkSync(aux);
      }

      fs.renameSync(tmpDownload, this.opcoes.caminhoBancoLocal);
      this.opcoes.reabrirRepositorio();
    } catch (err) {
      if (fs.existsSync(tmpDownload)) fs.unlinkSync(tmpDownload);
      throw err;
    }
  }

  /**
   * Executa um ciclo completo de sincronização (pull / push / detecção de conflito).
   */
  public async sincronizarAgora(): Promise<StatusSyncInfo> {
    if (!this.estaConectado()) {
      this.estado = 'desconectado';
      this.notificar();
      return this.obterStatus();
    }

    if (this.emAndamento) {
      return this.obterStatus();
    }

    this.cancelarAgendamento();
    this.emAndamento = true;
    this.estado = 'sincronizando';
    this.mensagemErro = null;
    this.notificar();

    try {
      const repo = this.opcoes.getRepositorio();
      const cfg = repo.obterConfig();
      const resumoLocal = repo.obterContagemResumo();
      const metaRemoto = await this.opcoes.drive.lerMeta();

      // Caso 1: Primeiro envio para o Google Drive (nenhum arquivo remoto ainda)
      if (!metaRemoto) {
        await this.consumirFilaMobileSeHouver();
        await this.enviarVersaoLocal(1);
        await this.publicarResumoMobile();
        return this.obterStatus();
      }

      // Caso 2: Remoto é mais novo que nossa última versão sincronizada
      if (metaRemoto.syncVersion > cfg.ultimaVersaoSync) {
        // Se também temos alterações locais não sincronizadas (e não estamos num banco vazio recém-instalado no PC B)
        const bancoLocalVazio =
          cfg.ultimaVersaoSync === 0 &&
          resumoLocal.contas === 0 &&
          resumoLocal.cartoes === 0 &&
          resumoLocal.lancamentos === 0;

        if (cfg.alteracoesPendentes && !bancoLocalVazio) {
          this.estado = 'conflito';
          this.conflito = {
            versaoLocal: cfg.ultimaVersaoSync,
            versaoRemota: metaRemoto.syncVersion,
            dispositivoRemoto: metaRemoto.deviceName,
            atualizadoRemotoEm: metaRemoto.updatedAt,
            resumoLocal,
            resumoRemoto: metaRemoto.resumo ?? null,
          };
          this.notificar();
          return this.obterStatus();
        }

        // Sem alterações locais concorrentes -> baixa do Drive com segurança
        await this.baixarVersaoRemota(metaRemoto);
        const aplicouDoMobile = await this.consumirFilaMobileSeHouver();
        if (aplicouDoMobile) {
          await this.enviarVersaoLocal(metaRemoto.syncVersion + 1);
        }
        await this.publicarResumoMobile();
        return this.obterStatus();
      }

      const aplicouFilaMobile = await this.consumirFilaMobileSeHouver();

      // Caso 3: Mesma versão (ou local à frente) e existem alterações pendentes (locais ou vindas do celular)
      if (
        aplicouFilaMobile ||
        cfg.alteracoesPendentes ||
        metaRemoto.syncVersion < cfg.ultimaVersaoSync
      ) {
        const proximaVersao = Math.max(metaRemoto.syncVersion, cfg.ultimaVersaoSync) + 1;
        await this.enviarVersaoLocal(proximaVersao);
        await this.publicarResumoMobile();
        return this.obterStatus();
      }

      // Caso 4: Já está 100% em dia (garante que o resumo mobile exista atualizado)
      await this.publicarResumoMobile();
      this.estado = 'sincronizado';
      this.conflito = null;
      this.notificar();
      return this.obterStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const pareceOffline =
        /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network/i.test(msg);
      this.estado = pareceOffline ? 'offline' : 'erro';
      this.mensagemErro = pareceOffline
        ? 'Sem conexão com a internet. Suas alterações estão salvas localmente e serão enviadas assim que voltar.'
        : msg;
      this.notificar();
      return this.obterStatus();
    } finally {
      this.emAndamento = false;
    }
  }

  private async consumirFilaMobileSeHouver(): Promise<boolean> {
    const ponte = this.opcoes.ponteMobile;
    if (!ponte || !this.opcoes.drive.lerJson || !this.opcoes.drive.escreverJson) {
      return false;
    }
    try {
      const bruto = await this.opcoes.drive.lerJson('fila-mobile.json');
      if (!bruto || typeof bruto !== 'object') return false;
      const fila = bruto as FilaMobile;
      if (!Array.isArray(fila.itens) || fila.itens.length === 0) return false;

      const resultado = ponte.consumirFila(fila);
      if (resultado.aplicados > 0) {
        await this.opcoes.drive.escreverJson('fila-mobile.json', resultado.filaRestante);
        return true;
      }
      return false;
    } catch {
      // Falha na fila mobile não deve interromper o sync principal do Desktop
      return false;
    }
  }

  private async publicarResumoMobile(): Promise<void> {
    const ponte = this.opcoes.ponteMobile;
    if (!ponte || !this.opcoes.drive.escreverJson) return;
    try {
      const resumo = ponte.gerarResumo();
      await this.opcoes.drive.escreverJson('resumo-mobile.json', resumo);
    } catch {
      // Falha ao gerar resumo mobile não deve invalidar o sync do Desktop
    }
  }

  private async enviarVersaoLocal(novaVersao: number): Promise<void> {
    const repo = this.opcoes.getRepositorio();
    const cfg = repo.obterConfig();
    const agora = new Date().toISOString();

    // Primeiro atualiza metadados locais para que o snapshot já reflita a nova versão sincronizada
    repo.atualizarMetadadosSync({
      ultimaVersaoSync: novaVersao,
      ultimoHashSync: cfg.ultimoHashSync,
      ultimaSyncEm: agora,
      alteracoesPendentes: false,
    });

    const snapshot = this.criarSnapshotAtomico();
    const hash = sha256Buffer(snapshot);

    const meta: MetaSyncRemoto = {
      syncVersion: novaVersao,
      sha256: hash,
      deviceId: cfg.deviceId,
      deviceName: cfg.nomeDispositivo,
      updatedAt: agora,
      schemaVersion: SCHEMA_VERSION,
      resumo: repo.obterContagemResumo(),
    };

    try {
      await this.opcoes.drive.enviarBancoEMeta(snapshot, meta);

      // Backup automático a cada envio (com rotação dos últimos 10)
      const carimbo = agora.replace(/[:.]/g, '-');
      await this.opcoes.drive.salvarBackup(
        `delogofin-v${novaVersao}-${carimbo}.db`,
        snapshot,
        10
      );

      repo.atualizarMetadadosSync({
        ultimaVersaoSync: novaVersao,
        ultimoHashSync: hash,
        ultimaSyncEm: agora,
        alteracoesPendentes: false,
      });

      this.estado = 'sincronizado';
      this.conflito = null;
      this.mensagemErro = null;
      this.notificar();
    } catch (err) {
      // Restaura flag pendente caso o upload tenha falhado
      repo.atualizarMetadadosSync({
        ultimaVersaoSync: cfg.ultimaVersaoSync,
        ultimoHashSync: cfg.ultimoHashSync,
        ultimaSyncEm: cfg.ultimaSyncEm,
        alteracoesPendentes: true,
      });
      throw err;
    }
  }

  private async baixarVersaoRemota(metaRemoto: MetaSyncRemoto): Promise<void> {
    const buf = await this.opcoes.drive.baixarBanco();
    if (!buf) {
      throw new Error('Metadados encontrados no Google Drive, mas o arquivo delogofin.db está ausente.');
    }

    const cfgAntes = this.opcoes.getRepositorio().obterConfig();
    this.substituirBancoLocalComSeguranca(buf, metaRemoto.sha256);

    // Preserva identificação deste computador (PC A vs PC B) e atualiza metadados de sync
    const repoNovo = this.opcoes.getRepositorio();
    repoNovo
      .getDb()
      .prepare('UPDATE configuracoes SET device_id = ?, nome_dispositivo = ? WHERE id = 1')
      .run(cfgAntes.deviceId, cfgAntes.nomeDispositivo);

    repoNovo.atualizarMetadadosSync({
      ultimaVersaoSync: metaRemoto.syncVersion,
      ultimoHashSync: metaRemoto.sha256,
      ultimaSyncEm: new Date().toISOString(),
      alteracoesPendentes: false,
    });

    this.estado = 'sincronizado';
    this.conflito = null;
    this.mensagemErro = null;
    this.notificar();
  }

  /**
   * Resolve um conflito entre PC A e PC B salvando antes um backup da versão descartada
   * em `DelogoFin/backups/` para que nenhum dado jamais seja perdido.
   */
  public async resolverConflito(
    escolha: 'usar_local' | 'usar_remoto'
  ): Promise<StatusSyncInfo> {
    if (!this.estaConectado()) {
      throw new Error('Google Drive desconectado.');
    }

    this.emAndamento = true;
    this.estado = 'sincronizando';
    this.notificar();

    try {
      const metaRemoto = await this.opcoes.drive.lerMeta();
      const carimbo = new Date().toISOString().replace(/[:.]/g, '-');

      if (escolha === 'usar_local') {
        // Guarda o remoto atual como backup de conflito antes de sobrescrever
        const remotoAtual = await this.opcoes.drive.baixarBanco();
        if (remotoAtual) {
          await this.opcoes.drive.salvarBackup(
            `conflito-remoto-descartado-${carimbo}.db`,
            remotoAtual,
            15
          );
        }
        const novaVersao = (metaRemoto?.syncVersion ?? 0) + 1;
        await this.enviarVersaoLocal(novaVersao);
      } else {
        // Guarda o local atual como backup de conflito antes de baixar o remoto
        const snapLocal = this.criarSnapshotAtomico();
        await this.opcoes.drive.salvarBackup(
          `conflito-local-descartado-${carimbo}.db`,
          snapLocal,
          15
        );
        if (!metaRemoto) {
          throw new Error('Não há versão remota disponível no Google Drive.');
        }
        await this.baixarVersaoRemota(metaRemoto);
      }

      return this.obterStatus();
    } finally {
      this.emAndamento = false;
    }
  }

  public async listarBackupsRemotos(): Promise<BackupRemotoInfo[]> {
    if (!this.estaConectado()) return [];
    return this.opcoes.drive.listarBackups();
  }

  public async restaurarBackupRemoto(backupId: string): Promise<StatusSyncInfo> {
    if (!this.estaConectado()) {
      throw new Error('Conecte o Google Drive para restaurar um backup.');
    }

    this.emAndamento = true;
    this.estado = 'sincronizando';
    this.notificar();

    try {
      const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
      const snapAntes = this.criarSnapshotAtomico();
      await this.opcoes.drive.salvarBackup(
        `pre-restauracao-${carimbo}.db`,
        snapAntes,
        15
      );

      const bufBackup = await this.opcoes.drive.baixarBackup(backupId);
      const cfgAntes = this.opcoes.getRepositorio().obterConfig();

      this.substituirBancoLocalComSeguranca(bufBackup);

      const repoNovo = this.opcoes.getRepositorio();
      repoNovo
        .getDb()
        .prepare('UPDATE configuracoes SET device_id = ?, nome_dispositivo = ? WHERE id = 1')
        .run(cfgAntes.deviceId, cfgAntes.nomeDispositivo);

      const metaRemoto = await this.opcoes.drive.lerMeta();
      const novaVersao = Math.max(metaRemoto?.syncVersion ?? 0, cfgAntes.ultimaVersaoSync) + 1;
      await this.enviarVersaoLocal(novaVersao);

      return this.obterStatus();
    } finally {
      this.emAndamento = false;
    }
  }
}

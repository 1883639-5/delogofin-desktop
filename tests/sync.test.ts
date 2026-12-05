import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BackupRemotoInfo } from '@/compartilhado/tipos';
import type { AdaptadorDrive, MetaSyncRemoto } from '@/main/sync/tiposSync';
import { ServicosDelogoFin } from '@/main/servicos';

class DriveEmMemoria implements AdaptadorDrive {
  public meta: MetaSyncRemoto | null = null;
  public banco: Buffer | null = null;
  public backups: Array<{ info: BackupRemotoInfo; conteudo: Buffer }> = [];

  async lerMeta(): Promise<MetaSyncRemoto | null> {
    return this.meta ? structuredClone(this.meta) : null;
  }

  async baixarBanco(): Promise<Buffer | null> {
    return this.banco ? Buffer.from(this.banco) : null;
  }

  async enviarBancoEMeta(banco: Buffer, meta: MetaSyncRemoto): Promise<void> {
    this.banco = Buffer.from(banco);
    this.meta = structuredClone(meta);
  }

  async salvarBackup(nomeArquivo: string, banco: Buffer, maxBackups = 10): Promise<void> {
    this.backups.unshift({
      info: {
        id: `bkp-${this.backups.length + 1}-${Date.now()}`,
        nome: nomeArquivo,
        criadoEm: new Date().toISOString(),
        tamanhoBytes: banco.length,
      },
      conteudo: Buffer.from(banco),
    });
    if (this.backups.length > maxBackups) {
      this.backups = this.backups.slice(0, maxBackups);
    }
  }

  async listarBackups(): Promise<BackupRemotoInfo[]> {
    return this.backups.map((b) => b.info);
  }

  async baixarBackup(backupId: string): Promise<Buffer> {
    const achado = this.backups.find((b) => b.info.id === backupId);
    if (!achado) throw new Error('Backup não encontrado');
    return Buffer.from(achado.conteudo);
  }
}

const dirsTemporarios: string[] = [];

function criarComputador(nomePc: string, drive: DriveEmMemoria) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `delogofin-${nomePc}-`));
  dirsTemporarios.push(dir);
  const servicos = new ServicosDelogoFin({
    diretorioDados: dir,
    abrirNavegador: () => undefined,
    driveCustom: drive,
  });
  // Simula login Google já realizado neste computador
  servicos.cofre.salvar({
    googleClientId: 'test-client-id.apps.googleusercontent.com',
    googleRefreshToken: 'refresh-token-mock',
    googleAccessToken: 'access-token-mock',
    googleTokenExpiraEm: Date.now() + 3600_000,
    googleEmail: 'jefferson@gmail.com',
  });
  servicos.getRepositorio().atualizarConfig({ nomeDispositivo: nomePc });
  // Reseta pendência inicial de nome do PC no PC B se for PC novo vazio
  return servicos;
}

afterEach(() => {
  while (dirsTemporarios.length > 0) {
    const dir = dirsTemporarios.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Sincronização PC A ↔ PC B via Google Drive', () => {
  it('sincroniza dados criados no PC A para o PC B e vice-versa sem corrupção', async () => {
    const drive = new DriveEmMemoria();
    const pcA = criarComputador('PC-Casa', drive);
    const pcB = criarComputador('Notebook-Trabalho', drive);

    // PC A cria conta e lançamento e sincroniza
    const contaA = pcA.getRepositorio().criarConta({
      nome: 'Mercado Pago',
      banco: 'mercadopago',
      tipo: 'corrente',
      saldoInicial: 250000,
      dataSaldoInicial: '2026-12-01',
    });
    pcA.getRepositorio().criarLancamento({
      modo: 'despesa',
      descricao: 'Supermercado',
      valor: 42000,
      data: '2026-12-05',
      contaId: contaA.id,
      categoriaId: 'cat-mercado',
    });

    const stA = await pcA.sync.sincronizarAgora();
    expect(stA.estado).toBe('sincronizado');
    expect(stA.versaoLocal).toBe(1);
    expect(drive.meta?.syncVersion).toBe(1);
    expect(drive.backups.length).toBeGreaterThanOrEqual(1);

    // PC B (recém-instalado, banco vazio) sincroniza e recebe tudo do PC A
    const stB = await pcB.sync.sincronizarAgora();
    expect(stB.estado).toBe('sincronizado');
    expect(stB.versaoLocal).toBe(1);
    expect(pcB.getRepositorio().listarContas()).toHaveLength(1);
    expect(pcB.getRepositorio().listarTodosLancamentos()).toHaveLength(1);
    // Preserva o nome próprio do PC B!
    expect(pcB.getRepositorio().obterConfig().nomeDispositivo).toBe('Notebook-Trabalho');

    // PC B faz um novo lançamento e sincroniza -> versão 2
    const contaNoB = pcB.getRepositorio().listarContas()[0];
    pcB.getRepositorio().criarLancamento({
      modo: 'receita',
      descricao: 'Freelance',
      valor: 150000,
      data: '2026-12-06',
      contaId: contaNoB.id,
      categoriaId: 'cat-renda-extra',
    });
    const stB2 = await pcB.sync.sincronizarAgora();
    expect(stB2.versaoLocal).toBe(2);

    // PC A abre e sincroniza -> recebe o lançamento feito no PC B!
    const stA2 = await pcA.sync.sincronizarAgora();
    expect(stA2.estado).toBe('sincronizado');
    expect(stA2.versaoLocal).toBe(2);
    expect(pcA.getRepositorio().listarTodosLancamentos()).toHaveLength(2);
    expect(pcA.getRepositorio().obterConfig().nomeDispositivo).toBe('PC-Casa');

    await pcA.encerrarComSync();
    await pcB.encerrarComSync();
  });

  it('detecta conflito quando PC A e PC B editam offline e preserva backup ao resolver', async () => {
    const drive = new DriveEmMemoria();
    const pcA = criarComputador('PC-Casa', drive);
    const pcB = criarComputador('Notebook', drive);

    // Base comum v1
    const conta = pcA.getRepositorio().criarConta({
      nome: 'Caixa',
      banco: 'caixa',
      tipo: 'corrente',
      saldoInicial: 100000,
      dataSaldoInicial: '2026-12-01',
    });
    await pcA.sync.sincronizarAgora();
    await pcB.sync.sincronizarAgora();

    // PC A edita e sobe v2
    pcA.getRepositorio().criarLancamento({
      modo: 'despesa',
      descricao: 'Gasto no PC A',
      valor: 5000,
      data: '2026-12-05',
      contaId: conta.id,
      categoriaId: 'sub-compras-outros',
    });
    await pcA.sync.sincronizarAgora();
    expect(drive.meta?.syncVersion).toBe(2);

    // PC B (ainda na v1) edita offline antes de puxar a v2
    pcB.getRepositorio().criarLancamento({
      modo: 'despesa',
      descricao: 'Gasto offline no PC B',
      valor: 8000,
      data: '2026-12-05',
      contaId: conta.id,
      categoriaId: 'sub-compras-outros',
    });

    // Ao sincronizar PC B -> DEVE detectar conflito sem sobrescrever!
    const stConflito = await pcB.sync.sincronizarAgora();
    expect(stConflito.estado).toBe('conflito');
    expect(stConflito.conflito?.versaoLocal).toBe(1);
    expect(stConflito.conflito?.versaoRemota).toBe(2);
    expect(stConflito.conflito?.dispositivoRemoto).toBe('PC-Casa');

    const backupsAntes = drive.backups.length;
    // Resolve escolhendo manter os dados do PC B -> backup da versão do PC A é salvo no Drive!
    const stResolvido = await pcB.sync.resolverConflito('usar_local');
    expect(stResolvido.estado).toBe('sincronizado');
    expect(stResolvido.versaoLocal).toBe(3);
    expect(drive.backups.length).toBeGreaterThan(backupsAntes);
    expect(
      drive.backups.some((b) => b.info.nome.startsWith('conflito-remoto-descartado-'))
    ).toBe(true);

    // Testa restauração do backup descartado
    const bkpPcA = drive.backups.find((b) =>
      b.info.nome.startsWith('conflito-remoto-descartado-')
    )!;
    await pcB.sync.restaurarBackupRemoto(bkpPcA.info.id);
    const lancsRestaurados = pcB.getRepositorio().listarTodosLancamentos();
    expect(lancsRestaurados.some((l) => l.descricao === 'Gasto no PC A')).toBe(true);

    await pcA.encerrarComSync();
    await pcB.encerrarComSync();
  });
});

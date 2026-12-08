import type { BackupRemotoInfo } from '@/compartilhado/tipos';

export interface MetaSyncRemoto {
  syncVersion: number;
  sha256: string;
  deviceId: string;
  deviceName: string;
  updatedAt: string;
  schemaVersion: number;
  resumo: {
    contas: number;
    cartoes: number;
    lancamentos: number;
  };
}

export interface AdaptadorDrive {
  /** Lê os metadados da última versão sincronizada no Drive (ou null se primeiro uso). */
  lerMeta(): Promise<MetaSyncRemoto | null>;

  /** Baixa o arquivo binário `delogofin.db` atual do Drive. */
  baixarBanco(): Promise<Buffer | null>;

  /** Envia o novo `delogofin.db` e atualiza `sync-meta.json`. */
  enviarBancoEMeta(banco: Buffer, meta: MetaSyncRemoto): Promise<void>;

  /** Salva um snapshot na pasta `DelogoFin/backups/` e rotaciona mantendo os últimos N. */
  salvarBackup(nomeArquivo: string, banco: Buffer, maxBackups?: number): Promise<void>;

  /** Lista os backups disponíveis em `DelogoFin/backups/`. */
  listarBackups(): Promise<BackupRemotoInfo[]>;

  /** Baixa um backup específico pelo ID. */
  baixarBackup(backupId: string): Promise<Buffer>;

  /** Lê um arquivo JSON auxiliar dentro de `DelogoFin/` (ex.: `fila-mobile.json`). */
  lerJson?(nomeArquivo: string): Promise<unknown | null>;

  /** Cria ou atualiza um arquivo JSON auxiliar dentro de `DelogoFin/` (ex.: `resumo-mobile.json`). */
  escreverJson?(nomeArquivo: string, dados: unknown): Promise<void>;
}

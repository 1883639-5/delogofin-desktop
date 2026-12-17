import { ipcMain } from 'electron';
import type { DelogoFinAPI } from '@/compartilhado/api';
import { ZodError } from 'zod';

type MetodoApi = keyof Omit<DelogoFinAPI, 'aoMudarStatusSync' | 'aoMudarStatusAtualizacao'>;

function formatarErroSeguro(err: unknown): string {
  if (err instanceof ZodError) {
    return err.issues.map((i) => i.message).join(' ');
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Ocorreu um erro inesperado ao processar a operação.';
}

export function registrarHandlersIpc(
  api: Omit<DelogoFinAPI, 'aoMudarStatusSync' | 'aoMudarStatusAtualizacao'>
): void {
  const metodos = Object.keys(api) as MetodoApi[];

  for (const metodo of metodos) {
    const canal = `delogofin:${metodo}`;
    ipcMain.removeHandler(canal);
    ipcMain.handle(canal, async (_event, ...args: unknown[]) => {
      try {
        const fn = api[metodo] as (...params: unknown[]) => Promise<unknown>;
        const data = await fn(...args);
        return { ok: true, data };
      } catch (err) {
        return { ok: false, erro: formatarErroSeguro(err) };
      }
    });
  }
}

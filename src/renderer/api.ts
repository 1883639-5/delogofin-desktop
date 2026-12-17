import type { DelogoFinAPI } from '@/compartilhado/api';

declare global {
  interface Window {
    delogofin?: DelogoFinAPI;
  }
}

async function chamarHttp<T>(metodo: string, ...args: unknown[]): Promise<T> {
  const resp = await fetch(`/__dev_api/${metodo}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ args }),
  });
  const json = (await resp.json()) as { ok: true; data: T } | { ok: false; erro: string };
  if (!json.ok) {
    throw new Error(json.erro);
  }
  return json.data;
}

function criarFallbackDevHttp(): DelogoFinAPI {
  return new Proxy({} as DelogoFinAPI, {
    get(_target, prop: string) {
      if (prop === 'aoMudarStatusSync' || prop === 'aoMudarStatusAtualizacao') {
        return undefined;
      }
      return (...args: unknown[]) => chamarHttp(prop, ...args);
    },
  });
}

export const api: DelogoFinAPI =
  typeof window !== 'undefined' && window.delogofin
    ? window.delogofin
    : criarFallbackDevHttp();

import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { ZodError } from 'zod';
import { ServicosDelogoFin } from '../src/main/servicos';

const PORT = Number(process.env.DELOGOFIN_DEV_PORT ?? 4177);
const DATA_DIR =
  process.env.DELOGOFIN_DEV_DATA ??
  path.join(os.tmpdir(), 'delogofin-dev-preview');

const servicos = new ServicosDelogoFin({
  diretorioDados: DATA_DIR,
  abrirNavegador: (url) => {
    console.log('[DevPreview] URL OAuth:', url);
  },
});

const api = servicos.criarApi();

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST' || !req.url?.startsWith('/__dev_api/')) {
    res.writeHead(404);
    res.end(JSON.stringify({ ok: false, erro: 'Rota não encontrada' }));
    return;
  }

  const metodo = req.url.slice('/__dev_api/'.length) as keyof typeof api;
  const fn = api[metodo] as ((...args: unknown[]) => Promise<unknown>) | undefined;
  if (!fn) {
    res.writeHead(404);
    res.end(JSON.stringify({ ok: false, erro: `Método desconhecido: ${metodo}` }));
    return;
  }

  try {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    const parsed = raw ? (JSON.parse(raw) as { args?: unknown[] }) : { args: [] };
    const args = Array.isArray(parsed.args) ? parsed.args : [];
    const data = await fn(...args);
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true, data }));
  } catch (err) {
    console.error(`[DevPreview] erro em ${metodo}:`, err);
    const erro =
      err instanceof ZodError
        ? err.issues.map((i) => i.message).join(' ')
        : err instanceof Error
          ? err.message
          : 'Erro inesperado';
    res.writeHead(200);
    res.end(JSON.stringify({ ok: false, erro }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`DelogoFin dev preview API em http://127.0.0.1:${PORT} (dados em ${DATA_DIR})`);
});

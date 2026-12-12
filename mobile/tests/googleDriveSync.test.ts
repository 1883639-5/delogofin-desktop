import { describe, expect, it } from 'vitest';
import { RESUMO_DEMO } from '@/dados/resumoDemo';
import { decodificarCodigoPareamento } from '@/servicos/googleAuthMobile';
import {
  reconciliarFilaComRemoto,
  sincronizarMobileComDrive,
  type FetchLike,
} from '@/servicos/googleDriveMobile';
import type { FilaMobile, ItemFilaMobile } from '@/tipos/sync';

function itemDespesa(id: string, sincronizadoDrive: boolean): ItemFilaMobile {
  return {
    id,
    criadoEm: '2026-12-07T22:50:00Z',
    sincronizadoDrive,
    acao: 'novo_lancamento',
    dados: {
      tipo: 'despesa',
      descricao: `Item ${id}`,
      valor: 1500,
      data: '2026-12-07',
      categoriaId: 'cat-alimentacao',
      contaId: 'cta-caixa',
      cartaoId: null,
      contaDestinoId: null,
      totalParcelas: 1,
      status: 'confirmado',
    },
  };
}

describe('reconciliarFilaComRemoto', () => {
  it('remove itens já consumidos pelo Desktop e sobe apenas os novos itens offline', () => {
    const filaLocal: ItemFilaMobile[] = [
      itemDespesa('consumido-pc', true),
      itemDespesa('ainda-no-drive', true),
      itemDespesa('novo-offline', false),
    ];

    const filaRemota: FilaMobile = {
      schemaVersion: 1,
      atualizadoEm: '2026-12-07T22:51:00Z',
      deviceId: 'android-1',
      itens: [itemDespesa('ainda-no-drive', true)],
    };

    const res = reconciliarFilaComRemoto(filaLocal, filaRemota);

    expect(res.consumidosPeloDesktop).toBe(1);
    expect(res.filaParaSubir?.map((i) => i.id)).toEqual([
      'ainda-no-drive',
      'novo-offline',
    ]);
    expect(res.filaLocalAtualizada.every((i) => i.sincronizadoDrive === true)).toBe(
      true
    );
  });

  it('não reenvia fila ao Drive quando não há novos itens offline', () => {
    const filaLocal: ItemFilaMobile[] = [itemDespesa('ja-enviado', true)];
    const filaRemota: FilaMobile = {
      schemaVersion: 1,
      atualizadoEm: '2026-12-07T22:51:00Z',
      deviceId: 'android-1',
      itens: [itemDespesa('ja-enviado', true)],
    };

    const res = reconciliarFilaComRemoto(filaLocal, filaRemota);

    expect(res.filaParaSubir).toBeNull();
    expect(res.consumidosPeloDesktop).toBe(0);
    expect(res.filaLocalAtualizada).toHaveLength(1);
  });
});

describe('sincronizarMobileComDrive', () => {
  it('baixa resumo-mobile.json e envia fila-mobile.json via Drive API v3 mockada', async () => {
    let filaEnviada: FilaMobile | null = null;

    const mockFetch: FetchLike = async (input, init) => {
      const url = decodeURIComponent(String(input));

      // Busca pasta DelogoFin
      if (url.includes("mimeType = 'application/vnd.google-apps.folder'")) {
        return new Response(
          JSON.stringify({ files: [{ id: 'pasta-1', name: 'DelogoFin' }] }),
          { status: 200 }
        );
      }

      // Busca fila-mobile.json (ainda não existe)
      if (url.includes('fila-mobile.json') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }

      // Busca resumo-mobile.json
      if (url.includes('resumo-mobile.json')) {
        return new Response(
          JSON.stringify({ files: [{ id: 'res-id', name: 'resumo-mobile.json' }] }),
          { status: 200 }
        );
      }

      // Download alt=media do resumo-mobile.json
      if (url.includes('/files/res-id?alt=media')) {
        return new Response(JSON.stringify(RESUMO_DEMO), { status: 200 });
      }

      // Upload multipart de fila-mobile.json
      if (url.includes('upload/drive/v3/files') && init?.method === 'POST') {
        const bodyText = String(init.body ?? '');
        const partes = bodyText.split('\r\n\r\n');
        const jsonPart = partes[2]?.split('\r\n--')[0];
        if (jsonPart) {
          filaEnviada = JSON.parse(jsonPart) as FilaMobile;
        }
        return new Response(JSON.stringify({ id: 'fila-id' }), { status: 200 });
      }

      return new Response('Not found', { status: 404 });
    };

    const res = await sincronizarMobileComDrive({
      filaLocal: [itemDespesa('offline-1', false)],
      deviceId: 'android-pixel',
      accessTokenCustom: 'fake-token',
      fetchImpl: mockFetch,
    });

    expect(res.resumoRemoto?.saldoDisponivel).toBe(RESUMO_DEMO.saldoDisponivel);
    expect(filaEnviada).not.toBeNull();
    expect(filaEnviada!.itens).toHaveLength(1);
    expect(filaEnviada!.itens[0].id).toBe('offline-1');
    expect(res.filaAtualizada[0].sincronizadoDrive).toBe(true);
  });
});

describe('decodificarCodigoPareamento (DFMOB1)', () => {
  it('decodifica um código DFMOB1 válido gerado pelo Desktop', () => {
    const payload = JSON.stringify({
      clientId: '1234567890-abcdef.apps.googleusercontent.com',
      clientSecret: 'GOCSPX-segredo123',
      refreshToken: '1//0gRefreshTokenExemploMuitoLongo',
      email: 'jefferson@gmail.com',
    });
    const b64 = Buffer.from(payload, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const decodificado = decodificarCodigoPareamento(`DFMOB1:${b64}`);
    expect(decodificado.clientId).toBe('1234567890-abcdef.apps.googleusercontent.com');
    expect(decodificado.clientSecret).toBe('GOCSPX-segredo123');
    expect(decodificado.refreshToken).toBe('1//0gRefreshTokenExemploMuitoLongo');
    expect(decodificado.email).toBe('jefferson@gmail.com');
  });

  it('rejeita código sem o prefixo DFMOB1:', () => {
    expect(() => decodificarCodigoPareamento('INVALIDO:123')).toThrow(/DFMOB1/);
  });
});

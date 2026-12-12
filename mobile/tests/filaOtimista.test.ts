import { describe, expect, it } from 'vitest';
import { RESUMO_DEMO } from '@/dados/resumoDemo';
import { aplicarFilaOtimista, filtrarEventosCalendario } from '@/dominio/filaOtimista';
import {
  MASCARA_VALOR,
  formatarBRL,
  formatarBRLCompactoVisivel,
  formatarBRLVisivel,
  interpretarDeepLinkWidget,
  parseCentavos,
} from '@/dominio/formatacao';
import type { ItemFilaMobile } from '@/tipos/sync';

describe('filtrarEventosCalendario — regra v1.4.0', () => {
  it('mantém a parcela 1/3 no dia da compra e oculta parcelas futuras (2/3+) no calendário', () => {
    const eventosDez = filtrarEventosCalendario(RESUMO_DEMO.lancamentos, '2026-12');
    const mercadoDez = eventosDez.filter((l) => l.grupoParcelasId === 'gp-atacadao');

    expect(mercadoDez).toHaveLength(1);
    expect(mercadoDez[0].parcelaNumero).toBe(1);
    expect(mercadoDez[0].id).toBe('lan-mercado-1');
  });

  it('não exibe compra parcelada antiga nos meses seguintes quando filtro é pelo mês da compra', () => {
    const eventosJan = filtrarEventosCalendario(RESUMO_DEMO.lancamentos, '2027-01');
    expect(eventosJan).toHaveLength(0);
  });
});

describe('aplicarFilaOtimista', () => {
  it('projeta nova despesa, receita, compra parcelada no cartão e transferência', () => {
    const fila: ItemFilaMobile[] = [
      {
        id: '1',
        criadoEm: '2026-12-07T22:30:00Z',
        acao: 'novo_lancamento',
        dados: {
          tipo: 'despesa',
          descricao: 'Farmácia',
          valor: 5000, // R$ 50,00
          data: '2026-12-07',
          categoriaId: 'cat-saude',
          contaId: 'cta-caixa',
          cartaoId: null,
          contaDestinoId: null,
          totalParcelas: 1,
          status: 'confirmado',
        },
      },
      {
        id: '2',
        criadoEm: '2026-12-07T22:31:00Z',
        acao: 'novo_lancamento',
        dados: {
          tipo: 'cartao',
          descricao: 'Monitor',
          valor: 120000, // R$ 1.200,00 em 4x
          data: '2026-12-07',
          categoriaId: 'cat-lazer',
          contaId: null,
          cartaoId: 'cc-nubank',
          contaDestinoId: null,
          totalParcelas: 4,
          status: 'confirmado',
        },
      },
      {
        id: '3',
        criadoEm: '2026-12-07T22:32:00Z',
        acao: 'novo_lancamento',
        dados: {
          tipo: 'transferencia',
          descricao: 'Reserva',
          valor: 20000, // R$ 200,00
          data: '2026-12-07',
          categoriaId: null,
          contaId: 'cta-caixa',
          cartaoId: null,
          contaDestinoId: 'cta-nubank',
          totalParcelas: 1,
          status: 'confirmado',
        },
      },
    ];

    const res = aplicarFilaOtimista(RESUMO_DEMO, fila);

    // Saldo disponível cai apenas pelos R$ 50 da despesa (transferência é neutra no total)
    expect(res.saldoDisponivel).toBe(RESUMO_DEMO.saldoDisponivel - 5000);

    const caixa = res.contas.find((c) => c.id === 'cta-caixa');
    const nubank = res.contas.find((c) => c.id === 'cta-nubank');
    expect(caixa?.saldoConfirmado).toBe(345000 - 5000 - 20000);
    expect(nubank?.saldoConfirmado).toBe(80000 + 20000);

    // Cartão recebe o total da compra no limite comprometido e valor da 1ª parcela na fatura
    const cartaoNubank = res.cartoes.find((c) => c.id === 'cc-nubank');
    expect(cartaoNubank?.comprometido).toBe(149000 + 120000);

    // Lançamento parcelado criado com parcela 1/4 de R$ 300,00
    const monitor = res.lancamentos.find((l) => l.descricao === 'Monitor');
    expect(monitor?.parcelaNumero).toBe(1);
    expect(monitor?.parcelaTotal).toBe(4);
    expect(monitor?.valor).toBe(30000);
    expect(monitor?.pendenteSync).toBe(true);
  });

  it('confirma lançamento previsto ("Pagar agora") e remove alerta correspondente', () => {
    const fila: ItemFilaMobile[] = [
      {
        id: 'c1',
        criadoEm: '2026-12-07T22:35:00Z',
        acao: 'confirmar_lancamento',
        dados: {
          lancamentoId: 'lan-energia',
          dataPagamento: '2026-12-07',
        },
      },
    ];

    const res = aplicarFilaOtimista(RESUMO_DEMO, fila);
    const energia = res.lancamentos.find((l) => l.id === 'lan-energia');
    const caixa = res.contas.find((c) => c.id === 'cta-caixa');

    expect(energia?.status).toBe('confirmado');
    expect(energia?.pendenteSync).toBe(true);
    expect(caixa?.saldoConfirmado).toBe(345000 - 18500);
    expect(res.alertas.some((a) => a.referenciaId === 'lan-energia')).toBe(false);
  });

  it('registra aporte em meta atualizando progresso e abatendo conta de origem', () => {
    const fila: ItemFilaMobile[] = [
      {
        id: 'm1',
        criadoEm: '2026-12-07T22:40:00Z',
        acao: 'aportar_meta',
        dados: {
          metaId: 'meta-reserva',
          valor: 150000, // R$ 1.500,00
          contaId: 'cta-caixa',
          data: '2026-12-07',
        },
      },
    ];

    const res = aplicarFilaOtimista(RESUMO_DEMO, fila);
    const meta = res.metas.find((m) => m.id === 'meta-reserva');
    const caixa = res.contas.find((c) => c.id === 'cta-caixa');

    expect(meta?.valorAtual).toBe(1250000 + 150000);
    expect(meta?.percentualConcluido).toBe(78);
    expect(caixa?.saldoConfirmado).toBe(345000 - 150000);
  });

  it('registra pagamento de parcela de dívida reduzindo saldo devedor', () => {
    const fila: ItemFilaMobile[] = [
      {
        id: 'd1',
        criadoEm: '2026-12-07T22:42:00Z',
        acao: 'pagar_parcela_divida',
        dados: {
          dividaId: 'div-reforma',
          valor: 50000,
          contaId: 'cta-bradesco',
          data: '2026-12-07',
        },
      },
    ];

    const res = aplicarFilaOtimista(RESUMO_DEMO, fila);
    const divida = res.dividas.find((d) => d.id === 'div-reforma');
    const bradesco = res.contas.find((c) => c.id === 'cta-bradesco');

    expect(divida?.saldo).toBe(250000);
    expect(divida?.parcelasPagas).toBe(7);
    expect(bradesco?.saldoConfirmado).toBe(165000 - 50000);
  });
});

describe('formatacao helpers', () => {
  it('converte textos monetários em centavos e formata em BRL', () => {
    expect(parseCentavos('120,50')).toBe(12050);
    expect(parseCentavos('1.250,90')).toBe(125090);
    expect(parseCentavos('R$ 45.00')).toBe(4500);
    expect(parseCentavos('-10')).toBe(0);
    expect(formatarBRL(12050)).toContain('120,50');
  });

  it('mascara valores monetários quando ocultarValores está ativo', () => {
    expect(formatarBRLVisivel(12050, false)).toContain('120,50');
    expect(formatarBRLVisivel(12050, true)).toBe(MASCARA_VALOR);
    expect(formatarBRLCompactoVisivel(50000, false)).toContain('500');
    expect(formatarBRLCompactoVisivel(50000, true)).toBe(MASCARA_VALOR);
  });

  it('interpreta deep links do Widget Android 2x1 corretamente', () => {
    expect(interpretarDeepLinkWidget('com.delogofin.mobile://novo?tipo=despesa')).toBe('despesa');
    expect(interpretarDeepLinkWidget('com.delogofin.mobile://novo?tipo=receita')).toBe('receita');
    expect(interpretarDeepLinkWidget('com.delogofin.mobile://novo?tipo=cartao')).toBe('cartao');
    expect(interpretarDeepLinkWidget('com.delogofin.mobile://oauth-done')).toBeNull();
    expect(interpretarDeepLinkWidget('https://exemplo.com/novo?tipo=despesa')).toBeNull();
  });
});

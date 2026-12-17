import { describe, expect, it } from 'vitest';
import {
  calcularAvisosVencimento,
  calcularEscalaGraficoMensal,
  calcularEstatisticasAnuais,
  calcularLimitesCategoriasMes,
  formatarValorCurtoGrafico,
} from '@/dominio/estatisticas';
import { CATEGORIAS_PADRAO } from '@/dominio/categoriasPadrao';
import type { Cartao, Categoria, FaturaComTotais, LancamentoEnriquecido } from '@/compartilhado/tipos';
import type { Divida } from '@/compartilhado/tiposConsultor';

const categoriasTeste: Categoria[] = CATEGORIAS_PADRAO.map((c) => ({
  ...c,
  limiteMensal: c.id === 'cat-delivery' ? 30000 : c.id === 'cat-mercado' ? 100000 : null,
  padrao: true,
}));

function criarLanc(partial: Partial<LancamentoEnriquecido>): LancamentoEnriquecido {
  return {
    id: 'l-1',
    data: '2026-12-05',
    descricao: 'Teste',
    valor: 10000,
    tipo: 'despesa',
    contaId: 'c1',
    cartaoId: null,
    contaDestinoId: null,
    faturaId: null,
    categoriaId: 'cat-delivery',
    classificacao: 'superfluo',
    status: 'confirmado',
    fonte: 'manual',
    grupoParcelasId: null,
    parcelaNumero: null,
    parcelaTotal: null,
    recorrenciaId: null,
    observacao: null,
    createdAt: '2026-12-05T10:00:00Z',
    mesAtribuido: '2026-12',
    categoriaNome: 'Delivery',
    categoriaCor: '#E2553F',
    categoriaIcone: 'bike',
    contaNome: 'Mercado Pago',
    contaDestinoNome: null,
    cartaoNome: null,
    faturaMesReferencia: null,
    ...partial,
  };
}

describe('Estatísticas anuais, limites e avisos de vencimento (Etapa 4)', () => {
  it('calcula evolução mês a mês filtrando por origem, tipo e comparando até 3 categorias', () => {
    const lancs: LancamentoEnriquecido[] = [
      criarLanc({ id: 'r1', tipo: 'receita', valor: 500000, categoriaId: 'cat-salario', mesAtribuido: '2026-01', data: '2026-01-05' }),
      criarLanc({ id: 'd1', tipo: 'despesa', valor: 150000, categoriaId: 'cat-moradia', recorrenciaId: 'rec-1', mesAtribuido: '2026-01', data: '2026-01-10' }),
      criarLanc({ id: 'd2', tipo: 'despesa', valor: 40000, categoriaId: 'cat-delivery', contaId: null, cartaoId: 'cc1', mesAtribuido: '2026-01', data: '2026-01-12' }),
      criarLanc({ id: 'd3', tipo: 'despesa', valor: 60000, categoriaId: 'cat-delivery', contaId: null, cartaoId: 'cc1', mesAtribuido: '2026-02', data: '2026-02-12' }),
      criarLanc({ id: 'e1', tipo: 'estorno', valor: 10000, categoriaId: 'cat-delivery', contaId: null, cartaoId: 'cc1', mesAtribuido: '2026-02', data: '2026-02-15' }),
      // Transferência e pagamento de fatura nunca entram
      criarLanc({ id: 'tr', tipo: 'transferencia', valor: 999999, mesAtribuido: '2026-01', data: '2026-01-15' }),
    ];

    const geral = calcularEstatisticasAnuais({
      filtro: {
        ano: 2026,
        origem: 'todas',
        tipo: 'todos',
        categoriasIds: ['cat-delivery', 'cat-moradia'],
      },
      lancamentos: lancs,
      categorias: categoriasTeste,
      anoAtual: 2026,
    });

    expect(geral.totaisAno.receitas).toBe(500000);
    expect(geral.totaisAno.despesas).toBe(240000); // 150k + 40k + (60k - 10k)
    expect(geral.totaisAno.saldo).toBe(260000);
    expect(geral.meses[0].porCategoria['cat-delivery']).toBe(40000);
    expect(geral.meses[1].porCategoria['cat-delivery']).toBe(50000); // 60k - 10k estorno
    expect(geral.rankingCategorias[0].categoriaId).toBe('cat-moradia');

    // Filtro somente cartão cc1
    const soCartao = calcularEstatisticasAnuais({
      filtro: { ano: 2026, origem: 'cartao:cc1', tipo: 'despesas' },
      lancamentos: lancs,
      categorias: categoriasTeste,
      anoAtual: 2026,
    });
    expect(soCartao.totaisAno.despesas).toBe(90000);
  });

  it('classifica limites por categoria em ok, alerta (>= 80%) e estourado (> 100%)', () => {
    const lancs: LancamentoEnriquecido[] = [
      criarLanc({ id: 'a1', valor: 35000, categoriaId: 'cat-delivery', mesAtribuido: '2026-12' }), // 116.7% de 300
      criarLanc({ id: 'a2', valor: 85000, categoriaId: 'cat-mercado', mesAtribuido: '2026-12' }), // 85% de 1000
    ];

    const limites = calcularLimitesCategoriasMes({
      mesReferencia: '2026-12',
      categorias: categoriasTeste,
      lancamentos: lancs,
    });

    expect(limites).toHaveLength(2);
    expect(limites[0].categoriaId).toBe('cat-delivery');
    expect(limites[0].status).toBe('estourado');
    expect(limites[0].restante).toBe(-5000);
    expect(limites[1].categoriaId).toBe('cat-mercado');
    expect(limites[1].status).toBe('alerta');
  });

  it('ordena avisos internos de vencimento por urgência (vencido -> hoje -> próximos 7 dias)', () => {
    const cartoes: Cartao[] = [
      {
        id: 'cc1', nome: 'Bradesco', banco: 'bradesco', bandeira: 'visa',
        limite: 300000, diaFechamento: 25, diaVencimento: 5, contaPagamentoId: null, createdAt: '',
      },
    ];
    const faturas: FaturaComTotais[] = [
      {
        id: 'f1', cartaoId: 'cc1', mesReferencia: '2026-12', fechamento: '2026-11-25',
        vencimento: '2026-12-05', status: 'fechada', createdAt: '',
        totalCompras: 80000, totalEstornos: 0, totalLiquido: 80000, totalPago: 0, restante: 80000,
      },
    ];
    const lancs: LancamentoEnriquecido[] = [
      criarLanc({ id: 'l-venc', descricao: 'Energia', data: '2026-12-03', status: 'previsto', valor: 18000 }),
      criarLanc({ id: 'l-prox', descricao: 'Internet', data: '2026-12-10', status: 'previsto', valor: 11990 }),
      criarLanc({ id: 'l-longe', descricao: 'IPTU', data: '2026-12-25', status: 'previsto', valor: 25000 }),
    ];
    const dividas: Divida[] = [
      {
        id: 'd1', nome: 'Empréstimo BB', tipo: 'emprestimo', saldo: 480000,
        jurosMensalBps: 490, pagamentoMinimo: 42000, diaVencimento: 8,
        recorrenciaId: null, ativa: true, automatica: false,
        jurosMensaisEstimados: 23520, ordemPrioridade: 1, createdAt: '',
      },
    ];

    const avisos = calcularAvisosVencimento({
      hoje: '2026-12-05',
      cartoes,
      faturasComTotais: faturas,
      lancamentos: lancs,
      dividas,
      janelaDias: 7,
    });

    expect(avisos).toHaveLength(4); // l-longe (20 dias) ficou fora!
    expect(avisos[0]).toMatchObject({ titulo: 'Energia', urgencia: 'vencido', diasParaVencer: -2 });
    expect(avisos[1]).toMatchObject({ tipo: 'fatura', urgencia: 'hoje', diasParaVencer: 0 });
    expect(avisos[2]).toMatchObject({ tipo: 'divida', urgencia: 'proximo', diasParaVencer: 3 });
    expect(avisos[3]).toMatchObject({ titulo: 'Internet', urgencia: 'proximo', diasParaVencer: 5 });
  });

  it('calcula escala arredondada e ticks do eixo Y para o gráfico mensal', () => {
    const lancs: LancamentoEnriquecido[] = [
      criarLanc({ id: 'r-dez', tipo: 'receita', valor: 620000, mesAtribuido: '2026-12', data: '2026-12-05' }),
      criarLanc({ id: 'd-dez', tipo: 'despesa', valor: 410000, mesAtribuido: '2026-12', data: '2026-12-10' }),
    ];

    const est = calcularEstatisticasAnuais({
      filtro: { ano: 2026, origem: 'todas', tipo: 'todos' },
      lancamentos: lancs,
      categorias: categoriasTeste,
      anoAtual: 2026,
    });

    expect(est.meses[11].receitas).toBe(620000);
    expect(est.meses[11].despesas).toBe(410000);

    const escala = calcularEscalaGraficoMensal(est.meses);
    expect(escala.tetoCentavos).toBe(800000); // R$ 8.000
    expect(escala.ticks).toHaveLength(5);
    expect(escala.ticks[0].label).toBe('R$ 0');
    expect(escala.ticks[4].label).toBe('R$ 8k');
    expect(formatarValorCurtoGrafico(250000)).toBe('R$ 2,5k');
  });
});

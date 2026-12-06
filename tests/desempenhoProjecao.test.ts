import { describe, expect, it } from 'vitest';
import { CATEGORIAS_PADRAO } from '@/dominio/categoriasPadrao';
import { calcularAvisosVencimento, calcularPizzaCategorias } from '@/dominio/estatisticas';
import {
  calcularDesempenhoMensal,
  calcularProjecaoSeisMeses,
} from '@/dominio/desempenhoProjecao';
import type {
  Cartao,
  Categoria,
  Conta,
  FaturaComTotais,
  LancamentoEnriquecido,
  Recorrencia,
  SaldoContaCalculado,
} from '@/compartilhado/tipos';
import type { Divida, MetaFinanceira } from '@/compartilhado/tiposConsultor';
import type { Consignado } from '@/compartilhado/tiposContracheque';

const categoriasTeste: Categoria[] = CATEGORIAS_PADRAO.map((c) => ({
  ...c,
  limiteMensal: null,
  padrao: true,
}));

function criarLanc(partial: Partial<LancamentoEnriquecido>): LancamentoEnriquecido {
  return {
    id: 'l-1',
    data: '2026-04-10',
    descricao: 'Lançamento Teste',
    valor: 10000,
    tipo: 'despesa',
    contaId: 'c-caixa',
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
    createdAt: '2026-04-10T10:00:00Z',
    mesAtribuido: '2026-04',
    categoriaNome: 'Alimentação › Delivery',
    categoriaCor: '#E2553F',
    categoriaIcone: 'bike',
    contaNome: 'Caixa',
    contaDestinoNome: null,
    cartaoNome: null,
    faturaMesReferencia: null,
    ...partial,
  };
}

describe('Estatísticas Pizza, Meu Desempenho e Projeção 6 Meses (v1.3.0)', () => {
  it('agrega categorias principais na pizza e detalha subcategorias (drill-down) por mês ou ano', () => {
    const lancs: LancamentoEnriquecido[] = [
      criarLanc({ id: '1', valor: 30000, categoriaId: 'cat-delivery', mesAtribuido: '2026-04' }),
      criarLanc({ id: '2', valor: 20000, categoriaId: 'sub-comer-fora', mesAtribuido: '2026-04' }),
      criarLanc({ id: '3', valor: 10000, categoriaId: 'cat-alimentacao', mesAtribuido: '2026-04' }),
      criarLanc({ id: '4', valor: 40000, categoriaId: 'cat-mercado', mesAtribuido: '2026-04' }),
      // Outro mês não entra no filtro mensal de 2026-04
      criarLanc({ id: '5', valor: 90000, categoriaId: 'cat-mercado', mesAtribuido: '2026-05' }),
    ];

    const pizzaAbril = calcularPizzaCategorias({
      periodo: '2026-04',
      lancamentos: lancs,
      categorias: categoriasTeste,
    });

    expect(pizzaAbril.totalDespesas).toBe(100000); // 60k Alimentação + 40k Mercado
    expect(pizzaAbril.fatiasRaiz).toHaveLength(2);
    expect(pizzaAbril.fatiasRaiz[0]).toMatchObject({
      id: 'cat-alimentacao',
      valor: 60000,
      percentual: 60,
      temSubcategorias: true,
    });

    const subsAlimentacao = pizzaAbril.subcategoriasPorPai['cat-alimentacao'];
    expect(subsAlimentacao).toHaveLength(3); // Delivery (30k), Comer fora (20k), Alimentação Geral (10k)
    expect(subsAlimentacao[0]).toMatchObject({ id: 'cat-delivery', valor: 30000, percentual: 50 });
    expect(subsAlimentacao[1]).toMatchObject({ id: 'sub-comer-fora', valor: 20000 });
    expect(subsAlimentacao[2]).toMatchObject({ id: 'cat-alimentacao:direto', valor: 10000 });

    const pizzaAno = calcularPizzaCategorias({
      periodo: '2026',
      lancamentos: lancs,
      categorias: categoriasTeste,
    });
    expect(pizzaAno.totalDespesas).toBe(190000);
  });

  it('inclui receitas previstas nos avisos de vencimento', () => {
    const avisos = calcularAvisosVencimento({
      hoje: '2026-04-09',
      cartoes: [],
      faturasComTotais: [],
      dividas: [],
      lancamentos: [
        criarLanc({
          id: 'rec-prev',
          tipo: 'receita',
          status: 'previsto',
          descricao: 'Freelance Cliente X',
          data: '2026-04-10',
          valor: 150000,
        }),
      ],
    });

    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      tipo: 'receita_prevista',
      titulo: 'Freelance Cliente X',
      diasParaVencer: 1,
      urgencia: 'proximo',
    });
  });

  it('gera relatório descritivo "Meu Desempenho" com estouro/economia, juros, metas e score', () => {
    const contasComSaldo: Array<Conta & { saldo: SaldoContaCalculado }> = [
      {
        id: 'c1',
        nome: 'Caixa',
        banco: 'caixa',
        tipo: 'corrente',
        saldoInicial: 100000,
        dataSaldoInicial: '2026-04-01',
        saldoConferidoEm: '2026-04-01T10:00:00Z',
        createdAt: '2026-04-01T10:00:00Z',
        saldo: {
          contaId: 'c1',
          saldoConfirmado: 200000,
          saldoComPrevistos: 200000,
          previstosVencidosCount: 0,
          previstosVencidosTotal: 0,
        },
      },
      {
        id: 'c-carteira',
        nome: 'Carteira',
        banco: 'carteira',
        tipo: 'carteira',
        saldoInicial: 30000,
        dataSaldoInicial: '2026-04-01',
        saldoConferidoEm: '2026-04-01T10:00:00Z',
        createdAt: '2026-04-01T10:00:00Z',
        saldo: {
          contaId: 'c-carteira',
          saldoConfirmado: 30000,
          saldoComPrevistos: 30000,
          previstosVencidosCount: 0,
          previstosVencidosTotal: 0,
        },
      },
    ];

    const metas: MetaFinanceira[] = [
      {
        id: 'm1',
        nome: 'Reserva',
        valorAlvo: 1000000,
        valorAtual: 150000,
        prazo: null,
        percentualConcluido: 15,
        createdAt: '2026-01-01T00:00:00Z',
      },
    ];

    const dividas: Divida[] = [
      {
        id: 'd1',
        nome: 'Empréstimo',
        tipo: 'emprestimo',
        saldo: 100000,
        jurosMensalBps: 200, // 2% = R$ 20,00
        pagamentoMinimo: 25000,
        diaVencimento: 15,
        recorrenciaId: null,
        ativa: true,
        automatica: false,
        jurosMensaisEstimados: 2000,
        ordemPrioridade: 1,
        createdAt: '2026-01-01T00:00:00Z',
      },
    ];

    const lancs: LancamentoEnriquecido[] = [
      criarLanc({
        id: 'r1',
        tipo: 'receita',
        valor: 500000,
        categoriaId: 'cat-salario',
        mesAtribuido: '2026-04',
      }),
      criarLanc({
        id: 'd-estouro',
        tipo: 'despesa',
        valor: 595000, // 19% acima de 5.000!
        categoriaId: 'cat-moradia',
        mesAtribuido: '2026-04',
      }),
      criarLanc({
        id: 'd-juros',
        tipo: 'despesa',
        valor: 58000,
        categoriaId: 'cat-juros',
        mesAtribuido: '2026-04',
      }),
    ];

    const rel = calcularDesempenhoMensal({
      mesReferencia: '2026-04',
      hoje: '2026-04-28',
      rendaReferenciaConfig: 500000,
      lancamentos: lancs,
      categorias: categoriasTeste,
      contasComSaldo,
      dividas,
      metas,
      aportesMetas: [{ id: 'ap1', metaId: 'm1', valor: 30000, data: '2026-04-15' }],
      contracheques: [],
    });

    expect(rel.rendaTotal).toBe(500000);
    expect(rel.despesasTotal).toBe(653000);
    expect(rel.taxaEconomiaOuEstouroPct).toBe(-30.6);
    expect(rel.jurosPagosMes).toBe(60000); // 58k lançados + 2k estimados da dívida = R$ 600,00
    expect(rel.aportadoMetasMes).toBe(30000); // R$ 300,00 na meta
    expect(rel.patrimonioLiquidoAtual).toBe(280000); // (200k + 30k) + 150k - 100k
    expect(rel.frasesDescritivas.some((f) => f.texto.includes('gastou 30,6% a mais'))).toBe(true);
    expect(rel.frasesDescritivas.some((f) => f.texto.includes('metas financeiras'))).toBe(true);
  });

  it('projeta 6 meses repetindo salário líquido do contracheque, fixas, faturas e alívio de consignado', () => {
    const contasComSaldo: Array<Conta & { saldo: SaldoContaCalculado }> = [
      {
        id: 'c1',
        nome: 'Caixa',
        banco: 'caixa',
        tipo: 'corrente',
        saldoInicial: 100000,
        dataSaldoInicial: '2026-12-01',
        saldoConferidoEm: '2026-12-01T10:00:00Z',
        createdAt: '2026-12-01T10:00:00Z',
        saldo: {
          contaId: 'c1',
          saldoConfirmado: 100000,
          saldoComPrevistos: 100000,
          previstosVencidosCount: 0,
          previstosVencidosTotal: 0,
        },
      },
    ];

    const cartoes: Cartao[] = [
      {
        id: 'cc1',
        nome: 'Bradesco Visa',
        banco: 'bradesco',
        bandeira: 'visa',
        limite: 500000,
        diaFechamento: 25,
        diaVencimento: 10,
        contaPagamentoId: 'c1',
        createdAt: '',
      },
    ];

    const faturasComTotais: FaturaComTotais[] = [
      {
        id: 'f-jan',
        cartaoId: 'cc1',
        mesReferencia: '2027-01',
        fechamento: '2026-12-25',
        vencimento: '2027-01-10',
        status: 'aberta',
        createdAt: '',
        totalCompras: 120000,
        totalEstornos: 0,
        totalLiquido: 120000,
        totalPago: 0,
        restante: 120000,
      },
    ];

    const recorrenciasAtivas: Recorrencia[] = [
      {
        id: 'rec-luz',
        descricao: 'Conta de Luz',
        valor: 25000,
        tipo: 'despesa',
        categoriaId: 'sub-conta-luz',
        contaId: 'c1',
        cartaoId: null,
        diaDoMes: 12,
        inicio: '2026-12-12',
        duracao: 'sempre',
        geradoAte: null,
        ativa: true,
        createdAt: '',
      },
    ];

    const consignadosAtivos: Consignado[] = [
      {
        id: 'cons-1',
        nome: 'Consig Caixa',
        instituicao: 'Caixa',
        codigoRubrica: '201',
        valorParcela: 40000,
        parcelaAtual: 47,
        totalParcelas: 48,
        parcelasRestantes: 1, // Termina após 1 mês -> mês +1 já ganha R$ 400 de alívio!
        totalRestanteParcelas: 40000,
        jurosMensalBps: 160,
        saldoDevedorManual: null,
        saldoQuitacaoEstimado: 39370,
        economiaQuitacaoEstimada: 630,
        mesTerminoPrevisto: '2027-01',
        ultimaCompetencia: '2026-12',
        ativo: true,
        observacao: null,
        createdAt: '',
      },
    ];

    const proj = calcularProjecaoSeisMeses({
      mesBase: '2026-12',
      hoje: '2026-12-06',
      rendaReferenciaConfig: 0,
      contasComSaldo,
      cartoes,
      faturasComTotais,
      lancamentos: [],
      recorrenciasAtivas,
      categorias: categoriasTeste,
      dividas: [],
      consignadosAtivos,
      ultimoContracheque: {
        competencia: '2026-11',
        dataRecebimento: '2026-11-30',
        brutoTotal: 700000,
        liquidoTotal: 450000,
        consignadosTotal: 40000,
      },
    });

    expect(proj).toHaveLength(6);
    // Dezembro/2026: 4.500 líquido projetado - 250 luz = +4.250
    expect(proj[0].mesReferencia).toBe('2026-12');
    expect(proj[0].entradasPrevistas).toBe(450000);
    expect(proj[0].saidasTotais).toBe(25000);
    expect(proj[0].statusMes).toBe('sobra');

    // Janeiro/2027 (offset 1 >= parcelasRestantes 1): 4.500 salário + 400 alívio consignado = 4.900
    // Saídas: 250 luz + 1.200 fatura = 1.450 -> prioridade #1 fatura ou essencial
    expect(proj[1].mesReferencia).toBe('2027-01');
    expect(proj[1].entradasPrevistas).toBe(490000);
    expect(proj[1].faturasProjetadas).toBe(120000);
    expect(proj[1].prioridades.length).toBeGreaterThanOrEqual(2);
    expect(proj[1].prioridades[0].prioridade).toBe('alta');
  });
});

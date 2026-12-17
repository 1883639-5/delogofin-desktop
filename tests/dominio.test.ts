import { describe, expect, it } from 'vitest';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import {
  formatarDataBR,
  formatarMesAnoBR,
  hojeSaoPaulo,
  montarDataComDiaAjustado,
  obterUltimoDiaMes,
  somarMeses,
  validarDataIntervalo,
} from '@/dominio/datas';
import {
  calcularFaturaParaCompra,
  calcularFaturaPorMesReferencia,
  calcularLimiteCartao,
  calcularStatusFatura,
  calcularTotaisFatura,
  selecionarFaturaParaPagar,
} from '@/dominio/fatura';
import { dividirParcelas, gerarCronogramaParcelas } from '@/dominio/parcelas';
import { gerarDatasRecorrencia } from '@/dominio/recorrencia';
import { calcularSaldoConta } from '@/dominio/saldos';
import { calcularTermometro } from '@/dominio/termometro';
import { filtrarExtratoMes } from '@/dominio/extrato';
import {
  verificarBloqueioExclusaoCartao,
  verificarBloqueioExclusaoConta,
} from '@/dominio/exclusao';
import { CATEGORIAS_PADRAO } from '@/dominio/categoriasPadrao';
import type { Conta, Fatura, FaturaComTotais, Lancamento, LancamentoEnriquecido } from '@/compartilhado/tipos';

describe('Dinheiro (centavos)', () => {
  it('aceita múltiplos formatos de entrada BR e US', () => {
    expect(parsearCentavos('1234,56')).toBe(123456);
    expect(parsearCentavos('1.234,56')).toBe(123456);
    expect(parsearCentavos('1234.56')).toBe(123456);
    expect(parsearCentavos('R$ 1.234,56')).toBe(123456);
    expect(parsearCentavos('100')).toBe(10000);
    expect(parsearCentavos('-45,90')).toBe(-4590);
    expect(parsearCentavos('0,05')).toBe(5);
    expect(parsearCentavos('1.000')).toBe(100000);
  });

  it('rejeita textos inválidos', () => {
    expect(parsearCentavos('')).toBeNull();
    expect(parsearCentavos('abc')).toBeNull();
    expect(parsearCentavos('12,345')).toBeNull();
    expect(parsearCentavos('12,3,4')).toBeNull();
  });

  it('formata valores em BRL corretamente', () => {
    expect(formatarMoedaSemSimbolo(123456)).toBe('1.234,56');
    expect(formatarMoedaSemSimbolo(-500)).toBe('-5,00');
    expect(formatarMoeda(18990)).toContain('189,90');
  });
});

describe('Datas (São Paulo e dias de mês curto)', () => {
  it('ajusta dia 31 para último dia de fevereiro e abril', () => {
    expect(obterUltimoDiaMes(2026, 2)).toBe(28);
    expect(obterUltimoDiaMes(2028, 2)).toBe(29);
    expect(montarDataComDiaAjustado(2026, 2, 31)).toBe('2026-02-28');
    expect(montarDataComDiaAjustado(2026, 4, 31)).toBe('2026-04-30');
  });

  it('soma e subtrai meses atravessando virada de ano', () => {
    expect(somarMeses('2026-12', 1)).toBe('2027-01');
    expect(somarMeses('2027-01', -1)).toBe('2026-12');
    expect(somarMeses('2026-12', 10)).toBe('2027-10');
  });

  it('valida intervalo razoável de datas e formata em português', () => {
    expect(validarDataIntervalo('2026-12-10')).toBe(true);
    expect(validarDataIntervalo('1800-01-01')).toBe(false);
    expect(validarDataIntervalo('2026-02-30')).toBe(false);
    expect(formatarDataBR('2026-12-10')).toBe('10/12/2026');
    expect(formatarMesAnoBR('2027-01')).toBe('Janeiro 2027');
    expect(hojeSaoPaulo(new Date('2026-12-06T01:30:00Z'))).toBe('2026-12-05');
  });
});

describe('Cartão de crédito e faturas', () => {
  it('Critério de aceite: compra em 10/12 num cartão que fecha dia 28 e vence dia 5 cai na fatura de janeiro', () => {
    const ciclo = calcularFaturaParaCompra('2026-12-10', 28, 5);
    expect(ciclo.fechamento).toBe('2026-12-28');
    expect(ciclo.vencimento).toBe('2027-01-05');
    expect(ciclo.mesReferencia).toBe('2027-01');
  });

  it('compra NO dia do fechamento ou depois cai na fatura seguinte', () => {
    const noFechamento = calcularFaturaParaCompra('2026-12-28', 28, 5);
    expect(noFechamento.fechamento).toBe('2027-01-28');
    expect(noFechamento.vencimento).toBe('2027-02-05');
    expect(noFechamento.mesReferencia).toBe('2027-02');
  });

  it('quando vencimento > fechamento, vencimento cai no mesmo mês do fechamento', () => {
    const ciclo = calcularFaturaParaCompra('2026-12-03', 5, 15);
    expect(ciclo.fechamento).toBe('2026-12-05');
    expect(ciclo.vencimento).toBe('2026-12-15');
    expect(ciclo.mesReferencia).toBe('2026-12');

    const reverso = calcularFaturaPorMesReferencia('2026-12', 5, 15);
    expect(reverso).toEqual(ciclo);
  });

  it('abate estornos do total líquido e recalcula status corretamente', () => {
    const lancs: Lancamento[] = [
      {
        id: '1', data: '2026-12-02', descricao: 'Compra', valor: 10000, tipo: 'despesa',
        contaId: null, cartaoId: 'cc1', contaDestinoId: null, faturaId: 'f1',
        categoriaId: null, classificacao: null, status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '2026-12-02T10:00:00Z',
      },
      {
        id: '2', data: '2026-12-04', descricao: 'Estorno parcial', valor: 2000, tipo: 'estorno',
        contaId: null, cartaoId: 'cc1', contaDestinoId: null, faturaId: 'f1',
        categoriaId: null, classificacao: null, status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '2026-12-04T10:00:00Z',
      },
      {
        id: '3', data: '2027-01-02', descricao: 'Pagamento parcial', valor: 3000, tipo: 'pagamento_fatura',
        contaId: 'c1', cartaoId: null, contaDestinoId: null, faturaId: 'f1',
        categoriaId: null, classificacao: null, status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '2027-01-02T10:00:00Z',
      },
    ];

    const totais = calcularTotaisFatura(lancs);
    expect(totais).toEqual({
      totalCompras: 10000,
      totalEstornos: 2000,
      totalLiquido: 8000,
      totalPago: 3000,
      restante: 5000,
    });

    expect(calcularStatusFatura({ fechamento: '2026-12-28' }, 8000, 3000, '2027-01-02')).toBe('fechada');
    expect(calcularStatusFatura({ fechamento: '2026-12-28' }, 8000, 8000, '2027-01-02')).toBe('paga');
  });

  it('oferece a fatura fechada não paga mais antiga primeiro e soma todas as faturas no limite', () => {
    const faturas: FaturaComTotais[] = [
      {
        id: 'f-nov', cartaoId: 'cc1', mesReferencia: '2026-11', fechamento: '2026-10-28',
        vencimento: '2026-11-05', status: 'fechada', createdAt: '',
        totalCompras: 50000, totalEstornos: 0, totalLiquido: 50000, totalPago: 0, restante: 50000,
      },
      {
        id: 'f-dez', cartaoId: 'cc1', mesReferencia: '2026-12', fechamento: '2026-11-28',
        vencimento: '2026-12-05', status: 'fechada', createdAt: '',
        totalCompras: 80000, totalEstornos: 0, totalLiquido: 80000, totalPago: 20000, restante: 60000,
      },
      {
        id: 'f-jan', cartaoId: 'cc1', mesReferencia: '2027-01', fechamento: '2026-12-28',
        vencimento: '2027-01-05', status: 'aberta', createdAt: '',
        totalCompras: 40000, totalEstornos: 0, totalLiquido: 40000, totalPago: 0, restante: 40000,
      },
    ];

    const escolhida = selecionarFaturaParaPagar(faturas, '2026-12-10');
    expect(escolhida?.id).toBe('f-nov');

    const limite = calcularLimiteCartao('cc1', 200000, faturas);
    expect(limite.comprometido).toBe(150000);
    expect(limite.disponivel).toBe(50000);
    expect(limite.percentualUsado).toBe(75);
  });
});

describe('Parcelas', () => {
  it('coloca a sobra dos centavos na primeira parcela e soma bate exatamente', () => {
    const partes = dividirParcelas(10000, 3); // R$ 100,00 em 3x
    expect(partes).toEqual([3334, 3333, 3333]);
    expect(partes.reduce((a, b) => a + b, 0)).toBe(10000);
  });

  it('Critério de aceite: 10x de R$ 3.899,00 em 10/12 gera 1/10 em jan/2027 e 10/10 em out/2027', () => {
    const cronograma = gerarCronogramaParcelas({
      dataCompra: '2026-12-10',
      valorTotalCentavos: 389900,
      totalParcelas: 10,
      diaFechamento: 28,
      diaVencimento: 5,
      hoje: '2026-12-10',
    });

    expect(cronograma).toHaveLength(10);
    expect(cronograma[0].parcelaNumero).toBe(1);
    expect(cronograma[0].cicloFatura.mesReferencia).toBe('2027-01');
    expect(cronograma[0].status).toBe('confirmado');
    expect(cronograma[9].parcelaNumero).toBe(10);
    expect(cronograma[9].cicloFatura.mesReferencia).toBe('2027-10');
    expect(cronograma[9].status).toBe('previsto');
    expect(cronograma.some((c) => c.cicloFatura.mesReferencia === '2027-11')).toBe(false);
    expect(cronograma.reduce((a, c) => a + c.valor, 0)).toBe(389900);
  });
});

describe('Recorrências', () => {
  it('Critério de aceite: recorrente por 12 meses de dez/2026 vai até nov/2027', () => {
    const { datas } = gerarDatasRecorrencia({
      inicio: '2026-12-05',
      diaDoMes: 5,
      duracao: '12',
      hoje: '2026-12-05',
    });

    expect(datas).toHaveLength(12);
    expect(datas[0]).toBe('2026-12-05');
    expect(datas[11]).toBe('2027-11-05');
  });

  it('recorrência "sempre" respeita gerado_ate e não recria última ocorrência apagada', () => {
    const primeira = gerarDatasRecorrencia({
      inicio: '2026-12-10',
      diaDoMes: 10,
      duracao: 'sempre',
      hoje: '2026-12-10',
    });
    expect(primeira.datas).toHaveLength(12);
    expect(primeira.novoGeradoAte).toBe('2027-11-10');

    // Usuário apagou a última (2027-11-10), então ultimaDataExistente virou 2027-10-10,
    // mas geradoAte continua 2027-11-10 -> não deve recriar!
    const segunda = gerarDatasRecorrencia({
      inicio: '2026-12-10',
      diaDoMes: 10,
      duracao: 'sempre',
      hoje: '2026-12-15',
      geradoAte: primeira.novoGeradoAte,
      ultimaDataExistente: '2027-10-10',
    });
    expect(segunda.datas).toHaveLength(0);
  });
});

describe('Saldos das contas', () => {
  const conta: Conta = {
    id: 'c1',
    nome: 'Mercado Pago',
    banco: 'mercadopago',
    tipo: 'corrente',
    saldoInicial: 100000, // R$ 1.000,00
    dataSaldoInicial: '2026-12-05',
    saldoConferidoEm: '2026-12-05T12:00:00.000Z',
    createdAt: '2026-12-01T10:00:00.000Z',
  };

  it('não conta duas vezes movimento do mesmo dia lançado antes da conferência do saldo', () => {
    const lancs: Lancamento[] = [
      {
        id: 'antes', data: '2026-12-05', descricao: 'Café manhã', valor: 2000, tipo: 'despesa',
        contaId: 'c1', cartaoId: null, contaDestinoId: null, faturaId: null,
        categoriaId: null, classificacao: null, status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '2026-12-05T09:00:00.000Z',
      },
      {
        id: 'depois', data: '2026-12-05', descricao: 'Almoço', valor: 3500, tipo: 'despesa',
        contaId: 'c1', cartaoId: null, contaDestinoId: null, faturaId: null,
        categoriaId: null, classificacao: null, status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '2026-12-05T14:00:00.000Z',
      },
      {
        id: 'futuro', data: '2026-12-20', descricao: 'Conta futura', valor: 50000, tipo: 'despesa',
        contaId: 'c1', cartaoId: null, contaDestinoId: null, faturaId: null,
        categoriaId: null, classificacao: null, status: 'previsto', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '2026-12-05T15:00:00.000Z',
      },
    ];

    const res = calcularSaldoConta(conta, lancs, '2026-12-05');
    expect(res.saldoConfirmado).toBe(96500); // 1000 - 35 (não subtraiu o café de 20 nem o futuro)
  });
});

describe('Termômetro do mês', () => {
  it('ignora pagamento de fatura e transferências e identifica estouro acima da renda', () => {
    const lancsConta: Lancamento[] = [
      {
        id: 'r1', data: '2026-12-05', descricao: 'Salário', valor: 500000, tipo: 'receita',
        contaId: 'c1', cartaoId: null, contaDestinoId: null, faturaId: null,
        categoriaId: null, classificacao: null, status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '',
      },
      {
        id: 'd-fixa', data: '2026-12-10', descricao: 'Aluguel', valor: 200000, tipo: 'despesa',
        contaId: 'c1', cartaoId: null, contaDestinoId: null, faturaId: null,
        categoriaId: null, classificacao: 'essencial', status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: 'rec-1',
        observacao: null, createdAt: '',
      },
      {
        id: 'd-var', data: '2026-12-12', descricao: 'Mercado', valor: 150000, tipo: 'despesa',
        contaId: 'c1', cartaoId: null, contaDestinoId: null, faturaId: null,
        categoriaId: null, classificacao: 'essencial', status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '',
      },
      {
        id: 'pf', data: '2026-12-05', descricao: 'Pag fatura', valor: 250000, tipo: 'pagamento_fatura',
        contaId: 'c1', cartaoId: null, contaDestinoId: null, faturaId: 'f1',
        categoriaId: null, classificacao: null, status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '',
      },
      {
        id: 'tr', data: '2026-12-06', descricao: 'Transf', valor: 100000, tipo: 'transferencia',
        contaId: 'c1', cartaoId: null, contaDestinoId: 'c2', faturaId: null,
        categoriaId: null, classificacao: null, status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '',
      },
    ];

    const faturasMes: FaturaComTotais[] = [
      {
        id: 'f1', cartaoId: 'cc1', mesReferencia: '2026-12', fechamento: '2026-11-28',
        vencimento: '2026-12-05', status: 'paga', createdAt: '',
        totalCompras: 250000, totalEstornos: 0, totalLiquido: 250000, totalPago: 250000, restante: 0,
      },
    ];

    const t = calcularTermometro({
      mesReferencia: '2026-12',
      lancamentosDoMesConta: lancsConta,
      faturasDoMes: faturasMes,
    });

    expect(t.renda).toBe(500000);
    expect(t.fixas).toBe(200000);
    expect(t.faturas).toBe(250000);
    expect(t.variaveis).toBe(150000);
    expect(t.comprometido).toBe(600000);
    expect(t.sobra).toBe(-100000);
    expect(t.noVermelho).toBe(true);
    expect(t.percentuais.estourado).toBe(20);
  });
});

describe('Bloqueio de exclusão, extrato e categorias padrão', () => {
  it('possui a árvore padrão de categorias principais, subcategorias e receitas (v2)', () => {
    const despesasRaiz = CATEGORIAS_PADRAO.filter((c) => c.tipo === 'despesa' && c.parentId === null);
    const subcategorias = CATEGORIAS_PADRAO.filter((c) => c.parentId !== null);
    const receitas = CATEGORIAS_PADRAO.filter((c) => c.tipo === 'receita');

    expect(despesasRaiz).toHaveLength(10);
    expect(subcategorias.length).toBeGreaterThanOrEqual(30);
    expect(receitas).toHaveLength(7);
    expect(CATEGORIAS_PADRAO.some((c) => c.id === 'sub-outras-faturas')).toBe(true);
  });

  it('bloqueia exclusão de conta e cartão quando há pagamento de fatura ou transferência', () => {
    const faturas: Fatura[] = [
      {
        id: 'f1', cartaoId: 'cc1', mesReferencia: '2027-01',
        fechamento: '2026-12-28', vencimento: '2027-01-05', status: 'paga', createdAt: '',
      },
    ];
    const lancs: Lancamento[] = [
      {
        id: 'p1', data: '2027-01-05', descricao: 'Pag fatura', valor: 10000, tipo: 'pagamento_fatura',
        contaId: 'c1', cartaoId: null, contaDestinoId: null, faturaId: 'f1',
        categoriaId: null, classificacao: null, status: 'confirmado', fonte: 'manual',
        grupoParcelasId: null, parcelaNumero: null, parcelaTotal: null, recorrenciaId: null,
        observacao: null, createdAt: '',
      },
    ];

    const bloqConta = verificarBloqueioExclusaoConta('c1', lancs);
    expect(bloqConta.permitido).toBe(false);
    expect(bloqConta.motivo).toContain('1 pagamento de fatura');

    const bloqCartao = verificarBloqueioExclusaoCartao('cc1', faturas, lancs);
    expect(bloqCartao.permitido).toBe(false);
    expect(bloqCartao.motivo).toContain('1 pagamento de fatura');
  });

  it('filtra extrato por mês atribuído e busca textual', () => {
    const itens: LancamentoEnriquecido[] = [
      {
        id: '1', data: '2026-12-10', descricao: 'Notebook Dell', valor: 38990, tipo: 'despesa',
        contaId: null, cartaoId: 'cc1', contaDestinoId: null, faturaId: 'f1',
        categoriaId: 'cat-compras-online', classificacao: 'superfluo', status: 'confirmado',
        fonte: 'manual', grupoParcelasId: 'g1', parcelaNumero: 1, parcelaTotal: 10,
        recorrenciaId: null, observacao: null, createdAt: '2026-12-10T10:00:00Z',
        mesAtribuido: '2027-01', categoriaNome: 'Compras online', categoriaCor: '#D64C3B',
        categoriaIcone: 'package', contaNome: null, contaDestinoNome: null,
        cartaoNome: 'Bradesco', faturaMesReferencia: '2027-01',
      },
    ];

    expect(filtrarExtratoMes(itens, '2026-12', 'todos').itens).toHaveLength(0);
    expect(filtrarExtratoMes(itens, '2027-01', 'parceladas').itens).toHaveLength(1);
    expect(filtrarExtratoMes(itens, '2027-01', 'todos', 'dell').itens).toHaveLength(1);
    expect(filtrarExtratoMes(itens, '2027-01', 'todos', '', 'cartao:cc1').itens).toHaveLength(1);
    expect(filtrarExtratoMes(itens, '2027-01', 'todos', '', 'conta:c1').itens).toHaveLength(0);
  });

  it('filtra extrato por conta bancária (origem e destino de transferência)', () => {
    const base = {
      data: '2026-12-10',
      categoriaId: null,
      classificacao: null,
      status: 'confirmado' as const,
      fonte: 'manual' as const,
      grupoParcelasId: null,
      parcelaNumero: null,
      parcelaTotal: null,
      recorrenciaId: null,
      observacao: null,
      createdAt: '2026-12-10T10:00:00Z',
      mesAtribuido: '2026-12',
      categoriaNome: null,
      categoriaCor: null,
      categoriaIcone: null,
      cartaoId: null,
      faturaId: null,
      cartaoNome: null,
      faturaMesReferencia: null,
    };
    const itens: LancamentoEnriquecido[] = [
      {
        ...base,
        id: 'l-c1',
        descricao: 'Supermercado',
        valor: 15000,
        tipo: 'despesa',
        contaId: 'c1',
        contaDestinoId: null,
        contaNome: 'Nubank',
        contaDestinoNome: null,
      },
      {
        ...base,
        id: 'l-c2',
        descricao: 'Pix recebido',
        valor: 50000,
        tipo: 'receita',
        contaId: 'c2',
        contaDestinoId: null,
        contaNome: 'Inter',
        contaDestinoNome: null,
      },
      {
        ...base,
        id: 'l-tr',
        descricao: 'Transferência para Inter',
        valor: 20000,
        tipo: 'transferencia',
        contaId: 'c1',
        contaDestinoId: 'c2',
        contaNome: 'Nubank',
        contaDestinoNome: 'Inter',
      },
    ];

    const soC1 = filtrarExtratoMes(itens, '2026-12', 'todos', '', 'conta:c1');
    expect(soC1.itens.map((x) => x.id)).toEqual(['l-c1', 'l-tr']);
    expect(soC1.totalDespesas).toBe(15000);
    expect(soC1.totalReceitas).toBe(0);

    const soC2 = filtrarExtratoMes(itens, '2026-12', 'todos', '', 'conta:c2');
    expect(soC2.itens.map((x) => x.id)).toEqual(['l-c2', 'l-tr']);
    expect(soC2.totalReceitas).toBe(50000);
    expect(soC2.totalDespesas).toBe(0);
  });
});

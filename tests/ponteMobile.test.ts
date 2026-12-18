import { describe, expect, it } from 'vitest';
import {
  consumirFilaMobile,
  gerarResumoMobile,
  type ConsultorParaPonteMobile,
  type RepoParaPonteMobile,
} from '@/main/sync/ponteMobile';
import type { FilaMobile } from '@/compartilhado/tiposMobileSync';
import type { Lancamento, ResumoInicio } from '@/compartilhado/tipos';
import type { Divida, MetaFinanceira } from '@/compartilhado/tiposConsultor';

function criarAmbienteEmMemoria() {
  const lancamentos: Lancamento[] = [
    {
      id: 'lan-prev-1',
      data: '2026-12-08',
      descricao: 'Internet Fibra',
      valor: 11990,
      tipo: 'despesa',
      contaId: 'cta-1',
      cartaoId: null,
      contaDestinoId: null,
      faturaId: null,
      categoriaId: 'cat-1',
      classificacao: 'essencial',
      status: 'previsto',
      fonte: 'manual',
      grupoParcelasId: null,
      parcelaNumero: null,
      parcelaTotal: null,
      recorrenciaId: null,
      observacao: null,
      createdAt: '2026-12-01T10:00:00Z',
    },
  ];

  const metas: MetaFinanceira[] = [
    {
      id: 'meta-1',
      nome: 'Reserva',
      valorAlvo: 1000000,
      valorAtual: 400000,
      prazo: '2027-06-01',
      percentualConcluido: 40,
      createdAt: '2026-12-01T10:00:00Z',
    },
  ];

  const dividas: Divida[] = [
    {
      id: 'div-1',
      nome: 'Empréstimo',
      tipo: 'emprestimo',
      saldo: 200000,
      jurosMensalBps: 150,
      pagamentoMinimo: 50000,
      diaVencimento: 15,
      recorrenciaId: null,
      ativa: true,
      automatica: false,
      jurosMensaisEstimados: 3000,
      ordemPrioridade: 1,
      createdAt: '2026-12-01T10:00:00Z',
    },
  ];

  const transferencias: Array<Record<string, unknown>> = [];

  const repo: RepoParaPonteMobile = {
    hoje: () => '2026-12-07',
    agoraIso: () => '2026-12-07T23:00:00.000Z',
    obterResumoInicio: (mesReferencia: string): ResumoInicio => ({
      hoje: '2026-12-07',
      mesReferencia,
      config: {
        id: 1,
        nome: 'Jefferson',
        rendaReferencia: 700000,
        tema: 'escuro',
        tomIa: 'equilibrado',
        limiteMensalIaUsdCents: 300,
        nomeDispositivo: 'PC-Principal',
        deviceId: 'dev-pc',
        ultimaVersaoSync: 1,
        ultimoHashSync: null,
        ultimaSyncEm: null,
        alteracoesPendentes: false,
      },
      termometro: {
        mesReferencia,
        renda: 700000,
        fixas: 150000,
        faturas: 80000,
        variaveis: 40000,
        comprometido: 270000,
        sobra: 430000,
        noVermelho: false,
        semRenda: false,
        percentuais: { fixas: 21, faturas: 11, variaveis: 6, estourado: 0 },
      },
      contas: [
        {
          id: 'cta-1',
          nome: 'Caixa',
          banco: 'caixa',
          tipo: 'corrente',
          saldoInicial: 300000,
          dataSaldoInicial: '2026-12-01',
          saldoConferidoEm: '2026-12-07T00:00:00Z',
          createdAt: '2026-12-01T00:00:00Z',
          saldo: {
            contaId: 'cta-1',
            saldoConfirmado: 300000,
            saldoComPrevistos: 288010,
            previstosVencidosTotal: 0,
            previstosVencidosCount: 0,
          },
        },
      ],
      cartoes: [],
      ultimosLancamentos: [],
      previstosVencidos: [],
    }),
    listarCategorias: () => [
      {
        id: 'cat-1',
        parentId: null,
        nome: 'Moradia',
        tipo: 'despesa',
        icone: 'home',
        cor: '#1f8a6e',
        classificacao: 'essencial',
        limiteMensal: null,
        padrao: true,
      },
    ],
    listarLancamentosEnriquecidos: () =>
      lancamentos.map((l) => ({
        ...l,
        mesAtribuido: l.data.slice(0, 7),
        categoriaNome: 'Moradia',
        categoriaCor: '#1f8a6e',
        categoriaIcone: 'home',
        contaNome: 'Caixa',
        contaDestinoNome: null,
        cartaoNome: null,
        faturaMesReferencia: null,
      })),
    listarTodosLancamentos: () => lancamentos,
    listarFaturas: () => [],
    listarCartoes: () => [],
    criarLancamento: (entrada) => {
      const e = entrada as {
        modo: 'despesa' | 'receita' | 'cartao';
        descricao: string;
        valor: number;
        data: string;
        categoriaId: string | null;
        contaId: string | null;
        cartaoId: string | null;
        parcelas: number;
      };
      const novo: Lancamento = {
        id: `lan-${lancamentos.length + 1}`,
        data: e.data,
        descricao: e.descricao,
        valor: e.valor,
        tipo: e.modo === 'receita' ? 'receita' : 'despesa',
        contaId: e.contaId,
        cartaoId: e.cartaoId,
        contaDestinoId: null,
        faturaId: null,
        categoriaId: e.categoriaId,
        classificacao: null,
        status: e.modo === 'cartao' ? 'confirmado' : 'previsto',
        fonte: 'manual',
        grupoParcelasId: e.parcelas > 1 ? 'gp-1' : null,
        parcelaNumero: e.parcelas > 1 ? 1 : null,
        parcelaTotal: e.parcelas > 1 ? e.parcelas : null,
        recorrenciaId: null,
        observacao: null,
        createdAt: '2026-12-07T23:00:00Z',
      };
      lancamentos.push(novo);
      return { lancamentosCriados: [novo] };
    },
    confirmarLancamento: (entrada) => {
      const e = entrada as { id: string };
      const alvo = lancamentos.find((l) => l.id === e.id);
      if (!alvo) throw new Error('Lançamento não encontrado.');
      alvo.status = 'confirmado';
      return alvo;
    },
    transferirEntreContas: (entrada) => {
      const e = entrada as {
        contaOrigemId: string;
        contaDestinoId: string;
        valor: number;
        data: string;
        descricao?: string;
      };
      transferencias.push(e);
      const novo: Lancamento = {
        id: `lan-tr-${lancamentos.length + 1}`,
        data: e.data,
        descricao: e.descricao ?? 'Transferência',
        valor: e.valor,
        tipo: 'transferencia',
        contaId: e.contaOrigemId,
        cartaoId: null,
        contaDestinoId: e.contaDestinoId,
        faturaId: null,
        categoriaId: null,
        classificacao: null,
        status: 'confirmado',
        fonte: 'manual',
        grupoParcelasId: null,
        parcelaNumero: null,
        parcelaTotal: null,
        recorrenciaId: null,
        observacao: null,
        createdAt: '2026-12-07T23:00:00Z',
      };
      lancamentos.push(novo);
      return novo;
    },
  };

  const consultor: ConsultorParaPonteMobile = {
    listarMetas: () => metas,
    listarDividas: () => dividas,
    aportarMeta: (entrada) => {
      const e = entrada as { id: string; valor: number };
      const meta = metas.find((m) => m.id === e.id);
      if (!meta) throw new Error('Meta não encontrada.');
      meta.valorAtual += e.valor;
      meta.percentualConcluido = Math.round((meta.valorAtual / meta.valorAlvo) * 100);
      return meta;
    },
    amortizarDivida: (entrada) => {
      const e = entrada as { id: string; valorAmortizado: number };
      const div = dividas.find((d) => d.id === e.id);
      if (!div) throw new Error('Dívida manual não encontrada.');
      div.saldo = Math.max(0, div.saldo - e.valorAmortizado);
      return dividas;
    },
  };

  return { repo, consultor, lancamentos, metas, dividas, transferencias };
}

describe('ponteMobile — Desktop <-> Mobile', () => {
  it('gera resumo-mobile.json válido com contas, metas, dívidas e alertas', () => {
    const env = criarAmbienteEmMemoria();
    const resumo = gerarResumoMobile(env.repo, env.consultor);

    expect(resumo.schemaVersion).toBe(1);
    expect(resumo.saldoDisponivel).toBe(300000);
    expect(resumo.contas).toHaveLength(1);
    expect(resumo.metas).toHaveLength(1);
    expect(resumo.dividas).toHaveLength(1);
    expect(resumo.alertas.some((a) => a.referenciaId === 'lan-prev-1')).toBe(true);
  });

  it('consome fila-mobile.json aplicando lançamentos, confirmações, aportes e amortizações', () => {
    const env = criarAmbienteEmMemoria();
    const fila: FilaMobile = {
      schemaVersion: 1,
      atualizadoEm: '2026-12-07T22:50:00Z',
      deviceId: 'android-test',
      itens: [
        {
          id: 'i1',
          criadoEm: '2026-12-07T22:45:00Z',
          acao: 'novo_lancamento',
          dados: {
            tipo: 'despesa',
            descricao: 'Padaria',
            valor: 2500,
            data: '2026-12-07',
            categoriaId: 'cat-1',
            contaId: 'cta-1',
            cartaoId: null,
            contaDestinoId: null,
            totalParcelas: 1,
            status: 'confirmado',
          },
        },
        {
          id: 'i2',
          criadoEm: '2026-12-07T22:46:00Z',
          acao: 'confirmar_lancamento',
          dados: {
            lancamentoId: 'lan-prev-1',
            dataPagamento: '2026-12-07',
          },
        },
        {
          id: 'i3',
          criadoEm: '2026-12-07T22:47:00Z',
          acao: 'aportar_meta',
          dados: {
            metaId: 'meta-1',
            valor: 100000,
            contaId: 'cta-1',
            data: '2026-12-07',
          },
        },
        {
          id: 'i4',
          criadoEm: '2026-12-07T22:48:00Z',
          acao: 'pagar_parcela_divida',
          dados: {
            dividaId: 'div-1',
            valor: 50000,
            contaId: 'cta-1',
            data: '2026-12-07',
          },
        },
      ],
    };

    const res = consumirFilaMobile(fila, env.repo, env.consultor);

    expect(res.aplicados).toBe(4);
    expect(res.erros).toHaveLength(0);
    expect(res.filaRestante.itens).toHaveLength(0);

    expect(env.lancamentos.find((l) => l.id === 'lan-prev-1')?.status).toBe('confirmado');
    expect(env.lancamentos.find((l) => l.descricao === 'Padaria')?.status).toBe('confirmado');
    expect(env.metas[0].valorAtual).toBe(500000);
    expect(env.dividas[0].saldo).toBe(150000);
  });

  it('exporta parentId nas categorias e usa faturaParaPagar quando faturaAtual já está paga', () => {
    const env = criarAmbienteEmMemoria();
    const baseResumo = env.repo.obterResumoInicio('2026-12');
    env.repo.obterResumoInicio = (mesReferencia: string) => ({
      ...baseResumo,
      mesReferencia,
      cartoes: [
        {
          id: 'cc-1',
          nome: 'Bradesco',
          banco: 'bradesco',
          bandeira: 'visa',
          limite: 500000,
          diaFechamento: 28,
          diaVencimento: 10,
          contaPagamentoId: 'cta-1',
          createdAt: '2026-01-01T00:00:00Z',
          limiteCalculado: {
            cartaoId: 'cc-1',
            limite: 500000,
            comprometido: 178856,
            disponivel: 321144,
            percentualUsado: 35.8,
          },
          faturaAtual: {
            id: 'fat-dez',
            cartaoId: 'cc-1',
            mesReferencia: '2026-12',
            fechamento: '2026-11-28',
            vencimento: '2026-12-10',
            status: 'paga',
            createdAt: '2026-11-01T00:00:00Z',
            totalCompras: 204476,
            totalEstornos: 0,
            totalLiquido: 204476,
            totalPago: 204476,
            restante: 0,
          },
          faturaParaPagar: {
            id: 'fat-jan',
            cartaoId: 'cc-1',
            mesReferencia: '2027-01',
            fechamento: '2026-12-28',
            vencimento: '2027-01-10',
            status: 'aberta',
            createdAt: '2026-12-01T00:00:00Z',
            totalCompras: 178856,
            totalEstornos: 0,
            totalLiquido: 178856,
            totalPago: 0,
            restante: 178856,
          },
          proximasFaturas: [],
        },
      ],
    });
    env.repo.listarCategorias = () => [
      {
        id: 'cat-pai',
        parentId: null,
        nome: 'Alimentação',
        tipo: 'despesa',
        icone: 'utensils',
        cor: '#1f8a6e',
        classificacao: 'essencial',
        limiteMensal: null,
        padrao: true,
      },
      {
        id: 'cat-filha',
        parentId: 'cat-pai',
        nome: 'Delivery',
        tipo: 'despesa',
        icone: 'bike',
        cor: '#1f8a6e',
        classificacao: 'superfluo',
        limiteMensal: null,
        padrao: true,
      },
    ];

    const resumo = gerarResumoMobile(env.repo, env.consultor);

    expect(resumo.cartoes).toHaveLength(1);
    expect(resumo.cartoes[0].faturaAtualValor).toBe(178856);
    expect(resumo.cartoes[0].faturaAtualVencimento).toBe('2027-01-10');
    expect(resumo.cartoes[0].faturaAtualMesReferencia).toBe('2027-01');
    expect(resumo.cartoes[0].faturaStatus).toBe('aberta');

    expect(resumo.categorias.find((c) => c.id === 'cat-pai')?.parentId).toBeNull();
    expect(resumo.categorias.find((c) => c.id === 'cat-filha')?.parentId).toBe('cat-pai');
  });
});

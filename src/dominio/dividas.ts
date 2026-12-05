import type { Cartao, Conta, FaturaComTotais, SaldoContaCalculado } from '@/compartilhado/tipos';
import type { Divida, TipoDivida } from '@/compartilhado/tiposConsultor';
import type { Consignado } from '@/compartilhado/tiposContracheque';

export interface DividaManualBruta {
  id: string;
  nome: string;
  tipo: TipoDivida;
  saldo: number;
  jurosMensalBps: number;
  pagamentoMinimo: number;
  diaVencimento: number | null;
  recorrenciaId: string | null;
  ativa: boolean;
  createdAt: string;
}

// Taxas de referência conservadoras caso rotativo/cheque especial venham automáticos
export const JUROS_PADRAO_ROTATIVO_BPS = 1490; // 14,90% a.m.
export const JUROS_PADRAO_CHEQUE_ESPECIAL_BPS = 800; // 8,00% a.m. (teto regulado no Brasil)

export function calcularJurosMensalCentavos(saldoCentavos: number, jurosMensalBps: number): number {
  if (saldoCentavos <= 0 || jurosMensalBps <= 0) return 0;
  return Math.round((saldoCentavos * jurosMensalBps) / 10_000);
}

/**
 * Combina dívidas manuais cadastradas com dívidas derivadas automaticamente:
 * - Rotativo de cartões (faturas já fechadas e não pagas);
 * - Cheque especial (contas bancárias com saldo confirmado negativo).
 * Ordena pelo método Avalanche (maior taxa de juros mensal primeiro).
 */
export function consolidarDividasComDerivadas(params: {
  manuais: DividaManualBruta[];
  contasComSaldo: Array<Conta & { saldo: SaldoContaCalculado }>;
  cartoes: Cartao[];
  faturasComTotais: FaturaComTotais[];
  consignados?: Consignado[];
  hoje: string;
}): Divida[] {
  const { manuais, contasComSaldo, cartoes, faturasComTotais, consignados = [], hoje } = params;
  const lista: Omit<Divida, 'ordemPrioridade'>[] = [];

  for (const m of manuais) {
    if (!m.ativa || m.saldo <= 0) continue;
    lista.push({
      ...m,
      automatica: false,
      jurosMensaisEstimados: calcularJurosMensalCentavos(m.saldo, m.jurosMensalBps),
    });
  }

  // Consignados em folha ativos (sincronizados com Contracheque & Consignados)
  for (const cons of consignados) {
    if (!cons.ativo || cons.parcelasRestantes <= 0 || cons.saldoQuitacaoEstimado <= 0) continue;
    lista.push({
      id: `auto-consig-${cons.id}`,
      nome: `${cons.nome} (${cons.parcelaAtual}/${cons.totalParcelas})`,
      tipo: 'consignado',
      saldo: cons.saldoQuitacaoEstimado,
      jurosMensalBps: cons.jurosMensalBps,
      pagamentoMinimo: cons.valorParcela,
      diaVencimento: null,
      recorrenciaId: null,
      ativa: true,
      automatica: true,
      jurosMensaisEstimados: calcularJurosMensalCentavos(
        cons.saldoQuitacaoEstimado,
        cons.jurosMensalBps
      ),
      createdAt: cons.createdAt,
    });
  }

  // Rotativo automático: faturas fechadas (fechamento <= hoje) com restante > 0
  for (const cc of cartoes) {
    const faturasFechadasEmAberto = faturasComTotais.filter(
      (f) => f.cartaoId === cc.id && f.fechamento <= hoje && f.restante > 0
    );
    const saldoRotativo = faturasFechadasEmAberto.reduce((acc, f) => acc + f.restante, 0);
    if (saldoRotativo > 0) {
      const pagamentoMinimo = Math.round(saldoRotativo * 0.15);
      lista.push({
        id: `auto-rotativo-${cc.id}`,
        nome: `Rotativo ${cc.nome}`,
        tipo: 'rotativo',
        saldo: saldoRotativo,
        jurosMensalBps: JUROS_PADRAO_ROTATIVO_BPS,
        pagamentoMinimo,
        diaVencimento: cc.diaVencimento,
        recorrenciaId: null,
        ativa: true,
        automatica: true,
        jurosMensaisEstimados: calcularJurosMensalCentavos(
          saldoRotativo,
          JUROS_PADRAO_ROTATIVO_BPS
        ),
        createdAt: cc.createdAt,
      });
    }
  }

  // Cheque especial automático: contas com saldo confirmado negativo
  for (const c of contasComSaldo) {
    if (c.saldo.saldoConfirmado < 0) {
      const saldoNegativo = Math.abs(c.saldo.saldoConfirmado);
      lista.push({
        id: `auto-cheque-${c.id}`,
        nome: `Cheque especial ${c.nome}`,
        tipo: 'cheque_especial',
        saldo: saldoNegativo,
        jurosMensalBps: JUROS_PADRAO_CHEQUE_ESPECIAL_BPS,
        pagamentoMinimo: calcularJurosMensalCentavos(
          saldoNegativo,
          JUROS_PADRAO_CHEQUE_ESPECIAL_BPS
        ),
        diaVencimento: null,
        recorrenciaId: null,
        ativa: true,
        automatica: true,
        jurosMensaisEstimados: calcularJurosMensalCentavos(
          saldoNegativo,
          JUROS_PADRAO_CHEQUE_ESPECIAL_BPS
        ),
        createdAt: c.createdAt,
      });
    }
  }

  // Ordenação Avalanche: maior juros primeiro; empate pelo menor saldo (vitória mais rápida)
  lista.sort((a, b) => {
    if (b.jurosMensalBps !== a.jurosMensalBps) {
      return b.jurosMensalBps - a.jurosMensalBps;
    }
    return a.saldo - b.saldo;
  });

  return lista.map((d, idx) => ({
    ...d,
    ordemPrioridade: idx + 1,
  }));
}

export interface SimulacaoEconomiaJuros {
  extraMensalCentavos: number;
  juros12MesesSemExtraCentavos: number;
  juros12MesesComExtraCentavos: number;
  economia12MesesCentavos: number;
  dividaAlvoNome: string | null;
}

/**
 * Simula determinísticamente quantos centavos de juros são economizados em 12 meses
 * ao direcionar `extraMensalCentavos` para as dívidas na ordem Avalanche (maior juros primeiro)
 * em comparação a pagar apenas os mínimos obrigatórios.
 */
export function simularEconomiaJurosAvalanche(
  dividas: Divida[],
  extraMensalCentavos: number
): SimulacaoEconomiaJuros {
  const ativas = dividas.filter((d) => d.saldo > 0);
  if (ativas.length === 0 || extraMensalCentavos <= 0) {
    return {
      extraMensalCentavos: Math.max(0, extraMensalCentavos),
      juros12MesesSemExtraCentavos: 0,
      juros12MesesComExtraCentavos: 0,
      economia12MesesCentavos: 0,
      dividaAlvoNome: ativas[0]?.nome ?? null,
    };
  }

  const simular = (extra: number): number => {
    const saldos = ativas.map((d) => ({
      saldo: d.saldo,
      jurosBps: d.jurosMensalBps,
      minimo: d.pagamentoMinimo,
    }));

    let totalJuros = 0;

    for (let mes = 0; mes < 12; mes++) {
      // 1. Aplica juros do mês
      for (const s of saldos) {
        if (s.saldo <= 0) continue;
        const juros = calcularJurosMensalCentavos(s.saldo, s.jurosBps);
        totalJuros += juros;
        s.saldo += juros;
      }

      // 2. Paga mínimos obrigatórios
      for (const s of saldos) {
        if (s.saldo <= 0) continue;
        const pag = Math.min(s.saldo, s.minimo);
        s.saldo -= pag;
      }

      // 3. Direciona o extra na ordem Avalanche (já ordenada por maior juros)
      let restanteExtra = extra;
      for (const s of saldos) {
        if (restanteExtra <= 0) break;
        if (s.saldo <= 0) continue;
        const amort = Math.min(s.saldo, restanteExtra);
        s.saldo -= amort;
        restanteExtra -= amort;
      }
    }

    return totalJuros;
  };

  const jurosSemExtra = simular(0);
  const jurosComExtra = simular(extraMensalCentavos);

  return {
    extraMensalCentavos,
    juros12MesesSemExtraCentavos: jurosSemExtra,
    juros12MesesComExtraCentavos: jurosComExtra,
    economia12MesesCentavos: Math.max(0, jurosSemExtra - jurosComExtra),
    dividaAlvoNome: ativas[0].nome,
  };
}

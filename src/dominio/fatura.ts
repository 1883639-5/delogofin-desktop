import type {
  Fatura,
  FaturaComTotais,
  Lancamento,
  LimiteCartaoCalculado,
  StatusFatura,
} from '@/compartilhado/tipos';
import {
  extrairPartesData,
  extrairPartesMes,
  montarDataComDiaAjustado,
  somarMeses,
} from './datas';

export interface CicloFatura {
  mesReferencia: string; // AAAA-MM (mês do vencimento)
  fechamento: string; // AAAA-MM-DD
  vencimento: string; // AAAA-MM-DD
}

/**
 * Calcula a fatura (fechamento, vencimento e mesReferencia) em que uma compra
 * realizada em `dataCompra` vai cair.
 *
 * Regras:
 * - Compra ANTES do dia de fechamento entra na fatura que fecha naquele mês.
 * - Compra NO dia do fechamento ou DEPOIS vai para a fatura seguinte.
 * - Vencimento é no mesmo mês do fechamento se diaVencimento > diaFechamento;
 *   caso contrário, no mês seguinte.
 * - mesReferencia = mês do vencimento (AAAA-MM).
 */
export function calcularFaturaParaCompra(
  dataCompra: string,
  diaFechamento: number,
  diaVencimento: number
): CicloFatura {
  const { ano, mes } = extrairPartesData(dataCompra);
  const mesCompra = `${ano}-${String(mes).padStart(2, '0')}`;
  const fechamentoNesteMes = montarDataComDiaAjustado(ano, mes, diaFechamento);

  const mesFechamento =
    dataCompra < fechamentoNesteMes ? mesCompra : somarMeses(mesCompra, 1);

  return calcularFaturaPorMesFechamento(mesFechamento, diaFechamento, diaVencimento);
}

/**
 * Calcula fechamento e vencimento a partir do mês em que a fatura fecha.
 */
export function calcularFaturaPorMesFechamento(
  mesFechamento: string,
  diaFechamento: number,
  diaVencimento: number
): CicloFatura {
  const { ano: anoF, mes: mesF } = extrairPartesMes(mesFechamento);
  const fechamento = montarDataComDiaAjustado(anoF, mesF, diaFechamento);

  const mesVencimento =
    diaVencimento > diaFechamento ? mesFechamento : somarMeses(mesFechamento, 1);
  const { ano: anoV, mes: mesV } = extrairPartesMes(mesVencimento);
  const vencimento = montarDataComDiaAjustado(anoV, mesV, diaVencimento);

  return {
    mesReferencia: mesVencimento,
    fechamento,
    vencimento,
  };
}

/**
 * Calcula fechamento e vencimento a partir do `mesReferencia` (mês do vencimento).
 */
export function calcularFaturaPorMesReferencia(
  mesReferencia: string,
  diaFechamento: number,
  diaVencimento: number
): CicloFatura {
  const mesFechamento =
    diaVencimento > diaFechamento ? mesReferencia : somarMeses(mesReferencia, -1);
  return calcularFaturaPorMesFechamento(mesFechamento, diaFechamento, diaVencimento);
}

export interface TotaisFatura {
  totalCompras: number;
  totalEstornos: number;
  totalLiquido: number;
  totalPago: number;
  restante: number;
}

export function calcularTotaisFatura(lancamentosDaFatura: Lancamento[]): TotaisFatura {
  let totalCompras = 0;
  let totalEstornos = 0;
  let totalPago = 0;

  for (const l of lancamentosDaFatura) {
    if (l.tipo === 'despesa' && l.cartaoId !== null) {
      totalCompras += l.valor;
    } else if (l.tipo === 'estorno' && l.cartaoId !== null) {
      totalEstornos += l.valor;
    } else if (l.tipo === 'pagamento_fatura') {
      totalPago += l.valor;
    }
  }

  const totalLiquido = Math.max(0, totalCompras - totalEstornos);
  const restante = Math.max(0, totalLiquido - totalPago);

  return { totalCompras, totalEstornos, totalLiquido, totalPago, restante };
}

/**
 * Recalcula o status de uma fatura com base nos totais atuais e na data de hoje.
 * Se um pagamento for excluído ou entrar compra nova, a fatura deixa de ficar "paga".
 */
export function calcularStatusFatura(
  fatura: Pick<Fatura, 'fechamento'>,
  totalLiquido: number,
  totalPago: number,
  hoje: string
): StatusFatura {
  if (totalLiquido > 0 && totalPago >= totalLiquido) {
    return 'paga';
  }
  if (hoje >= fatura.fechamento) {
    return 'fechada';
  }
  return 'aberta';
}

export function montarFaturaComTotais(
  fatura: Fatura,
  lancamentosDaFatura: Lancamento[],
  hoje: string
): FaturaComTotais {
  const totais = calcularTotaisFatura(lancamentosDaFatura);
  const status = calcularStatusFatura(fatura, totais.totalLiquido, totais.totalPago, hoje);
  return {
    ...fatura,
    status,
    ...totais,
  };
}

/**
 * Seleciona a fatura padrão para o botão "Pagar fatura":
 * 1) A fatura FECHADA (fechamento <= hoje) e ainda não paga (restante > 0) MAIS ANTIGA
 *    (pois é a que entra em atraso/rotativo primeiro);
 * 2) Se não houver fechada em aberto, a próxima fatura ABERTA com saldo a pagar (mais próxima de fechar);
 * 3) Se todas estiverem zeradas, a próxima fatura em aberto mais próxima.
 */
export function selecionarFaturaParaPagar(
  faturas: FaturaComTotais[],
  hoje: string
): FaturaComTotais | null {
  if (faturas.length === 0) return null;

  const fechadasNaoPagas = faturas
    .filter((f) => f.fechamento <= hoje && f.restante > 0)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));

  if (fechadasNaoPagas.length > 0) {
    return fechadasNaoPagas[0];
  }

  const abertasComSaldo = faturas
    .filter((f) => f.fechamento > hoje && f.restante > 0)
    .sort((a, b) => a.fechamento.localeCompare(b.fechamento));

  if (abertasComSaldo.length > 0) {
    return abertasComSaldo[0];
  }

  const proximasAbertas = faturas
    .filter((f) => f.fechamento > hoje)
    .sort((a, b) => a.fechamento.localeCompare(b.fechamento));

  return proximasAbertas[0] ?? null;
}

/**
 * Calcula o limite real comprometido do cartão considerando TODAS as faturas
 * e parcelas futuras ainda não pagas (abertas, fechadas e futuras).
 */
export function calcularLimiteCartao(
  cartaoId: string,
  limite: number,
  faturas: FaturaComTotais[]
): LimiteCartaoCalculado {
  const comprometido = faturas.reduce((acc, f) => acc + f.restante, 0);
  const disponivel = limite - comprometido;
  const percentualUsado =
    limite > 0 ? Math.round((comprometido / limite) * 1000) / 10 : 0;

  return {
    cartaoId,
    limite,
    comprometido,
    disponivel,
    percentualUsado,
  };
}

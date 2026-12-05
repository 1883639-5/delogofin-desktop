import type {
  FaturaComTotais,
  Lancamento,
  TermometroMes,
} from '@/compartilhado/tipos';

export interface EntradaTermometro {
  mesReferencia: string; // AAAA-MM
  lancamentosDoMesConta: Lancamento[]; // lançamentos de conta cuja data cai no mesReferencia
  faturasDoMes: FaturaComTotais[]; // faturas cujo mesReferencia === mesReferencia
}

/**
 * Calcula o Termômetro do Mês:
 * - Renda: receitas do mês (previstas e confirmadas).
 * - Fixas: despesas recorrentes pagas pela conta no mês.
 * - Faturas: soma líquida (compras - estornos) das faturas que vencem no mês,
 *   incluindo parcelas previstas.
 * - Variáveis: demais despesas pagas pela conta no mês.
 * - Pagamento de fatura e transferência NUNCA entram no termômetro (evita dupla contagem).
 */
export function calcularTermometro(entrada: EntradaTermometro): TermometroMes {
  const { mesReferencia, lancamentosDoMesConta, faturasDoMes } = entrada;

  let renda = 0;
  let fixas = 0;
  let variaveis = 0;

  for (const l of lancamentosDoMesConta) {
    if (l.data.slice(0, 7) !== mesReferencia) continue;

    if (l.tipo === 'receita') {
      renda += l.valor;
    } else if (l.tipo === 'despesa' && l.contaId !== null && l.cartaoId === null) {
      if (l.recorrenciaId !== null) {
        fixas += l.valor;
      } else {
        variaveis += l.valor;
      }
    }
    // transferencia, pagamento_fatura e compras no cartão (já somadas via faturasDoMes) não entram aqui
  }

  const faturas = faturasDoMes
    .filter((f) => f.mesReferencia === mesReferencia)
    .reduce((acc, f) => acc + f.totalLiquido, 0);

  const comprometido = fixas + faturas + variaveis;
  const sobra = renda - comprometido;
  const noVermelho = sobra < 0;
  const semRenda = renda === 0;

  let fixasPct = 0;
  let faturasPct = 0;
  let variaveisPct = 0;
  let estouradoPct = 0;

  if (renda > 0) {
    fixasPct = Math.round((fixas / renda) * 1000) / 10;
    faturasPct = Math.round((faturas / renda) * 1000) / 10;
    variaveisPct = Math.round((variaveis / renda) * 1000) / 10;
    estouradoPct = noVermelho ? Math.round((Math.abs(sobra) / renda) * 1000) / 10 : 0;
  }

  return {
    mesReferencia,
    renda,
    fixas,
    faturas,
    variaveis,
    comprometido,
    sobra,
    noVermelho,
    semRenda,
    percentuais: {
      fixas: fixasPct,
      faturas: faturasPct,
      variaveis: variaveisPct,
      estourado: estouradoPct,
    },
  };
}

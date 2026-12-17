import type { FiltroExtrato, LancamentoEnriquecido } from '@/compartilhado/tipos';

export interface ResultadoExtrato {
  itens: LancamentoEnriquecido[];
  totalReceitas: number;
  totalDespesas: number;
  totalEstornos: number;
  saldoLiquidoFiltrado: number;
}

/**
 * Filtra e ordena o extrato de um mês específico.
 * Regra de atribuição de mês (já calculada em `mesAtribuido`):
 * - Compras/estornos no cartão aparecem no mês da fatura (`faturaMesReferencia`).
 * - Lançamentos em conta aparecem no mês da própria `data`.
 */
export function filtrarExtratoMes(
  lancamentos: LancamentoEnriquecido[],
  mesReferencia: string,
  filtro: FiltroExtrato,
  busca = '',
  origem = ''
): ResultadoExtrato {
  const termo = busca.trim().toLowerCase();
  const origemLimpa = origem.trim();

  const itens = lancamentos
    .filter((l) => l.mesAtribuido === mesReferencia)
    .filter((l) => {
      if (!origemLimpa || origemLimpa === 'todas') return true;
      if (origemLimpa.startsWith('conta:')) {
        const contaId = origemLimpa.slice('conta:'.length);
        return l.contaId === contaId || l.contaDestinoId === contaId;
      }
      if (origemLimpa.startsWith('cartao:')) {
        const cartaoId = origemLimpa.slice('cartao:'.length);
        return l.cartaoId === cartaoId;
      }
      return true;
    })
    .filter((l) => {
      switch (filtro) {
        case 'todos':
          return true;
        case 'fixas':
          return l.tipo === 'despesa' && l.recorrenciaId !== null;
        case 'parceladas':
          return l.grupoParcelasId !== null;
        case 'variaveis':
          return (
            (l.tipo === 'despesa' || l.tipo === 'estorno') &&
            l.recorrenciaId === null &&
            l.grupoParcelasId === null
          );
        case 'receitas':
          return l.tipo === 'receita';
        case 'transferencias':
          return l.tipo === 'transferencia' || l.tipo === 'pagamento_fatura';
      }
    })
    .filter((l) => {
      if (!termo) return true;
      const campos = [
        l.descricao,
        l.categoriaNome ?? '',
        l.contaNome ?? '',
        l.contaDestinoNome ?? '',
        l.cartaoNome ?? '',
        l.observacao ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return campos.includes(termo);
    })
    .sort((a, b) => {
      const porData = b.data.localeCompare(a.data);
      if (porData !== 0) return porData;
      return b.createdAt.localeCompare(a.createdAt);
    });

  let totalReceitas = 0;
  let totalDespesas = 0;
  let totalEstornos = 0;

  for (const l of itens) {
    if (l.tipo === 'receita') {
      totalReceitas += l.valor;
    } else if (l.tipo === 'despesa') {
      totalDespesas += l.valor;
    } else if (l.tipo === 'estorno') {
      totalEstornos += l.valor;
    }
  }

  return {
    itens,
    totalReceitas,
    totalDespesas,
    totalEstornos,
    saldoLiquidoFiltrado: totalReceitas - totalDespesas + totalEstornos,
  };
}

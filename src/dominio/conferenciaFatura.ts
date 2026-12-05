import type { TipoLancamento } from '@/compartilhado/tipos';

export interface ItemConferenciaFatura {
  incluir: boolean;
  tipo: TipoLancamento;
  valor: number; // centavos (> 0)
}

export interface ResultadoConferenciaFatura {
  totalInformado: number | null;
  saldoAnterior: number;
  somaComprasEEncargos: number;
  somaEstornos: number;
  somaLiquida: number;
  diferenca: number; // totalInformado - somaLiquida (0 significa bateu exatamente)
  fechou: boolean;
}

/**
 * Conferência matemática obrigatória de fatura de cartão (Seção 9.10):
 * A soma das linhas (compras + juros/encargos + saldo anterior - estornos),
 * desconsiderando a linha de pagamento da fatura anterior, precisa bater
 * exatamente com o total declarado da fatura para liberar o salvamento.
 */
export function conferirTotalFatura(params: {
  totalInformado: number | null;
  saldoAnterior?: number;
  itens: ItemConferenciaFatura[];
}): ResultadoConferenciaFatura {
  const { totalInformado, saldoAnterior = 0, itens } = params;

  let somaComprasEEncargos = 0;
  let somaEstornos = 0;

  for (const item of itens) {
    if (!item.incluir) continue;
    if (item.tipo === 'despesa') {
      somaComprasEEncargos += item.valor;
    } else if (item.tipo === 'estorno') {
      somaEstornos += item.valor;
    }
    // pagamento_fatura (pagamento da fatura anterior) não entra na soma da fatura nova
  }

  const somaLiquida = saldoAnterior + somaComprasEEncargos - somaEstornos;

  if (totalInformado === null) {
    return {
      totalInformado: null,
      saldoAnterior,
      somaComprasEEncargos,
      somaEstornos,
      somaLiquida,
      diferenca: 0,
      fechou: true,
    };
  }

  const diferenca = totalInformado - somaLiquida;
  return {
    totalInformado,
    saldoAnterior,
    somaComprasEEncargos,
    somaEstornos,
    somaLiquida,
    diferenca,
    fechou: diferenca === 0,
  };
}

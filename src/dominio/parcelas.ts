import type { StatusLancamento } from '@/compartilhado/tipos';
import { somarMeses } from './datas';
import {
  calcularFaturaParaCompra,
  calcularFaturaPorMesReferencia,
  type CicloFatura,
} from './fatura';

export interface ParcelaPlanejada {
  parcelaNumero: number;
  parcelaTotal: number;
  valor: number; // centavos
  cicloFatura: CicloFatura;
  status: StatusLancamento;
}

/**
 * Divide um valor total em centavos em N parcelas inteiras.
 * Regra: a sobra da divisão vai para a PRIMEIRA parcela,
 * garantindo que a soma das parcelas bata exatamente com o total.
 */
export function dividirParcelas(valorTotalCentavos: number, totalParcelas: number): number[] {
  if (!Number.isInteger(valorTotalCentavos) || valorTotalCentavos <= 0) {
    throw new Error('Valor total deve ser um inteiro positivo em centavos.');
  }
  if (!Number.isInteger(totalParcelas) || totalParcelas < 1 || totalParcelas > 48) {
    throw new Error('Total de parcelas deve estar entre 1 e 48.');
  }

  const base = Math.floor(valorTotalCentavos / totalParcelas);
  const sobra = valorTotalCentavos - base * totalParcelas;

  const parcelas: number[] = [];
  for (let i = 0; i < totalParcelas; i++) {
    parcelas.push(i === 0 ? base + sobra : base);
  }
  return parcelas;
}

/**
 * Gera o cronograma completo de uma compra parcelada no cartão.
 * - Parcela 1/N cai na fatura calculada pela data da compra.
 * - Parcelas 2/N .. N/N caem nas faturas consecutivas seguintes.
 * - Parcelas em faturas futuras (ou compra com data futura) ficam como `previsto`.
 */
export function gerarCronogramaParcelas(params: {
  dataCompra: string;
  valorTotalCentavos: number;
  totalParcelas: number;
  diaFechamento: number;
  diaVencimento: number;
  hoje: string;
}): ParcelaPlanejada[] {
  const {
    dataCompra,
    valorTotalCentavos,
    totalParcelas,
    diaFechamento,
    diaVencimento,
    hoje,
  } = params;

  const valores = dividirParcelas(valorTotalCentavos, totalParcelas);
  const primeiraFatura = calcularFaturaParaCompra(dataCompra, diaFechamento, diaVencimento);

  return valores.map((valor, index) => {
    const parcelaNumero = index + 1;
    const mesReferencia = somarMeses(primeiraFatura.mesReferencia, index);
    const cicloFatura =
      index === 0
        ? primeiraFatura
        : calcularFaturaPorMesReferencia(mesReferencia, diaFechamento, diaVencimento);

    // 1ª parcela já realizada até hoje fica confirmada; parcelas futuras ou compras futuras ficam previstas
    const status: StatusLancamento =
      parcelaNumero === 1 && dataCompra <= hoje ? 'confirmado' : 'previsto';

    return {
      parcelaNumero,
      parcelaTotal: totalParcelas,
      valor,
      cicloFatura,
      status,
    };
  });
}

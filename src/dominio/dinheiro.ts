/**
 * Utilitários puros para manipulação de valores monetários em centavos (inteiros).
 * Regra absoluta do DelogoFin: nunca armazenar nem somar dinheiro em ponto flutuante.
 */

const FORMATADOR_BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatarMoeda(centavos: number): string {
  if (!Number.isFinite(centavos)) {
    return 'R$\u00A00,00';
  }
  const inteiro = Math.round(centavos);
  const valor = inteiro / 100;
  return FORMATADOR_BRL.format(valor);
}

export function formatarMoedaSemSimbolo(centavos: number): string {
  const inteiro = Math.round(centavos);
  const sinal = inteiro < 0 ? '-' : '';
  const abs = Math.abs(inteiro);
  const reais = Math.floor(abs / 100);
  const cents = abs % 100;
  const reaisStr = reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sinal}${reaisStr},${cents.toString().padStart(2, '0')}`;
}

/**
 * Converte texto digitado pelo usuário para centavos (inteiro).
 * Aceita: "1234,56", "1.234,56", "1234.56", "R$ 1.234,56", "100", "-45,90".
 * Retorna null se inválido.
 */
export function parsearCentavos(entrada: string): number | null {
  if (typeof entrada !== 'string') return null;
  let limpo = entrada.trim().replace(/^R\$\s*/i, '').replace(/\s+/g, '');
  if (!limpo) return null;

  let sinal = 1;
  if (limpo.startsWith('-')) {
    sinal = -1;
    limpo = limpo.slice(1);
  } else if (limpo.startsWith('+')) {
    limpo = limpo.slice(1);
  }

  if (!limpo || !/^[\d.,]+$/.test(limpo)) return null;

  const temVirgula = limpo.includes(',');
  const temPonto = limpo.includes('.');

  let normalizado: string;

  if (temVirgula && temPonto) {
    // Ex.: "1.234,56" (formato BR) ou "1,234.56" (formato US)
    const ultimaVirgula = limpo.lastIndexOf(',');
    const ultimoPonto = limpo.lastIndexOf('.');
    if (ultimaVirgula > ultimoPonto) {
      // BR: pontos são milhar, vírgula é decimal
      normalizado = limpo.replace(/\./g, '').replace(',', '.');
    } else {
      // US: vírgulas são milhar, ponto é decimal
      normalizado = limpo.replace(/,/g, '');
    }
  } else if (temVirgula) {
    const partes = limpo.split(',');
    if (partes.length > 2) return null;
    if (partes[1].length > 2) return null;
    normalizado = `${partes[0]}.${partes[1]}`;
  } else if (temPonto) {
    const partes = limpo.split('.');
    if (partes.length === 2 && partes[1].length <= 2) {
      // "1234.56" ou "10.5" -> decimal
      normalizado = limpo;
    } else if (partes.every((p, idx) => (idx === 0 ? p.length >= 1 && p.length <= 3 : p.length === 3))) {
      // "1.234" ou "1.000.000" -> separador de milhar
      normalizado = partes.join('');
    } else {
      return null;
    }
  } else {
    normalizado = limpo;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalizado)) return null;

  const [parteInteira, parteDecimal = ''] = normalizado.split('.');
  const reais = Number.parseInt(parteInteira, 10);
  const centavos = Number.parseInt(parteDecimal.padEnd(2, '0'), 10);

  if (!Number.isSafeInteger(reais) || !Number.isSafeInteger(centavos)) return null;

  const total = sinal * (reais * 100 + centavos);
  if (!Number.isSafeInteger(total)) return null;
  return total;
}

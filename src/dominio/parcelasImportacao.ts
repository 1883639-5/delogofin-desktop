/**
 * Detecção de parcelas em descrições bancárias brasileiras e normalização de estabelecimentos
 * para aprendizado em `regras_estabelecimento`.
 */

export interface ParcelaDetectada {
  parcelaNumero: number;
  parcelaTotal: number;
  descricaoLimpa: string;
}

/**
 * Reconhece padrões reais de parcelas em extratos e faturas brasileiras:
 * - "LOJA X PARC 03/10"
 * - "LOJA X PARCELA 3 DE 10"
 * - "MERCADOLIVRE*LOJA 03/10"
 * - "NETSHOES (3/6)"
 * - "MAGAZINE LUIZA 02 DE 12"
 * Evita confundir datas (ex.: "COMPRA 15/12") quando `numero > total` ou `total > 48`.
 */
export function detectarParcelaNaDescricao(descricao: string): ParcelaDetectada | null {
  const texto = descricao.trim();
  if (!texto) return null;

  // Padrão 1: explícito com PARC / PARCELA / P.
  const regexExplicito =
    /(?:\b(?:PARC(?:ELA)?|PC)\.?\s*|\()(\d{1,2})\s*(?:\/|DE)\s*(\d{1,2})\)?/i;
  const m1 = regexExplicito.exec(texto);
  if (m1) {
    const num = Number.parseInt(m1[1], 10);
    const tot = Number.parseInt(m1[2], 10);
    if (validarParParcela(num, tot)) {
      const limpa = texto.replace(m1[0], ' ').replace(/\s{2,}/g, ' ').trim();
      return { parcelaNumero: num, parcelaTotal: tot, descricaoLimpa: limpa || texto };
    }
  }

  // Padrão 2: "3 DE 10" ou "03 DE 10"
  const regexDe = /\b(\d{1,2})\s+DE\s+(\d{1,2})\b/i;
  const m2 = regexDe.exec(texto);
  if (m2) {
    const num = Number.parseInt(m2[1], 10);
    const tot = Number.parseInt(m2[2], 10);
    if (validarParParcela(num, tot)) {
      const limpa = texto.replace(m2[0], ' ').replace(/\s{2,}/g, ' ').trim();
      return { parcelaNumero: num, parcelaTotal: tot, descricaoLimpa: limpa || texto };
    }
  }

  // Padrão 3: sufixo " 03/10" no final da descrição (ou separado por hífen/espaço)
  const regexFinal = /(?:\s+|-|\*)(\d{1,2})\/(\d{1,2})\s*$/;
  const m3 = regexFinal.exec(texto);
  if (m3) {
    const num = Number.parseInt(m3[1], 10);
    const tot = Number.parseInt(m3[2], 10);
    if (validarParParcela(num, tot)) {
      const limpa = texto.slice(0, m3.index).trim();
      return { parcelaNumero: num, parcelaTotal: tot, descricaoLimpa: limpa || texto };
    }
  }

  return null;
}

function validarParParcela(num: number, tot: number): boolean {
  return num >= 1 && tot >= 2 && tot <= 48 && num <= tot;
}

/**
 * Normaliza o nome de um estabelecimento para chave de regra aprendida:
 * - minúsculas sem acentos
 * - remove prefixos bancários comuns (PIX, COMPRA CARTAO, PAG*, MP*, etc.)
 * - remove indicador de parcela e códigos numéricos longos de filial/transação
 */
export function normalizarEstabelecimento(descricao: string): string {
  const semParcela = detectarParcelaNaDescricao(descricao)?.descricaoLimpa ?? descricao;

  return semParcela
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(pix\s+(?:enviado|recebido|transf)|compra\s+no\s+debito|compra\s+cartao|deb\s+auto)\b/g, ' ')
    .replace(/^(pag\*|mp\*|mercpago\*|ifd\*|uber\s*\*|dl\*)/i, '$1 ')
    .replace(/\b(lj|loja|filial)\s*\d+\b/g, ' ')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Identifica linhas de pagamento de fatura anterior em extratos ou faturas de cartão.
 */
export function parecePagamentoFatura(descricao: string): boolean {
  const norm = descricao
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return (
    /\b(pagamento\s+(?:de\s+)?fatura|pgto\s+fatura|pagto\s+fatura|pag\s+fatura|pagamento\s+recebido|inclusao\s+de\s+pagamento|credito\s+pagamento|fatura\s+(?:de\s+|do\s+|outro\s+)?cartao|pix\s+(?:enviado\s+|pagamento\s+)?fatura)\b/.test(
      norm
    ) || /^pagamento\s+em\s+\d{2}\/\d{2}/.test(norm)
  );
}

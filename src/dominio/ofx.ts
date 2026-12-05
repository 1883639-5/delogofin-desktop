import { parsearCentavos } from './dinheiro';
import { validarDataIntervalo } from './datas';
import { detectarParcelaNaDescricao } from './parcelasImportacao';

export interface LinhaExtratoBruta {
  indice: number;
  data: string; // AAAA-MM-DD
  descricao: string;
  valor: number; // centavos (> 0)
  direcao: 'debito' | 'credito';
  fitid: string | null;
  parcelaNumero: number | null;
  parcelaTotal: number | null;
}

export interface ResultadoParseOfx {
  bancoDetectado: string | null;
  ehCartaoCredito: boolean;
  linhas: LinhaExtratoBruta[];
  avisos: string[];
}

/**
 * Decodifica Buffer OFX lidando com bancos brasileiros que usam Windows-1252 / ISO-8859-1
 * (Caixa, Banco do Brasil, Bradesco) ou UTF-8.
 */
export function decodificarTextoBancario(buffer: Buffer): string {
  // Remove BOM UTF-8 se presente
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString('utf8');
  }

  const cabecalhoAscii = buffer.subarray(0, Math.min(512, buffer.length)).toString('latin1');
  if (/CHARSET\s*:\s*1252|ENCODING\s*:\s*USASCII|ISO-8859-1/i.test(cabecalhoAscii)) {
    return new TextDecoder('windows-1252').decode(buffer);
  }

  // Tenta UTF-8 estrito; se houver bytes inválidos, cai para Windows-1252
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function extrairTagOfx(bloco: string, tag: string): string | null {
  // Suporta tanto XML (<TAG>valor</TAG>) quanto SGML sem fechamento (<TAG>valor\n<OUTRA>)
  const regex = new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i');
  const m = regex.exec(bloco);
  return m ? m[1].trim() : null;
}

function parsearDataOfx(dtPosted: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(dtPosted.trim());
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  return validarDataIntervalo(iso) ? iso : null;
}

function detectarBancoOfx(texto: string): string | null {
  const bankId = extrairTagOfx(texto, 'BANKID') ?? '';
  const org = (extrairTagOfx(texto, 'ORG') ?? '').toLowerCase();

  if (bankId.includes('104') || org.includes('caixa')) return 'caixa';
  if (bankId.includes('001') || org.includes('brasil')) return 'bb';
  if (bankId.includes('237') || org.includes('bradesco')) return 'bradesco';
  if (bankId.includes('323') || org.includes('mercado')) return 'mercadopago';
  if (bankId.includes('260') || org.includes('nu')) return 'nubank';
  if (bankId.includes('461') || org.includes('asaas')) return 'asaas';
  return null;
}

/**
 * Parser puro de arquivos OFX (SGML e XML) endurecido para peculiaridades de bancos brasileiros:
 * - Tags sem fechamento (Caixa, BB, Bradesco)
 * - Decodificação Windows-1252 / Latin-1 / UTF-8
 * - Valores com ponto ou vírgula
 * - Fallback determinístico quando FITID vem vazio, zerado ou duplicado no mesmo arquivo
 */
export function parsearOfx(conteudo: Buffer | string): ResultadoParseOfx {
  const texto = Buffer.isBuffer(conteudo) ? decodificarTextoBancario(conteudo) : conteudo;
  const avisos: string[] = [];

  if (!/<STMTTRN>/i.test(texto)) {
    throw new Error(
      'Nenhuma transação encontrada neste arquivo OFX. Verifique se o arquivo é um extrato válido.'
    );
  }

  const ehCartaoCredito = /<CREDITCARDMSGSRSV1>|<CCSTMTRS>/i.test(texto);
  const bancoDetectado = detectarBancoOfx(texto);

  // Separa cada bloco <STMTTRN> (mesmo quando falta </STMTTRN>)
  const blocos = texto.split(/<STMTTRN>/i).slice(1);
  const linhas: LinhaExtratoBruta[] = [];
  const fitidsVistos = new Map<string, number>();

  for (let i = 0; i < blocos.length; i++) {
    const blocoBruto = blocos[i];
    const fim = blocoBruto.search(/<\/STMTTRN>|<\/BANKTRANLIST>/i);
    const bloco = fim >= 0 ? blocoBruto.slice(0, fim) : blocoBruto;

    const dtPosted = extrairTagOfx(bloco, 'DTPOSTED');
    const trnAmt = extrairTagOfx(bloco, 'TRNAMT');
    const trnType = (extrairTagOfx(bloco, 'TRNTYPE') ?? '').toUpperCase();
    const memo = extrairTagOfx(bloco, 'MEMO');
    const name = extrairTagOfx(bloco, 'NAME');
    const fitidBruto = extrairTagOfx(bloco, 'FITID');

    const data = dtPosted ? parsearDataOfx(dtPosted) : null;
    const centavosAssinado = trnAmt ? parsearCentavos(trnAmt) : null;

    if (!data || centavosAssinado === null || centavosAssinado === 0) {
      avisos.push(`Linha ${i + 1} ignorada por data ou valor inválido.`);
      continue;
    }

    const descricaoBruta = [name, memo]
      .filter((s): s is string => Boolean(s && s.trim()))
      .reduce<string[]>((acc, item) => {
        if (!acc.some((x) => x.toLowerCase() === item.toLowerCase())) {
          acc.push(item.trim());
        }
        return acc;
      }, [])
      .join(' — ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim();

    const descricao = descricaoBruta || 'Lançamento bancário';
    const direcao: 'debito' | 'credito' =
      centavosAssinado < 0 || (centavosAssinado > 0 && trnType === 'DEBIT' && ehCartaoCredito)
        ? 'debito'
        : 'credito';

    const valor = Math.abs(centavosAssinado);

    // Chave de deduplicação: se FITID for genérico ("0", vazio) ou repetido no mesmo arquivo, usa chave composta
    const fitidValido = fitidBruto && !/^0+$/.test(fitidBruto) ? fitidBruto : null;
    const chaveBase = fitidValido
      ? `ofx:${fitidValido}`
      : `ofx-hash:${data}:${valor}:${direcao}:${descricao.toLowerCase().slice(0, 40)}`;
    const ocorrencia = (fitidsVistos.get(chaveBase) ?? 0) + 1;
    fitidsVistos.set(chaveBase, ocorrencia);
    const fitidFinal = ocorrencia === 1 ? chaveBase : `${chaveBase}#${ocorrencia}`;

    const parcela = detectarParcelaNaDescricao(descricao);

    linhas.push({
      indice: linhas.length,
      data,
      descricao,
      valor,
      direcao,
      fitid: fitidFinal,
      parcelaNumero: parcela?.parcelaNumero ?? null,
      parcelaTotal: parcela?.parcelaTotal ?? null,
    });
  }

  return {
    bancoDetectado,
    ehCartaoCredito,
    linhas,
    avisos,
  };
}

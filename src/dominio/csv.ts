import { parsearCentavos } from './dinheiro';
import { pad2, validarDataIntervalo } from './datas';
import { decodificarTextoBancario, type LinhaExtratoBruta } from './ofx';
import { detectarParcelaNaDescricao } from './parcelasImportacao';

export interface MapaColunasCsv {
  separador: ';' | ',' | '\t';
  temCabecalho: boolean;
  colunaData: number;
  colunaDescricao: number;
  colunaValor: number;
  colunaTipo?: number | null; // opcional (ex.: "C"/"D" ou "Crédito"/"Débito")
  inverterSinal?: boolean; // útil em faturas CSV onde compras vêm positivas (ex.: Nubank)
}

export interface InspecaoCsv {
  separadorDetectado: ';' | ',' | '\t';
  cabecalhos: string[];
  amostraLinhas: string[][];
  mapaSugerido: MapaColunasCsv | null;
  bancoSugerido: string | null;
}

export function dividirLinhaCsv(linha: string, separador: string): string[] {
  const colunas: string[] = [];
  let atual = '';
  let emAspas = false;

  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (ch === '"') {
      if (emAspas && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else {
        emAspas = !emAspas;
      }
    } else if (ch === separador && !emAspas) {
      colunas.push(atual.trim());
      atual = '';
    } else {
      atual += ch;
    }
  }
  colunas.push(atual.trim());
  return colunas;
}

export function detectarSeparadorCsv(linhasNaoVazias: string[]): ';' | ',' | '\t' {
  const amostra = linhasNaoVazias.slice(0, 5);
  const candidatos: Array<';' | ',' | '\t'> = [';', ',', '\t'];

  let melhor: ';' | ',' | '\t' = ';';
  let melhorScore = -1;

  for (const sep of candidatos) {
    const contagens = amostra.map((l) => dividirLinhaCsv(l, sep).length);
    const minCols = Math.min(...contagens);
    const consistente = contagens.every((c) => c === contagens[0]);
    const score = minCols > 1 ? minCols * 10 + (consistente ? 5 : 0) : 0;
    if (score > melhorScore) {
      melhorScore = score;
      melhor = sep;
    }
  }

  return melhor;
}

function normalizarHeader(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function inspecionarCsv(conteudo: Buffer | string): InspecaoCsv {
  const texto = Buffer.isBuffer(conteudo) ? decodificarTextoBancario(conteudo) : conteudo;
  const linhasRaw = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (linhasRaw.length < 2) {
    throw new Error('O arquivo CSV precisa ter pelo menos o cabeçalho e uma linha de lançamento.');
  }

  const sep = detectarSeparadorCsv(linhasRaw);
  const matriz = linhasRaw.slice(0, 8).map((l) => dividirLinhaCsv(l, sep));
  const cabecalhos = matriz[0];
  const headersNorm = cabecalhos.map(normalizarHeader);

  const idxData = headersNorm.findIndex((h) =>
    /^(data|date|dt|data lancamento|data movimento|data da compra|release_date)$/.test(h) ||
    h.includes('data') ||
    h.includes('date')
  );

  const idxDesc = headersNorm.findIndex((h) =>
    /^(descricao|description|title|historico|lancamento|estabelecimento|memo|transaction_type)$/.test(
      h
    ) ||
    h.includes('descri') ||
    h.includes('historic') ||
    h.includes('title') ||
    h.includes('estabelec')
  );

  const idxValor = headersNorm.findIndex((h) =>
    /^(valor|amount|value|quantia|transaction_net_amount|valor \(r\$\))$/.test(h) ||
    h.includes('valor') ||
    h.includes('amount')
  );

  const idxTipo = headersNorm.findIndex(
    (h) => h === 'tipo' || h === 'natureza' || h === 'd/c' || h === 'operacao'
  );

  let bancoSugerido: string | null = null;
  let inverterSinal = false;

  // Padrão Nubank fatura CSV: date,title,amount (compras vêm positivas)
  if (
    headersNorm.includes('date') &&
    headersNorm.includes('title') &&
    headersNorm.includes('amount')
  ) {
    bancoSugerido = 'nubank';
    inverterSinal = true;
  } else if (headersNorm.some((h) => h.includes('release_date') || h.includes('transaction_net_amount'))) {
    bancoSugerido = 'mercadopago';
  }

  const mapaSugerido: MapaColunasCsv | null =
    idxData >= 0 && idxDesc >= 0 && idxValor >= 0
      ? {
          separador: sep,
          temCabecalho: true,
          colunaData: idxData,
          colunaDescricao: idxDesc,
          colunaValor: idxValor,
          colunaTipo: idxTipo >= 0 ? idxTipo : null,
          inverterSinal,
        }
      : null;

  return {
    separadorDetectado: sep,
    cabecalhos,
    amostraLinhas: matriz.slice(1, 6),
    mapaSugerido,
    bancoSugerido,
  };
}

export function parsearDataCsv(texto: string): string | null {
  const limpo = texto.trim().split(/\s+/)[0];
  if (!limpo) return null;

  // ISO AAAA-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpo)) {
    return validarDataIntervalo(limpo) ? limpo : null;
  }

  // BR dd/mm/aaaa ou dd-mm-aaaa
  const br4 = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(limpo);
  if (br4) {
    const iso = `${br4[3]}-${pad2(Number(br4[2]))}-${pad2(Number(br4[1]))}`;
    return validarDataIntervalo(iso) ? iso : null;
  }

  // BR dd/mm/aa
  const br2 = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/.exec(limpo);
  if (br2) {
    const ano = 2000 + Number(br2[3]);
    const iso = `${ano}-${pad2(Number(br2[2]))}-${pad2(Number(br2[1]))}`;
    return validarDataIntervalo(iso) ? iso : null;
  }

  return null;
}

export function parsearCsvComMapa(
  conteudo: Buffer | string,
  mapa: MapaColunasCsv
): { linhas: LinhaExtratoBruta[]; avisos: string[] } {
  const texto = Buffer.isBuffer(conteudo) ? decodificarTextoBancario(conteudo) : conteudo;
  const linhasRaw = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const inicio = mapa.temCabecalho ? 1 : 0;
  const linhas: LinhaExtratoBruta[] = [];
  const avisos: string[] = [];
  const chavesVistas = new Map<string, number>();

  for (let i = inicio; i < linhasRaw.length; i++) {
    const cols = dividirLinhaCsv(linhasRaw[i], mapa.separador);
    const dataStr = cols[mapa.colunaData] ?? '';
    const descStr = cols[mapa.colunaDescricao] ?? '';
    const valorStr = cols[mapa.colunaValor] ?? '';
    const tipoStr =
      mapa.colunaTipo !== null && mapa.colunaTipo !== undefined
        ? (cols[mapa.colunaTipo] ?? '').toLowerCase()
        : '';

    const data = parsearDataCsv(dataStr);
    let centavos = parsearCentavos(valorStr);

    if (!data || centavos === null || centavos === 0) {
      avisos.push(`Linha ${i + 1} ignorada (data "${dataStr}" ou valor "${valorStr}" inválido).`);
      continue;
    }

    if (mapa.inverterSinal) {
      centavos = -centavos;
    }

    let direcao: 'debito' | 'credito' = centavos < 0 ? 'debito' : 'credito';
    if (tipoStr) {
      if (/^(d|deb|debito|débito|saida|saída)$/.test(tipoStr)) {
        direcao = 'debito';
      } else if (/^(c|cred|credito|crédito|entrada)$/.test(tipoStr)) {
        direcao = 'credito';
      }
    }

    const descricao = descStr.trim() || 'Lançamento CSV';
    const valor = Math.abs(centavos);
    const parcela = detectarParcelaNaDescricao(descricao);

    const chaveBase = `csv:${data}:${valor}:${direcao}:${descricao.toLowerCase().slice(0, 40)}`;
    const occ = (chavesVistas.get(chaveBase) ?? 0) + 1;
    chavesVistas.set(chaveBase, occ);

    linhas.push({
      indice: linhas.length,
      data,
      descricao,
      valor,
      direcao,
      fitid: occ === 1 ? chaveBase : `${chaveBase}#${occ}`,
      parcelaNumero: parcela?.parcelaNumero ?? null,
      parcelaTotal: parcela?.parcelaTotal ?? null,
    });
  }

  return { linhas, avisos };
}

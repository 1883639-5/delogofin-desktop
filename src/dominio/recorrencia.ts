import type { DuracaoRecorrencia } from '@/compartilhado/tipos';
import {
  extrairPartesData,
  extrairPartesMes,
  montarDataComDiaAjustado,
  somarMeses,
} from './datas';

export interface EntradaGeracaoRecorrencia {
  inicio: string; // AAAA-MM-DD
  diaDoMes: number; // 1-31
  duracao: DuracaoRecorrencia;
  hoje: string; // AAAA-MM-DD
  geradoAte?: string | null; // AAAA-MM-DD: última data já materializada anteriormente
  ultimaDataExistente?: string | null; // fallback de segurança
}

export interface ResultadoGeracaoRecorrencia {
  datas: string[];
  novoGeradoAte: string | null;
}

/**
 * Calcula as datas a materializar para uma recorrência.
 *
 * Regras:
 * - Duração fixa ('6', '12', '24'): gera exatamente N ocorrências a partir do mês de `inicio`.
 *   Na primeira geração (`geradoAte == null`), a 1ª data é exatamente `inicio` e as demais usam `diaDoMes`.
 * - 'sempre': mantém gerados os próximos 12 meses a partir de `hoje` (mês atual + 11 meses, ou 12 meses à frente).
 * - Só acrescenta datas ESTRITAMENTE posteriores a `max(geradoAte, ultimaDataExistente)`,
 *   para que uma ocorrência apagada de propósito ("só este") nunca volte a aparecer.
 */
export function gerarDatasRecorrencia(
  entrada: EntradaGeracaoRecorrencia
): ResultadoGeracaoRecorrencia {
  const { inicio, diaDoMes, duracao, hoje, geradoAte, ultimaDataExistente } = entrada;

  const limiteAnterior = [geradoAte ?? null, ultimaDataExistente ?? null]
    .filter((d): d is string => Boolean(d))
    .sort()
    .at(-1) ?? null;

  const { ano: anoIni, mes: mesIni } = extrairPartesData(inicio);
  const mesInicio = `${anoIni}-${String(mesIni).padStart(2, '0')}`;

  const todasDatas: string[] = [];

  if (duracao !== 'sempre') {
    const quantidade = Number.parseInt(duracao, 10);
    for (let i = 0; i < quantidade; i++) {
      if (i === 0) {
        todasDatas.push(inicio);
      } else {
        const mesAlvo = somarMeses(mesInicio, i);
        const { ano, mes } = extrairPartesMes(mesAlvo);
        todasDatas.push(montarDataComDiaAjustado(ano, mes, diaDoMes));
      }
    }
  } else {
    // "sempre": mantém gerados os meses desde `mesInicio` até `hoje + 11 meses` (janela de 12 meses)
    const mesHoje = hoje.slice(0, 7);
    const mesBaseHorizonte = mesHoje > mesInicio ? mesHoje : mesInicio;
    const mesFimHorizonte = somarMeses(mesBaseHorizonte, 11);

    let cursorMes = mesInicio;
    let indice = 0;
    while (cursorMes <= mesFimHorizonte && indice < 120) {
      if (indice === 0) {
        todasDatas.push(inicio);
      } else {
        const { ano, mes } = extrairPartesMes(cursorMes);
        todasDatas.push(montarDataComDiaAjustado(ano, mes, diaDoMes));
      }
      cursorMes = somarMeses(cursorMes, 1);
      indice++;
    }
  }

  const datasNovas = limiteAnterior
    ? todasDatas.filter((d) => d > limiteAnterior)
    : todasDatas;

  const novoGeradoAte =
    datasNovas.length > 0
      ? datasNovas[datasNovas.length - 1]
      : limiteAnterior;

  return {
    datas: datasNovas,
    novoGeradoAte,
  };
}

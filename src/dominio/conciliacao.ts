import type {
  ClassificacaoGasto,
  Lancamento,
  TipoLancamento,
} from '@/compartilhado/tipos';
import type { LinhaExtratoBruta } from './ofx';
import { normalizarEstabelecimento, parecePagamentoFatura } from './parcelasImportacao';

export type AcaoConciliacao =
  | 'novo'
  | 'duplicado'
  | 'conciliado_auto'
  | 'confirmar_parcela'
  | 'candidato_valor_proximo'
  | 'multiplos_candidatos'
  | 'origem_diferente';

export interface CandidatoConciliacao {
  lancamentoId: string;
  data: string;
  descricao: string;
  valor: number;
  origemNome: string;
  mesmaOrigem: boolean;
  status: Lancamento['status'];
  parcelaNumero: number | null;
  parcelaTotal: number | null;
  categoriaId: string | null;
  observacao: string | null;
}

export interface RegraEstabelecimento {
  id: string;
  padraoNormalizado: string;
  categoriaId: string;
  classificacao: ClassificacaoGasto | null;
}

export interface LinhaPreviaImportacao {
  idTemp: string;
  indice: number;
  data: string;
  descricao: string;
  padraoEstabelecimento: string;
  valor: number; // centavos (> 0)
  tipo: TipoLancamento;
  categoriaId: string | null;
  classificacao: ClassificacaoGasto | null;
  categoriaOrigem: 'regra' | 'ia' | 'manual' | 'nenhuma';
  parcelaNumero: number | null;
  parcelaTotal: number | null;
  fitid: string | null;
  acao: AcaoConciliacao;
  incluir: boolean;
  lancamentoConciliadoId: string | null;
  candidatos: CandidatoConciliacao[];
  contaDestinoTransferenciaId: string | null;
  aviso: string | null;
}

export interface ContextoConciliacao {
  destinoTipo: 'conta' | 'cartao';
  destinoId: string;
  faturaMesReferencia?: string | null; // quando destinoTipo === 'cartao'
  lancamentosExistentes: Array<
    Lancamento & {
      fitidBanco?: string | null;
      origemNome: string;
      faturaMesReferencia?: string | null;
    }
  >;
  regras: RegraEstabelecimento[];
}

function diasEntre(dataA: string, dataB: string): number {
  const a = Date.parse(`${dataA}T12:00:00Z`);
  const b = Date.parse(`${dataB}T12:00:00Z`);
  return Math.abs(Math.round((a - b) / 86_400_000));
}

function dentroTolerancia10Pct(valorA: number, valorB: number): boolean {
  if (valorA === valorB) return false;
  const max = Math.max(valorA, valorB);
  if (max === 0) return false;
  return Math.abs(valorA - valorB) / max <= 0.1;
}

/**
 * Motor puro de conciliação e deduplicação (Seção 9.11):
 * - Bloqueia duplicação por FITID já importado
 * - Detecta pagamento de fatura anterior
 * - Detecta transferência entre duas contas do próprio usuário (mesmo valor, ±2 dias)
 * - Confirma parcelas previstas no cartão
 * - Concilia automaticamente 1 único lançamento manual de mesmo valor na janela (±3d conta, ±5d cartão)
 * - Sinaliza valor próximo (±10%), múltiplos candidatos e lançamento em origem diferente
 * - Aplica regras aprendidas de estabelecimento antes de acionar a IA
 */
export function conciliarLinhasImportacao(
  linhasBrutas: LinhaExtratoBruta[],
  ctx: ContextoConciliacao
): LinhaPreviaImportacao[] {
  const janelaDias = ctx.destinoTipo === 'cartao' ? 5 : 3;
  const fitidsExistentes = new Set(
    ctx.lancamentosExistentes
      .map((l) => l.fitidBanco)
      .filter((f): f is string => Boolean(f))
  );

  const regrasPorPadrao = new Map(
    ctx.regras.map((r) => [r.padraoNormalizado, r])
  );

  const jaConsumidos = new Set<string>();

  return linhasBrutas.map((linha) => {
    const padrao = normalizarEstabelecimento(linha.descricao);
    const idTemp = `imp-${linha.indice}`;

    // 1. Determinar tipo sugerido
    let tipo: TipoLancamento;
    if (ctx.destinoTipo === 'cartao') {
      if (linha.direcao === 'credito') {
        tipo = parecePagamentoFatura(linha.descricao) ? 'pagamento_fatura' : 'estorno';
      } else {
        tipo = 'despesa';
      }
    } else {
      if (linha.direcao === 'debito' && parecePagamentoFatura(linha.descricao)) {
        tipo = 'pagamento_fatura';
      } else {
        tipo = linha.direcao === 'debito' ? 'despesa' : 'receita';
      }
    }

    // 2. Aplicar regra de estabelecimento aprendida (exceto transferência / pagamento_fatura)
    let categoriaId: string | null = null;
    let classificacao: ClassificacaoGasto | null = null;
    let categoriaOrigem: LinhaPreviaImportacao['categoriaOrigem'] = 'nenhuma';

    if (tipo === 'despesa' || tipo === 'receita' || tipo === 'estorno') {
      const regra = regrasPorPadrao.get(padrao);
      if (regra) {
        categoriaId = regra.categoriaId;
        classificacao = regra.classificacao;
        categoriaOrigem = 'regra';
      }
    }

    // 3. FITID já importado -> duplicado
    if (linha.fitid && fitidsExistentes.has(linha.fitid)) {
      return {
        idTemp,
        indice: linha.indice,
        data: linha.data,
        descricao: linha.descricao,
        padraoEstabelecimento: padrao,
        valor: linha.valor,
        tipo,
        categoriaId,
        classificacao,
        categoriaOrigem,
        parcelaNumero: linha.parcelaNumero,
        parcelaTotal: linha.parcelaTotal,
        fitid: linha.fitid,
        acao: 'duplicado',
        incluir: false,
        lancamentoConciliadoId: null,
        candidatos: [],
        contaDestinoTransferenciaId: null,
        aviso: 'Linha já importada anteriormente (FITID idêntico).',
      };
    }

    // 4. Detecção de transferência entre duas contas do próprio usuário (±2 dias, mesmo valor, direção oposta)
    let contaDestinoTransferenciaId: string | null = null;
    if (ctx.destinoTipo === 'conta' && (tipo === 'despesa' || tipo === 'receita')) {
      const pontaOposta = ctx.lancamentosExistentes.find(
        (l) =>
          !jaConsumidos.has(l.id) &&
          l.contaId !== null &&
          l.contaId !== ctx.destinoId &&
          l.valor === linha.valor &&
          diasEntre(l.data, linha.data) <= 2 &&
          ((tipo === 'despesa' && l.tipo === 'receita') ||
            (tipo === 'receita' && l.tipo === 'despesa'))
      );

      if (pontaOposta && pontaOposta.contaId) {
        tipo = 'transferencia';
        categoriaId = null;
        classificacao = null;
        categoriaOrigem = 'nenhuma';
        contaDestinoTransferenciaId = pontaOposta.contaId;
        jaConsumidos.add(pontaOposta.id);

        return {
          idTemp,
          indice: linha.indice,
          data: linha.data,
          descricao: linha.descricao,
          padraoEstabelecimento: padrao,
          valor: linha.valor,
          tipo,
          categoriaId: null,
          classificacao: null,
          categoriaOrigem: 'nenhuma',
          parcelaNumero: null,
          parcelaTotal: null,
          fitid: linha.fitid,
          acao: 'conciliado_auto',
          incluir: true,
          lancamentoConciliadoId: pontaOposta.id,
          candidatos: [
            {
              lancamentoId: pontaOposta.id,
              data: pontaOposta.data,
              descricao: pontaOposta.descricao,
              valor: pontaOposta.valor,
              origemNome: pontaOposta.origemNome,
              mesmaOrigem: false,
              status: pontaOposta.status,
              parcelaNumero: null,
              parcelaTotal: null,
              categoriaId: null,
              observacao: pontaOposta.observacao,
            },
          ],
          contaDestinoTransferenciaId,
          aviso: `Transferência detectada com ${pontaOposta.origemNome} (será unificada em 1 transferência).`,
        };
      }
    }

    // 5. Parcela prevista correspondente no cartão
    if (ctx.destinoTipo === 'cartao' && tipo === 'despesa') {
      const parcelasPrevistas = ctx.lancamentosExistentes.filter(
        (l) =>
          !jaConsumidos.has(l.id) &&
          l.cartaoId === ctx.destinoId &&
          l.status === 'previsto' &&
          l.grupoParcelasId !== null &&
          l.valor === linha.valor &&
          (ctx.faturaMesReferencia
            ? l.faturaMesReferencia === ctx.faturaMesReferencia
            : diasEntre(l.data, linha.data) <= 35) &&
          (linha.parcelaNumero === null || l.parcelaNumero === linha.parcelaNumero)
      );

      if (parcelasPrevistas.length === 1) {
        const alvo = parcelasPrevistas[0];
        jaConsumidos.add(alvo.id);
        return {
          idTemp,
          indice: linha.indice,
          data: linha.data,
          descricao: linha.descricao,
          padraoEstabelecimento: padrao,
          valor: linha.valor,
          tipo,
          categoriaId: alvo.categoriaId ?? categoriaId,
          classificacao: alvo.classificacao ?? classificacao,
          categoriaOrigem: alvo.categoriaId ? 'manual' : categoriaOrigem,
          parcelaNumero: alvo.parcelaNumero ?? linha.parcelaNumero,
          parcelaTotal: alvo.parcelaTotal ?? linha.parcelaTotal,
          fitid: linha.fitid,
          acao: 'confirmar_parcela',
          incluir: true,
          lancamentoConciliadoId: alvo.id,
          candidatos: [mapCandidato(alvo, true)],
          contaDestinoTransferenciaId: null,
          aviso: `Confirma parcela prevista ${alvo.parcelaNumero}/${alvo.parcelaTotal} ("${alvo.descricao}").`,
        };
      }
    }

    // 6. Busca candidatos manuais na MESMA origem (mesmo valor, dentro da janela)
    const ehMesmaOrigem = (l: Lancamento) =>
      ctx.destinoTipo === 'cartao'
        ? l.cartaoId === ctx.destinoId
        : l.contaId === ctx.destinoId;

    const tipoCompativel = (l: Lancamento) => l.tipo === tipo;

    const exatosMesmaOrigem = ctx.lancamentosExistentes.filter(
      (l) =>
        !jaConsumidos.has(l.id) &&
        l.fonte === 'manual' &&
        ehMesmaOrigem(l) &&
        tipoCompativel(l) &&
        l.valor === linha.valor &&
        diasEntre(l.data, linha.data) <= janelaDias
    );

    if (exatosMesmaOrigem.length === 1) {
      const alvo = exatosMesmaOrigem[0];
      jaConsumidos.add(alvo.id);
      return {
        idTemp,
        indice: linha.indice,
        data: linha.data,
        descricao: linha.descricao,
        padraoEstabelecimento: padrao,
        valor: linha.valor,
        tipo,
        categoriaId: alvo.categoriaId ?? categoriaId,
        classificacao: alvo.classificacao ?? classificacao,
        categoriaOrigem: alvo.categoriaId ? 'manual' : categoriaOrigem,
        parcelaNumero: linha.parcelaNumero,
        parcelaTotal: linha.parcelaTotal,
        fitid: linha.fitid,
        acao: 'conciliado_auto',
        incluir: true,
        lancamentoConciliadoId: alvo.id,
        candidatos: [mapCandidato(alvo, true)],
        contaDestinoTransferenciaId: null,
        aviso: `Já lançado por você ("${alvo.descricao}") — será conciliado mantendo sua categoria.`,
      };
    }

    if (exatosMesmaOrigem.length > 1) {
      return {
        idTemp,
        indice: linha.indice,
        data: linha.data,
        descricao: linha.descricao,
        padraoEstabelecimento: padrao,
        valor: linha.valor,
        tipo,
        categoriaId,
        classificacao,
        categoriaOrigem,
        parcelaNumero: linha.parcelaNumero,
        parcelaTotal: linha.parcelaTotal,
        fitid: linha.fitid,
        acao: 'multiplos_candidatos',
        incluir: true,
        lancamentoConciliadoId: null,
        candidatos: exatosMesmaOrigem.map((c) => mapCandidato(c, true)),
        contaDestinoTransferenciaId: null,
        aviso: `${exatosMesmaOrigem.length} lançamentos manuais parecidos encontrados. Escolha qual conciliar ou importe como novo.`,
      };
    }

    // 7. Valor próximo (±10%: gorjeta, IOF, taxa) na mesma origem
    const proximosMesmaOrigem = ctx.lancamentosExistentes.filter(
      (l) =>
        !jaConsumidos.has(l.id) &&
        l.fonte === 'manual' &&
        ehMesmaOrigem(l) &&
        tipoCompativel(l) &&
        dentroTolerancia10Pct(l.valor, linha.valor) &&
        diasEntre(l.data, linha.data) <= janelaDias
    );

    if (proximosMesmaOrigem.length > 0) {
      return {
        idTemp,
        indice: linha.indice,
        data: linha.data,
        descricao: linha.descricao,
        padraoEstabelecimento: padrao,
        valor: linha.valor,
        tipo,
        categoriaId: proximosMesmaOrigem[0].categoriaId ?? categoriaId,
        classificacao: proximosMesmaOrigem[0].classificacao ?? classificacao,
        categoriaOrigem: proximosMesmaOrigem[0].categoriaId ? 'manual' : categoriaOrigem,
        parcelaNumero: linha.parcelaNumero,
        parcelaTotal: linha.parcelaTotal,
        fitid: linha.fitid,
        acao: 'candidato_valor_proximo',
        incluir: true,
        lancamentoConciliadoId: null,
        candidatos: proximosMesmaOrigem.map((c) => mapCandidato(c, true)),
        contaDestinoTransferenciaId: null,
        aviso: `Valor próximo (diferença ≤ 10%) de "${proximosMesmaOrigem[0].descricao}". Confirme se é o mesmo gasto para ajustar ao valor do banco.`,
      };
    }

    // 8. Mesmo valor e janela, mas em OUTRA conta ou cartão
    const outraOrigem = ctx.lancamentosExistentes.filter(
      (l) =>
        !jaConsumidos.has(l.id) &&
        l.fonte === 'manual' &&
        !ehMesmaOrigem(l) &&
        tipoCompativel(l) &&
        l.valor === linha.valor &&
        diasEntre(l.data, linha.data) <= janelaDias
    );

    if (outraOrigem.length > 0) {
      return {
        idTemp,
        indice: linha.indice,
        data: linha.data,
        descricao: linha.descricao,
        padraoEstabelecimento: padrao,
        valor: linha.valor,
        tipo,
        categoriaId,
        classificacao,
        categoriaOrigem,
        parcelaNumero: linha.parcelaNumero,
        parcelaTotal: linha.parcelaTotal,
        fitid: linha.fitid,
        acao: 'origem_diferente',
        incluir: true,
        lancamentoConciliadoId: null,
        candidatos: outraOrigem.map((c) => mapCandidato(c, false)),
        contaDestinoTransferenciaId: null,
        aviso: `Possível lançamento na origem errada: existe um igual em "${outraOrigem[0].origemNome}".`,
      };
    }

    // 9. Novo lançamento limpo
    return {
      idTemp,
      indice: linha.indice,
      data: linha.data,
      descricao: linha.descricao,
      padraoEstabelecimento: padrao,
      valor: linha.valor,
      tipo,
      categoriaId,
      classificacao,
      categoriaOrigem,
      parcelaNumero: linha.parcelaNumero,
      parcelaTotal: linha.parcelaTotal,
      fitid: linha.fitid,
      acao: 'novo',
      incluir: true,
      lancamentoConciliadoId: null,
      candidatos: [],
      contaDestinoTransferenciaId: null,
      aviso: null,
    };
  });
}

function mapCandidato(
  l: Lancamento & { origemNome: string },
  mesmaOrigem: boolean
): CandidatoConciliacao {
  return {
    lancamentoId: l.id,
    data: l.data,
    descricao: l.descricao,
    valor: l.valor,
    origemNome: l.origemNome,
    mesmaOrigem,
    status: l.status,
    parcelaNumero: l.parcelaNumero,
    parcelaTotal: l.parcelaTotal,
    categoriaId: l.categoriaId,
    observacao: l.observacao,
  };
}

/**
 * Encontra lançamentos manuais numa fatura fechada que NÃO tiveram par na fatura importada
 * (alerta obrigatório da Seção 9.11).
 */
export function encontrarManuaisSemParNaFatura(
  lancamentosManuaisDaFatura: Lancamento[],
  idsConciliados: Set<string>
): Array<{ id: string; data: string; descricao: string; valor: number; mensagem: string }> {
  return lancamentosManuaisDaFatura
    .filter((l) => l.fonte === 'manual' && l.cartaoId !== null && !idsConciliados.has(l.id))
    .map((l) => ({
      id: l.id,
      data: l.data,
      descricao: l.descricao,
      valor: l.valor,
      mensagem:
        'Esse gasto não está na fatura. Foi pago de outro jeito, cancelado ou entrou no cartão errado?',
    }));
}

import type {
  Cartao,
  Categoria,
  ClassificacaoGasto,
  EstatisticasPizzaResultado,
  FatiaPizzaCategoria,
  FaturaComTotais,
  LancamentoEnriquecido,
} from '@/compartilhado/tipos';
import type { Divida } from '@/compartilhado/tiposConsultor';
import { formatarRotaCategoria } from './categoriasPadrao';
import { formatarMesAnoBR, montarDataComDiaAjustado, pad2 } from './datas';

export type TipoFiltroEstatistica =
  | 'todos'
  | 'despesas'
  | 'receitas'
  | 'fixas'
  | 'parceladas'
  | 'variaveis';

export interface FiltroEstatisticasAnuais {
  ano: number;
  origem?: string; // 'todas' | 'conta:<id>' | 'cartao:<id>'
  tipo?: TipoFiltroEstatistica;
  categoriasIds?: string[]; // máximo 3 categorias
}

export interface PontoMesEstatistica {
  mes: number; // 1..12
  mesReferencia: string; // AAAA-MM
  labelCurto: string; // jan..dez
  receitas: number;
  despesas: number;
  saldo: number;
  porCategoria: Record<string, number>;
}

export interface RankingCategoriaAno {
  categoriaId: string;
  nome: string;
  cor: string;
  classificacao: ClassificacaoGasto | null;
  totalAno: number;
  mediaMensal: number;
  percentualDoTotal: number;
}

export interface LimiteCategoriaStatus {
  categoriaId: string;
  nome: string;
  cor: string;
  classificacao: ClassificacaoGasto | null;
  limiteMensal: number;
  gastoAtual: number;
  restante: number;
  percentualUsado: number;
  status: 'ok' | 'alerta' | 'estourado';
}

export interface AvisoVencimento {
  id: string;
  tipo: 'fatura' | 'conta_prevista' | 'receita_prevista' | 'divida';
  titulo: string;
  dataVencimento: string; // AAAA-MM-DD
  valor: number; // centavos
  diasParaVencer: number; // < 0 vencido, 0 hoje, > 0 futuro
  urgencia: 'vencido' | 'hoje' | 'proximo';
  referenciaId: string; // cartaoId, lancamentoId ou dividaId
}

export interface ResultadoEstatisticasAnuais {
  ano: number;
  anosDisponiveis: number[];
  categoriasComparadas: Array<{ id: string; nome: string; cor: string }>;
  meses: PontoMesEstatistica[];
  totaisAno: {
    receitas: number;
    despesas: number;
    saldo: number;
    mediaMensalReceitas: number;
    mediaMensalDespesas: number;
    mesesNoVermelho: number;
  };
  rankingCategorias: RankingCategoriaAno[];
}

const MESES_CURTOS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

function diasDiferenca(hojeIso: string, alvoIso: string): number {
  const a = Date.parse(`${hojeIso}T12:00:00Z`);
  const b = Date.parse(`${alvoIso}T12:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/**
 * Calcula estatísticas anuais mês a mês com filtros de ano, origem (conta/cartão),
 * tipo de lançamento e comparação simultânea de até 3 categorias.
 */
export interface TickEscalaGrafico {
  fator: number;
  valor: number;
  label: string;
}

export interface EscalaGraficoMensal {
  tetoCentavos: number;
  ticks: TickEscalaGrafico[];
}

export function formatarValorCurtoGrafico(centavos: number): string {
  if (centavos === 0) return 'R$ 0';
  const abs = Math.abs(centavos);
  const sinal = centavos < 0 ? '-' : '';
  if (abs >= 100_000) {
    const k = (abs / 100_000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${sinal}R$ ${k}k`;
  }
  return `${sinal}R$ ${Math.round(abs / 100)}`;
}

/**
 * Calcula teto arredondado e 5 marcas do eixo Y para o gráfico de evolução mensal.
 */
export function calcularEscalaGraficoMensal(
  meses: PontoMesEstatistica[]
): EscalaGraficoMensal {
  let maxBruto = 0;
  for (const m of meses) {
    if (m.receitas > maxBruto) maxBruto = m.receitas;
    if (m.despesas > maxBruto) maxBruto = m.despesas;
  }

  let tetoCentavos = 100_00; // R$ 100 mínimo
  if (maxBruto > 0) {
    const maxReais = maxBruto / 100;
    const pot = Math.pow(10, Math.floor(Math.log10(maxReais)));
    const degraus = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    const escolhido = degraus.find((d) => d * pot >= maxReais) ?? 10;
    tetoCentavos = Math.round(escolhido * pot * 100);
  }

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fator) => {
    const valor = Math.round(tetoCentavos * fator);
    return {
      fator,
      valor,
      label: formatarValorCurtoGrafico(valor),
    };
  });

  return { tetoCentavos, ticks };
}

export function calcularEstatisticasAnuais(params: {
  filtro: FiltroEstatisticasAnuais;
  lancamentos: LancamentoEnriquecido[];
  categorias: Categoria[];
  anoAtual: number;
}): ResultadoEstatisticasAnuais {
  const { filtro, lancamentos, categorias, anoAtual } = params;
  const ano = filtro.ano;
  const origem = filtro.origem ?? 'todas';
  const tipo = filtro.tipo ?? 'todos';
  const categoriasIds = (filtro.categoriasIds ?? []).slice(0, 3);
  const catsMap = new Map(categorias.map((c) => [c.id, c]));

  const anosSet = new Set<number>([anoAtual, ano]);
  for (const l of lancamentos) {
    const a = Number.parseInt(l.mesAtribuido.slice(0, 4), 10);
    if (Number.isFinite(a) && a >= 2000 && a <= 2100) {
      anosSet.add(a);
    }
  }
  const anosDisponiveis = Array.from(anosSet).sort((a, b) => b - a);

  const filtrados = lancamentos.filter((l) => {
    if (l.tipo === 'transferencia' || l.tipo === 'pagamento_fatura') return false;
    if (Number.parseInt(l.mesAtribuido.slice(0, 4), 10) !== ano) return false;

    if (origem.startsWith('conta:')) {
      const cid = origem.slice('conta:'.length);
      if (l.contaId !== cid) return false;
    } else if (origem.startsWith('cartao:')) {
      const ccid = origem.slice('cartao:'.length);
      if (l.cartaoId !== ccid) return false;
    }

    switch (tipo) {
      case 'despesas':
        return l.tipo === 'despesa' || l.tipo === 'estorno';
      case 'receitas':
        return l.tipo === 'receita';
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
      default:
        return true;
    }
  });

  const meses: PontoMesEstatistica[] = [];
  const somaCategoriaAno = new Map<string, number>();

  for (let m = 1; m <= 12; m++) {
    const mesReferencia = `${ano}-${pad2(m)}`;
    const porCategoria: Record<string, number> = {};
    for (const cid of categoriasIds) {
      porCategoria[cid] = 0;
    }

    let receitas = 0;
    let despesasBrutas = 0;
    let estornos = 0;

    for (const l of filtrados) {
      if (l.mesAtribuido !== mesReferencia) continue;
      if (l.tipo === 'receita') {
        receitas += l.valor;
        if (l.categoriaId) {
          const catLanc = catsMap.get(l.categoriaId);
          if (l.categoriaId in porCategoria) {
            porCategoria[l.categoriaId] += l.valor;
          }
          if (catLanc?.parentId && catLanc.parentId in porCategoria) {
            porCategoria[catLanc.parentId] += l.valor;
          }
        }
      } else if (l.tipo === 'despesa') {
        despesasBrutas += l.valor;
        if (l.categoriaId) {
          const catLanc = catsMap.get(l.categoriaId);
          somaCategoriaAno.set(
            l.categoriaId,
            (somaCategoriaAno.get(l.categoriaId) ?? 0) + l.valor
          );
          if (l.categoriaId in porCategoria) {
            porCategoria[l.categoriaId] += l.valor;
          }
          if (catLanc?.parentId && catLanc.parentId in porCategoria) {
            porCategoria[catLanc.parentId] += l.valor;
          }
        }
      } else if (l.tipo === 'estorno') {
        estornos += l.valor;
        if (l.categoriaId) {
          const catLanc = catsMap.get(l.categoriaId);
          somaCategoriaAno.set(
            l.categoriaId,
            (somaCategoriaAno.get(l.categoriaId) ?? 0) - l.valor
          );
          if (l.categoriaId in porCategoria) {
            porCategoria[l.categoriaId] = Math.max(
              0,
              porCategoria[l.categoriaId] - l.valor
            );
          }
          if (catLanc?.parentId && catLanc.parentId in porCategoria) {
            porCategoria[catLanc.parentId] = Math.max(
              0,
              porCategoria[catLanc.parentId] - l.valor
            );
          }
        }
      }
    }

    const despesas = Math.max(0, despesasBrutas - estornos);
    meses.push({
      mes: m,
      mesReferencia,
      labelCurto: MESES_CURTOS[m - 1],
      receitas,
      despesas,
      saldo: receitas - despesas,
      porCategoria,
    });
  }

  const totalReceitas = meses.reduce((a, m) => a + m.receitas, 0);
  const totalDespesas = meses.reduce((a, m) => a + m.despesas, 0);
  const mesesAtivos = Math.max(
    1,
    meses.filter((m) => m.receitas > 0 || m.despesas > 0).length
  );
  const mesesNoVermelho = meses.filter(
    (m) => m.despesas > 0 && m.receitas - m.despesas < 0
  ).length;

  const rankingCategorias: RankingCategoriaAno[] = [];
  for (const [cid, totalBruto] of somaCategoriaAno.entries()) {
    const totalAno = Math.max(0, totalBruto);
    if (totalAno <= 0) continue;
    const cat = catsMap.get(cid);
    if (!cat) continue;
    rankingCategorias.push({
      categoriaId: cid,
      nome: formatarRotaCategoria(cat, catsMap),
      cor: cat.cor,
      classificacao: cat.classificacao,
      totalAno,
      mediaMensal: Math.round(totalAno / mesesAtivos),
      percentualDoTotal:
        totalDespesas > 0 ? Math.round((totalAno / totalDespesas) * 1000) / 10 : 0,
    });
  }
  rankingCategorias.sort((a, b) => b.totalAno - a.totalAno);

  const categoriasComparadas = categoriasIds
    .map((id) => catsMap.get(id))
    .filter((c): c is Categoria => Boolean(c))
    .map((c) => ({ id: c.id, nome: formatarRotaCategoria(c, catsMap), cor: c.cor }));

  return {
    ano,
    anosDisponiveis,
    categoriasComparadas,
    meses,
    totaisAno: {
      receitas: totalReceitas,
      despesas: totalDespesas,
      saldo: totalReceitas - totalDespesas,
      mediaMensalReceitas: Math.round(totalReceitas / mesesAtivos),
      mediaMensalDespesas: Math.round(totalDespesas / mesesAtivos),
      mesesNoVermelho,
    },
    rankingCategorias,
  };
}

/**
 * Calcula o status de uso de todas as categorias com limite mensal definido no mês.
 */
export function calcularLimitesCategoriasMes(params: {
  mesReferencia: string;
  categorias: Categoria[];
  lancamentos: LancamentoEnriquecido[];
}): LimiteCategoriaStatus[] {
  const { mesReferencia, categorias, lancamentos } = params;
  const catsMap = new Map(categorias.map((c) => [c.id, c]));
  const gastoPorCat = new Map<string, number>();

  for (const l of lancamentos) {
    if (l.mesAtribuido !== mesReferencia || !l.categoriaId) continue;
    const cat = catsMap.get(l.categoriaId);
    const delta = l.tipo === 'despesa' ? l.valor : l.tipo === 'estorno' ? -l.valor : 0;
    if (delta === 0) continue;

    gastoPorCat.set(l.categoriaId, (gastoPorCat.get(l.categoriaId) ?? 0) + delta);
    if (cat?.parentId) {
      gastoPorCat.set(cat.parentId, (gastoPorCat.get(cat.parentId) ?? 0) + delta);
    }
  }

  return categorias
    .filter((c) => c.tipo === 'despesa' && c.limiteMensal !== null && c.limiteMensal > 0)
    .map((c) => {
      const limiteMensal = c.limiteMensal!;
      const gastoAtual = Math.max(0, gastoPorCat.get(c.id) ?? 0);
      const restante = limiteMensal - gastoAtual;
      const percentualUsado = Math.round((gastoAtual / limiteMensal) * 1000) / 10;
      const status: LimiteCategoriaStatus['status'] =
        gastoAtual > limiteMensal
          ? 'estourado'
          : percentualUsado >= 80
            ? 'alerta'
            : 'ok';

      return {
        categoriaId: c.id,
        nome: formatarRotaCategoria(c, catsMap),
        cor: c.cor,
        classificacao: c.classificacao,
        limiteMensal,
        gastoAtual,
        restante,
        percentualUsado,
        status,
      };
    })
    .sort((a, b) => b.percentualUsado - a.percentualUsado);
}

/**
 * Calcula avisos internos de vencimento (vencidos ou nos próximos `janelaDias` dias)
 * para faturas de cartão não pagas, despesas previstas em conta e parcelas de dívidas manuais.
 */
export function calcularAvisosVencimento(params: {
  hoje: string;
  cartoes: Cartao[];
  faturasComTotais: FaturaComTotais[];
  lancamentos: LancamentoEnriquecido[];
  dividas: Divida[];
  janelaDias?: number;
}): AvisoVencimento[] {
  const { hoje, cartoes, faturasComTotais, lancamentos, dividas, janelaDias = 7 } = params;
  const cartoesMap = new Map(cartoes.map((c) => [c.id, c.nome]));
  const avisos: AvisoVencimento[] = [];

  const classificar = (dias: number): AvisoVencimento['urgencia'] =>
    dias < 0 ? 'vencido' : dias === 0 ? 'hoje' : 'proximo';

  // 1. Faturas de cartão não pagas vencendo em até janelaDias ou vencidas
  for (const f of faturasComTotais) {
    if (f.restante <= 0) continue;
    const dias = diasDiferenca(hoje, f.vencimento);
    if (dias <= janelaDias) {
      avisos.push({
        id: `aviso-fatura-${f.id}`,
        tipo: 'fatura',
        titulo: `Fatura ${cartoesMap.get(f.cartaoId) ?? 'Cartão'} (${f.mesReferencia})`,
        dataVencimento: f.vencimento,
        valor: f.restante,
        diasParaVencer: dias,
        urgencia: classificar(dias),
        referenciaId: f.cartaoId,
      });
    }
  }

  // 2. Despesas e receitas previstas em conta vencendo em até janelaDias ou vencidas
  for (const l of lancamentos) {
    if (l.contaId === null || l.status !== 'previsto') continue;
    if (l.tipo !== 'despesa' && l.tipo !== 'receita') continue;
    const dias = diasDiferenca(hoje, l.data);
    if (dias <= janelaDias) {
      avisos.push({
        id: l.tipo === 'despesa' ? `aviso-lanc-${l.id}` : `aviso-rec-${l.id}`,
        tipo: l.tipo === 'despesa' ? 'conta_prevista' : 'receita_prevista',
        titulo: l.descricao,
        dataVencimento: l.data,
        valor: l.valor,
        diasParaVencer: dias,
        urgencia: classificar(dias),
        referenciaId: l.id,
      });
    }
  }

  // 3. Dívidas manuais com dia de vencimento próximo
  const anoHoje = Number.parseInt(hoje.slice(0, 4), 10);
  const mesHoje = Number.parseInt(hoje.slice(5, 7), 10);
  for (const d of dividas) {
    if (d.automatica || !d.diaVencimento || d.pagamentoMinimo <= 0) continue;
    const dataVenc = montarDataComDiaAjustado(anoHoje, mesHoje, d.diaVencimento);
    const dias = diasDiferenca(hoje, dataVenc);
    if (dias >= 0 && dias <= janelaDias) {
      avisos.push({
        id: `aviso-divida-${d.id}`,
        tipo: 'divida',
        titulo: `Parcela: ${d.nome}`,
        dataVencimento: dataVenc,
        valor: d.pagamentoMinimo,
        diasParaVencer: dias,
        urgencia: classificar(dias),
        referenciaId: d.id,
      });
    }
  }

  return avisos.sort((a, b) => a.diasParaVencer - b.diasParaVencer);
}

/**
 * Calcula fatias de gráfico de pizza por Categoria Raiz e Subcategorias (drill-down),
 * aceitando filtro por Ano ('AAAA') ou Mês específico ('AAAA-MM') e origem opcional.
 */
export function calcularPizzaCategorias(params: {
  periodo: string; // 'AAAA' ou 'AAAA-MM'
  origem?: string; // 'todas' | 'conta:<id>' | 'cartao:<id>'
  lancamentos: LancamentoEnriquecido[];
  categorias: Categoria[];
}): EstatisticasPizzaResultado {
  const { periodo, origem = 'todas', lancamentos, categorias } = params;
  const ehMes = /^\d{4}-\d{2}$/.test(periodo);
  const periodoLabel = ehMes ? formatarMesAnoBR(periodo) : `Ano de ${periodo}`;

  const catsMap = new Map(categorias.map((c) => [c.id, c]));
  const filhasPorPai = new Map<string, Categoria[]>();
  for (const c of categorias) {
    if (c.parentId) {
      const lista = filhasPorPai.get(c.parentId) ?? [];
      lista.push(c);
      filhasPorPai.set(c.parentId, lista);
    }
  }

  let totalReceitas = 0;
  const gastoDiretoPorCat = new Map<string, number>();
  let gastoSemCategoria = 0;

  for (const l of lancamentos) {
    if (l.tipo === 'transferencia' || l.tipo === 'pagamento_fatura') continue;
    if (ehMes) {
      if (l.mesAtribuido !== periodo) continue;
    } else if (!l.mesAtribuido.startsWith(`${periodo}-`)) {
      continue;
    }

    if (origem.startsWith('conta:')) {
      const cid = origem.slice('conta:'.length);
      if (l.contaId !== cid) continue;
    } else if (origem.startsWith('cartao:')) {
      const ccid = origem.slice('cartao:'.length);
      if (l.cartaoId !== ccid) continue;
    }

    if (l.tipo === 'receita') {
      totalReceitas += l.valor;
      continue;
    }

    const delta = l.tipo === 'despesa' ? l.valor : l.tipo === 'estorno' ? -l.valor : 0;
    if (delta === 0) continue;

    if (!l.categoriaId || !catsMap.has(l.categoriaId)) {
      gastoSemCategoria += delta;
    } else {
      gastoDiretoPorCat.set(
        l.categoriaId,
        (gastoDiretoPorCat.get(l.categoriaId) ?? 0) + delta
      );
    }
  }

  const paisDespesa = categorias.filter((c) => c.tipo === 'despesa' && c.parentId === null);
  const subcategoriasPorPai: Record<string, FatiaPizzaCategoria[]> = {};
  const fatiasBrutas: Array<{
    id: string;
    nome: string;
    cor: string;
    icone: string;
    valor: number;
    temSubcategorias: boolean;
  }> = [];

  for (const pai of paisDespesa) {
    const filhas = filhasPorPai.get(pai.id) ?? [];
    const gastoDiretoPai = Math.max(0, gastoDiretoPorCat.get(pai.id) ?? 0);
    const itensSub: Array<{ id: string; nome: string; cor: string; icone: string; valor: number }> =
      [];

    let somaFilhas = 0;
    for (const filha of filhas) {
      const valorFilha = Math.max(0, gastoDiretoPorCat.get(filha.id) ?? 0);
      if (valorFilha > 0) {
        somaFilhas += valorFilha;
        itensSub.push({
          id: filha.id,
          nome: filha.nome,
          cor: filha.cor,
          icone: filha.icone,
          valor: valorFilha,
        });
      }
    }

    const totalPai = gastoDiretoPai + somaFilhas;
    if (totalPai <= 0) continue;

    if (somaFilhas > 0 && gastoDiretoPai > 0) {
      itensSub.push({
        id: `${pai.id}:direto`,
        nome: `${pai.nome} (Geral)`,
        cor: pai.cor,
        icone: pai.icone,
        valor: gastoDiretoPai,
      });
    }

    itensSub.sort((a, b) => b.valor - a.valor);
    if (itensSub.length > 0) {
      subcategoriasPorPai[pai.id] = itensSub.map((sub) => ({
        ...sub,
        percentual: Math.round((sub.valor / totalPai) * 1000) / 10,
        temSubcategorias: false,
      }));
    }

    fatiasBrutas.push({
      id: pai.id,
      nome: pai.nome,
      cor: pai.cor,
      icone: pai.icone,
      valor: totalPai,
      temSubcategorias: itensSub.length > 0,
    });
  }

  const semCatLiquido = Math.max(0, gastoSemCategoria);
  if (semCatLiquido > 0) {
    fatiasBrutas.push({
      id: 'sem-categoria',
      nome: 'Sem categoria',
      cor: '#6B7680',
      icone: 'circle-dot',
      valor: semCatLiquido,
      temSubcategorias: false,
    });
  }

  fatiasBrutas.sort((a, b) => b.valor - a.valor);
  const totalDespesas = fatiasBrutas.reduce((acc, f) => acc + f.valor, 0);

  const fatiasRaiz: FatiaPizzaCategoria[] = fatiasBrutas.map((f) => ({
    ...f,
    percentual: totalDespesas > 0 ? Math.round((f.valor / totalDespesas) * 1000) / 10 : 0,
  }));

  return {
    periodo,
    periodoLabel,
    totalDespesas,
    totalReceitas,
    fatiasRaiz,
    subcategoriasPorPai,
  };
}

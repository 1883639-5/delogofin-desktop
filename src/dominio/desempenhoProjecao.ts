import type {
  Cartao,
  Categoria,
  Conta,
  FaturaComTotais,
  ItemProjecaoCompromisso,
  LancamentoEnriquecido,
  ProjecaoMesFuturo,
  Recorrencia,
  RelatorioDesempenhoMes,
  SaldoContaCalculado,
} from '@/compartilhado/tipos';
import type { Divida, MetaFinanceira } from '@/compartilhado/tiposConsultor';
import type { Consignado } from '@/compartilhado/tiposContracheque';
import {
  diferencaEmMeses,
  extrairPartesMes,
  formatarMesAnoBR,
  formatarMesCurtoBR,
  montarDataComDiaAjustado,
  pad2,
  somarMeses,
} from './datas';
import { formatarMoeda } from './dinheiro';
import { calcularJurosMensalCentavos } from './dividas';

export interface AporteMetaRegistro {
  id: string;
  metaId: string;
  valor: number;
  data: string;
}

export interface ResumoContrachequeSimples {
  competencia: string;
  dataRecebimento: string;
  brutoTotal: number;
  liquidoTotal: number;
  consignadosTotal: number;
}

function obterCategoriaRaiz(
  categoriaId: string | null,
  catsMap: ReadonlyMap<string, Categoria>
): Categoria | null {
  if (!categoriaId) return null;
  const cat = catsMap.get(categoriaId);
  if (!cat) return null;
  if (!cat.parentId) return cat;
  return catsMap.get(cat.parentId) ?? cat;
}

function calcularTotaisMesSimples(
  mesReferencia: string,
  lancamentos: LancamentoEnriquecido[]
): { receitas: number; despesas: number } {
  let receitas = 0;
  let despesasBrutas = 0;
  let estornos = 0;

  for (const l of lancamentos) {
    if (l.tipo === 'transferencia' || l.tipo === 'pagamento_fatura') continue;
    if (l.mesAtribuido !== mesReferencia) continue;

    if (l.tipo === 'receita') {
      receitas += l.valor;
    } else if (l.tipo === 'despesa') {
      despesasBrutas += l.valor;
    } else if (l.tipo === 'estorno') {
      estornos += l.valor;
    }
  }

  return {
    receitas,
    despesas: Math.max(0, despesasBrutas - estornos),
  };
}

/**
 * Calcula o relatório descritivo "Meu Desempenho" de um mês específico,
 * consolidando taxa de economia/estouro, juros pagos, aportes em metas,
 * amortização de dívidas/consignados, patrimônio líquido e score de saúde.
 */
export function calcularDesempenhoMensal(params: {
  mesReferencia: string;
  hoje: string;
  rendaReferenciaConfig: number;
  lancamentos: LancamentoEnriquecido[];
  categorias: Categoria[];
  contasComSaldo: Array<Conta & { saldo: SaldoContaCalculado }>;
  dividas: Divida[];
  metas: MetaFinanceira[];
  aportesMetas: AporteMetaRegistro[];
  contracheques: ResumoContrachequeSimples[];
}): RelatorioDesempenhoMes {
  const {
    mesReferencia,
    hoje,
    rendaReferenciaConfig,
    lancamentos,
    categorias,
    contasComSaldo,
    dividas,
    metas,
    aportesMetas,
    contracheques,
  } = params;

  const catsMap = new Map(categorias.map((c) => [c.id, c]));
  const ccMes = contracheques.find((c) => c.competencia === mesReferencia) ?? null;

  let rendaLancada = 0;
  let despesasBrutas = 0;
  let estornos = 0;
  let jurosLancados = 0;
  let amortizadoLancado = 0;
  let despesasFixasMes = 0;
  const gastoPorRaiz = new Map<string, number>();

  for (const l of lancamentos) {
    if (l.tipo === 'transferencia' || l.tipo === 'pagamento_fatura') continue;
    if (l.mesAtribuido !== mesReferencia) continue;

    if (l.tipo === 'receita') {
      rendaLancada += l.valor;
      continue;
    }

    const delta = l.tipo === 'despesa' ? l.valor : l.tipo === 'estorno' ? -l.valor : 0;
    if (l.tipo === 'despesa') {
      despesasBrutas += l.valor;
      if (l.recorrenciaId !== null) {
        despesasFixasMes += l.valor;
      }
      if (l.categoriaId === 'sub-consignado-amortizacao') {
        amortizadoLancado += l.valor;
      }
    } else if (l.tipo === 'estorno') {
      estornos += l.valor;
    }

    const raiz = obterCategoriaRaiz(l.categoriaId, catsMap);
    if (raiz) {
      gastoPorRaiz.set(raiz.id, (gastoPorRaiz.get(raiz.id) ?? 0) + delta);
      if (raiz.id === 'cat-juros') {
        jurosLancados += delta;
      }
    }
  }

  const rendaTotal =
    rendaLancada > 0
      ? rendaLancada
      : ccMes
        ? ccMes.liquidoTotal
        : 0;
  const despesasTotal = Math.max(0, despesasBrutas - estornos);
  const saldoMes = rendaTotal - despesasTotal;

  const taxaEconomiaOuEstouroPct =
    rendaTotal > 0
      ? Math.round(((rendaTotal - despesasTotal) / rendaTotal) * 1000) / 10
      : despesasTotal > 0
        ? -100
        : 0;

  // Juros estimados de dívidas ativas no mês corrente/passado
  let jurosDividasEstimados = 0;
  if (mesReferencia <= hoje.slice(0, 7)) {
    for (const d of dividas) {
      if (d.createdAt.slice(0, 7) <= mesReferencia && d.saldo > 0 && d.jurosMensalBps > 0) {
        jurosDividasEstimados += calcularJurosMensalCentavos(d.saldo, d.jurosMensalBps);
      }
    }
  }
  const jurosPagosMes = Math.max(0, jurosLancados) + jurosDividasEstimados;

  const aportadoMetasMes = aportesMetas
    .filter((a) => a.data.slice(0, 7) === mesReferencia)
    .reduce((acc, a) => acc + a.valor, 0);

  const amortizadoDividasMes =
    amortizadoLancado + (ccMes ? ccMes.consignadosTotal : 0);

  const rendaBaseComprometimento =
    (ccMes ? ccMes.brutoTotal : 0) || rendaTotal || rendaReferenciaConfig;
  const comprometimentoFixoPct =
    rendaBaseComprometimento > 0
      ? Math.round(
          ((despesasFixasMes + (ccMes ? ccMes.consignadosTotal : 0)) /
            rendaBaseComprometimento) *
            1000
        ) / 10
      : 0;

  const saldoContas = contasComSaldo.reduce((acc, c) => acc + c.saldo.saldoConfirmado, 0);
  const saldoMetas = metas.reduce((acc, m) => acc + m.valorAtual, 0);
  const saldoDividas = dividas.reduce((acc, d) => acc + d.saldo, 0);
  const patrimonioLiquidoAtual = saldoContas + saldoMetas - saldoDividas;

  // Sequência de meses seguidos no azul até mesReferencia
  let mesesSeguidosNoAzul = 0;
  for (let i = 0; i < 24; i++) {
    const m = somarMeses(mesReferencia, -i);
    const tot = calcularTotaisMesSimples(m, lancamentos);
    if (tot.receitas === 0 && tot.despesas === 0) {
      if (i === 0) break;
      continue;
    }
    if (tot.receitas >= tot.despesas && tot.receitas > 0) {
      mesesSeguidosNoAzul += 1;
    } else {
      break;
    }
  }

  // Top categorias raiz do mês
  const topCategorias: RelatorioDesempenhoMes['topCategorias'] = [];
  for (const [cid, bruto] of gastoPorRaiz.entries()) {
    const val = Math.max(0, bruto);
    if (val <= 0) continue;
    const cat = catsMap.get(cid);
    if (!cat) continue;
    topCategorias.push({
      id: cat.id,
      nome: cat.nome,
      cor: cat.cor,
      icone: cat.icone,
      valor: val,
      percentualRenda:
        rendaTotal > 0 ? Math.round((val / rendaTotal) * 1000) / 10 : 0,
    });
  }
  topCategorias.sort((a, b) => b.valor - a.valor);
  const top4Categorias = topCategorias.slice(0, 4);

  // Score de saúde financeira (0 a 100)
  let score = 50;
  if (rendaTotal > 0) {
    if (taxaEconomiaOuEstouroPct >= 20) score += 25;
    else if (taxaEconomiaOuEstouroPct >= 10) score += 18;
    else if (taxaEconomiaOuEstouroPct >= 0) score += 10;
    else if (taxaEconomiaOuEstouroPct >= -10) score -= 12;
    else score -= 25;
  } else if (despesasTotal > 0) {
    score -= 20;
  }

  if (comprometimentoFixoPct > 0 && comprometimentoFixoPct <= 50) score += 10;
  else if (comprometimentoFixoPct > 70) score -= 12;

  if (jurosPagosMes === 0 && (rendaTotal > 0 || despesasTotal > 0)) {
    score += 10;
  } else if (rendaTotal > 0 && jurosPagosMes > rendaTotal * 0.05) {
    score -= 15;
  } else if (jurosPagosMes > 0) {
    score -= 5;
  }

  if (aportadoMetasMes > 0 || amortizadoDividasMes > 0) score += 5;
  if (mesesSeguidosNoAzul >= 3) score += 5;
  if (patrimonioLiquidoAtual < 0) score -= 5;

  const scoreSaudeFinanceira = Math.max(0, Math.min(100, Math.round(score)));

  // Frases descritivas humanizadas ("Meu Desempenho")
  const mesNome = formatarMesAnoBR(mesReferencia);
  const frasesDescritivas: RelatorioDesempenhoMes['frasesDescritivas'] = [];

  if (rendaTotal > 0) {
    if (saldoMes >= 0) {
      const pctFmt = taxaEconomiaOuEstouroPct.toFixed(1).replace('.', ',');
      frasesDescritivas.push({
        tipo: taxaEconomiaOuEstouroPct >= 10 ? 'positivo' : 'info',
        texto: `Em ${mesNome}, você economizou ${pctFmt}% dos seus ganhos, fechando com sobra de ${formatarMoeda(saldoMes)}.`,
      });
    } else {
      const pctEstouro = Math.abs(taxaEconomiaOuEstouroPct).toFixed(1).replace('.', ',');
      frasesDescritivas.push({
        tipo: 'critico',
        texto: `Em ${mesNome}, você gastou ${pctEstouro}% a mais do que seus ganhos (estouro de ${formatarMoeda(Math.abs(saldoMes))}).`,
      });
    }
  } else if (despesasTotal > 0) {
    frasesDescritivas.push({
      tipo: 'alerta',
      texto: `Em ${mesNome}, você registrou ${formatarMoeda(despesasTotal)} em despesas, mas ainda não lançou receitas neste mês.`,
    });
  } else {
    frasesDescritivas.push({
      tipo: 'info',
      texto: `Ainda não há movimentações registradas em ${mesNome}.`,
    });
  }

  if (jurosPagosMes > 0) {
    const detalheJuros =
      jurosLancados > 0 && jurosDividasEstimados > 0
        ? ` (${formatarMoeda(Math.max(0, jurosLancados))} lançados + ${formatarMoeda(jurosDividasEstimados)} estimados de dívidas/consignados)`
        : '';
    frasesDescritivas.push({
      tipo: rendaTotal > 0 && jurosPagosMes > rendaTotal * 0.05 ? 'critico' : 'alerta',
      texto: `Você arcou com ${formatarMoeda(jurosPagosMes)} em juros e encargos${detalheJuros}.`,
    });
  } else if (despesasTotal > 0) {
    frasesDescritivas.push({
      tipo: 'positivo',
      texto: `Nenhum gasto com juros ou multas registrado em ${mesNome}.`,
    });
  }

  if (top4Categorias.length > 0) {
    const resumoTop = top4Categorias
      .slice(0, 3)
      .map((c) => `${c.nome} (${formatarMoeda(c.valor)})`)
      .join(', ');
    frasesDescritivas.push({
      tipo: 'info',
      texto: `Categorias com maiores gastos: ${resumoTop}.`,
    });
  }

  if (aportadoMetasMes > 0) {
    frasesDescritivas.push({
      tipo: 'positivo',
      texto: `Em ${mesNome}, você conseguiu colocar ${formatarMoeda(aportadoMetasMes)} nas suas metas financeiras!`,
    });
  }

  if (amortizadoDividasMes > 0) {
    frasesDescritivas.push({
      tipo: 'positivo',
      texto: `Foram destinados ${formatarMoeda(amortizadoDividasMes)} para quitar/abater consignados e dívidas neste mês.`,
    });
  }

  if (comprometimentoFixoPct > 60) {
    frasesDescritivas.push({
      tipo: 'alerta',
      texto: `Seus compromissos fixos e consignados consumiram ${comprometimentoFixoPct.toFixed(1).replace('.', ',')}% da renda (meta saudável: abaixo de 50%).`,
    });
  } else if (mesesSeguidosNoAzul >= 2) {
    frasesDescritivas.push({
      tipo: 'positivo',
      texto: `Consistência: você completou ${mesesSeguidosNoAzul} meses seguidos gastando menos do que ganha!`,
    });
  }

  return {
    mesReferencia,
    rendaTotal,
    despesasTotal,
    saldoMes,
    taxaEconomiaOuEstouroPct,
    jurosPagosMes,
    aportadoMetasMes,
    amortizadoDividasMes,
    comprometimentoFixoPct,
    patrimonioLiquidoAtual,
    scoreSaudeFinanceira,
    mesesSeguidosNoAzul,
    topCategorias: top4Categorias,
    frasesDescritivas,
  };
}

/**
 * Gera o histórico mensal de desempenho para todos os meses ativos de um ano.
 */
export function calcularHistoricoDesempenhoAno(params: {
  ano: number;
  hoje: string;
  rendaReferenciaConfig: number;
  lancamentos: LancamentoEnriquecido[];
  categorias: Categoria[];
  contasComSaldo: Array<Conta & { saldo: SaldoContaCalculado }>;
  dividas: Divida[];
  metas: MetaFinanceira[];
  aportesMetas: AporteMetaRegistro[];
  contracheques: ResumoContrachequeSimples[];
}): RelatorioDesempenhoMes[] {
  const { ano, hoje, lancamentos, aportesMetas, contracheques } = params;
  const mesHoje = hoje.slice(0, 7);
  const relatorios: RelatorioDesempenhoMes[] = [];

  for (let m = 1; m <= 12; m++) {
    const mesRef = `${ano}-${pad2(m)}`;
    const temLancamento = lancamentos.some(
      (l) =>
        l.mesAtribuido === mesRef &&
        l.tipo !== 'transferencia' &&
        l.tipo !== 'pagamento_fatura'
    );
    const temAporte = aportesMetas.some((a) => a.data.slice(0, 7) === mesRef);
    const temContracheque = contracheques.some((c) => c.competencia === mesRef);

    if (temLancamento || temAporte || temContracheque || mesRef === mesHoje) {
      relatorios.push(
        calcularDesempenhoMensal({
          ...params,
          mesReferencia: mesRef,
        })
      );
    }
  }

  return relatorios;
}

function recorrenciaCobreMes(rec: Recorrencia, mesAlvo: string): boolean {
  if (!rec.ativa) return false;
  const mesInicio = rec.inicio.slice(0, 7);
  if (mesAlvo < mesInicio) return false;
  if (rec.duracao === 'sempre') return true;
  const limite = Number.parseInt(rec.duracao, 10);
  const diff = diferencaEmMeses(mesInicio, mesAlvo);
  return diff >= 0 && diff < limite;
}

function classificarPrioridadeItem(params: {
  natureza: ItemProjecaoCompromisso['natureza'];
  categoriaId: string | null;
  catsMap: ReadonlyMap<string, Categoria>;
  jurosMensalBps?: number;
}): { prioridade: ItemProjecaoCompromisso['prioridade']; motivo: string } {
  const { natureza, categoriaId, catsMap, jurosMensalBps = 0 } = params;

  if (natureza === 'fatura_cartao') {
    return {
      prioridade: 'alta',
      motivo: 'Pagar integralmente para evitar juros rotativos do cartão.',
    };
  }

  if (natureza === 'consignado_divida') {
    if (jurosMensalBps >= 300) {
      return {
        prioridade: 'alta',
        motivo: `Juros elevados (${(jurosMensalBps / 100).toFixed(2).replace('.', ',')}% a.m.) — priorize para estancar encargos.`,
      };
    }
    return {
      prioridade: 'media',
      motivo: 'Manter parcela em dia para evitar multa e mora contratual.',
    };
  }

  const cat = categoriaId ? catsMap.get(categoriaId) : null;
  const raiz = obterCategoriaRaiz(categoriaId, catsMap);
  const idsAlta = new Set([
    'cat-moradia',
    'sub-condominio',
    'sub-conta-luz',
    'sub-financiamento-imob',
    'sub-internet',
    'cat-saude',
    'cat-mercado',
    'cat-educacao',
  ]);

  if (
    (categoriaId && idsAlta.has(categoriaId)) ||
    (raiz && idsAlta.has(raiz.id)) ||
    cat?.classificacao === 'essencial'
  ) {
    return {
      prioridade: 'alta',
      motivo: 'Despesa essencial (moradia, contas básicas, saúde ou alimentação).',
    };
  }

  if (cat?.classificacao === 'superfluo') {
    return {
      prioridade: 'baixa',
      motivo: 'Gasto supérfluo — pode ser adiado ou cortado se o mês apertar.',
    };
  }

  return {
    prioridade: 'media',
    motivo: 'Compromisso recorrente/ajustável do orçamento.',
  };
}

/**
 * Projeção determinística de 6 meses (100% local e gratuita, sem consumo de tokens Gemini).
 * Combina lançamentos já previstos/confirmados, repetição automática do último salário líquido
 * (Contracheque ou Renda de Referência), despesas/receitas fixas ativas, faturas futuras de cartão
 * e parcelas de dívidas/folga de consignados que se encerram no horizonte.
 */
export function calcularProjecaoSeisMeses(params: {
  mesBase: string;
  hoje: string;
  rendaReferenciaConfig: number;
  contasComSaldo: Array<Conta & { saldo: SaldoContaCalculado }>;
  cartoes: Cartao[];
  faturasComTotais: FaturaComTotais[];
  lancamentos: LancamentoEnriquecido[];
  recorrenciasAtivas: Recorrencia[];
  categorias: Categoria[];
  dividas: Divida[];
  consignadosAtivos?: Consignado[];
  ultimoContracheque?: ResumoContrachequeSimples | null;
}): ProjecaoMesFuturo[] {
  const {
    mesBase,
    hoje,
    rendaReferenciaConfig,
    contasComSaldo,
    cartoes,
    faturasComTotais,
    lancamentos,
    recorrenciasAtivas,
    categorias,
    dividas,
    consignadosAtivos = [],
    ultimoContracheque = null,
  } = params;

  const catsMap = new Map(categorias.map((c) => [c.id, c]));
  const cartoesMap = new Map(cartoes.map((c) => [c.id, c]));
  const mesHoje = hoje.slice(0, 7);

  // Saldo disponível hoje (todas as contas bancárias + Carteira física)
  let caixaAcumulado = contasComSaldo.reduce(
    (acc, c) => acc + c.saldo.saldoConfirmado,
    0
  );

  const valorSalarioBase =
    ultimoContracheque && ultimoContracheque.liquidoTotal > 0
      ? ultimoContracheque.liquidoTotal
      : rendaReferenciaConfig;

  const projecoes: ProjecaoMesFuturo[] = [];

  for (let offset = 0; offset < 6; offset++) {
    const mesAlvo = somarMeses(mesBase, offset);
    const { ano, mes } = extrairPartesMes(mesAlvo);

    const detalheEntradas: ProjecaoMesFuturo['detalheEntradas'] = [];
    let entradasConfirmadasMes = 0;
    let entradasPendentesMes = 0;

    // 1. Receitas já lançadas em conta neste mês
    const receitasContaMes = lancamentos.filter(
      (l) => l.contaId !== null && l.tipo === 'receita' && l.data.slice(0, 7) === mesAlvo
    );
    const recorrenciasComInstanciaNoMes = new Set<string>();
    for (const l of lancamentos) {
      if (l.recorrenciaId && l.mesAtribuido === mesAlvo) {
        recorrenciasComInstanciaNoMes.add(l.recorrenciaId);
      } else if (l.recorrenciaId && l.data.slice(0, 7) === mesAlvo) {
        recorrenciasComInstanciaNoMes.add(l.recorrenciaId);
      }
    }

    let jaTemSalarioNoMes = false;
    for (const r of receitasContaMes) {
      detalheEntradas.push({
        descricao: r.descricao,
        valor: r.valor,
        origem: 'lancamento',
      });
      if (r.status === 'confirmado') {
        entradasConfirmadasMes += r.valor;
      } else {
        entradasPendentesMes += r.valor;
      }

      const descNorm = r.descricao.toLowerCase();
      if (
        r.categoriaId === 'cat-salario' ||
        descNorm.includes('contracheque') ||
        descNorm.includes('salário') ||
        descNorm.includes('salario')
      ) {
        jaTemSalarioNoMes = true;
      }
    }

    // 2. Receitas recorrentes ativas ainda não materializadas em mesAlvo
    for (const rec of recorrenciasAtivas) {
      if (rec.tipo !== 'receita' || !rec.contaId) continue;
      if (recorrenciasComInstanciaNoMes.has(rec.id)) continue;
      if (!recorrenciaCobreMes(rec, mesAlvo)) continue;

      detalheEntradas.push({
        descricao: `${rec.descricao} (fixa)`,
        valor: rec.valor,
        origem: 'recorrencia',
      });
      entradasPendentesMes += rec.valor;

      const descNorm = rec.descricao.toLowerCase();
      if (
        rec.categoriaId === 'cat-salario' ||
        descNorm.includes('contracheque') ||
        descNorm.includes('salário') ||
        descNorm.includes('salario')
      ) {
        jaTemSalarioNoMes = true;
      }
    }

    // 3. Salário líquido projetado automático (quando mesAlvo >= mesHoje e não há salário lançado)
    if (!jaTemSalarioNoMes && valorSalarioBase > 0 && mesAlvo >= mesHoje) {
      const labelOrigem =
        ultimoContracheque && ultimoContracheque.liquidoTotal > 0
          ? `Salário líquido projetado (base ${formatarMesCurtoBR(ultimoContracheque.competencia)})`
          : 'Renda mensal de referência';
      detalheEntradas.push({
        descricao: labelOrigem,
        valor: valorSalarioBase,
        origem: 'salario_projetado',
      });
      entradasPendentesMes += valorSalarioBase;
    }

    // 4. Folga futura no contracheque quando um consignado termina antes deste mês!
    if (offset > 0 && ultimoContracheque) {
      for (const cons of consignadosAtivos) {
        if (
          cons.ativo &&
          cons.parcelasRestantes > 0 &&
          offset >= cons.parcelasRestantes
        ) {
          detalheEntradas.push({
            descricao: `Alívio no líquido: quitação de ${cons.nome}`,
            valor: cons.valorParcela,
            origem: 'salario_projetado',
          });
          entradasPendentesMes += cons.valorParcela;
        }
      }
    }

    const entradasPrevistas = entradasConfirmadasMes + entradasPendentesMes;

    // ==================== SAÍDAS E COMPROMISSOS ====================
    const prioridades: ItemProjecaoCompromisso[] = [];
    let fixasPrevistas = 0;
    let avulsasContaConfirmadas = 0;
    let saidasAindaNaoPagasMes = 0;

    // A) Despesas em conta já lançadas no mês (excluindo pagamento_fatura e transferência)
    const despesasContaMes = lancamentos.filter(
      (l) => l.contaId !== null && l.tipo === 'despesa' && l.data.slice(0, 7) === mesAlvo
    );

    for (const d of despesasContaMes) {
      if (d.status === 'confirmado') {
        if (d.recorrenciaId) {
          fixasPrevistas += d.valor;
        } else {
          avulsasContaConfirmadas += d.valor;
        }
      } else {
        fixasPrevistas += d.valor;
        saidasAindaNaoPagasMes += d.valor;
        const { prioridade, motivo } = classificarPrioridadeItem({
          natureza: d.recorrenciaId ? 'fixa' : 'previsto_avulso',
          categoriaId: d.categoriaId,
          catsMap,
        });
        prioridades.push({
          id: `lanc-${d.id}`,
          descricao: d.descricao,
          valor: d.valor,
          vencimento: d.data,
          natureza: d.recorrenciaId ? 'fixa' : 'previsto_avulso',
          prioridade,
          motivoPrioridade: motivo,
        });
      }
    }

    // B) Despesas fixas em conta ainda não materializadas em mesAlvo
    for (const rec of recorrenciasAtivas) {
      if (rec.tipo !== 'despesa' || !rec.contaId) continue;
      if (recorrenciasComInstanciaNoMes.has(rec.id)) continue;
      if (!recorrenciaCobreMes(rec, mesAlvo)) continue;

      const dataVenc = montarDataComDiaAjustado(ano, mes, rec.diaDoMes);
      fixasPrevistas += rec.valor;
      saidasAindaNaoPagasMes += rec.valor;
      const { prioridade, motivo } = classificarPrioridadeItem({
        natureza: 'fixa',
        categoriaId: rec.categoriaId,
        catsMap,
      });
      prioridades.push({
        id: `rec-${rec.id}-${mesAlvo}`,
        descricao: rec.descricao,
        valor: rec.valor,
        vencimento: dataVenc,
        natureza: 'fixa',
        prioridade,
        motivoPrioridade: motivo,
      });
    }

    // C) Faturas de cartão de crédito atribuídas a mesAlvo + recorrências de cartão não materializadas
    let faturasProjetadas = 0;
    const faturasMes = faturasComTotais.filter((f) => f.mesReferencia === mesAlvo);
    const extraRecCartaoPorCartao = new Map<string, number>();

    for (const rec of recorrenciasAtivas) {
      if (rec.tipo !== 'despesa' || !rec.cartaoId) continue;
      if (recorrenciasComInstanciaNoMes.has(rec.id)) continue;
      if (!recorrenciaCobreMes(rec, mesAlvo)) continue;
      extraRecCartaoPorCartao.set(
        rec.cartaoId,
        (extraRecCartaoPorCartao.get(rec.cartaoId) ?? 0) + rec.valor
      );
    }

    const cartoesProcessados = new Set<string>();
    for (const fat of faturasMes) {
      cartoesProcessados.add(fat.cartaoId);
      const extraRec = extraRecCartaoPorCartao.get(fat.cartaoId) ?? 0;
      const totalFatProjetado = fat.totalLiquido + extraRec;
      const restanteFatProjetado = fat.restante + extraRec;

      faturasProjetadas += totalFatProjetado;
      if (restanteFatProjetado > 0) {
        saidasAindaNaoPagasMes += restanteFatProjetado;
        const nomeCartao = cartoesMap.get(fat.cartaoId)?.nome ?? 'Cartão';
        const { prioridade, motivo } = classificarPrioridadeItem({
          natureza: 'fatura_cartao',
          categoriaId: null,
          catsMap,
        });
        prioridades.push({
          id: `fat-${fat.id}`,
          descricao: `Fatura ${nomeCartao} (${formatarMesCurtoBR(mesAlvo)})`,
          valor: restanteFatProjetado,
          vencimento: fat.vencimento,
          natureza: 'fatura_cartao',
          prioridade,
          motivoPrioridade: motivo,
        });
      }
    }

    for (const [cartaoId, valorExtra] of extraRecCartaoPorCartao.entries()) {
      if (cartoesProcessados.has(cartaoId) || valorExtra <= 0) continue;
      const cartao = cartoesMap.get(cartaoId);
      const vencimento = cartao
        ? montarDataComDiaAjustado(ano, mes, cartao.diaVencimento)
        : null;
      faturasProjetadas += valorExtra;
      saidasAindaNaoPagasMes += valorExtra;
      const { prioridade, motivo } = classificarPrioridadeItem({
        natureza: 'fatura_cartao',
        categoriaId: null,
        catsMap,
      });
      prioridades.push({
        id: `fat-rec-${cartaoId}-${mesAlvo}`,
        descricao: `Fatura projetada ${cartao?.nome ?? 'Cartão'} (assinaturas)`,
        valor: valorExtra,
        vencimento,
        natureza: 'fatura_cartao',
        prioridade,
        motivoPrioridade: motivo,
      });
    }

    // D) Dívidas manuais ativas (sem recorrência vinculada; consignados automáticos já saem na folha)
    let dividasConsignadosMes = 0;
    for (const div of dividas) {
      if (div.automatica || div.recorrenciaId || div.pagamentoMinimo <= 0 || div.saldo <= 0) {
        continue;
      }
      // Estima quantos meses restam da dívida manual se não houver juros explosivos
      const mesesEstimados = Math.ceil(div.saldo / div.pagamentoMinimo);
      if (offset >= mesesEstimados && div.jurosMensalBps < 300) {
        continue;
      }
      const parcela = Math.min(div.saldo, div.pagamentoMinimo);
      const venc = div.diaVencimento
        ? montarDataComDiaAjustado(ano, mes, div.diaVencimento)
        : null;

      dividasConsignadosMes += parcela;
      saidasAindaNaoPagasMes += parcela;

      const { prioridade, motivo } = classificarPrioridadeItem({
        natureza: 'consignado_divida',
        categoriaId: null,
        catsMap,
        jurosMensalBps: div.jurosMensalBps,
      });
      prioridades.push({
        id: `div-${div.id}-${mesAlvo}`,
        descricao: `Parcela/Mínimo: ${div.nome}`,
        valor: parcela,
        vencimento: venc,
        natureza: 'consignado_divida',
        prioridade,
        motivoPrioridade: motivo,
      });
    }

    // Ordenação de prioridades: alta -> media -> baixa, depois vencimento e valor
    const pesoPrio: Record<ItemProjecaoCompromisso['prioridade'], number> = {
      alta: 0,
      media: 1,
      baixa: 2,
    };
    prioridades.sort((a, b) => {
      if (pesoPrio[a.prioridade] !== pesoPrio[b.prioridade]) {
        return pesoPrio[a.prioridade] - pesoPrio[b.prioridade];
      }
      if (a.vencimento && b.vencimento && a.vencimento !== b.vencimento) {
        return a.vencimento.localeCompare(b.vencimento);
      }
      return b.valor - a.valor;
    });

    const saidasTotais =
      fixasPrevistas + avulsasContaConfirmadas + faturasProjetadas + dividasConsignadosMes;
    const saldoProjetadoMes = entradasPrevistas - saidasTotais;

    // Atualização do caixa acumulado ao final de mesAlvo
    if (mesAlvo === mesHoje) {
      caixaAcumulado = caixaAcumulado + entradasPendentesMes - saidasAindaNaoPagasMes;
    } else if (mesAlvo > mesHoje) {
      caixaAcumulado = caixaAcumulado + saldoProjetadoMes;
    }

    const statusMes: ProjecaoMesFuturo['statusMes'] =
      saldoProjetadoMes < 0 || caixaAcumulado < 0
        ? 'falta'
        : entradasPrevistas > 0 && saldoProjetadoMes < entradasPrevistas * 0.1
          ? 'apertado'
          : 'sobra';

    const nomeMes = formatarMesAnoBR(mesAlvo);
    const topPrioNomes = prioridades
      .filter((p) => p.prioridade === 'alta')
      .slice(0, 2)
      .map((p) => p.descricao);
    const trechoPrioridade =
      topPrioNomes.length > 0
        ? ` Priorize pagar primeiro: ${topPrioNomes.join(' e ')}.`
        : '';

    let resumoTexto: string;
    if (statusMes === 'sobra') {
      resumoTexto = `Para ${nomeMes}, a previsão é positiva: entradas de ${formatarMoeda(entradasPrevistas)} frente a ${formatarMoeda(saidasTotais)} em compromissos, deixando uma sobra prevista de ${formatarMoeda(saldoProjetadoMes)} (caixa projetado: ${formatarMoeda(caixaAcumulado)}).${trechoPrioridade}`;
    } else if (statusMes === 'apertado') {
      resumoTexto = `Atenção em ${nomeMes}: o orçamento fecha no limite, com margem curta de ${formatarMoeda(saldoProjetadoMes)} sobre ${formatarMoeda(entradasPrevistas)} de entradas. Evite novas parcelas neste mês.${trechoPrioridade}`;
    } else {
      const falta = Math.abs(Math.min(saldoProjetadoMes, caixaAcumulado));
      resumoTexto = `Alerta em ${nomeMes}: os compromissos previstos (${formatarMoeda(saidasTotais)}) superam as entradas (${formatarMoeda(entradasPrevistas)}), gerando necessidade de ${formatarMoeda(falta)}. Revise gastos ajustáveis ou antecipe reserva.${trechoPrioridade}`;
    }

    projecoes.push({
      mesReferencia: mesAlvo,
      entradasPrevistas,
      detalheEntradas,
      fixasPrevistas: fixasPrevistas + avulsasContaConfirmadas,
      faturasProjetadas,
      dividasConsignadosMes,
      saidasTotais,
      saldoProjetadoMes,
      saldoAcumuladoCaixa: caixaAcumulado,
      statusMes,
      resumoTexto,
      prioridades,
    });
  }

  return projecoes;
}

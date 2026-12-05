import type {
  Cartao,
  Categoria,
  Conta,
  FaturaComTotais,
  LancamentoEnriquecido,
  SaldoContaCalculado,
  TermometroMes,
} from '@/compartilhado/tipos';
import type {
  AlertaFinanceiro,
  AssinaturaDetectada,
  CompromissoMes,
  CorteSugeridoMaterializado,
  DiagnosticoConsultorMaterializado,
  Divida,
  GastoCategoriaResumo,
  ItemAlocacaoAdiado,
  ItemAlocacaoPagamento,
  MetaFinanceira,
  PlanoAlocacaoMaterializado,
  SnapshotConsultor,
} from '@/compartilhado/tiposConsultor';
import { somarMeses } from './datas';
import { formatarMoeda } from './dinheiro';
import {
  calcularJurosMensalCentavos,
  JUROS_PADRAO_ROTATIVO_BPS,
  simularEconomiaJurosAvalanche,
} from './dividas';
import { calcularTermometro } from './termometro';

export interface EntradaSnapshotConsultor {
  mesReferencia: string;
  hoje: string;
  contasComSaldo: Array<Conta & { saldo: SaldoContaCalculado }>;
  cartoes: Cartao[];
  faturasComTotais: FaturaComTotais[];
  categorias: Categoria[];
  lancamentosEnriquecidos: LancamentoEnriquecido[];
  dividas: Divida[];
  metas: MetaFinanceira[];
}

/**
 * Monta o resumo numérico completo para o Consultor de IA.
 * Regra de ouro: NUNCA envia extrato bruto nem descrições irrelevantes — apenas
 * agregados, médias de 3 e 6 meses, assinaturas, parcelas futuras, compromissos e dívidas.
 */
export function montarSnapshotConsultor(
  entrada: EntradaSnapshotConsultor
): SnapshotConsultor {
  const {
    mesReferencia,
    hoje,
    contasComSaldo,
    faturasComTotais,
    categorias,
    lancamentosEnriquecidos,
    dividas,
    metas,
  } = entrada;

  const calcularTermometroParaMes = (mes: string): TermometroMes => {
    const lancsConta = lancamentosEnriquecidos.filter(
      (l) => l.contaId !== null && l.data.slice(0, 7) === mes
    );
    const faturasMes = faturasComTotais.filter((f) => f.mesReferencia === mes);
    return calcularTermometro({
      mesReferencia: mes,
      lancamentosDoMesConta: lancsConta,
      faturasDoMes: faturasMes,
    });
  };

  const termometro = calcularTermometroParaMes(mesReferencia);

  // Quantos dos últimos 6 meses fecharam no vermelho (com renda ou gasto registrado)
  let mesesNoVermelhoUltimos6 = 0;
  for (let i = 0; i < 6; i++) {
    const m = somarMeses(mesReferencia, -i);
    const t = i === 0 ? termometro : calcularTermometroParaMes(m);
    if (t.comprometido > 0 && t.noVermelho) {
      mesesNoVermelhoUltimos6 += 1;
    }
  }

  // Saldo disponível positivo nas contas
  const saldoDisponivelCaixa = contasComSaldo.reduce(
    (acc, c) => acc + Math.max(0, c.saldo.saldoConfirmado),
    0
  );

  // Despesas líquidas (despesa - estorno) por mês e categoria nos últimos 6 meses
  const despesasDoMes = lancamentosEnriquecidos.filter(
    (l) =>
      l.mesAtribuido === mesReferencia &&
      (l.tipo === 'despesa' || l.tipo === 'estorno')
  );

  const gastosPorClassificacao = {
    essencial: 0,
    ajustavel: 0,
    superfluo: 0,
    semCategoria: 0,
  };

  const mapaCategorias = new Map(categorias.map((c) => [c.id, c]));
  const somaMesPorCat = new Map<string, number>();

  for (const l of despesasDoMes) {
    const delta = l.tipo === 'estorno' ? -l.valor : l.valor;
    const cls = l.classificacao ?? (l.categoriaId ? mapaCategorias.get(l.categoriaId)?.classificacao ?? null : null);
    if (cls === 'essencial') gastosPorClassificacao.essencial += delta;
    else if (cls === 'ajustavel') gastosPorClassificacao.ajustavel += delta;
    else if (cls === 'superfluo') gastosPorClassificacao.superfluo += delta;
    else gastosPorClassificacao.semCategoria += delta;

    if (l.categoriaId) {
      somaMesPorCat.set(l.categoriaId, (somaMesPorCat.get(l.categoriaId) ?? 0) + delta);
    }
  }

  // Médias de 3 e 6 meses anteriores (mes-1 .. mes-6)
  const mesesAnt3 = [1, 2, 3].map((k) => somarMeses(mesReferencia, -k));
  const mesesAnt6 = [1, 2, 3, 4, 5, 6].map((k) => somarMeses(mesReferencia, -k));
  const setAnt3 = new Set(mesesAnt3);
  const setAnt6 = new Set(mesesAnt6);

  const soma3PorCat = new Map<string, number>();
  const soma6PorCat = new Map<string, number>();
  const mesesAtivos3 = new Set<string>();
  const mesesAtivos6 = new Set<string>();

  for (const l of lancamentosEnriquecidos) {
    if (l.tipo !== 'despesa' && l.tipo !== 'estorno') continue;
    if (!l.categoriaId) continue;
    const delta = l.tipo === 'estorno' ? -l.valor : l.valor;
    if (setAnt3.has(l.mesAtribuido)) {
      soma3PorCat.set(l.categoriaId, (soma3PorCat.get(l.categoriaId) ?? 0) + delta);
      mesesAtivos3.add(l.mesAtribuido);
    }
    if (setAnt6.has(l.mesAtribuido)) {
      soma6PorCat.set(l.categoriaId, (soma6PorCat.get(l.categoriaId) ?? 0) + delta);
      mesesAtivos6.add(l.mesAtribuido);
    }
  }

  const div3 = Math.max(1, mesesAtivos3.size);
  const div6 = Math.max(1, mesesAtivos6.size);

  const gastosPorCategoria: GastoCategoriaResumo[] = [];
  for (const cat of categorias) {
    if (cat.tipo !== 'despesa') continue;
    const totalMes = Math.max(0, somaMesPorCat.get(cat.id) ?? 0);
    const media3Meses = Math.max(0, Math.round((soma3PorCat.get(cat.id) ?? 0) / div3));
    const media6Meses = Math.max(0, Math.round((soma6PorCat.get(cat.id) ?? 0) / div6));
    if (totalMes === 0 && media3Meses === 0 && media6Meses === 0) continue;

    const variacaoPctVsMedia3 =
      media3Meses > 0 ? Math.round(((totalMes - media3Meses) / media3Meses) * 100) : 0;

    gastosPorCategoria.push({
      categoriaId: cat.id,
      nome: cat.nome,
      classificacao: cat.classificacao,
      totalMes,
      media3Meses,
      media6Meses,
      limiteMensal: cat.limiteMensal,
      variacaoPctVsMedia3,
    });
  }
  gastosPorCategoria.sort((a, b) => b.totalMes - a.totalMes);

  // Assinaturas detectadas (categoria Assinaturas ou despesas recorrentes ajustáveis/supérfluas)
  const assinaturasMap = new Map<string, AssinaturaDetectada>();
  for (const l of despesasDoMes) {
    if (l.tipo !== 'despesa') continue;
    const ehAssinatura =
      l.categoriaId === 'cat-assinaturas' ||
      (l.recorrenciaId !== null && l.classificacao !== 'essencial');
    if (!ehAssinatura) continue;
    const chave = l.recorrenciaId ?? l.id;
    if (!assinaturasMap.has(chave)) {
      assinaturasMap.set(chave, {
        id: l.id,
        descricao: l.descricao,
        valorMensal: l.valor,
        custoAnual: l.valor * 12,
        categoriaNome: l.categoriaNome,
      });
    }
  }
  const assinaturas = Array.from(assinaturasMap.values()).sort(
    (a, b) => b.valorMensal - a.valorMensal
  );

  // Compras pequenas discricionárias (<= R$ 80,00 em ajustável ou supérfluo)
  const pequenas = despesasDoMes.filter(
    (l) =>
      l.tipo === 'despesa' &&
      l.valor <= 8000 &&
      (l.classificacao === 'superfluo' || l.classificacao === 'ajustavel')
  );
  const comprasPequenas = {
    quantidade: pequenas.length,
    totalCentavos: pequenas.reduce((acc, l) => acc + l.valor, 0),
  };

  // Parcelas novas (parcela 1/N) contratadas enquanto o mês está no vermelho
  const parcelasNovas = despesasDoMes.filter(
    (l) => l.tipo === 'despesa' && l.parcelaNumero === 1 && (l.parcelaTotal ?? 0) >= 2
  );
  const parcelasNovasNoVermelho = {
    quantidade: termometro.noVermelho ? parcelasNovas.length : 0,
    totalMensalCentavos: termometro.noVermelho
      ? parcelasNovas.reduce((acc, l) => acc + l.valor, 0)
      : 0,
  };

  // Próximas 3 faturas comprometidas
  const proximasFaturas3Meses = [1, 2, 3].map((offset) => {
    const m = somarMeses(mesReferencia, offset);
    const totalCentavos = faturasComTotais
      .filter((f) => f.mesReferencia === m)
      .reduce((acc, f) => acc + f.totalLiquido, 0);
    return { mesReferencia: m, totalCentavos };
  });

  // Compromissos pendentes do mês (usados no Plano de Alocação "Recebi R$ X")
  const compromissosPendentes: CompromissoMes[] = [];
  const cartoesMap = new Map(entrada.cartoes.map((c) => [c.id, c.nome]));

  // 1) Faturas com saldo restante vencendo no mês (ou vencidas)
  for (const f of faturasComTotais) {
    if (f.restante <= 0) continue;
    if (f.mesReferencia <= mesReferencia) {
      compromissosPendentes.push({
        id: `comp-fatura-${f.id}`,
        titulo: `Fatura ${cartoesMap.get(f.cartaoId) ?? 'Cartão'} (${f.mesReferencia})`,
        valor: f.restante,
        tipo: 'fatura',
        vencimento: f.vencimento,
        jurosAtrasoMensalBps: JUROS_PADRAO_ROTATIVO_BPS,
        jaPago: false,
      });
    }
  }

  // 2) Despesas previstas em conta no mês ainda não pagas
  for (const l of lancamentosEnriquecidos) {
    if (
      l.contaId !== null &&
      l.tipo === 'despesa' &&
      l.status === 'previsto' &&
      l.data.slice(0, 7) === mesReferencia
    ) {
      const ehEssencial = l.classificacao === 'essencial' || l.recorrenciaId !== null;
      compromissosPendentes.push({
        id: `comp-lanc-${l.id}`,
        titulo: l.descricao,
        valor: l.valor,
        tipo: ehEssencial ? 'essencial' : 'variavel',
        vencimento: l.data,
        jurosAtrasoMensalBps: ehEssencial ? 200 : 0, // multa/juros típicos de conta de consumo ~2%
        jaPago: false,
      });
    }
  }

  // 3) Pagamentos mínimos de dívidas manuais (rotativo já está representado nas faturas acima)
  for (const d of dividas) {
    if (d.automatica && d.tipo === 'rotativo') continue;
    if (d.saldo <= 0) continue;
    const valorCompromisso = d.pagamentoMinimo > 0 ? d.pagamentoMinimo : d.saldo;
    compromissosPendentes.push({
      id: `comp-divida-${d.id}`,
      titulo: d.pagamentoMinimo > 0 ? `Mínimo/parcela: ${d.nome}` : `Quitar: ${d.nome}`,
      valor: valorCompromisso,
      tipo: 'divida',
      vencimento: d.diaVencimento
        ? `${mesReferencia}-${String(Math.min(d.diaVencimento, 28)).padStart(2, '0')}`
        : null,
      jurosAtrasoMensalBps: d.jurosMensalBps,
      jaPago: false,
    });
  }

  // Alertas determinísticos (100% calculados pelo código)
  const alertas: AlertaFinanceiro[] = [];

  if (termometro.noVermelho) {
    alertas.push({
      id: 'alerta-vermelho',
      severidade: 'critico',
      titulo: `Mês fechando no vermelho em ${formatarMoeda(Math.abs(termometro.sobra))}`,
      detalhe:
        mesesNoVermelhoUltimos6 > 1
          ? `Já são ${mesesNoVermelhoUltimos6} meses no vermelho nos últimos 6 meses. Cortar gastos supérfluos é urgente.`
          : 'Seu comprometido superou a renda prevista deste mês.',
      valorImpactoCentavos: Math.abs(termometro.sobra),
    });
  }

  const totalDividasCentavos = dividas.reduce((acc, d) => acc + d.saldo, 0);
  const jurosMensaisDividasCentavos = dividas.reduce(
    (acc, d) => acc + d.jurosMensaisEstimados,
    0
  );

  if (jurosMensaisDividasCentavos > 0) {
    alertas.push({
      id: 'alerta-juros',
      severidade: 'critico',
      titulo: `Você está queimando ${formatarMoeda(jurosMensaisDividasCentavos)}/mês só em juros`,
      detalhe: `Dívida prioritária: ${dividas[0].nome} (${(dividas[0].jurosMensalBps / 100).toFixed(2).replace('.', ',')}% ao mês).`,
      valorImpactoCentavos: jurosMensaisDividasCentavos,
    });
  }

  for (const cat of gastosPorCategoria) {
    if (cat.media3Meses > 0 && cat.variacaoPctVsMedia3 >= 25 && cat.totalMes >= 10000) {
      alertas.push({
        id: `alerta-cat-${cat.categoriaId}`,
        severidade: 'alerta',
        titulo: `${cat.nome} está ${cat.variacaoPctVsMedia3}% acima da sua média`,
        detalhe: `Neste mês: ${formatarMoeda(cat.totalMes)} contra média de ${formatarMoeda(cat.media3Meses)} nos últimos 3 meses.`,
        valorImpactoCentavos: cat.totalMes - cat.media3Meses,
      });
    }
  }

  if (comprasPequenas.quantidade >= 6 && comprasPequenas.totalCentavos >= 15000) {
    alertas.push({
      id: 'alerta-pequenas',
      severidade: 'alerta',
      titulo: `${comprasPequenas.quantidade} compras pequenas somaram ${formatarMoeda(comprasPequenas.totalCentavos)}`,
      detalhe: 'Gastos pequenos frequentes em categorias supérfluas/ajustáveis corroem a sobra sem parecer.',
      valorImpactoCentavos: comprasPequenas.totalCentavos,
    });
  }

  if (parcelasNovasNoVermelho.quantidade > 0) {
    alertas.push({
      id: 'alerta-parcelas-vermelho',
      severidade: 'critico',
      titulo: `${parcelasNovasNoVermelho.quantidade} nova(s) compra(s) parcelada(s) com o mês no vermelho`,
      detalhe: `Comprometendo +${formatarMoeda(parcelasNovasNoVermelho.totalMensalCentavos)}/mês nas próximas faturas.`,
      valorImpactoCentavos: parcelasNovasNoVermelho.totalMensalCentavos,
    });
  }

  return {
    mesReferencia,
    hoje,
    termometro,
    saldoDisponivelCaixa,
    mesesNoVermelhoUltimos6,
    gastosPorClassificacao,
    gastosPorCategoria,
    assinaturas,
    comprasPequenas,
    parcelasNovasNoVermelho,
    proximasFaturas3Meses,
    dividas,
    totalDividasCentavos,
    jurosMensaisDividasCentavos,
    compromissosPendentes,
    metas,
    alertas,
  };
}

// ==================== MATERIALIZAÇÃO ANTI-ALUCINAÇÃO ====================

export interface SaidaBrutaDiagnosticoIa {
  vereditoCurto: string;
  diagnosticoDetalhado: string;
  alertasPrioritarios: string[];
  cortes: Array<{
    categoriaId: string;
    percentualReducao: number; // 5..100
    motivo: string;
  }>;
  ordemPagamentoDividas: Array<{
    dividaId: string;
    motivo: string;
  }>;
  acoesImediatas: string[];
}

/**
 * Converte a resposta estruturada do Gemini em um Diagnóstico 100% matematicamente verificado:
 * - Ignora qualquer categoriaId ou dividaId que não exista no snapshot;
 * - Calcula TODOS os valores de corte, novos limites, nova sobra e economia de juros em TypeScript.
 */
export function materializarDiagnosticoSeguro(params: {
  id: string;
  criadoEm: string;
  modelo: string;
  custoUsdCents: number;
  snapshot: SnapshotConsultor;
  bruto: SaidaBrutaDiagnosticoIa;
}): DiagnosticoConsultorMaterializado {
  const { id, criadoEm, modelo, custoUsdCents, snapshot, bruto } = params;

  const catsMap = new Map(snapshot.gastosPorCategoria.map((c) => [c.categoriaId, c]));
  const catsVistas = new Set<string>();
  const cortesSugeridos: CorteSugeridoMaterializado[] = [];

  for (const c of bruto.cortes) {
    const cat = catsMap.get(c.categoriaId);
    if (!cat || cat.totalMes <= 0 || catsVistas.has(cat.categoriaId)) continue;
    catsVistas.add(cat.categoriaId);

    const pct = Math.max(5, Math.min(100, Math.round(c.percentualReducao)));
    const valorCorteCentavos = Math.round((cat.totalMes * pct) / 100);
    const novoLimiteCentavos = Math.max(0, cat.totalMes - valorCorteCentavos);

    cortesSugeridos.push({
      id: `corte-${cat.categoriaId}`,
      categoriaId: cat.categoriaId,
      categoriaNome: cat.nome,
      classificacao: cat.classificacao,
      gastoAtualCentavos: cat.totalMes,
      percentualReducao: pct,
      valorCorteCentavos,
      novoLimiteCentavos,
      motivo: c.motivo,
    });
  }

  const totalCortesPotenciaisCentavos = cortesSugeridos.reduce(
    (acc, c) => acc + c.valorCorteCentavos,
    0
  );
  const sobraAtualCentavos = snapshot.termometro.sobra;
  const sobraAposCortesCentavos = sobraAtualCentavos + totalCortesPotenciaisCentavos;

  // Ordem de pagamento: sempre preserva a matemática Avalanche de todas as dívidas do snapshot
  const motivosPorDivida = new Map(bruto.ordemPagamentoDividas.map((d) => [d.dividaId, d.motivo]));
  const ordemPagamentoDividas = snapshot.dividas.map((d) => ({
    dividaId: d.id,
    nome: d.nome,
    saldo: d.saldo,
    jurosMensalBps: d.jurosMensalBps,
    jurosMensaisEstimados: d.jurosMensaisEstimados,
    motivo:
      motivosPorDivida.get(d.id) ??
      `Prioridade #${d.ordemPrioridade} pela taxa de ${(d.jurosMensalBps / 100).toFixed(2).replace('.', ',')}% ao mês.`,
  }));

  const extraParaSimulacao = Math.max(0, totalCortesPotenciaisCentavos);
  const simJuros = simularEconomiaJurosAvalanche(snapshot.dividas, extraParaSimulacao);

  return {
    id,
    mesReferencia: snapshot.mesReferencia,
    criadoEm,
    custoUsdCents,
    modelo,
    vereditoCurto: bruto.vereditoCurto,
    diagnosticoDetalhado: bruto.diagnosticoDetalhado,
    alertasPrioritarios: bruto.alertasPrioritarios,
    cortesSugeridos,
    totalCortesPotenciaisCentavos,
    sobraAtualCentavos,
    sobraAposCortesCentavos,
    ordemPagamentoDividas,
    economiaJuros12MesesCentavos: simJuros.economia12MesesCentavos,
    acoesImediatas: bruto.acoesImediatas,
  };
}

export interface SaidaBrutaAlocacaoIa {
  resumoEstrategia: string;
  pagarAgora: Array<{
    compromissoId: string;
    motivo: string;
  }>;
  deixarProximoMes: Array<{
    compromissoId: string;
    motivo: string;
  }>;
  cortarImediatamente: Array<{
    categoriaId: string;
    percentualReducao: number;
    motivo: string;
  }>;
  alertaRisco: string | null;
}

/**
 * Materializa o Plano de Alocação da Renda ("Recebi R$ X — o que pagar agora vs. próximo mês")
 * garantindo matematicamente que:
 * - Todo compromisso vem do snapshot real;
 * - O total alocado em `pagarAgora` NUNCA ultrapassa `valorRecebidoCentavos`;
 * - Qualquer compromisso que não coube no dinheiro recebido vai automaticamente para `deixarProximoMes`
 *   com o custo real de atraso calculado em centavos.
 */
export function materializarPlanoAlocacaoSeguro(params: {
  id: string;
  criadoEm: string;
  modelo: string;
  custoUsdCents: number;
  valorRecebidoCentavos: number;
  snapshot: SnapshotConsultor;
  bruto: SaidaBrutaAlocacaoIa;
}): PlanoAlocacaoMaterializado {
  const { id, criadoEm, modelo, custoUsdCents, valorRecebidoCentavos, snapshot, bruto } = params;

  const compMap = new Map(snapshot.compromissosPendentes.map((c) => [c.id, c]));
  const processados = new Set<string>();

  let caixaRestante = Math.max(0, valorRecebidoCentavos);
  const pagarAgora: ItemAlocacaoPagamento[] = [];
  const deixarProximoMes: ItemAlocacaoAdiado[] = [];

  // 1. Aloca na ordem priorizada pela IA sem jamais exceder o caixa recebido
  for (const p of bruto.pagarAgora) {
    const comp = compMap.get(p.compromissoId);
    if (!comp || processados.has(comp.id)) continue;
    processados.add(comp.id);

    if (caixaRestante <= 0) {
      deixarProximoMes.push({
        compromissoId: comp.id,
        titulo: comp.titulo,
        valorCentavos: comp.valor,
        jurosAtrasoMensalBps: comp.jurosAtrasoMensalBps,
        custoEstimadoAtrasoCentavos: calcularJurosMensalCentavos(
          comp.valor,
          comp.jurosAtrasoMensalBps
        ),
        motivo: `${p.motivo} (Sem caixa suficiente neste recebimento — precisa ser negociado ou adiado.)`,
      });
      continue;
    }

    const alocado = Math.min(caixaRestante, comp.valor);
    caixaRestante -= alocado;
    const parcial = alocado < comp.valor;

    pagarAgora.push({
      compromissoId: comp.id,
      titulo: comp.titulo,
      tipo: comp.tipo,
      valorTotalCentavos: comp.valor,
      valorAlocadoCentavos: alocado,
      pagamentoParcial: parcial,
      motivo: p.motivo,
    });

    if (parcial) {
      const falta = comp.valor - alocado;
      deixarProximoMes.push({
        compromissoId: `${comp.id}-restante`,
        titulo: `Saldo restante: ${comp.titulo}`,
        valorCentavos: falta,
        jurosAtrasoMensalBps: comp.jurosAtrasoMensalBps,
        custoEstimadoAtrasoCentavos: calcularJurosMensalCentavos(
          falta,
          comp.jurosAtrasoMensalBps
        ),
        motivo: 'Parcela restante que excedeu o dinheiro recebido agora.',
      });
    }
  }

  // 2. Itens explicitamente recomendados para adiar
  for (const a of bruto.deixarProximoMes) {
    const comp = compMap.get(a.compromissoId);
    if (!comp || processados.has(comp.id)) continue;
    processados.add(comp.id);

    deixarProximoMes.push({
      compromissoId: comp.id,
      titulo: comp.titulo,
      valorCentavos: comp.valor,
      jurosAtrasoMensalBps: comp.jurosAtrasoMensalBps,
      custoEstimadoAtrasoCentavos: calcularJurosMensalCentavos(
        comp.valor,
        comp.jurosAtrasoMensalBps
      ),
      motivo: a.motivo,
    });
  }

  // 3. Qualquer compromisso pendente que a IA omitiu entra com segurança no bloco correspondente
  for (const comp of snapshot.compromissosPendentes) {
    if (processados.has(comp.id)) continue;
    if (caixaRestante >= comp.valor) {
      caixaRestante -= comp.valor;
      pagarAgora.push({
        compromissoId: comp.id,
        titulo: comp.titulo,
        tipo: comp.tipo,
        valorTotalCentavos: comp.valor,
        valorAlocadoCentavos: comp.valor,
        pagamentoParcial: false,
        motivo: 'Coberto pelo saldo restante do recebimento.',
      });
    } else {
      deixarProximoMes.push({
        compromissoId: comp.id,
        titulo: comp.titulo,
        valorCentavos: comp.valor,
        jurosAtrasoMensalBps: comp.jurosAtrasoMensalBps,
        custoEstimadoAtrasoCentavos: calcularJurosMensalCentavos(
          comp.valor,
          comp.jurosAtrasoMensalBps
        ),
        motivo: 'Excede o valor recebido; renegocie ou deixe para a próxima entrada.',
      });
    }
  }

  // 4. Cortes imediatos validados contra o snapshot
  const catsMap = new Map(snapshot.gastosPorCategoria.map((c) => [c.categoriaId, c]));
  const cortesVistos = new Set<string>();
  const cortarImediatamente: CorteSugeridoMaterializado[] = [];

  for (const c of bruto.cortarImediatamente) {
    const cat = catsMap.get(c.categoriaId);
    if (!cat || cat.totalMes <= 0 || cortesVistos.has(cat.categoriaId)) continue;
    cortesVistos.add(cat.categoriaId);
    const pct = Math.max(5, Math.min(100, Math.round(c.percentualReducao)));
    const valorCorteCentavos = Math.round((cat.totalMes * pct) / 100);
    cortarImediatamente.push({
      id: `aloc-corte-${cat.categoriaId}`,
      categoriaId: cat.categoriaId,
      categoriaNome: cat.nome,
      classificacao: cat.classificacao,
      gastoAtualCentavos: cat.totalMes,
      percentualReducao: pct,
      valorCorteCentavos,
      novoLimiteCentavos: Math.max(0, cat.totalMes - valorCorteCentavos),
      motivo: c.motivo,
    });
  }

  const totalPagarAgoraCentavos = pagarAgora.reduce(
    (acc, item) => acc + item.valorAlocadoCentavos,
    0
  );
  const totalAdiadoCentavos = deixarProximoMes.reduce(
    (acc, item) => acc + item.valorCentavos,
    0
  );

  return {
    id,
    mesReferencia: snapshot.mesReferencia,
    criadoEm,
    custoUsdCents,
    modelo,
    valorRecebidoCentavos,
    resumoEstrategia: bruto.resumoEstrategia,
    pagarAgora,
    totalPagarAgoraCentavos,
    sobraEmCaixaCentavos: Math.max(0, valorRecebidoCentavos - totalPagarAgoraCentavos),
    cortarImediatamente,
    deixarProximoMes,
    totalAdiadoCentavos,
    alertaRisco: bruto.alertaRisco,
  };
}

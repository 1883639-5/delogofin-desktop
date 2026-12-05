import type {
  AnaliseContracheque,
  Consignado,
  ContrachequeDetalhe,
  InsightContracheque,
  NaturezaRubricaContracheque,
} from '@/compartilhado/tiposContracheque';
import { formatarMesCurtoBR, somarMeses } from './datas';
import { formatarMoeda, parsearCentavos } from './dinheiro';

export interface ConsignadoBruto {
  id: string;
  nome: string;
  instituicao: string;
  codigoRubrica: string | null;
  valorParcela: number;
  parcelaAtual: number;
  totalParcelas: number;
  jurosMensalBps: number;
  saldoDevedorManual: number | null;
  ultimaCompetencia: string | null;
  ativo: boolean;
  observacao: string | null;
  createdAt: string;
}

export interface RubricaContrachequeExtraida {
  codigo: string | null;
  descricao: string;
  natureza: NaturezaRubricaContracheque;
  valorCentavos: number;
  parcelaAtual: number | null;
  totalParcelas: number | null;
}

export interface ContrachequeExtraidoBruto {
  competencia: string | null;
  orgaoEmpregador: string | null;
  brutoCentavos: number | null;
  descontosCentavos: number | null;
  liquidoCentavos: number | null;
  itens: RubricaContrachequeExtraida[];
}

/**
 * Calcula o Valor Presente (VP) estimado para quitação antecipada de um consignado
 * com `parcelasRestantes` de `valorParcela` à taxa mensal `jurosMensalBps` (ex.: 180 = 1,80% a.m.).
 */
export function calcularValorPresenteConsignado(
  valorParcelaCentavos: number,
  parcelasRestantes: number,
  jurosMensalBps: number
): number {
  if (parcelasRestantes <= 0 || valorParcelaCentavos <= 0) return 0;
  if (jurosMensalBps <= 0) return valorParcelaCentavos * parcelasRestantes;

  const i = jurosMensalBps / 10_000;
  const fator = (1 - Math.pow(1 + i, -parcelasRestantes)) / i;
  return Math.max(0, Math.round(valorParcelaCentavos * fator));
}

export function enriquecerConsignado(
  raw: ConsignadoBruto,
  competenciaRef: string
): Consignado {
  const parcelasRestantes = raw.ativo
    ? Math.max(0, raw.totalParcelas - raw.parcelaAtual)
    : 0;
  const totalRestanteParcelas = parcelasRestantes * raw.valorParcela;

  const vp = calcularValorPresenteConsignado(
    raw.valorParcela,
    parcelasRestantes,
    raw.jurosMensalBps
  );

  const saldoQuitacaoEstimado =
    !raw.ativo || parcelasRestantes === 0
      ? 0
      : raw.saldoDevedorManual !== null && raw.saldoDevedorManual > 0
        ? raw.saldoDevedorManual
        : vp;

  const economiaQuitacaoEstimada = Math.max(
    0,
    totalRestanteParcelas - saldoQuitacaoEstimado
  );

  const baseMes = raw.ultimaCompetencia ?? competenciaRef;
  const mesTerminoPrevisto =
    raw.ativo && parcelasRestantes > 0 ? somarMeses(baseMes, parcelasRestantes) : null;

  return {
    id: raw.id,
    nome: raw.nome,
    instituicao: raw.instituicao,
    codigoRubrica: raw.codigoRubrica,
    valorParcela: raw.valorParcela,
    parcelaAtual: raw.parcelaAtual,
    totalParcelas: raw.totalParcelas,
    parcelasRestantes,
    totalRestanteParcelas,
    jurosMensalBps: raw.jurosMensalBps,
    saldoDevedorManual: raw.saldoDevedorManual,
    saldoQuitacaoEstimado,
    economiaQuitacaoEstimada,
    mesTerminoPrevisto,
    ultimaCompetencia: raw.ultimaCompetencia,
    ativo: raw.ativo,
    observacao: raw.observacao,
    createdAt: raw.createdAt,
  };
}

const MESES_NOME_PARA_NUM: Record<string, string> = {
  jan: '01',
  janeiro: '01',
  fev: '02',
  fevereiro: '02',
  mar: '03',
  marco: '03',
  março: '03',
  abr: '04',
  abril: '04',
  mai: '05',
  maio: '05',
  jun: '06',
  junho: '06',
  jul: '07',
  julho: '07',
  ago: '08',
  agosto: '08',
  set: '09',
  setembro: '09',
  out: '10',
  outubro: '10',
  nov: '11',
  novembro: '11',
  dez: '12',
  dezembro: '12',
};

export function detectarCompetenciaTexto(texto: string): string | null {
  const mNum = texto.match(
    /(?:compet[eê]ncia|refer[eê]ncia|m[eê]s\/ano|folha)\s*[:-]?\s*(0?[1-9]|1[0-2])\s*[/-]\s*(20\d{2})/i
  );
  if (mNum) {
    return `${mNum[2]}-${mNum[1].padStart(2, '0')}`;
  }

  const mNome = texto.match(
    /\b(janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\s*(?:\/|de|-|\s)\s*(20\d{2})\b/i
  );
  if (mNome) {
    const chave = mNome[1].toLowerCase();
    const num = MESES_NOME_PARA_NUM[chave];
    if (num) return `${mNome[2]}-${num}`;
  }
  return null;
}

export function classificarRubricaPorDescricao(
  descricao: string,
  dicaColuna?: 'provento' | 'desconto'
): NaturezaRubricaContracheque {
  const d = descricao
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  if (
    /\b(CONSIGNAD[OA]|CONSIG\b|EMPREST|AMORTIZ|CARTAO CONSIG|RMC\b|RCC\b|BANCO DO BRASIL|CAIXA ECONOMICA|CEF\b|BRADESCO|SANTANDER|ITAU|BANCO PAN|DAYCOVAL|BMG|SAFRA|BANRISUL|SICOOB|SICREDI|OLE CONSIG| C6 CONSIG)/.test(
      d
    ) &&
    dicaColuna !== 'provento'
  ) {
    return 'consignado';
  }

  if (
    /\b(IRRF|IMPOSTO DE RENDA|INSS|RPPS|PSS\b|PREVIDENCIA|IPREM|FUNPRESP|PENSAO ALIMENT|CONTRIBUICAO PREVID|SINDICATO|FUNDO DE SAUDE)/.test(
      d
    ) &&
    dicaColuna !== 'provento'
  ) {
    return 'desconto_oficial';
  }

  if (dicaColuna === 'desconto') {
    return 'outro_desconto';
  }

  if (
    /\b(DESCONTO|FALTAS|ATRASOS|VALE TRANSPORTE DESC|COPARTICIPACAO|PLANO DE SAUDE|ODONTO|ASSOC|MENSALIDADE)/.test(
      d
    )
  ) {
    return 'outro_desconto';
  }

  return 'provento';
}

export function ehAdicionalVariavel(descricao: string): boolean {
  const d = descricao
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return /\b(HORA EXTRA|ADICIONAL NOTURNO|FERIAS|13O|DECIMO TERCEIRO|GRATIFICACAO NATALINA|DIARIA|SUBSTITUICAO|RETROATIVO|ABONO|PLANTAO|BONUS|COMISSAO|EVENTUAL|AUXILIO)/.test(
    d
  );
}

export function detectarPrazoConsignado(texto: string): {
  parcelaAtual: number;
  totalParcelas: number;
} | null {
  const m = texto.match(/(?:PARC\.?\s*|PRAZO\s*|\b)(\d{1,3})\s*[/|]\s*(\d{2,3})\b/i);
  if (m) {
    const atual = Number.parseInt(m[1], 10);
    const total = Number.parseInt(m[2], 10);
    if (atual >= 1 && total >= 2 && total <= 240 && atual <= total) {
      return { parcelaAtual: atual, totalParcelas: total };
    }
  }
  return null;
}

/**
 * Parser determinístico local para contracheques/holerites brasileiros em texto.
 * Serve tanto para uso 100% offline quanto como fallback caso o Gemini não esteja configurado.
 */
export function parsearContrachequeTextoLocal(
  texto: string,
  competenciaPadrao: string
): ContrachequeExtraidoBruto {
  const competencia = detectarCompetenciaTexto(texto) ?? competenciaPadrao;
  const linhas = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4);

  let orgaoEmpregador: string | null = null;
  let brutoCentavos: number | null = null;
  let descontosCentavos: number | null = null;
  let liquidoCentavos: number | null = null;
  let secaoAtual: 'provento' | 'desconto' | undefined;

  const itens: RubricaContrachequeExtraida[] = [];

  for (const linha of linhas) {
    const upper = linha
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    if (!orgaoEmpregador) {
      const mOrg = linha.match(
        /^(?:[ÓO]rg[ãa]o|Empregador|Empresa|Prefeitura|Governo|Minist[ée]rio|Secretaria)\s*[:-]?\s*(.+)$/i
      );
      if (mOrg && mOrg[1].trim().length >= 3) {
        orgaoEmpregador = mOrg[1].trim().slice(0, 80);
      }
    }

    if (/^(RENDIMENTOS|PROVENTOS|VENCIMENTOS)\b/.test(upper) && !/\d,\d{2}/.test(upper)) {
      secaoAtual = 'provento';
      continue;
    }
    if (/^DESCONTOS\b/.test(upper) && !/\d,\d{2}/.test(upper)) {
      secaoAtual = 'desconto';
      continue;
    }

    // Totais de rodapé do contracheque
    if (/\b(TOTAL\s+(?:DE\s+)?(?:BRUTO|VENCIMENTOS|PROVENTOS|RENDIMENTOS)|SALARIO\s+BRUTO)\b/.test(upper)) {
      const vals = linha.match(/\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}/g);
      if (vals && vals.length > 0) {
        brutoCentavos = parsearCentavos(vals[vals.length - 1]);
      }
      continue;
    }
    if (/\b(TOTAL\s+(?:DE\s+)?DESCONTOS)\b/.test(upper)) {
      const vals = linha.match(/\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}/g);
      if (vals && vals.length > 0) {
        descontosCentavos = parsearCentavos(vals[vals.length - 1]);
      }
      continue;
    }
    if (/\b(VALOR\s+LIQUIDO|LIQUIDO\s+A\s+RECEBER|TOTAL\s+LIQUIDO|SALARIO\s+LIQUIDO)\b/.test(upper)) {
      const vals = linha.match(/\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}/g);
      if (vals && vals.length > 0) {
        liquidoCentavos = parsearCentavos(vals[vals.length - 1]);
      }
      continue;
    }

    // Ignorar linhas de base de cálculo (Base INSS, Base IRRF, FGTS do mês)
    if (/\b(BASE\s+DE\s+CALCULO|BASE\s+INSS|BASE\s+IRRF|BASE\s+FGTS|FGTS\s+DO\s+MES|MARGEM\s+CONSIGNAVEL)\b/.test(upper)) {
      continue;
    }

    // Detectar linha de rubrica: [código opcional] + descrição + [prazo opcional] + valor R$ X.XXX,XX
    const valoresNaLinha = Array.from(
      linha.matchAll(/(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/g)
    );
    if (valoresNaLinha.length === 0) continue;

    // Pega o último valor monetário da linha (ou penúltimo se último for 0,00 em tabelas Provento | Desconto)
    let valorEscolhido: number | null = null;
    let dicaColuna = secaoAtual;

    if (valoresNaLinha.length >= 2 && !secaoAtual) {
      const penultimo = parsearCentavos(valoresNaLinha[valoresNaLinha.length - 2][1]) ?? 0;
      const ultimo = parsearCentavos(valoresNaLinha[valoresNaLinha.length - 1][1]) ?? 0;
      if (penultimo > 0 && ultimo === 0) {
        valorEscolhido = penultimo;
        dicaColuna = 'provento';
      } else if (ultimo > 0 && penultimo === 0) {
        valorEscolhido = ultimo;
        dicaColuna = 'desconto';
      } else {
        valorEscolhido = ultimo > 0 ? ultimo : penultimo;
      }
    } else {
      valorEscolhido = parsearCentavos(valoresNaLinha[valoresNaLinha.length - 1][1]);
    }

    if (!valorEscolhido || valorEscolhido <= 0) continue;

    // Extrair descrição antes do primeiro valor monetário
    const idxPrimeiroValor = valoresNaLinha[0].index ?? linha.length;
    let cabeca = linha.slice(0, idxPrimeiroValor).trim();
    if (cabeca.length < 3) continue;

    let codigo: string | null = null;
    const mCod = cabeca.match(/^([0-9A-Z]{2,8})\s+[-–]?\s*(.+)$/i);
    if (mCod && /\d/.test(mCod[1]) && mCod[2].trim().length >= 3) {
      codigo = mCod[1].trim();
      cabeca = mCod[2].trim();
    }

    const prazo = detectarPrazoConsignado(linha);
    // Remove sufixo de prazo repetido da descrição para ficar limpa
    const descricaoLimpa = cabeca
      .replace(/\s+(?:PARC\.?\s*|PRAZO\s*)?\d{1,3}\s*[/|]\s*\d{2,3}\s*$/i, '')
      .replace(/\s+[PDC]\s*$/i, '')
      .trim();

    if (descricaoLimpa.length < 2) continue;

    const natureza = prazo
      ? classificarRubricaPorDescricao(descricaoLimpa, 'desconto') === 'desconto_oficial'
        ? 'desconto_oficial'
        : 'consignado'
      : classificarRubricaPorDescricao(descricaoLimpa, dicaColuna);

    itens.push({
      codigo,
      descricao: descricaoLimpa.slice(0, 110),
      natureza,
      valorCentavos: valorEscolhido,
      parcelaAtual: natureza === 'consignado' ? (prazo?.parcelaAtual ?? null) : null,
      totalParcelas: natureza === 'consignado' ? (prazo?.totalParcelas ?? null) : null,
    });
  }

  return {
    competencia,
    orgaoEmpregador,
    brutoCentavos,
    descontosCentavos,
    liquidoCentavos,
    itens,
  };
}

function normalizarChave(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Tenta encontrar automaticamente o contrato de consignado já cadastrado correspondente
 * a uma linha de desconto consignado do contracheque do mês.
 */
export function casarRubricaComConsignadoExistente(
  rubrica: {
    codigo: string | null;
    descricao: string;
    valorCentavos: number;
    totalParcelas: number | null;
  },
  consignadosAtivos: Consignado[]
): Consignado | null {
  if (consignadosAtivos.length === 0) return null;

  // 1. Código de rubrica exato + valor próximo (±5%)
  if (rubrica.codigo) {
    const codNorm = rubrica.codigo.trim().toLowerCase();
    const porCodigo = consignadosAtivos.find(
      (c) =>
        c.codigoRubrica?.trim().toLowerCase() === codNorm &&
        Math.abs(c.valorParcela - rubrica.valorCentavos) <= Math.max(200, c.valorParcela * 0.05)
    );
    if (porCodigo) return porCodigo;
  }

  // 2. Nome normalizado + mesmo valor de parcela (±3%) e total de parcelas compatível
  const descNorm = normalizarChave(rubrica.descricao);
  const candidatos = consignadosAtivos.filter((c) => {
    const valorCompativel =
      Math.abs(c.valorParcela - rubrica.valorCentavos) <= Math.max(150, c.valorParcela * 0.03);
    if (!valorCompativel) return false;
    if (rubrica.totalParcelas && c.totalParcelas !== rubrica.totalParcelas) return false;
    const nomeNorm = normalizarChave(c.nome);
    const instNorm = normalizarChave(c.instituicao);
    return (
      descNorm.includes(nomeNorm) ||
      nomeNorm.includes(descNorm) ||
      (instNorm.length >= 2 && descNorm.includes(instNorm))
    );
  });

  if (candidatos.length === 1) return candidatos[0];

  // 3. Mesmo valor exato de parcela + mesmo prazo total (se único)
  const porValorExato = consignadosAtivos.filter(
    (c) =>
      c.valorParcela === rubrica.valorCentavos &&
      (!rubrica.totalParcelas || c.totalParcelas === rubrica.totalParcelas)
  );
  if (porValorExato.length === 1) return porValorExato[0];

  return null;
}

export function extrairInstituicaoDeDescricao(descricao: string): string {
  const d = descricao.toUpperCase();
  if (/\b(CAIXA|CEF)\b/.test(d)) return 'Caixa';
  if (/\b(BANCO DO BRASIL|\bBB\b)/.test(d)) return 'Banco do Brasil';
  if (/BRADESCO/.test(d)) return 'Bradesco';
  if (/SANTANDER/.test(d)) return 'Santander';
  if (/ITA[UÚ]/.test(d)) return 'Itaú';
  if (/\bPAN\b/.test(d)) return 'Banco Pan';
  if (/DAYCOVAL/.test(d)) return 'Daycoval';
  if (/BMG/.test(d)) return 'BMG';
  if (/SAFRA/.test(d)) return 'Safra';
  if (/SICOOB/.test(d)) return 'Sicoob';
  if (/SICREDI/.test(d)) return 'Sicredi';
  if (/BANRISUL/.test(d)) return 'Banrisul';
  return '';
}

/**
 * Gera análise financeira completa do contracheque + plano de libertação dos consignados.
 */
export function gerarAnaliseContracheque(params: {
  competencia: string;
  contracheque: ContrachequeDetalhe | null;
  consignados: Consignado[];
}): AnaliseContracheque {
  const { competencia, contracheque, consignados } = params;
  const ativos = consignados.filter((c) => c.ativo && c.parcelasRestantes > 0);

  let brutoTotal = 0;
  let proventosBaseTotal = 0;
  let adicionaisVariaveisTotal = 0;
  let descontosOficiaisTotal = 0;
  let consignadosMesTotal = 0;
  let outrosDescontosTotal = 0;

  if (contracheque) {
    for (const item of contracheque.itens) {
      if (item.natureza === 'provento') {
        brutoTotal += item.valor;
        if (ehAdicionalVariavel(item.descricao)) {
          adicionaisVariaveisTotal += item.valor;
        } else {
          proventosBaseTotal += item.valor;
        }
      } else if (item.natureza === 'desconto_oficial') {
        descontosOficiaisTotal += item.valor;
      } else if (item.natureza === 'consignado') {
        consignadosMesTotal += item.valor;
      } else {
        outrosDescontosTotal += item.valor;
      }
    }
  } else {
    consignadosMesTotal = ativos.reduce((acc, c) => acc + c.valorParcela, 0);
  }

  const descontosTotal =
    descontosOficiaisTotal + consignadosMesTotal + outrosDescontosTotal;
  const liquidoTotal = Math.max(0, brutoTotal - descontosTotal);
  const percentualLiquidoSobreBruto =
    brutoTotal > 0 ? Math.round((liquidoTotal / brutoTotal) * 1000) / 10 : 0;

  // Base padrão de margem consignável no Brasil: Renda Bruta menos descontos compulsórios (INSS/RPPS + IRRF)
  const baseMargemConsignavel = Math.max(0, brutoTotal - descontosOficiaisTotal);
  const margemComprometidaPct =
    baseMargemConsignavel > 0
      ? Math.round((consignadosMesTotal / baseMargemConsignavel) * 1000) / 10
      : 0;

  const statusMargem: AnaliseContracheque['statusMargem'] =
    margemComprometidaPct > 30
      ? 'critica'
      : margemComprometidaPct > 20
        ? 'atencao'
        : 'saudavel';

  const somaParcelasConsignadosAtivos = ativos.reduce((a, c) => a + c.valorParcela, 0);
  const totalFaltaPagarParcelas = ativos.reduce((a, c) => a + c.totalRestanteParcelas, 0);
  const totalQuitacaoAntecipada = ativos.reduce((a, c) => a + c.saldoQuitacaoEstimado, 0);
  const economiaPotencialQuitacao = ativos.reduce(
    (a, c) => a + c.economiaQuitacaoEstimada,
    0
  );

  // Próximo consignado a terminar naturalmente (menor nº de parcelas restantes)
  const ordenadosPorFim = [...ativos].sort(
    (a, b) => a.parcelasRestantes - b.parcelasRestantes || b.valorParcela - a.valorParcela
  );
  const maisProximo = ordenadosPorFim[0] ?? null;

  // Melhor alvo para quitação antecipada (maior taxa de juros mensal; empate -> menor saldo de quitação para liberar parcela mais rápido!)
  const ordenadosPorPrioridade = [...ativos].sort(
    (a, b) =>
      b.jurosMensalBps - a.jurosMensalBps ||
      a.saldoQuitacaoEstimado - b.saldoQuitacaoEstimado
  );
  const alvoAmortizar = ordenadosPorPrioridade[0] ?? null;

  const insights: InsightContracheque[] = [];

  if (contracheque && brutoTotal > 0) {
    insights.push({
      id: 'retencao-liquida',
      tipo: percentualLiquidoSobreBruto < 60 ? 'critico' : percentualLiquidoSobreBruto < 72 ? 'atencao' : 'positivo',
      titulo: `Você recebe na conta ${percentualLiquidoSobreBruto.toFixed(1)}% do seu salário bruto`,
      detalhe: `Dos ${formatarMoeda(brutoTotal)} brutos, ${formatarMoeda(descontosOficiaisTotal)} vão para impostos/previdência obrigatórios, ${formatarMoeda(consignadosMesTotal)} para consignados e ${formatarMoeda(liquidoTotal)} entram líquidos na sua conta.`,
    });

    if (adicionaisVariaveisTotal > 0) {
      const pctVar = Math.round((adicionaisVariaveisTotal / brutoTotal) * 1000) / 10;
      insights.push({
        id: 'adicionais-variaveis',
        tipo: 'estrategia',
        titulo: `Adicionais e gratificações somaram ${formatarMoeda(adicionaisVariaveisTotal)} (${pctVar}% do bruto)`,
        detalhe: `Sua remuneração fixa base foi ${formatarMoeda(proventosBaseTotal)}. Evite comprometer adicionais variáveis com despesas fixas — direcione parte deles para amortizar consignados e antecipar sua liberdade financeira.`,
      });
    }
  }

  if (ativos.length > 0) {
    if (baseMargemConsignavel > 0) {
      insights.push({
        id: 'margem-consignada',
        tipo: statusMargem === 'critica' ? 'critico' : statusMargem === 'atencao' ? 'atencao' : 'positivo',
        titulo: `Margem consignável usada: ${margemComprometidaPct.toFixed(1)}% da renda líquida pós-impostos`,
        detalhe:
          statusMargem === 'critica'
            ? `Mais de 30% da sua base líquida está presa em folha (${formatarMoeda(consignadosMesTotal)}/mês). Não faça novos contratos nem refinanciamentos que alonguem o prazo.`
            : `Ao quitar todos os ${ativos.length} consignado(s), seu salário líquido mensal na conta da Caixa subirá +${formatarMoeda(somaParcelasConsignadosAtivos)} todos os meses!`,
      });
    }

    if (maisProximo) {
      insights.push({
        id: 'proximo-alivio',
        tipo: 'positivo',
        titulo: `Alívio mais próximo: "${maisProximo.nome}" (faltam ${maisProximo.parcelasRestantes} parcelas)`,
        detalhe: `Previsão de término em ${maisProximo.mesTerminoPrevisto ? formatarMesCurtoBR(maisProximo.mesTerminoPrevisto) : 'breve'}, liberando +${formatarMoeda(maisProximo.valorParcela)}/mês no seu contracheque.`,
      });
    }

    if (alvoAmortizar) {
      insights.push({
        id: 'alvo-quitacao',
        tipo: 'estrategia',
        titulo: `Alvo #1 para quitar antes: "${alvoAmortizar.nome}" (${(alvoAmortizar.jurosMensalBps / 100).toFixed(2)}% a.m.)`,
        detalhe: `Faltam ${formatarMoeda(alvoAmortizar.totalRestanteParcelas)} nas parcelas futuras, mas quitando antecipadamente (~${formatarMoeda(alvoAmortizar.saldoQuitacaoEstimado)}) você economiza cerca de ${formatarMoeda(alvoAmortizar.economiaQuitacaoEstimada)} em juros e destrava +${formatarMoeda(alvoAmortizar.valorParcela)}/mês.`,
      });
    }
  } else if (contracheque) {
    insights.push({
      id: 'sem-consignados',
      tipo: 'positivo',
      titulo: 'Zero consignados ativos descontando na sua folha!',
      detalhe: 'Seu salário líquido está livre de empréstimos em folha.',
    });
  }

  return {
    competencia,
    temContrachequeNoMes: Boolean(contracheque),
    brutoTotal,
    proventosBaseTotal,
    adicionaisVariaveisTotal,
    descontosOficiaisTotal,
    consignadosMesTotal,
    outrosDescontosTotal,
    descontosTotal,
    liquidoTotal,
    percentualLiquidoSobreBruto,
    baseMargemConsignavel,
    margemComprometidaPct,
    statusMargem,
    totalConsignadosAtivos: ativos.length,
    somaParcelasConsignadosAtivos,
    totalFaltaPagarParcelas,
    totalQuitacaoAntecipada,
    economiaPotencialQuitacao,
    proximoContratoAQuitar: maisProximo
      ? {
          id: maisProximo.id,
          nome: maisProximo.nome,
          parcelasRestantes: maisProximo.parcelasRestantes,
          mesTermino: maisProximo.mesTerminoPrevisto,
          valorLiberadoMensal: maisProximo.valorParcela,
        }
      : null,
    contratoPrioritarioAmortizar: alvoAmortizar
      ? {
          id: alvoAmortizar.id,
          nome: alvoAmortizar.nome,
          jurosMensalBps: alvoAmortizar.jurosMensalBps,
          saldoQuitacao: alvoAmortizar.saldoQuitacaoEstimado,
          economiaEstimada: alvoAmortizar.economiaQuitacaoEstimada,
          valorParcela: alvoAmortizar.valorParcela,
        }
      : null,
    insights,
  };
}

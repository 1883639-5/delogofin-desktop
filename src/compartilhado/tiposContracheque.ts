export type NaturezaRubricaContracheque =
  | 'provento'
  | 'desconto_oficial'
  | 'consignado'
  | 'outro_desconto';

export interface Consignado {
  id: string;
  nome: string;
  instituicao: string;
  codigoRubrica: string | null;
  valorParcela: number; // centavos
  parcelaAtual: number;
  totalParcelas: number;
  parcelasRestantes: number;
  totalRestanteParcelas: number; // centavos (soma das parcelas que faltam)
  jurosMensalBps: number; // ex.: 180 = 1,80% a.m.
  saldoDevedorManual: number | null; // centavos, se informado pelo usuário
  saldoQuitacaoEstimado: number; // centavos (saldo manual ou Valor Presente das parcelas restantes)
  economiaQuitacaoEstimada: number; // centavos economizados quitando hoje vs pagar até o fim
  mesTerminoPrevisto: string | null; // AAAA-MM
  ultimaCompetencia: string | null; // AAAA-MM
  ativo: boolean;
  observacao: string | null;
  createdAt: string;
}

export interface ItemContracheque {
  id: string;
  codigo: string | null;
  descricao: string;
  natureza: NaturezaRubricaContracheque;
  valor: number; // centavos (> 0)
  parcelaAtual: number | null;
  totalParcelas: number | null;
  consignadoId: string | null;
}

export interface ContrachequeDetalhe {
  id: string;
  competencia: string; // AAAA-MM
  dataRecebimento: string; // AAAA-MM-DD
  orgaoEmpregador: string;
  brutoTotal: number;
  descontosOficiaisTotal: number;
  consignadosTotal: number;
  outrosDescontosTotal: number;
  descontosTotal: number;
  liquidoTotal: number;
  contaDestinoId: string | null;
  contaDestinoNome: string | null;
  lancamentoLiquidoId: string | null;
  nomeArquivo: string | null;
  itens: ItemContracheque[];
  createdAt: string;
}

export interface EntradaAnaliseContrachequePdf {
  nomeArquivo: string;
  conteudoBase64: string;
  senhaPdf?: string;
  competenciaAlvo: string; // AAAA-MM
}

export interface ItemPreviaContracheque {
  idTemp: string;
  incluir: boolean;
  codigo: string | null;
  descricao: string;
  natureza: NaturezaRubricaContracheque;
  valor: number; // centavos
  parcelaAtual: number | null;
  totalParcelas: number | null;
  consignadoVinculadoId: string | null; // null = criar novo se natureza === 'consignado'
}

export interface PreviaContracheque {
  nomeArquivo: string;
  competenciaDetectada: string;
  orgaoEmpregadorDetectado: string;
  brutoInformado: number | null;
  descontosInformado: number | null;
  liquidoInformado: number | null;
  itens: ItemPreviaContracheque[];
  avisos: string[];
  usouIa: boolean;
  custoIaUsdCents: number;
  anonimizacao: {
    itensRemovidos: number;
    tiposRemovidos: string[];
  } | null;
}

export interface EntradaConfirmarContracheque {
  competencia: string; // AAAA-MM
  dataRecebimento: string; // AAAA-MM-DD
  orgaoEmpregador: string;
  nomeArquivo?: string | null;
  contaDestinoId: string | null; // ex.: conta Caixa onde cai o líquido
  lancarLiquidoNaConta: boolean;
  atualizarRendaReferencia: boolean;
  itens: Array<{
    codigo: string | null;
    descricao: string;
    natureza: NaturezaRubricaContracheque;
    valor: number; // centavos (> 0)
    parcelaAtual: number | null;
    totalParcelas: number | null;
    consignadoVinculadoId: string | null;
  }>;
}

export interface InsightContracheque {
  id: string;
  tipo: 'positivo' | 'atencao' | 'critico' | 'estrategia';
  titulo: string;
  detalhe: string;
}

export interface AnaliseContracheque {
  competencia: string;
  temContrachequeNoMes: boolean;
  brutoTotal: number;
  proventosBaseTotal: number;
  adicionaisVariaveisTotal: number;
  descontosOficiaisTotal: number;
  consignadosMesTotal: number;
  outrosDescontosTotal: number;
  descontosTotal: number;
  liquidoTotal: number;
  percentualLiquidoSobreBruto: number;
  baseMargemConsignavel: number;
  margemComprometidaPct: number;
  statusMargem: 'saudavel' | 'atencao' | 'critica';
  totalConsignadosAtivos: number;
  somaParcelasConsignadosAtivos: number;
  totalFaltaPagarParcelas: number;
  totalQuitacaoAntecipada: number;
  economiaPotencialQuitacao: number;
  proximoContratoAQuitar: {
    id: string;
    nome: string;
    parcelasRestantes: number;
    mesTermino: string | null;
    valorLiberadoMensal: number;
  } | null;
  contratoPrioritarioAmortizar: {
    id: string;
    nome: string;
    jurosMensalBps: number;
    saldoQuitacao: number;
    economiaEstimada: number;
    valorParcela: number;
  } | null;
  insights: InsightContracheque[];
}

export interface PainelContrachequeData {
  contrachequeAtual: ContrachequeDetalhe | null;
  historico: Array<{
    id: string;
    competencia: string;
    dataRecebimento: string;
    orgaoEmpregador: string;
    brutoTotal: number;
    consignadosTotal: number;
    descontosTotal: number;
    liquidoTotal: number;
    contaDestinoNome: string | null;
  }>;
  consignados: Consignado[];
  analise: AnaliseContracheque;
}

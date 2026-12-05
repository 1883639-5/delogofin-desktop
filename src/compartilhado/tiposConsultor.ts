import type { ClassificacaoGasto, TermometroMes } from './tipos';

export type TipoDivida =
  | 'rotativo'
  | 'cheque_especial'
  | 'consignado'
  | 'emprestimo'
  | 'financiamento'
  | 'outro';

export interface Divida {
  id: string;
  nome: string;
  tipo: TipoDivida;
  saldo: number; // centavos
  jurosMensalBps: number; // 100 bps = 1,00% ao mês (ex.: 1490 = 14,90% a.m.)
  pagamentoMinimo: number; // centavos
  diaVencimento: number | null;
  recorrenciaId: string | null;
  ativa: boolean;
  automatica: boolean; // true para rotativo (faturas) e cheque especial (saldo negativo)
  jurosMensaisEstimados: number; // centavos
  ordemPrioridade: number; // 1 = maior juros (atacar primeiro)
  createdAt: string;
}

export interface MetaFinanceira {
  id: string;
  nome: string;
  valorAlvo: number; // centavos
  valorAtual: number; // centavos
  prazo: string | null; // AAAA-MM-DD
  percentualConcluido: number;
  createdAt: string;
}

export interface GastoCategoriaResumo {
  categoriaId: string;
  nome: string;
  classificacao: ClassificacaoGasto | null;
  totalMes: number;
  media3Meses: number;
  media6Meses: number;
  limiteMensal: number | null;
  variacaoPctVsMedia3: number; // ex.: 35 = 35% acima da média de 3 meses
}

export interface AssinaturaDetectada {
  id: string;
  descricao: string;
  valorMensal: number;
  custoAnual: number;
  categoriaNome: string | null;
}

export interface CompromissoMes {
  id: string;
  titulo: string;
  valor: number; // centavos
  tipo: 'essencial' | 'fatura' | 'divida' | 'variavel';
  vencimento: string | null;
  jurosAtrasoMensalBps: number;
  jaPago: boolean;
}

export interface AlertaFinanceiro {
  id: string;
  severidade: 'critico' | 'alerta' | 'info';
  titulo: string;
  detalhe: string;
  valorImpactoCentavos?: number;
}

export interface SnapshotConsultor {
  mesReferencia: string;
  hoje: string;
  termometro: TermometroMes;
  saldoDisponivelCaixa: number;
  mesesNoVermelhoUltimos6: number;
  gastosPorClassificacao: {
    essencial: number;
    ajustavel: number;
    superfluo: number;
    semCategoria: number;
  };
  gastosPorCategoria: GastoCategoriaResumo[];
  assinaturas: AssinaturaDetectada[];
  comprasPequenas: {
    quantidade: number;
    totalCentavos: number;
  };
  parcelasNovasNoVermelho: {
    quantidade: number;
    totalMensalCentavos: number;
  };
  proximasFaturas3Meses: Array<{
    mesReferencia: string;
    totalCentavos: number;
  }>;
  dividas: Divida[];
  totalDividasCentavos: number;
  jurosMensaisDividasCentavos: number;
  compromissosPendentes: CompromissoMes[];
  metas: MetaFinanceira[];
  alertas: AlertaFinanceiro[];
}

export interface CorteSugeridoMaterializado {
  id: string;
  categoriaId: string;
  categoriaNome: string;
  classificacao: ClassificacaoGasto | null;
  gastoAtualCentavos: number;
  percentualReducao: number;
  valorCorteCentavos: number;
  novoLimiteCentavos: number;
  motivo: string;
}

export interface DiagnosticoConsultorMaterializado {
  id: string;
  mesReferencia: string;
  criadoEm: string;
  custoUsdCents: number;
  modelo: string;
  vereditoCurto: string;
  diagnosticoDetalhado: string;
  alertasPrioritarios: string[];
  cortesSugeridos: CorteSugeridoMaterializado[];
  totalCortesPotenciaisCentavos: number;
  sobraAtualCentavos: number;
  sobraAposCortesCentavos: number;
  ordemPagamentoDividas: Array<{
    dividaId: string;
    nome: string;
    saldo: number;
    jurosMensalBps: number;
    jurosMensaisEstimados: number;
    motivo: string;
  }>;
  economiaJuros12MesesCentavos: number;
  acoesImediatas: string[];
}

export interface ItemAlocacaoPagamento {
  compromissoId: string;
  titulo: string;
  tipo: CompromissoMes['tipo'];
  valorTotalCentavos: number;
  valorAlocadoCentavos: number;
  pagamentoParcial: boolean;
  motivo: string;
}

export interface ItemAlocacaoAdiado {
  compromissoId: string;
  titulo: string;
  valorCentavos: number;
  jurosAtrasoMensalBps: number;
  custoEstimadoAtrasoCentavos: number;
  motivo: string;
}

export interface PlanoAlocacaoMaterializado {
  id: string;
  mesReferencia: string;
  criadoEm: string;
  custoUsdCents: number;
  modelo: string;
  valorRecebidoCentavos: number;
  resumoEstrategia: string;
  pagarAgora: ItemAlocacaoPagamento[];
  totalPagarAgoraCentavos: number;
  sobraEmCaixaCentavos: number;
  cortarImediatamente: CorteSugeridoMaterializado[];
  deixarProximoMes: ItemAlocacaoAdiado[];
  totalAdiadoCentavos: number;
  alertaRisco: string | null;
}

export interface MensagemChatConsultor {
  papel: 'usuario' | 'consultor';
  texto: string;
  criadoEm: string;
  custoUsdCents?: number;
}

export interface HistoricoAnaliseResumo {
  id: string;
  mesReferencia: string;
  tipo: 'diagnostico' | 'alocacao';
  modelo: string;
  custoUsdCents: number;
  criadoEm: string;
  diagnostico?: DiagnosticoConsultorMaterializado;
  alocacao?: PlanoAlocacaoMaterializado;
}

export interface PainelConsultorData {
  snapshot: SnapshotConsultor;
  historico: HistoricoAnaliseResumo[];
  gastoIaMesUsdCents: number;
  limiteIaUsdCents: number;
  chaveGeminiConfigurada: boolean;
  lembreteMesFechado: string | null;
}

import type {
  BackupRemotoInfo,
  Cartao,
  Categoria,
  ConfiguracaoUsuario,
  Conta,
  DetalhesFaturaCartao,
  EstatisticasPizzaResultado,
  FaturaComTotais,
  FiltroExtrato,
  Lancamento,
  LancamentoEnriquecido,
  ProjecaoMesFuturo,
  RelatorioDesempenhoMes,
  ResumoInicio,
  StatusAtualizacaoApp,
  StatusSyncInfo,
} from './tipos';
import type { ResultadoExtrato } from '@/dominio/extrato';
import type {
  EntradaAnaliseImportacao,
  EntradaConfirmarImportacao,
  EntradaInspecaoCsv,
  LoteImportacaoInfo,
  ModeloCsvSalvo,
  PreviaImportacao,
  RegraEstabelecimentoInfo,
  ResultadoConfirmarImportacao,
  ResultadoInspecaoCsv,
} from './tiposImportacao';
import type {
  DiagnosticoConsultorMaterializado,
  Divida,
  MensagemChatConsultor,
  MetaFinanceira,
  PainelConsultorData,
  PlanoAlocacaoMaterializado,
} from './tiposConsultor';
import type {
  FiltroEstatisticasAnuais,
  LimiteCategoriaStatus,
  ResultadoEstatisticasAnuais,
} from '@/dominio/estatisticas';
import type {
  Consignado,
  ContrachequeDetalhe,
  EntradaAnaliseContrachequePdf,
  EntradaConfirmarContracheque,
  PainelContrachequeData,
  PreviaContracheque,
} from './tiposContracheque';

export interface StatusIaConfig {
  provedor: 'gemini';
  chaveConfigurada: boolean;
  limiteMensalUsdCents: number;
  gastoMesAtualUsdCents: number;
  plano: 'pay_as_you_go';
}

export interface DelogoFinAPI {
  // Início e Extrato
  obterResumoInicio: (mesReferencia: string) => Promise<ResumoInicio>;
  obterExtrato: (
    mesReferencia: string,
    filtro: FiltroExtrato,
    busca?: string,
    origem?: string
  ) => Promise<ResultadoExtrato>;

  // Contas
  listarContas: () => Promise<Conta[]>;
  criarConta: (dados: unknown) => Promise<Conta>;
  editarConta: (dados: unknown) => Promise<Conta>;
  excluirConta: (id: string) => Promise<void>;

  // Cartões e Faturas
  listarCartoes: () => Promise<Cartao[]>;
  criarCartao: (dados: unknown) => Promise<Cartao>;
  editarCartao: (dados: unknown) => Promise<Cartao>;
  excluirCartao: (id: string) => Promise<void>;
  listarFaturasCartao: (cartaoId: string) => Promise<FaturaComTotais[]>;
  obterDetalhesFatura: (faturaId: string) => Promise<DetalhesFaturaCartao>;
  moverFaturaParaOutroCartao: (
    dados: unknown
  ) => Promise<{ movidos: number; faturaDestinoId: string }>;
  alterarCompetenciaFatura: (dados: unknown) => Promise<FaturaComTotais>;
  excluirFaturaCompleta: (dados: unknown) => Promise<{ removidos: number }>;

  // Categorias
  listarCategorias: () => Promise<Categoria[]>;
  criarCategoria: (dados: unknown) => Promise<Categoria>;
  editarCategoria: (dados: unknown) => Promise<Categoria>;
  excluirCategoria: (id: string) => Promise<void>;

  // Lançamentos
  criarLancamento: (dados: unknown) => Promise<{ lancamentosCriados: Lancamento[] }>;
  editarLancamento: (dados: unknown) => Promise<Lancamento>;
  trocarCategoriaRapida: (
    lancamentoId: string,
    categoriaId: string | null
  ) => Promise<Lancamento>;
  confirmarLancamento: (
    dadosOuId:
      | string
      | { id: string; contaId?: string; data?: string; valor?: number }
  ) => Promise<Lancamento>;
  listarTodosLancamentosCalendario: () => Promise<LancamentoEnriquecido[]>;
  excluirLancamento: (dados: unknown) => Promise<{ removidos: number }>;

  // Pagar fatura e Transferir
  pagarFatura: (dados: unknown) => Promise<{ lancamento: Lancamento; fatura: FaturaComTotais }>;
  transferirEntreContas: (dados: unknown) => Promise<Lancamento>;

  // Importação OFX / CSV / PDF e Conciliação (Etapa 2)
  inspecionarCsv: (entrada: EntradaInspecaoCsv) => Promise<ResultadoInspecaoCsv>;
  analisarImportacao: (entrada: EntradaAnaliseImportacao) => Promise<PreviaImportacao>;
  confirmarImportacao: (
    entrada: EntradaConfirmarImportacao
  ) => Promise<ResultadoConfirmarImportacao>;
  listarLotesImportacao: () => Promise<LoteImportacaoInfo[]>;
  listarRegrasEstabelecimento: () => Promise<RegraEstabelecimentoInfo[]>;
  excluirRegraEstabelecimento: (id: string) => Promise<void>;
  listarModelosCsv: () => Promise<ModeloCsvSalvo[]>;
  excluirModeloCsv: (id: string) => Promise<void>;

  // Dívidas, Metas e Consultor de IA Gemini (Etapa 3)
  listarDividas: () => Promise<Divida[]>;
  criarDivida: (dados: unknown) => Promise<Divida[]>;
  editarDivida: (dados: unknown) => Promise<Divida[]>;
  amortizarDivida: (dados: unknown) => Promise<Divida[]>;
  excluirDivida: (id: string) => Promise<void>;

  listarMetas: () => Promise<MetaFinanceira[]>;
  criarMeta: (dados: unknown) => Promise<MetaFinanceira>;
  editarMeta: (dados: unknown) => Promise<MetaFinanceira>;
  aportarMeta: (dados: unknown) => Promise<MetaFinanceira>;
  excluirMeta: (id: string) => Promise<void>;

  obterPainelConsultor: (mesReferencia: string) => Promise<PainelConsultorData>;
  executarDiagnosticoIa: (mesReferencia: string) => Promise<DiagnosticoConsultorMaterializado>;
  executarPlanoAlocacaoIa: (dados: {
    mesReferencia: string;
    valorRecebidoCentavos: number;
    observacao?: string;
  }) => Promise<PlanoAlocacaoMaterializado>;
  conversarComConsultor: (params: {
    mesReferencia: string;
    historico: MensagemChatConsultor[];
    pergunta: string;
  }) => Promise<MensagemChatConsultor>;
  aplicarCortesComoLimites: (
    cortes: Array<{ categoriaId: string; novoLimiteCentavos: number }>
  ) => Promise<{ atualizados: number }>;

  // Estatísticas e Limites (Etapa 4)
  obterEstatisticasAnuais: (
    filtro: FiltroEstatisticasAnuais
  ) => Promise<ResultadoEstatisticasAnuais>;
  obterLimitesMes: (mesReferencia: string) => Promise<LimiteCategoriaStatus[]>;
  definirLimiteCategoria: (
    categoriaId: string,
    limiteMensal: number | null
  ) => Promise<Categoria>;
  obterPizzaCategorias: (params: {
    periodo: string; // 'AAAA' ou 'AAAA-MM'
    origem?: string;
  }) => Promise<EstatisticasPizzaResultado>;
  obterDesempenhoMensal: (mesReferencia: string) => Promise<RelatorioDesempenhoMes>;
  obterHistoricoDesempenho: (ano: number) => Promise<RelatorioDesempenhoMes[]>;
  obterProjecaoSeisMeses: (mesBase?: string) => Promise<ProjecaoMesFuturo[]>;

  // Contracheque (Olerite) e Consignados
  obterPainelContracheque: (competencia: string) => Promise<PainelContrachequeData>;
  analisarContrachequePdf: (
    entrada: EntradaAnaliseContrachequePdf
  ) => Promise<PreviaContracheque>;
  confirmarContracheque: (
    entrada: EntradaConfirmarContracheque
  ) => Promise<ContrachequeDetalhe>;
  excluirContracheque: (id: string) => Promise<void>;
  criarConsignado: (dados: unknown) => Promise<Consignado>;
  editarConsignado: (dados: unknown) => Promise<Consignado>;
  quitarOuAmortizarConsignado: (dados: unknown) => Promise<Consignado>;
  excluirConsignado: (id: string) => Promise<void>;

  // Configurações & Gemini (Pay-as-you-go)
  obterConfig: () => Promise<ConfiguracaoUsuario>;
  atualizarConfig: (dados: unknown) => Promise<ConfiguracaoUsuario>;
  obterStatusIa: () => Promise<StatusIaConfig>;
  salvarChaveGemini: (apiKey: string) => Promise<StatusIaConfig>;
  removerChaveGemini: () => Promise<StatusIaConfig>;

  // Sincronização Google Drive
  obterStatusSync: () => Promise<StatusSyncInfo>;
  salvarCredenciaisGoogle: (dados: {
    clientId: string;
    clientSecret?: string;
  }) => Promise<StatusSyncInfo>;
  conectarGoogleDrive: () => Promise<StatusSyncInfo>;
  desconectarGoogleDrive: () => Promise<StatusSyncInfo>;
  sincronizarAgora: () => Promise<StatusSyncInfo>;
  resolverConflitoSync: (escolha: 'usar_local' | 'usar_remoto') => Promise<StatusSyncInfo>;
  listarBackupsRemotos: () => Promise<BackupRemotoInfo[]>;
  restaurarBackupRemoto: (backupId: string) => Promise<StatusSyncInfo>;
  obterPareamentoMobile: () => Promise<{
    clientId: string;
    clientSecret: string;
    email: string | null;
    codigoPareamento: string | null;
  }>;

  // Auto-update do aplicativo (GitHub Releases)
  obterStatusAtualizacao: () => Promise<StatusAtualizacaoApp>;
  verificarAtualizacoes: () => Promise<StatusAtualizacaoApp>;
  baixarAtualizacao: () => Promise<StatusAtualizacaoApp>;
  instalarAtualizacao: () => Promise<void>;

  // Eventos em tempo real (somente Electron)
  aoMudarStatusSync?: (callback: (status: StatusSyncInfo) => void) => () => void;
  aoMudarStatusAtualizacao?: (callback: (status: StatusAtualizacaoApp) => void) => () => void;
}

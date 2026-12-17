export type BancoId =
  | 'caixa'
  | 'bb'
  | 'bradesco'
  | 'mercadopago'
  | 'nubank'
  | 'asaas'
  | 'carteira'
  | 'outro';

export type TipoConta = 'corrente' | 'poupanca' | 'carteira';
export type BandeiraCartao = 'visa' | 'mastercard' | 'elo' | 'outra';
export type StatusFatura = 'aberta' | 'fechada' | 'paga';
export type TipoCategoria = 'receita' | 'despesa';
export type ClassificacaoGasto = 'essencial' | 'ajustavel' | 'superfluo';
export type DuracaoRecorrencia = '6' | '12' | '24' | 'sempre';
export type TipoLancamento =
  | 'despesa'
  | 'receita'
  | 'transferencia'
  | 'pagamento_fatura'
  | 'estorno';
export type StatusLancamento = 'previsto' | 'confirmado';
export type FonteLancamento = 'manual' | 'importado';
export type TemaPreferencia = 'claro' | 'escuro' | 'sistema';
export type TomIA = 'rigido' | 'equilibrado';

export interface ConfiguracaoUsuario {
  id: number;
  nome: string;
  rendaReferencia: number; // centavos
  tema: TemaPreferencia;
  tomIa: TomIA;
  limiteMensalIaUsdCents: number; // padrão 300 (US$ 3.00)
  nomeDispositivo: string;
  deviceId: string;
  ultimaVersaoSync: number;
  ultimoHashSync: string | null;
  ultimaSyncEm: string | null;
  alteracoesPendentes: boolean;
}

export interface Conta {
  id: string;
  nome: string;
  banco: BancoId;
  tipo: TipoConta;
  saldoInicial: number; // centavos
  dataSaldoInicial: string; // AAAA-MM-DD
  saldoConferidoEm: string; // ISO timestamp
  createdAt: string;
}

export interface Cartao {
  id: string;
  nome: string;
  banco: BancoId;
  bandeira: BandeiraCartao;
  limite: number; // centavos
  diaFechamento: number; // 1-31
  diaVencimento: number; // 1-31
  contaPagamentoId: string | null;
  createdAt: string;
}

export interface Fatura {
  id: string;
  cartaoId: string;
  mesReferencia: string; // AAAA-MM (mês do vencimento)
  fechamento: string; // AAAA-MM-DD
  vencimento: string; // AAAA-MM-DD
  status: StatusFatura;
  createdAt: string;
}

export interface Categoria {
  id: string;
  parentId?: string | null;
  nome: string;
  tipo: TipoCategoria;
  icone: string;
  cor: string;
  classificacao: ClassificacaoGasto | null;
  limiteMensal: number | null; // centavos
  padrao: boolean;
}

export interface Recorrencia {
  id: string;
  descricao: string;
  valor: number; // centavos
  tipo: 'despesa' | 'receita';
  categoriaId: string | null;
  contaId: string | null;
  cartaoId: string | null;
  diaDoMes: number; // 1-31
  inicio: string; // AAAA-MM-DD
  duracao: DuracaoRecorrencia;
  geradoAte: string | null; // AAAA-MM-DD
  ativa: boolean;
  createdAt: string;
}

export interface GrupoParcelas {
  id: string;
  descricao: string;
  valorTotal: number; // centavos
  totalParcelas: number; // 1-48
  cartaoId: string;
  createdAt: string;
}

export interface Lancamento {
  id: string;
  data: string; // AAAA-MM-DD
  descricao: string;
  valor: number; // centavos (> 0)
  tipo: TipoLancamento;
  contaId: string | null;
  cartaoId: string | null;
  contaDestinoId: string | null;
  faturaId: string | null;
  categoriaId: string | null;
  classificacao: ClassificacaoGasto | null;
  status: StatusLancamento;
  fonte: FonteLancamento;
  grupoParcelasId: string | null;
  parcelaNumero: number | null;
  parcelaTotal: number | null;
  recorrenciaId: string | null;
  observacao: string | null;
  createdAt: string;
}

export interface SaldoContaCalculado {
  contaId: string;
  saldoConfirmado: number;
  saldoComPrevistos: number;
  previstosVencidosTotal: number;
  previstosVencidosCount: number;
}

export interface FaturaComTotais extends Fatura {
  totalCompras: number;
  totalEstornos: number;
  totalLiquido: number;
  totalPago: number;
  restante: number;
}

export interface DetalhesFaturaCartao {
  fatura: FaturaComTotais;
  cartao: Cartao;
  itens: LancamentoEnriquecido[];
}

export interface LimiteCartaoCalculado {
  cartaoId: string;
  limite: number;
  comprometido: number;
  disponivel: number;
  percentualUsado: number;
}

export interface TermometroMes {
  mesReferencia: string;
  renda: number;
  fixas: number;
  faturas: number;
  variaveis: number;
  comprometido: number;
  sobra: number;
  noVermelho: boolean;
  semRenda: boolean;
  percentuais: {
    fixas: number;
    faturas: number;
    variaveis: number;
    estourado: number;
  };
}

export type FiltroExtrato =
  | 'todos'
  | 'fixas'
  | 'parceladas'
  | 'variaveis'
  | 'receitas'
  | 'transferencias';

export interface LancamentoEnriquecido extends Lancamento {
  mesAtribuido: string; // AAAA-MM (mês da fatura se cartão, senão mês da data)
  categoriaNome: string | null;
  categoriaCor: string | null;
  categoriaIcone: string | null;
  contaNome: string | null;
  contaDestinoNome: string | null;
  cartaoNome: string | null;
  faturaMesReferencia: string | null;
}

export type EstadoSync =
  | 'desconectado'
  | 'sincronizado'
  | 'sincronizando'
  | 'pendente'
  | 'offline'
  | 'conflito'
  | 'erro';

export interface ConflitoSyncInfo {
  versaoLocal: number;
  versaoRemota: number;
  dispositivoRemoto: string;
  atualizadoRemotoEm: string;
  resumoLocal: { contas: number; cartoes: number; lancamentos: number };
  resumoRemoto: { contas: number; cartoes: number; lancamentos: number } | null;
}

export interface StatusSyncInfo {
  estado: EstadoSync;
  conectado: boolean;
  emailGoogle: string | null;
  clientIdConfigurado: boolean;
  ultimaSyncEm: string | null;
  versaoLocal: number;
  alteracoesPendentes: boolean;
  mensagemErro: string | null;
  conflito: ConflitoSyncInfo | null;
}

export interface BackupRemotoInfo {
  id: string;
  nome: string;
  criadoEm: string;
  tamanhoBytes: number;
}

export interface ResumoInicio {
  hoje: string;
  mesReferencia: string;
  config: ConfiguracaoUsuario;
  termometro: TermometroMes;
  contas: Array<Conta & { saldo: SaldoContaCalculado }>;
  cartoes: Array<
    Cartao & {
      limiteCalculado: LimiteCartaoCalculado;
      faturaAtual: FaturaComTotais | null;
      faturaParaPagar: FaturaComTotais | null;
      proximasFaturas: FaturaComTotais[];
    }
  >;
  ultimosLancamentos: LancamentoEnriquecido[];
  previstosVencidos: LancamentoEnriquecido[];
  avisosVencimento?: Array<{
    id: string;
    tipo: 'fatura' | 'conta_prevista' | 'receita_prevista' | 'divida';
    titulo: string;
    dataVencimento: string;
    valor: number;
    diasParaVencer: number;
    urgencia: 'vencido' | 'hoje' | 'proximo';
    referenciaId: string;
  }>;
  limitesMes?: Array<{
    categoriaId: string;
    nome: string;
    cor: string;
    classificacao: ClassificacaoGasto | null;
    limiteMensal: number;
    gastoAtual: number;
    restante: number;
    percentualUsado: number;
    status: 'ok' | 'alerta' | 'estourado';
  }>;
}

export interface FatiaPizzaCategoria {
  id: string;
  nome: string;
  cor: string;
  icone: string;
  valor: number;
  percentual: number;
  temSubcategorias: boolean;
}

export interface EstatisticasPizzaResultado {
  periodo: string; // 'AAAA' ou 'AAAA-MM'
  periodoLabel: string;
  totalDespesas: number;
  totalReceitas: number;
  fatiasRaiz: FatiaPizzaCategoria[];
  subcategoriasPorPai: Record<string, FatiaPizzaCategoria[]>;
}

export interface RelatorioDesempenhoMes {
  mesReferencia: string;
  rendaTotal: number;
  despesasTotal: number;
  saldoMes: number;
  taxaEconomiaOuEstouroPct: number;
  jurosPagosMes: number;
  aportadoMetasMes: number;
  amortizadoDividasMes: number;
  comprometimentoFixoPct: number;
  patrimonioLiquidoAtual: number;
  scoreSaudeFinanceira: number;
  mesesSeguidosNoAzul: number;
  topCategorias: Array<{
    id: string;
    nome: string;
    cor: string;
    icone: string;
    valor: number;
    percentualRenda: number;
  }>;
  frasesDescritivas: Array<{
    tipo: 'positivo' | 'alerta' | 'critico' | 'info';
    texto: string;
  }>;
}

export interface ItemProjecaoCompromisso {
  id: string;
  descricao: string;
  valor: number;
  vencimento: string | null;
  natureza: 'fixa' | 'fatura_cartao' | 'consignado_divida' | 'previsto_avulso';
  prioridade: 'alta' | 'media' | 'baixa';
  motivoPrioridade: string;
}

export interface ProjecaoMesFuturo {
  mesReferencia: string;
  entradasPrevistas: number;
  detalheEntradas: Array<{
    descricao: string;
    valor: number;
    origem: 'lancamento' | 'salario_projetado' | 'recorrencia';
  }>;
  fixasPrevistas: number;
  faturasProjetadas: number;
  dividasConsignadosMes: number;
  saidasTotais: number;
  saldoProjetadoMes: number;
  saldoAcumuladoCaixa: number;
  statusMes: 'sobra' | 'apertado' | 'falta';
  resumoTexto: string;
  prioridades: ItemProjecaoCompromisso[];
}

export type EstadoAtualizacaoApp =
  | 'ocioso'
  | 'verificando'
  | 'disponivel'
  | 'atualizado'
  | 'baixando'
  | 'pronto'
  | 'indisponivel'
  | 'erro';

export interface StatusAtualizacaoApp {
  estado: EstadoAtualizacaoApp;
  versaoAtual: string;
  versaoDisponivel: string | null;
  notasVersao: string | null;
  progressoPercentual: number;
  mensagem: string | null;
  verificadoEm: string | null;
  suportado: boolean;
  urlRelease: string;
}

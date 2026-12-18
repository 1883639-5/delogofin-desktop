export type ModeloVisual = 'fusao' | 'embrix';
export type TemaVisual = 'escuro' | 'claro';
export type AbaMobile = 'inicio' | 'calendario' | 'metas' | 'extrato';

export type TipoLancamentoMobile =
  | 'despesa'
  | 'receita'
  | 'transferencia'
  | 'pagamento_fatura'
  | 'estorno';

export type StatusLancamentoMobile = 'previsto' | 'confirmado';

export type TipoContaMobile = 'corrente' | 'poupanca' | 'carteira';

export interface ContaMobile {
  id: string;
  nome: string;
  banco: string;
  tipo: TipoContaMobile;
  saldoConfirmado: number; // centavos
  saldoComPrevistos: number; // centavos
}

export interface CartaoMobile {
  id: string;
  nome: string;
  banco: string;
  bandeira: string;
  limite: number; // centavos
  comprometido: number; // centavos
  disponivel: number; // centavos
  percentualUsado: number;
  faturaAtualValor: number; // centavos
  faturaAtualVencimento: string | null; // AAAA-MM-DD
  faturaAtualMesReferencia?: string | null; // AAAA-MM
  faturaStatus: 'aberta' | 'fechada' | 'paga' | null;
}

export interface CategoriaMobile {
  id: string;
  parentId?: string | null;
  nome: string;
  tipo: 'receita' | 'despesa';
  icone: string;
  cor: string;
}

export interface AlertaVencimentoMobile {
  id: string;
  tipo: 'fatura' | 'conta_prevista' | 'receita_prevista' | 'divida';
  titulo: string;
  dataVencimento: string; // AAAA-MM-DD
  valor: number; // centavos
  diasParaVencer: number;
  urgencia: 'vencido' | 'hoje' | 'proximo';
  referenciaId: string;
}

export interface LancamentoMobile {
  id: string;
  data: string; // AAAA-MM-DD
  mesAtribuido: string; // AAAA-MM
  descricao: string;
  valor: number; // centavos (> 0)
  tipo: TipoLancamentoMobile;
  status: StatusLancamentoMobile;
  contaId: string | null;
  contaNome: string | null;
  contaDestinoId: string | null;
  contaDestinoNome: string | null;
  cartaoId: string | null;
  cartaoNome: string | null;
  categoriaId: string | null;
  categoriaNome: string | null;
  categoriaCor: string | null;
  categoriaIcone: string | null;
  grupoParcelasId: string | null;
  parcelaNumero: number | null;
  parcelaTotal: number | null;
  pendenteSync?: boolean;
}

export interface MetaMobile {
  id: string;
  nome: string;
  icone?: string;
  valorAlvo: number; // centavos
  valorAtual: number; // centavos
  prazo: string | null; // AAAA-MM-DD
  aporteMensalSugerido?: number; // centavos
  percentualConcluido: number;
}

export interface DividaMobile {
  id: string;
  nome: string;
  icone?: string;
  tipo: string;
  saldo: number; // centavos
  valorParcela: number; // centavos
  parcelasPagas: number;
  totalParcelas: number;
  proximoVencimento: string | null; // AAAA-MM-DD
  jurosMensalBps: number;
  ativa: boolean;
}

export interface TermometroMobile {
  mesReferencia: string;
  renda: number; // centavos
  fixas: number; // centavos
  faturas: number; // centavos
  variaveis: number; // centavos
  comprometido: number; // centavos
  sobra: number; // centavos
  noVermelho: boolean;
  semRenda: boolean;
  percentuais: {
    fixas: number;
    faturas: number;
    variaveis: number;
    estourado: number;
  };
}

export interface ResumoMobile {
  schemaVersion: 1;
  geradoEm: string; // ISO timestamp
  mesReferencia: string; // AAAA-MM
  hoje: string; // AAAA-MM-DD
  usuario: {
    nome: string;
  };
  saldoDisponivel: number; // centavos
  termometro: TermometroMobile;
  contas: ContaMobile[];
  cartoes: CartaoMobile[];
  categorias: CategoriaMobile[];
  alertas: AlertaVencimentoMobile[];
  lancamentos: LancamentoMobile[];
  metas: MetaMobile[];
  dividas: DividaMobile[];
}

export type TipoNovoLancamento = 'despesa' | 'receita' | 'cartao' | 'transferencia';

export interface DadosNovoLancamentoFila {
  tipo: TipoNovoLancamento;
  descricao: string;
  valor: number; // centavos
  data: string; // AAAA-MM-DD
  categoriaId: string | null;
  contaId: string | null;
  cartaoId: string | null;
  contaDestinoId: string | null;
  totalParcelas: number; // 1..24 (para cartão)
  status: StatusLancamentoMobile;
}

export type ItemFilaMobile =
  | {
      id: string;
      criadoEm: string;
      sincronizadoDrive?: boolean;
      acao: 'novo_lancamento';
      dados: DadosNovoLancamentoFila;
    }
  | {
      id: string;
      criadoEm: string;
      sincronizadoDrive?: boolean;
      acao: 'confirmar_lancamento';
      dados: {
        lancamentoId: string;
        dataPagamento: string;
      };
    }
  | {
      id: string;
      criadoEm: string;
      sincronizadoDrive?: boolean;
      acao: 'aportar_meta';
      dados: {
        metaId: string;
        valor: number; // centavos
        contaId: string;
        data: string;
      };
    }
  | {
      id: string;
      criadoEm: string;
      sincronizadoDrive?: boolean;
      acao: 'pagar_parcela_divida';
      dados: {
        dividaId: string;
        valor: number; // centavos
        contaId: string;
        data: string;
      };
    };

export interface FilaMobile {
  schemaVersion: 1;
  atualizadoEm: string;
  deviceId: string;
  itens: ItemFilaMobile[];
}

export type ModoFonteDados = 'demo' | 'drive';

export interface CredenciaisGoogleMobile {
  clientId: string;
  clientSecret?: string;
  accessToken?: string;
  refreshToken?: string;
  expiraEm?: number;
  email?: string;
}

export interface EstadoOAuthPendente {
  verifier: string;
  state: string;
  redirectUri: string;
  clientId: string;
  clientSecret?: string;
}

export interface ResultadoSyncMobile {
  resumoRemoto: ResumoMobile | null;
  filaAtualizada: ItemFilaMobile[];
  consumidosPeloDesktop: number;
  sincronizadoEm: string;
}

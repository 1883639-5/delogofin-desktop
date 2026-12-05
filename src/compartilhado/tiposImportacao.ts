import type {
  BancoId,
  ClassificacaoGasto,
  TipoLancamento,
} from './tipos';
import type {
  AcaoConciliacao,
  CandidatoConciliacao,
  LinhaPreviaImportacao,
  RegraEstabelecimento,
} from '@/dominio/conciliacao';
import type { ResultadoConferenciaFatura } from '@/dominio/conferenciaFatura';
import type { InspecaoCsv, MapaColunasCsv } from '@/dominio/csv';

export type TipoArquivoImportacao = 'ofx' | 'csv' | 'pdf';

export interface ModeloCsvSalvo {
  id: string;
  banco: BancoId;
  nome: string;
  mapa: MapaColunasCsv;
  createdAt: string;
}

export interface LoteImportacaoInfo {
  id: string;
  nomeArquivo: string;
  tipo: TipoArquivoImportacao;
  banco: BancoId;
  importadoEm: string;
  totalLinhas: number;
  resumo: {
    importados: number;
    conciliados: number;
    parcelasConfirmadas: number;
    ignorados: number;
    regrasAprendidas: number;
  };
}

export interface RegraEstabelecimentoInfo extends RegraEstabelecimento {
  categoriaNome: string;
  createdAt: string;
}

export interface EntradaInspecaoCsv {
  conteudoBase64: string;
  banco: BancoId;
}

export interface ResultadoInspecaoCsv {
  inspecao: InspecaoCsv;
  modeloSalvo: ModeloCsvSalvo | null;
}

export interface EntradaAnaliseImportacao {
  nomeArquivo: string;
  tipoArquivo: TipoArquivoImportacao;
  conteudoBase64: string;
  destinoTipo: 'conta' | 'cartao';
  destinoId: string;
  banco: BancoId;
  senhaPdf?: string;
  mapaCsv?: MapaColunasCsv;
  salvarModeloCsv?: boolean;
  nomeModeloCsv?: string;
  mesFaturaAlvo?: string; // AAAA-MM opcional para cartão
  usarIaCategorias?: boolean;
}

export interface PreviaImportacao {
  nomeArquivo: string;
  tipoArquivo: TipoArquivoImportacao;
  banco: BancoId;
  destinoTipo: 'conta' | 'cartao';
  destinoId: string;
  destinoNome: string;
  faturaMesReferencia: string | null;
  fechamentoDetectado: string | null;
  vencimentoDetectado: string | null;
  totalFaturaInformado: number | null; // centavos
  saldoAnterior: number; // centavos
  conferencia: ResultadoConferenciaFatura;
  linhas: LinhaPreviaImportacao[];
  avisos: string[];
  anonimizacao: {
    itensRemovidos: number;
    tiposRemovidos: string[];
  } | null;
  custoIaUsdCents: number;
}

export interface ItemConfirmacaoImportacao {
  idTemp: string;
  incluir: boolean;
  data: string;
  descricao: string;
  padraoEstabelecimento: string;
  valor: number; // centavos (> 0)
  tipo: TipoLancamento;
  categoriaId: string | null;
  classificacao: ClassificacaoGasto | null;
  parcelaNumero: number | null;
  parcelaTotal: number | null;
  fitid: string | null;
  acao: AcaoConciliacao;
  lancamentoConciliadoId: string | null;
  contaDestinoTransferenciaId: string | null;
  cartaoPagamentoFaturaId?: string | null;
  mesFaturaPagamento?: string | null;
  salvarRegraCategoria?: boolean;
  criarParcelasFuturas?: boolean;
}

export interface EntradaConfirmarImportacao {
  nomeArquivo: string;
  tipoArquivo: TipoArquivoImportacao;
  banco: BancoId;
  destinoTipo: 'conta' | 'cartao';
  destinoId: string;
  faturaMesReferencia: string | null;
  totalFaturaInformado: number | null;
  saldoAnterior: number;
  itens: ItemConfirmacaoImportacao[];
}

export interface ManualSemParAlerta {
  id: string;
  data: string;
  descricao: string;
  valor: number;
  mensagem: string;
}

export interface ResultadoConfirmarImportacao {
  loteId: string;
  importados: number;
  conciliados: number;
  parcelasConfirmadas: number;
  parcelasFuturasGeradas: number;
  ignorados: number;
  regrasAprendidas: number;
  manuaisSemPar: ManualSemParAlerta[];
}

export type {
  AcaoConciliacao,
  CandidatoConciliacao,
  InspecaoCsv,
  LinhaPreviaImportacao,
  MapaColunasCsv,
};

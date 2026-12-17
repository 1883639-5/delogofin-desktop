import { contextBridge, ipcRenderer } from 'electron';
import type { DelogoFinAPI } from '@/compartilhado/api';
import type { StatusAtualizacaoApp, StatusSyncInfo } from '@/compartilhado/tipos';

async function invocar<T>(canal: string, ...args: unknown[]): Promise<T> {
  const res = (await ipcRenderer.invoke(canal, ...args)) as
    | { ok: true; data: T }
    | { ok: false; erro: string };
  if (!res.ok) {
    throw new Error(res.erro);
  }
  return res.data;
}

const api: DelogoFinAPI = {
  obterResumoInicio: (mes) => invocar('delogofin:obterResumoInicio', mes),
  obterExtrato: (mes, filtro, busca, origem) =>
    invocar('delogofin:obterExtrato', mes, filtro, busca, origem),

  listarContas: () => invocar('delogofin:listarContas'),
  criarConta: (dados) => invocar('delogofin:criarConta', dados),
  editarConta: (dados) => invocar('delogofin:editarConta', dados),
  excluirConta: (id) => invocar('delogofin:excluirConta', id),

  listarCartoes: () => invocar('delogofin:listarCartoes'),
  criarCartao: (dados) => invocar('delogofin:criarCartao', dados),
  editarCartao: (dados) => invocar('delogofin:editarCartao', dados),
  excluirCartao: (id) => invocar('delogofin:excluirCartao', id),
  listarFaturasCartao: (cartaoId) => invocar('delogofin:listarFaturasCartao', cartaoId),
  obterDetalhesFatura: (faturaId) => invocar('delogofin:obterDetalhesFatura', faturaId),
  moverFaturaParaOutroCartao: (dados) => invocar('delogofin:moverFaturaParaOutroCartao', dados),
  alterarCompetenciaFatura: (dados) => invocar('delogofin:alterarCompetenciaFatura', dados),
  excluirFaturaCompleta: (dados) => invocar('delogofin:excluirFaturaCompleta', dados),

  listarCategorias: () => invocar('delogofin:listarCategorias'),
  criarCategoria: (dados) => invocar('delogofin:criarCategoria', dados),
  editarCategoria: (dados) => invocar('delogofin:editarCategoria', dados),
  excluirCategoria: (id) => invocar('delogofin:excluirCategoria', id),

  criarLancamento: (dados) => invocar('delogofin:criarLancamento', dados),
  editarLancamento: (dados) => invocar('delogofin:editarLancamento', dados),
  trocarCategoriaRapida: (lancamentoId, categoriaId) =>
    invocar('delogofin:trocarCategoriaRapida', lancamentoId, categoriaId),
  confirmarLancamento: (dadosOuId) =>
    invocar('delogofin:confirmarLancamento', dadosOuId),
  listarTodosLancamentosCalendario: () =>
    invocar('delogofin:listarTodosLancamentosCalendario'),
  excluirLancamento: (dados) => invocar('delogofin:excluirLancamento', dados),

  pagarFatura: (dados) => invocar('delogofin:pagarFatura', dados),
  transferirEntreContas: (dados) => invocar('delogofin:transferirEntreContas', dados),

  inspecionarCsv: (entrada) => invocar('delogofin:inspecionarCsv', entrada),
  analisarImportacao: (entrada) => invocar('delogofin:analisarImportacao', entrada),
  confirmarImportacao: (entrada) => invocar('delogofin:confirmarImportacao', entrada),
  listarLotesImportacao: () => invocar('delogofin:listarLotesImportacao'),
  listarRegrasEstabelecimento: () => invocar('delogofin:listarRegrasEstabelecimento'),
  excluirRegraEstabelecimento: (id) => invocar('delogofin:excluirRegraEstabelecimento', id),
  listarModelosCsv: () => invocar('delogofin:listarModelosCsv'),
  excluirModeloCsv: (id) => invocar('delogofin:excluirModeloCsv', id),

  listarDividas: () => invocar('delogofin:listarDividas'),
  criarDivida: (dados) => invocar('delogofin:criarDivida', dados),
  editarDivida: (dados) => invocar('delogofin:editarDivida', dados),
  amortizarDivida: (dados) => invocar('delogofin:amortizarDivida', dados),
  excluirDivida: (id) => invocar('delogofin:excluirDivida', id),

  listarMetas: () => invocar('delogofin:listarMetas'),
  criarMeta: (dados) => invocar('delogofin:criarMeta', dados),
  editarMeta: (dados) => invocar('delogofin:editarMeta', dados),
  aportarMeta: (dados) => invocar('delogofin:aportarMeta', dados),
  excluirMeta: (id) => invocar('delogofin:excluirMeta', id),

  obterPainelConsultor: (mes) => invocar('delogofin:obterPainelConsultor', mes),
  executarDiagnosticoIa: (mes) => invocar('delogofin:executarDiagnosticoIa', mes),
  executarPlanoAlocacaoIa: (dados) => invocar('delogofin:executarPlanoAlocacaoIa', dados),
  conversarComConsultor: (params) => invocar('delogofin:conversarComConsultor', params),
  aplicarCortesComoLimites: (cortes) => invocar('delogofin:aplicarCortesComoLimites', cortes),

  obterEstatisticasAnuais: (filtro) => invocar('delogofin:obterEstatisticasAnuais', filtro),
  obterLimitesMes: (mes) => invocar('delogofin:obterLimitesMes', mes),
  definirLimiteCategoria: (categoriaId, limiteMensal) =>
    invocar('delogofin:definirLimiteCategoria', categoriaId, limiteMensal),
  obterPizzaCategorias: (params) =>
    invocar('delogofin:obterPizzaCategorias', params),
  obterDesempenhoMensal: (mes) =>
    invocar('delogofin:obterDesempenhoMensal', mes),
  obterHistoricoDesempenho: (ano) =>
    invocar('delogofin:obterHistoricoDesempenho', ano),
  obterProjecaoSeisMeses: (mesBase) =>
    invocar('delogofin:obterProjecaoSeisMeses', mesBase),

  obterPainelContracheque: (competencia) =>
    invocar('delogofin:obterPainelContracheque', competencia),
  analisarContrachequePdf: (entrada) =>
    invocar('delogofin:analisarContrachequePdf', entrada),
  confirmarContracheque: (entrada) =>
    invocar('delogofin:confirmarContracheque', entrada),
  excluirContracheque: (id) => invocar('delogofin:excluirContracheque', id),
  criarConsignado: (dados) => invocar('delogofin:criarConsignado', dados),
  editarConsignado: (dados) => invocar('delogofin:editarConsignado', dados),
  quitarOuAmortizarConsignado: (dados) =>
    invocar('delogofin:quitarOuAmortizarConsignado', dados),
  excluirConsignado: (id) => invocar('delogofin:excluirConsignado', id),

  obterConfig: () => invocar('delogofin:obterConfig'),
  atualizarConfig: (dados) => invocar('delogofin:atualizarConfig', dados),
  obterStatusIa: () => invocar('delogofin:obterStatusIa'),
  salvarChaveGemini: (apiKey) => invocar('delogofin:salvarChaveGemini', apiKey),
  removerChaveGemini: () => invocar('delogofin:removerChaveGemini'),

  obterStatusSync: () => invocar('delogofin:obterStatusSync'),
  salvarCredenciaisGoogle: (dados) => invocar('delogofin:salvarCredenciaisGoogle', dados),
  conectarGoogleDrive: () => invocar('delogofin:conectarGoogleDrive'),
  desconectarGoogleDrive: () => invocar('delogofin:desconectarGoogleDrive'),
  sincronizarAgora: () => invocar('delogofin:sincronizarAgora'),
  resolverConflitoSync: (escolha) => invocar('delogofin:resolverConflitoSync', escolha),
  listarBackupsRemotos: () => invocar('delogofin:listarBackupsRemotos'),
  restaurarBackupRemoto: (backupId) => invocar('delogofin:restaurarBackupRemoto', backupId),
  obterPareamentoMobile: () => invocar('delogofin:obterPareamentoMobile'),

  obterStatusAtualizacao: () => invocar('delogofin:obterStatusAtualizacao'),
  verificarAtualizacoes: () => invocar('delogofin:verificarAtualizacoes'),
  baixarAtualizacao: () => invocar('delogofin:baixarAtualizacao'),
  instalarAtualizacao: () => invocar('delogofin:instalarAtualizacao'),

  aoMudarStatusSync: (callback: (status: StatusSyncInfo) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: StatusSyncInfo) => {
      callback(status);
    };
    ipcRenderer.on('delogofin:status-sync', listener);
    return () => {
      ipcRenderer.removeListener('delogofin:status-sync', listener);
    };
  },

  aoMudarStatusAtualizacao: (callback: (status: StatusAtualizacaoApp) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: StatusAtualizacaoApp) => {
      callback(status);
    };
    ipcRenderer.on('delogofin:status-atualizacao', listener);
    return () => {
      ipcRenderer.removeListener('delogofin:status-atualizacao', listener);
    };
  },
};

contextBridge.exposeInMainWorld('delogofin', api);

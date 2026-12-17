import fs from 'node:fs';
import path from 'node:path';
import type { DelogoFinAPI, StatusIaConfig } from '@/compartilhado/api';
import {
  filtroExtratoSchema,
  mesRefSchema,
  salvarCredenciaisGoogleSchema,
} from '@/compartilhado/esquemas';
import type { StatusAtualizacaoApp, StatusSyncInfo } from '@/compartilhado/tipos';
import type { AdaptadorAtualizacaoApp } from '@/main/atualizador';
import { RepositorioDelogoFin } from '@/main/db/repositorio';
import { CofreCredenciais, type ProvedorCriptografia } from '@/main/seguranca/cofre';
import { GoogleDriveClient } from '@/main/sync/googleDriveClient';
import { iniciarLoginGoogleDesktop } from '@/main/sync/googleOAuth';
import { consumirFilaMobile, gerarResumoMobile } from '@/main/sync/ponteMobile';
import { SyncManager } from '@/main/sync/syncManager';
import type { AdaptadorDrive } from '@/main/sync/tiposSync';
import {
  GeminiClient,
  type ClienteIaConsultor,
  type ClienteIaImportacao,
} from '@/main/ia/geminiClient';
import { ServicoImportacao } from '@/main/importacao/servicosImportacao';
import { ServicoConsultor } from '@/main/consultor/servicosConsultor';
import { ServicoContracheque } from '@/main/contracheque/servicosContracheque';
import {
  calcularAvisosVencimento,
  calcularEstatisticasAnuais,
  calcularLimitesCategoriasMes,
  calcularPizzaCategorias,
} from '@/dominio/estatisticas';
import {
  calcularDesempenhoMensal,
  calcularHistoricoDesempenhoAno,
  calcularProjecaoSeisMeses,
  type ResumoContrachequeSimples,
} from '@/dominio/desempenhoProjecao';
import { montarFaturaComTotais } from '@/dominio/fatura';
import { calcularSaldoConta } from '@/dominio/saldos';

export interface OpcoesServicos {
  diretorioDados: string;
  cripto?: ProvedorCriptografia;
  abrirNavegador: (url: string) => Promise<void> | void;
  aoMudarStatusSync?: (status: StatusSyncInfo) => void;
  driveCustom?: AdaptadorDrive;
  iaCustom?: ClienteIaImportacao;
  iaConsultorCustom?: ClienteIaConsultor;
  atualizador?: AdaptadorAtualizacaoApp;
}

function criarAtualizadorFallback(): AdaptadorAtualizacaoApp {
  const statusBase: StatusAtualizacaoApp = {
    estado: 'indisponivel',
    versaoAtual: '1.5.0',
    versaoDisponivel: null,
    notasVersao: null,
    progressoPercentual: 0,
    mensagem:
      'Atualização direta pelo app está disponível no DelogoFin instalado via Setup (.exe).',
    verificadoEm: null,
    suportado: false,
    urlRelease: 'https://github.com/1883639-5/delogofin-desktop/releases',
  };
  return {
    obterStatus: () => ({ ...statusBase }),
    verificarAtualizacoes: async () => ({
      ...statusBase,
      verificadoEm: new Date().toISOString(),
    }),
    baixarAtualizacao: async () => ({ ...statusBase }),
    instalarAtualizacao: async () => {
      throw new Error('Instalação automática disponível apenas no aplicativo Windows instalado.');
    },
  };
}

/**
 * Camada central de serviços do DelogoFin Desktop.
 * Usada pelo Electron Main (IPC) e também pelo servidor dev preview.
 */
export class ServicosDelogoFin {
  public readonly caminhoBanco: string;
  public readonly cofre: CofreCredenciais;
  public readonly sync: SyncManager;
  public readonly gemini: GeminiClient;
  public readonly importacao: ServicoImportacao;
  public readonly consultor: ServicoConsultor;
  public readonly contracheque: ServicoContracheque;
  private repo: RepositorioDelogoFin;
  private abrirNavegador: (url: string) => Promise<void> | void;
  private driveClient: GoogleDriveClient | null = null;
  private atualizador: AdaptadorAtualizacaoApp;

  constructor(opcoes: OpcoesServicos) {
    fs.mkdirSync(opcoes.diretorioDados, { recursive: true });
    this.caminhoBanco = path.join(opcoes.diretorioDados, 'delogofin.db');
    this.cofre = new CofreCredenciais(opcoes.diretorioDados, opcoes.cripto);
    this.abrirNavegador = opcoes.abrirNavegador;
    this.atualizador = opcoes.atualizador ?? criarAtualizadorFallback();

    this.repo = new RepositorioDelogoFin(this.caminhoBanco, undefined, () => {
      this.sync?.notificarAlteracaoLocal();
    });

    const drive = opcoes.driveCustom ?? new GoogleDriveClient(this.cofre);
    if (drive instanceof GoogleDriveClient) {
      this.driveClient = drive;
    }

    this.sync = new SyncManager({
      caminhoBancoLocal: this.caminhoBanco,
      getRepositorio: () => this.repo,
      reabrirRepositorio: () => {
        this.repo = new RepositorioDelogoFin(this.caminhoBanco, undefined, () => {
          this.sync?.notificarAlteracaoLocal();
        });
      },
      cofre: this.cofre,
      drive,
      aoMudarStatus: opcoes.aoMudarStatusSync,
      ponteMobile: {
        gerarResumo: () => gerarResumoMobile(this.repo, this.consultor),
        consumirFila: (fila) => consumirFilaMobile(fila, this.repo, this.consultor),
      },
    });

    this.gemini = new GeminiClient(this.cofre, () => this.repo);
    this.importacao = new ServicoImportacao(
      () => this.repo,
      opcoes.iaCustom ?? this.gemini,
      () => this.sync.notificarAlteracaoLocal()
    );
    this.consultor = new ServicoConsultor(
      () => this.repo,
      opcoes.iaConsultorCustom ?? this.gemini,
      () => this.sync.notificarAlteracaoLocal()
    );
    this.contracheque = new ServicoContracheque(
      () => this.repo,
      opcoes.iaCustom ?? this.gemini,
      () => this.sync.notificarAlteracaoLocal()
    );
  }

  public getRepositorio(): RepositorioDelogoFin {
    return this.repo;
  }

  private listarContrachequesSimples(): ResumoContrachequeSimples[] {
    const rows = this.repo
      .getDb()
      .prepare(
        `SELECT competencia, data_recebimento, bruto_total, liquido_total, consignados_total
         FROM contracheques
         ORDER BY competencia DESC`
      )
      .all() as Array<{
      competencia: string;
      data_recebimento: string;
      bruto_total: number;
      liquido_total: number;
      consignados_total: number;
    }>;

    return rows.map((r) => ({
      competencia: r.competencia,
      dataRecebimento: r.data_recebimento,
      brutoTotal: r.bruto_total,
      liquidoTotal: r.liquido_total,
      consignadosTotal: r.consignados_total,
    }));
  }

  public async encerrarComSync(): Promise<void> {
    this.sync.cancelarAgendamento();
    const status = this.sync.obterStatus();
    if (status.conectado && status.alteracoesPendentes && status.estado !== 'conflito') {
      try {
        await this.sync.sincronizarAgora();
      } catch {
        // Alteração já está salva no SQLite local; sincroniza na próxima abertura
      }
    }
    this.repo.fechar();
  }

  public criarApi(): Omit<DelogoFinAPI, 'aoMudarStatusSync' | 'aoMudarStatusAtualizacao'> {
    return {
      obterResumoInicio: async (mesReferencia) => {
        const mes = mesRefSchema.parse(mesReferencia);
        const resumo = this.repo.obterResumoInicio(mes);
        const hoje = this.repo.hoje();
        const lancsRaw = this.repo.listarTodosLancamentos();
        const lancsEnriq = this.repo.listarLancamentosEnriquecidos();
        const faturasComTotais = this.repo.listarFaturas().map((f) =>
          montarFaturaComTotais(
            f,
            lancsRaw.filter((l) => l.faturaId === f.id),
            hoje
          )
        );
        const dividas = this.consultor.listarDividas();
        const avisosVencimento = calcularAvisosVencimento({
          hoje,
          cartoes: this.repo.listarCartoes(),
          faturasComTotais,
          lancamentos: lancsEnriq,
          dividas,
          janelaDias: 7,
        });
        const limitesMes = calcularLimitesCategoriasMes({
          mesReferencia: mes,
          categorias: this.repo.listarCategorias(),
          lancamentos: lancsEnriq,
        });
        return {
          ...resumo,
          avisosVencimento,
          limitesMes,
        };
      },

      obterExtrato: async (mesReferencia, filtro, busca = '', origem = '') => {
        const mes = mesRefSchema.parse(mesReferencia);
        const f = filtroExtratoSchema.parse(filtro);
        return this.repo.obterExtrato(mes, f, busca, origem);
      },

      listarContas: async () => this.repo.listarContas(),
      criarConta: async (dados) => this.repo.criarConta(dados),
      editarConta: async (dados) => this.repo.editarConta(dados),
      excluirConta: async (id) => {
        this.repo.excluirConta(id);
      },

      listarCartoes: async () => this.repo.listarCartoes(),
      criarCartao: async (dados) => this.repo.criarCartao(dados),
      editarCartao: async (dados) => this.repo.editarCartao(dados),
      excluirCartao: async (id) => {
        this.repo.excluirCartao(id);
      },
      listarFaturasCartao: async (cartaoId) =>
        this.repo.listarFaturasComTotaisPorCartao(cartaoId),
      obterDetalhesFatura: async (faturaId) =>
        this.repo.obterDetalhesFatura(faturaId),
      moverFaturaParaOutroCartao: async (dados) =>
        this.repo.moverFaturaParaOutroCartao(dados),
      alterarCompetenciaFatura: async (dados) =>
        this.repo.alterarCompetenciaFatura(dados),
      excluirFaturaCompleta: async (dados) =>
        this.repo.excluirFaturaCompleta(dados),

      listarCategorias: async () => this.repo.listarCategorias(),
      criarCategoria: async (dados) => this.repo.criarCategoria(dados),
      editarCategoria: async (dados) => this.repo.editarCategoria(dados),
      excluirCategoria: async (id) => {
        this.repo.excluirCategoria(id);
      },

      criarLancamento: async (dados) => this.repo.criarLancamento(dados),
      editarLancamento: async (dados) => this.repo.editarLancamento(dados),
      trocarCategoriaRapida: async (lancamentoId, categoriaId) =>
        this.repo.trocarCategoriaRapida(lancamentoId, categoriaId),
      confirmarLancamento: async (dadosOuId) =>
        this.repo.confirmarLancamento(dadosOuId),
      listarTodosLancamentosCalendario: async () => {
        this.repo.completarRecorrenciasSempre();
        return this.repo.listarLancamentosEnriquecidos();
      },
      excluirLancamento: async (dados) => this.repo.excluirLancamento(dados),

      pagarFatura: async (dados) => this.repo.pagarFatura(dados),
      transferirEntreContas: async (dados) => this.repo.transferirEntreContas(dados),

      // Etapa 2: Importação e Conciliação
      inspecionarCsv: async (entrada) => this.importacao.inspecionarCsv(entrada),
      analisarImportacao: async (entrada) => this.importacao.analisarImportacao(entrada),
      confirmarImportacao: async (entrada) => this.importacao.confirmarImportacao(entrada),
      listarLotesImportacao: async () => this.importacao.listarLotesImportacao(),
      listarRegrasEstabelecimento: async () => this.importacao.listarRegras(),
      excluirRegraEstabelecimento: async (id) => {
        this.importacao.excluirRegra(id);
      },
      listarModelosCsv: async () => this.importacao.listarModelosCsv(),
      excluirModeloCsv: async (id) => {
        this.importacao.excluirModeloCsv(id);
      },

      // Etapa 3: Dívidas, Metas e Consultor IA
      listarDividas: async () => this.consultor.listarDividas(),
      criarDivida: async (dados) => this.consultor.criarDivida(dados),
      editarDivida: async (dados) => this.consultor.editarDivida(dados),
      amortizarDivida: async (dados) => this.consultor.amortizarDivida(dados),
      excluirDivida: async (id) => {
        this.consultor.excluirDivida(id);
      },

      listarMetas: async () => this.consultor.listarMetas(),
      criarMeta: async (dados) => this.consultor.criarMeta(dados),
      editarMeta: async (dados) => this.consultor.editarMeta(dados),
      aportarMeta: async (dados) => this.consultor.aportarMeta(dados),
      excluirMeta: async (id) => {
        this.consultor.excluirMeta(id);
      },

      obterPainelConsultor: async (mesReferencia) =>
        this.consultor.obterPainelConsultor(mesReferencia),
      executarDiagnosticoIa: async (mesReferencia) =>
        this.consultor.executarDiagnosticoIa(mesReferencia),
      executarPlanoAlocacaoIa: async (dados) =>
        this.consultor.executarPlanoAlocacaoIa(dados),
      conversarComConsultor: async (params) =>
        this.consultor.conversarComConsultor(params),
      aplicarCortesComoLimites: async (cortes) =>
        this.consultor.aplicarCortesComoLimites(cortes),

      // Etapa 4: Estatísticas e Limites
      obterEstatisticasAnuais: async (filtro) => {
        this.repo.completarRecorrenciasSempre();
        const anoAtual = Number.parseInt(this.repo.hoje().slice(0, 4), 10);
        return calcularEstatisticasAnuais({
          filtro,
          lancamentos: this.repo.listarLancamentosEnriquecidos(),
          categorias: this.repo.listarCategorias(),
          anoAtual,
        });
      },
      obterLimitesMes: async (mesReferencia) => {
        const mes = mesRefSchema.parse(mesReferencia);
        return calcularLimitesCategoriasMes({
          mesReferencia: mes,
          categorias: this.repo.listarCategorias(),
          lancamentos: this.repo.listarLancamentosEnriquecidos(),
        });
      },
      definirLimiteCategoria: async (categoriaId, limiteMensal) =>
        this.repo.definirLimiteCategoria(categoriaId, limiteMensal),
      obterPizzaCategorias: async (params) => {
        this.repo.completarRecorrenciasSempre();
        const periodo = params.periodo.trim();
        if (!/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(periodo)) {
          throw new Error('Período inválido. Use AAAA ou AAAA-MM.');
        }
        return calcularPizzaCategorias({
          periodo,
          origem: params.origem,
          lancamentos: this.repo.listarLancamentosEnriquecidos(),
          categorias: this.repo.listarCategorias(),
        });
      },
      obterDesempenhoMensal: async (mesReferencia) => {
        const mes = mesRefSchema.parse(mesReferencia);
        this.repo.completarRecorrenciasSempre();
        const hoje = this.repo.hoje();
        const cfg = this.repo.obterConfig();
        const lancsRaw = this.repo.listarTodosLancamentos();
        const contasComSaldo = this.repo.listarContas().map((c) => ({
          ...c,
          saldo: calcularSaldoConta(c, lancsRaw, hoje),
        }));
        return calcularDesempenhoMensal({
          mesReferencia: mes,
          hoje,
          rendaReferenciaConfig: cfg.rendaReferencia,
          lancamentos: this.repo.listarLancamentosEnriquecidos(),
          categorias: this.repo.listarCategorias(),
          contasComSaldo,
          dividas: this.consultor.listarDividas(),
          metas: this.consultor.listarMetas(),
          aportesMetas: this.consultor.listarAportesMetas(),
          contracheques: this.listarContrachequesSimples(),
        });
      },
      obterHistoricoDesempenho: async (ano) => {
        const anoNum = Number(ano);
        if (!Number.isInteger(anoNum) || anoNum < 2000 || anoNum > 2100) {
          throw new Error('Ano inválido.');
        }
        this.repo.completarRecorrenciasSempre();
        const hoje = this.repo.hoje();
        const cfg = this.repo.obterConfig();
        const lancsRaw = this.repo.listarTodosLancamentos();
        const contasComSaldo = this.repo.listarContas().map((c) => ({
          ...c,
          saldo: calcularSaldoConta(c, lancsRaw, hoje),
        }));
        return calcularHistoricoDesempenhoAno({
          ano: anoNum,
          hoje,
          rendaReferenciaConfig: cfg.rendaReferencia,
          lancamentos: this.repo.listarLancamentosEnriquecidos(),
          categorias: this.repo.listarCategorias(),
          contasComSaldo,
          dividas: this.consultor.listarDividas(),
          metas: this.consultor.listarMetas(),
          aportesMetas: this.consultor.listarAportesMetas(),
          contracheques: this.listarContrachequesSimples(),
        });
      },
      obterProjecaoSeisMeses: async (mesBase) => {
        this.repo.completarRecorrenciasSempre();
        const hoje = this.repo.hoje();
        const base = mesBase ? mesRefSchema.parse(mesBase) : hoje.slice(0, 7);
        const cfg = this.repo.obterConfig();
        const lancsRaw = this.repo.listarTodosLancamentos();
        const contasComSaldo = this.repo.listarContas().map((c) => ({
          ...c,
          saldo: calcularSaldoConta(c, lancsRaw, hoje),
        }));
        const faturasComTotais = this.repo.listarFaturas().map((f) =>
          montarFaturaComTotais(
            f,
            lancsRaw.filter((l) => l.faturaId === f.id),
            hoje
          )
        );
        const contracheques = this.listarContrachequesSimples();
        return calcularProjecaoSeisMeses({
          mesBase: base,
          hoje,
          rendaReferenciaConfig: cfg.rendaReferencia,
          contasComSaldo,
          cartoes: this.repo.listarCartoes(),
          faturasComTotais,
          lancamentos: this.repo.listarLancamentosEnriquecidos(),
          recorrenciasAtivas: this.repo.listarRecorrenciasAtivas(),
          categorias: this.repo.listarCategorias(),
          dividas: this.consultor.listarDividas(),
          consignadosAtivos: this.contracheque.listarConsignados(base),
          ultimoContracheque: contracheques[0] ?? null,
        });
      },

      // Contracheque (Olerite) e Consignados
      obterPainelContracheque: async (competencia) =>
        this.contracheque.obterPainelContracheque(competencia),
      analisarContrachequePdf: async (entrada) =>
        this.contracheque.analisarContrachequePdf(entrada),
      confirmarContracheque: async (entrada) =>
        this.contracheque.confirmarContracheque(entrada),
      excluirContracheque: async (id) => {
        this.contracheque.excluirContracheque(id);
      },
      criarConsignado: async (dados) => this.contracheque.criarConsignado(dados),
      editarConsignado: async (dados) => this.contracheque.editarConsignado(dados),
      quitarOuAmortizarConsignado: async (dados) =>
        this.contracheque.quitarOuAmortizarConsignado(dados),
      excluirConsignado: async (id) => {
        this.contracheque.excluirConsignado(id);
      },

      obterConfig: async () => this.repo.obterConfig(),
      atualizarConfig: async (dados) => this.repo.atualizarConfig(dados),

      obterStatusIa: async (): Promise<StatusIaConfig> => {
        const cfg = this.repo.obterConfig();
        const cofreDados = this.cofre.ler();
        return {
          provedor: 'gemini',
          chaveConfigurada: Boolean(cofreDados.geminiApiKey),
          limiteMensalUsdCents: cfg.limiteMensalIaUsdCents,
          gastoMesAtualUsdCents: this.gemini.obterGastoMesAtualUsdCents(),
          plano: 'pay_as_you_go',
        };
      },

      salvarChaveGemini: async (apiKey: string): Promise<StatusIaConfig> => {
        const limpa = apiKey.trim();
        if (limpa.length < 15) {
          throw new Error('Chave de API do Gemini inválida. Verifique a chave copiada do Google AI Studio.');
        }
        this.cofre.salvar({ geminiApiKey: limpa });
        this.repo.atualizarProvedorIa('gemini');
        const cfg = this.repo.obterConfig();
        return {
          provedor: 'gemini',
          chaveConfigurada: true,
          limiteMensalUsdCents: cfg.limiteMensalIaUsdCents,
          gastoMesAtualUsdCents: this.gemini.obterGastoMesAtualUsdCents(),
          plano: 'pay_as_you_go',
        };
      },

      removerChaveGemini: async (): Promise<StatusIaConfig> => {
        const atual = this.cofre.ler();
        delete atual.geminiApiKey;
        this.cofre.salvar(atual);
        const cfg = this.repo.obterConfig();
        return {
          provedor: 'gemini',
          chaveConfigurada: false,
          limiteMensalUsdCents: cfg.limiteMensalIaUsdCents,
          gastoMesAtualUsdCents: this.gemini.obterGastoMesAtualUsdCents(),
          plano: 'pay_as_you_go',
        };
      },

      obterStatusSync: async () => this.sync.obterStatus(),

      salvarCredenciaisGoogle: async (dados) => {
        const val = salvarCredenciaisGoogleSchema.parse(dados);
        this.cofre.salvar({
          googleClientId: val.clientId,
          googleClientSecret: val.clientSecret || undefined,
        });
        return this.sync.obterStatus();
      },

      conectarGoogleDrive: async () => {
        await iniciarLoginGoogleDesktop(this.cofre, this.abrirNavegador);
        this.driveClient?.limparCacheIds();
        this.sync.marcarConectado();
        return this.sync.sincronizarAgora();
      },

      desconectarGoogleDrive: async () => {
        this.driveClient?.limparCacheIds();
        this.sync.desconectar();
        return this.sync.obterStatus();
      },

      sincronizarAgora: async () => this.sync.sincronizarAgora(),
      resolverConflitoSync: async (escolha) => this.sync.resolverConflito(escolha),
      listarBackupsRemotos: async () => this.sync.listarBackupsRemotos(),
      restaurarBackupRemoto: async (backupId) =>
        this.sync.restaurarBackupRemoto(backupId),
      obterPareamentoMobile: async () => {
        const dados = this.cofre.ler();
        const clientId = dados.googleClientId?.trim() ?? '';
        const clientSecret = dados.googleClientSecret?.trim() ?? '';
        const refreshToken = dados.googleRefreshToken?.trim() ?? '';
        const email = dados.googleEmail?.trim() ?? null;

        let codigoPareamento: string | null = null;
        if (clientId && refreshToken) {
          const payload = JSON.stringify({
            clientId,
            clientSecret: clientSecret || undefined,
            refreshToken,
            email: email || undefined,
          });
          const b64 = Buffer.from(payload, 'utf8')
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');
          codigoPareamento = `DFMOB1:${b64}`;
        }

        return {
          clientId,
          clientSecret,
          email,
          codigoPareamento,
        };
      },

      obterStatusAtualizacao: async () => this.atualizador.obterStatus(),
      verificarAtualizacoes: async () => this.atualizador.verificarAtualizacoes(),
      baixarAtualizacao: async () => this.atualizador.baixarAtualizacao(),
      instalarAtualizacao: async () => this.atualizador.instalarAtualizacao(),
    };
  }
}

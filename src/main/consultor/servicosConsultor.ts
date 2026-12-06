import crypto from 'node:crypto';
import type {
  DiagnosticoConsultorMaterializado,
  Divida,
  HistoricoAnaliseResumo,
  MensagemChatConsultor,
  MetaFinanceira,
  PainelConsultorData,
  PlanoAlocacaoMaterializado,
  SnapshotConsultor,
  TipoDivida,
} from '@/compartilhado/tiposConsultor';
import {
  amortizarDividaSchema,
  aplicarCortesLimitesSchema,
  aportarMetaSchema,
  criarDividaSchema,
  criarMetaSchema,
  editarDividaSchema,
  editarMetaSchema,
  executarAlocacaoSchema,
  mesRefSchema,
} from '@/compartilhado/esquemas';
import { formatarMesAnoBR, somarMeses } from '@/dominio/datas';
import {
  materializarDiagnosticoSeguro,
  materializarPlanoAlocacaoSeguro,
  montarSnapshotConsultor,
} from '@/dominio/consultor';
import {
  consolidarDividasComDerivadas,
  type DividaManualBruta,
} from '@/dominio/dividas';
import { enriquecerConsignado } from '@/dominio/contracheque';
import { montarFaturaComTotais } from '@/dominio/fatura';
import { calcularSaldoConta } from '@/dominio/saldos';
import type { RepositorioDelogoFin } from '@/main/db/repositorio';
import type { ClienteIaConsultor } from '@/main/ia/geminiClient';

interface DividaRow {
  id: string;
  nome: string;
  tipo: TipoDivida;
  saldo: number;
  juros_mensal_bps: number;
  pagamento_minimo: number;
  dia_vencimento: number | null;
  recorrencia_id: string | null;
  ativa: number;
  created_at: string;
}

interface MetaRow {
  id: string;
  nome: string;
  valor_alvo: number;
  valor_atual: number;
  prazo: string | null;
  created_at: string;
}

interface AnaliseRow {
  id: string;
  mes_referencia: string;
  tipo: 'diagnostico' | 'alocacao' | 'chat';
  modelo: string;
  saida_json: string;
  custo_usd_cents: number;
  created_at: string;
}

function mapDividaManual(r: DividaRow): DividaManualBruta {
  return {
    id: r.id,
    nome: r.nome,
    tipo: r.tipo,
    saldo: r.saldo,
    jurosMensalBps: r.juros_mensal_bps,
    pagamentoMinimo: r.pagamento_minimo,
    diaVencimento: r.dia_vencimento,
    recorrenciaId: r.recorrencia_id,
    ativa: r.ativa === 1,
    createdAt: r.created_at,
  };
}

function mapMeta(r: MetaRow): MetaFinanceira {
  const pct =
    r.valor_alvo > 0
      ? Math.min(100, Math.round((r.valor_atual / r.valor_alvo) * 1000) / 10)
      : 0;
  return {
    id: r.id,
    nome: r.nome,
    valorAlvo: r.valor_alvo,
    valorAtual: r.valor_atual,
    prazo: r.prazo,
    percentualConcluido: pct,
    createdAt: r.created_at,
  };
}

export class ServicoConsultor {
  private getRepo: () => RepositorioDelogoFin;
  private ia: ClienteIaConsultor;
  private aoAlterar?: () => void;

  constructor(
    getRepo: () => RepositorioDelogoFin,
    ia: ClienteIaConsultor,
    aoAlterar?: () => void
  ) {
    this.getRepo = getRepo;
    this.ia = ia;
    this.aoAlterar = aoAlterar;
  }

  private marcarAlteracao(): void {
    this.getRepo()
      .getDb()
      .prepare('UPDATE configuracoes SET alteracoes_pendentes = 1 WHERE id = 1')
      .run();
    this.aoAlterar?.();
  }

  // ==================== DÍVIDAS ====================

  public listarDividas(): Divida[] {
    const repo = this.getRepo();
    const hoje = repo.hoje();
    const rows = repo
      .getDb()
      .prepare('SELECT * FROM dividas WHERE ativa = 1 ORDER BY juros_mensal_bps DESC')
      .all() as DividaRow[];
    const manuais = rows.map(mapDividaManual);

    const lancamentos = repo.listarTodosLancamentos();
    const contasComSaldo = repo.listarContas().map((c) => ({
      ...c,
      saldo: calcularSaldoConta(c, lancamentos, hoje),
    }));
    const cartoes = repo.listarCartoes();
    const faturasComTotais = repo.listarFaturas().map((f) =>
      montarFaturaComTotais(
        f,
        lancamentos.filter((l) => l.faturaId === f.id),
        hoje
      )
    );

    const consignadosRows = repo
      .getDb()
      .prepare('SELECT * FROM consignados WHERE ativo = 1')
      .all() as Array<{
      id: string;
      nome: string;
      instituicao: string;
      codigo_rubrica: string | null;
      valor_parcela: number;
      parcela_atual: number;
      total_parcelas: number;
      juros_mensal_bps: number;
      saldo_devedor_manual: number | null;
      ultima_competencia: string | null;
      ativo: number;
      observacao: string | null;
      created_at: string;
    }>;

    const consignados = consignadosRows.map((r) =>
      enriquecerConsignado(
        {
          id: r.id,
          nome: r.nome,
          instituicao: r.instituicao,
          codigoRubrica: r.codigo_rubrica,
          valorParcela: r.valor_parcela,
          parcelaAtual: r.parcela_atual,
          totalParcelas: r.total_parcelas,
          jurosMensalBps: r.juros_mensal_bps,
          saldoDevedorManual: r.saldo_devedor_manual,
          ultimaCompetencia: r.ultima_competencia,
          ativo: r.ativo === 1,
          observacao: r.observacao,
          createdAt: r.created_at,
        },
        hoje.slice(0, 7)
      )
    );

    return consolidarDividasComDerivadas({
      manuais,
      contasComSaldo,
      cartoes,
      faturasComTotais,
      consignados,
      hoje,
    });
  }

  public criarDivida(entrada: unknown): Divida[] {
    const dados = criarDividaSchema.parse(entrada);
    const repo = this.getRepo();
    repo
      .getDb()
      .prepare(
        `INSERT INTO dividas (id, nome, tipo, saldo, juros_mensal_bps, pagamento_minimo, dia_vencimento, recorrencia_id, ativa, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(
        crypto.randomUUID(),
        dados.nome,
        dados.tipo,
        dados.saldo,
        dados.jurosMensalBps,
        dados.pagamentoMinimo,
        dados.diaVencimento ?? null,
        dados.recorrenciaId ?? null,
        repo.agoraIso()
      );
    this.marcarAlteracao();
    return this.listarDividas();
  }

  public editarDivida(entrada: unknown): Divida[] {
    const dados = editarDividaSchema.parse(entrada);
    const repo = this.getRepo();
    const res = repo
      .getDb()
      .prepare(
        `UPDATE dividas
         SET nome = ?, tipo = ?, saldo = ?, juros_mensal_bps = ?, pagamento_minimo = ?, dia_vencimento = ?, recorrencia_id = ?
         WHERE id = ?`
      )
      .run(
        dados.nome,
        dados.tipo,
        dados.saldo,
        dados.jurosMensalBps,
        dados.pagamentoMinimo,
        dados.diaVencimento ?? null,
        dados.recorrenciaId ?? null,
        dados.id
      );
    if (res.changes === 0) throw new Error('Dívida manual não encontrada.');
    this.marcarAlteracao();
    return this.listarDividas();
  }

  public amortizarDivida(entrada: unknown): Divida[] {
    const dados = amortizarDividaSchema.parse(entrada);
    const repo = this.getRepo();
    const row = repo
      .getDb()
      .prepare('SELECT saldo FROM dividas WHERE id = ? AND ativa = 1')
      .get(dados.id) as { saldo: number } | undefined;
    if (!row) throw new Error('Dívida manual não encontrada.');

    const novoSaldo = Math.max(0, row.saldo - dados.valorAmortizado);
    const ativa = novoSaldo > 0 ? 1 : 0;

    repo
      .getDb()
      .prepare('UPDATE dividas SET saldo = ?, ativa = ? WHERE id = ?')
      .run(novoSaldo, ativa, dados.id);

    this.marcarAlteracao();
    return this.listarDividas();
  }

  public excluirDivida(id: string): void {
    const repo = this.getRepo();
    repo.getDb().prepare('DELETE FROM dividas WHERE id = ?').run(id);
    this.marcarAlteracao();
  }

  // ==================== METAS ====================

  public listarMetas(): MetaFinanceira[] {
    const rows = this.getRepo()
      .getDb()
      .prepare('SELECT * FROM metas ORDER BY created_at DESC')
      .all() as MetaRow[];
    return rows.map(mapMeta);
  }

  public criarMeta(entrada: unknown): MetaFinanceira {
    const dados = criarMetaSchema.parse(entrada);
    const repo = this.getRepo();
    const id = crypto.randomUUID();
    repo
      .getDb()
      .prepare(
        `INSERT INTO metas (id, nome, valor_alvo, valor_atual, prazo, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, dados.nome, dados.valorAlvo, dados.valorAtual, dados.prazo ?? null, repo.agoraIso());
    this.marcarAlteracao();
    return this.listarMetas().find((m) => m.id === id)!;
  }

  public editarMeta(entrada: unknown): MetaFinanceira {
    const dados = editarMetaSchema.parse(entrada);
    const repo = this.getRepo();
    const res = repo
      .getDb()
      .prepare(
        `UPDATE metas SET nome = ?, valor_alvo = ?, valor_atual = ?, prazo = ? WHERE id = ?`
      )
      .run(dados.nome, dados.valorAlvo, dados.valorAtual, dados.prazo ?? null, dados.id);
    if (res.changes === 0) throw new Error('Meta não encontrada.');
    this.marcarAlteracao();
    return this.listarMetas().find((m) => m.id === dados.id)!;
  }

  public aportarMeta(entrada: unknown): MetaFinanceira {
    const dados = aportarMetaSchema.parse(entrada);
    const repo = this.getRepo();
    const db = repo.getDb();
    const dataAporte = dados.data ?? repo.hoje();
    const agora = repo.agoraIso();

    const tx = db.transaction(() => {
      const res = db
        .prepare('UPDATE metas SET valor_atual = valor_atual + ? WHERE id = ?')
        .run(dados.valor, dados.id);
      if (res.changes === 0) throw new Error('Meta não encontrada.');

      db.prepare(
        `INSERT INTO aportes_metas (id, meta_id, valor, data, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(crypto.randomUUID(), dados.id, dados.valor, dataAporte, agora);
    });

    tx();
    this.marcarAlteracao();
    return this.listarMetas().find((m) => m.id === dados.id)!;
  }

  public listarAportesMetas(): Array<{
    id: string;
    metaId: string;
    valor: number;
    data: string;
  }> {
    const rows = this.getRepo()
      .getDb()
      .prepare('SELECT id, meta_id, valor, data FROM aportes_metas ORDER BY data DESC')
      .all() as Array<{ id: string; meta_id: string; valor: number; data: string }>;
    return rows.map((r) => ({
      id: r.id,
      metaId: r.meta_id,
      valor: r.valor,
      data: r.data,
    }));
  }

  public excluirMeta(id: string): void {
    const repo = this.getRepo();
    repo.getDb().prepare('DELETE FROM metas WHERE id = ?').run(id);
    this.marcarAlteracao();
  }

  // ==================== SNAPSHOT E CONSULTOR DE IA ====================

  public montarSnapshot(mesReferencia: string): SnapshotConsultor {
    const mes = mesRefSchema.parse(mesReferencia);
    const repo = this.getRepo();
    repo.completarRecorrenciasSempre();

    const hoje = repo.hoje();
    const lancamentos = repo.listarTodosLancamentos();
    const enriquecidos = repo.listarLancamentosEnriquecidos();
    const contasComSaldo = repo.listarContas().map((c) => ({
      ...c,
      saldo: calcularSaldoConta(c, lancamentos, hoje),
    }));
    const cartoes = repo.listarCartoes();
    const faturasComTotais = repo.listarFaturas().map((f) =>
      montarFaturaComTotais(
        f,
        lancamentos.filter((l) => l.faturaId === f.id),
        hoje
      )
    );
    const categorias = repo.listarCategorias();
    const dividas = this.listarDividas();
    const metas = this.listarMetas();

    return montarSnapshotConsultor({
      mesReferencia: mes,
      hoje,
      contasComSaldo,
      cartoes,
      faturasComTotais,
      categorias,
      lancamentosEnriquecidos: enriquecidos,
      dividas,
      metas,
    });
  }

  public listarHistoricoAnalises(): HistoricoAnaliseResumo[] {
    const rows = this.getRepo()
      .getDb()
      .prepare(
        `SELECT id, mes_referencia, tipo, modelo, saida_json, custo_usd_cents, created_at
         FROM analises_ia
         WHERE tipo IN ('diagnostico', 'alocacao')
         ORDER BY created_at DESC
         LIMIT 20`
      )
      .all() as AnaliseRow[];

    return rows.map((r) => {
      const parsed = JSON.parse(r.saida_json);
      return {
        id: r.id,
        mesReferencia: r.mes_referencia,
        tipo: r.tipo as 'diagnostico' | 'alocacao',
        modelo: r.modelo,
        custoUsdCents: r.custo_usd_cents,
        criadoEm: r.created_at,
        diagnostico: r.tipo === 'diagnostico' ? (parsed as DiagnosticoConsultorMaterializado) : undefined,
        alocacao: r.tipo === 'alocacao' ? (parsed as PlanoAlocacaoMaterializado) : undefined,
      };
    });
  }

  public obterPainelConsultor(mesReferencia: string): PainelConsultorData {
    const snapshot = this.montarSnapshot(mesReferencia);
    const historico = this.listarHistoricoAnalises();
    const cfg = this.getRepo().obterConfig();
    const hoje = this.getRepo().hoje();

    // Lembrete sem chamar IA nos primeiros 3 dias do mês (Seção 10)
    const diaHoje = Number.parseInt(hoje.slice(8, 10), 10);
    const mesAnterior = somarMeses(hoje.slice(0, 7), -1);
    const jaAnalisouAnterior = historico.some(
      (h) => h.tipo === 'diagnostico' && h.mesReferencia === mesAnterior
    );
    const lembreteMesFechado =
      diaHoje <= 3 && !jaAnalisouAnterior
        ? `${formatarMesAnoBR(mesAnterior)} fechou. Quer rodar uma análise do mês anterior?`
        : null;

    return {
      snapshot,
      historico,
      gastoIaMesUsdCents: this.ia.obterGastoMesAtualUsdCents(),
      limiteIaUsdCents: cfg.limiteMensalIaUsdCents,
      chaveGeminiConfigurada: this.ia.estaConfigurado(),
      lembreteMesFechado,
    };
  }

  public async executarDiagnosticoIa(
    mesReferencia: string
  ): Promise<DiagnosticoConsultorMaterializado> {
    const repo = this.getRepo();
    const cfg = repo.obterConfig();
    const snapshot = this.montarSnapshot(mesReferencia);

    const { dados, modelo, custoUsdCents } = await this.ia.gerarDiagnostico(
      snapshot,
      cfg.tomIa
    );

    const id = crypto.randomUUID();
    const criadoEm = repo.agoraIso();

    const materializado = materializarDiagnosticoSeguro({
      id,
      criadoEm,
      modelo,
      custoUsdCents,
      snapshot,
      bruto: dados,
    });

    repo
      .getDb()
      .prepare(
        `INSERT INTO analises_ia (id, mes_referencia, tipo, provedor, modelo, entrada_json, saida_json, custo_usd_cents, created_at)
         VALUES (?, ?, 'diagnostico', 'gemini', ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        snapshot.mesReferencia,
        modelo,
        JSON.stringify({ mes: snapshot.mesReferencia, sobra: snapshot.termometro.sobra }),
        JSON.stringify(materializado),
        custoUsdCents,
        criadoEm
      );

    this.marcarAlteracao();
    return materializado;
  }

  public async executarPlanoAlocacaoIa(
    entrada: unknown
  ): Promise<PlanoAlocacaoMaterializado> {
    const dados = executarAlocacaoSchema.parse(entrada);
    const repo = this.getRepo();
    const cfg = repo.obterConfig();
    const snapshot = this.montarSnapshot(dados.mesReferencia);

    const { dados: bruto, modelo, custoUsdCents } = await this.ia.gerarPlanoAlocacao(
      snapshot,
      dados.valorRecebidoCentavos,
      dados.observacao,
      cfg.tomIa
    );

    const id = crypto.randomUUID();
    const criadoEm = repo.agoraIso();

    const materializado = materializarPlanoAlocacaoSeguro({
      id,
      criadoEm,
      modelo,
      custoUsdCents,
      valorRecebidoCentavos: dados.valorRecebidoCentavos,
      snapshot,
      bruto,
    });

    repo
      .getDb()
      .prepare(
        `INSERT INTO analises_ia (id, mes_referencia, tipo, provedor, modelo, entrada_json, saida_json, custo_usd_cents, created_at)
         VALUES (?, ?, 'alocacao', 'gemini', ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        snapshot.mesReferencia,
        modelo,
        JSON.stringify({
          mes: snapshot.mesReferencia,
          valorRecebidoCentavos: dados.valorRecebidoCentavos,
        }),
        JSON.stringify(materializado),
        custoUsdCents,
        criadoEm
      );

    this.marcarAlteracao();
    return materializado;
  }

  public async conversarComConsultor(params: {
    mesReferencia: string;
    historico: MensagemChatConsultor[];
    pergunta: string;
  }): Promise<MensagemChatConsultor> {
    const textoLimpo = params.pergunta.trim();
    if (!textoLimpo) {
      throw new Error('Digite sua pergunta para o Consultor.');
    }
    const repo = this.getRepo();
    const cfg = repo.obterConfig();
    const snapshot = this.montarSnapshot(params.mesReferencia);

    const { resposta, custoUsdCents } = await this.ia.responderChat(
      snapshot,
      params.historico,
      textoLimpo,
      cfg.tomIa
    );

    return {
      papel: 'consultor',
      texto: resposta,
      criadoEm: repo.agoraIso(),
      custoUsdCents,
    };
  }

  public aplicarCortesComoLimites(entrada: unknown): { atualizados: number } {
    const cortes = aplicarCortesLimitesSchema.parse(entrada);
    const repo = this.getRepo();
    const db = repo.getDb();

    const exec = db.transaction(() => {
      const stmt = db.prepare('UPDATE categorias SET limite_mensal = ? WHERE id = ?');
      let atualizados = 0;
      for (const c of cortes) {
        const limite = c.novoLimiteCentavos > 0 ? c.novoLimiteCentavos : null;
        const res = stmt.run(limite, c.categoriaId);
        atualizados += res.changes;
      }
      return atualizados;
    });

    const atualizados = exec();
    if (atualizados > 0) {
      this.marcarAlteracao();
    }
    return { atualizados };
  }
}

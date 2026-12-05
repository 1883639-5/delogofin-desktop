import crypto from 'node:crypto';
import {
  confirmarContrachequeSchema,
  criarConsignadoSchema,
  editarConsignadoSchema,
  mesRefSchema,
  quitarAmortizarConsignadoSchema,
} from '@/compartilhado/esquemas';
import type {
  Consignado,
  ContrachequeDetalhe,
  EntradaAnaliseContrachequePdf,
  EntradaConfirmarContracheque,
  ItemContracheque,
  NaturezaRubricaContracheque,
  PainelContrachequeData,
  PreviaContracheque,
} from '@/compartilhado/tiposContracheque';
import { anonimizarTextoFatura } from '@/dominio/anonimizacao';
import {
  casarRubricaComConsignadoExistente,
  enriquecerConsignado,
  extrairInstituicaoDeDescricao,
  gerarAnaliseContracheque,
  parsearContrachequeTextoLocal,
  type ConsignadoBruto,
} from '@/dominio/contracheque';
import { formatarMesCurtoBR } from '@/dominio/datas';
import type { RepositorioDelogoFin } from '@/main/db/repositorio';
import type { ClienteIaImportacao } from '@/main/ia/geminiClient';
import { extrairTextoPdfEmMemoria } from '@/main/importacao/extratorPdf';

interface ConsignadoRow {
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
}

interface ContrachequeRow {
  id: string;
  competencia: string;
  data_recebimento: string;
  orgao_empregador: string;
  bruto_total: number;
  descontos_total: number;
  consignados_total: number;
  liquido_total: number;
  conta_destino_id: string | null;
  lancamento_liquido_id: string | null;
  nome_arquivo: string | null;
  created_at: string;
}

interface ContrachequeItemRow {
  id: string;
  contracheque_id: string;
  codigo: string | null;
  descricao: string;
  natureza: NaturezaRubricaContracheque;
  valor: number;
  parcela_atual: number | null;
  total_parcelas: number | null;
  consignado_id: string | null;
  ordem: number;
}

function mapConsignadoRow(r: ConsignadoRow): ConsignadoBruto {
  return {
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
  };
}

export class ServicoContracheque {
  private getRepo: () => RepositorioDelogoFin;
  private ia: ClienteIaImportacao;
  private aoAlterar?: () => void;

  constructor(
    getRepo: () => RepositorioDelogoFin,
    ia: ClienteIaImportacao,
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

  public listarConsignados(competenciaRef?: string): Consignado[] {
    const repo = this.getRepo();
    const ref = competenciaRef ?? repo.hoje().slice(0, 7);
    const rows = repo
      .getDb()
      .prepare('SELECT * FROM consignados ORDER BY ativo DESC, valor_parcela DESC, nome ASC')
      .all() as ConsignadoRow[];
    return rows.map((r) => enriquecerConsignado(mapConsignadoRow(r), ref));
  }

  public obterConsignado(id: string, competenciaRef?: string): Consignado | null {
    const repo = this.getRepo();
    const ref = competenciaRef ?? repo.hoje().slice(0, 7);
    const row = repo
      .getDb()
      .prepare('SELECT * FROM consignados WHERE id = ?')
      .get(id) as ConsignadoRow | undefined;
    return row ? enriquecerConsignado(mapConsignadoRow(row), ref) : null;
  }

  public criarConsignado(entrada: unknown): Consignado {
    const dados = criarConsignadoSchema.parse(entrada);
    if (dados.parcelaAtual > dados.totalParcelas) {
      throw new Error('A parcela atual não pode ser maior que o total de parcelas.');
    }
    const repo = this.getRepo();
    const id = crypto.randomUUID();
    const ativo = dados.parcelaAtual < dados.totalParcelas ? 1 : 0;

    repo
      .getDb()
      .prepare(
        `INSERT INTO consignados
         (id, nome, instituicao, codigo_rubrica, valor_parcela, parcela_atual, total_parcelas,
          juros_mensal_bps, saldo_devedor_manual, ultima_competencia, ativo, observacao, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        dados.nome,
        dados.instituicao ?? '',
        dados.codigoRubrica?.trim() || null,
        dados.valorParcela,
        dados.parcelaAtual,
        dados.totalParcelas,
        dados.jurosMensalBps,
        dados.saldoDevedorManual ?? null,
        dados.ultimaCompetencia ?? null,
        ativo,
        dados.observacao?.trim() || null,
        repo.agoraIso()
      );

    this.marcarAlteracao();
    return this.obterConsignado(id)!;
  }

  public editarConsignado(entrada: unknown): Consignado {
    const dados = editarConsignadoSchema.parse(entrada);
    if (dados.parcelaAtual > dados.totalParcelas) {
      throw new Error('A parcela atual não pode ser maior que o total de parcelas.');
    }
    const repo = this.getRepo();
    const atual = this.obterConsignado(dados.id);
    if (!atual) throw new Error('Consignado não encontrado.');

    const ativoBool =
      dados.ativo !== undefined ? dados.ativo : dados.parcelaAtual < dados.totalParcelas;

    repo
      .getDb()
      .prepare(
        `UPDATE consignados
         SET nome = ?, instituicao = ?, codigo_rubrica = ?, valor_parcela = ?, parcela_atual = ?,
             total_parcelas = ?, juros_mensal_bps = ?, saldo_devedor_manual = ?, ultima_competencia = ?,
             ativo = ?, observacao = ?
         WHERE id = ?`
      )
      .run(
        dados.nome,
        dados.instituicao ?? '',
        dados.codigoRubrica?.trim() || null,
        dados.valorParcela,
        dados.parcelaAtual,
        dados.totalParcelas,
        dados.jurosMensalBps,
        dados.saldoDevedorManual ?? null,
        dados.ultimaCompetencia ?? atual.ultimaCompetencia,
        ativoBool ? 1 : 0,
        dados.observacao?.trim() || null,
        dados.id
      );

    this.marcarAlteracao();
    return this.obterConsignado(dados.id)!;
  }

  public quitarOuAmortizarConsignado(entrada: unknown): Consignado {
    const dados = quitarAmortizarConsignadoSchema.parse(entrada);
    const repo = this.getRepo();
    const db = repo.getDb();
    const atual = this.obterConsignado(dados.id);
    if (!atual) throw new Error('Consignado não encontrado.');

    const tx = db.transaction(() => {
      if (dados.modo === 'quitar_total') {
        db.prepare(
          `UPDATE consignados
           SET parcela_atual = total_parcelas, saldo_devedor_manual = 0, ativo = 0
           WHERE id = ?`
        ).run(atual.id);
      } else {
        const abater = dados.parcelasAbatidas ?? 1;
        const novoTotal = Math.max(atual.parcelaAtual, atual.totalParcelas - abater);
        const aindaAtivo = atual.parcelaAtual < novoTotal ? 1 : 0;
        db.prepare(
          `UPDATE consignados
           SET total_parcelas = ?, saldo_devedor_manual = NULL, ativo = ?
           WHERE id = ?`
        ).run(novoTotal, aindaAtivo, atual.id);
      }

      // Se o usuário informou que pagou a quitação/amortização saindo de uma conta bancária (ex.: Caixa), registra o lançamento
      if (dados.contaDebitoId && dados.valorPagoCentavos && dados.valorPagoCentavos > 0) {
        const conta = repo.obterConta(dados.contaDebitoId);
        if (!conta) throw new Error('Conta para débito da quitação não encontrada.');
        const cat =
          repo.obterCategoria('sub-consignado-amortizacao') ??
          repo.obterCategoria('cat-financeiro');

        db.prepare(
          `INSERT INTO lancamentos
           (id, data, descricao, valor, tipo, conta_id, categoria_id, classificacao, status, fonte, observacao, created_at)
           VALUES (?, ?, ?, ?, 'despesa', ?, ?, ?, 'confirmado', 'manual', ?, ?)`
        ).run(
          crypto.randomUUID(),
          dados.dataPagamento ?? repo.hoje(),
          dados.modo === 'quitar_total'
            ? `Quitação consignado: ${atual.nome}`
            : `Amortização consignado: ${atual.nome}`,
          dados.valorPagoCentavos,
          conta.id,
          cat?.id ?? null,
          cat?.classificacao ?? 'essencial',
          'Registrado pelo painel de Contracheque & Consignados',
          repo.agoraIso()
        );
      }
    });

    tx();
    this.marcarAlteracao();
    return this.obterConsignado(atual.id)!;
  }

  public excluirConsignado(id: string): void {
    const repo = this.getRepo();
    repo.getDb().prepare('DELETE FROM consignados WHERE id = ?').run(id);
    this.marcarAlteracao();
  }

  public obterContrachequePorCompetencia(competencia: string): ContrachequeDetalhe | null {
    const repo = this.getRepo();
    const db = repo.getDb();
    const row = db
      .prepare('SELECT * FROM contracheques WHERE competencia = ?')
      .get(competencia) as ContrachequeRow | undefined;
    if (!row) return null;

    return this.montarDetalheContracheque(row);
  }

  private montarDetalheContracheque(row: ContrachequeRow): ContrachequeDetalhe {
    const repo = this.getRepo();
    const db = repo.getDb();
    const itensRows = db
      .prepare('SELECT * FROM contracheque_itens WHERE contracheque_id = ? ORDER BY ordem ASC')
      .all(row.id) as ContrachequeItemRow[];

    const itens: ItemContracheque[] = itensRows.map((i) => ({
      id: i.id,
      codigo: i.codigo,
      descricao: i.descricao,
      natureza: i.natureza,
      valor: i.valor,
      parcelaAtual: i.parcela_atual,
      totalParcelas: i.total_parcelas,
      consignadoId: i.consignado_id,
    }));

    const descontosOficiaisTotal = itens
      .filter((i) => i.natureza === 'desconto_oficial')
      .reduce((a, i) => a + i.valor, 0);
    const consignadosTotal = itens
      .filter((i) => i.natureza === 'consignado')
      .reduce((a, i) => a + i.valor, 0);
    const outrosDescontosTotal = itens
      .filter((i) => i.natureza === 'outro_desconto')
      .reduce((a, i) => a + i.valor, 0);

    const conta = row.conta_destino_id ? repo.obterConta(row.conta_destino_id) : null;

    return {
      id: row.id,
      competencia: row.competencia,
      dataRecebimento: row.data_recebimento,
      orgaoEmpregador: row.orgao_empregador,
      brutoTotal: row.bruto_total,
      descontosOficiaisTotal,
      consignadosTotal,
      outrosDescontosTotal,
      descontosTotal: row.descontos_total,
      liquidoTotal: row.liquido_total,
      contaDestinoId: row.conta_destino_id,
      contaDestinoNome: conta?.nome ?? null,
      lancamentoLiquidoId: row.lancamento_liquido_id,
      nomeArquivo: row.nome_arquivo,
      itens,
      createdAt: row.created_at,
    };
  }

  public obterPainelContracheque(competencia: string): PainelContrachequeData {
    const comp = mesRefSchema.parse(competencia);
    const repo = this.getRepo();
    const db = repo.getDb();

    const contrachequeAtual = this.obterContrachequePorCompetencia(comp);
    const consignados = this.listarConsignados(comp);
    const contasMap = new Map(repo.listarContas().map((c) => [c.id, c.nome]));

    const histRows = db
      .prepare('SELECT * FROM contracheques ORDER BY competencia DESC LIMIT 24')
      .all() as ContrachequeRow[];

    const historico = histRows.map((r) => ({
      id: r.id,
      competencia: r.competencia,
      dataRecebimento: r.data_recebimento,
      orgaoEmpregador: r.orgao_empregador,
      brutoTotal: r.bruto_total,
      consignadosTotal: r.consignados_total,
      descontosTotal: r.descontos_total,
      liquidoTotal: r.liquido_total,
      contaDestinoNome: r.conta_destino_id ? (contasMap.get(r.conta_destino_id) ?? null) : null,
    }));

    const analise = gerarAnaliseContracheque({
      competencia: comp,
      contracheque: contrachequeAtual,
      consignados,
    });

    return {
      contrachequeAtual,
      historico,
      consignados,
      analise,
    };
  }

  public async analisarContrachequePdf(
    entrada: EntradaAnaliseContrachequePdf
  ): Promise<PreviaContracheque> {
    const compAlvo = mesRefSchema.parse(entrada.competenciaAlvo);
    const buffer = Buffer.from(entrada.conteudoBase64, 'base64');
    const extraidoPdf = await extrairTextoPdfEmMemoria(buffer, entrada.senhaPdf);
    const anon = anonimizarTextoFatura(extraidoPdf.texto);

    const avisos: string[] = [];
    let usouIa = false;
    let custoIaUsdCents = 0;

    let competenciaDetectada = compAlvo;
    let orgaoDetectado = '';
    let brutoInformado: number | null = null;
    let descontosInformado: number | null = null;
    let liquidoInformado: number | null = null;
    let rubricasExtraidas = parsearContrachequeTextoLocal(extraidoPdf.texto, compAlvo).itens;

    if (this.ia.estaConfigurado() && this.ia.extrairContrachequePdf) {
      try {
        const resIa = await this.ia.extrairContrachequePdf(anon.textoAnonimizado, compAlvo);
        usouIa = true;
        custoIaUsdCents = resIa.custoUsdCents;
        competenciaDetectada = resIa.dados.competencia ?? compAlvo;
        orgaoDetectado = resIa.dados.orgaoEmpregador ?? '';
        brutoInformado = resIa.dados.brutoCentavos ?? null;
        descontosInformado = resIa.dados.descontosCentavos ?? null;
        liquidoInformado = resIa.dados.liquidoCentavos ?? null;
        rubricasExtraidas = resIa.dados.itens.map((i) => ({
          codigo: i.codigo ?? null,
          descricao: i.descricao,
          natureza: i.natureza,
          valorCentavos: i.valorCentavos,
          parcelaAtual: i.parcelaAtual ?? null,
          totalParcelas: i.totalParcelas ?? null,
        }));
      } catch (err) {
        const local = parsearContrachequeTextoLocal(extraidoPdf.texto, compAlvo);
        competenciaDetectada = local.competencia ?? compAlvo;
        orgaoDetectado = local.orgaoEmpregador ?? '';
        brutoInformado = local.brutoCentavos;
        descontosInformado = local.descontosCentavos;
        liquidoInformado = local.liquidoCentavos;
        rubricasExtraidas = local.itens;
        avisos.push(
          `Extração feita localmente (sem custo de IA): ${err instanceof Error ? err.message : 'verifique os itens abaixo.'}`
        );
      }
    } else {
      const local = parsearContrachequeTextoLocal(extraidoPdf.texto, compAlvo);
      competenciaDetectada = local.competencia ?? compAlvo;
      orgaoDetectado = local.orgaoEmpregador ?? '';
      brutoInformado = local.brutoCentavos;
      descontosInformado = local.descontosCentavos;
      liquidoInformado = local.liquidoCentavos;
      rubricasExtraidas = local.itens;
      avisos.push(
        'Leitura local realizada. Confira na tabela abaixo cada adicional, desconto oficial e consignado antes de confirmar (configure o Gemini em Configurações se quiser extração assistida por IA).'
      );
    }

    if (rubricasExtraidas.length === 0) {
      avisos.push(
        'Não identificamos linhas automaticamente neste layout de PDF — você pode adicionar as rubricas manualmente abaixo.'
      );
    }

    const consignadosAtivos = this.listarConsignados(competenciaDetectada).filter((c) => c.ativo);
    const usados = new Set<string>();

    const itens = rubricasExtraidas.map((r, idx) => {
      let vinculadoId: string | null = null;
      if (r.natureza === 'consignado') {
        const disponiveis = consignadosAtivos.filter((c) => !usados.has(c.id));
        const match = casarRubricaComConsignadoExistente(r, disponiveis);
        if (match) {
          vinculadoId = match.id;
          usados.add(match.id);
        }
      }

      return {
        idTemp: `hol-${idx}-${Date.now()}`,
        incluir: true,
        codigo: r.codigo,
        descricao: r.descricao,
        natureza: r.natureza,
        valor: r.valorCentavos,
        parcelaAtual: r.parcelaAtual,
        totalParcelas: r.totalParcelas,
        consignadoVinculadoId: vinculadoId,
      };
    });

    return {
      nomeArquivo: entrada.nomeArquivo,
      competenciaDetectada,
      orgaoEmpregadorDetectado: orgaoDetectado,
      brutoInformado,
      descontosInformado,
      liquidoInformado,
      itens,
      avisos,
      usouIa,
      custoIaUsdCents,
      anonimizacao: usouIa
        ? {
            itensRemovidos: anon.itensRemovidos,
            tiposRemovidos: anon.tiposRemovidos,
          }
        : null,
    };
  }

  public confirmarContracheque(entrada: EntradaConfirmarContracheque): ContrachequeDetalhe {
    const dados = confirmarContrachequeSchema.parse(entrada);
    const repo = this.getRepo();
    const db = repo.getDb();
    const agora = repo.agoraIso();
    const hoje = repo.hoje();

    if (dados.lancarLiquidoNaConta && dados.contaDestinoId) {
      const conta = repo.obterConta(dados.contaDestinoId);
      if (!conta) {
        throw new Error('Conta selecionada para receber o salário líquido não encontrada.');
      }
    }

    const brutoTotal = dados.itens
      .filter((i) => i.natureza === 'provento')
      .reduce((a, i) => a + i.valor, 0);
    const consignadosTotal = dados.itens
      .filter((i) => i.natureza === 'consignado')
      .reduce((a, i) => a + i.valor, 0);
    const descontosTotal = dados.itens
      .filter((i) => i.natureza !== 'provento')
      .reduce((a, i) => a + i.valor, 0);
    const liquidoTotal = Math.max(0, brutoTotal - descontosTotal);

    const tx = db.transaction(() => {
      const existente = db
        .prepare('SELECT * FROM contracheques WHERE competencia = ?')
        .get(dados.competencia) as ContrachequeRow | undefined;

      const contrachequeId = existente?.id ?? crypto.randomUUID();
      let lancamentoLiquidoId = existente?.lancamento_liquido_id ?? null;

      // 1. Criar ou atualizar lançamento do Salário Líquido na conta (ex.: Caixa)
      if (dados.lancarLiquidoNaConta && dados.contaDestinoId && liquidoTotal > 0) {
        const descSalario = `Salário Líquido — Contracheque ${formatarMesCurtoBR(dados.competencia)}`;
        const catSalario = repo.obterCategoria('cat-salario');
        const statusLanc = dados.dataRecebimento <= hoje ? 'confirmado' : 'previsto';

        const lancExistente = lancamentoLiquidoId
          ? repo.obterLancamentoPorId(lancamentoLiquidoId)
          : null;

        if (lancExistente) {
          db.prepare(
            `UPDATE lancamentos
             SET data = ?, descricao = ?, valor = ?, conta_id = ?, categoria_id = ?, status = ?
             WHERE id = ?`
          ).run(
            dados.dataRecebimento,
            descSalario,
            liquidoTotal,
            dados.contaDestinoId,
            catSalario?.id ?? null,
            statusLanc,
            lancExistente.id
          );
        } else {
          lancamentoLiquidoId = crypto.randomUUID();
          db.prepare(
            `INSERT INTO lancamentos
             (id, data, descricao, valor, tipo, conta_id, categoria_id, classificacao, status, fonte, observacao, created_at)
             VALUES (?, ?, ?, ?, 'receita', ?, ?, NULL, ?, 'importado', ?, ?)`
          ).run(
            lancamentoLiquidoId,
            dados.dataRecebimento,
            descSalario,
            liquidoTotal,
            dados.contaDestinoId,
            catSalario?.id ?? null,
            statusLanc,
            `Bruto: ${(brutoTotal / 100).toFixed(2)} | Consignados: ${(consignadosTotal / 100).toFixed(2)}`,
            agora
          );
        }
      }

      // 2. Atualizar renda de referência se marcado
      if (dados.atualizarRendaReferencia && liquidoTotal > 0) {
        db.prepare('UPDATE configuracoes SET renda_referencia = ? WHERE id = 1').run(liquidoTotal);
      }

      // 3. Upsert do cabeçalho do contracheque
      if (existente) {
        db.prepare(
          `UPDATE contracheques
           SET data_recebimento = ?, orgao_empregador = ?, bruto_total = ?, descontos_total = ?,
               consignados_total = ?, liquido_total = ?, conta_destino_id = ?, lancamento_liquido_id = ?,
               nome_arquivo = ?
           WHERE id = ?`
        ).run(
          dados.dataRecebimento,
          dados.orgaoEmpregador,
          brutoTotal,
          descontosTotal,
          consignadosTotal,
          liquidoTotal,
          dados.contaDestinoId,
          lancamentoLiquidoId,
          dados.nomeArquivo ?? existente.nome_arquivo,
          contrachequeId
        );
        db.prepare('DELETE FROM contracheque_itens WHERE contracheque_id = ?').run(contrachequeId);
      } else {
        db.prepare(
          `INSERT INTO contracheques
           (id, competencia, data_recebimento, orgao_empregador, bruto_total, descontos_total,
            consignados_total, liquido_total, conta_destino_id, lancamento_liquido_id, nome_arquivo, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          contrachequeId,
          dados.competencia,
          dados.dataRecebimento,
          dados.orgaoEmpregador,
          brutoTotal,
          descontosTotal,
          consignadosTotal,
          liquidoTotal,
          dados.contaDestinoId,
          lancamentoLiquidoId,
          dados.nomeArquivo ?? null,
          agora
        );
      }

      // 4. Processar itens e atualizar/criar contratos de consignados
      const insertItem = db.prepare(
        `INSERT INTO contracheque_itens
         (id, contracheque_id, codigo, descricao, natureza, valor, parcela_atual, total_parcelas, consignado_id, ordem)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      dados.itens.forEach((item, idx) => {
        let consignadoId: string | null = null;

        if (item.natureza === 'consignado') {
          if (item.consignadoVinculadoId) {
            const consRow = db
              .prepare('SELECT * FROM consignados WHERE id = ?')
              .get(item.consignadoVinculadoId) as ConsignadoRow | undefined;

            if (consRow) {
              consignadoId = consRow.id;
              const novaParcelaAtual =
                item.parcelaAtual !== null
                  ? item.parcelaAtual
                  : !consRow.ultima_competencia || dados.competencia > consRow.ultima_competencia
                    ? Math.min(consRow.total_parcelas, consRow.parcela_atual + 1)
                    : consRow.parcela_atual;
              const novoTotalParcelas = item.totalParcelas ?? consRow.total_parcelas;
              const aindaAtivo = novaParcelaAtual < novoTotalParcelas ? 1 : 0;
              const ultimaComp =
                !consRow.ultima_competencia || dados.competencia > consRow.ultima_competencia
                  ? dados.competencia
                  : consRow.ultima_competencia;

              db.prepare(
                `UPDATE consignados
                 SET valor_parcela = ?, parcela_atual = ?, total_parcelas = ?,
                     codigo_rubrica = COALESCE(?, codigo_rubrica),
                     ultima_competencia = ?, ativo = ?
                 WHERE id = ?`
              ).run(
                item.valor,
                novaParcelaAtual,
                novoTotalParcelas,
                item.codigo || null,
                ultimaComp,
                aindaAtivo,
                consRow.id
              );
            }
          }

          // Se não estava vinculado a um contrato existente, cria automaticamente o contrato de consignado!
          if (!consignadoId) {
            consignadoId = crypto.randomUUID();
            const pAtual = item.parcelaAtual ?? 1;
            const pTotal = Math.max(pAtual, item.totalParcelas ?? Math.max(12, pAtual));
            const aindaAtivo = pAtual < pTotal ? 1 : 0;

            db.prepare(
              `INSERT INTO consignados
               (id, nome, instituicao, codigo_rubrica, valor_parcela, parcela_atual, total_parcelas,
                juros_mensal_bps, saldo_devedor_manual, ultima_competencia, ativo, observacao, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, 180, NULL, ?, ?, NULL, ?)`
            ).run(
              consignadoId,
              item.descricao,
              extrairInstituicaoDeDescricao(item.descricao),
              item.codigo || null,
              item.valor,
              pAtual,
              pTotal,
              dados.competencia,
              aindaAtivo,
              agora
            );
          }
        }

        insertItem.run(
          crypto.randomUUID(),
          contrachequeId,
          item.codigo || null,
          item.descricao,
          item.natureza,
          item.valor,
          item.parcelaAtual,
          item.totalParcelas,
          consignadoId,
          idx
        );
      });

      return contrachequeId;
    });

    tx();
    this.marcarAlteracao();
    return this.obterContrachequePorCompetencia(dados.competencia)!;
  }

  public excluirContracheque(id: string): void {
    const repo = this.getRepo();
    const db = repo.getDb();
    const row = db
      .prepare('SELECT * FROM contracheques WHERE id = ?')
      .get(id) as ContrachequeRow | undefined;
    if (!row) throw new Error('Contracheque não encontrado.');

    const tx = db.transaction(() => {
      if (row.lancamento_liquido_id) {
        db.prepare('DELETE FROM lancamentos WHERE id = ?').run(row.lancamento_liquido_id);
      }
      db.prepare('DELETE FROM contracheques WHERE id = ?').run(id);
    });
    tx();
    this.marcarAlteracao();
  }
}

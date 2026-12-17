import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import type {
  Cartao,
  Categoria,
  ConfiguracaoUsuario,
  Conta,
  DetalhesFaturaCartao,
  DuracaoRecorrencia,
  Fatura,
  FaturaComTotais,
  FiltroExtrato,
  Lancamento,
  LancamentoEnriquecido,
  Recorrencia,
  ResumoInicio,
} from '@/compartilhado/tipos';
import {
  atualizarConfigSchema,
  alterarCompetenciaFaturaSchema,
  confirmarLancamentoDetalhadoSchema,
  criarCartaoSchema,
  criarCategoriaSchema,
  criarContaSchema,
  criarLancamentoSchema,
  editarCartaoSchema,
  editarCategoriaSchema,
  editarContaSchema,
  editarLancamentoSchema,
  excluirFaturaCompletaSchema,
  excluirLancamentoSchema,
  moverFaturaCartaoSchema,
  pagarFaturaSchema,
  transferirSchema,
} from '@/compartilhado/esquemas';
import { extrairPartesData, hojeSaoPaulo, somarMeses } from '@/dominio/datas';
import {
  calcularFaturaParaCompra,
  calcularFaturaPorMesReferencia,
  calcularLimiteCartao,
  calcularStatusFatura,
  calcularTotaisFatura,
  montarFaturaComTotais,
  selecionarFaturaParaPagar,
  type CicloFatura,
} from '@/dominio/fatura';
import { gerarCronogramaParcelas } from '@/dominio/parcelas';
import { gerarDatasRecorrencia } from '@/dominio/recorrencia';
import { calcularSaldoConta } from '@/dominio/saldos';
import { calcularTermometro } from '@/dominio/termometro';
import { filtrarExtratoMes, type ResultadoExtrato } from '@/dominio/extrato';
import {
  verificarBloqueioExclusaoCartao,
  verificarBloqueioExclusaoConta,
} from '@/dominio/exclusao';
import {
  formatarRotaCategoria,
  ordenarCategoriasHierarquicamente,
} from '@/dominio/categoriasPadrao';
import { inicializarBanco } from './schema';

export interface ProvedorRelogio {
  agora: () => Date;
}

const RELOGIO_PADRAO: ProvedorRelogio = {
  agora: () => new Date(),
};

interface ConfigRow {
  id: number;
  nome: string;
  renda_referencia: number;
  tema: ConfiguracaoUsuario['tema'];
  tom_ia: ConfiguracaoUsuario['tomIa'];
  provedor_ia: 'gemini' | 'anthropic';
  limite_mensal_ia_usd_cents: number;
  nome_dispositivo: string;
  device_id: string;
  ultima_versao_sync: number;
  ultimo_hash_sync: string | null;
  ultima_sync_em: string | null;
  alteracoes_pendentes: number;
}

interface ContaRow {
  id: string;
  nome: string;
  banco: Conta['banco'];
  tipo: Conta['tipo'];
  saldo_inicial: number;
  data_saldo_inicial: string;
  saldo_conferido_em: string;
  created_at: string;
}

interface CartaoRow {
  id: string;
  nome: string;
  banco: Cartao['banco'];
  bandeira: Cartao['bandeira'];
  limite: number;
  dia_fechamento: number;
  dia_vencimento: number;
  conta_pagamento_id: string | null;
  created_at: string;
}

interface FaturaRow {
  id: string;
  cartao_id: string;
  mes_referencia: string;
  fechamento: string;
  vencimento: string;
  status: Fatura['status'];
  created_at: string;
}

interface CategoriaRow {
  id: string;
  parent_id: string | null;
  nome: string;
  tipo: Categoria['tipo'];
  icone: string;
  cor: string;
  classificacao: Categoria['classificacao'];
  limite_mensal: number | null;
  padrao: number;
}

interface RecorrenciaRow {
  id: string;
  descricao: string;
  valor: number;
  tipo: Recorrencia['tipo'];
  categoria_id: string | null;
  conta_id: string | null;
  cartao_id: string | null;
  dia_do_mes: number;
  inicio: string;
  duracao: DuracaoRecorrencia;
  gerado_ate: string | null;
  ativa: number;
  created_at: string;
}

interface LancamentoRow {
  id: string;
  data: string;
  descricao: string;
  valor: number;
  tipo: Lancamento['tipo'];
  conta_id: string | null;
  cartao_id: string | null;
  conta_destino_id: string | null;
  fatura_id: string | null;
  categoria_id: string | null;
  classificacao: Lancamento['classificacao'];
  status: Lancamento['status'];
  fonte: Lancamento['fonte'];
  grupo_parcelas_id: string | null;
  parcela_numero: number | null;
  parcela_total: number | null;
  recorrencia_id: string | null;
  observacao: string | null;
  created_at: string;
}

function mapConfig(r: ConfigRow): ConfiguracaoUsuario & { provedorIa: 'gemini' | 'anthropic' } {
  return {
    id: r.id,
    nome: r.nome,
    rendaReferencia: r.renda_referencia,
    tema: r.tema,
    tomIa: r.tom_ia,
    provedorIa: r.provedor_ia,
    limiteMensalIaUsdCents: r.limite_mensal_ia_usd_cents,
    nomeDispositivo: r.nome_dispositivo,
    deviceId: r.device_id,
    ultimaVersaoSync: r.ultima_versao_sync,
    ultimoHashSync: r.ultimo_hash_sync,
    ultimaSyncEm: r.ultima_sync_em,
    alteracoesPendentes: r.alteracoes_pendentes === 1,
  };
}

function mapConta(r: ContaRow): Conta {
  return {
    id: r.id,
    nome: r.nome,
    banco: r.banco,
    tipo: r.tipo,
    saldoInicial: r.saldo_inicial,
    dataSaldoInicial: r.data_saldo_inicial,
    saldoConferidoEm: r.saldo_conferido_em,
    createdAt: r.created_at,
  };
}

function mapCartao(r: CartaoRow): Cartao {
  return {
    id: r.id,
    nome: r.nome,
    banco: r.banco,
    bandeira: r.bandeira,
    limite: r.limite,
    diaFechamento: r.dia_fechamento,
    diaVencimento: r.dia_vencimento,
    contaPagamentoId: r.conta_pagamento_id,
    createdAt: r.created_at,
  };
}

function mapFatura(r: FaturaRow): Fatura {
  return {
    id: r.id,
    cartaoId: r.cartao_id,
    mesReferencia: r.mes_referencia,
    fechamento: r.fechamento,
    vencimento: r.vencimento,
    status: r.status,
    createdAt: r.created_at,
  };
}

function mapCategoria(r: CategoriaRow): Categoria {
  return {
    id: r.id,
    parentId: r.parent_id ?? null,
    nome: r.nome,
    tipo: r.tipo,
    icone: r.icone,
    cor: r.cor,
    classificacao: r.classificacao,
    limiteMensal: r.limite_mensal,
    padrao: r.padrao === 1,
  };
}

function mapRecorrencia(r: RecorrenciaRow): Recorrencia {
  return {
    id: r.id,
    descricao: r.descricao,
    valor: r.valor,
    tipo: r.tipo,
    categoriaId: r.categoria_id,
    contaId: r.conta_id,
    cartaoId: r.cartao_id,
    diaDoMes: r.dia_do_mes,
    inicio: r.inicio,
    duracao: r.duracao,
    geradoAte: r.gerado_ate,
    ativa: r.ativa === 1,
    createdAt: r.created_at,
  };
}

function mapLancamento(r: LancamentoRow): Lancamento {
  return {
    id: r.id,
    data: r.data,
    descricao: r.descricao,
    valor: r.valor,
    tipo: r.tipo,
    contaId: r.conta_id,
    cartaoId: r.cartao_id,
    contaDestinoId: r.conta_destino_id,
    faturaId: r.fatura_id,
    categoriaId: r.categoria_id,
    classificacao: r.classificacao,
    status: r.status,
    fonte: r.fonte,
    grupoParcelasId: r.grupo_parcelas_id,
    parcelaNumero: r.parcela_numero,
    parcelaTotal: r.parcela_total,
    recorrenciaId: r.recorrencia_id,
    observacao: r.observacao,
    createdAt: r.created_at,
  };
}

export class RepositorioDelogoFin {
  private db: Database.Database;
  private relogio: ProvedorRelogio;
  private aoAlterar?: () => void;

  constructor(
    dbOrPath: Database.Database | string,
    relogio: ProvedorRelogio = RELOGIO_PADRAO,
    aoAlterar?: () => void
  ) {
    this.db = typeof dbOrPath === 'string' ? new Database(dbOrPath) : dbOrPath;
    this.relogio = relogio;
    this.aoAlterar = aoAlterar;
    inicializarBanco(this.db);
  }

  public getDb(): Database.Database {
    return this.db;
  }

  public fechar(): void {
    if (this.db.open) {
      this.db.close();
    }
  }

  public hoje(): string {
    return hojeSaoPaulo(this.relogio.agora());
  }

  public agoraIso(): string {
    return this.relogio.agora().toISOString();
  }

  private marcarAlteracaoPendente(): void {
    this.db.prepare('UPDATE configuracoes SET alteracoes_pendentes = 1 WHERE id = 1').run();
    this.aoAlterar?.();
  }

  // ==================== CONFIGURAÇÕES ====================

  public obterConfig(): ConfiguracaoUsuario & { provedorIa: 'gemini' | 'anthropic' } {
    const row = this.db
      .prepare('SELECT * FROM configuracoes WHERE id = 1')
      .get() as ConfigRow;
    return mapConfig(row);
  }

  public atualizarConfig(
    entrada: unknown
  ): ConfiguracaoUsuario & { provedorIa: 'gemini' | 'anthropic' } {
    const dados = atualizarConfigSchema.parse(entrada);
    const atual = this.obterConfig();

    this.db
      .prepare(
        `UPDATE configuracoes
         SET nome = ?, renda_referencia = ?, tema = ?, nome_dispositivo = ?, limite_mensal_ia_usd_cents = ?
         WHERE id = 1`
      )
      .run(
        dados.nome ?? atual.nome,
        dados.rendaReferencia ?? atual.rendaReferencia,
        dados.tema ?? atual.tema,
        dados.nomeDispositivo ?? atual.nomeDispositivo,
        dados.limiteMensalIaUsdCents ?? atual.limiteMensalIaUsdCents
      );

    this.marcarAlteracaoPendente();
    return this.obterConfig();
  }

  public atualizarProvedorIa(provedor: 'gemini' | 'anthropic'): void {
    this.db
      .prepare('UPDATE configuracoes SET provedor_ia = ? WHERE id = 1')
      .run(provedor);
    this.marcarAlteracaoPendente();
  }

  public atualizarMetadadosSync(params: {
    ultimaVersaoSync: number;
    ultimoHashSync: string | null;
    ultimaSyncEm: string | null;
    alteracoesPendentes: boolean;
  }): void {
    this.db
      .prepare(
        `UPDATE configuracoes
         SET ultima_versao_sync = ?, ultimo_hash_sync = ?, ultima_sync_em = ?, alteracoes_pendentes = ?
         WHERE id = 1`
      )
      .run(
        params.ultimaVersaoSync,
        params.ultimoHashSync,
        params.ultimaSyncEm,
        params.alteracoesPendentes ? 1 : 0
      );
  }

  public obterContagemResumo(): { contas: number; cartoes: number; lancamentos: number } {
    const contas = (this.db.prepare('SELECT COUNT(*) as c FROM contas').get() as { c: number }).c;
    const cartoes = (this.db.prepare('SELECT COUNT(*) as c FROM cartoes').get() as { c: number }).c;
    const lancamentos = (
      this.db.prepare('SELECT COUNT(*) as c FROM lancamentos').get() as { c: number }
    ).c;
    return { contas, cartoes, lancamentos };
  }

  // ==================== CONTAS ====================

  public listarContas(): Conta[] {
    const rows = this.db
      .prepare('SELECT * FROM contas ORDER BY nome COLLATE NOCASE ASC')
      .all() as ContaRow[];
    return rows.map(mapConta);
  }

  public obterConta(id: string): Conta | null {
    const row = this.db.prepare('SELECT * FROM contas WHERE id = ?').get(id) as
      | ContaRow
      | undefined;
    return row ? mapConta(row) : null;
  }

  public criarConta(entrada: unknown): Conta {
    const dados = criarContaSchema.parse(entrada);
    const id = crypto.randomUUID();
    const agora = this.agoraIso();

    this.db
      .prepare(
        `INSERT INTO contas (id, nome, banco, tipo, saldo_inicial, data_saldo_inicial, saldo_conferido_em, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        dados.nome,
        dados.banco,
        dados.tipo,
        dados.saldoInicial,
        dados.dataSaldoInicial,
        agora,
        agora
      );

    this.marcarAlteracaoPendente();
    return this.obterConta(id)!;
  }

  public editarConta(entrada: unknown): Conta {
    const dados = editarContaSchema.parse(entrada);
    const atual = this.obterConta(dados.id);
    if (!atual) {
      throw new Error('Conta não encontrada.');
    }

    const alterouSaldo =
      dados.saldoInicial !== atual.saldoInicial ||
      dados.dataSaldoInicial !== atual.dataSaldoInicial ||
      dados.atualizarConferenciaSaldo === true;

    const novoConferidoEm = alterouSaldo ? this.agoraIso() : atual.saldoConferidoEm;

    this.db
      .prepare(
        `UPDATE contas
         SET nome = ?, banco = ?, tipo = ?, saldo_inicial = ?, data_saldo_inicial = ?, saldo_conferido_em = ?
         WHERE id = ?`
      )
      .run(
        dados.nome,
        dados.banco,
        dados.tipo,
        dados.saldoInicial,
        dados.dataSaldoInicial,
        novoConferidoEm,
        dados.id
      );

    this.marcarAlteracaoPendente();
    return this.obterConta(dados.id)!;
  }

  public excluirConta(id: string): void {
    const atual = this.obterConta(id);
    if (!atual) throw new Error('Conta não encontrada.');

    const lancamentos = this.listarTodosLancamentos();
    const verificacao = verificarBloqueioExclusaoConta(id, lancamentos);
    if (!verificacao.permitido) {
      throw new Error(verificacao.motivo!);
    }

    this.db.prepare('DELETE FROM contas WHERE id = ?').run(id);
    this.marcarAlteracaoPendente();
  }

  // ==================== CARTÕES E FATURAS ====================

  public listarCartoes(): Cartao[] {
    const rows = this.db
      .prepare('SELECT * FROM cartoes ORDER BY nome COLLATE NOCASE ASC')
      .all() as CartaoRow[];
    return rows.map(mapCartao);
  }

  public obterCartao(id: string): Cartao | null {
    const row = this.db.prepare('SELECT * FROM cartoes WHERE id = ?').get(id) as
      | CartaoRow
      | undefined;
    return row ? mapCartao(row) : null;
  }

  public criarCartao(entrada: unknown): Cartao {
    const dados = criarCartaoSchema.parse(entrada);
    const id = crypto.randomUUID();
    const agora = this.agoraIso();

    this.db
      .prepare(
        `INSERT INTO cartoes (id, nome, banco, bandeira, limite, dia_fechamento, dia_vencimento, conta_pagamento_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        dados.nome,
        dados.banco,
        dados.bandeira,
        dados.limite,
        dados.diaFechamento,
        dados.diaVencimento,
        dados.contaPagamentoId,
        agora
      );

    this.marcarAlteracaoPendente();
    return this.obterCartao(id)!;
  }

  public editarCartao(entrada: unknown): Cartao {
    const dados = editarCartaoSchema.parse(entrada);
    const atual = this.obterCartao(dados.id);
    if (!atual) throw new Error('Cartão não encontrado.');

    this.db
      .prepare(
        `UPDATE cartoes
         SET nome = ?, banco = ?, bandeira = ?, limite = ?, dia_fechamento = ?, dia_vencimento = ?, conta_pagamento_id = ?
         WHERE id = ?`
      )
      .run(
        dados.nome,
        dados.banco,
        dados.bandeira,
        dados.limite,
        dados.diaFechamento,
        dados.diaVencimento,
        dados.contaPagamentoId,
        dados.id
      );

    this.marcarAlteracaoPendente();
    return this.obterCartao(dados.id)!;
  }

  public excluirCartao(id: string): void {
    const atual = this.obterCartao(id);
    if (!atual) throw new Error('Cartão não encontrado.');

    const faturas = this.listarFaturasPorCartao(id);
    const lancamentos = this.listarTodosLancamentos();
    const verificacao = verificarBloqueioExclusaoCartao(id, faturas, lancamentos);
    if (!verificacao.permitido) {
      throw new Error(verificacao.motivo!);
    }

    this.db.prepare('DELETE FROM cartoes WHERE id = ?').run(id);
    this.marcarAlteracaoPendente();
  }

  public listarFaturas(): Fatura[] {
    const rows = this.db
      .prepare('SELECT * FROM faturas ORDER BY mes_referencia ASC')
      .all() as FaturaRow[];
    return rows.map(mapFatura);
  }

  public listarFaturasPorCartao(cartaoId: string): Fatura[] {
    const rows = this.db
      .prepare('SELECT * FROM faturas WHERE cartao_id = ? ORDER BY mes_referencia ASC')
      .all(cartaoId) as FaturaRow[];
    return rows.map(mapFatura);
  }

  private garantirFatura(cartaoId: string, ciclo: CicloFatura): Fatura {
    const existente = this.db
      .prepare('SELECT * FROM faturas WHERE cartao_id = ? AND mes_referencia = ?')
      .get(cartaoId, ciclo.mesReferencia) as FaturaRow | undefined;

    if (existente) {
      return mapFatura(existente);
    }

    const id = crypto.randomUUID();
    const agora = this.agoraIso();
    const statusInicial = this.hoje() >= ciclo.fechamento ? 'fechada' : 'aberta';

    this.db
      .prepare(
        `INSERT OR IGNORE INTO faturas (id, cartao_id, mes_referencia, fechamento, vencimento, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        cartaoId,
        ciclo.mesReferencia,
        ciclo.fechamento,
        ciclo.vencimento,
        statusInicial,
        agora
      );

    const salva = this.db
      .prepare('SELECT * FROM faturas WHERE cartao_id = ? AND mes_referencia = ?')
      .get(cartaoId, ciclo.mesReferencia) as FaturaRow;
    return mapFatura(salva);
  }

  public recomputarStatusFatura(faturaId: string): FaturaComTotais | null {
    const row = this.db.prepare('SELECT * FROM faturas WHERE id = ?').get(faturaId) as
      | FaturaRow
      | undefined;
    if (!row) return null;

    const fatura = mapFatura(row);
    const lancsRows = this.db
      .prepare('SELECT * FROM lancamentos WHERE fatura_id = ?')
      .all(faturaId) as LancamentoRow[];
    const lancs = lancsRows.map(mapLancamento);

    const totais = calcularTotaisFatura(lancs);
    const novoStatus = calcularStatusFatura(
      fatura,
      totais.totalLiquido,
      totais.totalPago,
      this.hoje()
    );

    if (novoStatus !== fatura.status) {
      this.db
        .prepare('UPDATE faturas SET status = ? WHERE id = ?')
        .run(novoStatus, faturaId);
    }

    return {
      ...fatura,
      status: novoStatus,
      ...totais,
    };
  }

  public listarFaturasComTotaisPorCartao(cartaoId: string): FaturaComTotais[] {
    const faturas = this.listarFaturasPorCartao(cartaoId);
    const lancamentos = this.listarTodosLancamentos();
    const hoje = this.hoje();

    return faturas.map((f) => {
      const daFatura = lancamentos.filter((l) => l.faturaId === f.id);
      return montarFaturaComTotais(f, daFatura, hoje);
    });
  }

  public obterDetalhesFatura(faturaId: string): DetalhesFaturaCartao {
    const fatura = this.recomputarStatusFatura(faturaId);
    if (!fatura) throw new Error('Fatura não encontrada.');
    const cartao = this.obterCartao(fatura.cartaoId);
    if (!cartao) throw new Error('Cartão da fatura não encontrado.');
    const itens = this.listarLancamentosEnriquecidos().filter((l) => l.faturaId === faturaId);
    return { fatura, cartao, itens };
  }

  private diferencaMeses(mesBase: string, mesAlvo: string): number {
    const aAno = Number.parseInt(mesBase.slice(0, 4), 10);
    const aMes = Number.parseInt(mesBase.slice(5, 7), 10);
    const bAno = Number.parseInt(mesAlvo.slice(0, 4), 10);
    const bMes = Number.parseInt(mesAlvo.slice(5, 7), 10);
    return (bAno - aAno) * 12 + (bMes - aMes);
  }

  private removerFaturaSeVazia(faturaId: string): void {
    const c = (
      this.db
        .prepare('SELECT COUNT(*) as c FROM lancamentos WHERE fatura_id = ?')
        .get(faturaId) as { c: number }
    ).c;
    if (c === 0) {
      this.db.prepare('DELETE FROM faturas WHERE id = ?').run(faturaId);
    } else {
      this.recomputarStatusFatura(faturaId);
    }
  }

  public moverFaturaParaOutroCartao(entrada: unknown): {
    movidos: number;
    faturaDestinoId: string;
  } {
    const dados = moverFaturaCartaoSchema.parse(entrada);
    const origRow = this.db
      .prepare('SELECT * FROM faturas WHERE id = ?')
      .get(dados.faturaOrigemId) as FaturaRow | undefined;
    if (!origRow) throw new Error('Fatura de origem não encontrada.');

    const cartaoDestino = this.obterCartao(dados.cartaoDestinoId);
    if (!cartaoDestino) throw new Error('Cartão de destino não encontrado.');

    const mesAlvo = dados.mesReferenciaDestino ?? origRow.mes_referencia;
    if (cartaoDestino.id === origRow.cartao_id && mesAlvo === origRow.mes_referencia) {
      throw new Error('Selecione outro cartão ou outro mês de referência para mover a fatura.');
    }

    const tx = this.db.transaction(() => {
      const cicloDestino = calcularFaturaPorMesReferencia(
        mesAlvo,
        cartaoDestino.diaFechamento,
        cartaoDestino.diaVencimento
      );
      const faturaDestino = this.garantirFatura(cartaoDestino.id, cicloDestino);

      const lancsFatura = this.db
        .prepare('SELECT * FROM lancamentos WHERE fatura_id = ?')
        .all(origRow.id) as LancamentoRow[];

      const faturasAfetadas = new Set<string>([faturaDestino.id]);
      const faturasOriginaisParaLimpar = new Set<string>([origRow.id]);
      const gruposParcelasIds = new Set<string>();
      const recorrenciasIds = new Set<string>();
      let movidos = 0;

      for (const l of lancsFatura) {
        if (l.grupo_parcelas_id) gruposParcelasIds.add(l.grupo_parcelas_id);
        if (l.recorrencia_id) recorrenciasIds.add(l.recorrencia_id);

        if (l.cartao_id !== null) {
          this.db
            .prepare('UPDATE lancamentos SET cartao_id = ?, fatura_id = ? WHERE id = ?')
            .run(cartaoDestino.id, faturaDestino.id, l.id);
        } else {
          // pagamento_fatura vinculado à conta bancária
          this.db
            .prepare('UPDATE lancamentos SET fatura_id = ? WHERE id = ?')
            .run(faturaDestino.id, l.id);
        }
        movidos += 1;
      }

      if (dados.moverParcelasFuturas && gruposParcelasIds.size > 0) {
        const faturasMap = new Map(this.listarFaturas().map((f) => [f.id, f]));

        for (const gid of gruposParcelasIds) {
          this.db
            .prepare('UPDATE grupos_parcelas SET cartao_id = ? WHERE id = ?')
            .run(cartaoDestino.id, gid);

          const irmaos = this.db
            .prepare('SELECT * FROM lancamentos WHERE grupo_parcelas_id = ? AND fatura_id != ?')
            .all(gid, faturaDestino.id) as LancamentoRow[];

          for (const irmao of irmaos) {
            const fatAntiga = irmao.fatura_id ? faturasMap.get(irmao.fatura_id) : null;
            const offset = fatAntiga
              ? this.diferencaMeses(origRow.mes_referencia, fatAntiga.mesReferencia)
              : 0;
            const novoMesIrmao = somarMeses(mesAlvo, offset);
            const cicloIrmao = calcularFaturaPorMesReferencia(
              novoMesIrmao,
              cartaoDestino.diaFechamento,
              cartaoDestino.diaVencimento
            );
            const fatDestIrmao = this.garantirFatura(cartaoDestino.id, cicloIrmao);
            if (irmao.fatura_id) faturasOriginaisParaLimpar.add(irmao.fatura_id);
            faturasAfetadas.add(fatDestIrmao.id);

            this.db
              .prepare('UPDATE lancamentos SET cartao_id = ?, fatura_id = ? WHERE id = ?')
              .run(cartaoDestino.id, fatDestIrmao.id, irmao.id);
            movidos += 1;
          }
        }
      }

      if (cartaoDestino.id !== origRow.cartao_id && recorrenciasIds.size > 0) {
        for (const rid of recorrenciasIds) {
          this.db
            .prepare('UPDATE recorrencias SET cartao_id = ? WHERE id = ? AND cartao_id IS NOT NULL')
            .run(cartaoDestino.id, rid);
        }
      }

      for (const fidOrig of faturasOriginaisParaLimpar) {
        if (fidOrig !== faturaDestino.id) {
          this.removerFaturaSeVazia(fidOrig);
        }
      }
      for (const fidDest of faturasAfetadas) {
        this.recomputarStatusFatura(fidDest);
      }

      return { movidos, faturaDestinoId: faturaDestino.id };
    });

    const resultado = tx();
    this.marcarAlteracaoPendente();
    return resultado;
  }

  public alterarCompetenciaFatura(entrada: unknown): FaturaComTotais {
    const dados = alterarCompetenciaFaturaSchema.parse(entrada);
    const origRow = this.db
      .prepare('SELECT * FROM faturas WHERE id = ?')
      .get(dados.faturaId) as FaturaRow | undefined;
    if (!origRow) throw new Error('Fatura não encontrada.');

    const { faturaDestinoId } = this.moverFaturaParaOutroCartao({
      faturaOrigemId: origRow.id,
      cartaoDestinoId: origRow.cartao_id,
      mesReferenciaDestino: dados.novoMesReferencia,
      moverParcelasFuturas: true,
    });

    return this.recomputarStatusFatura(faturaDestinoId)!;
  }

  public excluirFaturaCompleta(entrada: unknown): { removidos: number } {
    const dados = excluirFaturaCompletaSchema.parse(entrada);
    const origRow = this.db
      .prepare('SELECT * FROM faturas WHERE id = ?')
      .get(dados.faturaId) as FaturaRow | undefined;
    if (!origRow) throw new Error('Fatura não encontrada.');

    const tx = this.db.transaction(() => {
      let removidos = 0;
      const faturasParaChecar = new Set<string>();

      if (dados.incluirParcelasFuturas) {
        const grupos = this.db
          .prepare(
            'SELECT DISTINCT grupo_parcelas_id FROM lancamentos WHERE fatura_id = ? AND grupo_parcelas_id IS NOT NULL'
          )
          .all(origRow.id) as Array<{ grupo_parcelas_id: string }>;

        for (const g of grupos) {
          const outrasFats = this.db
            .prepare('SELECT DISTINCT fatura_id FROM lancamentos WHERE grupo_parcelas_id = ? AND fatura_id IS NOT NULL')
            .all(g.grupo_parcelas_id) as Array<{ fatura_id: string }>;
          for (const f of outrasFats) {
            if (f.fatura_id !== origRow.id) faturasParaChecar.add(f.fatura_id);
          }

          const delGrp = this.db
            .prepare('DELETE FROM lancamentos WHERE grupo_parcelas_id = ?')
            .run(g.grupo_parcelas_id);
          removidos += delGrp.changes;
          this.db.prepare('DELETE FROM grupos_parcelas WHERE id = ?').run(g.grupo_parcelas_id);
        }
      }

      const delResto = this.db
        .prepare('DELETE FROM lancamentos WHERE fatura_id = ?')
        .run(origRow.id);
      removidos += delResto.changes;

      this.db.prepare('DELETE FROM faturas WHERE id = ?').run(origRow.id);

      for (const fid of faturasParaChecar) {
        this.removerFaturaSeVazia(fid);
      }

      return removidos;
    });

    const removidos = tx();
    this.marcarAlteracaoPendente();
    return { removidos };
  }

  // ==================== CATEGORIAS ====================

  public listarCategorias(): Categoria[] {
    const rows = this.db
      .prepare('SELECT * FROM categorias')
      .all() as CategoriaRow[];
    return ordenarCategoriasHierarquicamente(rows.map(mapCategoria));
  }

  public obterCategoria(id: string): Categoria | null {
    const row = this.db.prepare('SELECT * FROM categorias WHERE id = ?').get(id) as
      | CategoriaRow
      | undefined;
    return row ? mapCategoria(row) : null;
  }

  private validarParentCategoria(
    parentId: string | null | undefined,
    tipo: Categoria['tipo'],
    selfId?: string
  ): string | null {
    if (!parentId) return null;
    if (selfId && parentId === selfId) {
      throw new Error('Uma categoria não pode ser subcategoria de si mesma.');
    }
    const pai = this.obterCategoria(parentId);
    if (!pai) {
      throw new Error('Categoria principal selecionada não encontrada.');
    }
    if (pai.parentId) {
      throw new Error('Subcategorias devem ficar diretamente abaixo de uma categoria principal.');
    }
    if (pai.tipo !== tipo) {
      throw new Error('A subcategoria deve ter o mesmo tipo (despesa ou receita) da categoria principal.');
    }
    if (selfId) {
      const temFilhas = this.db
        .prepare('SELECT 1 FROM categorias WHERE parent_id = ? LIMIT 1')
        .get(selfId);
      if (temFilhas) {
        throw new Error('Esta categoria já possui subcategorias e não pode virar subcategoria de outra.');
      }
    }
    return pai.id;
  }

  public criarCategoria(entrada: unknown): Categoria {
    const dados = criarCategoriaSchema.parse(entrada);
    const id = crypto.randomUUID();
    const parentId = this.validarParentCategoria(dados.parentId ?? null, dados.tipo);
    const classificacao = dados.tipo === 'receita' ? null : (dados.classificacao ?? 'ajustavel');

    try {
      this.db
        .prepare(
          `INSERT INTO categorias (id, parent_id, nome, tipo, icone, cor, classificacao, limite_mensal, padrao)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`
        )
        .run(
          id,
          parentId,
          dados.nome,
          dados.tipo,
          dados.icone,
          dados.cor,
          classificacao,
          dados.limiteMensal ?? null
        );
    } catch {
      throw new Error(`Já existe uma categoria/subcategoria chamada "${dados.nome}" neste grupo.`);
    }

    this.marcarAlteracaoPendente();
    return this.obterCategoria(id)!;
  }

  public editarCategoria(entrada: unknown): Categoria {
    const dados = editarCategoriaSchema.parse(entrada);
    const atual = this.obterCategoria(dados.id);
    if (!atual) throw new Error('Categoria não encontrada.');

    const parentId =
      dados.parentId === undefined
        ? (atual.parentId ?? null)
        : this.validarParentCategoria(dados.parentId, dados.tipo, dados.id);
    const classificacao = dados.tipo === 'receita' ? null : (dados.classificacao ?? 'ajustavel');

    const tx = this.db.transaction(() => {
      try {
        this.db
          .prepare(
            `UPDATE categorias
             SET parent_id = ?, nome = ?, tipo = ?, icone = ?, cor = ?, classificacao = ?, limite_mensal = ?
             WHERE id = ?`
          )
          .run(
            parentId,
            dados.nome,
            dados.tipo,
            dados.icone,
            dados.cor,
            classificacao,
            dados.limiteMensal !== undefined ? dados.limiteMensal : atual.limiteMensal,
            dados.id
          );
      } catch {
        throw new Error(`Já existe outra categoria/subcategoria chamada "${dados.nome}" neste grupo.`);
      }

      if (classificacao !== atual.classificacao) {
        this.db
          .prepare('UPDATE lancamentos SET classificacao = ? WHERE categoria_id = ?')
          .run(classificacao, dados.id);
      }
    });

    tx();
    this.marcarAlteracaoPendente();
    return this.obterCategoria(dados.id)!;
  }

  public excluirCategoria(id: string): void {
    const atual = this.obterCategoria(id);
    if (!atual) throw new Error('Categoria não encontrada.');
    this.db.prepare('DELETE FROM categorias WHERE id = ?').run(id);
    this.marcarAlteracaoPendente();
  }

  public definirLimiteCategoria(
    categoriaId: string,
    limiteMensal: number | null
  ): Categoria {
    const atual = this.obterCategoria(categoriaId);
    if (!atual) throw new Error('Categoria não encontrada.');
    if (atual.tipo !== 'despesa') {
      throw new Error('Limites mensais se aplicam apenas a categorias de despesa.');
    }
    if (
      limiteMensal !== null &&
      (!Number.isInteger(limiteMensal) || limiteMensal <= 0)
    ) {
      throw new Error('Informe um limite mensal válido maior que zero.');
    }
    this.db
      .prepare('UPDATE categorias SET limite_mensal = ? WHERE id = ?')
      .run(limiteMensal, categoriaId);
    this.marcarAlteracaoPendente();
    return this.obterCategoria(categoriaId)!;
  }

  // ==================== LANÇAMENTOS ====================

  public listarTodosLancamentos(): Lancamento[] {
    const rows = this.db
      .prepare('SELECT * FROM lancamentos ORDER BY data DESC, created_at DESC')
      .all() as LancamentoRow[];
    return rows.map(mapLancamento);
  }

  private validarCategoriaParaTipo(
    categoriaId: string | null,
    tipoEsperado: 'receita' | 'despesa'
  ): Categoria | null {
    if (!categoriaId) return null;
    const cat = this.obterCategoria(categoriaId);
    if (!cat) {
      throw new Error('Categoria selecionada não existe.');
    }
    if (cat.tipo !== tipoEsperado) {
      throw new Error(
        `A categoria "${cat.nome}" é de ${cat.tipo}, incompatível com este lançamento.`
      );
    }
    return cat;
  }

  public criarLancamento(entrada: unknown): { lancamentosCriados: Lancamento[] } {
    const dados = criarLancamentoSchema.parse(entrada);
    const hoje = this.hoje();
    const agora = this.agoraIso();

    const tipoCategoriaEsperado: 'receita' | 'despesa' =
      dados.modo === 'receita' ? 'receita' : 'despesa';
    const categoria = this.validarCategoriaParaTipo(dados.categoriaId, tipoCategoriaEsperado);

    const exec = this.db.transaction(() => {
      const criados: Lancamento[] = [];

      // Caso 1: Estorno no cartão de crédito
      if (dados.modo === 'estorno') {
        const cartao = this.obterCartao(dados.cartaoId!);
        if (!cartao) throw new Error('Cartão não encontrado.');

        const ciclo = calcularFaturaParaCompra(
          dados.data,
          cartao.diaFechamento,
          cartao.diaVencimento
        );
        const fatura = this.garantirFatura(cartao.id, ciclo);
        const id = crypto.randomUUID();
        const status = dados.data <= hoje ? 'confirmado' : 'previsto';

        this.db
          .prepare(
            `INSERT INTO lancamentos
             (id, data, descricao, valor, tipo, cartao_id, fatura_id, categoria_id, classificacao, status, fonte, observacao, created_at)
             VALUES (?, ?, ?, ?, 'estorno', ?, ?, ?, ?, ?, 'manual', ?, ?)`
          )
          .run(
            id,
            dados.data,
            dados.descricao,
            dados.valor,
            cartao.id,
            fatura.id,
            categoria?.id ?? null,
            categoria?.classificacao ?? null,
            status,
            dados.observacao ?? null,
            agora
          );

        this.recomputarStatusFatura(fatura.id);
        criados.push(this.obterLancamentoPorId(id)!);
        return criados;
      }

      // Caso 2: Recorrente (conta ou cartão)
      if (dados.repetir) {
        const duracao: DuracaoRecorrencia = dados.duracaoRecorrencia ?? '12';
        const { dia } = extrairPartesData(dados.data);
        const recorrenciaId = crypto.randomUUID();

        const isCartao = dados.modo === 'cartao';
        const cartao = isCartao ? this.obterCartao(dados.cartaoId!) : null;
        if (isCartao && !cartao) throw new Error('Cartão não encontrado.');
        if (!isCartao && !this.obterConta(dados.contaId!)) {
          throw new Error('Conta não encontrada.');
        }

        const { datas, novoGeradoAte } = gerarDatasRecorrencia({
          inicio: dados.data,
          diaDoMes: dia,
          duracao,
          hoje,
        });

        const tipoLanc: 'despesa' | 'receita' =
          dados.modo === 'receita' ? 'receita' : 'despesa';

        this.db
          .prepare(
            `INSERT INTO recorrencias
             (id, descricao, valor, tipo, categoria_id, conta_id, cartao_id, dia_do_mes, inicio, duracao, gerado_ate, ativa, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
          )
          .run(
            recorrenciaId,
            dados.descricao,
            dados.valor,
            tipoLanc,
            categoria?.id ?? null,
            isCartao ? null : dados.contaId!,
            isCartao ? cartao!.id : null,
            dia,
            dados.data,
            duracao,
            novoGeradoAte,
            agora
          );

        const faturasAfetadas = new Set<string>();

        for (let idx = 0; idx < datas.length; idx++) {
          const dataOcc = datas[idx];
          const id = crypto.randomUUID();
          const status = idx === 0 && dataOcc <= hoje ? 'confirmado' : 'previsto';
          let faturaId: string | null = null;

          if (isCartao && cartao) {
            const ciclo = calcularFaturaParaCompra(
              dataOcc,
              cartao.diaFechamento,
              cartao.diaVencimento
            );
            const fatura = this.garantirFatura(cartao.id, ciclo);
            faturaId = fatura.id;
            faturasAfetadas.add(fatura.id);
          }

          this.db
            .prepare(
              `INSERT INTO lancamentos
               (id, data, descricao, valor, tipo, conta_id, cartao_id, fatura_id, categoria_id, classificacao, status, fonte, recorrencia_id, observacao, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?)`
            )
            .run(
              id,
              dataOcc,
              dados.descricao,
              dados.valor,
              tipoLanc,
              isCartao ? null : dados.contaId!,
              isCartao ? cartao!.id : null,
              faturaId,
              categoria?.id ?? null,
              categoria?.classificacao ?? null,
              status,
              recorrenciaId,
              dados.observacao ?? null,
              agora
            );

          criados.push(this.obterLancamentoPorId(id)!);
        }

        for (const fid of faturasAfetadas) {
          this.recomputarStatusFatura(fid);
        }
        return criados;
      }

      // Caso 3: Compra no cartão (à vista ou parcelada em 2..48x)
      if (dados.modo === 'cartao') {
        const cartao = this.obterCartao(dados.cartaoId!);
        if (!cartao) throw new Error('Cartão não encontrado.');

        if (dados.parcelas > 1) {
          const grupoId = crypto.randomUUID();
          this.db
            .prepare(
              `INSERT INTO grupos_parcelas (id, descricao, valor_total, total_parcelas, cartao_id, created_at)
               VALUES (?, ?, ?, ?, ?, ?)`
            )
            .run(grupoId, dados.descricao, dados.valor, dados.parcelas, cartao.id, agora);

          const cronograma = gerarCronogramaParcelas({
            dataCompra: dados.data,
            valorTotalCentavos: dados.valor,
            totalParcelas: dados.parcelas,
            diaFechamento: cartao.diaFechamento,
            diaVencimento: cartao.diaVencimento,
            hoje,
          });

          for (const item of cronograma) {
            const fatura = this.garantirFatura(cartao.id, item.cicloFatura);
            const id = crypto.randomUUID();

            this.db
              .prepare(
                `INSERT INTO lancamentos
                 (id, data, descricao, valor, tipo, cartao_id, fatura_id, categoria_id, classificacao, status, fonte, grupo_parcelas_id, parcela_numero, parcela_total, observacao, created_at)
                 VALUES (?, ?, ?, ?, 'despesa', ?, ?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?)`
              )
              .run(
                id,
                dados.data,
                dados.descricao,
                item.valor,
                cartao.id,
                fatura.id,
                categoria?.id ?? null,
                categoria?.classificacao ?? null,
                item.status,
                grupoId,
                item.parcelaNumero,
                item.parcelaTotal,
                dados.observacao ?? null,
                agora
              );

            this.recomputarStatusFatura(fatura.id);
            criados.push(this.obterLancamentoPorId(id)!);
          }
          return criados;
        }

        // À vista no cartão
        const ciclo = calcularFaturaParaCompra(
          dados.data,
          cartao.diaFechamento,
          cartao.diaVencimento
        );
        const fatura = this.garantirFatura(cartao.id, ciclo);
        const id = crypto.randomUUID();
        const status = dados.data <= hoje ? 'confirmado' : 'previsto';

        this.db
          .prepare(
            `INSERT INTO lancamentos
             (id, data, descricao, valor, tipo, cartao_id, fatura_id, categoria_id, classificacao, status, fonte, observacao, created_at)
             VALUES (?, ?, ?, ?, 'despesa', ?, ?, ?, ?, ?, 'manual', ?, ?)`
          )
          .run(
            id,
            dados.data,
            dados.descricao,
            dados.valor,
            cartao.id,
            fatura.id,
            categoria?.id ?? null,
            categoria?.classificacao ?? null,
            status,
            dados.observacao ?? null,
            agora
          );

        this.recomputarStatusFatura(fatura.id);
        criados.push(this.obterLancamentoPorId(id)!);
        return criados;
      }

      // Caso 4: Despesa ou Receita simples em conta
      const conta = this.obterConta(dados.contaId!);
      if (!conta) throw new Error('Conta não encontrada.');

      const id = crypto.randomUUID();
      const status = dados.data <= hoje ? 'confirmado' : 'previsto';
      this.db
        .prepare(
          `INSERT INTO lancamentos
           (id, data, descricao, valor, tipo, conta_id, categoria_id, classificacao, status, fonte, observacao, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)`
        )
        .run(
          id,
          dados.data,
          dados.descricao,
          dados.valor,
          dados.modo,
          conta.id,
          categoria?.id ?? null,
          categoria?.classificacao ?? null,
          status,
          dados.observacao ?? null,
          agora
        );

      criados.push(this.obterLancamentoPorId(id)!);
      return criados;
    });

    const lancamentosCriados = exec();
    this.marcarAlteracaoPendente();
    return { lancamentosCriados };
  }

  public obterLancamentoPorId(id: string): Lancamento | null {
    const row = this.db.prepare('SELECT * FROM lancamentos WHERE id = ?').get(id) as
      | LancamentoRow
      | undefined;
    return row ? mapLancamento(row) : null;
  }

  public editarLancamento(entrada: unknown): Lancamento {
    const dados = editarLancamentoSchema.parse(entrada);
    const atual = this.obterLancamentoPorId(dados.id);
    if (!atual) throw new Error('Lançamento não encontrado.');

    if (atual.tipo === 'despesa' || atual.tipo === 'estorno') {
      this.validarCategoriaParaTipo(dados.categoriaId, 'despesa');
    } else if (atual.tipo === 'receita') {
      this.validarCategoriaParaTipo(dados.categoriaId, 'receita');
    }

    const cat = dados.categoriaId ? this.obterCategoria(dados.categoriaId) : null;

    const exec = this.db.transaction(() => {
      const faturasAfetadas = new Set<string>();
      if (atual.faturaId) faturasAfetadas.add(atual.faturaId);

      if (dados.escopo === 'este_e_proximos' && atual.recorrenciaId) {
        // Atualiza a regra de recorrência
        this.db
          .prepare(
            `UPDATE recorrencias
             SET descricao = ?, valor = ?, categoria_id = ?
             WHERE id = ?`
          )
          .run(dados.descricao, dados.valor, cat?.id ?? null, atual.recorrenciaId);

        // Atualiza este e todos os próximos da mesma recorrência (data >= atual.data)
        const afetados = this.db
          .prepare(
            'SELECT id, fatura_id FROM lancamentos WHERE recorrencia_id = ? AND data >= ?'
          )
          .all(atual.recorrenciaId, atual.data) as Array<{
          id: string;
          fatura_id: string | null;
        }>;

        const stmt = this.db.prepare(
          `UPDATE lancamentos
           SET descricao = ?, valor = ?, categoria_id = ?, classificacao = ?, observacao = ?
           WHERE id = ?`
        );

        for (const item of afetados) {
          stmt.run(
            dados.descricao,
            dados.valor,
            cat?.id ?? null,
            cat?.classificacao ?? null,
            dados.observacao ?? null,
            item.id
          );
          if (item.fatura_id) faturasAfetadas.add(item.fatura_id);
        }

        // Se a data deste item específico mudou, atualiza apenas neste item
        if (dados.data !== atual.data) {
          this.db
            .prepare('UPDATE lancamentos SET data = ? WHERE id = ?')
            .run(dados.data, atual.id);
        }
      } else {
        let novaFaturaId = atual.faturaId;

        // Se é compra/estorno à vista no cartão e mudou a data, recalcula fatura
        if (
          atual.cartaoId &&
          !atual.grupoParcelasId &&
          dados.data !== atual.data
        ) {
          const cartao = this.obterCartao(atual.cartaoId);
          if (cartao) {
            const ciclo = calcularFaturaParaCompra(
              dados.data,
              cartao.diaFechamento,
              cartao.diaVencimento
            );
            const novaFatura = this.garantirFatura(cartao.id, ciclo);
            novaFaturaId = novaFatura.id;
            faturasAfetadas.add(novaFatura.id);
          }
        }

        this.db
          .prepare(
            `UPDATE lancamentos
             SET descricao = ?, valor = ?, data = ?, categoria_id = ?, classificacao = ?, fatura_id = ?, observacao = ?
             WHERE id = ?`
          )
          .run(
            dados.descricao,
            dados.valor,
            dados.data,
            cat?.id ?? null,
            cat?.classificacao ?? null,
            novaFaturaId,
            dados.observacao ?? null,
            atual.id
          );
      }

      for (const fid of faturasAfetadas) {
        this.recomputarStatusFatura(fid);
      }

      return this.obterLancamentoPorId(atual.id)!;
    });

    const atualizado = exec();
    this.marcarAlteracaoPendente();
    return atualizado;
  }

  public trocarCategoriaRapida(lancamentoId: string, categoriaId: string | null): Lancamento {
    const atual = this.obterLancamentoPorId(lancamentoId);
    if (!atual) throw new Error('Lançamento não encontrado.');

    if (atual.tipo === 'despesa' || atual.tipo === 'estorno') {
      this.validarCategoriaParaTipo(categoriaId, 'despesa');
    } else if (atual.tipo === 'receita') {
      this.validarCategoriaParaTipo(categoriaId, 'receita');
    } else {
      throw new Error('Transferências e pagamentos de fatura não usam categoria.');
    }

    const cat = categoriaId ? this.obterCategoria(categoriaId) : null;
    this.db
      .prepare('UPDATE lancamentos SET categoria_id = ?, classificacao = ? WHERE id = ?')
      .run(cat?.id ?? null, cat?.classificacao ?? null, lancamentoId);

    this.marcarAlteracaoPendente();
    return this.obterLancamentoPorId(lancamentoId)!;
  }

  public confirmarLancamento(entrada: unknown): Lancamento {
    const dados =
      typeof entrada === 'string'
        ? { id: entrada }
        : confirmarLancamentoDetalhadoSchema.parse(entrada);

    const atual = this.obterLancamentoPorId(dados.id);
    if (!atual) throw new Error('Lançamento não encontrado.');

    let novaContaId = atual.contaId;
    if (dados.contaId && !atual.cartaoId) {
      const conta = this.obterConta(dados.contaId);
      if (!conta) throw new Error('Conta selecionada não encontrada.');
      novaContaId = conta.id;
    }

    const novaData = dados.data ?? atual.data;
    const novoValor = dados.valor ?? atual.valor;

    this.db
      .prepare(
        `UPDATE lancamentos
         SET status = 'confirmado', conta_id = ?, data = ?, valor = ?
         WHERE id = ?`
      )
      .run(novaContaId, novaData, novoValor, dados.id);

    if (atual.faturaId) {
      this.recomputarStatusFatura(atual.faturaId);
    }

    this.marcarAlteracaoPendente();
    return this.obterLancamentoPorId(dados.id)!;
  }

  public excluirLancamento(entrada: unknown): { removidos: number } {
    const dados = excluirLancamentoSchema.parse(entrada);
    const atual = this.obterLancamentoPorId(dados.id);
    if (!atual) throw new Error('Lançamento não encontrado.');

    const exec = this.db.transaction(() => {
      const faturasAfetadas = new Set<string>();
      let removidos = 0;

      if (dados.escopo === 'parcelamento_inteiro' && atual.grupoParcelasId) {
        const doGrupo = this.db
          .prepare('SELECT fatura_id FROM lancamentos WHERE grupo_parcelas_id = ?')
          .all(atual.grupoParcelasId) as Array<{ fatura_id: string | null }>;
        for (const r of doGrupo) {
          if (r.fatura_id) faturasAfetadas.add(r.fatura_id);
        }
        const res = this.db
          .prepare('DELETE FROM lancamentos WHERE grupo_parcelas_id = ?')
          .run(atual.grupoParcelasId);
        removidos = res.changes;
        this.db
          .prepare('DELETE FROM grupos_parcelas WHERE id = ?')
          .run(atual.grupoParcelasId);
      } else if (dados.escopo === 'este_e_proximos' && atual.recorrenciaId) {
        // Desliga a recorrência ANTES de apagar (regra de segurança)
        this.db
          .prepare('UPDATE recorrencias SET ativa = 0 WHERE id = ?')
          .run(atual.recorrenciaId);

        const afetados = this.db
          .prepare(
            'SELECT fatura_id FROM lancamentos WHERE recorrencia_id = ? AND data >= ?'
          )
          .all(atual.recorrenciaId, atual.data) as Array<{ fatura_id: string | null }>;
        for (const r of afetados) {
          if (r.fatura_id) faturasAfetadas.add(r.fatura_id);
        }

        const res = this.db
          .prepare('DELETE FROM lancamentos WHERE recorrencia_id = ? AND data >= ?')
          .run(atual.recorrenciaId, atual.data);
        removidos = res.changes;
      } else {
        if (atual.faturaId) faturasAfetadas.add(atual.faturaId);
        const res = this.db.prepare('DELETE FROM lancamentos WHERE id = ?').run(atual.id);
        removidos = res.changes;
      }

      for (const fid of faturasAfetadas) {
        this.recomputarStatusFatura(fid);
      }

      return removidos;
    });

    const removidos = exec();
    this.marcarAlteracaoPendente();
    return { removidos };
  }

  // ==================== PAGAR FATURA E TRANSFERIR ====================

  public pagarFatura(entrada: unknown): { lancamento: Lancamento; fatura: FaturaComTotais } {
    const dados = pagarFaturaSchema.parse(entrada);
    const conta = this.obterConta(dados.contaId);
    if (!conta) throw new Error('Conta de pagamento não encontrada.');

    const cartao = this.obterCartao(dados.cartaoId);
    if (!cartao) throw new Error('Cartão não encontrado.');

    const faturaRow = this.db
      .prepare('SELECT * FROM faturas WHERE id = ? AND cartao_id = ?')
      .get(dados.faturaId, dados.cartaoId) as FaturaRow | undefined;
    if (!faturaRow) throw new Error('Fatura não encontrada para este cartão.');

    const agora = this.agoraIso();
    const id = crypto.randomUUID();
    const descricao = `Pagamento fatura ${cartao.nome} (${faturaRow.mes_referencia})`;

    const exec = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO lancamentos
           (id, data, descricao, valor, tipo, conta_id, fatura_id, status, fonte, created_at)
           VALUES (?, ?, ?, ?, 'pagamento_fatura', ?, ?, 'confirmado', 'manual', ?)`
        )
        .run(id, dados.data, descricao, dados.valor, conta.id, faturaRow.id, agora);

      const faturaAtualizada = this.recomputarStatusFatura(faturaRow.id)!;
      const lancamento = this.obterLancamentoPorId(id)!;
      return { lancamento, fatura: faturaAtualizada };
    });

    const resultado = exec();
    this.marcarAlteracaoPendente();
    return resultado;
  }

  public transferirEntreContas(entrada: unknown): Lancamento {
    const dados = transferirSchema.parse(entrada);
    const origem = this.obterConta(dados.contaOrigemId);
    const destino = this.obterConta(dados.contaDestinoId);
    if (!origem || !destino) {
      throw new Error('Conta de origem ou destino não encontrada.');
    }

    const id = crypto.randomUUID();
    const agora = this.agoraIso();
    const descricao =
      dados.descricao && dados.descricao.trim().length > 0
        ? dados.descricao.trim()
        : `Transferência: ${origem.nome} → ${destino.nome}`;

    this.db
      .prepare(
        `INSERT INTO lancamentos
         (id, data, descricao, valor, tipo, conta_id, conta_destino_id, status, fonte, created_at)
         VALUES (?, ?, ?, ?, 'transferencia', ?, ?, 'confirmado', 'manual', ?)`
      )
      .run(id, dados.data, descricao, dados.valor, origem.id, destino.id, agora);

    this.marcarAlteracaoPendente();
    return this.obterLancamentoPorId(id)!;
  }

  // ==================== RECORRÊNCIAS "SEMPRE" ====================

  public listarRecorrenciasAtivas(): Recorrencia[] {
    const rows = this.db
      .prepare('SELECT * FROM recorrencias WHERE ativa = 1 ORDER BY dia_do_mes ASC')
      .all() as RecorrenciaRow[];
    return rows.map(mapRecorrencia);
  }

  public completarRecorrenciasSempre(): number {
    const hoje = this.hoje();
    const agora = this.agoraIso();
    const ativas = this.db
      .prepare("SELECT * FROM recorrencias WHERE ativa = 1 AND duracao = 'sempre'")
      .all() as RecorrenciaRow[];

    if (ativas.length === 0) return 0;

    const exec = this.db.transaction(() => {
      let totalCriados = 0;

      for (const row of ativas) {
        const rec = mapRecorrencia(row);
        const ultima = this.db
          .prepare('SELECT MAX(data) as max_data FROM lancamentos WHERE recorrencia_id = ?')
          .get(rec.id) as { max_data: string | null };

        const { datas, novoGeradoAte } = gerarDatasRecorrencia({
          inicio: rec.inicio,
          diaDoMes: rec.diaDoMes,
          duracao: 'sempre',
          hoje,
          geradoAte: rec.geradoAte,
          ultimaDataExistente: ultima.max_data,
        });

        if (datas.length === 0) continue;

        const cat = rec.categoriaId ? this.obterCategoria(rec.categoriaId) : null;
        const cartao = rec.cartaoId ? this.obterCartao(rec.cartaoId) : null;

        for (const dataOcc of datas) {
          let faturaId: string | null = null;
          if (cartao) {
            const ciclo = calcularFaturaParaCompra(
              dataOcc,
              cartao.diaFechamento,
              cartao.diaVencimento
            );
            faturaId = this.garantirFatura(cartao.id, ciclo).id;
          }

          const res = this.db
            .prepare(
              `INSERT OR IGNORE INTO lancamentos
               (id, data, descricao, valor, tipo, conta_id, cartao_id, fatura_id, categoria_id, classificacao, status, fonte, recorrencia_id, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'previsto', 'manual', ?, ?)`
            )
            .run(
              crypto.randomUUID(),
              dataOcc,
              rec.descricao,
              rec.valor,
              rec.tipo,
              rec.contaId,
              rec.cartaoId,
              faturaId,
              rec.categoriaId,
              cat?.classificacao ?? null,
              rec.id,
              agora
            );
          totalCriados += res.changes;
        }

        this.db
          .prepare('UPDATE recorrencias SET gerado_ate = ? WHERE id = ?')
          .run(novoGeradoAte, rec.id);
      }

      return totalCriados;
    });

    const criados = exec();
    if (criados > 0) {
      this.marcarAlteracaoPendente();
    }
    return criados;
  }

  // ==================== CONSULTAS DE TELA ====================

  public listarLancamentosEnriquecidos(): LancamentoEnriquecido[] {
    const lancamentos = this.listarTodosLancamentos();
    const categoriasMap = new Map(this.listarCategorias().map((c) => [c.id, c]));
    const contasMap = new Map(this.listarContas().map((c) => [c.id, c]));
    const cartoesMap = new Map(this.listarCartoes().map((c) => [c.id, c]));
    const faturasMap = new Map(this.listarFaturas().map((f) => [f.id, f]));

    return lancamentos.map((l) => {
      const cat = l.categoriaId ? categoriasMap.get(l.categoriaId) : null;
      const conta = l.contaId ? contasMap.get(l.contaId) : null;
      const contaDestino = l.contaDestinoId ? contasMap.get(l.contaDestinoId) : null;
      const cartao = l.cartaoId ? cartoesMap.get(l.cartaoId) : null;
      const fatura = l.faturaId ? faturasMap.get(l.faturaId) : null;

      // Compras/estornos no cartão pertencem ao mês da fatura; lançamentos de conta, ao mês da data
      const mesAtribuido =
        l.cartaoId && fatura ? fatura.mesReferencia : l.data.slice(0, 7);

      return {
        ...l,
        mesAtribuido,
        categoriaNome: cat ? formatarRotaCategoria(cat, categoriasMap) : null,
        categoriaCor: cat?.cor ?? null,
        categoriaIcone: cat?.icone ?? null,
        contaNome: conta?.nome ?? null,
        contaDestinoNome: contaDestino?.nome ?? null,
        cartaoNome: cartao?.nome ?? null,
        faturaMesReferencia: fatura?.mesReferencia ?? null,
      };
    });
  }

  public obterExtrato(
    mesReferencia: string,
    filtro: FiltroExtrato = 'todos',
    busca = '',
    origem = ''
  ): ResultadoExtrato {
    this.completarRecorrenciasSempre();
    const enriquecidos = this.listarLancamentosEnriquecidos();
    return filtrarExtratoMes(enriquecidos, mesReferencia, filtro, busca, origem);
  }

  public obterResumoInicio(mesReferencia: string): ResumoInicio {
    this.completarRecorrenciasSempre();
    const hoje = this.hoje();
    const config = this.obterConfig();
    const contas = this.listarContas();
    const cartoes = this.listarCartoes();
    const faturas = this.listarFaturas();
    const lancamentos = this.listarTodosLancamentos();
    const enriquecidos = this.listarLancamentosEnriquecidos();

    // Faturas com totais recalculados
    const faturasComTotais: FaturaComTotais[] = faturas.map((f) => {
      const daFatura = lancamentos.filter((l) => l.faturaId === f.id);
      return montarFaturaComTotais(f, daFatura, hoje);
    });

    // Termômetro do mês
    const lancamentosDoMesConta = lancamentos.filter(
      (l) => l.contaId !== null && l.data.slice(0, 7) === mesReferencia
    );
    const faturasDoMes = faturasComTotais.filter((f) => f.mesReferencia === mesReferencia);
    const termometro = calcularTermometro({
      mesReferencia,
      lancamentosDoMesConta,
      faturasDoMes,
    });

    // Contas com saldo
    const contasComSaldo = contas.map((conta) => ({
      ...conta,
      saldo: calcularSaldoConta(conta, lancamentos, hoje),
    }));

    // Cartões com limite real e faturas
    const mesProximoLimite = somarMeses(mesReferencia, 6);
    const cartoesResumo = cartoes.map((cartao) => {
      const doCartao = faturasComTotais.filter((f) => f.cartaoId === cartao.id);
      const limiteCalculado = calcularLimiteCartao(cartao.id, cartao.limite, doCartao);
      const faturaAtual = doCartao.find((f) => f.mesReferencia === mesReferencia) ?? null;
      const faturaParaPagar = selecionarFaturaParaPagar(doCartao, hoje);
      const proximasFaturas = doCartao
        .filter((f) => f.mesReferencia >= mesReferencia && f.mesReferencia <= mesProximoLimite)
        .sort((a, b) => a.mesReferencia.localeCompare(b.mesReferencia));

      return {
        ...cartao,
        limiteCalculado,
        faturaAtual,
        faturaParaPagar,
        proximasFaturas,
      };
    });

    // Previstos vencidos até hoje (apenas de conta, para confirmação em 1 clique)
    const previstosVencidos = enriquecidos
      .filter(
        (l) =>
          l.contaId !== null &&
          l.status === 'previsto' &&
          l.data <= hoje &&
          l.tipo !== 'transferencia' &&
          l.tipo !== 'pagamento_fatura'
      )
      .sort((a, b) => a.data.localeCompare(b.data));

    // Últimos lançamentos do mês selecionado (até 8 no desktop)
    const ultimosLancamentos = enriquecidos
      .filter((l) => l.mesAtribuido === mesReferencia)
      .slice(0, 8);

    return {
      hoje,
      mesReferencia,
      config,
      termometro,
      contas: contasComSaldo,
      cartoes: cartoesResumo,
      ultimosLancamentos,
      previstosVencidos,
    };
  }
}

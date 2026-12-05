import crypto from 'node:crypto';
import type { BancoId, Fatura, Lancamento } from '@/compartilhado/tipos';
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
} from '@/compartilhado/tiposImportacao';
import { anonimizarTextoFatura } from '@/dominio/anonimizacao';
import {
  conciliarLinhasImportacao,
  encontrarManuaisSemParNaFatura,
  type RegraEstabelecimento,
} from '@/dominio/conciliacao';
import { conferirTotalFatura } from '@/dominio/conferenciaFatura';
import { inspecionarCsv, parsearCsvComMapa, type MapaColunasCsv } from '@/dominio/csv';
import { somarMeses } from '@/dominio/datas';
import {
  calcularFaturaParaCompra,
  calcularFaturaPorMesReferencia,
  type CicloFatura,
} from '@/dominio/fatura';
import { parsearOfx, type LinhaExtratoBruta } from '@/dominio/ofx';
import { detectarParcelaNaDescricao } from '@/dominio/parcelasImportacao';
import type { RepositorioDelogoFin } from '@/main/db/repositorio';
import type { ClienteIaImportacao } from '@/main/ia/geminiClient';
import { extrairTextoPdfEmMemoria } from './extratorPdf';

interface RegraRow {
  id: string;
  padrao_normalizado: string;
  categoria_id: string;
  classificacao: RegraEstabelecimento['classificacao'];
  categoria_nome: string;
  created_at: string;
}

interface ModeloCsvRow {
  id: string;
  banco: BancoId;
  nome: string;
  separador: string;
  mapa_colunas_json: string;
  created_at: string;
}

interface LoteRow {
  id: string;
  nome_arquivo: string;
  tipo: LoteImportacaoInfo['tipo'];
  banco: BancoId;
  importado_em: string;
  total_linhas: number;
  resumo_json: string | null;
}

export class ServicoImportacao {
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

  // ==================== REGRAS E MODELOS SALVOS ====================

  public listarRegras(): RegraEstabelecimentoInfo[] {
    const rows = this.getRepo()
      .getDb()
      .prepare(
        `SELECT r.id, r.padrao_normalizado, r.categoria_id, r.classificacao, r.created_at, c.nome as categoria_nome
         FROM regras_estabelecimento r
         JOIN categorias c ON c.id = r.categoria_id
         ORDER BY r.padrao_normalizado ASC`
      )
      .all() as RegraRow[];

    return rows.map((r) => ({
      id: r.id,
      padraoNormalizado: r.padrao_normalizado,
      categoriaId: r.categoria_id,
      classificacao: r.classificacao,
      categoriaNome: r.categoria_nome,
      createdAt: r.created_at,
    }));
  }

  public excluirRegra(id: string): void {
    const repo = this.getRepo();
    repo.getDb().prepare('DELETE FROM regras_estabelecimento WHERE id = ?').run(id);
    repo.getDb().prepare('UPDATE configuracoes SET alteracoes_pendentes = 1 WHERE id = 1').run();
    this.aoAlterar?.();
  }

  public listarModelosCsv(): ModeloCsvSalvo[] {
    const rows = this.getRepo()
      .getDb()
      .prepare('SELECT * FROM modelos_csv ORDER BY created_at DESC')
      .all() as ModeloCsvRow[];

    return rows.map((r) => ({
      id: r.id,
      banco: r.banco,
      nome: r.nome,
      mapa: JSON.parse(r.mapa_colunas_json) as MapaColunasCsv,
      createdAt: r.created_at,
    }));
  }

  public excluirModeloCsv(id: string): void {
    const repo = this.getRepo();
    repo.getDb().prepare('DELETE FROM modelos_csv WHERE id = ?').run(id);
    repo.getDb().prepare('UPDATE configuracoes SET alteracoes_pendentes = 1 WHERE id = 1').run();
    this.aoAlterar?.();
  }

  public listarLotesImportacao(): LoteImportacaoInfo[] {
    const rows = this.getRepo()
      .getDb()
      .prepare('SELECT * FROM lotes_importacao ORDER BY importado_em DESC LIMIT 50')
      .all() as LoteRow[];

    return rows.map((r) => ({
      id: r.id,
      nomeArquivo: r.nome_arquivo,
      tipo: r.tipo,
      banco: r.banco,
      importadoEm: r.importado_em,
      totalLinhas: r.total_linhas,
      resumo: r.resumo_json
        ? (JSON.parse(r.resumo_json) as LoteImportacaoInfo['resumo'])
        : {
            importados: 0,
            conciliados: 0,
            parcelasConfirmadas: 0,
            ignorados: 0,
            regrasAprendidas: 0,
          },
    }));
  }

  // ==================== INSPEÇÃO CSV ====================

  public inspecionarCsv(entrada: EntradaInspecaoCsv): ResultadoInspecaoCsv {
    const buf = Buffer.from(entrada.conteudoBase64, 'base64');
    const inspecao = inspecionarCsv(buf);
    const modelos = this.listarModelosCsv();
    const modeloSalvo = modelos.find((m) => m.banco === entrada.banco) ?? null;

    return { inspecao, modeloSalvo };
  }

  // ==================== PASSO 1 -> 2: GERAR PRÉVIA OBRIGATÓRIA ====================

  public async analisarImportacao(
    entrada: EntradaAnaliseImportacao
  ): Promise<PreviaImportacao> {
    const repo = this.getRepo();
    const buffer = Buffer.from(entrada.conteudoBase64, 'base64');

    let destinoNome = '';
    if (entrada.destinoTipo === 'conta') {
      const conta = repo.obterConta(entrada.destinoId);
      if (!conta) throw new Error('Conta de destino não encontrada.');
      destinoNome = conta.nome;
    } else {
      const cartao = repo.obterCartao(entrada.destinoId);
      if (!cartao) throw new Error('Cartão de destino não encontrado.');
      destinoNome = cartao.nome;
    }

    let linhasBrutas: LinhaExtratoBruta[] = [];
    const avisos: string[] = [];
    let fechamentoDetectado: string | null = null;
    let vencimentoDetectado: string | null = null;
    let totalFaturaInformado: number | null = null;
    let saldoAnterior = 0;
    let anonimizacao: PreviaImportacao['anonimizacao'] = null;
    let custoIaUsdCents = 0;

    if (entrada.tipoArquivo === 'ofx') {
      const resOfx = parsearOfx(buffer);
      linhasBrutas = resOfx.linhas;
      avisos.push(...resOfx.avisos);
    } else if (entrada.tipoArquivo === 'csv') {
      let mapa = entrada.mapaCsv ?? null;
      if (!mapa) {
        const salvo = this.listarModelosCsv().find((m) => m.banco === entrada.banco);
        if (salvo) {
          mapa = salvo.mapa;
        } else {
          const insp = inspecionarCsv(buffer);
          mapa = insp.mapaSugerido;
        }
      }
      if (!mapa) {
        throw new Error(
          'Não foi possível identificar automaticamente as colunas deste CSV. Mapeie as colunas de Data, Descrição e Valor.'
        );
      }

      if (entrada.salvarModeloCsv) {
        const idModelo = crypto.randomUUID();
        const nomeModelo = entrada.nomeModeloCsv?.trim() || `Modelo ${entrada.banco}`;
        repo
          .getDb()
          .prepare(
            `INSERT INTO modelos_csv (id, banco, nome, separador, mapa_colunas_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(idModelo, entrada.banco, nomeModelo, mapa.separador, JSON.stringify(mapa), repo.agoraIso());
      }

      const resCsv = parsearCsvComMapa(buffer, mapa);
      linhasBrutas = resCsv.linhas;
      avisos.push(...resCsv.avisos);
    } else if (entrada.tipoArquivo === 'pdf') {
      const extraido = await extrairTextoPdfEmMemoria(buffer, entrada.senhaPdf);
      const anon = anonimizarTextoFatura(extraido.texto);
      anonimizacao = {
        itensRemovidos: anon.itensRemovidos,
        tiposRemovidos: anon.tiposRemovidos,
      };

      const { dados, custoUsdCents } = await this.ia.extrairFaturaPdf(
        anon.textoAnonimizado,
        entrada.mesFaturaAlvo
      );
      custoIaUsdCents += custoUsdCents;

      fechamentoDetectado = dados.fechamento ?? null;
      vencimentoDetectado = dados.vencimento ?? null;
      totalFaturaInformado = dados.totalFaturaCentavos ?? null;
      saldoAnterior = dados.saldoAnteriorCentavos ?? 0;

      linhasBrutas = dados.itens.map((item, idx) => {
        const parcFallback = detectarParcelaNaDescricao(item.descricao);
        const pNum = item.parcelaNumero ?? parcFallback?.parcelaNumero ?? null;
        const pTot = item.parcelaTotal ?? parcFallback?.parcelaTotal ?? null;

        return {
          indice: idx,
          data: item.data,
          descricao: item.descricao,
          valor: item.valorCentavos,
          direcao: item.tipo === 'despesa' ? 'debito' : 'credito',
          fitid: `pdf:${entrada.destinoId}:${item.data}:${item.valorCentavos}:${item.descricao.toLowerCase().slice(0, 32)}#${idx}`,
          parcelaNumero: pNum,
          parcelaTotal: pTot,
        };
      });
    }

    // Determinar mês da fatura quando destino for cartão
    let faturaMesReferencia: string | null = entrada.mesFaturaAlvo ?? null;
    if (entrada.destinoTipo === 'cartao' && !faturaMesReferencia) {
      if (vencimentoDetectado) {
        faturaMesReferencia = vencimentoDetectado.slice(0, 7);
      } else if (linhasBrutas.length > 0) {
        const cartao = repo.obterCartao(entrada.destinoId)!;
        const ciclo = calcularFaturaParaCompra(
          linhasBrutas[0].data,
          cartao.diaFechamento,
          cartao.diaVencimento
        );
        faturaMesReferencia = ciclo.mesReferencia;
      }
    }

    // Buscar lançamentos existentes com FITID e nome da origem para conciliação
    const contasMap = new Map(repo.listarContas().map((c) => [c.id, c.nome]));
    const cartoesMap = new Map(repo.listarCartoes().map((c) => [c.id, c.nome]));
    const faturasMap = new Map(repo.listarFaturas().map((f) => [f.id, f.mesReferencia]));

    const rowsExistentes = repo
      .getDb()
      .prepare('SELECT id, fitid_banco FROM lancamentos WHERE fitid_banco IS NOT NULL')
      .all() as Array<{ id: string; fitid_banco: string }>;
    const fitidPorId = new Map(rowsExistentes.map((r) => [r.id, r.fitid_banco]));

    const lancamentosExistentes = repo.listarTodosLancamentos().map((l) => ({
      ...l,
      fitidBanco: fitidPorId.get(l.id) ?? null,
      origemNome: l.cartaoId
        ? (cartoesMap.get(l.cartaoId) ?? 'Cartão')
        : (contasMap.get(l.contaId ?? '') ?? 'Conta'),
      faturaMesReferencia: l.faturaId ? (faturasMap.get(l.faturaId) ?? null) : null,
    }));

    const regras = this.listarRegras();
    const linhasPrevia = conciliarLinhasImportacao(linhasBrutas, {
      destinoTipo: entrada.destinoTipo,
      destinoId: entrada.destinoId,
      faturaMesReferencia,
      lancamentosExistentes,
      regras,
    });

    // Sugestão de categoria com Gemini APENAS para linhas novas sem regra local (quando solicitado e configurado)
    if (entrada.usarIaCategorias !== false && this.ia.estaConfigurado()) {
      const semCategoria = linhasPrevia
        .filter(
          (l) =>
            l.incluir &&
            !l.categoriaId &&
            (l.tipo === 'despesa' || l.tipo === 'receita' || l.tipo === 'estorno')
        )
        .map((l) => ({
          indice: l.indice,
          descricao: l.descricao,
          tipo: (l.tipo === 'receita' ? 'receita' : 'despesa') as 'despesa' | 'receita',
        }));

      if (semCategoria.length > 0) {
        try {
          const cats = repo.listarCategorias();
          const catsPorId = new Map(cats.map((c) => [c.id, c]));
          const { mapa, custoUsdCents } = await this.ia.sugerirCategorias(semCategoria, cats);
          custoIaUsdCents += custoUsdCents;

          for (const linha of linhasPrevia) {
            const sugeridaId = mapa.get(linha.indice);
            if (sugeridaId) {
              const cat = catsPorId.get(sugeridaId);
              if (cat) {
                linha.categoriaId = cat.id;
                linha.classificacao = cat.classificacao;
                linha.categoriaOrigem = 'ia';
              }
            }
          }
        } catch (err) {
          avisos.push(
            `Sugestão automática de categorias via Gemini indisponível: ${
              err instanceof Error ? err.message : 'erro inesperado'
            }`
          );
        }
      }
    }

    const conferencia = conferirTotalFatura({
      totalInformado: totalFaturaInformado,
      saldoAnterior,
      itens: linhasPrevia.map((l) => ({
        incluir: l.incluir,
        tipo: l.tipo,
        valor: l.valor,
      })),
    });

    return {
      nomeArquivo: entrada.nomeArquivo,
      tipoArquivo: entrada.tipoArquivo,
      banco: entrada.banco,
      destinoTipo: entrada.destinoTipo,
      destinoId: entrada.destinoId,
      destinoNome,
      faturaMesReferencia,
      fechamentoDetectado,
      vencimentoDetectado,
      totalFaturaInformado,
      saldoAnterior,
      conferencia,
      linhas: linhasPrevia,
      avisos,
      anonimizacao,
      custoIaUsdCents,
    };
  }

  // ==================== PASSO 3: CONFIRMAR E GRAVAR ATOMICAMENTE ====================

  public confirmarImportacao(
    entrada: EntradaConfirmarImportacao
  ): ResultadoConfirmarImportacao {
    const repo = this.getRepo();
    const db = repo.getDb();

    // Regra obrigatória (Seção 9.10): se há total da fatura declarado, soma TEM que fechar exatamente
    const conferencia = conferirTotalFatura({
      totalInformado: entrada.totalFaturaInformado,
      saldoAnterior: entrada.saldoAnterior,
      itens: entrada.itens.map((i) => ({
        incluir: i.incluir,
        tipo: i.tipo,
        valor: i.valor,
      })),
    });

    if (!conferencia.fechou) {
      const difReais = (Math.abs(conferencia.diferenca) / 100).toFixed(2).replace('.', ',');
      throw new Error(
        `A soma das linhas não fechou com o total da fatura (diferença de R$ ${difReais}). Ajuste ou adicione a linha faltante na prévia antes de salvar.`
      );
    }

    const cartao =
      entrada.destinoTipo === 'cartao' ? repo.obterCartao(entrada.destinoId) : null;
    if (entrada.destinoTipo === 'cartao' && !cartao) {
      throw new Error('Cartão de destino não encontrado.');
    }
    if (entrada.destinoTipo === 'conta' && !repo.obterConta(entrada.destinoId)) {
      throw new Error('Conta de destino não encontrada.');
    }

    const loteId = crypto.randomUUID();
    const agora = repo.agoraIso();
    const hoje = repo.hoje();
    const categoriasMap = new Map(repo.listarCategorias().map((c) => [c.id, c]));

    const garantirFaturaInterno = (cartaoId: string, ciclo: CicloFatura): Fatura => {
      const existente = db
        .prepare('SELECT * FROM faturas WHERE cartao_id = ? AND mes_referencia = ?')
        .get(cartaoId, ciclo.mesReferencia) as
        | {
            id: string;
            cartao_id: string;
            mes_referencia: string;
            fechamento: string;
            vencimento: string;
            status: Fatura['status'];
            created_at: string;
          }
        | undefined;

      if (existente) {
        return {
          id: existente.id,
          cartaoId: existente.cartao_id,
          mesReferencia: existente.mes_referencia,
          fechamento: existente.fechamento,
          vencimento: existente.vencimento,
          status: existente.status,
          createdAt: existente.created_at,
        };
      }

      const id = crypto.randomUUID();
      const status = hoje >= ciclo.fechamento ? 'fechada' : 'aberta';
      db.prepare(
        `INSERT OR IGNORE INTO faturas (id, cartao_id, mes_referencia, fechamento, vencimento, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, cartaoId, ciclo.mesReferencia, ciclo.fechamento, ciclo.vencimento, status, agora);

      const salva = db
        .prepare('SELECT * FROM faturas WHERE cartao_id = ? AND mes_referencia = ?')
        .get(cartaoId, ciclo.mesReferencia) as {
        id: string;
        cartao_id: string;
        mes_referencia: string;
        fechamento: string;
        vencimento: string;
        status: Fatura['status'];
        created_at: string;
      };
      return {
        id: salva.id,
        cartaoId: salva.cartao_id,
        mesReferencia: salva.mes_referencia,
        fechamento: salva.fechamento,
        vencimento: salva.vencimento,
        status: salva.status,
        createdAt: salva.created_at,
      };
    };

    const exec = db.transaction(() => {
      let importados = 0;
      let conciliados = 0;
      let parcelasConfirmadas = 0;
      let parcelasFuturasGeradas = 0;
      let ignorados = 0;
      let regrasAprendidas = 0;

      const faturasAfetadas = new Set<string>();
      const idsConciliados = new Set<string>();
      let faturaPrincipalId: string | null = null;

      if (cartao && entrada.faturaMesReferencia) {
        const ciclo = calcularFaturaPorMesReferencia(
          entrada.faturaMesReferencia,
          cartao.diaFechamento,
          cartao.diaVencimento
        );
        faturaPrincipalId = garantirFaturaInterno(cartao.id, ciclo).id;
        faturasAfetadas.add(faturaPrincipalId);
      }

      db.prepare(
        `INSERT INTO lotes_importacao (id, nome_arquivo, tipo, banco, importado_em, total_linhas, resumo_json)
         VALUES (?, ?, ?, ?, ?, ?, NULL)`
      ).run(loteId, entrada.nomeArquivo, entrada.tipoArquivo, entrada.banco, agora, entrada.itens.length);

      for (const item of entrada.itens) {
        if (!item.incluir) {
          ignorados += 1;
          continue;
        }

        // Pagamento da fatura anterior listado no PDF/extrato do próprio cartão não deve virar compra nem duplicar pagamento
        if (entrada.destinoTipo === 'cartao' && item.tipo === 'pagamento_fatura') {
          ignorados += 1;
          continue;
        }

        const cat = item.categoriaId ? categoriasMap.get(item.categoriaId) ?? null : null;
        const classificacaoFinal = cat ? cat.classificacao : item.classificacao;

        // Salvar regra de estabelecimento se o usuário marcou
        if (item.salvarRegraCategoria && cat && item.padraoEstabelecimento.length >= 2) {
          db.prepare(
            `INSERT INTO regras_estabelecimento (id, padrao_normalizado, categoria_id, classificacao, created_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(padrao_normalizado) DO UPDATE SET
               categoria_id = excluded.categoria_id,
               classificacao = excluded.classificacao`
          ).run(
            crypto.randomUUID(),
            item.padraoEstabelecimento,
            cat.id,
            cat.classificacao,
            agora
          );
          regrasAprendidas += 1;
        }

        // Caso A: Transferência unificada entre duas contas do próprio usuário
        if (
          entrada.destinoTipo === 'conta' &&
          item.tipo === 'transferencia' &&
          item.contaDestinoTransferenciaId
        ) {
          if (item.lancamentoConciliadoId) {
            const ponta = repo.obterLancamentoPorId(item.lancamentoConciliadoId);
            if (ponta) {
              const contaOrigem =
                ponta.tipo === 'receita' ? entrada.destinoId : item.contaDestinoTransferenciaId;
              const contaDestino =
                ponta.tipo === 'receita' ? item.contaDestinoTransferenciaId : entrada.destinoId;

              db.prepare(
                `UPDATE lancamentos
                 SET tipo = 'transferencia', conta_id = ?, conta_destino_id = ?, categoria_id = NULL, classificacao = NULL,
                     status = 'confirmado', fitid_banco = COALESCE(fitid_banco, ?), lote_importacao_id = ?
                 WHERE id = ?`
              ).run(contaOrigem, contaDestino, item.fitid, loteId, ponta.id);

              conciliados += 1;
              idsConciliados.add(ponta.id);
              continue;
            }
          }
        }

        // Caso B: Confirmar parcela prevista existente
        if (item.acao === 'confirmar_parcela' && item.lancamentoConciliadoId) {
          const alvo = repo.obterLancamentoPorId(item.lancamentoConciliadoId);
          if (alvo) {
            db.prepare(
              `UPDATE lancamentos
               SET status = 'confirmado', valor = ?, fitid_banco = ?, lote_importacao_id = ?
               WHERE id = ?`
            ).run(item.valor, item.fitid, loteId, alvo.id);
            if (alvo.faturaId) faturasAfetadas.add(alvo.faturaId);
            parcelasConfirmadas += 1;
            idsConciliados.add(alvo.id);
            continue;
          }
        }

        // Caso C: Conciliação com lançamento manual existente (data e valor do banco + categoria e observações do usuário)
        if (item.lancamentoConciliadoId) {
          const alvo = repo.obterLancamentoPorId(item.lancamentoConciliadoId);
          if (alvo) {
            db.prepare(
              `UPDATE lancamentos
               SET data = ?, valor = ?, status = 'confirmado',
                   categoria_id = COALESCE(?, categoria_id),
                   classificacao = COALESCE(?, classificacao),
                   fitid_banco = ?, lote_importacao_id = ?
               WHERE id = ?`
            ).run(
              item.data,
              item.valor,
              cat?.id ?? null,
              classificacaoFinal,
              item.fitid,
              loteId,
              alvo.id
            );
            if (alvo.faturaId) faturasAfetadas.add(alvo.faturaId);
            conciliados += 1;
            idsConciliados.add(alvo.id);
            continue;
          }
        }

        // Caso D: Novo lançamento em CARTÃO
        if (entrada.destinoTipo === 'cartao' && cartao) {
          const cicloAtual = entrada.faturaMesReferencia
            ? calcularFaturaPorMesReferencia(
                entrada.faturaMesReferencia,
                cartao.diaFechamento,
                cartao.diaVencimento
              )
            : calcularFaturaParaCompra(item.data, cartao.diaFechamento, cartao.diaVencimento);

          const fatura = garantirFaturaInterno(cartao.id, cicloAtual);
          faturasAfetadas.add(fatura.id);

          let grupoParcelasId: string | null = null;
          const temParcelas =
            item.tipo === 'despesa' &&
            item.parcelaNumero !== null &&
            item.parcelaTotal !== null &&
            item.parcelaTotal >= 2;

          if (temParcelas) {
            grupoParcelasId = crypto.randomUUID();
            db.prepare(
              `INSERT INTO grupos_parcelas (id, descricao, valor_total, total_parcelas, cartao_id, created_at)
               VALUES (?, ?, ?, ?, ?, ?)`
            ).run(
              grupoParcelasId,
              item.descricao,
              item.valor * item.parcelaTotal!,
              item.parcelaTotal!,
              cartao.id,
              agora
            );
          }

          db.prepare(
            `INSERT INTO lancamentos
             (id, data, descricao, valor, tipo, cartao_id, fatura_id, categoria_id, classificacao, status, fonte,
              grupo_parcelas_id, parcela_numero, parcela_total, fitid_banco, lote_importacao_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmado', 'importado', ?, ?, ?, ?, ?, ?)`
          ).run(
            crypto.randomUUID(),
            item.data,
            item.descricao,
            item.valor,
            item.tipo === 'estorno' ? 'estorno' : 'despesa',
            cartao.id,
            fatura.id,
            cat?.id ?? null,
            classificacaoFinal,
            grupoParcelasId,
            temParcelas ? item.parcelaNumero : null,
            temParcelas ? item.parcelaTotal : null,
            item.fitid,
            loteId,
            agora
          );
          importados += 1;

          // Se é parcela intermediária (ex.: 3/10) e usuário manteve criarParcelasFuturas !== false,
          // já projeta parcelas futuras (4/10..10/10) como 'previsto' nas próximas faturas!
          if (
            temParcelas &&
            grupoParcelasId &&
            item.criarParcelasFuturas !== false &&
            item.parcelaNumero! < item.parcelaTotal!
          ) {
            for (let p = item.parcelaNumero! + 1; p <= item.parcelaTotal!; p++) {
              const offsetMeses = p - item.parcelaNumero!;
              const mesFuturo = somarMeses(fatura.mesReferencia, offsetMeses);
              const cicloFuturo = calcularFaturaPorMesReferencia(
                mesFuturo,
                cartao.diaFechamento,
                cartao.diaVencimento
              );
              const faturaFutura = garantirFaturaInterno(cartao.id, cicloFuturo);
              faturasAfetadas.add(faturaFutura.id);

              db.prepare(
                `INSERT INTO lancamentos
                 (id, data, descricao, valor, tipo, cartao_id, fatura_id, categoria_id, classificacao, status, fonte,
                  grupo_parcelas_id, parcela_numero, parcela_total, lote_importacao_id, created_at)
                 VALUES (?, ?, ?, ?, 'despesa', ?, ?, ?, ?, 'previsto', 'importado', ?, ?, ?, ?, ?)`
              ).run(
                crypto.randomUUID(),
                item.data,
                item.descricao,
                item.valor,
                cartao.id,
                faturaFutura.id,
                cat?.id ?? null,
                classificacaoFinal,
                grupoParcelasId,
                p,
                item.parcelaTotal!,
                loteId,
                agora
              );
              parcelasFuturasGeradas += 1;
            }
          }
          continue;
        }

        // Caso E: Pagamento de fatura de cartão vindo do extrato da CONTA bancária (ex.: PIX fatura)
        if (entrada.destinoTipo === 'conta' && item.tipo === 'pagamento_fatura') {
          const cartaoPago = item.cartaoPagamentoFaturaId
            ? repo.obterCartao(item.cartaoPagamentoFaturaId)
            : null;

          if (cartaoPago) {
            const mesAlvo =
              item.mesFaturaPagamento && /^\d{4}-(0[1-9]|1[0-2])$/.test(item.mesFaturaPagamento)
                ? item.mesFaturaPagamento
                : item.data.slice(0, 7);
            const cicloPago = calcularFaturaPorMesReferencia(
              mesAlvo,
              cartaoPago.diaFechamento,
              cartaoPago.diaVencimento
            );
            const faturaPaga = garantirFaturaInterno(cartaoPago.id, cicloPago);
            faturasAfetadas.add(faturaPaga.id);

            db.prepare(
              `INSERT INTO lancamentos
               (id, data, descricao, valor, tipo, conta_id, fatura_id, status, fonte, fitid_banco, lote_importacao_id, created_at)
               VALUES (?, ?, ?, ?, 'pagamento_fatura', ?, ?, 'confirmado', 'importado', ?, ?, ?)`
            ).run(
              crypto.randomUUID(),
              item.data,
              item.descricao,
              item.valor,
              entrada.destinoId,
              faturaPaga.id,
              item.fitid,
              loteId,
              agora
            );
            importados += 1;
            continue;
          }

          // Outro cartão não cadastrado no sistema -> grava como despesa em "Outras Faturas"
          const catOutrasFaturas =
            cat ??
            categoriasMap.get('sub-outras-faturas') ??
            categoriasMap.get('cat-financeiro') ??
            null;

          db.prepare(
            `INSERT INTO lancamentos
             (id, data, descricao, valor, tipo, conta_id, categoria_id, classificacao, status, fonte,
              fitid_banco, lote_importacao_id, created_at)
             VALUES (?, ?, ?, ?, 'despesa', ?, ?, ?, 'confirmado', 'importado', ?, ?, ?)`
          ).run(
            crypto.randomUUID(),
            item.data,
            item.descricao,
            item.valor,
            entrada.destinoId,
            catOutrasFaturas?.id ?? null,
            catOutrasFaturas?.classificacao ?? 'ajustavel',
            item.fitid,
            loteId,
            agora
          );
          importados += 1;
          continue;
        }

        // Caso F: Novo lançamento em CONTA bancária
        const tipoConta: Lancamento['tipo'] =
          item.tipo === 'receita' ? 'receita' : 'despesa';

        db.prepare(
          `INSERT INTO lancamentos
           (id, data, descricao, valor, tipo, conta_id, categoria_id, classificacao, status, fonte,
            fitid_banco, lote_importacao_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmado', 'importado', ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          item.data,
          item.descricao,
          item.valor,
          tipoConta,
          entrada.destinoId,
          cat?.id ?? null,
          classificacaoFinal,
          item.fitid,
          loteId,
          agora
        );
        importados += 1;
      }

      for (const fid of faturasAfetadas) {
        repo.recomputarStatusFatura(fid);
      }

      const resumoLote = {
        importados,
        conciliados,
        parcelasConfirmadas,
        ignorados,
        regrasAprendidas,
      };

      db.prepare('UPDATE lotes_importacao SET resumo_json = ? WHERE id = ?').run(
        JSON.stringify(resumoLote),
        loteId
      );

      // Alerta de lançamentos manuais sem par na fatura importada (Seção 9.11)
      let manuaisSemPar: ResultadoConfirmarImportacao['manuaisSemPar'] = [];
      if (faturaPrincipalId) {
        const lancsFatura = repo
          .listarTodosLancamentos()
          .filter((l) => l.faturaId === faturaPrincipalId);
        manuaisSemPar = encontrarManuaisSemParNaFatura(lancsFatura, idsConciliados);
      }

      return {
        loteId,
        importados,
        conciliados,
        parcelasConfirmadas,
        parcelasFuturasGeradas,
        ignorados,
        regrasAprendidas,
        manuaisSemPar,
      };
    });

    const resultado = exec();
    db.prepare('UPDATE configuracoes SET alteracoes_pendentes = 1 WHERE id = 1').run();
    this.aoAlterar?.();
    return resultado;
  }
}

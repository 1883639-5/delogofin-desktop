import { describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { CATEGORIAS_PADRAO } from '@/dominio/categoriasPadrao';
import { RepositorioDelogoFin } from '@/main/db/repositorio';

function criarRepoEmMemoria(dataIso = '2026-12-10T15:00:00.000Z') {
  let atual = new Date(dataIso);
  const repo = new RepositorioDelogoFin(':memory:', { agora: () => atual });
  return {
    repo,
    avancarTempo(novaIso: string) {
      atual = new Date(novaIso);
    },
  };
}

describe('Repositório SQLite — Critérios de aceite end-to-end', () => {
  it('semeia árvore de categorias e subcategorias padrão (v2), permite criar/editar subcategorias e migra banco v1 sem perda', () => {
    const { repo } = criarRepoEmMemoria();
    const cats = repo.listarCategorias();
    expect(cats).toHaveLength(CATEGORIAS_PADRAO.length);
    expect(cats.some((c) => c.id === 'sub-outras-faturas' && c.parentId === 'cat-financeiro')).toBe(true);
    expect(cats.some((c) => c.id === 'sub-cafezinhos' && c.parentId === 'cat-alimentacao')).toBe(true);

    // Permite editar categoria padrão e criar nova subcategoria com nome "Outros" em outro grupo
    const editada = repo.editarCategoria({
      id: 'cat-mercado',
      nome: 'Supermercado & Feira',
      tipo: 'despesa',
      icone: 'shopping-cart',
      cor: '#1F6F5C',
      classificacao: 'essencial',
      limiteMensal: 120000,
    });
    expect(editada.nome).toBe('Supermercado & Feira');
    expect(editada.limiteMensal).toBe(120000);

    const novaSub = repo.criarCategoria({
      parentId: 'cat-saude',
      nome: 'Outros',
      tipo: 'despesa',
      icone: 'pill',
      cor: '#2D8A6B',
      classificacao: 'essencial',
    });
    expect(novaSub.parentId).toBe('cat-saude');

    const cfg = repo.obterConfig();
    expect(cfg.provedorIa).toBe('gemini');
    expect(cfg.tomIa).toBe('rigido');
    repo.fechar();

    // Testa migração não-destrutiva v1 -> v2 preservando lançamentos existentes
    const dbV1 = new Database(':memory:');
    dbV1.exec(`
      CREATE TABLE configuracoes (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, renda_referencia INTEGER NOT NULL DEFAULT 0, tema TEXT NOT NULL DEFAULT 'sistema', tom_ia TEXT NOT NULL DEFAULT 'rigido', provedor_ia TEXT NOT NULL DEFAULT 'gemini', limite_mensal_ia_usd_cents INTEGER NOT NULL DEFAULT 300, nome_dispositivo TEXT NOT NULL, device_id TEXT NOT NULL, ultima_versao_sync INTEGER NOT NULL DEFAULT 0, ultimo_hash_sync TEXT, ultima_sync_em TEXT, alteracoes_pendentes INTEGER NOT NULL DEFAULT 0);
      INSERT INTO configuracoes (id, nome, nome_dispositivo, device_id) VALUES (1, 'Jefferson', 'PC', 'dev-1');
      CREATE TABLE contas (id TEXT PRIMARY KEY, nome TEXT NOT NULL, banco TEXT NOT NULL, tipo TEXT NOT NULL, saldo_inicial INTEGER NOT NULL DEFAULT 0, data_saldo_inicial TEXT NOT NULL, saldo_conferido_em TEXT NOT NULL, created_at TEXT NOT NULL);
      INSERT INTO contas VALUES ('c-cx', 'Caixa', 'caixa', 'corrente', 100000, '2026-12-01', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z');
      CREATE TABLE cartoes (id TEXT PRIMARY KEY, nome TEXT NOT NULL, banco TEXT NOT NULL, bandeira TEXT NOT NULL, limite INTEGER NOT NULL, dia_fechamento INTEGER NOT NULL, dia_vencimento INTEGER NOT NULL, conta_pagamento_id TEXT, created_at TEXT NOT NULL);
      CREATE TABLE faturas (id TEXT PRIMARY KEY, cartao_id TEXT NOT NULL, mes_referencia TEXT NOT NULL, fechamento TEXT NOT NULL, vencimento TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE categorias (id TEXT PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL, icone TEXT NOT NULL, cor TEXT NOT NULL, classificacao TEXT, limite_mensal INTEGER, padrao INTEGER NOT NULL DEFAULT 1, UNIQUE (tipo, nome));
      INSERT INTO categorias VALUES ('cat-restaurantes', 'Restaurantes', 'despesa', 'utensils', '#D48A27', 'ajustavel', 50000, 1);
      CREATE TABLE recorrencias (id TEXT PRIMARY KEY, descricao TEXT NOT NULL, valor INTEGER NOT NULL, tipo TEXT NOT NULL, categoria_id TEXT, conta_id TEXT, cartao_id TEXT, dia_do_mes INTEGER NOT NULL, inicio TEXT NOT NULL, duracao TEXT NOT NULL, gerado_ate TEXT, ativa INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
      CREATE TABLE grupos_parcelas (id TEXT PRIMARY KEY, descricao TEXT NOT NULL, valor_total INTEGER NOT NULL, total_parcelas INTEGER NOT NULL, cartao_id TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE lotes_importacao (id TEXT PRIMARY KEY, nome_arquivo TEXT NOT NULL, tipo TEXT NOT NULL, banco TEXT NOT NULL, importado_em TEXT NOT NULL, total_linhas INTEGER NOT NULL DEFAULT 0, resumo_json TEXT);
      CREATE TABLE lancamentos (id TEXT PRIMARY KEY, data TEXT NOT NULL, descricao TEXT NOT NULL, valor INTEGER NOT NULL, tipo TEXT NOT NULL, conta_id TEXT, cartao_id TEXT, conta_destino_id TEXT, fatura_id TEXT, categoria_id TEXT, classificacao TEXT, status TEXT NOT NULL, fonte TEXT NOT NULL, grupo_parcelas_id TEXT, parcela_numero INTEGER, parcela_total INTEGER, recorrencia_id TEXT, fitid_banco TEXT, lote_importacao_id TEXT, observacao TEXT, created_at TEXT NOT NULL);
      INSERT INTO lancamentos (id, data, descricao, valor, tipo, conta_id, categoria_id, classificacao, status, fonte, created_at)
      VALUES ('l-v1', '2026-12-03', 'Almoço', 4500, 'despesa', 'c-cx', 'cat-restaurantes', 'ajustavel', 'confirmado', 'manual', '2026-12-03T12:00:00Z');
      CREATE TABLE modelos_csv (id TEXT PRIMARY KEY, banco TEXT NOT NULL, nome TEXT NOT NULL, separador TEXT NOT NULL, mapa_colunas_json TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE regras_estabelecimento (id TEXT PRIMARY KEY, padrao_normalizado TEXT NOT NULL UNIQUE, categoria_id TEXT NOT NULL, classificacao TEXT, created_at TEXT NOT NULL);
      CREATE TABLE dividas (id TEXT PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL, saldo INTEGER NOT NULL, juros_mensal_bps INTEGER NOT NULL DEFAULT 0, pagamento_minimo INTEGER NOT NULL DEFAULT 0, dia_vencimento INTEGER, recorrencia_id TEXT, ativa INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
      CREATE TABLE metas (id TEXT PRIMARY KEY, nome TEXT NOT NULL, valor_alvo INTEGER NOT NULL, valor_atual INTEGER NOT NULL DEFAULT 0, prazo TEXT, created_at TEXT NOT NULL);
      CREATE TABLE analises_ia (id TEXT PRIMARY KEY, mes_referencia TEXT NOT NULL, tipo TEXT NOT NULL, provedor TEXT NOT NULL, modelo TEXT NOT NULL, entrada_json TEXT NOT NULL, saida_json TEXT NOT NULL, custo_usd_cents REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
      CREATE TABLE uso_ia (id TEXT PRIMARY KEY, mes_referencia TEXT NOT NULL, provedor TEXT NOT NULL, modelo TEXT NOT NULL, finalidade TEXT NOT NULL, tokens_entrada INTEGER NOT NULL DEFAULT 0, tokens_saida INTEGER NOT NULL DEFAULT 0, custo_usd_cents REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
      PRAGMA user_version = 1;
    `);

    const repoMigrado = new RepositorioDelogoFin(dbV1);
    const lancMigrado = repoMigrado.listarLancamentosEnriquecidos()[0];
    expect(lancMigrado.id).toBe('l-v1');
    expect(lancMigrado.categoriaId).toBe('sub-comer-fora');
    expect(lancMigrado.categoriaNome).toBe('Alimentação › Comer fora');
    expect(repoMigrado.obterCategoria('sub-comer-fora')?.limiteMensal).toBe(50000);
    repoMigrado.fechar();
  });

  it('compra de R$ 189,90 em 10/12 no cartão (fecha 28, vence 5) cai na fatura de janeiro', () => {
    const { repo } = criarRepoEmMemoria('2026-12-10T15:00:00.000Z');
    const cc = repo.criarCartao({
      nome: 'Bradesco Visa',
      banco: 'bradesco',
      bandeira: 'visa',
      limite: 500000,
      diaFechamento: 28,
      diaVencimento: 5,
      contaPagamentoId: null,
    });

    repo.criarLancamento({
      modo: 'cartao',
      descricao: 'Mercado Livre',
      valor: 18990,
      data: '2026-12-10',
      cartaoId: cc.id,
      categoriaId: 'sub-eletronicos',
      parcelas: 1,
    });

    const faturas = repo.listarFaturasComTotaisPorCartao(cc.id);
    expect(faturas).toHaveLength(1);
    expect(faturas[0].mesReferencia).toBe('2027-01');
    expect(faturas[0].totalLiquido).toBe(18990);

    // No extrato de dezembro não aparece; no de janeiro aparece!
    expect(repo.obterExtrato('2026-12', 'todos').itens).toHaveLength(0);
    expect(repo.obterExtrato('2027-01', 'todos').itens).toHaveLength(1);
    repo.fechar();
  });

  it('10x de R$ 3.899,00 em 10/12: 1/10 em jan/2027, 10/10 em out/2027, nada em nov/2027 e compromete limite total', () => {
    const { repo } = criarRepoEmMemoria('2026-12-10T15:00:00.000Z');
    const cc = repo.criarCartao({
      nome: 'Mercado Pago',
      banco: 'mercadopago',
      bandeira: 'visa',
      limite: 600000,
      diaFechamento: 28,
      diaVencimento: 5,
      contaPagamentoId: null,
    });

    const { lancamentosCriados } = repo.criarLancamento({
      modo: 'cartao',
      descricao: 'Notebook',
      valor: 389900,
      data: '2026-12-10',
      cartaoId: cc.id,
      categoriaId: 'sub-eletronicos',
      parcelas: 10,
    });

    expect(lancamentosCriados).toHaveLength(10);
    const faturas = repo.listarFaturasComTotaisPorCartao(cc.id);
    expect(faturas.map((f) => f.mesReferencia)).toEqual([
      '2027-01', '2027-02', '2027-03', '2027-04', '2027-05',
      '2027-06', '2027-07', '2027-08', '2027-09', '2027-10',
    ]);
    expect(repo.obterExtrato('2027-11', 'todos').itens).toHaveLength(0);

    // Limite real comprometido deve refletir TODAS as 10 parcelas (R$ 3.899,00)
    const inicio = repo.obterResumoInicio('2027-01');
    expect(inicio.cartoes[0].limiteCalculado.comprometido).toBe(389900);
    expect(inicio.cartoes[0].limiteCalculado.disponivel).toBe(210100);
    repo.fechar();
  });

  it('recorrente de R$ 119,90 por 12 meses: editar "este e os próximos" em março preserva fevereiro', () => {
    const { repo } = criarRepoEmMemoria('2026-12-05T15:00:00.000Z');
    const conta = repo.criarConta({
      nome: 'Caixa',
      banco: 'caixa',
      tipo: 'corrente',
      saldoInicial: 100000,
      dataSaldoInicial: '2026-12-01',
    });

    const { lancamentosCriados } = repo.criarLancamento({
      modo: 'despesa',
      descricao: 'Internet fibra',
      valor: 11990,
      data: '2026-12-10',
      contaId: conta.id,
      categoriaId: 'sub-internet',
      repetir: true,
      duracaoRecorrencia: '12',
    });

    expect(lancamentosCriados).toHaveLength(12);
    expect(lancamentosCriados[0].data).toBe('2026-12-10');
    expect(lancamentosCriados[11].data).toBe('2027-11-10');

    const marco = lancamentosCriados.find((l) => l.data === '2027-03-10')!;
    repo.editarLancamento({
      id: marco.id,
      descricao: 'Internet fibra',
      valor: 12990,
      data: marco.data,
      categoriaId: 'sub-internet',
      escopo: 'este_e_proximos',
    });

    const fev = repo.obterExtrato('2027-02', 'todos').itens[0];
    const mar = repo.obterExtrato('2027-03', 'todos').itens[0];
    const nov = repo.obterExtrato('2027-11', 'todos').itens[0];

    expect(fev.valor).toBe(11990);
    expect(mar.valor).toBe(12990);
    expect(nov.valor).toBe(12990);
    repo.fechar();
  });

  it('pagar fatura parcial sugere restante e apagar pagamento reabre fatura paga automaticamente', () => {
    const { repo, avancarTempo } = criarRepoEmMemoria('2026-12-10T15:00:00.000Z');
    const conta = repo.criarConta({
      nome: 'BB',
      banco: 'bb',
      tipo: 'corrente',
      saldoInicial: 50000,
      dataSaldoInicial: '2026-12-01',
    });
    const cc = repo.criarCartao({
      nome: 'BB Elo',
      banco: 'bb',
      bandeira: 'elo',
      limite: 100000,
      diaFechamento: 20,
      diaVencimento: 5,
      contaPagamentoId: conta.id,
    });

    repo.criarLancamento({
      modo: 'cartao',
      descricao: 'Farmácia',
      valor: 10000, // R$ 100,00
      data: '2026-12-10',
      cartaoId: cc.id,
      categoriaId: 'cat-saude',
    });

    avancarTempo('2026-12-22T15:00:00.000Z');
    const resumoAntes = repo.obterResumoInicio('2027-01');
    const faturaSugerida = resumoAntes.cartoes[0].faturaParaPagar!;
    expect(faturaSugerida.status).toBe('fechada');
    expect(faturaSugerida.restante).toBe(10000);

    // Paga R$ 40,00
    const pag1 = repo.pagarFatura({
      cartaoId: cc.id,
      faturaId: faturaSugerida.id,
      contaId: conta.id,
      valor: 4000,
      data: '2026-12-22',
    });
    expect(pag1.fatura.status).toBe('fechada');
    expect(pag1.fatura.restante).toBe(6000);

    // Paga R$ 60,00 restantes -> status vira paga
    const pag2 = repo.pagarFatura({
      cartaoId: cc.id,
      faturaId: faturaSugerida.id,
      contaId: conta.id,
      valor: 6000,
      data: '2026-12-22',
    });
    expect(pag2.fatura.status).toBe('paga');
    expect(pag2.fatura.restante).toBe(0);

    // Bloqueia exclusão de conta e cartão enquanto houver pagamento de fatura
    expect(() => repo.excluirConta(conta.id)).toThrow(/pagamentos? de fatura/);
    expect(() => repo.excluirCartao(cc.id)).toThrow(/pagamentos? de fatura/);

    // Excluir o segundo pagamento deve voltar status da fatura para 'fechada'
    repo.excluirLancamento({ id: pag2.lancamento.id, escopo: 'so_este' });
    const faturasApos = repo.listarFaturasComTotaisPorCartao(cc.id);
    expect(faturasApos[0].status).toBe('fechada');
    expect(faturasApos[0].restante).toBe(6000);
    repo.fechar();
  });

  it('corrigir saldo no mesmo dia não conta duas vezes pagamento anterior e recusa transferência para mesma conta', () => {
    const { repo, avancarTempo } = criarRepoEmMemoria('2026-12-05T10:00:00.000Z');
    const c1 = repo.criarConta({
      nome: 'Mercado Pago',
      banco: 'mercadopago',
      tipo: 'corrente',
      saldoInicial: 50000,
      dataSaldoInicial: '2026-12-01',
    });

    // Pagamento às 11h
    avancarTempo('2026-12-05T11:00:00.000Z');
    repo.criarLancamento({
      modo: 'despesa',
      descricao: 'Padaria',
      valor: 2500,
      data: '2026-12-05',
      contaId: c1.id,
      categoriaId: 'cat-mercado',
    });

    // Usuário olha o banco às 13h e corrige saldo de hoje para R$ 475,00
    avancarTempo('2026-12-05T13:00:00.000Z');
    repo.editarConta({
      id: c1.id,
      nome: c1.nome,
      banco: c1.banco,
      tipo: c1.tipo,
      saldoInicial: 47500,
      dataSaldoInicial: '2026-12-05',
      atualizarConferenciaSaldo: true,
    });

    const resumo = repo.obterResumoInicio('2026-12');
    expect(resumo.contas[0].saldo.saldoConfirmado).toBe(47500);

    // Recusa transferência para mesma conta
    expect(() =>
      repo.transferirEntreContas({
        contaOrigemId: c1.id,
        contaDestinoId: c1.id,
        valor: 1000,
        data: '2026-12-05',
      })
    ).toThrow(/diferente/);

    repo.fechar();
  });

  it('permite mover fatura lançada no cartão errado para o cartão certo (incluindo parcelas futuras), mudar mês e excluir fatura', () => {
    const { repo } = criarRepoEmMemoria('2026-12-10T15:00:00.000Z');
    const ccErrado = repo.criarCartao({
      nome: 'Bradesco Errado',
      banco: 'bradesco',
      bandeira: 'visa',
      limite: 500000,
      diaFechamento: 25,
      diaVencimento: 5,
      contaPagamentoId: null,
    });
    const ccCerto = repo.criarCartao({
      nome: 'Caixa Certo',
      banco: 'caixa',
      bandeira: 'elo',
      limite: 500000,
      diaFechamento: 20,
      diaVencimento: 8,
      contaPagamentoId: null,
    });

    // Compra parcelada 3x lançada no cartão errado -> gera jan/2027, fev/2027 e mar/2027
    repo.criarLancamento({
      modo: 'cartao',
      descricao: 'Geladeira 3x',
      valor: 300000,
      data: '2026-12-10',
      cartaoId: ccErrado.id,
      categoriaId: 'sub-moveis',
      parcelas: 3,
    });

    const faturasErradoAntes = repo.listarFaturasComTotaisPorCartao(ccErrado.id);
    expect(faturasErradoAntes).toHaveLength(3);

    // Move fatura de jan/2027 (com moverParcelasFuturas = true) para o cartão certo!
    const mov = repo.moverFaturaParaOutroCartao({
      faturaOrigemId: faturasErradoAntes[0].id,
      cartaoDestinoId: ccCerto.id,
      mesReferenciaDestino: '2027-01',
      moverParcelasFuturas: true,
    });
    expect(mov.movidos).toBe(3);

    // Cartão errado ficou zerado e sem faturas vazias
    expect(repo.listarFaturasComTotaisPorCartao(ccErrado.id)).toHaveLength(0);

    // Cartão certo recebeu todas as 3 faturas (jan, fev, mar)
    const faturasCerto = repo.listarFaturasComTotaisPorCartao(ccCerto.id);
    expect(faturasCerto).toHaveLength(3);
    expect(faturasCerto[0].totalLiquido).toBe(100000);

    // Mudar competência de jan/2027 -> dez/2026 desloca o parcelamento
    const fatAlterada = repo.alterarCompetenciaFatura({
      faturaId: faturasCerto[0].id,
      novoMesReferencia: '2026-12',
    });
    expect(fatAlterada.mesReferencia).toBe('2026-12');

    // Excluir fatura inteira incluindo parcelas futuras limpa tudo
    const del = repo.excluirFaturaCompleta({
      faturaId: fatAlterada.id,
      incluirParcelasFuturas: true,
    });
    expect(del.removidos).toBe(3);
    expect(repo.listarFaturasComTotaisPorCartao(ccCerto.id)).toHaveLength(0);

    repo.fechar();
  });

  it('suporta Conta Carteira, transferência Carteira <-> Banco e "Pagar agora / Recebido" alterando conta e data', () => {
    const { repo } = criarRepoEmMemoria('2026-12-06T12:00:00.000Z');
    const carteira = repo.criarConta({
      nome: 'Carteira',
      banco: 'carteira',
      tipo: 'carteira',
      saldoInicial: 50000, // R$ 500 em espécie
      dataSaldoInicial: '2026-12-01',
    });
    const bradesco = repo.criarConta({
      nome: 'Bradesco',
      banco: 'bradesco',
      tipo: 'corrente',
      saldoInicial: 100000, // R$ 1.000
      dataSaldoInicial: '2026-12-01',
    });

    // Transfere R$ 300 da Carteira para o Bradesco
    const tr = repo.transferirEntreContas({
      contaOrigemId: carteira.id,
      contaDestinoId: bradesco.id,
      valor: 30000,
      data: '2026-12-06',
    });
    expect(tr.tipo).toBe('transferencia');

    // Cria despesa prevista originalmente no Bradesco para dia 10/12
    const { lancamentosCriados } = repo.criarLancamento({
      modo: 'despesa',
      descricao: 'Condomínio',
      valor: 15000,
      data: '2026-12-10',
      contaId: bradesco.id,
      categoriaId: 'sub-condominio',
      repetir: true,
      duracaoRecorrencia: '12',
    });
    expect(lancamentosCriados[0].status).toBe('previsto');

    // Usuário clica "Pagar agora" no dia 06/12 (adiantado) escolhendo pagar com a Carteira!
    const pagoAdiantado = repo.confirmarLancamento({
      id: lancamentosCriados[0].id,
      contaId: carteira.id,
      data: '2026-12-06',
      valor: 15000,
    });
    expect(pagoAdiantado.status).toBe('confirmado');
    expect(pagoAdiantado.contaId).toBe(carteira.id);
    expect(pagoAdiantado.data).toBe('2026-12-06');

    const resumo = repo.obterResumoInicio('2026-12');
    const saldoCarteira = resumo.contas.find((c) => c.id === carteira.id)!.saldo.saldoConfirmado;
    const saldoBradesco = resumo.contas.find((c) => c.id === bradesco.id)!.saldo.saldoConfirmado;

    // Carteira: 500 - 300 (transf) - 150 (condomínio) = R$ 50,00
    expect(saldoCarteira).toBe(5000);
    // Bradesco: 1.000 + 300 (transf) = R$ 1.300,00
    expect(saldoBradesco).toBe(130000);

    repo.fechar();
  });
});

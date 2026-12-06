import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import os from 'node:os';
import {
  CATEGORIAS_PADRAO,
  MAPA_MIGRACAO_CATEGORIAS_V1,
} from '@/dominio/categoriasPadrao';

export const SCHEMA_VERSION = 3;

export function inicializarBanco(db: Database.Database): void {
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');

  const versaoAtual = Number(db.pragma('user_version', { simple: true }) ?? 0);

  if (versaoAtual === 1) {
    migrarV1ParaV2(db);
    migrarV2ParaV3(db);
    db.pragma('foreign_keys = ON');
    return;
  }

  if (versaoAtual === 2) {
    migrarV2ParaV3(db);
    db.pragma('foreign_keys = ON');
    return;
  }

  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS configuracoes (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      nome TEXT NOT NULL DEFAULT 'Jefferson',
      renda_referencia INTEGER NOT NULL DEFAULT 0,
      tema TEXT NOT NULL DEFAULT 'sistema' CHECK (tema IN ('claro', 'escuro', 'sistema')),
      tom_ia TEXT NOT NULL DEFAULT 'rigido' CHECK (tom_ia IN ('rigido', 'equilibrado')),
      provedor_ia TEXT NOT NULL DEFAULT 'gemini' CHECK (provedor_ia IN ('gemini', 'anthropic')),
      limite_mensal_ia_usd_cents INTEGER NOT NULL DEFAULT 300,
      nome_dispositivo TEXT NOT NULL,
      device_id TEXT NOT NULL,
      ultima_versao_sync INTEGER NOT NULL DEFAULT 0,
      ultimo_hash_sync TEXT,
      ultima_sync_em TEXT,
      alteracoes_pendentes INTEGER NOT NULL DEFAULT 0 CHECK (alteracoes_pendentes IN (0, 1))
    );

    CREATE TABLE IF NOT EXISTS contas (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      banco TEXT NOT NULL CHECK (banco IN ('caixa', 'bb', 'bradesco', 'mercadopago', 'nubank', 'asaas', 'carteira', 'outro')),
      tipo TEXT NOT NULL CHECK (tipo IN ('corrente', 'poupanca', 'carteira')),
      saldo_inicial INTEGER NOT NULL DEFAULT 0,
      data_saldo_inicial TEXT NOT NULL,
      saldo_conferido_em TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cartoes (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      banco TEXT NOT NULL CHECK (banco IN ('caixa', 'bb', 'bradesco', 'mercadopago', 'nubank', 'asaas', 'carteira', 'outro')),
      bandeira TEXT NOT NULL CHECK (bandeira IN ('visa', 'mastercard', 'elo', 'outra')),
      limite INTEGER NOT NULL CHECK (limite > 0),
      dia_fechamento INTEGER NOT NULL CHECK (dia_fechamento BETWEEN 1 AND 31),
      dia_vencimento INTEGER NOT NULL CHECK (dia_vencimento BETWEEN 1 AND 31),
      conta_pagamento_id TEXT REFERENCES contas(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS faturas (
      id TEXT PRIMARY KEY,
      cartao_id TEXT NOT NULL REFERENCES cartoes(id) ON DELETE CASCADE,
      mes_referencia TEXT NOT NULL,
      fechamento TEXT NOT NULL,
      vencimento TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'fechada', 'paga')),
      created_at TEXT NOT NULL,
      UNIQUE (cartao_id, mes_referencia)
    );

    CREATE TABLE IF NOT EXISTS categorias (
      id TEXT PRIMARY KEY,
      parent_id TEXT REFERENCES categorias(id) ON DELETE CASCADE,
      nome TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK (tipo IN ('receita', 'despesa')),
      icone TEXT NOT NULL DEFAULT 'circle-dot',
      cor TEXT NOT NULL DEFAULT '#1F6F5C',
      classificacao TEXT CHECK (
        (tipo = 'receita' AND classificacao IS NULL) OR
        (tipo = 'despesa' AND classificacao IN ('essencial', 'ajustavel', 'superfluo'))
      ),
      limite_mensal INTEGER CHECK (limite_mensal IS NULL OR limite_mensal > 0),
      padrao INTEGER NOT NULL DEFAULT 0 CHECK (padrao IN (0, 1))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_categorias_unico
      ON categorias (tipo, COALESCE(parent_id, ''), nome COLLATE NOCASE);

    CREATE INDEX IF NOT EXISTS idx_categorias_parent ON categorias (parent_id);

    CREATE TABLE IF NOT EXISTS recorrencias (
      id TEXT PRIMARY KEY,
      descricao TEXT NOT NULL,
      valor INTEGER NOT NULL CHECK (valor > 0),
      tipo TEXT NOT NULL CHECK (tipo IN ('despesa', 'receita')),
      categoria_id TEXT REFERENCES categorias(id) ON DELETE SET NULL,
      conta_id TEXT REFERENCES contas(id) ON DELETE CASCADE,
      cartao_id TEXT REFERENCES cartoes(id) ON DELETE CASCADE,
      dia_do_mes INTEGER NOT NULL CHECK (dia_do_mes BETWEEN 1 AND 31),
      inicio TEXT NOT NULL,
      duracao TEXT NOT NULL CHECK (duracao IN ('6', '12', '24', 'sempre')),
      gerado_ate TEXT,
      ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
      created_at TEXT NOT NULL,
      CHECK ((conta_id IS NOT NULL AND cartao_id IS NULL) OR (conta_id IS NULL AND cartao_id IS NOT NULL)),
      CHECK (cartao_id IS NULL OR tipo = 'despesa')
    );

    CREATE TABLE IF NOT EXISTS grupos_parcelas (
      id TEXT PRIMARY KEY,
      descricao TEXT NOT NULL,
      valor_total INTEGER NOT NULL CHECK (valor_total > 0),
      total_parcelas INTEGER NOT NULL CHECK (total_parcelas BETWEEN 1 AND 48),
      cartao_id TEXT NOT NULL REFERENCES cartoes(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lotes_importacao (
      id TEXT PRIMARY KEY,
      nome_arquivo TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK (tipo IN ('ofx', 'csv', 'pdf')),
      banco TEXT NOT NULL,
      importado_em TEXT NOT NULL,
      total_linhas INTEGER NOT NULL DEFAULT 0,
      resumo_json TEXT
    );

    CREATE TABLE IF NOT EXISTS lancamentos (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      descricao TEXT NOT NULL,
      valor INTEGER NOT NULL CHECK (valor > 0),
      tipo TEXT NOT NULL CHECK (tipo IN ('despesa', 'receita', 'transferencia', 'pagamento_fatura', 'estorno')),
      conta_id TEXT REFERENCES contas(id) ON DELETE CASCADE,
      cartao_id TEXT REFERENCES cartoes(id) ON DELETE CASCADE,
      conta_destino_id TEXT REFERENCES contas(id) ON DELETE RESTRICT,
      fatura_id TEXT REFERENCES faturas(id) ON DELETE CASCADE,
      categoria_id TEXT REFERENCES categorias(id) ON DELETE SET NULL,
      classificacao TEXT CHECK (classificacao IS NULL OR classificacao IN ('essencial', 'ajustavel', 'superfluo')),
      status TEXT NOT NULL DEFAULT 'confirmado' CHECK (status IN ('previsto', 'confirmado')),
      fonte TEXT NOT NULL DEFAULT 'manual' CHECK (fonte IN ('manual', 'importado')),
      grupo_parcelas_id TEXT REFERENCES grupos_parcelas(id) ON DELETE CASCADE,
      parcela_numero INTEGER,
      parcela_total INTEGER,
      recorrencia_id TEXT REFERENCES recorrencias(id) ON DELETE SET NULL,
      fitid_banco TEXT,
      lote_importacao_id TEXT REFERENCES lotes_importacao(id) ON DELETE SET NULL,
      observacao TEXT,
      created_at TEXT NOT NULL,

      -- Exatamente uma origem: conta OU cartão
      CHECK ((conta_id IS NOT NULL AND cartao_id IS NULL) OR (conta_id IS NULL AND cartao_id IS NOT NULL)),
      -- Cartão exige fatura e tipo despesa ou estorno
      CHECK (cartao_id IS NULL OR (fatura_id IS NOT NULL AND tipo IN ('despesa', 'estorno'))),
      -- Transferência exige conta_destino diferente da origem
      CHECK (
        (tipo = 'transferencia' AND conta_id IS NOT NULL AND conta_destino_id IS NOT NULL AND conta_destino_id != conta_id) OR
        (tipo != 'transferencia' AND conta_destino_id IS NULL)
      ),
      -- Pagamento de fatura exige conta e fatura
      CHECK (tipo != 'pagamento_fatura' OR (conta_id IS NOT NULL AND fatura_id IS NOT NULL)),
      -- Campos de parcela todos preenchidos ou todos vazios
      CHECK (
        (grupo_parcelas_id IS NULL AND parcela_numero IS NULL AND parcela_total IS NULL) OR
        (grupo_parcelas_id IS NOT NULL AND parcela_numero IS NOT NULL AND parcela_total IS NOT NULL AND parcela_numero BETWEEN 1 AND parcela_total)
      )
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_lancamentos_recorrencia_data
      ON lancamentos (recorrencia_id, data)
      WHERE recorrencia_id IS NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_lancamentos_data ON lancamentos (data);
    CREATE INDEX IF NOT EXISTS idx_lancamentos_conta ON lancamentos (conta_id);
    CREATE INDEX IF NOT EXISTS idx_lancamentos_cartao ON lancamentos (cartao_id);
    CREATE INDEX IF NOT EXISTS idx_lancamentos_fatura ON lancamentos (fatura_id);
    CREATE INDEX IF NOT EXISTS idx_faturas_mes ON faturas (mes_referencia);

    CREATE TABLE IF NOT EXISTS modelos_csv (
      id TEXT PRIMARY KEY,
      banco TEXT NOT NULL,
      nome TEXT NOT NULL,
      separador TEXT NOT NULL DEFAULT ';',
      mapa_colunas_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS regras_estabelecimento (
      id TEXT PRIMARY KEY,
      padrao_normalizado TEXT NOT NULL UNIQUE,
      categoria_id TEXT NOT NULL REFERENCES categorias(id) ON DELETE CASCADE,
      classificacao TEXT CHECK (classificacao IS NULL OR classificacao IN ('essencial', 'ajustavel', 'superfluo')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dividas (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK (tipo IN ('rotativo', 'cheque_especial', 'consignado', 'emprestimo', 'financiamento', 'outro')),
      saldo INTEGER NOT NULL CHECK (saldo >= 0),
      juros_mensal_bps INTEGER NOT NULL DEFAULT 0,
      pagamento_minimo INTEGER NOT NULL DEFAULT 0,
      dia_vencimento INTEGER CHECK (dia_vencimento IS NULL OR dia_vencimento BETWEEN 1 AND 31),
      recorrencia_id TEXT REFERENCES recorrencias(id) ON DELETE SET NULL,
      ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS metas (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      valor_alvo INTEGER NOT NULL CHECK (valor_alvo > 0),
      valor_atual INTEGER NOT NULL DEFAULT 0 CHECK (valor_atual >= 0),
      prazo TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analises_ia (
      id TEXT PRIMARY KEY,
      mes_referencia TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK (tipo IN ('diagnostico', 'alocacao', 'chat')),
      provedor TEXT NOT NULL,
      modelo TEXT NOT NULL,
      entrada_json TEXT NOT NULL,
      saida_json TEXT NOT NULL,
      custo_usd_cents REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uso_ia (
      id TEXT PRIMARY KEY,
      mes_referencia TEXT NOT NULL,
      provedor TEXT NOT NULL,
      modelo TEXT NOT NULL,
      finalidade TEXT NOT NULL,
      tokens_entrada INTEGER NOT NULL DEFAULT 0,
      tokens_saida INTEGER NOT NULL DEFAULT 0,
      custo_usd_cents REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- Tabelas de Contracheque (Olerite) e Consignados (v2)
    CREATE TABLE IF NOT EXISTS consignados (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      instituicao TEXT NOT NULL DEFAULT '',
      codigo_rubrica TEXT,
      valor_parcela INTEGER NOT NULL CHECK (valor_parcela > 0),
      parcela_atual INTEGER NOT NULL CHECK (parcela_atual >= 0),
      total_parcelas INTEGER NOT NULL CHECK (total_parcelas >= 1),
      juros_mensal_bps INTEGER NOT NULL DEFAULT 180,
      saldo_devedor_manual INTEGER CHECK (saldo_devedor_manual IS NULL OR saldo_devedor_manual >= 0),
      ultima_competencia TEXT,
      ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
      observacao TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contracheques (
      id TEXT PRIMARY KEY,
      competencia TEXT NOT NULL UNIQUE,
      data_recebimento TEXT NOT NULL,
      orgao_empregador TEXT NOT NULL DEFAULT '',
      bruto_total INTEGER NOT NULL DEFAULT 0,
      descontos_total INTEGER NOT NULL DEFAULT 0,
      consignados_total INTEGER NOT NULL DEFAULT 0,
      liquido_total INTEGER NOT NULL DEFAULT 0,
      conta_destino_id TEXT REFERENCES contas(id) ON DELETE SET NULL,
      lancamento_liquido_id TEXT REFERENCES lancamentos(id) ON DELETE SET NULL,
      nome_arquivo TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contracheque_itens (
      id TEXT PRIMARY KEY,
      contracheque_id TEXT NOT NULL REFERENCES contracheques(id) ON DELETE CASCADE,
      codigo TEXT,
      descricao TEXT NOT NULL,
      natureza TEXT NOT NULL CHECK (natureza IN ('provento', 'desconto_oficial', 'consignado', 'outro_desconto')),
      valor INTEGER NOT NULL CHECK (valor > 0),
      parcela_atual INTEGER,
      total_parcelas INTEGER,
      consignado_id TEXT REFERENCES consignados(id) ON DELETE SET NULL,
      ordem INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_contracheque_itens_cc ON contracheque_itens (contracheque_id);

    CREATE TABLE IF NOT EXISTS aportes_metas (
      id TEXT PRIMARY KEY,
      meta_id TEXT NOT NULL REFERENCES metas(id) ON DELETE CASCADE,
      valor INTEGER NOT NULL CHECK (valor > 0),
      data TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_aportes_metas_data ON aportes_metas (data);

    PRAGMA user_version = 3;
  `);

  semearDadosIniciais(db);
}

function migrarV1ParaV2(db: Database.Database): void {
  db.pragma('foreign_keys = OFF');

  const tx = db.transaction(() => {
    // 1. Recriar tabela categorias com parent_id e índice único por nível hierárquico
    db.exec(`
      CREATE TABLE categorias_v2 (
        id TEXT PRIMARY KEY,
        parent_id TEXT REFERENCES categorias(id) ON DELETE CASCADE,
        nome TEXT NOT NULL,
        tipo TEXT NOT NULL CHECK (tipo IN ('receita', 'despesa')),
        icone TEXT NOT NULL DEFAULT 'circle-dot',
        cor TEXT NOT NULL DEFAULT '#1F6F5C',
        classificacao TEXT CHECK (
          (tipo = 'receita' AND classificacao IS NULL) OR
          (tipo = 'despesa' AND classificacao IN ('essencial', 'ajustavel', 'superfluo'))
        ),
        limite_mensal INTEGER CHECK (limite_mensal IS NULL OR limite_mensal > 0),
        padrao INTEGER NOT NULL DEFAULT 0 CHECK (padrao IN (0, 1))
      );

      INSERT INTO categorias_v2 (id, parent_id, nome, tipo, icone, cor, classificacao, limite_mensal, padrao)
      SELECT id, NULL, nome, tipo, icone, cor, classificacao, limite_mensal, padrao
      FROM categorias;

      DROP TABLE categorias;
      ALTER TABLE categorias_v2 RENAME TO categorias;

      CREATE UNIQUE INDEX idx_categorias_unico
        ON categorias (tipo, COALESCE(parent_id, ''), nome COLLATE NOCASE);
      CREATE INDEX idx_categorias_parent ON categorias (parent_id);
    `);

    // 2. Atualizar tabela dividas para aceitar tipo 'consignado'
    db.exec(`
      CREATE TABLE dividas_v2 (
        id TEXT PRIMARY KEY,
        nome TEXT NOT NULL,
        tipo TEXT NOT NULL CHECK (tipo IN ('rotativo', 'cheque_especial', 'consignado', 'emprestimo', 'financiamento', 'outro')),
        saldo INTEGER NOT NULL CHECK (saldo >= 0),
        juros_mensal_bps INTEGER NOT NULL DEFAULT 0,
        pagamento_minimo INTEGER NOT NULL DEFAULT 0,
        dia_vencimento INTEGER CHECK (dia_vencimento IS NULL OR dia_vencimento BETWEEN 1 AND 31),
        recorrencia_id TEXT REFERENCES recorrencias(id) ON DELETE SET NULL,
        ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
        created_at TEXT NOT NULL
      );

      INSERT INTO dividas_v2 (id, nome, tipo, saldo, juros_mensal_bps, pagamento_minimo, dia_vencimento, recorrencia_id, ativa, created_at)
      SELECT id, nome, tipo, saldo, juros_mensal_bps, pagamento_minimo, dia_vencimento, recorrencia_id, ativa, created_at
      FROM dividas;

      DROP TABLE dividas;
      ALTER TABLE dividas_v2 RENAME TO dividas;
    `);

    // 3. Criar novas tabelas de contracheques e consignados
    db.exec(`
      CREATE TABLE IF NOT EXISTS consignados (
        id TEXT PRIMARY KEY,
        nome TEXT NOT NULL,
        instituicao TEXT NOT NULL DEFAULT '',
        codigo_rubrica TEXT,
        valor_parcela INTEGER NOT NULL CHECK (valor_parcela > 0),
        parcela_atual INTEGER NOT NULL CHECK (parcela_atual >= 0),
        total_parcelas INTEGER NOT NULL CHECK (total_parcelas >= 1),
        juros_mensal_bps INTEGER NOT NULL DEFAULT 180,
        saldo_devedor_manual INTEGER CHECK (saldo_devedor_manual IS NULL OR saldo_devedor_manual >= 0),
        ultima_competencia TEXT,
        ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
        observacao TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS contracheques (
        id TEXT PRIMARY KEY,
        competencia TEXT NOT NULL UNIQUE,
        data_recebimento TEXT NOT NULL,
        orgao_empregador TEXT NOT NULL DEFAULT '',
        bruto_total INTEGER NOT NULL DEFAULT 0,
        descontos_total INTEGER NOT NULL DEFAULT 0,
        consignados_total INTEGER NOT NULL DEFAULT 0,
        liquido_total INTEGER NOT NULL DEFAULT 0,
        conta_destino_id TEXT REFERENCES contas(id) ON DELETE SET NULL,
        lancamento_liquido_id TEXT REFERENCES lancamentos(id) ON DELETE SET NULL,
        nome_arquivo TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS contracheque_itens (
        id TEXT PRIMARY KEY,
        contracheque_id TEXT NOT NULL REFERENCES contracheques(id) ON DELETE CASCADE,
        codigo TEXT,
        descricao TEXT NOT NULL,
        natureza TEXT NOT NULL CHECK (natureza IN ('provento', 'desconto_oficial', 'consignado', 'outro_desconto')),
        valor INTEGER NOT NULL CHECK (valor > 0),
        parcela_atual INTEGER,
        total_parcelas INTEGER,
        consignado_id TEXT REFERENCES consignados(id) ON DELETE SET NULL,
        ordem INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_contracheque_itens_cc ON contracheque_itens (contracheque_id);
    `);

    // 4. Inserir/atualizar categorias padrão v2 (pais primeiro, depois subcategorias)
    const upsertPadrao = db.prepare(`
      INSERT INTO categorias (id, parent_id, nome, tipo, icone, cor, classificacao, padrao)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(id) DO UPDATE SET
        parent_id = excluded.parent_id,
        nome = excluded.nome,
        icone = excluded.icone,
        cor = excluded.cor,
        classificacao = excluded.classificacao
    `);

    const pais = CATEGORIAS_PADRAO.filter((c) => c.parentId === null);
    const filhos = CATEGORIAS_PADRAO.filter((c) => c.parentId !== null);

    // Se o usuário já tinha criado manualmente uma categoria com mesmo nome de uma padrão nova,
    // evitamos colisão no índice único antes do upsert
    for (const cat of [...pais, ...filhos]) {
      const colisao = db
        .prepare(
          `SELECT id FROM categorias
           WHERE tipo = ? AND COALESCE(parent_id, '') = COALESCE(?, '') AND lower(nome) = lower(?) AND id != ?`
        )
        .get(cat.tipo, cat.parentId, cat.nome, cat.id) as { id: string } | undefined;

      if (colisao) {
        // Reaponta vínculos da colisão para o ID canônico e remove a duplicata
        db.prepare('UPDATE lancamentos SET categoria_id = ? WHERE categoria_id = ?').run(cat.id, colisao.id);
        db.prepare('UPDATE recorrencias SET categoria_id = ? WHERE categoria_id = ?').run(cat.id, colisao.id);
        db.prepare('UPDATE regras_estabelecimento SET categoria_id = ? WHERE categoria_id = ?').run(cat.id, colisao.id);
        db.prepare('DELETE FROM categorias WHERE id = ?').run(colisao.id);
      }

      upsertPadrao.run(cat.id, cat.parentId, cat.nome, cat.tipo, cat.icone, cat.cor, cat.classificacao);
    }

    // 5. Migrar lançamentos, recorrências, regras e limites das categorias v1 aposentadas
    for (const [antigoId, novoId] of Object.entries(MAPA_MIGRACAO_CATEGORIAS_V1)) {
      const antiga = db
        .prepare('SELECT limite_mensal FROM categorias WHERE id = ?')
        .get(antigoId) as { limite_mensal: number | null } | undefined;

      if (antiga?.limite_mensal) {
        db.prepare(
          'UPDATE categorias SET limite_mensal = COALESCE(limite_mensal, ?) WHERE id = ?'
        ).run(antiga.limite_mensal, novoId);
      }

      db.prepare('UPDATE lancamentos SET categoria_id = ? WHERE categoria_id = ?').run(novoId, antigoId);
      db.prepare('UPDATE recorrencias SET categoria_id = ? WHERE categoria_id = ?').run(novoId, antigoId);
      db.prepare('UPDATE regras_estabelecimento SET categoria_id = ? WHERE categoria_id = ?').run(novoId, antigoId);
      db.prepare('DELETE FROM categorias WHERE id = ? AND padrao = 1').run(antigoId);
    }

    db.exec('PRAGMA user_version = 2;');
  });

  tx();
}

function migrarV2ParaV3(db: Database.Database): void {
  db.pragma('foreign_keys = OFF');

  const tx = db.transaction(() => {
    db.exec(`
      CREATE TABLE contas_v3 (
        id TEXT PRIMARY KEY,
        nome TEXT NOT NULL,
        banco TEXT NOT NULL CHECK (banco IN ('caixa', 'bb', 'bradesco', 'mercadopago', 'nubank', 'asaas', 'carteira', 'outro')),
        tipo TEXT NOT NULL CHECK (tipo IN ('corrente', 'poupanca', 'carteira')),
        saldo_inicial INTEGER NOT NULL DEFAULT 0,
        data_saldo_inicial TEXT NOT NULL,
        saldo_conferido_em TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      INSERT INTO contas_v3 (id, nome, banco, tipo, saldo_inicial, data_saldo_inicial, saldo_conferido_em, created_at)
      SELECT id, nome, banco, tipo, saldo_inicial, data_saldo_inicial, saldo_conferido_em, created_at
      FROM contas;

      DROP TABLE contas;
      ALTER TABLE contas_v3 RENAME TO contas;

      CREATE TABLE IF NOT EXISTS aportes_metas (
        id TEXT PRIMARY KEY,
        meta_id TEXT NOT NULL REFERENCES metas(id) ON DELETE CASCADE,
        valor INTEGER NOT NULL CHECK (valor > 0),
        data TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_aportes_metas_data ON aportes_metas (data);

      PRAGMA user_version = 3;
    `);
  });

  tx();
}

function semearDadosIniciais(db: Database.Database): void {
  const temConfig = db
    .prepare('SELECT id FROM configuracoes WHERE id = 1')
    .get();

  if (!temConfig) {
    const hostname = os.hostname() || 'Meu PC';
    const deviceId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO configuracoes (id, nome, renda_referencia, tema, tom_ia, provedor_ia, limite_mensal_ia_usd_cents, nome_dispositivo, device_id)
       VALUES (1, 'Jefferson', 0, 'sistema', 'rigido', 'gemini', 300, ?, ?)`
    ).run(hostname, deviceId);
  }

  const inserirCat = db.prepare(
    `INSERT OR IGNORE INTO categorias (id, parent_id, nome, tipo, icone, cor, classificacao, padrao)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  );

  const seedCategorias = db.transaction(() => {
    const pais = CATEGORIAS_PADRAO.filter((c) => c.parentId === null);
    const filhos = CATEGORIAS_PADRAO.filter((c) => c.parentId !== null);
    for (const cat of [...pais, ...filhos]) {
      inserirCat.run(cat.id, cat.parentId, cat.nome, cat.tipo, cat.icone, cat.cor, cat.classificacao);
    }
  });
  seedCategorias();
}

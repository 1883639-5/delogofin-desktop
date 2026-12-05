import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Categoria, ResumoInicio } from '@/compartilhado/tipos';
import type {
  LimiteCategoriaStatus,
  ResultadoEstatisticasAnuais,
  TipoFiltroEstatistica,
} from '@/dominio/estatisticas';
import { formatarMesAnoBR } from '@/dominio/datas';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import { IconChevronLeft, IconChevronRight, IconPlus, IconTrash } from '@/renderer/componentes/Icones';

interface EstatisticasPageProps {
  resumo: ResumoInicio;
  categorias: Categoria[];
  mesReferencia: string;
  versaoRefresh: number;
  onAtualizado: (msg: string) => void;
  onErro: (msg: string) => void;
}

const TIPOS_FILTRO: Array<{ id: TipoFiltroEstatistica; label: string }> = [
  { id: 'todos', label: 'Todos' },
  { id: 'despesas', label: 'Despesas' },
  { id: 'receitas', label: 'Receitas' },
  { id: 'fixas', label: 'Fixas' },
  { id: 'parceladas', label: 'Parceladas' },
  { id: 'variaveis', label: 'Variáveis' },
];

export function EstatisticasPage({
  resumo,
  categorias,
  mesReferencia,
  versaoRefresh,
  onAtualizado,
  onErro,
}: EstatisticasPageProps) {
  const [ano, setAno] = useState<number>(() => Number.parseInt(mesReferencia.slice(0, 4), 10));
  const [origem, setOrigem] = useState<string>('todas');
  const [tipo, setTipo] = useState<TipoFiltroEstatistica>('todos');
  const [categoriasIds, setCategoriasIds] = useState<string[]>([]);
  const [dados, setDados] = useState<ResultadoEstatisticasAnuais | null>(null);
  const [limites, setLimites] = useState<LimiteCategoriaStatus[]>([]);
  const [mesHover, setMesHover] = useState<number | null>(null);

  // Form rápido de novo limite por categoria
  const [catLimiteId, setCatLimiteId] = useState<string>('cat-delivery');
  const [valorLimiteTexto, setValorLimiteTexto] = useState<string>('');

  const categoriasDespesa = useMemo(
    () => categorias.filter((c) => c.tipo === 'despesa'),
    [categorias]
  );

  const carregar = useCallback(async () => {
    try {
      const [est, lim] = await Promise.all([
        api.obterEstatisticasAnuais({ ano, origem, tipo, categoriasIds }),
        api.obterLimitesMes(mesReferencia),
      ]);
      setDados(est);
      setLimites(lim);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao carregar estatísticas.');
    }
  }, [ano, origem, tipo, categoriasIds, mesReferencia, onErro]);

  useEffect(() => {
    void carregar();
  }, [carregar, versaoRefresh]);

  function toggleCategoriaComparada(id: string) {
    setCategoriasIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) {
        onErro('Selecione no máximo 3 categorias para comparar simultaneamente.');
        return prev;
      }
      return [...prev, id];
    });
  }

  async function salvarLimite(e: React.FormEvent) {
    e.preventDefault();
    const centavos = parsearCentavos(valorLimiteTexto);
    if (!centavos || centavos <= 0) {
      onErro('Informe um limite mensal válido maior que zero.');
      return;
    }
    try {
      await api.definirLimiteCategoria(catLimiteId, centavos);
      setValorLimiteTexto('');
      onAtualizado('Limite mensal salvo na categoria.');
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao definir limite.');
    }
  }

  async function removerLimite(categoriaId: string) {
    try {
      await api.definirLimiteCategoria(categoriaId, null);
      onAtualizado('Limite removido da categoria.');
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao remover limite.');
    }
  }

  const maxValorGrafico = useMemo(() => {
    if (!dados) return 100;
    let max = 0;
    for (const m of dados.meses) {
      if (m.receitas > max) max = m.receitas;
      if (m.despesas > max) max = m.despesas;
    }
    return Math.max(max, 100);
  }, [dados]);

  const maxValorComparativo = useMemo(() => {
    if (!dados || dados.categoriasComparadas.length === 0) return 100;
    let max = 0;
    for (const m of dados.meses) {
      for (const c of dados.categoriasComparadas) {
        const v = m.porCategoria[c.id] ?? 0;
        if (v > max) max = v;
      }
    }
    return Math.max(max, 100);
  }, [dados]);

  const pontoAtivo =
    dados && mesHover !== null ? dados.meses.find((m) => m.mes === mesHover) ?? null : null;

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Estatísticas e limites</h1>
          <div className="page-subtitle">
            Evolução mês a mês por ano, conta/cartão, tipo e comparação de até 3 categorias
          </div>
        </div>
        <div className="mes-selector" role="group" aria-label="Seletor de ano">
          <button
            type="button"
            className="mes-btn"
            aria-label="Ano anterior"
            onClick={() => setAno((a) => a - 1)}
          >
            <IconChevronLeft />
          </button>
          <span className="mes-label" style={{ minWidth: 80 }}>
            {ano}
          </span>
          <button
            type="button"
            className="mes-btn"
            aria-label="Próximo ano"
            onClick={() => setAno((a) => a + 1)}
          >
            <IconChevronRight />
          </button>
        </div>
      </header>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="filtros-bar">
          <div className="pills" role="tablist">
            {TIPOS_FILTRO.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`pill ${tipo === t.id ? 'ativo' : ''}`}
                onClick={() => setTipo(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <select
            className="select"
            style={{ width: 230 }}
            aria-label="Filtrar por conta ou cartão"
            value={origem}
            onChange={(e) => setOrigem(e.target.value)}
          >
            <option value="todas">Todas as contas e cartões</option>
            {resumo.contas.length > 0 && (
              <optgroup label="Contas">
                {resumo.contas.map((c) => (
                  <option key={c.id} value={`conta:${c.id}`}>
                    Conta: {c.nome}
                  </option>
                ))}
              </optgroup>
            )}
            {resumo.cartoes.length > 0 && (
              <optgroup label="Cartões">
                {resumo.cartoes.map((cc) => (
                  <option key={cc.id} value={`cartao:${cc.id}`}>
                    Cartão: {cc.nome}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginBottom: 6 }}>
            Comparar até 3 categorias ({categoriasIds.length}/3 selecionadas):
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {categoriasDespesa.slice(0, 14).map((c) => {
              const ativo = categoriasIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`pill ${ativo ? 'ativo' : ''}`}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => toggleCategoriaComparada(c.id)}
                >
                  {c.nome}
                </button>
              );
            })}
            {categoriasIds.length > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setCategoriasIds([])}
              >
                Limpar seleção
              </button>
            )}
          </div>
        </div>
      </section>

      {dados && (
        <>
          <div className="termometro-metricas">
            <div className="metrica-box">
              <div className="metrica-rotulo">Receitas em {ano}</div>
              <div className="metrica-valor" style={{ color: 'var(--pine)' }}>
                {formatarMoeda(dados.totaisAno.receitas)}
              </div>
              <div className="metrica-pct">
                Média {formatarMoeda(dados.totaisAno.mediaMensalReceitas)}/mês
              </div>
            </div>
            <div className="metrica-box">
              <div className="metrica-rotulo">Despesas em {ano}</div>
              <div className="metrica-valor" style={{ color: 'var(--coral)' }}>
                {formatarMoeda(dados.totaisAno.despesas)}
              </div>
              <div className="metrica-pct">
                Média {formatarMoeda(dados.totaisAno.mediaMensalDespesas)}/mês
              </div>
            </div>
            <div className="metrica-box">
              <div className="metrica-rotulo">Saldo acumulado ({ano})</div>
              <div
                className="metrica-valor"
                style={{
                  color: dados.totaisAno.saldo < 0 ? 'var(--coral)' : 'var(--pine)',
                }}
              >
                {formatarMoeda(dados.totaisAno.saldo)}
              </div>
              <div className="metrica-pct">Receitas menos despesas</div>
            </div>
            <div className="metrica-box">
              <div className="metrica-rotulo">Meses no vermelho</div>
              <div
                className="metrica-valor"
                style={{
                  color: dados.totaisAno.mesesNoVermelho > 0 ? 'var(--coral)' : 'var(--pine)',
                }}
              >
                {dados.totaisAno.mesesNoVermelho}
              </div>
              <div className="metrica-pct">No ano selecionado</div>
            </div>
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Evolução mês a mês ({ano})</h2>
                <div className="card-subtitle">
                  {pontoAtivo ? (
                    <>
                      <strong>{pontoAtivo.labelCurto.toUpperCase()}/{ano}</strong> · Receitas:{' '}
                      <strong className="num">{formatarMoeda(pontoAtivo.receitas)}</strong> · Despesas:{' '}
                      <strong className="num">{formatarMoeda(pontoAtivo.despesas)}</strong> · Saldo:{' '}
                      <strong className="num">{formatarMoeda(pontoAtivo.saldo)}</strong>
                    </>
                  ) : (
                    'Passe o mouse sobre qualquer mês para ver os valores exatos'
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 14, fontSize: 12, color: 'var(--muted)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span className="dot-legenda" style={{ background: 'var(--pine)' }} /> Receitas
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span className="dot-legenda" style={{ background: 'var(--coral)' }} /> Despesas
                </span>
              </div>
            </div>

            <svg
              viewBox="0 0 840 240"
              style={{ width: '100%', height: 240, display: 'block' }}
              role="img"
              aria-label={`Gráfico de evolução mensal de ${ano}`}
            >
              {[0.25, 0.5, 0.75, 1].map((f) => {
                const y = 200 - f * 175;
                return (
                  <g key={f}>
                    <line
                      x1={10}
                      y1={y}
                      x2={830}
                      y2={y}
                      stroke="var(--line)"
                      strokeDasharray="3 4"
                    />
                  </g>
                );
              })}

              {dados.meses.map((m, i) => {
                const xBase = 24 + i * 67;
                const hRec = Math.round((m.receitas / maxValorGrafico) * 175);
                const hDesp = Math.round((m.despesas / maxValorGrafico) * 175);
                const destacado = mesHover === m.mes;

                return (
                  <g
                    key={m.mesReferencia}
                    onMouseEnter={() => setMesHover(m.mes)}
                    onMouseLeave={() => setMesHover(null)}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect
                      x={xBase - 6}
                      y={16}
                      width={56}
                      height={208}
                      rx={8}
                      fill={destacado ? 'var(--surface-2)' : 'transparent'}
                    />
                    <rect
                      x={xBase}
                      y={200 - hRec}
                      width={20}
                      height={Math.max(hRec, m.receitas > 0 ? 3 : 0)}
                      rx={4}
                      fill="var(--pine)"
                    />
                    <rect
                      x={xBase + 23}
                      y={200 - hDesp}
                      width={20}
                      height={Math.max(hDesp, m.despesas > 0 ? 3 : 0)}
                      rx={4}
                      fill="var(--coral)"
                    />
                    <text
                      x={xBase + 21}
                      y={222}
                      textAnchor="middle"
                      fill="var(--muted)"
                      fontSize="12"
                      fontWeight={destacado ? '700' : '500'}
                    >
                      {m.labelCurto}
                    </text>
                  </g>
                );
              })}
            </svg>
          </section>

          {dados.categoriasComparadas.length > 0 && (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Comparativo de categorias ({ano})</h2>
                  <div className="card-subtitle">Evolução mensal lado a lado</div>
                </div>
                <div style={{ display: 'flex', gap: 14, fontSize: 12.5 }}>
                  {dados.categoriasComparadas.map((c) => (
                    <span key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="dot-legenda" style={{ background: c.cor }} />
                      <strong>{c.nome}</strong>
                    </span>
                  ))}
                </div>
              </div>

              <svg
                viewBox="0 0 840 210"
                style={{ width: '100%', height: 210, display: 'block' }}
                role="img"
                aria-label="Comparativo mensal das categorias selecionadas"
              >
                {dados.meses.map((m, i) => {
                  const xBase = 24 + i * 67;
                  const largura = Math.floor(44 / dados.categoriasComparadas.length);
                  return (
                    <g key={m.mesReferencia}>
                      {dados.categoriasComparadas.map((c, idx) => {
                        const val = m.porCategoria[c.id] ?? 0;
                        const h = Math.round((val / maxValorComparativo) * 155);
                        return (
                          <rect
                            key={c.id}
                            x={xBase + idx * (largura + 2)}
                            y={175 - h}
                            width={largura}
                            height={Math.max(h, val > 0 ? 3 : 0)}
                            rx={3}
                            fill={c.cor}
                          >
                            <title>
                              {c.nome} ({m.labelCurto}/{ano}): {formatarMoeda(val)}
                            </title>
                          </rect>
                        );
                      })}
                      <text
                        x={xBase + 21}
                        y={196}
                        textAnchor="middle"
                        fill="var(--muted)"
                        fontSize="12"
                      >
                        {m.labelCurto}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </section>
          )}

          <div className="grid-2" style={{ alignItems: 'start' }}>
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div>
                  <h2 className="card-title">Limites mensais ({formatarMesAnoBR(mesReferencia)})</h2>
                  <div className="card-subtitle">
                    Defina tetos por categoria ou aplique direto dos cortes do Consultor IA
                  </div>
                </div>
              </div>

              <form onSubmit={salvarLimite} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select
                  className="select"
                  style={{ flex: 1, minWidth: 160 }}
                  value={catLimiteId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCatLimiteId(id);
                    const cat = categoriasDespesa.find((c) => c.id === id);
                    setValorLimiteTexto(
                      cat?.limiteMensal ? formatarMoedaSemSimbolo(cat.limiteMensal) : ''
                    );
                  }}
                >
                  {categoriasDespesa.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  style={{ width: 120 }}
                  placeholder="R$ 400,00"
                  value={valorLimiteTexto}
                  onChange={(e) => setValorLimiteTexto(e.target.value)}
                  required
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  <IconPlus size={13} /> Salvar teto
                </button>
              </form>

              {limites.length === 0 ? (
                <div className="empty-state" style={{ padding: 20 }}>
                  Nenhum limite por categoria configurado ainda.
                </div>
              ) : (
                <div className="lanc-lista">
                  {limites.map((l) => {
                    const classeBarra =
                      l.status === 'estourado'
                        ? 'critico'
                        : l.status === 'alerta'
                          ? 'alerta'
                          : '';
                    return (
                      <div key={l.categoriaId} className="cartao-box" style={{ padding: 12 }}>
                        <div className="cartao-topo">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span className="dot-legenda" style={{ background: l.cor }} />
                            <strong>{l.nome}</strong>
                            <span
                              className={`tag ${
                                l.status === 'estourado'
                                  ? 'superfluo'
                                  : l.status === 'alerta'
                                    ? 'ajustavel'
                                    : 'essencial'
                              }`}
                            >
                              {l.percentualUsado}%
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            aria-label={`Remover limite de ${l.nome}`}
                            onClick={() => removerLimite(l.categoriaId)}
                          >
                            <IconTrash size={14} />
                          </button>
                        </div>
                        <div className="limite-bar">
                          <div
                            className={`limite-bar-fill ${classeBarra}`}
                            style={{ width: `${Math.min(100, l.percentualUsado)}%` }}
                          />
                        </div>
                        <div className="limite-row">
                          <span>Gasto: {formatarMoeda(l.gastoAtual)}</span>
                          <span>
                            {l.restante >= 0
                              ? `Resta ${formatarMoeda(l.restante)} de ${formatarMoeda(l.limiteMensal)}`
                              : `Estourou ${formatarMoeda(Math.abs(l.restante))} (teto ${formatarMoeda(l.limiteMensal)})`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Maiores gastos por categoria ({ano})</h2>
                  <div className="card-subtitle">Clique para comparar no gráfico acima</div>
                </div>
              </div>

              {dados.rankingCategorias.length === 0 ? (
                <div className="empty-state" style={{ padding: 20 }}>
                  Nenhuma despesa categorizada para este filtro em {ano}.
                </div>
              ) : (
                <div className="lanc-lista">
                  {dados.rankingCategorias.slice(0, 10).map((r) => {
                    const selecionada = categoriasIds.includes(r.categoriaId);
                    return (
                      <button
                        key={r.categoriaId}
                        type="button"
                        className="conta-item"
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          borderColor: selecionada ? 'var(--pine)' : undefined,
                        }}
                        onClick={() => toggleCategoriaComparada(r.categoriaId)}
                      >
                        <span className="dot-legenda" style={{ background: r.cor, width: 11, height: 11 }} />
                        <div className="conta-info">
                          <div className="lanc-desc-linha">
                            <span className="conta-nome">{r.nome}</span>
                            {r.classificacao && (
                              <span className={`tag ${r.classificacao}`}>
                                {r.classificacao === 'superfluo'
                                  ? 'supérfluo'
                                  : r.classificacao === 'ajustavel'
                                    ? 'ajustável'
                                    : 'essencial'}
                              </span>
                            )}
                          </div>
                          <div className="conta-meta">
                            {r.percentualDoTotal}% do total · Média {formatarMoeda(r.mediaMensal)}/mês
                          </div>
                        </div>
                        <div className="conta-saldo">{formatarMoeda(r.totalAno)}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}

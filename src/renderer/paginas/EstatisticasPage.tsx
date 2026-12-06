import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  Categoria,
  EstatisticasPizzaResultado,
  FatiaPizzaCategoria,
  RelatorioDesempenhoMes,
  ResumoInicio,
} from '@/compartilhado/tipos';
import type {
  LimiteCategoriaStatus,
  ResultadoEstatisticasAnuais,
  TipoFiltroEstatistica,
} from '@/dominio/estatisticas';
import { formatarMesAnoBR, formatarMesCurtoBR } from '@/dominio/datas';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import {
  IconChevronLeft,
  IconChevronRight,
  IconPlus,
  IconTrash,
  IconeCategoria,
} from '@/renderer/componentes/Icones';
import { SeletorMes } from '@/renderer/componentes/SeletorMes';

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

function polarParaCartesiano(cx: number, cy: number, r: number, anguloGraus: number) {
  const rad = ((anguloGraus - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function criarArcoDonut(
  cx: number,
  cy: number,
  rExterno: number,
  rInterno: number,
  inicioGraus: number,
  fimGraus: number
): string {
  const delta = Math.min(359.99, Math.max(0.01, fimGraus - inicioGraus));
  const fimAjustado = inicioGraus + delta;
  const grandeArco = delta > 180 ? 1 : 0;

  const p1 = polarParaCartesiano(cx, cy, rExterno, fimAjustado);
  const p2 = polarParaCartesiano(cx, cy, rExterno, inicioGraus);
  const p3 = polarParaCartesiano(cx, cy, rInterno, inicioGraus);
  const p4 = polarParaCartesiano(cx, cy, rInterno, fimAjustado);

  return [
    `M ${p1.x} ${p1.y}`,
    `A ${rExterno} ${rExterno} 0 ${grandeArco} 0 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${rInterno} ${rInterno} 0 ${grandeArco} 1 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

function GraficoPizzaInterativo({
  pizza,
  categoriaPaiId,
  onSelecionarPai,
}: {
  pizza: EstatisticasPizzaResultado;
  categoriaPaiId: string | null;
  onSelecionarPai: (id: string | null) => void;
}) {
  const [hoverId, setHoverId] = useState<string | null>(null);

  const fatiaPai = categoriaPaiId
    ? pizza.fatiasRaiz.find((f) => f.id === categoriaPaiId) ?? null
    : null;

  const fatiasExibidas: FatiaPizzaCategoria[] = useMemo(() => {
    if (categoriaPaiId && pizza.subcategoriasPorPai[categoriaPaiId]?.length) {
      return pizza.subcategoriasPorPai[categoriaPaiId];
    }
    return pizza.fatiasRaiz;
  }, [pizza, categoriaPaiId]);

  const totalExibido = useMemo(
    () => fatiasExibidas.reduce((acc, f) => acc + f.valor, 0),
    [fatiasExibidas]
  );

  const segmentos = useMemo(() => {
    let anguloAtual = 0;
    return fatiasExibidas.map((fatia) => {
      const proporcao = totalExibido > 0 ? fatia.valor / totalExibido : 0;
      const graus = proporcao * 360;
      const inicio = anguloAtual;
      const fim = anguloAtual + graus;
      anguloAtual = fim;
      return { fatia, inicio, fim, proporcao };
    });
  }, [fatiasExibidas, totalExibido]);

  const fatiaEmDestaque = fatiasExibidas.find((f) => f.id === hoverId) ?? null;

  if (fatiasExibidas.length === 0 || totalExibido <= 0) {
    return (
      <div className="empty-state" style={{ padding: 28 }}>
        Nenhuma despesa registrada em {pizza.periodoLabel} para gerar o gráfico de pizza.
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(240px, 290px) 1fr',
        gap: 22,
        alignItems: 'center',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
        <svg
          viewBox="0 0 260 260"
          style={{ width: '100%', maxWidth: 260, height: 260, overflow: 'visible' }}
          role="img"
          aria-label={`Gráfico em pizza de gastos — ${pizza.periodoLabel}`}
        >
          {segmentos.length === 1 ? (
            <path
              d={criarArcoDonut(130, 130, 108, 62, 0, 359.99)}
              fill={segmentos[0].fatia.cor}
              style={{
                cursor: segmentos[0].fatia.temSubcategorias ? 'pointer' : 'default',
              }}
              onMouseEnter={() => setHoverId(segmentos[0].fatia.id)}
              onMouseLeave={() => setHoverId(null)}
              onClick={() => {
                if (!categoriaPaiId && segmentos[0].fatia.temSubcategorias) {
                  onSelecionarPai(segmentos[0].fatia.id);
                }
              }}
            />
          ) : (
            segmentos.map(({ fatia, inicio, fim }) => {
              const ativo = hoverId === fatia.id;
              const clicavel = !categoriaPaiId && fatia.temSubcategorias;
              return (
                <path
                  key={fatia.id}
                  d={criarArcoDonut(130, 130, ativo ? 113 : 108, 62, inicio, fim)}
                  fill={fatia.cor}
                  stroke="var(--surface)"
                  strokeWidth={2}
                  style={{
                    cursor: clicavel ? 'pointer' : 'default',
                    transition: 'd 0.15s ease, opacity 0.15s ease',
                    opacity: hoverId && !ativo ? 0.78 : 1,
                  }}
                  onMouseEnter={() => setHoverId(fatia.id)}
                  onMouseLeave={() => setHoverId(null)}
                  onClick={() => {
                    if (clicavel) onSelecionarPai(fatia.id);
                  }}
                >
                  <title>
                    {fatia.nome}: {formatarMoeda(fatia.valor)} ({fatia.percentual}%)
                    {clicavel ? ' — Clique para ver subcategorias' : ''}
                  </title>
                </path>
              );
            })
          )}

          <text
            x={130}
            y={118}
            textAnchor="middle"
            fill="var(--muted)"
            fontSize="11.5"
            fontWeight={600}
          >
            {fatiaEmDestaque
              ? fatiaEmDestaque.nome.slice(0, 18)
              : fatiaPai
                ? fatiaPai.nome.slice(0, 18)
                : 'Total despesas'}
          </text>
          <text
            x={130}
            y={140}
            textAnchor="middle"
            fill="var(--ink)"
            fontSize="15.5"
            fontWeight={800}
          >
            {formatarMoeda(fatiaEmDestaque ? fatiaEmDestaque.valor : totalExibido)}
          </text>
          <text
            x={130}
            y={158}
            textAnchor="middle"
            fill="var(--muted)"
            fontSize="11"
          >
            {fatiaEmDestaque
              ? `${fatiaEmDestaque.percentual}%`
              : `${fatiasExibidas.length} ${fatiasExibidas.length === 1 ? 'item' : 'fatias'}`}
          </text>
        </svg>

        {categoriaPaiId && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onSelecionarPai(null)}
          >
            <IconChevronLeft size={14} /> Voltar para todas as categorias
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        {fatiasExibidas.map((f) => {
          const clicavel = !categoriaPaiId && f.temSubcategorias;
          return (
            <div
              key={f.id}
              className="conta-item"
              style={{
                padding: '9px 12px',
                cursor: clicavel ? 'pointer' : 'default',
                borderColor: hoverId === f.id ? f.cor : undefined,
              }}
              onMouseEnter={() => setHoverId(f.id)}
              onMouseLeave={() => setHoverId(null)}
              onClick={() => {
                if (clicavel) onSelecionarPai(f.id);
              }}
            >
              <div
                className="lanc-cat-dot"
                style={{ background: f.cor, width: 28, height: 28 }}
              >
                <IconeCategoria nome={f.icone} size={14} />
              </div>
              <div className="conta-info">
                <div className="lanc-desc-linha">
                  <span className="conta-nome">{f.nome}</span>
                  <span className="tag">{f.percentual}%</span>
                  {clicavel && (
                    <span className="tag ajustavel" style={{ fontSize: 10.5 }}>
                      Ver subcategorias ›
                    </span>
                  )}
                </div>
              </div>
              <div className="conta-saldo">{formatarMoeda(f.valor)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EstatisticasPage({
  resumo,
  categorias,
  mesReferencia,
  versaoRefresh,
  onAtualizado,
  onErro,
}: EstatisticasPageProps) {
  const [aba, setAba] = useState<'visao_geral' | 'desempenho'>('visao_geral');
  const [modoPeriodo, setModoPeriodo] = useState<'mes' | 'ano'>('mes');
  const [mesFiltro, setMesFiltro] = useState<string>(mesReferencia);
  const [ano, setAno] = useState<number>(() => Number.parseInt(mesReferencia.slice(0, 4), 10));
  const [origem, setOrigem] = useState<string>('todas');
  const [tipo, setTipo] = useState<TipoFiltroEstatistica>('todos');
  const [categoriasIds, setCategoriasIds] = useState<string[]>([]);

  const [dados, setDados] = useState<ResultadoEstatisticasAnuais | null>(null);
  const [pizza, setPizza] = useState<EstatisticasPizzaResultado | null>(null);
  const [categoriaPaiPizza, setCategoriaPaiPizza] = useState<string | null>(null);
  const [limites, setLimites] = useState<LimiteCategoriaStatus[]>([]);
  const [mesHover, setMesHover] = useState<number | null>(null);

  // Estado Meu Desempenho
  const [desempenhoMes, setDesempenhoMes] = useState<RelatorioDesempenhoMes | null>(null);
  const [historicoDesempenho, setHistoricoDesempenho] = useState<RelatorioDesempenhoMes[]>([]);

  // Form rápido de novo limite por categoria
  const [catLimiteId, setCatLimiteId] = useState<string>('cat-delivery');
  const [valorLimiteTexto, setValorLimiteTexto] = useState<string>('');

  useEffect(() => {
    setMesFiltro(mesReferencia);
    setAno(Number.parseInt(mesReferencia.slice(0, 4), 10));
  }, [mesReferencia]);

  const categoriasDespesa = useMemo(
    () => categorias.filter((c) => c.tipo === 'despesa'),
    [categorias]
  );

  const periodoPizza = modoPeriodo === 'mes' ? mesFiltro : String(ano);
  const anoEfetivo =
    modoPeriodo === 'mes' ? Number.parseInt(mesFiltro.slice(0, 4), 10) : ano;

  const carregar = useCallback(async () => {
    try {
      const [est, lim, piz, desMes, histDes] = await Promise.all([
        api.obterEstatisticasAnuais({
          ano: anoEfetivo,
          origem,
          tipo,
          categoriasIds,
        }),
        api.obterLimitesMes(mesFiltro),
        api.obterPizzaCategorias({ periodo: periodoPizza, origem }),
        api.obterDesempenhoMensal(mesFiltro),
        api.obterHistoricoDesempenho(anoEfetivo),
      ]);
      setDados(est);
      setLimites(lim);
      setPizza(piz);
      setDesempenhoMes(desMes);
      setHistoricoDesempenho(histDes);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao carregar estatísticas.');
    }
  }, [anoEfetivo, origem, tipo, categoriasIds, mesFiltro, periodoPizza, onErro]);

  useEffect(() => {
    void carregar();
  }, [carregar, versaoRefresh]);

  useEffect(() => {
    if (
      categoriaPaiPizza &&
      pizza &&
      !pizza.subcategoriasPorPai[categoriaPaiPizza]?.length
    ) {
      setCategoriaPaiPizza(null);
    }
  }, [pizza, categoriaPaiPizza]);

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

  const pontoMesSelecionado = useMemo(() => {
    if (!dados) return null;
    return dados.meses.find((m) => m.mesReferencia === mesFiltro) ?? null;
  }, [dados, mesFiltro]);

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Estatísticas e desempenho</h1>
          <div className="page-subtitle">
            Gráfico em pizza por categoria/subcategoria, filtros mensais ou anuais e histórico descritivo
          </div>
        </div>

        <div className="header-actions">
          <div className="pills" role="group" aria-label="Modo de período">
            <button
              type="button"
              className={`pill ${modoPeriodo === 'mes' ? 'ativo' : ''}`}
              onClick={() => setModoPeriodo('mes')}
            >
              Por Mês
            </button>
            <button
              type="button"
              className={`pill ${modoPeriodo === 'ano' ? 'ativo' : ''}`}
              onClick={() => setModoPeriodo('ano')}
            >
              Ano Inteiro
            </button>
          </div>

          {modoPeriodo === 'mes' || aba === 'desempenho' ? (
            <SeletorMes
              mesReferencia={mesFiltro}
              onMudarMes={(novoMes) => {
                setMesFiltro(novoMes);
                setAno(Number.parseInt(novoMes.slice(0, 4), 10));
              }}
            />
          ) : (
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
          )}
        </div>
      </header>

      <div className="pills" role="tablist">
        <button
          type="button"
          className={`pill ${aba === 'visao_geral' ? 'ativo' : ''}`}
          onClick={() => setAba('visao_geral')}
        >
          Gráficos, Pizza &amp; Limites
        </button>
        <button
          type="button"
          className={`pill ${aba === 'desempenho' ? 'ativo' : ''}`}
          onClick={() => setAba('desempenho')}
        >
          Meu Desempenho (Histórico descritivo)
        </button>
      </div>

      {aba === 'visao_geral' && (
        <>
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
                style={{ width: 240 }}
                aria-label="Filtrar por conta ou cartão"
                value={origem}
                onChange={(e) => setOrigem(e.target.value)}
              >
                <option value="todas">Todas as contas e cartões</option>
                {resumo.contas.length > 0 && (
                  <optgroup label="Contas e Carteira">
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
                Comparar até 3 categorias na evolução anual ({categoriasIds.length}/3 selecionadas):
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
              {modoPeriodo === 'mes' && pontoMesSelecionado ? (
                <div className="termometro-metricas">
                  <div className="metrica-box">
                    <div className="metrica-rotulo">
                      Receitas em {formatarMesCurtoBR(mesFiltro)}
                    </div>
                    <div className="metrica-valor" style={{ color: 'var(--pine)' }}>
                      {formatarMoeda(pontoMesSelecionado.receitas)}
                    </div>
                    <div className="metrica-pct">Mês filtrado</div>
                  </div>
                  <div className="metrica-box">
                    <div className="metrica-rotulo">
                      Despesas em {formatarMesCurtoBR(mesFiltro)}
                    </div>
                    <div className="metrica-valor" style={{ color: 'var(--coral)' }}>
                      {formatarMoeda(pontoMesSelecionado.despesas)}
                    </div>
                    <div className="metrica-pct">Contas + faturas do mês</div>
                  </div>
                  <div className="metrica-box">
                    <div className="metrica-rotulo">
                      Resultado ({formatarMesCurtoBR(mesFiltro)})
                    </div>
                    <div
                      className="metrica-valor"
                      style={{
                        color:
                          pontoMesSelecionado.saldo < 0 ? 'var(--coral)' : 'var(--pine)',
                      }}
                    >
                      {formatarMoeda(pontoMesSelecionado.saldo)}
                    </div>
                    <div className="metrica-pct">Receitas menos despesas</div>
                  </div>
                  <div className="metrica-box">
                    <div className="metrica-rotulo">Saúde no mês</div>
                    <div
                      className="metrica-valor"
                      style={{
                        color:
                          (desempenhoMes?.taxaEconomiaOuEstouroPct ?? 0) < 0
                            ? 'var(--coral)'
                            : 'var(--pine)',
                      }}
                    >
                      {desempenhoMes
                        ? `${desempenhoMes.taxaEconomiaOuEstouroPct > 0 ? '+' : ''}${desempenhoMes.taxaEconomiaOuEstouroPct.toFixed(1).replace('.', ',')}%`
                        : '0%'}
                    </div>
                    <div className="metrica-pct">Economia / estouro vs. renda</div>
                  </div>
                </div>
              ) : (
                <div className="termometro-metricas">
                  <div className="metrica-box">
                    <div className="metrica-rotulo">Receitas em {anoEfetivo}</div>
                    <div className="metrica-valor" style={{ color: 'var(--pine)' }}>
                      {formatarMoeda(dados.totaisAno.receitas)}
                    </div>
                    <div className="metrica-pct">
                      Média {formatarMoeda(dados.totaisAno.mediaMensalReceitas)}/mês
                    </div>
                  </div>
                  <div className="metrica-box">
                    <div className="metrica-rotulo">Despesas em {anoEfetivo}</div>
                    <div className="metrica-valor" style={{ color: 'var(--coral)' }}>
                      {formatarMoeda(dados.totaisAno.despesas)}
                    </div>
                    <div className="metrica-pct">
                      Média {formatarMoeda(dados.totaisAno.mediaMensalDespesas)}/mês
                    </div>
                  </div>
                  <div className="metrica-box">
                    <div className="metrica-rotulo">Saldo acumulado ({anoEfetivo})</div>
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
                        color:
                          dados.totaisAno.mesesNoVermelho > 0
                            ? 'var(--coral)'
                            : 'var(--pine)',
                      }}
                    >
                      {dados.totaisAno.mesesNoVermelho}
                    </div>
                    <div className="metrica-pct">No ano selecionado</div>
                  </div>
                </div>
              )}

              {pizza && (
                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">
                        Distribuição em Pizza — {pizza.periodoLabel}
                        {categoriaPaiPizza
                          ? ` › ${pizza.fatiasRaiz.find((f) => f.id === categoriaPaiPizza)?.nome ?? ''}`
                          : ''}
                      </h2>
                      <div className="card-subtitle">
                        {categoriaPaiPizza
                          ? 'Exibindo subcategorias desta categoria · Clique em Voltar para ver o geral'
                          : 'Clique em uma categoria principal com subcategorias para abrir a pizza interna dela'}
                      </div>
                    </div>

                    {pizza.fatiasRaiz.some((f) => f.temSubcategorias) && (
                      <select
                        className="select"
                        style={{ width: 230 }}
                        aria-label="Selecionar categoria específica na pizza"
                        value={categoriaPaiPizza ?? ''}
                        onChange={(e) => setCategoriaPaiPizza(e.target.value || null)}
                      >
                        <option value="">Todas as categorias principais</option>
                        {pizza.fatiasRaiz
                          .filter((f) => f.temSubcategorias)
                          .map((f) => (
                            <option key={f.id} value={f.id}>
                              Detalhar: {f.nome}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>

                  <GraficoPizzaInterativo
                    pizza={pizza}
                    categoriaPaiId={categoriaPaiPizza}
                    onSelecionarPai={setCategoriaPaiPizza}
                  />
                </section>
              )}

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Evolução mês a mês ({anoEfetivo})</h2>
                    <div className="card-subtitle">
                      {pontoAtivo ? (
                        <>
                          <strong>{pontoAtivo.labelCurto.toUpperCase()}/{anoEfetivo}</strong> ·
                          Receitas:{' '}
                          <strong className="num">{formatarMoeda(pontoAtivo.receitas)}</strong> ·
                          Despesas:{' '}
                          <strong className="num">{formatarMoeda(pontoAtivo.despesas)}</strong> ·
                          Saldo:{' '}
                          <strong className="num">{formatarMoeda(pontoAtivo.saldo)}</strong>
                        </>
                      ) : (
                        'Passe o mouse ou clique em um mês para filtrar os detalhes daquele mês'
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
                  aria-label={`Gráfico de evolução mensal de ${anoEfetivo}`}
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
                    const destacado =
                      mesHover === m.mes ||
                      (modoPeriodo === 'mes' && m.mesReferencia === mesFiltro);

                    return (
                      <g
                        key={m.mesReferencia}
                        onMouseEnter={() => setMesHover(m.mes)}
                        onMouseLeave={() => setMesHover(null)}
                        onClick={() => {
                          setMesFiltro(m.mesReferencia);
                          setModoPeriodo('mes');
                        }}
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
                          fill={destacado ? 'var(--ink)' : 'var(--muted)'}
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
                      <h2 className="card-title">Comparativo de categorias ({anoEfetivo})</h2>
                      <div className="card-subtitle">Evolução mensal lado a lado</div>
                    </div>
                    <div style={{ display: 'flex', gap: 14, fontSize: 12.5 }}>
                      {dados.categoriasComparadas.map((c) => (
                        <span
                          key={c.id}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                        >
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
                                  {c.nome} ({m.labelCurto}/{anoEfetivo}): {formatarMoeda(val)}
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
                      <h2 className="card-title">
                        Limites mensais ({formatarMesAnoBR(mesFiltro)})
                      </h2>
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
                      <h2 className="card-title">Maiores gastos no ano ({anoEfetivo})</h2>
                      <div className="card-subtitle">Clique para comparar no gráfico anual</div>
                    </div>
                  </div>

                  {dados.rankingCategorias.length === 0 ? (
                    <div className="empty-state" style={{ padding: 20 }}>
                      Nenhuma despesa categorizada para este filtro em {anoEfetivo}.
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
                            <span
                              className="dot-legenda"
                              style={{ background: r.cor, width: 11, height: 11 }}
                            />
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
                                {r.percentualDoTotal}% do total · Média{' '}
                                {formatarMoeda(r.mediaMensal)}/mês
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
      )}

      {aba === 'desempenho' && desempenhoMes && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="termometro-metricas">
            <div className="metrica-box">
              <div className="metrica-rotulo">Score de Saúde Financeira</div>
              <div
                className="metrica-valor"
                style={{
                  color:
                    desempenhoMes.scoreSaudeFinanceira >= 70
                      ? 'var(--pine)'
                      : desempenhoMes.scoreSaudeFinanceira >= 45
                        ? 'var(--amber)'
                        : 'var(--coral)',
                }}
              >
                {desempenhoMes.scoreSaudeFinanceira}/100
              </div>
              <div className="metrica-pct">
                {desempenhoMes.mesesSeguidosNoAzul > 0
                  ? `${desempenhoMes.mesesSeguidosNoAzul} mês(es) seguido(s) no azul`
                  : 'Meta: fechar o mês no azul'}
              </div>
            </div>

            <div className="metrica-box">
              <div className="metrica-rotulo">
                {desempenhoMes.taxaEconomiaOuEstouroPct >= 0
                  ? 'Taxa de Economia'
                  : 'Estouro sobre Ganhos'}
              </div>
              <div
                className="metrica-valor"
                style={{
                  color:
                    desempenhoMes.taxaEconomiaOuEstouroPct >= 0
                      ? 'var(--pine)'
                      : 'var(--coral)',
                }}
              >
                {desempenhoMes.taxaEconomiaOuEstouroPct >= 0
                  ? `+${desempenhoMes.taxaEconomiaOuEstouroPct.toFixed(1).replace('.', ',')}%`
                  : `${desempenhoMes.taxaEconomiaOuEstouroPct.toFixed(1).replace('.', ',')}%`}
              </div>
              <div className="metrica-pct">
                Saldo do mês: {formatarMoeda(desempenhoMes.saldoMes)}
              </div>
            </div>

            <div className="metrica-box">
              <div className="metrica-rotulo">Juros vs. Metas + Quitações</div>
              <div
                className="metrica-valor"
                style={{
                  color:
                    desempenhoMes.jurosPagosMes >
                    desempenhoMes.aportadoMetasMes + desempenhoMes.amortizadoDividasMes
                      ? 'var(--coral)'
                      : 'var(--pine)',
                }}
              >
                {formatarMoeda(
                  desempenhoMes.aportadoMetasMes + desempenhoMes.amortizadoDividasMes
                )}
              </div>
              <div className="metrica-pct">
                Juros no mês: {formatarMoeda(desempenhoMes.jurosPagosMes)}
              </div>
            </div>

            <div className="metrica-box">
              <div className="metrica-rotulo">Patrimônio Líquido Atual</div>
              <div
                className="metrica-valor"
                style={{
                  color:
                    desempenhoMes.patrimonioLiquidoAtual < 0
                      ? 'var(--coral)'
                      : 'var(--pine)',
                }}
              >
                {formatarMoeda(desempenhoMes.patrimonioLiquidoAtual)}
              </div>
              <div className="metrica-pct">Contas + Carteira + Metas − Dívidas</div>
            </div>
          </div>

          <div className="grid-inicio">
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div>
                  <h2 className="card-title">
                    Relatório descritivo — {formatarMesAnoBR(desempenhoMes.mesReferencia)}
                  </h2>
                  <div className="card-subtitle">
                    Resumo claro do que aconteceu com seu dinheiro e seu avanço contra as dívidas
                  </div>
                </div>
                <span className="tag">
                  Fixos: {desempenhoMes.comprometimentoFixoPct.toFixed(1).replace('.', ',')}% da renda
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {desempenhoMes.frasesDescritivas.map((f, idx) => {
                  const classe =
                    f.tipo === 'positivo'
                      ? 'sucesso'
                      : f.tipo === 'critico'
                        ? 'erro'
                        : f.tipo === 'alerta'
                          ? 'alerta'
                          : 'info';
                  return (
                    <div key={idx} className={`banner ${classe}`} style={{ fontSize: 13.5 }}>
                      <span>{f.texto}</span>
                    </div>
                  );
                })}
              </div>

              <div className="grid-3" style={{ marginTop: 4 }}>
                <div className="metrica-box">
                  <div className="metrica-rotulo">Guardado em Metas</div>
                  <div className="metrica-valor" style={{ fontSize: 16, color: 'var(--pine)' }}>
                    {formatarMoeda(desempenhoMes.aportadoMetasMes)}
                  </div>
                </div>
                <div className="metrica-box">
                  <div className="metrica-rotulo">Abatido em Dívidas/Consig.</div>
                  <div className="metrica-valor" style={{ fontSize: 16, color: 'var(--pine)' }}>
                    {formatarMoeda(desempenhoMes.amortizadoDividasMes)}
                  </div>
                </div>
                <div className="metrica-box">
                  <div className="metrica-rotulo">Juros e Multas</div>
                  <div className="metrica-valor" style={{ fontSize: 16, color: 'var(--coral)' }}>
                    {formatarMoeda(desempenhoMes.jurosPagosMes)}
                  </div>
                </div>
              </div>
            </section>

            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div>
                  <h2 className="card-title">Histórico de meses ({anoEfetivo})</h2>
                  <div className="card-subtitle">
                    Clique em qualquer mês para abrir seu relatório completo
                  </div>
                </div>
              </div>

              {historicoDesempenho.length === 0 ? (
                <div className="empty-state">Nenhum histórico registrado neste ano.</div>
              ) : (
                <div className="lanc-lista">
                  {[...historicoDesempenho].reverse().map((h) => {
                    const selecionado = h.mesReferencia === mesFiltro;
                    const positivo = h.saldoMes >= 0;
                    return (
                      <button
                        key={h.mesReferencia}
                        type="button"
                        className="conta-item"
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          borderColor: selecionado ? 'var(--pine)' : undefined,
                        }}
                        onClick={() => setMesFiltro(h.mesReferencia)}
                      >
                        <div className="conta-info">
                          <div className="lanc-desc-linha">
                            <span className="conta-nome">
                              {formatarMesAnoBR(h.mesReferencia)}
                            </span>
                            <span className={`tag ${positivo ? 'essencial' : 'superfluo'}`}>
                              {h.taxaEconomiaOuEstouroPct >= 0
                                ? `Economizou ${h.taxaEconomiaOuEstouroPct.toFixed(1).replace('.', ',')}%`
                                : `Estourou ${Math.abs(h.taxaEconomiaOuEstouroPct).toFixed(1).replace('.', ',')}%`}
                            </span>
                            <span className="tag">Score {h.scoreSaudeFinanceira}</span>
                          </div>
                          <div className="conta-meta">
                            Ganhos: {formatarMoeda(h.rendaTotal)} · Gastos:{' '}
                            {formatarMoeda(h.despesasTotal)}
                            {h.aportadoMetasMes > 0 && (
                              <> · Metas: {formatarMoeda(h.aportadoMetasMes)}</>
                            )}
                          </div>
                        </div>
                        <div
                          className={`conta-saldo ${h.saldoMes < 0 ? 'negativo' : ''}`}
                        >
                          {formatarMoeda(h.saldoMes)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </>
  );
}

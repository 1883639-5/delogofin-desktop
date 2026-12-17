import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  Categoria,
  EstatisticasPizzaResultado,
  FatiaPizzaCategoria,
  LancamentoEnriquecido,
  RelatorioDesempenhoMes,
  ResumoInicio,
} from '@/compartilhado/tipos';
import {
  calcularEscalaGraficoMensal,
  formatarValorCurtoGrafico,
  type LimiteCategoriaStatus,
  type ResultadoEstatisticasAnuais,
  type TipoFiltroEstatistica,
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
import { AnelProgressoSvg, MoedaAnimada } from '@/renderer/componentes/AnimacoesVisuais';
import { SeletorMes } from '@/renderer/componentes/SeletorMes';
import { ItemLancamento } from '@/renderer/componentes/ItemLancamento';
import { OpcoesCategoriaSelect } from '@/renderer/componentes/OpcoesCategoriaSelect';

interface EstatisticasPageProps {
  resumo: ResumoInicio;
  categorias: Categoria[];
  mesReferencia: string;
  versaoRefresh: number;
  onAtualizado: (msg: string) => void;
  onErro: (msg: string) => void;
  onTrocarCategoria?: (lancamentoId: string, categoriaId: string | null) => void;
  onConfirmarLancamento?: (itemOuId: LancamentoEnriquecido | string) => void;
  onEditarLancamento?: (item: LancamentoEnriquecido) => void;
  onExcluirLancamento?: (item: LancamentoEnriquecido) => void;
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
  subcategoriaFiltroId,
  nomeCategoriaSelecionada,
  onSelecionarPai,
  onSelecionarSubcategoria,
}: {
  pizza: EstatisticasPizzaResultado;
  categoriaPaiId: string | null;
  subcategoriaFiltroId: string | null;
  nomeCategoriaSelecionada: string | null;
  onSelecionarPai: (id: string | null) => void;
  onSelecionarSubcategoria: (id: string | null) => void;
}) {
  const [hoverId, setHoverId] = useState<string | null>(null);

  const fatiaPai = categoriaPaiId
    ? pizza.fatiasRaiz.find((f) => f.id === categoriaPaiId) ?? null
    : null;

  const temSubfatias = Boolean(
    categoriaPaiId && pizza.subcategoriasPorPai[categoriaPaiId]?.length
  );

  const fatiasExibidas: FatiaPizzaCategoria[] = useMemo(() => {
    if (categoriaPaiId) {
      if (pizza.subcategoriasPorPai[categoriaPaiId]?.length) {
        return pizza.subcategoriasPorPai[categoriaPaiId];
      }
      if (fatiaPai) {
        return [{ ...fatiaPai, percentual: 100, temSubcategorias: false }];
      }
      return [];
    }
    return pizza.fatiasRaiz;
  }, [pizza, categoriaPaiId, fatiaPai]);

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
        <div>
          {categoriaPaiId
            ? `Nenhuma despesa registrada em "${nomeCategoriaSelecionada ?? 'Categoria'}" em ${pizza.periodoLabel}.`
            : `Nenhuma despesa registrada em ${pizza.periodoLabel} para gerar o gráfico de pizza.`}
        </div>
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
    );
  }

  function clicarFatia(fatia: FatiaPizzaCategoria) {
    if (!categoriaPaiId) {
      onSelecionarPai(fatia.id);
    } else if (temSubfatias) {
      onSelecionarSubcategoria(subcategoriaFiltroId === fatia.id ? null : fatia.id);
    }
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
          key={`${pizza.periodo}-${categoriaPaiId ?? 'raiz'}`}
          viewBox="0 0 260 260"
          style={{
            width: '100%',
            maxWidth: 260,
            height: 260,
            overflow: 'visible',
            animation: 'modalPop 440ms var(--ease-out-expo)',
          }}
          role="img"
          aria-label={`Gráfico em pizza de gastos — ${pizza.periodoLabel}`}
        >
          {segmentos.length === 1 ? (
            <path
              d={criarArcoDonut(130, 130, 108, 62, 0, 359.99)}
              fill={segmentos[0].fatia.cor}
              style={{
                cursor: !categoriaPaiId || temSubfatias ? 'pointer' : 'default',
              }}
              onMouseEnter={() => setHoverId(segmentos[0].fatia.id)}
              onMouseLeave={() => setHoverId(null)}
              onClick={() => clicarFatia(segmentos[0].fatia)}
            />
          ) : (
            segmentos.map(({ fatia, inicio, fim }, idxSeg) => {
              const ativo = hoverId === fatia.id || subcategoriaFiltroId === fatia.id;
              return (
                <path
                  key={fatia.id}
                  d={criarArcoDonut(130, 130, ativo ? 114 : 108, 62, inicio, fim)}
                  fill={fatia.cor}
                  stroke="var(--surface-solid)"
                  strokeWidth={2}
                  style={{
                    cursor: 'pointer',
                    transition: 'd 0.18s ease, opacity 0.18s ease',
                    opacity:
                      (hoverId && hoverId !== fatia.id) ||
                      (subcategoriaFiltroId && subcategoriaFiltroId !== fatia.id)
                        ? 0.65
                        : 1,
                    animation: `fadeIn 360ms var(--ease-out-expo) ${idxSeg * 40}ms both`,
                  }}
                  onMouseEnter={() => setHoverId(fatia.id)}
                  onMouseLeave={() => setHoverId(null)}
                  onClick={() => clicarFatia(fatia)}
                >
                  <title>
                    {fatia.nome}: {formatarMoeda(fatia.valor)} ({fatia.percentual}%) — Clique para ver os lançamentos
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
              : nomeCategoriaSelecionada
                ? nomeCategoriaSelecionada.slice(0, 18)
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
          const selecionadaSub = subcategoriaFiltroId === f.id;
          const interativo = !categoriaPaiId || temSubfatias;
          return (
            <div
              key={f.id}
              className="conta-item"
              style={{
                padding: '9px 12px',
                cursor: interativo ? 'pointer' : 'default',
                borderColor:
                  selecionadaSub || hoverId === f.id ? f.cor : undefined,
                borderWidth: selecionadaSub ? 2 : 1,
              }}
              onMouseEnter={() => setHoverId(f.id)}
              onMouseLeave={() => setHoverId(null)}
              onClick={() => {
                if (interativo) clicarFatia(f);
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
                  {!categoriaPaiId && (
                    <span className="tag ajustavel" style={{ fontSize: 10.5 }}>
                      {f.temSubcategorias ? 'Subcategorias & itens ›' : 'Ver lançamentos ›'}
                    </span>
                  )}
                  {categoriaPaiId && temSubfatias && (
                    <span className={`tag ${selecionadaSub ? 'essencial' : ''}`} style={{ fontSize: 10.5 }}>
                      {selecionadaSub ? 'Filtrando lista ✓' : 'Filtrar lista'}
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
  onTrocarCategoria,
  onConfirmarLancamento,
  onEditarLancamento,
  onExcluirLancamento,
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
  const [todosLancamentos, setTodosLancamentos] = useState<LancamentoEnriquecido[]>([]);
  const [categoriaPaiPizza, setCategoriaPaiPizza] = useState<string | null>(null);
  const [subcategoriaFiltroId, setSubcategoriaFiltroId] = useState<string | null>(null);
  const [ordemItensCategoria, setOrdemItensCategoria] = useState<'data' | 'valor'>('data');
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

  // Todas as categorias principais (raiz) de despesa — incluindo novas categorias criadas pelo usuário!
  const categoriasRaizDespesa = useMemo(
    () =>
      categorias
        .filter((c) => c.tipo === 'despesa' && !c.parentId)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })),
    [categorias]
  );

  const catsMap = useMemo(
    () => new Map(categorias.map((c) => [c.id, c])),
    [categorias]
  );

  const periodoPizza = modoPeriodo === 'mes' ? mesFiltro : String(ano);
  const anoEfetivo =
    modoPeriodo === 'mes' ? Number.parseInt(mesFiltro.slice(0, 4), 10) : ano;

  const carregar = useCallback(async () => {
    try {
      const [est, lim, piz, desMes, histDes, lancsTodos] = await Promise.all([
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
        api.listarTodosLancamentosCalendario(),
      ]);
      setDados(est);
      setLimites(lim);
      setPizza(piz);
      setDesempenhoMes(desMes);
      setHistoricoDesempenho(histDes);
      setTodosLancamentos(lancsTodos);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao carregar estatísticas.');
    }
  }, [anoEfetivo, origem, tipo, categoriasIds, mesFiltro, periodoPizza, onErro]);

  useEffect(() => {
    void carregar();
  }, [carregar, versaoRefresh]);

  function selecionarCategoriaPizza(novoPaiId: string | null) {
    setCategoriaPaiPizza(novoPaiId);
    setSubcategoriaFiltroId(null);
  }

  const nomeCategoriaSelecionada = useMemo(() => {
    if (!categoriaPaiPizza) return null;
    if (categoriaPaiPizza === 'sem-categoria') return 'Sem categoria';
    return catsMap.get(categoriaPaiPizza)?.nome ?? null;
  }, [categoriaPaiPizza, catsMap]);

  // Lista detalhada de lançamentos da categoria / subcategoria selecionada no período e origem atuais
  const lancamentosCategoriaSelecionada = useMemo(() => {
    if (!categoriaPaiPizza) return [];
    const ehMes = modoPeriodo === 'mes';

    const filtrados = todosLancamentos.filter((l) => {
      if (l.tipo !== 'despesa' && l.tipo !== 'estorno') return false;

      if (ehMes) {
        if (l.mesAtribuido !== mesFiltro) return false;
      } else if (!l.mesAtribuido.startsWith(`${anoEfetivo}-`)) {
        return false;
      }

      if (origem.startsWith('conta:')) {
        const cid = origem.slice('conta:'.length);
        if (l.contaId !== cid) return false;
      } else if (origem.startsWith('cartao:')) {
        const ccid = origem.slice('cartao:'.length);
        if (l.cartaoId !== ccid) return false;
      }

      if (categoriaPaiPizza === 'sem-categoria') {
        return !l.categoriaId || !catsMap.has(l.categoriaId);
      }

      if (subcategoriaFiltroId) {
        if (subcategoriaFiltroId.endsWith(':direto')) {
          return l.categoriaId === categoriaPaiPizza;
        }
        return l.categoriaId === subcategoriaFiltroId;
      }

      if (!l.categoriaId) return false;
      if (l.categoriaId === categoriaPaiPizza) return true;
      const catLanc = catsMap.get(l.categoriaId);
      return catLanc?.parentId === categoriaPaiPizza;
    });

    return filtrados.sort((a, b) => {
      if (ordemItensCategoria === 'valor') {
        return b.valor - a.valor;
      }
      return b.data.localeCompare(a.data);
    });
  }, [
    categoriaPaiPizza,
    subcategoriaFiltroId,
    todosLancamentos,
    modoPeriodo,
    mesFiltro,
    anoEfetivo,
    origem,
    catsMap,
    ordemItensCategoria,
  ]);

  const totalLiquidoItensSelecionados = useMemo(
    () =>
      lancamentosCategoriaSelecionada.reduce(
        (acc, l) => acc + (l.tipo === 'estorno' ? -l.valor : l.valor),
        0
      ),
    [lancamentosCategoriaSelecionada]
  );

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

  const escalaGrafico = useMemo(
    () => calcularEscalaGraficoMensal(dados?.meses ?? []),
    [dados]
  );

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

  const pontoResumoGrafico = pontoAtivo ?? pontoMesSelecionado;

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
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>
                  Comparar até 3 categorias na evolução anual ({categoriasIds.length}/3 selecionadas):
                </div>
                <select
                  className="select-inline"
                  aria-label="Adicionar subcategoria para comparar"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) toggleCategoriaComparada(e.target.value);
                  }}
                >
                  <option value="">+ Comparar subcategoria específica...</option>
                  <OpcoesCategoriaSelect categorias={categoriasDespesa} />
                </select>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {categoriasRaizDespesa.map((c) => {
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
                {categoriasIds
                  .filter((id) => !categoriasRaizDespesa.some((r) => r.id === id))
                  .map((subId) => {
                    const sub = catsMap.get(subId);
                    if (!sub) return null;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        className="pill ativo"
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        onClick={() => toggleCategoriaComparada(sub.id)}
                      >
                        {sub.nome} ×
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
                      <MoedaAnimada centavos={pontoMesSelecionado.receitas} />
                    </div>
                    <div className="metrica-pct">Mês filtrado</div>
                  </div>
                  <div className="metrica-box">
                    <div className="metrica-rotulo">
                      Despesas em {formatarMesCurtoBR(mesFiltro)}
                    </div>
                    <div className="metrica-valor" style={{ color: 'var(--coral)' }}>
                      <MoedaAnimada centavos={pontoMesSelecionado.despesas} />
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
                      <MoedaAnimada centavos={pontoMesSelecionado.saldo} />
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
                      <MoedaAnimada centavos={dados.totaisAno.receitas} />
                    </div>
                    <div className="metrica-pct">
                      Média {formatarMoeda(dados.totaisAno.mediaMensalReceitas)}/mês
                    </div>
                  </div>
                  <div className="metrica-box">
                    <div className="metrica-rotulo">Despesas em {anoEfetivo}</div>
                    <div className="metrica-valor" style={{ color: 'var(--coral)' }}>
                      <MoedaAnimada centavos={dados.totaisAno.despesas} />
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
                      <MoedaAnimada centavos={dados.totaisAno.saldo} />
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
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  <div className="card-header" style={{ marginBottom: 0 }}>
                    <div>
                      <h2 className="card-title">
                        Distribuição em Pizza — {pizza.periodoLabel}
                        {nomeCategoriaSelecionada ? ` › ${nomeCategoriaSelecionada}` : ''}
                      </h2>
                      <div className="card-subtitle">
                        {categoriaPaiPizza
                          ? 'Exibindo detalhes e todos os lançamentos desta categoria logo abaixo'
                          : 'Clique em qualquer categoria (ex.: Mercado, Alimentação, Moradia) para ver seus lançamentos detalhados'}
                      </div>
                    </div>

                    <select
                      className="select"
                      style={{ width: 265 }}
                      aria-label="Selecionar categoria específica na pizza"
                      value={categoriaPaiPizza ?? ''}
                      onChange={(e) => selecionarCategoriaPizza(e.target.value || null)}
                    >
                      <option value="">Todas as categorias principais</option>
                      {categoriasRaizDespesa.map((cat) => {
                        const fatia = pizza.fatiasRaiz.find((f) => f.id === cat.id);
                        return (
                          <option key={cat.id} value={cat.id}>
                            {cat.nome}
                            {fatia && fatia.valor > 0 ? ` — ${formatarMoeda(fatia.valor)}` : ''}
                          </option>
                        );
                      })}
                      {pizza.fatiasRaiz.some((f) => f.id === 'sem-categoria') && (
                        <option value="sem-categoria">
                          Sem categoria —{' '}
                          {formatarMoeda(
                            pizza.fatiasRaiz.find((f) => f.id === 'sem-categoria')?.valor ?? 0
                          )}
                        </option>
                      )}
                    </select>
                  </div>

                  <GraficoPizzaInterativo
                    pizza={pizza}
                    categoriaPaiId={categoriaPaiPizza}
                    subcategoriaFiltroId={subcategoriaFiltroId}
                    nomeCategoriaSelecionada={nomeCategoriaSelecionada}
                    onSelecionarPai={selecionarCategoriaPizza}
                    onSelecionarSubcategoria={setSubcategoriaFiltroId}
                  />

                  {categoriaPaiPizza && (
                    <div
                      style={{
                        borderTop: '1px solid var(--line)',
                        paddingTop: 16,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12,
                        animation: 'riseIn 320ms var(--ease-out-expo)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <h3 className="card-title" style={{ fontSize: 15.5 }}>
                            Lançamentos de {nomeCategoriaSelecionada ?? 'Categoria'} ({pizza.periodoLabel})
                          </h3>
                          <div className="card-subtitle">
                            {lancamentosCategoriaSelecionada.length}{' '}
                            {lancamentosCategoriaSelecionada.length === 1
                              ? 'lançamento encontrado'
                              : 'lançamentos encontrados'}{' '}
                            · Total líquido:{' '}
                            <strong className="num">
                              {formatarMoeda(Math.max(0, totalLiquidoItensSelecionados))}
                            </strong>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <div className="pills">
                            <button
                              type="button"
                              className={`pill ${ordemItensCategoria === 'data' ? 'ativo' : ''}`}
                              onClick={() => setOrdemItensCategoria('data')}
                            >
                              Mais recentes
                            </button>
                            <button
                              type="button"
                              className={`pill ${ordemItensCategoria === 'valor' ? 'ativo' : ''}`}
                              onClick={() => setOrdemItensCategoria('valor')}
                            >
                              Maiores valores
                            </button>
                          </div>

                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => selecionarCategoriaPizza(null)}
                          >
                            Fechar lista
                          </button>
                        </div>
                      </div>

                      {pizza.subcategoriasPorPai[categoriaPaiPizza]?.length ? (
                        <div className="pills">
                          <button
                            type="button"
                            className={`pill ${subcategoriaFiltroId === null ? 'ativo' : ''}`}
                            onClick={() => setSubcategoriaFiltroId(null)}
                          >
                            Todas de {nomeCategoriaSelecionada}
                          </button>
                          {pizza.subcategoriasPorPai[categoriaPaiPizza].map((sub) => (
                            <button
                              key={sub.id}
                              type="button"
                              className={`pill ${subcategoriaFiltroId === sub.id ? 'ativo' : ''}`}
                              onClick={() =>
                                setSubcategoriaFiltroId(
                                  subcategoriaFiltroId === sub.id ? null : sub.id
                                )
                              }
                            >
                              {sub.nome} ({formatarMoeda(sub.valor)})
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {lancamentosCategoriaSelecionada.length === 0 ? (
                        <div className="empty-state" style={{ padding: 22 }}>
                          Nenhum lançamento encontrado nesta categoria para o período e filtro selecionados.
                        </div>
                      ) : (
                        <div className="lanc-lista">
                          {lancamentosCategoriaSelecionada.map((item) => (
                            <ItemLancamento
                              key={item.id}
                              item={item}
                              categorias={categorias}
                              permitirTrocaCategoria={Boolean(onTrocarCategoria)}
                              onTrocarCategoria={onTrocarCategoria}
                              onConfirmar={onConfirmarLancamento}
                              onEditar={onEditarLancamento}
                              onExcluir={onExcluirLancamento}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Evolução mês a mês ({anoEfetivo})</h2>
                    <div className="card-subtitle">
                      {pontoResumoGrafico ? (
                        <>
                          <strong>{pontoResumoGrafico.labelCurto.toUpperCase()}/{anoEfetivo}</strong> ·{' '}
                          Receitas:{' '}
                          <strong className="num" style={{ color: 'var(--pine)' }}>
                            {formatarMoeda(pontoResumoGrafico.receitas)}
                          </strong>{' '}
                          · Despesas:{' '}
                          <strong className="num" style={{ color: 'var(--coral)' }}>
                            {formatarMoeda(pontoResumoGrafico.despesas)}
                          </strong>{' '}
                          · Saldo:{' '}
                          <strong
                            className="num"
                            style={{
                              color: pontoResumoGrafico.saldo < 0 ? 'var(--coral)' : 'var(--pine)',
                            }}
                          >
                            {formatarMoeda(pontoResumoGrafico.saldo)}
                          </strong>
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
                  key={`evo-${anoEfetivo}-${origem}-${tipo}`}
                  viewBox="0 0 860 260"
                  style={{ width: '100%', height: 260, display: 'block' }}
                  role="img"
                  aria-label={`Gráfico de evolução mensal de ${anoEfetivo}`}
                >
                  {escalaGrafico.ticks.map((t) => {
                    const y = 212 - t.fator * 176;
                    return (
                      <g key={t.fator}>
                        <line
                          x1={64}
                          y1={y}
                          x2={844}
                          y2={y}
                          stroke={t.fator === 0 ? 'var(--line-strong)' : 'var(--line)'}
                          strokeDasharray={t.fator === 0 ? undefined : '3 4'}
                        />
                        <text
                          x={56}
                          y={y + 4}
                          textAnchor="end"
                          fill="var(--muted)"
                          fontSize="10.5"
                        >
                          {t.label}
                        </text>
                      </g>
                    );
                  })}

                  {dados.meses.map((m, i) => {
                    const larguraSlot = 65;
                    const xSlot = 64 + i * larguraSlot;
                    const xCentro = xSlot + larguraSlot / 2;
                    const xRec = xCentro - 21;
                    const xDesp = xCentro + 3;

                    const hRec =
                      m.receitas > 0
                        ? Math.max(4, Math.round((m.receitas / escalaGrafico.tetoCentavos) * 176))
                        : 3;
                    const hDesp =
                      m.despesas > 0
                        ? Math.max(4, Math.round((m.despesas / escalaGrafico.tetoCentavos) * 176))
                        : 3;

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
                        <title>
                          {`${m.labelCurto.toUpperCase()}/${anoEfetivo}\nReceitas: ${formatarMoeda(m.receitas)}\nDespesas: ${formatarMoeda(m.despesas)}\nSaldo: ${formatarMoeda(m.saldo)}`}
                        </title>
                        <rect
                          x={xSlot + 3}
                          y={16}
                          width={larguraSlot - 6}
                          height={224}
                          rx={10}
                          fill={destacado ? 'var(--surface-2)' : 'transparent'}
                        />

                        {/* Coluna Receitas (sempre verde) */}
                        <rect
                          className="anim-bar-v"
                          style={{ animationDelay: `${i * 36}ms` }}
                          x={xRec}
                          y={212 - hRec}
                          width={18}
                          height={hRec}
                          rx={5}
                          fill="var(--pine)"
                          opacity={m.receitas > 0 ? 1 : 0.22}
                        />

                        {/* Coluna Despesas (sempre coral, lado a lado com Receitas) */}
                        <rect
                          className="anim-bar-v"
                          style={{ animationDelay: `${i * 36 + 24}ms` }}
                          x={xDesp}
                          y={212 - hDesp}
                          width={18}
                          height={hDesp}
                          rx={5}
                          fill="var(--coral)"
                          opacity={m.despesas > 0 ? 1 : 0.22}
                        />

                        {destacado && m.receitas > 0 && (
                          <text
                            x={xRec + 9}
                            y={212 - hRec - 6}
                            textAnchor="middle"
                            fill="var(--pine)"
                            fontSize="9.5"
                            fontWeight="700"
                          >
                            {formatarValorCurtoGrafico(m.receitas).replace('R$ ', '')}
                          </text>
                        )}
                        {destacado && m.despesas > 0 && (
                          <text
                            x={xDesp + 9}
                            y={212 - hDesp - 6}
                            textAnchor="middle"
                            fill="var(--coral)"
                            fontSize="9.5"
                            fontWeight="700"
                          >
                            {formatarValorCurtoGrafico(m.despesas).replace('R$ ', '')}
                          </text>
                        )}

                        <text
                          x={xCentro}
                          y={234}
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
                                className="anim-bar-v"
                                style={{ animationDelay: `${i * 36 + idx * 20}ms` }}
                                x={xBase + idx * (largura + 2)}
                                y={175 - h}
                                width={largura}
                                height={Math.max(h, val > 0 ? 4 : 0)}
                                rx={5}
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
                      <OpcoesCategoriaSelect categorias={categoriasDespesa} />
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
                      {dados.rankingCategorias.slice(0, 12).map((r) => {
                        const selecionada = categoriasIds.includes(r.categoriaId);
                        return (
                          <div
                            key={r.categoriaId}
                            className="conta-item"
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              borderColor: selecionada ? 'var(--accent)' : undefined,
                            }}
                          >
                            <span
                              className="dot-legenda"
                              style={{ background: r.cor, width: 11, height: 11 }}
                            />
                            <div
                              className="conta-info"
                              style={{ cursor: 'pointer' }}
                              onClick={() => toggleCategoriaComparada(r.categoriaId)}
                              title="Clique para comparar no gráfico anual"
                            >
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
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => {
                                  const catObj = catsMap.get(r.categoriaId);
                                  if (catObj?.parentId) {
                                    setCategoriaPaiPizza(catObj.parentId);
                                    setSubcategoriaFiltroId(catObj.id);
                                  } else {
                                    setCategoriaPaiPizza(r.categoriaId);
                                    setSubcategoriaFiltroId(null);
                                  }
                                }}
                              >
                                Ver itens
                              </button>
                              <div className="conta-saldo">{formatarMoeda(r.totalAno)}</div>
                            </div>
                          </div>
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
            <div className="metrica-box" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <AnelProgressoSvg
                percentual={desempenhoMes.scoreSaudeFinanceira}
                tamanho={58}
                espessura={5.5}
                cor={
                  desempenhoMes.scoreSaudeFinanceira >= 70
                    ? 'var(--pine)'
                    : desempenhoMes.scoreSaudeFinanceira >= 45
                      ? 'var(--amber)'
                      : 'var(--coral)'
                }
              />
              <div>
                <div className="metrica-rotulo">Score de Saúde</div>
                <div className="metrica-valor" style={{ fontSize: 18 }}>
                  {desempenhoMes.scoreSaudeFinanceira}/100
                </div>
                <div className="metrica-pct">
                  {desempenhoMes.mesesSeguidosNoAzul > 0
                    ? `${desempenhoMes.mesesSeguidosNoAzul} mês(es) no azul`
                    : 'Foco em fechar no azul'}
                </div>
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

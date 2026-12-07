import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LancamentoEnriquecido, ResumoInicio } from '@/compartilhado/tipos';
import {
  extrairPartesData,
  extrairPartesMes,
  formatarDataBR,
  formatarMesAnoBR,
  formatarMesCurtoBR,
  obterUltimoDiaMes,
  pad2,
  somarMeses,
} from '@/dominio/datas';
import { formatarMoeda } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconEdit,
  IconPlus,
  IconTrash,
  IconeCategoria,
} from '@/renderer/componentes/Icones';

interface CalendarioPageProps {
  resumo: ResumoInicio;
  mesReferencia: string;
  onMudarMes: (mes: string) => void;
  versaoRefresh: number;
  onNovoLancamento: () => void;
  onConfirmarLancamento: (item: LancamentoEnriquecido) => void;
  onEditarLancamento: (item: LancamentoEnriquecido) => void;
  onExcluirLancamento: (item: LancamentoEnriquecido) => void;
  onErro: (msg: string) => void;
}

type ModoVisaoCalendario = 'mes' | 'semana' | 'dia';
type FiltroTipoCalendario =
  | 'todos'
  | 'despesas'
  | 'receitas'
  | 'previstos'
  | 'cartao'
  | 'transferencias';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function somarDiasIso(iso: string, deltaDias: number): string {
  const { ano, mes, dia } = extrairPartesData(iso);
  const dt = new Date(Date.UTC(ano, mes - 1, dia + deltaDias));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function diaSemanaUtc(iso: string): number {
  const { ano, mes, dia } = extrairPartesData(iso);
  return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
}

function classificarVisualCalendario(item: LancamentoEnriquecido): {
  classe: string;
  rotuloTipo: string;
  prefixo: string;
} {
  if (item.tipo === 'transferencia') {
    return {
      classe: 'transferencia-fatura',
      rotuloTipo: 'Transferência entre contas',
      prefixo: '⇄ ',
    };
  }
  if (item.tipo === 'pagamento_fatura') {
    return {
      classe: 'transferencia-fatura',
      rotuloTipo: 'Pagamento de fatura de cartão',
      prefixo: '✓ ',
    };
  }
  if (item.cartaoId) {
    return {
      classe: 'cartao-credito',
      rotuloTipo:
        item.tipo === 'estorno'
          ? 'Estorno no Cartão de Crédito'
          : 'Lançamento no Cartão de Crédito',
      prefixo: item.tipo === 'estorno' ? '+' : '−',
    };
  }
  if (item.tipo === 'receita') {
    if (item.status === 'previsto') {
      return {
        classe: 'receita-prevista',
        rotuloTipo: 'Receita Prevista',
        prefixo: '+',
      };
    }
    return {
      classe: 'receita-confirmada',
      rotuloTipo: 'Receita Recebida',
      prefixo: '+',
    };
  }
  if (item.status === 'previsto') {
    return {
      classe: 'despesa-prevista',
      rotuloTipo: 'Conta / Despesa Prevista',
      prefixo: '−',
    };
  }
  return {
    classe: 'despesa-confirmada',
    rotuloTipo: 'Despesa Paga (Conta/Carteira)',
    prefixo: '−',
  };
}

export function CalendarioPage({
  resumo,
  mesReferencia,
  onMudarMes,
  versaoRefresh,
  onNovoLancamento,
  onConfirmarLancamento,
  onEditarLancamento,
  onExcluirLancamento,
  onErro,
}: CalendarioPageProps) {
  const [visao, setVisao] = useState<ModoVisaoCalendario>('mes');
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipoCalendario>('todos');
  const [origemFiltro, setOrigemFiltro] = useState<string>('todas');
  const [dataFoco, setDataFoco] = useState<string>(() =>
    resumo.hoje.slice(0, 7) === mesReferencia ? resumo.hoje : `${mesReferencia}-01`
  );
  const [todosItens, setTodosItens] = useState<LancamentoEnriquecido[]>([]);
  const [itemDetalhe, setItemDetalhe] = useState<LancamentoEnriquecido | null>(null);

  useEffect(() => {
    if (dataFoco.slice(0, 7) !== mesReferencia && visao === 'mes') {
      setDataFoco(
        resumo.hoje.slice(0, 7) === mesReferencia ? resumo.hoje : `${mesReferencia}-01`
      );
    }
  }, [mesReferencia, resumo.hoje, visao, dataFoco]);

  const carregar = useCallback(async () => {
    try {
      const lista = await api.listarTodosLancamentosCalendario();
      setTodosItens(lista);
      setItemDetalhe((atual) =>
        atual ? lista.find((x) => x.id === atual.id) ?? null : null
      );
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao carregar calendário.');
    }
  }, [onErro]);

  useEffect(() => {
    void carregar();
  }, [carregar, versaoRefresh]);

  // Identifica apenas o registro de criação de cada compra parcelada (menor parcelaNumero do grupo)
  // para exibir a compra somente no dia em que foi feita, sem repetir parcelas nos meses seguintes.
  const idRepresentantePorGrupo = useMemo(() => {
    const menorPorGrupo = new Map<string, { id: string; parcela: number }>();
    for (const item of todosItens) {
      if (!item.cartaoId || !item.grupoParcelasId) continue;
      const num = item.parcelaNumero ?? 1;
      const atual = menorPorGrupo.get(item.grupoParcelasId);
      if (!atual || num < atual.parcela) {
        menorPorGrupo.set(item.grupoParcelasId, { id: item.id, parcela: num });
      }
    }
    return new Set(Array.from(menorPorGrupo.values()).map((v) => v.id));
  }, [todosItens]);

  const itensFiltrados = useMemo(() => {
    return todosItens.filter((item) => {
      // Se for compra parcelada no cartão, mostra apenas o lançamento inicial (dia da compra),
      // ocultando as repetições das demais parcelas nos outros meses.
      if (
        item.cartaoId &&
        item.grupoParcelasId &&
        !idRepresentantePorGrupo.has(item.id)
      ) {
        return false;
      }

      if (origemFiltro.startsWith('conta:')) {
        const cid = origemFiltro.slice('conta:'.length);
        if (item.contaId !== cid && item.contaDestinoId !== cid) return false;
      } else if (origemFiltro.startsWith('cartao:')) {
        const ccid = origemFiltro.slice('cartao:'.length);
        if (item.cartaoId !== ccid) return false;
      }

      switch (filtroTipo) {
        case 'despesas':
          return item.contaId !== null && item.tipo === 'despesa' && item.status === 'confirmado';
        case 'receitas':
          return item.contaId !== null && item.tipo === 'receita' && item.status === 'confirmado';
        case 'previstos':
          return item.contaId !== null && item.status === 'previsto';
        case 'cartao':
          return item.cartaoId !== null;
        case 'transferencias':
          return item.tipo === 'transferencia' || item.tipo === 'pagamento_fatura';
        default:
          return true;
      }
    });
  }, [todosItens, filtroTipo, origemFiltro, idRepresentantePorGrupo]);

  const porData = useMemo(() => {
    const mapa = new Map<string, LancamentoEnriquecido[]>();
    for (const item of itensFiltrados) {
      const dt = item.data;
      const arr = mapa.get(dt) ?? [];
      arr.push(item);
      mapa.set(dt, arr);
    }
    return mapa;
  }, [itensFiltrados]);

  // Grade de dias conforme visão (Mês = 35 ou 42 células, Semana = 7 células, Dia = 1)
  const diasGrade = useMemo(() => {
    if (visao === 'dia') {
      return [{ data: dataFoco, dentroDoMes: true }];
    }
    if (visao === 'semana') {
      const dow = diaSemanaUtc(dataFoco);
      const inicioSemana = somarDiasIso(dataFoco, -dow);
      return Array.from({ length: 7 }, (_, idx) => ({
        data: somarDiasIso(inicioSemana, idx),
        dentroDoMes: true,
      }));
    }

    const mesAtivo = dataFoco.slice(0, 7);
    const { ano, mes } = extrairPartesMes(mesAtivo);
    const primeiroIso = `${ano}-${pad2(mes)}-01`;
    const dowPrimeiro = diaSemanaUtc(primeiroIso);
    const ultimoDia = obterUltimoDiaMes(ano, mes);
    const totalCelulas = Math.ceil((dowPrimeiro + ultimoDia) / 7) * 7;
    const inicioGrade = somarDiasIso(primeiroIso, -dowPrimeiro);

    return Array.from({ length: totalCelulas }, (_, idx) => {
      const dt = somarDiasIso(inicioGrade, idx);
      return {
        data: dt,
        dentroDoMes: dt.slice(0, 7) === mesAtivo,
      };
    });
  }, [visao, dataFoco]);

  // Totais rápidos do período visível
  const resumoVisivel = useMemo(() => {
    let despesas = 0;
    let receitas = 0;
    let cartao = 0;
    let previstos = 0;

    const datasSet = new Set(
      diasGrade.filter((d) => d.dentroDoMes).map((d) => d.data)
    );

    for (const [dt, lista] of porData.entries()) {
      if (!datasSet.has(dt)) continue;
      for (const item of lista) {
        if (item.tipo === 'transferencia' || item.tipo === 'pagamento_fatura') continue;
        if (item.cartaoId) {
          cartao += item.tipo === 'estorno' ? -item.valor : item.valor;
        } else if (item.status === 'previsto') {
          previstos += item.tipo === 'despesa' ? item.valor : 0;
          if (item.tipo === 'receita') receitas += item.valor;
        } else if (item.tipo === 'receita') {
          receitas += item.valor;
        } else if (item.tipo === 'despesa') {
          despesas += item.valor;
        }
      }
    }
    return { despesas, receitas, cartao: Math.max(0, cartao), previstos };
  }, [diasGrade, porData]);

  function navegarAnterior() {
    if (visao === 'mes') {
      const novoMes = somarMeses(dataFoco.slice(0, 7), -1);
      setDataFoco(`${novoMes}-01`);
      onMudarMes(novoMes);
    } else if (visao === 'semana') {
      const nova = somarDiasIso(dataFoco, -7);
      setDataFoco(nova);
      onMudarMes(nova.slice(0, 7));
    } else {
      const nova = somarDiasIso(dataFoco, -1);
      setDataFoco(nova);
      onMudarMes(nova.slice(0, 7));
    }
  }

  function navegarProximo() {
    if (visao === 'mes') {
      const novoMes = somarMeses(dataFoco.slice(0, 7), 1);
      setDataFoco(`${novoMes}-01`);
      onMudarMes(novoMes);
    } else if (visao === 'semana') {
      const nova = somarDiasIso(dataFoco, 7);
      setDataFoco(nova);
      onMudarMes(nova.slice(0, 7));
    } else {
      const nova = somarDiasIso(dataFoco, 1);
      setDataFoco(nova);
      onMudarMes(nova.slice(0, 7));
    }
  }

  function irParaHoje() {
    setDataFoco(resumo.hoje);
    onMudarMes(resumo.hoje.slice(0, 7));
  }

  const tituloPeriodo = useMemo(() => {
    if (visao === 'mes') return formatarMesAnoBR(dataFoco.slice(0, 7));
    if (visao === 'dia') return formatarDataBR(dataFoco);
    const inicio = diasGrade[0]?.data ?? dataFoco;
    const fim = diasGrade[diasGrade.length - 1]?.data ?? dataFoco;
    return `${formatarDataBR(inicio)} a ${formatarDataBR(fim)}`;
  }, [visao, dataFoco, diasGrade]);

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Calendário financeiro</h1>
          <div className="page-subtitle">
            Visão espacial dia a dia das despesas, receitas, contas previstas e compras no cartão
          </div>
        </div>

        <div className="header-actions">
          <div className="pills" role="tablist" aria-label="Modo de visualização">
            <button
              type="button"
              className={`pill ${visao === 'mes' ? 'ativo' : ''}`}
              onClick={() => setVisao('mes')}
            >
              Mês
            </button>
            <button
              type="button"
              className={`pill ${visao === 'semana' ? 'ativo' : ''}`}
              onClick={() => setVisao('semana')}
            >
              Semana
            </button>
            <button
              type="button"
              className={`pill ${visao === 'dia' ? 'ativo' : ''}`}
              onClick={() => setVisao('dia')}
            >
              Dia
            </button>
          </div>

          <div className="mes-selector">
            <button
              type="button"
              className="mes-btn"
              aria-label="Período anterior"
              onClick={navegarAnterior}
            >
              <IconChevronLeft />
            </button>
            <span className="mes-label" style={{ minWidth: 155 }}>
              {tituloPeriodo}
            </span>
            <button
              type="button"
              className="mes-btn"
              aria-label="Próximo período"
              onClick={navegarProximo}
            >
              <IconChevronRight />
            </button>
          </div>

          <button type="button" className="btn btn-sm" onClick={irParaHoje}>
            Hoje
          </button>
          <button type="button" className="btn btn-lime btn-sm" onClick={onNovoLancamento}>
            <IconPlus size={14} /> Lançar
          </button>
        </div>
      </header>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="filtros-bar">
          <div className="pills" role="tablist">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'despesas', label: 'Apenas Despesas' },
                { id: 'receitas', label: 'Apenas Receitas' },
                { id: 'previstos', label: 'Previsões' },
                { id: 'cartao', label: 'Cartão de Crédito' },
                { id: 'transferencias', label: 'Transferências' },
              ] as Array<{ id: FiltroTipoCalendario; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`pill ${filtroTipo === f.id ? 'ativo' : ''}`}
                onClick={() => setFiltroTipo(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {visao === 'dia' && (
              <input
                type="date"
                className="input"
                style={{ width: 155 }}
                value={dataFoco}
                onChange={(e) => {
                  if (e.target.value) {
                    setDataFoco(e.target.value);
                    onMudarMes(e.target.value.slice(0, 7));
                  }
                }}
              />
            )}

            <select
              className="select"
              style={{ width: 220 }}
              value={origemFiltro}
              onChange={(e) => setOrigemFiltro(e.target.value)}
            >
              <option value="todas">Todas as contas e cartões</option>
              {resumo.contas.length > 0 && (
                <optgroup label="Contas e Carteira">
                  {resumo.contas.map((c) => (
                    <option key={c.id} value={`conta:${c.id}`}>
                      {c.nome}
                    </option>
                  ))}
                </optgroup>
              )}
              {resumo.cartoes.length > 0 && (
                <optgroup label="Cartões">
                  {resumo.cartoes.map((cc) => (
                    <option key={cc.id} value={`cartao:${cc.id}`}>
                      {cc.nome}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 14,
            fontSize: 12,
            color: 'var(--muted)',
            paddingTop: 4,
            borderTop: '1px solid var(--line)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="dot-legenda" style={{ background: '#DC2626' }} />
            Despesa paga ({formatarMoeda(resumoVisivel.despesas)})
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="dot-legenda" style={{ background: '#16A34A' }} />
            Receita ({formatarMoeda(resumoVisivel.receitas)})
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="dot-legenda" style={{ background: '#64748B' }} />
            Cartão de crédito ({formatarMoeda(resumoVisivel.cartao)})
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="dot-legenda" style={{ background: '#D97706' }} />
            Conta prevista ({formatarMoeda(resumoVisivel.previstos)})
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="dot-legenda" style={{ background: '#38BDF8' }} />
            Receita prevista
          </span>
        </div>
      </section>

      {visao === 'dia' ? (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">
                Movimentações de {formatarDataBR(dataFoco)} (
                {DIAS_SEMANA[diaSemanaUtc(dataFoco)]})
              </h2>
              <div className="card-subtitle">
                Clique em qualquer lançamento para ver todos os detalhes ou editar
              </div>
            </div>
          </div>

          {(porData.get(dataFoco) ?? []).length === 0 ? (
            <div className="empty-state">
              Nenhum lançamento encontrado nesta data para o filtro selecionado.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(porData.get(dataFoco) ?? []).map((item) => {
                const vis = classificarVisualCalendario(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`cal-chip ${vis.classe}`}
                    style={{ padding: '11px 14px', fontSize: 13.5 }}
                    onClick={() => setItemDetalhe(item)}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'left' }}>
                      <strong>
                        {item.descricao}
                        {item.parcelaTotal && item.parcelaTotal > 1
                          ? ` (${item.parcelaTotal}x)`
                          : ''}
                      </strong>
                      <span style={{ fontSize: 11.5, opacity: 0.85 }}>
                        {vis.rotuloTipo} ·{' '}
                        {item.cartaoNome
                          ? `Cartão ${item.cartaoNome}`
                          : item.tipo === 'transferencia'
                            ? `${item.contaNome ?? ''} → ${item.contaDestinoNome ?? ''}`
                            : item.contaNome ?? ''}
                        {item.categoriaNome ? ` · ${item.categoriaNome}` : ''}
                      </span>
                    </div>
                    <strong className="num" style={{ fontSize: 14.5 }}>
                      {vis.prefixo}
                      {formatarMoeda(item.valor)}
                    </strong>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="card" style={{ padding: 14 }}>
          <div className="cal-grid-7" style={{ marginBottom: 6 }}>
            {DIAS_SEMANA.map((d) => (
              <div key={d} className="cal-weekday">
                {d}
              </div>
            ))}
          </div>

          <div className="cal-grid-7">
            {diasGrade.map(({ data, dentroDoMes }, idxCelula) => {
              const listaDia = porData.get(data) ?? [];
              const ehHoje = data === resumo.hoje;
              const numDia = Number.parseInt(data.slice(8, 10), 10);
              const limiteChips = visao === 'semana' ? 12 : 4;
              const ocultos = Math.max(0, listaDia.length - limiteChips);

              return (
                <div
                  key={data}
                  className={`cal-cell ${!dentroDoMes ? 'fora-mes' : ''} ${ehHoje ? 'hoje' : ''}`}
                  style={{
                    minHeight: visao === 'semana' ? 230 : 112,
                    animationDelay: `${Math.min(idxCelula * 14, 320)}ms`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 2,
                    }}
                  >
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{
                        border: 'none',
                        padding: '1px 5px',
                        borderRadius: 6,
                        fontWeight: ehHoje ? 800 : 600,
                        fontSize: 12,
                        color: ehHoje ? 'var(--pine)' : 'var(--ink)',
                      }}
                      title={`Ver dia ${formatarDataBR(data)}`}
                      onClick={() => {
                        setDataFoco(data);
                        setVisao('dia');
                      }}
                    >
                      {numDia}
                      {ehHoje ? ' · Hoje' : ''}
                    </button>
                    {listaDia.length > 0 && (
                      <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>
                        {listaDia.length}
                      </span>
                    )}
                  </div>

                  {listaDia.slice(0, limiteChips).map((item) => {
                    const vis = classificarVisualCalendario(item);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`cal-chip ${vis.classe}`}
                        onClick={() => setItemDetalhe(item)}
                        title={`${item.descricao} — ${formatarMoeda(item.valor)}`}
                      >
                        <span className="cal-chip-desc">
                          {item.descricao}
                          {item.parcelaTotal && item.parcelaTotal > 1
                            ? ` (${item.parcelaTotal}x)`
                            : ''}
                        </span>
                        <span className="num" style={{ flexShrink: 0 }}>
                          {vis.prefixo}
                          {formatarMoeda(item.valor)}
                        </span>
                      </button>
                    );
                  })}

                  {ocultos > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ fontSize: 11, padding: '2px 6px' }}
                      onClick={() => {
                        setDataFoco(data);
                        setVisao('dia');
                      }}
                    >
                      + {ocultos} lançamento(s)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {itemDetalhe && (
        <div className="modal-backdrop" onClick={() => setItemDetalhe(null)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 480 }}
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const vis = classificarVisualCalendario(itemDetalhe);
              const editavel =
                itemDetalhe.tipo !== 'transferencia' &&
                itemDetalhe.tipo !== 'pagamento_fatura';
              const podeConfirmar =
                itemDetalhe.status === 'previsto' && itemDetalhe.contaId !== null;

              return (
                <>
                  <div className="modal-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {itemDetalhe.categoriaIcone && (
                        <div
                          className="lanc-cat-dot"
                          style={{ background: itemDetalhe.categoriaCor ?? 'var(--pine)' }}
                        >
                          <IconeCategoria nome={itemDetalhe.categoriaIcone} size={16} />
                        </div>
                      )}
                      <div>
                        <h2 className="modal-title" style={{ fontSize: 17 }}>
                          {itemDetalhe.descricao}
                        </h2>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {vis.rotuloTipo}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => setItemDetalhe(null)}
                    >
                      <IconClose />
                    </button>
                  </div>

                  <div className="grid-2">
                    <div className="metrica-box">
                      <div className="metrica-rotulo">Valor</div>
                      <div className="metrica-valor" style={{ fontSize: 20 }}>
                        {vis.prefixo}
                        {formatarMoeda(itemDetalhe.valor)}
                      </div>
                    </div>
                    <div className="metrica-box">
                      <div className="metrica-rotulo">Data do registro</div>
                      <div className="metrica-valor" style={{ fontSize: 17 }}>
                        {formatarDataBR(itemDetalhe.data)}
                      </div>
                      <div className="metrica-pct">
                        Status:{' '}
                        <strong>
                          {itemDetalhe.status === 'previsto' ? 'Previsto' : 'Confirmado'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      padding: '12px 14px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--surface-2)',
                      fontSize: 13.5,
                    }}
                  >
                    {itemDetalhe.cartaoNome ? (
                      <>
                        <div>
                          <strong>Cartão de crédito:</strong> {itemDetalhe.cartaoNome}
                        </div>
                        {itemDetalhe.faturaMesReferencia && (
                          <div>
                            <strong>Fatura de referência:</strong>{' '}
                            {formatarMesCurtoBR(itemDetalhe.faturaMesReferencia)}
                          </div>
                        )}
                      </>
                    ) : itemDetalhe.tipo === 'transferencia' ? (
                      <div>
                        <strong> Contas:</strong> {itemDetalhe.contaNome ?? 'Origem'} →{' '}
                        {itemDetalhe.contaDestinoNome ?? 'Destino'}
                      </div>
                    ) : (
                      <div>
                        <strong>Conta / Carteira:</strong>{' '}
                        {itemDetalhe.contaNome ?? 'Não informada'}
                      </div>
                    )}

                    {itemDetalhe.categoriaNome && (
                      <div>
                        <strong>Categoria:</strong> {itemDetalhe.categoriaNome}
                      </div>
                    )}

                    {itemDetalhe.parcelaNumero && itemDetalhe.parcelaTotal && (
                      <div>
                        <strong>Compra parcelada:</strong> {itemDetalhe.parcelaTotal}x de{' '}
                        {formatarMoeda(itemDetalhe.valor)} (Total:{' '}
                        {formatarMoeda(itemDetalhe.valor * itemDetalhe.parcelaTotal)})
                      </div>
                    )}

                    {itemDetalhe.recorrenciaId && (
                      <div>
                        <strong>Recorrência:</strong> Lançamento fixo mensal
                      </div>
                    )}

                    {itemDetalhe.observacao && (
                      <div>
                        <strong>Observação:</strong> {itemDetalhe.observacao}
                      </div>
                    )}
                  </div>

                  <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => {
                        const alvo = itemDetalhe;
                        setItemDetalhe(null);
                        onExcluirLancamento(alvo);
                      }}
                    >
                      <IconTrash size={14} /> Excluir
                    </button>

                    <div style={{ display: 'flex', gap: 8 }}>
                      {editavel && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            const alvo = itemDetalhe;
                            setItemDetalhe(null);
                            onEditarLancamento(alvo);
                          }}
                        >
                          <IconEdit size={14} /> Editar
                        </button>
                      )}

                      {podeConfirmar && (
                        <button
                          type="button"
                          className="btn btn-pine btn-sm"
                          onClick={() => {
                            const alvo = itemDetalhe;
                            setItemDetalhe(null);
                            onConfirmarLancamento(alvo);
                          }}
                        >
                          <IconCheck size={14} />{' '}
                          {itemDetalhe.tipo === 'receita' ? 'Recebido' : 'Pagar agora'}
                        </button>
                      )}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </>
  );
}

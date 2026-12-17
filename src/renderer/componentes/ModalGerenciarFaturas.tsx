import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Cartao,
  Categoria,
  DetalhesFaturaCartao,
  FaturaComTotais,
  LancamentoEnriquecido,
} from '@/compartilhado/tipos';
import { formatarDataBR, formatarMesAnoBR, formatarMesCurtoBR } from '@/dominio/datas';
import { formatarMoeda } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import {
  IconClose,
  IconTransfer,
  IconTrash,
  LogoBanco,
  nomeBanco,
} from './Icones';
import { ItemLancamento } from './ItemLancamento';

interface ModalGerenciarFaturasProps {
  cartaoInicial: Cartao;
  faturaInicialId?: string | null;
  todosCartoes: Cartao[];
  categorias: Categoria[];
  versaoRefresh: number;
  onFechar: () => void;
  onAtualizado: (msg: string) => void;
  onErro: (msg: string) => void;
  onEditarLancamento: (item: LancamentoEnriquecido) => void;
  onExcluirLancamento: (item: LancamentoEnriquecido) => void;
}

export function ModalGerenciarFaturas({
  cartaoInicial,
  faturaInicialId,
  todosCartoes,
  categorias,
  versaoRefresh,
  onFechar,
  onAtualizado,
  onErro,
  onEditarLancamento,
  onExcluirLancamento,
}: ModalGerenciarFaturasProps) {
  const [cartaoId, setCartaoId] = useState(cartaoInicial.id);
  const [faturas, setFaturas] = useState<FaturaComTotais[]>([]);
  const [faturaSelecionadaId, setFaturaSelecionadaId] = useState<string>(faturaInicialId ?? '');
  const [detalhes, setDetalhes] = useState<DetalhesFaturaCartao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [carregandoDetalhes, setCarregandoDetalhes] = useState(false);

  const faturaSelecionadaRef = useRef<string>(faturaInicialId ?? '');
  const faturaInicialAplicadaRef = useRef(false);
  const reqSeqRef = useRef(0);

  // Painéis de ação da fatura
  const [painelAcao, setPainelAcao] = useState<'nenhum' | 'mover_cartao' | 'mudar_mes' | 'excluir_tudo'>('nenhum');

  // Campos mover para outro cartão
  const outrosCartoes = todosCartoes.filter((c) => c.id !== cartaoId);
  const [cartaoDestinoId, setCartaoDestinoId] = useState<string>(outrosCartoes[0]?.id ?? '');
  const [mesDestinoMover, setMesDestinoMover] = useState<string>('');
  const [moverParcelasFuturas, setMoverParcelasFuturas] = useState(true);

  // Campos mudar mês da fatura
  const [novoMesRef, setNovoMesRef] = useState<string>('');

  // Campos excluir fatura inteira
  const [excluirParcelasFuturas, setExcluirParcelasFuturas] = useState(true);
  const [executando, setExecutando] = useState(false);

  const carregarFaturas = useCallback(
    async (cid: string, preferirFaturaId?: string | null) => {
      const seq = ++reqSeqRef.current;
      setCarregando(true);
      try {
        const lista = await api.listarFaturasCartao(cid);
        if (seq !== reqSeqRef.current) return;
        setFaturas(lista);

        const atual = faturaSelecionadaRef.current;
        const alvoId =
          (preferirFaturaId && lista.some((f) => f.id === preferirFaturaId)
            ? preferirFaturaId
            : null) ??
          (atual && lista.some((f) => f.id === atual) ? atual : null) ??
          lista[0]?.id ??
          '';

        faturaSelecionadaRef.current = alvoId;
        setFaturaSelecionadaId(alvoId);

        if (alvoId) {
          const det = await api.obterDetalhesFatura(alvoId);
          if (seq !== reqSeqRef.current) return;
          setDetalhes(det);
          setMesDestinoMover(det.fatura.mesReferencia);
          setNovoMesRef(det.fatura.mesReferencia);
        } else {
          setDetalhes(null);
        }
      } catch (err) {
        if (seq === reqSeqRef.current) {
          onErro(err instanceof Error ? err.message : 'Erro ao carregar faturas do cartão.');
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setCarregando(false);
        }
      }
    },
    [onErro]
  );

  useEffect(() => {
    const preferir =
      !faturaInicialAplicadaRef.current && cartaoId === cartaoInicial.id
        ? faturaInicialId
        : null;
    faturaInicialAplicadaRef.current = true;
    void carregarFaturas(cartaoId, preferir);
  }, [cartaoId, versaoRefresh, carregarFaturas, faturaInicialId, cartaoInicial.id]);

  useEffect(() => {
    const disponiveis = todosCartoes.filter((c) => c.id !== cartaoId);
    if (!disponiveis.some((c) => c.id === cartaoDestinoId)) {
      setCartaoDestinoId(disponiveis[0]?.id ?? '');
    }
  }, [cartaoId, todosCartoes, cartaoDestinoId]);

  async function selecionarFatura(fid: string) {
    faturaSelecionadaRef.current = fid;
    setFaturaSelecionadaId(fid);
    setPainelAcao('nenhum');
    if (!fid) {
      setDetalhes(null);
      return;
    }
    const seq = ++reqSeqRef.current;
    setCarregandoDetalhes(true);
    try {
      const det = await api.obterDetalhesFatura(fid);
      if (seq !== reqSeqRef.current) return;
      setDetalhes(det);
      setMesDestinoMover(det.fatura.mesReferencia);
      setNovoMesRef(det.fatura.mesReferencia);
    } catch (err) {
      if (seq === reqSeqRef.current) {
        onErro(err instanceof Error ? err.message : 'Erro ao abrir detalhes da fatura.');
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setCarregandoDetalhes(false);
      }
    }
  }

  async function trocarCategoriaItem(lancamentoId: string, novaCatId: string | null) {
    try {
      await api.trocarCategoriaRapida(lancamentoId, novaCatId);
      if (faturaSelecionadaId) {
        const det = await api.obterDetalhesFatura(faturaSelecionadaId);
        setDetalhes(det);
      }
      onAtualizado('Categoria atualizada.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao atualizar categoria.');
    }
  }

  async function executarMoverCartao(e: React.FormEvent) {
    e.preventDefault();
    if (!detalhes || !cartaoDestinoId) return;
    setExecutando(true);
    try {
      const res = await api.moverFaturaParaOutroCartao({
        faturaOrigemId: detalhes.fatura.id,
        cartaoDestinoId,
        mesReferenciaDestino: mesDestinoMover || detalhes.fatura.mesReferencia,
        moverParcelasFuturas,
      });
      const cartaoNovo = todosCartoes.find((c) => c.id === cartaoDestinoId);
      setPainelAcao('nenhum');
      onAtualizado(
        `${res.movidos} lançamento(s) movido(s) com sucesso para "${cartaoNovo?.nome ?? 'novo cartão'}"!`
      );
      setCartaoId(cartaoDestinoId);
      await carregarFaturas(cartaoDestinoId, res.faturaDestinoId);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao mover fatura para outro cartão.');
    } finally {
      setExecutando(false);
    }
  }

  async function executarMudarMes(e: React.FormEvent) {
    e.preventDefault();
    if (!detalhes || !novoMesRef) return;
    setExecutando(true);
    try {
      const fatNova = await api.alterarCompetenciaFatura({
        faturaId: detalhes.fatura.id,
        novoMesReferencia: novoMesRef,
      });
      setPainelAcao('nenhum');
      onAtualizado(`Mês da fatura alterado para ${formatarMesAnoBR(fatNova.mesReferencia)}.`);
      await carregarFaturas(cartaoId, fatNova.id);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao alterar mês da fatura.');
    } finally {
      setExecutando(false);
    }
  }

  async function executarExcluirFaturaInteira() {
    if (!detalhes) return;
    setExecutando(true);
    try {
      const res = await api.excluirFaturaCompleta({
        faturaId: detalhes.fatura.id,
        incluirParcelasFuturas: excluirParcelasFuturas,
      });
      setPainelAcao('nenhum');
      onAtualizado(`Fatura excluída (${res.removidos} lançamento(s) removido(s)).`);
      await carregarFaturas(cartaoId, null);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao excluir fatura.');
    } finally {
      setExecutando(false);
    }
  }

  const cartaoAtual = todosCartoes.find((c) => c.id === cartaoId) ?? cartaoInicial;

  return (
    <div className="modal-backdrop" onClick={onFechar}>
      <div
        className="modal-panel"
        style={{ maxWidth: 880, width: '95vw', maxHeight: '90vh', overflowY: 'auto' }}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <LogoBanco banco={cartaoAtual.banco} size={36} />
            <div>
              <h2 className="modal-title">Gerenciar e editar faturas — {cartaoAtual.nome}</h2>
              <div className="card-subtitle">
                {nomeBanco(cartaoAtual.banco)} · Fecha dia {cartaoAtual.diaFechamento} · Vence dia{' '}
                {cartaoAtual.diaVencimento}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {todosCartoes.length > 1 && (
              <select
                className="select-inline"
                value={cartaoId}
                onChange={(e) => {
                  setPainelAcao('nenhum');
                  setCartaoId(e.target.value);
                }}
                aria-label="Trocar cartão visualizado"
              >
                {todosCartoes.map((c) => (
                  <option key={c.id} value={c.id}>
                    Ver cartão: {c.nome}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="btn btn-ghost btn-icon" onClick={onFechar}>
              <IconClose />
            </button>
          </div>
        </div>

        {carregando ? (
          <div style={{ padding: 20, color: 'var(--muted)' }}>Carregando faturas...</div>
        ) : faturas.length === 0 ? (
          <div className="empty-state" style={{ padding: '28px 16px' }}>
            <h3>Este cartão não possui nenhuma fatura lançada</h3>
            <p style={{ margin: 0 }}>
              Quando você lançar compras ou importar um PDF/CSV neste cartão, todas as faturas aparecerão aqui para conferência e edição.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Barra de seleção de faturas (meses) */}
            <div className="faturas-strip">
              {faturas.map((f) => {
                const selecionada = f.id === faturaSelecionadaId;
                return (
                  <button
                    key={f.id}
                    type="button"
                    className="fatura-mini"
                    onClick={() => void selecionarFatura(f.id)}
                    style={{
                      textAlign: 'left',
                      border: selecionada ? '2px solid var(--pine)' : '1px solid var(--line)',
                      background: selecionada ? 'var(--pine-soft)' : 'var(--surface-2)',
                      cursor: 'pointer',
                    }}
                  >
                    <span className="fatura-mini-mes">{formatarMesCurtoBR(f.mesReferencia)}</span>
                    <span className="fatura-mini-val">{formatarMoeda(f.totalLiquido)}</span>
                    <span className={`fatura-mini-st ${f.status}`}>
                      {f.status === 'paga'
                        ? 'Paga'
                        : f.totalPago > 0
                          ? `Restam ${formatarMoeda(f.restante)}`
                          : f.status}
                    </span>
                  </button>
                );
              })}
            </div>

            {carregandoDetalhes && (
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                Carregando itens da fatura selecionada...
              </div>
            )}

            {detalhes && (
              <>
                {/* Resumo + botões de correção rápida da fatura */}
                <div
                  className="banner"
                  style={{
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13 }}>
                    <span>
                      Fatura: <strong>{formatarMesAnoBR(detalhes.fatura.mesReferencia)}</strong>
                    </span>
                    <span>
                      Vencimento: <strong>{formatarDataBR(detalhes.fatura.vencimento)}</strong>
                    </span>
                    <span>
                      Compras: <strong className="num">{formatarMoeda(detalhes.fatura.totalCompras)}</strong>
                    </span>
                    {detalhes.fatura.totalEstornos > 0 && (
                      <span>
                        Estornos:{' '}
                        <strong className="num" style={{ color: 'var(--pine)' }}>
                          −{formatarMoeda(detalhes.fatura.totalEstornos)}
                        </strong>
                      </span>
                    )}
                    <span>
                      Restante:{' '}
                      <strong className="num">{formatarMoeda(detalhes.fatura.restante)}</strong>
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${painelAcao === 'mover_cartao' ? 'btn-primary' : ''}`}
                      onClick={() =>
                        setPainelAcao(painelAcao === 'mover_cartao' ? 'nenhum' : 'mover_cartao')
                      }
                    >
                      <IconTransfer size={13} /> Mover p/ outro cartão
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${painelAcao === 'mudar_mes' ? 'btn-primary' : ''}`}
                      onClick={() =>
                        setPainelAcao(painelAcao === 'mudar_mes' ? 'nenhum' : 'mudar_mes')
                      }
                    >
                      Mudar mês da fatura
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() =>
                        setPainelAcao(painelAcao === 'excluir_tudo' ? 'nenhum' : 'excluir_tudo')
                      }
                    >
                      <IconTrash size={13} /> Excluir fatura inteira
                    </button>
                  </div>
                </div>

                {/* Ação 1: Mover fatura lançada no banco/cartão errado */}
                {painelAcao === 'mover_cartao' && (
                  <form
                    onSubmit={executarMoverCartao}
                    className="card"
                    style={{ background: 'var(--surface-2)', padding: 14, border: '1px solid var(--pine)' }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>
                      Lançou a fatura no banco/cartão errado? Transfira todos os itens para o cartão correto:
                    </div>
                    {outrosCartoes.length === 0 ? (
                      <div style={{ fontSize: 13, color: 'var(--coral)' }}>
                        Você só tem este cartão cadastrado no momento. Cadastre primeiro o cartão correto em <strong>+ Novo cartão</strong> e depois volte aqui para transferir a fatura!
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div className="form-row-2">
                          <div className="field">
                            <label>Cartão de destino correto</label>
                            <select
                              className="select"
                              value={cartaoDestinoId}
                              onChange={(e) => setCartaoDestinoId(e.target.value)}
                              required
                            >
                              {outrosCartoes.map((cc) => (
                                <option key={cc.id} value={cc.id}>
                                  {cc.nome} ({nomeBanco(cc.banco)})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="field">
                            <label>Mês da fatura no cartão de destino</label>
                            <input
                              type="month"
                              className="input"
                              value={mesDestinoMover}
                              onChange={(e) => setMesDestinoMover(e.target.value)}
                              required
                            />
                          </div>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                          <input
                            type="checkbox"
                            checked={moverParcelasFuturas}
                            onChange={(e) => setMoverParcelasFuturas(e.target.checked)}
                          />
                          Mover também automaticamente todas as parcelas futuras vinculadas
                        </label>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                          <button type="button" className="btn btn-sm" onClick={() => setPainelAcao('nenhum')}>
                            Cancelar
                          </button>
                          <button type="submit" className="btn btn-sm btn-pine" disabled={executando}>
                            {executando ? 'Transferindo...' : 'Transferir fatura para este cartão'}
                          </button>
                        </div>
                      </div>
                    )}
                  </form>
                )}

                {/* Ação 2: Mudar competência/mês da fatura */}
                {painelAcao === 'mudar_mes' && (
                  <form
                    onSubmit={executarMudarMes}
                    className="card"
                    style={{ background: 'var(--surface-2)', padding: 14, border: '1px solid var(--pine)' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                      <div className="field" style={{ minWidth: 200 }}>
                        <label>Novo mês de referência da fatura</label>
                        <input
                          type="month"
                          className="input"
                          value={novoMesRef}
                          onChange={(e) => setNovoMesRef(e.target.value)}
                          required
                        />
                      </div>
                      <button type="submit" className="btn btn-pine" disabled={executando}>
                        {executando ? 'Salvando...' : 'Salvar novo mês'}
                      </button>
                      <button type="button" className="btn" onClick={() => setPainelAcao('nenhum')}>
                        Cancelar
                      </button>
                    </div>
                  </form>
                )}

                {/* Ação 3: Excluir fatura inteira */}
                {painelAcao === 'excluir_tudo' && (
                  <div
                    className="banner erro"
                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}
                  >
                    <div>
                      <strong>Tem certeza que deseja excluir toda a fatura de {formatarMesAnoBR(detalhes.fatura.mesReferencia)}?</strong>{' '}
                      Isso removerá os {detalhes.itens.length} lançamento(s) desta fatura.
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                      <input
                        type="checkbox"
                        checked={excluirParcelasFuturas}
                        onChange={(e) => setExcluirParcelasFuturas(e.target.checked)}
                      />
                      Excluir também as parcelas futuras projetadas a partir das compras desta fatura
                    </label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="btn btn-sm" onClick={() => setPainelAcao('nenhum')}>
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={executando}
                        onClick={() => void executarExcluirFaturaInteira()}
                      >
                        {executando ? 'Excluindo...' : 'Sim, excluir fatura inteira'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Lista de todos os itens da fatura com edição, categoria rápida e exclusão */}
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--muted)', marginBottom: 8 }}>
                    Lançamentos desta fatura ({detalhes.itens.length}) — edite descrição/valor/data no lápis, troque a categoria ou exclua itens individuais:
                  </div>
                  {detalhes.itens.length === 0 ? (
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                      Nenhum lançamento nesta fatura.
                    </div>
                  ) : (
                    <div className="lanc-lista">
                      {detalhes.itens.map((item) => (
                        <ItemLancamento
                          key={item.id}
                          item={item}
                          categorias={categorias}
                          permitirTrocaCategoria
                          onTrocarCategoria={trocarCategoriaItem}
                          onEditar={onEditarLancamento}
                          onExcluir={onExcluirLancamento}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

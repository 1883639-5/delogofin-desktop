import React, { useState } from 'react';
import { BottomSheet } from '@/componentes/BottomSheet';
import {
  formatarBRLVisivel,
  formatarCentavosInput,
  formatarDiaMes,
  parseCentavos,
} from '@/dominio/formatacao';
import type { DividaMobile, MetaMobile, ResumoMobile } from '@/tipos/sync';

interface MetasTabProps {
  resumo: ResumoMobile;
  ocultarValores: boolean;
  onAportarMeta: (metaId: string, nomeMeta: string, valor: number, contaId: string) => void;
  onPagarParcelaDivida: (
    dividaId: string,
    nomeDivida: string,
    valor: number,
    contaId: string
  ) => void;
}

const CIRCUNFERENCIA = 188.5;

export const MetasTab: React.FC<MetasTabProps> = ({
  resumo,
  ocultarValores,
  onAportarMeta,
  onPagarParcelaDivida,
}) => {
  const brl = (v: number) => formatarBRLVisivel(v, ocultarValores);
  const [visao, setVisao] = useState<'metas' | 'dividas'>('metas');
  const [metaSheet, setMetaSheet] = useState<MetaMobile | null>(null);
  const [dividaSheet, setDividaSheet] = useState<DividaMobile | null>(null);
  const [valorInput, setValorInput] = useState('250,00');
  const [contaId, setContaId] = useState<string>(resumo.contas[0]?.id ?? '');

  const { metas, dividas, contas } = resumo;

  const totalAtualMetas = metas.reduce((acc, m) => acc + m.valorAtual, 0);
  const totalAlvoMetas = metas.reduce((acc, m) => acc + m.valorAlvo, 0);
  const pctGlobalMetas =
    totalAlvoMetas > 0
      ? Math.min(100, Math.round((totalAtualMetas / totalAlvoMetas) * 100))
      : 0;
  const offsetMetas = CIRCUNFERENCIA - (CIRCUNFERENCIA * pctGlobalMetas) / 100;

  const dividasAtivas = dividas.filter((d) => d.ativa || d.saldo > 0);
  const totalSaldoDividas = dividasAtivas.reduce((acc, d) => acc + d.saldo, 0);
  const totalPagasDividas = dividas.reduce((acc, d) => acc + d.parcelasPagas, 0);
  const totalParcelasDividas = dividas.reduce((acc, d) => acc + d.totalParcelas, 0);
  const pctQuitacao =
    totalParcelasDividas > 0
      ? Math.min(100, Math.round((totalPagasDividas / totalParcelasDividas) * 100))
      : 100;
  const offsetDividas = CIRCUNFERENCIA - (CIRCUNFERENCIA * pctQuitacao) / 100;

  const abrirSheetAporte = (meta: MetaMobile) => {
    const sugerido = meta.aporteMensalSugerido ?? 25000;
    setValorInput(formatarCentavosInput(sugerido));
    setContaId(contas[0]?.id ?? '');
    setMetaSheet(meta);
  };

  const abrirSheetParcela = (divida: DividaMobile) => {
    setValorInput(formatarCentavosInput(divida.valorParcela));
    setContaId(contas[0]?.id ?? '');
    setDividaSheet(divida);
  };

  const confirmarAporte = (e: React.FormEvent) => {
    e.preventDefault();
    if (!metaSheet) return;
    const centavos = parseCentavos(valorInput);
    if (centavos <= 0 || !contaId) return;
    onAportarMeta(metaSheet.id, metaSheet.nome, centavos, contaId);
    setMetaSheet(null);
  };

  const confirmarParcela = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dividaSheet) return;
    const centavos = parseCentavos(valorInput);
    if (centavos <= 0 || !contaId) return;
    onPagarParcelaDivida(dividaSheet.id, dividaSheet.nome, centavos, contaId);
    setDividaSheet(null);
  };

  return (
    <div className="tab-fade">
      {/* Segmento Metas / Dívidas */}
      <div className="segment">
        <button
          type="button"
          className={`seg-btn ${visao === 'metas' ? 'active' : ''}`}
          onClick={() => setVisao('metas')}
        >
          Metas ({metas.length})
        </button>
        <button
          type="button"
          className={`seg-btn ${visao === 'dividas' ? 'active' : ''}`}
          onClick={() => setVisao('dividas')}
        >
          Dívidas ({dividasAtivas.length})
        </button>
      </div>

      {visao === 'metas' ? (
        <>
          <section className="hero-ring-card">
            <div className="ring-wrap">
              <svg width="74" height="74" viewBox="0 0 74 74">
                <circle
                  cx="37"
                  cy="37"
                  r="30"
                  fill="none"
                  stroke="rgba(255,255,255,0.18)"
                  strokeWidth="7"
                />
                <circle
                  cx="37"
                  cy="37"
                  r="30"
                  fill="none"
                  stroke="var(--ring-stroke)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={CIRCUNFERENCIA}
                  strokeDashoffset={offsetMetas}
                />
              </svg>
              <div className="ring-pct num">{pctGlobalMetas}%</div>
            </div>
            <div className="hero-meta-info">
              <small>Total acumulado nas metas</small>
              <strong className="num">{brl(totalAtualMetas)}</strong>
              <span>Objetivo global: {brl(totalAlvoMetas)}</span>
            </div>
          </section>

          {metas.length === 0 ? (
            <div className="empty-card">Nenhuma meta cadastrada no Desktop ainda.</div>
          ) : (
            metas.map((meta) => {
              const pct =
                meta.valorAlvo > 0
                  ? Math.min(100, Math.round((meta.valorAtual / meta.valorAlvo) * 100))
                  : 0;
              return (
                <article key={meta.id} className="goal-card">
                  <div className="goal-top">
                    <div className="goal-title">
                      <div className="goal-icon">{meta.icone ?? '🎯'}</div>
                      <div>
                        <strong>{meta.nome}</strong>
                        <small>
                          {meta.aporteMensalSugerido
                            ? `Meta mensal: ${brl(meta.aporteMensalSugerido)} · `
                            : ''}
                          {pct}% concluído
                        </small>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="mini-action"
                      onClick={() => abrirSheetAporte(meta)}
                    >
                      + Aportar
                    </button>
                  </div>

                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>

                  <div className="goal-foot">
                    <span>
                      Acumulado: <strong className="num">{brl(meta.valorAtual)}</strong>
                    </span>
                    <span className="num">Alvo: {brl(meta.valorAlvo)}</span>
                  </div>
                </article>
              );
            })
          )}
        </>
      ) : (
        <>
          <section className="hero-ring-card">
            <div className="ring-wrap">
              <svg width="74" height="74" viewBox="0 0 74 74">
                <circle
                  cx="37"
                  cy="37"
                  r="30"
                  fill="none"
                  stroke="rgba(255,255,255,0.18)"
                  strokeWidth="7"
                />
                <circle
                  cx="37"
                  cy="37"
                  r="30"
                  fill="none"
                  stroke="var(--warn)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={CIRCUNFERENCIA}
                  strokeDashoffset={offsetDividas}
                />
              </svg>
              <div className="ring-pct num">{pctQuitacao}%</div>
            </div>
            <div className="hero-meta-info">
              <small>Saldo devedor restante</small>
              <strong className="num">{brl(totalSaldoDividas)}</strong>
              <span>Progresso de quitação geral</span>
            </div>
          </section>

          {dividasAtivas.length === 0 ? (
            <div className="empty-card">Nenhuma dívida ativa no momento.</div>
          ) : (
            dividasAtivas.map((divida) => {
              const pct =
                divida.totalParcelas > 0
                  ? Math.min(100, Math.round((divida.parcelasPagas / divida.totalParcelas) * 100))
                  : 0;
              return (
                <article key={divida.id} className="goal-card">
                  <div className="goal-top">
                    <div className="goal-title">
                      <div className="goal-icon debt">{divida.icone ?? '📉'}</div>
                      <div>
                        <strong>{divida.nome}</strong>
                        <small>
                          {divida.parcelasPagas}/{divida.totalParcelas} pagas
                          {divida.proximoVencimento
                            ? ` · Próx: ${formatarDiaMes(divida.proximoVencimento)}`
                            : ''}
                        </small>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="mini-action"
                      onClick={() => abrirSheetParcela(divida)}
                    >
                      Pagar parcela
                    </button>
                  </div>

                  <div className="progress-track">
                    <div className="progress-fill debt" style={{ width: `${pct}%` }} />
                  </div>

                  <div className="goal-foot">
                    <span>
                      Falta: <strong className="num">{brl(divida.saldo)}</strong>
                    </span>
                    <span className="num">Parcela: {brl(divida.valorParcela)}</span>
                  </div>
                </article>
              );
            })
          )}
        </>
      )}

      {/* Sheet Aportar Meta */}
      <BottomSheet aberto={metaSheet !== null} onFechar={() => setMetaSheet(null)}>
        {metaSheet && (
          <form onSubmit={confirmarAporte}>
            <h3>Aportar em {metaSheet.nome}</h3>
            <p className="sheet-sub">
              O aporte entra na fila do Google Drive e atualiza seu progresso no Desktop.
            </p>
            <div className="field">
              <label htmlFor="aporte-valor">Valor do aporte (R$)</label>
              <input
                id="aporte-valor"
                type="text"
                inputMode="decimal"
                value={valorInput}
                onChange={(e) => setValorInput(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="aporte-conta">Conta de origem</label>
              <select
                id="aporte-conta"
                value={contaId}
                onChange={(e) => setContaId(e.target.value)}
              >
                {contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome} ({brl(c.saldoConfirmado)})
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn-primary">
              Confirmar aporte
            </button>
          </form>
        )}
      </BottomSheet>

      {/* Sheet Pagar Parcela Dívida */}
      <BottomSheet aberto={dividaSheet !== null} onFechar={() => setDividaSheet(null)}>
        {dividaSheet && (
          <form onSubmit={confirmarParcela}>
            <h3>Pagar parcela — {dividaSheet.nome}</h3>
            <p className="sheet-sub">
              Parcela {dividaSheet.parcelasPagas + 1}/{dividaSheet.totalParcelas} · Saldo atual{' '}
              {brl(dividaSheet.saldo)}
            </p>
            <div className="field">
              <label htmlFor="parcela-valor">Valor pago (R$)</label>
              <input
                id="parcela-valor"
                type="text"
                inputMode="decimal"
                value={valorInput}
                onChange={(e) => setValorInput(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="parcela-conta">Conta pagadora</label>
              <select
                id="parcela-conta"
                value={contaId}
                onChange={(e) => setContaId(e.target.value)}
              >
                {contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome} ({brl(c.saldoConfirmado)})
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn-primary">
              Registrar pagamento
            </button>
          </form>
        )}
      </BottomSheet>
    </div>
  );
};

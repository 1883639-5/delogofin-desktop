import React from 'react';
import {
  formatarBRLCompactoVisivel,
  formatarBRLVisivel,
  formatarDiaMes,
  obterCorBanco,
  obterSiglaBanco,
} from '@/dominio/formatacao';
import type { AbaMobile, LancamentoMobile, ResumoMobile } from '@/tipos/sync';

interface InicioTabProps {
  resumo: ResumoMobile;
  ocultarValores: boolean;
  onConfirmarLancamento: (lancamentoId: string, titulo?: string) => void;
  onIrParaAba: (aba: AbaMobile) => void;
}

function tipoClasseLancamento(l: LancamentoMobile): 'd' | 'r' | 'c' | 't' {
  if (l.tipo === 'receita' || l.tipo === 'estorno') return 'r';
  if (l.tipo === 'transferencia') return 't';
  if (l.cartaoId) return 'c';
  return 'd';
}

export const InicioTab: React.FC<InicioTabProps> = ({
  resumo,
  ocultarValores,
  onConfirmarLancamento,
  onIrParaAba,
}) => {
  const brl = (v: number) => formatarBRLVisivel(v, ocultarValores);
  const brlCompacto = (v: number) => formatarBRLCompactoVisivel(v, ocultarValores);
  const { termometro, contas, cartoes, alertas, lancamentos } = resumo;
  const pctTotal =
    termometro.renda > 0
      ? Math.round((termometro.comprometido / termometro.renda) * 100)
      : 0;

  const classeTerm =
    termometro.noVermelho || pctTotal > 100
      ? 'estouro'
      : pctTotal >= 85
        ? 'alerta'
        : 'ok';

  const larguraSeg = (pct: number) => `${Math.min(100, Math.max(0, pct))}%`;
  const recentes = lancamentos.slice(0, 4);

  return (
    <div className="tab-fade">
      {/* Hero Saldo Disponível */}
      <section className="hero-mobile">
        <div className="hero-grid" />
        <div className="hero-inner">
          <div className="hero-top-row">
            <span className="hero-label">Saldo Contas + Carteira</span>
            <span className="hero-badge">
              {contas.length} {contas.length === 1 ? 'conta' : 'contas'}
            </span>
          </div>
          <div className="hero-valor num">{brl(resumo.saldoDisponivel)}</div>
          <div className="hero-foot">
            <span>Sobra prevista no mês</span>
            <strong className="num">
              {!ocultarValores && termometro.sobra >= 0 ? '+' : ''}
              {brl(termometro.sobra)}
            </strong>
          </div>
        </div>
      </section>

      {/* Termômetro Compacto */}
      <section className="m-card">
        <div className="term-head">
          <strong>Termômetro do mês</strong>
          <span className={`term-pill ${classeTerm}`}>
            {termometro.semRenda ? 'Sem renda lançada' : `${pctTotal}% usado`}
          </span>
        </div>

        <div className="term-bar" aria-label="Distribuição do orçamento do mês">
          <div
            className="term-seg"
            style={{ width: larguraSeg(termometro.percentuais.fixas), background: 'var(--slate-bar)' }}
            title="Fixas"
          />
          <div
            className="term-seg"
            style={{ width: larguraSeg(termometro.percentuais.faturas), background: 'var(--warn)' }}
            title="Faturas"
          />
          <div
            className="term-seg"
            style={{ width: larguraSeg(termometro.percentuais.variaveis), background: 'var(--accent)' }}
            title="Variáveis"
          />
        </div>

        <div className="term-grid">
          <div>
            <small>Entradas</small>
            <strong className="num">{brlCompacto(termometro.renda)}</strong>
          </div>
          <div>
            <small>Faturas</small>
            <strong className="num">{brlCompacto(termometro.faturas)}</strong>
          </div>
          <div>
            <small>Fixas+Var</small>
            <strong className="num">
              {brlCompacto(termometro.fixas + termometro.variaveis)}
            </strong>
          </div>
        </div>
      </section>

      {/* Alertas com Pagar Agora 1-Toque */}
      {alertas.length > 0 && (
        <div className="event-list">
          {alertas.slice(0, 3).map((alerta) => {
            const labelPrazo =
              alerta.diasParaVencer < 0
                ? 'Vencido'
                : alerta.diasParaVencer === 0
                  ? 'Vence hoje'
                  : alerta.diasParaVencer === 1
                    ? 'Vence amanhã'
                    : `Vence ${formatarDiaMes(alerta.dataVencimento)}`;
            const textoBotao =
              alerta.tipo === 'receita_prevista' ? 'Recebido' : 'Pagar agora';

            return (
              <div
                key={alerta.id}
                className={`alerta-card ${alerta.urgencia === 'vencido' ? 'vencido' : ''}`}
              >
                <div className="alerta-info">
                  <strong>{alerta.titulo}</strong>
                  <small>
                    {labelPrazo} · {brl(alerta.valor)}
                  </small>
                </div>
                <button
                  type="button"
                  className="mini-action"
                  onClick={() => onConfirmarLancamento(alerta.referenciaId, alerta.titulo)}
                >
                  {textoBotao}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Carrossel Contas & Cartões */}
      <div className="section-head">
        <h2>Contas &amp; Cartões</h2>
        <span>{contas.length + cartoes.length} ativos</span>
      </div>

      <div className="accounts-row">
        {contas.map((conta) => (
          <div key={conta.id} className="acc-chip">
            <div className="acc-chip-top">
              <span
                className="bank-badge"
                style={{ background: obterCorBanco(conta.banco) }}
              >
                {obterSiglaBanco(conta.banco, conta.nome)}
              </span>
              <span className="acc-type">
                {conta.tipo === 'carteira'
                  ? 'Espécie'
                  : conta.tipo === 'poupanca'
                    ? 'Reserva'
                    : 'Corrente'}
              </span>
            </div>
            <div className="acc-name">{conta.nome}</div>
            <div className="acc-val num">{brl(conta.saldoConfirmado)}</div>
          </div>
        ))}

        {cartoes.map((cartao) => (
          <div key={cartao.id} className="acc-chip">
            <div className="acc-chip-top">
              <span
                className="bank-badge"
                style={{ background: obterCorBanco(cartao.banco) }}
              >
                {obterSiglaBanco(cartao.banco, cartao.nome)}
              </span>
              <span className="acc-type" style={{ color: 'var(--card-color)' }}>
                Fatura
              </span>
            </div>
            <div className="acc-name">{cartao.nome}</div>
            <div className="acc-val num" style={{ color: 'var(--card-color)' }}>
              {brl(cartao.faturaAtualValor)}
            </div>
            <div className="card-limit-bar">
              <div
                className="card-limit-fill"
                style={{ width: `${Math.min(100, cartao.percentualUsado)}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Últimos Lançamentos */}
      <div className="section-head">
        <h2>Recentes</h2>
        <button type="button" onClick={() => onIrParaAba('extrato')}>
          Ver todos &rsaquo;
        </button>
      </div>

      <div className="event-list">
        {recentes.map((lanc) => {
          const cls = tipoClasseLancamento(lanc);
          const icone = cls === 'r' ? '↓' : cls === 'c' ? '💳' : cls === 't' ? '⇄' : '↑';
          const sinal = cls === 'r' ? '+' : cls === 't' ? '' : '-';
          return (
            <div key={lanc.id} className="event-item">
              <div className="ev-left">
                <div className={`ev-badge ${cls}`}>{icone}</div>
                <div className="ev-info">
                  <strong>
                    {lanc.descricao}
                    {lanc.pendenteSync && <span className="sync-tag">Na fila</span>}
                  </strong>
                  <small>
                    {formatarDiaMes(lanc.data)} ·{' '}
                    {lanc.cartaoNome ?? lanc.contaNome ?? 'Sem conta'}
                  </small>
                </div>
              </div>
              <div className="ev-right">
                <span className={`ev-val num ${cls}`}>
                  {ocultarValores ? '' : sinal}
                  {brl(lanc.valor)}
                </span>
                <span
                  className={`status-tag ${lanc.status === 'previsto' ? 'previsto' : ''}`}
                >
                  {lanc.status === 'confirmado' ? 'Confirmado' : 'Previsto'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

import { useState } from 'react';
import type { Categoria, LancamentoEnriquecido, ResumoInicio } from '@/compartilhado/tipos';
import { formatarDataBR, formatarMesCurtoBR } from '@/dominio/datas';
import { formatarMoeda } from '@/dominio/dinheiro';
import { SeletorMes } from '@/renderer/componentes/SeletorMes';
import { Termometro } from '@/renderer/componentes/Termometro';
import { ItemLancamento } from '@/renderer/componentes/ItemLancamento';
import { MoedaAnimada } from '@/renderer/componentes/AnimacoesVisuais';
import {
  BadgeBandeira,
  IconBell,
  IconCheck,
  LogoBanco,
  nomeBanco,
} from '@/renderer/componentes/Icones';

interface InicioPageProps {
  resumo: ResumoInicio;
  categorias: Categoria[];
  mesReferencia: string;
  onMudarMes: (mes: string) => void;
  onLancarRenda: () => void;
  onIrContas: () => void;
  onIrExtrato: () => void;
  onIrDividas?: () => void;
  onConfirmarLancamento: (itemOuId: LancamentoEnriquecido | string) => void;
  onEditarLancamento: (item: LancamentoEnriquecido) => void;
  onExcluirLancamento: (item: LancamentoEnriquecido) => void;
  onAbrirPagarFatura: (cartaoId: string) => void;
}

function formatarFraseAviso(av: NonNullable<ResumoInicio['avisosVencimento']>[number]): string {
  const ehReceita = av.tipo === 'receita_prevista';
  if (av.diasParaVencer < 0) {
    const dias = Math.abs(av.diasParaVencer);
    return ehReceita
      ? `Recebimento pendente há ${dias} ${dias === 1 ? 'dia' : 'dias'}: ${av.titulo}`
      : `Venceu há ${dias} ${dias === 1 ? 'dia' : 'dias'}: ${av.titulo}`;
  }
  if (av.diasParaVencer === 0) {
    return ehReceita
      ? `Previsto para receber hoje: ${av.titulo}`
      : `Hoje vence: ${av.titulo}`;
  }
  if (av.diasParaVencer === 1) {
    return ehReceita
      ? `Amanhã entra previsto: ${av.titulo}`
      : `Amanhã vence: ${av.titulo}`;
  }
  return ehReceita
    ? `A receber em ${av.diasParaVencer} dias (${formatarDataBR(av.dataVencimento)}): ${av.titulo}`
    : `Vence em ${av.diasParaVencer} dias (${formatarDataBR(av.dataVencimento)}): ${av.titulo}`;
}

export function InicioPage({
  resumo,
  categorias,
  mesReferencia,
  onMudarMes,
  onLancarRenda,
  onIrContas,
  onIrExtrato,
  onIrDividas,
  onConfirmarLancamento,
  onEditarLancamento,
  onExcluirLancamento,
  onAbrirPagarFatura,
}: InicioPageProps) {
  const [expandirNotificacoes, setExpandirNotificacoes] = useState(false);

  const saldoTotalContas = resumo.contas.reduce(
    (acc, c) => acc + c.saldo.saldoConfirmado,
    0
  );

  const avisos = resumo.avisosVencimento ?? [];
  const limitesAlerta = (resumo.limitesMes ?? []).filter((l) => l.status !== 'ok');
  const totalNotificacoes = avisos.length + limitesAlerta.length;
  const avisosVisiveis = expandirNotificacoes ? avisos : avisos.slice(0, 4);

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Olá, {resumo.config.nome}</h1>
          <div className="page-subtitle">
            Hoje é {formatarDataBR(resumo.hoje)} · Veja em segundos como fecha o mês
          </div>
        </div>
        <div className="header-actions">
          <SeletorMes mesReferencia={mesReferencia} onMudarMes={onMudarMes} />
        </div>
      </header>

      <div className="bento-hero-row" aria-label="Destaques rápidos do patrimônio e mês">
        <div className="hero-accent-card">
          <div className="hero-grid-pattern" />
          <div className="hero-shimmer-sq" style={{ right: 52, top: 26, animationDelay: '0.2s' }} />
          <div className="hero-shimmer-sq" style={{ right: 26, top: 52, animationDelay: '1.5s' }} />
          <div className="hero-card-body">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', opacity: 0.9 }}>
                Saldo Total Confirmado
              </span>
              <span className="hero-pill-white">
                {resumo.contas.length} {resumo.contas.length === 1 ? 'conta' : 'contas'}
              </span>
            </div>
            <div
              className="num"
              style={{ fontSize: 32, fontWeight: 800, marginTop: 10, lineHeight: 1.08 }}
            >
              <MoedaAnimada centavos={saldoTotalContas} />
            </div>
            <div style={{ fontSize: 12, opacity: 0.88, marginTop: 6 }}>
              Contas bancárias + dinheiro físico na Carteira
            </div>
          </div>
          <button type="button" className="hero-card-footer" onClick={onIrContas}>
            <span>Gerenciar contas e carteira</span>
            <span>→</span>
          </button>
        </div>

        <div className="bento-kpi-card">
          <div className="bento-kpi-body">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="metrica-rotulo">Entradas do mês</span>
              <span className="tag essencial">{formatarMesCurtoBR(mesReferencia)}</span>
            </div>
            <div className="num" style={{ fontSize: 28, fontWeight: 800, marginTop: 10, color: 'var(--pine)' }}>
              <MoedaAnimada centavos={resumo.termometro.renda} />
            </div>
            <div className="conta-meta" style={{ marginTop: 6 }}>
              Salário líquido e receitas previstas/confirmadas
            </div>
          </div>
          <button type="button" className="bento-kpi-footer" onClick={onLancarRenda}>
            <span>+ Lançar nova receita</span>
            <span>→</span>
          </button>
        </div>

        <div className="bento-kpi-card">
          <div className="bento-kpi-body">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="metrica-rotulo">Comprometido no mês</span>
              <span className={`tag ${resumo.termometro.noVermelho ? 'superfluo' : 'ajustavel'}`}>
                {resumo.termometro.semRenda
                  ? '—'
                  : `${Math.round((resumo.termometro.comprometido / Math.max(1, resumo.termometro.renda)) * 100)}%`}
              </span>
            </div>
            <div className="num" style={{ fontSize: 28, fontWeight: 800, marginTop: 10 }}>
              <MoedaAnimada centavos={resumo.termometro.comprometido} />
            </div>
            <div className="conta-meta" style={{ marginTop: 6 }}>
              Fixas + faturas de cartão + gastos variáveis
            </div>
          </div>
          <button type="button" className="bento-kpi-footer" onClick={onIrExtrato}>
            <span>Ver extrato detalhado</span>
            <span>→</span>
          </button>
        </div>
      </div>

      <Termometro termometro={resumo.termometro} onLancarRenda={onLancarRenda} />

      {totalNotificacoes > 0 && (
        <section
          className="card"
          style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}
          aria-label="Central de notificações e vencimentos"
        >
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  background: 'var(--surface-2)',
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--pine)',
                }}
              >
                <IconBell size={16} />
              </span>
              <div>
                <h2 className="card-title" style={{ fontSize: 15 }}>
                  Central de notificações e vencimentos
                </h2>
                <div className="card-subtitle">
                  Alertas de contas previstas, faturas de cartão, receitas e limites do mês
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                className={`tag ${
                  avisos.some((a) => a.urgencia === 'vencido' || a.urgencia === 'hoje')
                    ? 'superfluo'
                    : 'ajustavel'
                }`}
              >
                {totalNotificacoes} {totalNotificacoes === 1 ? 'alerta' : 'alertas'}
              </span>
              {avisos.length > 4 && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setExpandirNotificacoes((v) => !v)}
                >
                  {expandirNotificacoes ? 'Recolher' : `Ver todos (${avisos.length})`}
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {avisosVisiveis.map((av) => {
              const ehReceita = av.tipo === 'receita_prevista';
              const classeBanner = ehReceita
                ? 'info'
                : av.urgencia === 'vencido'
                  ? 'erro'
                  : 'alerta';
              return (
                <div
                  key={av.id}
                  className={`banner ${classeBanner}`}
                  style={{ padding: '9px 14px', fontSize: 13 }}
                >
                  <div>
                    <strong>{formatarFraseAviso(av)}</strong>
                    <div style={{ fontSize: 11.5, opacity: 0.85, marginTop: 1 }}>
                      Data prevista: {formatarDataBR(av.dataVencimento)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong className="num">
                      {ehReceita ? '+' : ''}
                      {formatarMoeda(av.valor)}
                    </strong>
                    {av.tipo === 'fatura' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-pine"
                        onClick={() => onAbrirPagarFatura(av.referenciaId)}
                      >
                        Pagar fatura
                      </button>
                    )}
                    {av.tipo === 'conta_prevista' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-pine"
                        onClick={() => onConfirmarLancamento(av.referenciaId)}
                      >
                        <IconCheck size={13} /> Pagar agora
                      </button>
                    )}
                    {av.tipo === 'receita_prevista' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-pine"
                        onClick={() => onConfirmarLancamento(av.referenciaId)}
                      >
                        <IconCheck size={13} /> Recebido
                      </button>
                    )}
                    {av.tipo === 'divida' && onIrDividas && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={onIrDividas}
                      >
                        Ver dívida
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {limitesAlerta.map((lim) => (
              <div
                key={`lim-${lim.categoriaId}`}
                className={`banner ${lim.status === 'estourado' ? 'erro' : 'alerta'}`}
                style={{ padding: '8px 14px', fontSize: 13 }}
              >
                <div>
                  <strong>
                    {lim.status === 'estourado'
                      ? `Limite estourado em ${lim.nome}`
                      : `Atenção ao teto de ${lim.nome}`}
                  </strong>{' '}
                  · {lim.percentualUsado}% usado ({formatarMoeda(lim.gastoAtual)} de{' '}
                  {formatarMoeda(lim.limiteMensal)})
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid-inicio">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Lançamentos do mês</h2>
              <div className="card-subtitle">Mais recentes em {formatarMesCurtoBR(mesReferencia)}</div>
            </div>
            <button type="button" className="btn btn-sm" onClick={onIrExtrato}>
              Ver extrato completo
            </button>
          </div>

          {resumo.ultimosLancamentos.length === 0 ? (
            <div className="empty-state">
              <h3>Nenhum lançamento neste mês</h3>
              <p style={{ margin: 0 }}>
                Use o botão <strong>+ Novo lançamento</strong> (ou <code>Ctrl+N</code>) para começar.
              </p>
            </div>
          ) : (
            <div className="lanc-lista">
              {resumo.ultimosLancamentos.map((item) => (
                <ItemLancamento
                  key={item.id}
                  item={item}
                  categorias={categorias}
                  onConfirmar={onConfirmarLancamento}
                  onEditar={onEditarLancamento}
                  onExcluir={onExcluirLancamento}
                />
              ))}
            </div>
          )}
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Contas</h2>
                <div className="card-subtitle">
                  Total confirmado:{' '}
                  <strong className="num">{formatarMoeda(saldoTotalContas)}</strong>
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={onIrContas}>
                Gerenciar
              </button>
            </div>

            {resumo.contas.length === 0 ? (
              <div className="empty-state">
                <h3>Nenhuma conta cadastrada</h3>
                <button type="button" className="btn btn-primary btn-sm" onClick={onIrContas}>
                  Cadastrar primeira conta
                </button>
              </div>
            ) : (
              <div className={resumo.contas.length >= 2 ? 'wallet-grid-2x2' : ''} style={resumo.contas.length < 2 ? { display: 'flex', flexDirection: 'column', gap: 8 } : undefined}>
                {resumo.contas.map((c) => {
                  const baseMax = Math.max(Math.abs(saldoTotalContas), Math.abs(c.saldo.saldoConfirmado), 100);
                  const pctPeso = Math.min(
                    100,
                    Math.max(12, Math.round((Math.max(0, c.saldo.saldoConfirmado) / baseMax) * 100))
                  );
                  return (
                    <div key={c.id} className="wallet-mini-card">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <LogoBanco banco={c.banco} size={28} />
                        <span className={`tag ${c.saldo.saldoConfirmado < 0 ? 'superfluo' : 'essencial'}`} style={{ fontSize: 10.5 }}>
                          {c.tipo === 'carteira'
                            ? 'Espécie'
                            : c.tipo === 'corrente'
                              ? 'Corrente'
                              : 'Poupança'}
                        </span>
                      </div>
                      <div>
                        <div className="conta-nome" title={c.nome}>{c.nome}</div>
                        <div className="conta-meta">
                          {c.tipo === 'carteira' ? 'Dinheiro físico' : nomeBanco(c.banco)}
                        </div>
                      </div>
                      <div
                        className={`conta-saldo ${
                          c.saldo.saldoConfirmado < 0 ? 'negativo' : ''
                        }`}
                        style={{ textAlign: 'left', fontSize: 17 }}
                      >
                        <MoedaAnimada centavos={c.saldo.saldoConfirmado} />
                      </div>
                      <div className="limite-bar" style={{ height: 5 }}>
                        <div
                          className={`limite-bar-fill ${c.saldo.saldoConfirmado < 0 ? 'critico' : ''}`}
                          style={{ width: `${pctPeso}%` }}
                        />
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
                <h2 className="card-title">Cartões de crédito</h2>
                <div className="card-subtitle">Limite real (incluindo parcelas futuras)</div>
              </div>
              <button type="button" className="btn btn-sm" onClick={onIrContas}>
                Ver faturas
              </button>
            </div>

            {resumo.cartoes.length === 0 ? (
              <div className="empty-state">
                <h3>Nenhum cartão cadastrado</h3>
                <button type="button" className="btn btn-primary btn-sm" onClick={onIrContas}>
                  Cadastrar cartão
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {resumo.cartoes.map((cc) => {
                  const pct = Math.min(100, cc.limiteCalculado.percentualUsado);
                  const classeBarra = pct >= 90 ? 'critico' : pct >= 70 ? 'alerta' : '';

                  return (
                    <div key={cc.id} className="cartao-box">
                      <div className="cartao-topo">
                        <div className="cartao-id">
                          <LogoBanco banco={cc.banco} size={30} />
                          <div>
                            <div className="conta-nome">{cc.nome}</div>
                            <div className="conta-meta">
                              Fecha dia {cc.diaFechamento} · Vence dia {cc.diaVencimento}
                            </div>
                          </div>
                        </div>
                        <BadgeBandeira bandeira={cc.bandeira} />
                      </div>

                      <div>
                        <div className="limite-bar">
                          <div
                            className={`limite-bar-fill ${classeBarra}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="limite-row" style={{ marginTop: 6 }}>
                          <span>Usado: {formatarMoeda(cc.limiteCalculado.comprometido)}</span>
                          <span>Disp.: {formatarMoeda(cc.limiteCalculado.disponivel)}</span>
                        </div>
                      </div>

                      {cc.faturaParaPagar && cc.faturaParaPagar.restante > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingTop: 6,
                            borderTop: '1px solid var(--line)',
                          }}
                        >
                          <div style={{ fontSize: 12.5 }}>
                            Fatura{' '}
                            <strong>{formatarMesCurtoBR(cc.faturaParaPagar.mesReferencia)}</strong>:{' '}
                            <span className="num">
                              {formatarMoeda(cc.faturaParaPagar.restante)}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm btn-pine"
                            onClick={() => onAbrirPagarFatura(cc.id)}
                          >
                            Pagar fatura
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

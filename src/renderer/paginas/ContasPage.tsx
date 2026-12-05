import { useState } from 'react';
import type { Cartao, Conta, ResumoInicio } from '@/compartilhado/tipos';
import { formatarDataBR, formatarMesCurtoBR } from '@/dominio/datas';
import { formatarMoeda } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import {
  BadgeBandeira,
  IconEdit,
  IconPlus,
  IconTransfer,
  IconTrash,
  LogoBanco,
  nomeBanco,
} from '@/renderer/componentes/Icones';
import {
  ModalCartao,
  ModalConta,
  ModalTransferir,
} from '@/renderer/componentes/ModaisContas';

interface ContasPageProps {
  resumo: ResumoInicio;
  onRecarregar: (mensagem?: string) => void;
  onErro: (mensagem: string) => void;
  onAbrirPagarFatura: (cartaoId: string) => void;
}

export function ContasPage({
  resumo,
  onRecarregar,
  onErro,
  onAbrirPagarFatura,
}: ContasPageProps) {
  const [modalConta, setModalConta] = useState<{ aberto: boolean; conta?: Conta }>({
    aberto: false,
  });
  const [modalCartao, setModalCartao] = useState<{ aberto: boolean; cartao?: Cartao }>({
    aberto: false,
  });
  const [modalTransferir, setModalTransferir] = useState(false);

  async function excluirConta(conta: Conta) {
    if (
      !window.confirm(
        `Deseja excluir a conta "${conta.nome}"? Os lançamentos simples dela serão removidos.`
      )
    ) {
      return;
    }
    try {
      await api.excluirConta(conta.id);
      onRecarregar('Conta excluída.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Não foi possível excluir a conta.');
    }
  }

  async function excluirCartao(cartao: Cartao) {
    if (
      !window.confirm(
        `Deseja excluir o cartão "${cartao.nome}"? Suas faturas e compras serão removidas.`
      )
    ) {
      return;
    }
    try {
      await api.excluirCartao(cartao.id);
      onRecarregar('Cartão excluído.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Não foi possível excluir o cartão.');
    }
  }

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Contas e cartões</h1>
          <div className="page-subtitle">
            Gerencie seus saldos, limites comprometidos, próximas faturas e transferências
          </div>
        </div>
        <div className="header-actions">
          {resumo.contas.length >= 2 && (
            <button type="button" className="btn" onClick={() => setModalTransferir(true)}>
              <IconTransfer /> Transferir
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => setModalConta({ aberto: true })}
          >
            <IconPlus size={14} /> Nova conta
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setModalCartao({ aberto: true })}
          >
            <IconPlus size={14} /> Novo cartão
          </button>
        </div>
      </header>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Contas bancárias</h2>
            <div className="card-subtitle">
              Corrija o saldo real sempre que conferir o app do banco
            </div>
          </div>
        </div>

        {resumo.contas.length === 0 ? (
          <div className="empty-state">
            <h3>Você ainda não cadastrou nenhuma conta</h3>
            <p style={{ margin: 0 }}>
              Cadastre Caixa, Banco do Brasil, Bradesco ou Mercado Pago para acompanhar seu saldo real.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setModalConta({ aberto: true })}
            >
              Cadastrar primeira conta
            </button>
          </div>
        ) : (
          <div className="grid-2">
            {resumo.contas.map((c) => (
              <div key={c.id} className="conta-item" style={{ alignItems: 'flex-start' }}>
                <LogoBanco banco={c.banco} size={38} />
                <div className="conta-info">
                  <div className="conta-nome">{c.nome}</div>
                  <div className="conta-meta">
                    {nomeBanco(c.banco)} · {c.tipo === 'corrente' ? 'Conta corrente' : 'Poupança'}
                  </div>
                  <div className="conta-meta" style={{ marginTop: 4 }}>
                    Saldo base em {formatarDataBR(c.dataSaldoInicial)}:{' '}
                    {formatarMoeda(c.saldoInicial)}
                  </div>
                  {c.saldo.previstosVencidosCount > 0 && (
                    <div className="conta-meta" style={{ color: 'var(--amber)', marginTop: 2 }}>
                      Com {c.saldo.previstosVencidosCount} previsto(s) até hoje:{' '}
                      {formatarMoeda(c.saldo.saldoComPrevistos)}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                  <div
                    className={`conta-saldo ${c.saldo.saldoConfirmado < 0 ? 'negativo' : ''}`}
                  >
                    {formatarMoeda(c.saldo.saldoConfirmado)}
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setModalConta({ aberto: true, conta: c })}
                    >
                      <IconEdit size={13} /> Corrigir saldo
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => excluirConta(c)}
                      title="Excluir conta"
                    >
                      <IconTrash />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Cartões de crédito e próximas faturas</h2>
            <div className="card-subtitle">
              A prévia das próximas faturas já considera todas as parcelas contratadas
            </div>
          </div>
        </div>

        {resumo.cartoes.length === 0 ? (
          <div className="empty-state">
            <h3>Nenhum cartão cadastrado</h3>
            <p style={{ margin: 0 }}>
              Cadastre seus cartões para ver o fechamento, o limite comprometido e as faturas futuras.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setModalCartao({ aberto: true })}
            >
              Cadastrar cartão
            </button>
          </div>
        ) : (
          <div className="grid-2">
            {resumo.cartoes.map((cc) => {
              const pct = Math.min(100, cc.limiteCalculado.percentualUsado);
              const classeBarra = pct >= 90 ? 'critico' : pct >= 70 ? 'alerta' : '';

              return (
                <div key={cc.id} className="cartao-box">
                  <div className="cartao-topo">
                    <div className="cartao-id">
                      <LogoBanco banco={cc.banco} size={36} />
                      <div>
                        <div className="conta-nome" style={{ fontSize: 15 }}>
                          {cc.nome}
                        </div>
                        <div className="conta-meta">
                          {nomeBanco(cc.banco)} · Fecha dia {cc.diaFechamento} · Vence dia{' '}
                          {cc.diaVencimento}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <BadgeBandeira bandeira={cc.bandeira} />
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => setModalCartao({ aberto: true, cartao: cc })}
                        title="Editar cartão"
                      >
                        <IconEdit />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => excluirCartao(cc)}
                        title="Excluir cartão"
                      >
                        <IconTrash />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="limite-bar">
                      <div
                        className={`limite-bar-fill ${classeBarra}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="limite-row" style={{ marginTop: 6 }}>
                      <span>
                        Comprometido: <strong>{formatarMoeda(cc.limiteCalculado.comprometido)}</strong>
                      </span>
                      <span>
                        Limite: <strong>{formatarMoeda(cc.limite)}</strong>
                      </span>
                    </div>
                  </div>

                  {cc.proximasFaturas.length > 0 && (
                    <div>
                      <div
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: 'var(--muted)',
                          marginBottom: 6,
                        }}
                      >
                        Próximas faturas
                      </div>
                      <div className="faturas-strip">
                        {cc.proximasFaturas.map((f) => (
                          <div key={f.id} className="fatura-mini">
                            <span className="fatura-mini-mes">
                              {formatarMesCurtoBR(f.mesReferencia)}
                            </span>
                            <span className="fatura-mini-val">
                              {formatarMoeda(f.totalLiquido)}
                            </span>
                            <span className={`fatura-mini-st ${f.status}`}>
                              {f.status === 'paga'
                                ? 'Paga'
                                : f.totalPago > 0
                                  ? `Falta ${formatarMoeda(f.restante)}`
                                  : f.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      paddingTop: 10,
                      marginTop: 'auto',
                      borderTop: '1px solid var(--line)',
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-sm btn-pine"
                      onClick={() => onAbrirPagarFatura(cc.id)}
                    >
                      Pagar fatura
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {modalConta.aberto && (
        <ModalConta
          conta={modalConta.conta}
          hoje={resumo.hoje}
          onFechar={() => setModalConta({ aberto: false })}
          onSalvo={(msg) => {
            setModalConta({ aberto: false });
            onRecarregar(msg);
          }}
        />
      )}

      {modalCartao.aberto && (
        <ModalCartao
          cartao={modalCartao.cartao}
          contas={resumo.contas}
          onFechar={() => setModalCartao({ aberto: false })}
          onSalvo={(msg) => {
            setModalCartao({ aberto: false });
            onRecarregar(msg);
          }}
        />
      )}

      {modalTransferir && (
        <ModalTransferir
          contas={resumo.contas}
          hoje={resumo.hoje}
          onFechar={() => setModalTransferir(false)}
          onTransferido={(msg) => {
            setModalTransferir(false);
            onRecarregar(msg);
          }}
        />
      )}
    </>
  );
}

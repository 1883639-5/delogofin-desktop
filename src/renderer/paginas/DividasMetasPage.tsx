import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Divida, MetaFinanceira, TipoDivida } from '@/compartilhado/tiposConsultor';
import { formatarDataBR } from '@/dominio/datas';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { simularEconomiaJurosAvalanche } from '@/dominio/dividas';
import { api } from '@/renderer/api';
import { IconClose, IconEdit, IconPlus, IconTrash } from '@/renderer/componentes/Icones';
import { AnelProgressoSvg, MoedaAnimada } from '@/renderer/componentes/AnimacoesVisuais';

interface DividasMetasPageProps {
  versaoRefresh: number;
  onAtualizado: (msg: string) => void;
  onErro: (msg: string) => void;
}

const TIPOS_DIVIDA: Array<{ id: TipoDivida; label: string }> = [
  { id: 'consignado', label: 'Consignado em folha' },
  { id: 'emprestimo', label: 'Empréstimo' },
  { id: 'financiamento', label: 'Financiamento' },
  { id: 'rotativo', label: 'Rotativo cartão' },
  { id: 'cheque_especial', label: 'Cheque especial' },
  { id: 'outro', label: 'Outra dívida' },
];

export function DividasMetasPage({
  versaoRefresh,
  onAtualizado,
  onErro,
}: DividasMetasPageProps) {
  const [dividas, setDividas] = useState<Divida[]>([]);
  const [metas, setMetas] = useState<MetaFinanceira[]>([]);
  const [extraSimulacaoTexto, setExtraSimulacaoTexto] = useState('300,00');

  // Modais
  const [modalDivida, setModalDivida] = useState<{ aberto: boolean; divida?: Divida }>({
    aberto: false,
  });
  const [modalMeta, setModalMeta] = useState<{ aberto: boolean; meta?: MetaFinanceira }>({
    aberto: false,
  });
  const [modalAporte, setModalAporte] = useState<MetaFinanceira | null>(null);
  const [valorAporteTexto, setValorAporteTexto] = useState('200,00');
  const [salvandoAporte, setSalvandoAporte] = useState(false);

  const [modalAmortizar, setModalAmortizar] = useState<Divida | null>(null);
  const [valorAmortizarTexto, setValorAmortizarTexto] = useState('');
  const [salvandoAmortizacao, setSalvandoAmortizacao] = useState(false);

  // Campos modal dívida
  const [dNome, setDNome] = useState('');
  const [dTipo, setDTipo] = useState<TipoDivida>('emprestimo');
  const [dSaldo, setDSaldo] = useState('');
  const [dJuros, setDJuros] = useState('4,50');
  const [dMinimo, setDMinimo] = useState('');
  const [dVenc, setDVenc] = useState('10');

  // Campos modal meta
  const [mNome, setMNome] = useState('');
  const [mAlvo, setMAlvo] = useState('');
  const [mAtual, setMAtual] = useState('0,00');
  const [mPrazo, setMPrazo] = useState('');

  const carregar = useCallback(async () => {
    try {
      const [d, m] = await Promise.all([api.listarDividas(), api.listarMetas()]);
      setDividas(d);
      setMetas(m);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao carregar dívidas e metas.');
    }
  }, [onErro]);

  useEffect(() => {
    void carregar();
  }, [carregar, versaoRefresh]);

  const totalDividas = useMemo(
    () => dividas.reduce((acc, d) => acc + d.saldo, 0),
    [dividas]
  );
  const totalJurosMes = useMemo(
    () => dividas.reduce((acc, d) => acc + d.jurosMensaisEstimados, 0),
    [dividas]
  );
  const totalMinimos = useMemo(
    () => dividas.reduce((acc, d) => acc + d.pagamentoMinimo, 0),
    [dividas]
  );

  const simulacao = useMemo(() => {
    const extra = parsearCentavos(extraSimulacaoTexto) ?? 0;
    return simularEconomiaJurosAvalanche(dividas, Math.max(0, extra));
  }, [dividas, extraSimulacaoTexto]);

  function abrirNovaDivida(d?: Divida) {
    setDNome(d?.nome ?? '');
    setDTipo(d?.tipo ?? 'emprestimo');
    setDSaldo(d ? formatarMoedaSemSimbolo(d.saldo) : '');
    setDJuros(d ? (d.jurosMensalBps / 100).toFixed(2).replace('.', ',') : '4,50');
    setDMinimo(d ? formatarMoedaSemSimbolo(d.pagamentoMinimo) : '0,00');
    setDVenc(d?.diaVencimento ? String(d.diaVencimento) : '10');
    setModalDivida({ aberto: true, divida: d });
  }

  async function salvarDivida(e: React.FormEvent) {
    e.preventDefault();
    const saldo = parsearCentavos(dSaldo);
    const minimo = parsearCentavos(dMinimo) ?? 0;
    const jurosPct = Number.parseFloat(dJuros.replace(',', '.'));
    if (!saldo || saldo <= 0) {
      onErro('Informe um saldo válido maior que zero.');
      return;
    }
    const jurosBps = Number.isFinite(jurosPct) && jurosPct >= 0 ? Math.round(jurosPct * 100) : 0;
    const diaVencimento = Number.parseInt(dVenc, 10);

    try {
      const payload = {
        nome: dNome,
        tipo: dTipo,
        saldo,
        jurosMensalBps: jurosBps,
        pagamentoMinimo: Math.max(0, minimo),
        diaVencimento: Number.isFinite(diaVencimento) && diaVencimento >= 1 && diaVencimento <= 31 ? diaVencimento : null,
      };
      if (modalDivida.divida) {
        await api.editarDivida({ id: modalDivida.divida.id, ...payload });
        onAtualizado('Dívida atualizada.');
      } else {
        await api.criarDivida(payload);
        onAtualizado('Dívida cadastrada na ordem de quitação.');
      }
      setModalDivida({ aberto: false });
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao salvar dívida.');
    }
  }

  function amortizar(d: Divida) {
    setModalAmortizar(d);
    setValorAmortizarTexto(
      formatarMoedaSemSimbolo(d.pagamentoMinimo > 0 ? d.pagamentoMinimo : d.saldo)
    );
  }

  async function confirmarAmortizacao(e: React.FormEvent) {
    e.preventDefault();
    if (!modalAmortizar) return;
    const valor = parsearCentavos(valorAmortizarTexto);
    if (!valor || valor <= 0) {
      onErro('Informe um valor de amortização válido maior que zero.');
      return;
    }
    setSalvandoAmortizacao(true);
    try {
      await api.amortizarDivida({ id: modalAmortizar.id, valorAmortizado: valor });
      const nomeDiv = modalAmortizar.nome;
      setModalAmortizar(null);
      onAtualizado(`Amortização de ${formatarMoeda(valor)} registrada em "${nomeDiv}".`);
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao amortizar.');
    } finally {
      setSalvandoAmortizacao(false);
    }
  }

  async function excluirDivida(d: Divida) {
    if (!window.confirm(`Excluir a dívida "${d.nome}"?`)) return;
    try {
      await api.excluirDivida(d.id);
      onAtualizado('Dívida excluída.');
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao excluir dívida.');
    }
  }

  function abrirNovaMeta(m?: MetaFinanceira) {
    setMNome(m?.nome ?? '');
    setMAlvo(m ? formatarMoedaSemSimbolo(m.valorAlvo) : '');
    setMAtual(m ? formatarMoedaSemSimbolo(m.valorAtual) : '0,00');
    setMPrazo(m?.prazo ?? '');
    setModalMeta({ aberto: true, meta: m });
  }

  async function salvarMeta(e: React.FormEvent) {
    e.preventDefault();
    const alvo = parsearCentavos(mAlvo);
    const atual = parsearCentavos(mAtual) ?? 0;
    if (!alvo || alvo <= 0) {
      onErro('Informe um valor alvo maior que zero.');
      return;
    }
    try {
      const payload = {
        nome: mNome,
        valorAlvo: alvo,
        valorAtual: Math.max(0, atual),
        prazo: mPrazo || null,
      };
      if (modalMeta.meta) {
        await api.editarMeta({ id: modalMeta.meta.id, ...payload });
        onAtualizado('Meta atualizada.');
      } else {
        await api.criarMeta(payload);
        onAtualizado('Meta criada.');
      }
      setModalMeta({ aberto: false });
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao salvar meta.');
    }
  }

  function aportar(m: MetaFinanceira) {
    setModalAporte(m);
    const falta = Math.max(0, m.valorAlvo - m.valorAtual);
    const sugerido = falta > 0 ? Math.min(50000, falta) : 20000;
    setValorAporteTexto(formatarMoedaSemSimbolo(sugerido));
  }

  async function confirmarAporte(e: React.FormEvent) {
    e.preventDefault();
    if (!modalAporte) return;
    const valor = parsearCentavos(valorAporteTexto);
    if (!valor || valor <= 0) {
      onErro('Informe um valor de aporte válido maior que zero.');
      return;
    }
    setSalvandoAporte(true);
    try {
      await api.aportarMeta({ id: modalAporte.id, valor });
      const nomeMeta = modalAporte.nome;
      setModalAporte(null);
      onAtualizado(`Aporte de ${formatarMoeda(valor)} registrado em "${nomeMeta}"!`);
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao registrar aporte na meta.');
    } finally {
      setSalvandoAporte(false);
    }
  }

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Dívidas e metas</h1>
          <div className="page-subtitle">
            Ordem de quitação pelos juros mais caros (método Avalanche) · Rotativo e cheque especial são detectados automaticamente
          </div>
        </div>
        <div className="header-actions">
          <button type="button" className="btn" onClick={() => abrirNovaMeta()}>
            <IconPlus size={14} /> Nova meta
          </button>
          <button type="button" className="btn btn-primary" onClick={() => abrirNovaDivida()}>
            <IconPlus size={14} /> Cadastrar dívida
          </button>
        </div>
      </header>

      <div className="termometro-metricas">
        <div className="metrica-box">
          <div className="metrica-rotulo">Total em dívidas</div>
          <div className="metrica-valor" style={{ color: totalDividas > 0 ? 'var(--coral)' : 'var(--pine)' }}>
            <MoedaAnimada centavos={totalDividas} />
          </div>
          <div className="metrica-pct">{dividas.length} ativa(s)</div>
        </div>

        <div className="metrica-box">
          <div className="metrica-rotulo">Juros estimados / mês</div>
          <div className="metrica-valor" style={{ color: totalJurosMes > 0 ? 'var(--coral)' : 'var(--ink)' }}>
            <MoedaAnimada centavos={totalJurosMes} />
          </div>
          <div className="metrica-pct">Custo mensal sem amortizar</div>
        </div>

        <div className="metrica-box">
          <div className="metrica-rotulo">Mínimos obrigatórios</div>
          <div className="metrica-valor">
            <MoedaAnimada centavos={totalMinimos} />
          </div>
          <div className="metrica-pct">Soma das parcelas/mínimos</div>
        </div>

        <div className="metrica-box">
          <div className="metrica-rotulo">Alvo prioritário #1</div>
          <div className="metrica-valor" style={{ fontSize: 15 }}>
            {dividas[0] ? dividas[0].nome : 'Nenhuma dívida'}
          </div>
          <div className="metrica-pct">
            {dividas[0]
              ? `${(dividas[0].jurosMensalBps / 100).toFixed(2).replace('.', ',')}% ao mês`
              : 'Tudo em dia'}
          </div>
        </div>
      </div>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">Ordem de quitação das dívidas</h2>
            <div className="card-subtitle">
              Pague os mínimos de todas e jogue qualquer sobra na #1 (juros mais altos primeiro)
            </div>
          </div>
        </div>

        {dividas.length === 0 ? (
          <div className="empty-state">
            <h3>Nenhuma dívida ativa registrada</h3>
            <p style={{ margin: 0 }}>
              Cadastre empréstimos ou financiamentos aqui. Faturas fechadas sem pagamento e saldos negativos de conta aparecem automaticamente.
            </p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => abrirNovaDivida()}>
              Cadastrar dívida
            </button>
          </div>
        ) : (
          <>
            <div className="lanc-lista">
              {dividas.map((d) => (
                <div key={d.id} className="conta-item" style={{ alignItems: 'center' }}>
                  <div
                    className="lanc-cat-dot"
                    style={{
                      background: d.ordemPrioridade === 1 ? 'var(--coral)' : 'var(--slate-bar)',
                    }}
                  >
                    #{d.ordemPrioridade}
                  </div>
                  <div className="conta-info">
                    <div className="lanc-desc-linha">
                      <span className="conta-nome">{d.nome}</span>
                      <span className="tag superfluo">
                        {(d.jurosMensalBps / 100).toFixed(2).replace('.', ',')}% a.m.
                      </span>
                      {d.automatica && <span className="tag ajustavel">Automática</span>}
                    </div>
                    <div className="conta-meta">
                      Juros/mês: <strong>{formatarMoeda(d.jurosMensaisEstimados)}</strong> · Mínimo:{' '}
                      {formatarMoeda(d.pagamentoMinimo)}
                      {d.diaVencimento && <> · Vence dia {d.diaVencimento}</>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className="conta-saldo negativo">{formatarMoeda(d.saldo)}</div>
                    {!d.automatica && (
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button type="button" className="btn btn-sm btn-pine" onClick={() => amortizar(d)}>
                          Amortizar
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label="Editar dívida"
                          onClick={() => abrirNovaDivida(d)}
                        >
                          <IconEdit />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label="Excluir dívida"
                          onClick={() => excluirDivida(d)}
                        >
                          <IconTrash />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="banner sucesso" style={{ flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <strong>Simulador Avalanche:</strong>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  Se eu colocar um extra de R$
                  <input
                    className="select-inline num"
                    style={{ width: 96, fontWeight: 700 }}
                    value={extraSimulacaoTexto}
                    onChange={(e) => setExtraSimulacaoTexto(e.target.value)}
                  />
                  /mês em <strong>{simulacao.dividaAlvoNome}</strong>:
                </label>
              </div>
              <div className="num" style={{ fontSize: 15, fontWeight: 800 }}>
                Economia de {formatarMoeda(simulacao.economia12MesesCentavos)} em juros em 12 meses
              </div>
            </div>
          </>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Metas financeiras</h2>
            <div className="card-subtitle">Reserva de emergência, quitação ou objetivos específicos</div>
          </div>
        </div>

        {metas.length === 0 ? (
          <div className="empty-state">
            <h3>Nenhuma meta criada</h3>
            <button type="button" className="btn btn-sm" onClick={() => abrirNovaMeta()}>
              + Criar primeira meta
            </button>
          </div>
        ) : (
          <div className="grid-2">
            {metas.map((m) => (
              <div key={m.id} className="cartao-box">
                <div className="cartao-topo">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <AnelProgressoSvg
                      percentual={m.percentualConcluido}
                      tamanho={60}
                      espessura={5.5}
                      cor="var(--accent)"
                    />
                    <div>
                      <div className="conta-nome" style={{ fontSize: 15.5 }}>{m.nome}</div>
                      <div className="conta-meta">
                        {m.prazo ? `Prazo: ${formatarDataBR(m.prazo)}` : 'Sem prazo definido'}
                      </div>
                    </div>
                  </div>
                  <span className="tag essencial">{m.percentualConcluido}%</span>
                </div>

                <div>
                  <div className="limite-bar">
                    <div
                      className="limite-bar-fill"
                      style={{ width: `${Math.min(100, m.percentualConcluido)}%` }}
                    />
                  </div>
                  <div className="limite-row" style={{ marginTop: 6 }}>
                    <span>Guardado: {formatarMoeda(m.valorAtual)}</span>
                    <span>Meta: {formatarMoeda(m.valorAlvo)}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 'auto' }}>
                  <button type="button" className="btn btn-sm btn-pine" onClick={() => aportar(m)}>
                    + Aportar
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label="Editar meta"
                    onClick={() => abrirNovaMeta(m)}
                  >
                    <IconEdit />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label="Excluir meta"
                    onClick={async () => {
                      if (!window.confirm(`Excluir a meta "${m.nome}"?`)) return;
                      await api.excluirMeta(m.id);
                      onAtualizado('Meta excluída.');
                      await carregar();
                    }}
                  >
                    <IconTrash />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {modalDivida.aberto && (
        <div className="modal-backdrop" onClick={() => setModalDivida({ aberto: false })}>
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title">
                {modalDivida.divida ? 'Editar dívida' : 'Cadastrar dívida'}
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label="Fechar"
                onClick={() => setModalDivida({ aberto: false })}
              >
                <IconClose />
              </button>
            </div>
            <form className="form-grid" onSubmit={salvarDivida}>
              <div className="field">
                <label>Nome da dívida</label>
                <input
                  className="input"
                  placeholder="Ex.: Empréstimo Banco do Brasil"
                  value={dNome}
                  onChange={(e) => setDNome(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="form-row-2">
                <div className="field">
                  <label>Tipo</label>
                  <select
                    className="select"
                    value={dTipo}
                    onChange={(e) => setDTipo(e.target.value as TipoDivida)}
                  >
                    {TIPOS_DIVIDA.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Saldo devedor (R$)</label>
                  <input
                    className="input"
                    placeholder="5.000,00"
                    value={dSaldo}
                    onChange={(e) => setDSaldo(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="field">
                  <label>Juros ao mês (%)</label>
                  <input
                    className="input"
                    placeholder="Ex.: 4,50"
                    value={dJuros}
                    onChange={(e) => setDJuros(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>Parcela / mínimo mensal (R$)</label>
                  <input
                    className="input"
                    placeholder="350,00"
                    value={dMinimo}
                    onChange={(e) => setDMinimo(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label>Dia do vencimento (1–31)</label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  className="input"
                  value={dVenc}
                  onChange={(e) => setDVenc(e.target.value)}
                />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalDivida({ aberto: false })}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  Salvar dívida
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalMeta.aberto && (
        <div className="modal-backdrop" onClick={() => setModalMeta({ aberto: false })}>
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title">{modalMeta.meta ? 'Editar meta' : 'Nova meta'}</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label="Fechar"
                onClick={() => setModalMeta({ aberto: false })}
              >
                <IconClose />
              </button>
            </div>
            <form className="form-grid" onSubmit={salvarMeta}>
              <div className="field">
                <label>Nome da meta</label>
                <input
                  className="input"
                  placeholder="Ex.: Reserva de emergência"
                  value={mNome}
                  onChange={(e) => setMNome(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="form-row-2">
                <div className="field">
                  <label>Valor alvo (R$)</label>
                  <input
                    className="input"
                    placeholder="10.000,00"
                    value={mAlvo}
                    onChange={(e) => setMAlvo(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>Valor já guardado (R$)</label>
                  <input
                    className="input"
                    value={mAtual}
                    onChange={(e) => setMAtual(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label>Prazo (opcional)</label>
                <input
                  type="date"
                  className="input"
                  value={mPrazo}
                  onChange={(e) => setMPrazo(e.target.value)}
                />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalMeta({ aberto: false })}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  Salvar meta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalAporte && (
        <div className="modal-backdrop" onClick={() => setModalAporte(null)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 440 }}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title">Aportar na meta — {modalAporte.nome}</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setModalAporte(null)}
              >
                <IconClose />
              </button>
            </div>

            <div className="banner" style={{ fontSize: 12.5, marginBottom: 4 }}>
              <span>
                Já guardado: <strong>{formatarMoeda(modalAporte.valorAtual)}</strong> · Alvo:{' '}
                <strong>{formatarMoeda(modalAporte.valorAlvo)}</strong> · Falta:{' '}
                <strong>{formatarMoeda(Math.max(0, modalAporte.valorAlvo - modalAporte.valorAtual))}</strong>
              </span>
            </div>

            <form className="form-grid" onSubmit={confirmarAporte}>
              <div className="field">
                <label htmlFor="ap-valor">Quanto deseja aportar agora? (R$)</label>
                <input
                  id="ap-valor"
                  className="input input-valor"
                  placeholder="200,00"
                  value={valorAporteTexto}
                  onChange={(e) => setValorAporteTexto(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[10000, 25000, 50000, 100000].map((v) => (
                  <button
                    key={v}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setValorAporteTexto(formatarMoedaSemSimbolo(v))}
                  >
                    {formatarMoeda(v)}
                  </button>
                ))}
                {modalAporte.valorAlvo > modalAporte.valorAtual && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      setValorAporteTexto(
                        formatarMoedaSemSimbolo(modalAporte.valorAlvo - modalAporte.valorAtual)
                      )
                    }
                  >
                    Completar 100%
                  </button>
                )}
              </div>

              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalAporte(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-pine" disabled={salvandoAporte}>
                  {salvandoAporte ? 'Salvando...' : 'Confirmar aporte'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalAmortizar && (
        <div className="modal-backdrop" onClick={() => setModalAmortizar(null)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 440 }}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title">Amortizar — {modalAmortizar.nome}</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setModalAmortizar(null)}
              >
                <IconClose />
              </button>
            </div>

            <div className="banner alerta" style={{ fontSize: 12.5, marginBottom: 4 }}>
              <span>
                Saldo devedor atual: <strong>{formatarMoeda(modalAmortizar.saldo)}</strong>
              </span>
            </div>

            <form className="form-grid" onSubmit={confirmarAmortizacao}>
              <div className="field">
                <label htmlFor="am-valor">Valor amortizado / pago (R$)</label>
                <input
                  id="am-valor"
                  className="input input-valor"
                  value={valorAmortizarTexto}
                  onChange={(e) => setValorAmortizarTexto(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setValorAmortizarTexto(formatarMoedaSemSimbolo(modalAmortizar.saldo))
                  }
                >
                  Quitar saldo total ({formatarMoeda(modalAmortizar.saldo)})
                </button>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalAmortizar(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-pine" disabled={salvandoAmortizacao}>
                  {salvandoAmortizacao ? 'Salvando...' : 'Confirmar amortização'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

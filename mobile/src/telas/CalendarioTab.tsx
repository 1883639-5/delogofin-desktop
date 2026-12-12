import React, { useMemo, useState } from 'react';
import { filtrarEventosCalendario } from '@/dominio/filaOtimista';
import {
  deslocarMes,
  formatarBRLVisivel,
  formatarDataExtensoDia,
  formatarMesAno,
  obterGradeCalendario,
} from '@/dominio/formatacao';
import type { LancamentoMobile, ResumoMobile } from '@/tipos/sync';

interface CalendarioTabProps {
  resumo: ResumoMobile;
  ocultarValores: boolean;
  onConfirmarLancamento: (lancamentoId: string, titulo?: string) => void;
}

function tipoPonto(l: LancamentoMobile): 'd' | 'r' | 'c' | 't' {
  if (l.tipo === 'receita' || l.tipo === 'estorno') return 'r';
  if (l.tipo === 'transferencia') return 't';
  if (l.cartaoId) return 'c';
  return 'd';
}

export const CalendarioTab: React.FC<CalendarioTabProps> = ({
  resumo,
  ocultarValores,
  onConfirmarLancamento,
}) => {
  const brl = (v: number) => formatarBRLVisivel(v, ocultarValores);
  const [mesAtivo, setMesAtivo] = useState<string>(resumo.mesReferencia);
  const [diaSelecionado, setDiaSelecionado] = useState<string>(resumo.hoje);

  const eventosMes = useMemo(
    () => filtrarEventosCalendario(resumo.lancamentos, mesAtivo),
    [resumo.lancamentos, mesAtivo]
  );

  const eventosPorDia = useMemo(() => {
    const mapa = new Map<number, LancamentoMobile[]>();
    for (const ev of eventosMes) {
      const dia = Number(ev.data.slice(8, 10));
      if (!dia) continue;
      const lista = mapa.get(dia) ?? [];
      lista.push(ev);
      mapa.set(dia, lista);
    }
    return mapa;
  }, [eventosMes]);

  const resumoMes = useMemo(() => {
    let aPagar = 0;
    let aReceber = 0;
    let cartao = 0;
    for (const ev of eventosMes) {
      if (ev.cartaoId) {
        cartao += ev.valor;
      } else if (ev.tipo === 'despesa' && ev.status === 'previsto') {
        aPagar += ev.valor;
      } else if (ev.tipo === 'receita' && ev.status === 'previsto') {
        aReceber += ev.valor;
      }
    }
    return { aPagar, aReceber, cartao };
  }, [eventosMes]);

  const grade = useMemo(() => obterGradeCalendario(mesAtivo), [mesAtivo]);

  const mudarMes = (delta: number) => {
    const proximo = deslocarMes(mesAtivo, delta);
    setMesAtivo(proximo);
    setDiaSelecionado(proximo === resumo.mesReferencia ? resumo.hoje : `${proximo}-01`);
  };

  const irParaHoje = () => {
    setMesAtivo(resumo.mesReferencia);
    setDiaSelecionado(resumo.hoje);
  };

  const diaNumSelecionado = diaSelecionado.startsWith(mesAtivo)
    ? Number(diaSelecionado.slice(8, 10))
    : 1;
  const eventosDia = eventosPorDia.get(diaNumSelecionado) ?? [];

  return (
    <div className="tab-fade">
      <div className="cal-top">
        <div className="month-nav">
          <button
            type="button"
            className="icon-btn"
            onClick={() => mudarMes(-1)}
            aria-label="Mês anterior"
          >
            &lsaquo;
          </button>
          <span className="month-label">{formatarMesAno(mesAtivo)}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => mudarMes(1)}
            aria-label="Próximo mês"
          >
            &rsaquo;
          </button>
        </div>

        <button
          type="button"
          className="mini-action ghost"
          onClick={irParaHoje}
        >
          Hoje
        </button>
      </div>

      {/* Chips Resumo do Mês */}
      <div className="summary-chips">
        <div className="s-chip danger">
          <small>A pagar</small>
          <strong className="num">{brl(resumoMes.aPagar)}</strong>
        </div>
        <div className="s-chip success">
          <small>A receber</small>
          <strong className="num">{brl(resumoMes.aReceber)}</strong>
        </div>
        <div className="s-chip card-c">
          <small>Cartão</small>
          <strong className="num">{brl(resumoMes.cartao)}</strong>
        </div>
      </div>

      {/* Grade Mensal */}
      <section className="m-card" style={{ padding: 12 }}>
        <div className="cal-weekdays">
          <span>Dom</span>
          <span>Seg</span>
          <span>Ter</span>
          <span>Qua</span>
          <span>Qui</span>
          <span>Sex</span>
          <span>Sáb</span>
        </div>

        <div className="cal-grid">
          {Array.from({ length: grade.espacosIniciais }).map((_, idx) => (
            <div key={`empty-${idx}`} className="cal-day muted" />
          ))}

          {Array.from({ length: grade.totalDias }).map((_, idx) => {
            const dia = idx + 1;
            const dataISO = `${mesAtivo}-${String(dia).padStart(2, '0')}`;
            const evs = eventosPorDia.get(dia) ?? [];
            const tiposUnicos = Array.from(new Set(evs.map(tipoPonto)));
            const ehHoje = dataISO === resumo.hoje;
            const selecionado = dataISO === diaSelecionado;

            return (
              <button
                key={dataISO}
                type="button"
                className={`cal-day ${ehHoje ? 'today' : ''} ${selecionado ? 'selected' : ''}`}
                onClick={() => setDiaSelecionado(dataISO)}
              >
                <span className="num">{dia}</span>
                <span className="cal-dots">
                  {tiposUnicos.map((t) => (
                    <span key={t} className={`dot ${t}`} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <div className="cal-note">
          <span>💳</span>
          <span>
            Parceladas no cartão aparecem apenas no dia da compra (regra v1.4.0).
          </span>
        </div>
      </section>

      {/* Agenda do Dia */}
      <div className="section-head">
        <h2>Agenda — {formatarDataExtensoDia(diaSelecionado)}</h2>
        <span>
          {eventosDia.length === 1 ? '1 item' : `${eventosDia.length} itens`}
        </span>
      </div>

      {eventosDia.length === 0 ? (
        <div className="empty-card">
          Nenhum lançamento previsto para este dia.
        </div>
      ) : (
        <div className="event-list">
          {eventosDia.map((ev) => {
            const cls = tipoPonto(ev);
            const icone = cls === 'r' ? '↓' : cls === 'c' ? '💳' : cls === 't' ? '⇄' : '↑';
            const sinal = cls === 'r' ? '+' : cls === 't' ? '' : '-';
            const parcelaInfo =
              ev.parcelaTotal && ev.parcelaTotal > 1
                ? ` · ${ev.parcelaNumero ?? 1}/${ev.parcelaTotal}`
                : '';

            return (
              <div key={ev.id} className="event-item">
                <div className="ev-left">
                  <div className={`ev-badge ${cls}`}>{icone}</div>
                  <div className="ev-info">
                    <strong>
                      {ev.descricao}
                      {ev.pendenteSync && <span className="sync-tag">Na fila</span>}
                    </strong>
                    <small>
                      {ev.cartaoNome ?? ev.contaNome ?? 'Sem conta'}
                      {parcelaInfo}
                    </small>
                  </div>
                </div>

                <div className="ev-right">
                  <span className={`ev-val num ${cls}`}>
                    {ocultarValores ? '' : sinal}
                    {brl(ev.valor)}
                  </span>

                  {ev.status === 'previsto' && !ev.cartaoId ? (
                    <button
                      type="button"
                      className="mini-action"
                      onClick={() => onConfirmarLancamento(ev.id, ev.descricao)}
                    >
                      {ev.tipo === 'receita' ? 'Recebido' : 'Pagar agora'}
                    </button>
                  ) : (
                    <span className={`status-tag ${ev.cartaoId ? 'info' : ''}`}>
                      {ev.cartaoId
                        ? 'Lançado'
                        : ev.tipo === 'receita'
                          ? 'Recebido'
                          : 'Pago'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

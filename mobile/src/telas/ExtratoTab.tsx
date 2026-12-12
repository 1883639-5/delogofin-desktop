import React, { useMemo, useState } from 'react';
import { IconeBusca } from '@/componentes/Icones';
import { formatarBRLVisivel, formatarDiaMes, formatarMesCurto } from '@/dominio/formatacao';
import type { LancamentoMobile, ResumoMobile } from '@/tipos/sync';

interface ExtratoTabProps {
  resumo: ResumoMobile;
  ocultarValores: boolean;
}

type FiltroExtratoMobile = 'todos' | 'despesas' | 'cartao' | 'receitas' | 'transferencias';

const FILTROS: Array<{ id: FiltroExtratoMobile; label: string }> = [
  { id: 'todos', label: 'Todos' },
  { id: 'despesas', label: 'Despesas' },
  { id: 'cartao', label: 'Cartão' },
  { id: 'receitas', label: 'Receitas' },
  { id: 'transferencias', label: 'Transferências' },
];

function tipoClasse(l: LancamentoMobile): 'd' | 'r' | 'c' | 't' {
  if (l.tipo === 'receita' || l.tipo === 'estorno') return 'r';
  if (l.tipo === 'transferencia') return 't';
  if (l.cartaoId) return 'c';
  return 'd';
}

export const ExtratoTab: React.FC<ExtratoTabProps> = ({ resumo, ocultarValores }) => {
  const brl = (v: number) => formatarBRLVisivel(v, ocultarValores);
  const [filtro, setFiltro] = useState<FiltroExtratoMobile>('todos');
  const [busca, setBusca] = useState('');

  const itensFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return [...resumo.lancamentos]
      .filter((item) => {
        if (filtro === 'despesas' && (item.tipo !== 'despesa' || Boolean(item.cartaoId))) {
          return false;
        }
        if (filtro === 'cartao' && !item.cartaoId) {
          return false;
        }
        if (filtro === 'receitas' && item.tipo !== 'receita') {
          return false;
        }
        if (filtro === 'transferencias' && item.tipo !== 'transferencia') {
          return false;
        }
        if (!termo) return true;
        const texto = `${item.descricao} ${item.categoriaNome ?? ''} ${item.contaNome ?? ''} ${item.cartaoNome ?? ''}`.toLowerCase();
        return texto.includes(termo);
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [resumo.lancamentos, filtro, busca]);

  return (
    <div className="tab-fade">
      <div className="section-head">
        <h2>Extrato · {formatarMesCurto(resumo.mesReferencia)}</h2>
        <span>{itensFiltrados.length} lançamentos</span>
      </div>

      <div className="search-box">
        <IconeBusca />
        <input
          type="search"
          placeholder="Buscar descrição, categoria ou conta..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>

      <div className="chips-row">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`chip-btn ${filtro === f.id ? 'active' : ''}`}
            onClick={() => setFiltro(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {itensFiltrados.length === 0 ? (
        <div className="empty-card">
          Nenhum lançamento encontrado com esse filtro.
        </div>
      ) : (
        <div className="event-list">
          {itensFiltrados.map((item) => {
            const cls = tipoClasse(item);
            const icone = cls === 'r' ? '↓' : cls === 'c' ? '💳' : cls === 't' ? '⇄' : '↑';
            const sinal = cls === 'r' ? '+' : cls === 't' ? '' : '-';
            const parcela =
              item.parcelaTotal && item.parcelaTotal > 1
                ? ` · ${item.parcelaNumero ?? 1}/${item.parcelaTotal}`
                : '';

            const origem =
              item.tipo === 'transferencia'
                ? `${item.contaNome ?? 'Origem'} → ${item.contaDestinoNome ?? 'Destino'}`
                : (item.cartaoNome ?? item.contaNome ?? item.categoriaNome ?? 'Geral');

            return (
              <div key={item.id} className="event-item">
                <div className="ev-left">
                  <div className={`ev-badge ${cls}`}>{icone}</div>
                  <div className="ev-info">
                    <strong>
                      {item.descricao}
                      {item.pendenteSync && <span className="sync-tag">Na fila</span>}
                    </strong>
                    <small>
                      {formatarDiaMes(item.data)} · {origem}
                      {parcela}
                    </small>
                  </div>
                </div>

                <div className="ev-right">
                  <span className={`ev-val num ${cls}`}>
                    {ocultarValores ? '' : sinal}
                    {brl(item.valor)}
                  </span>
                  <span
                    className={`status-tag ${item.status === 'previsto' ? 'previsto' : ''}`}
                  >
                    {item.status === 'confirmado' ? 'Confirmado' : 'Previsto'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

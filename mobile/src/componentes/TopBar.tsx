import React from 'react';
import { IconeOlhoAberto, IconeOlhoFechado } from '@/componentes/Icones';
import type { AbaMobile } from '@/tipos/sync';

interface TopBarProps {
  abaAtiva: AbaMobile;
  qtdOffline: number;
  googleConectado: boolean;
  sincronizando: boolean;
  ocultarValores: boolean;
  atualizacaoDisponivel?: boolean;
  onAlternarOcultarValores: () => void;
  onAbrirSync: () => void;
}

const SUBTITULOS: Record<AbaMobile, string> = {
  inicio: 'Panorama em tempo real',
  calendario: 'Calendário Financeiro',
  metas: 'Dívidas & Metas',
  extrato: 'Extrato Rápido',
};

export const TopBar: React.FC<TopBarProps> = ({
  abaAtiva,
  qtdOffline,
  googleConectado,
  sincronizando,
  ocultarValores,
  atualizacaoDisponivel = false,
  onAlternarOcultarValores,
  onAbrirSync,
}) => {
  const temPendencia = qtdOffline > 0 || !googleConectado;
  const textoStatus = sincronizando
    ? 'Sincronizando...'
    : qtdOffline > 0
      ? `${qtdOffline} offline`
      : googleConectado
        ? 'Drive OK'
        : 'Conectar';

  return (
    <header className="top-bar">
      <div className="app-brand">
        <div className="brand-logo brand-logo-img">
          <img src="./icon.png" alt="DelogoFin" />
        </div>
        <div className="brand-text">
          <strong>DelogoFin</strong>
          <small>{SUBTITULOS[abaAtiva]}</small>
        </div>
      </div>

      <div className="top-actions">
        <button
          type="button"
          className={`eye-btn ${ocultarValores ? 'active' : ''}`}
          onClick={onAlternarOcultarValores}
          aria-label={ocultarValores ? 'Mostrar valores' : 'Esconder valores'}
          title={ocultarValores ? 'Mostrar valores' : 'Esconder valores'}
        >
          {ocultarValores ? <IconeOlhoFechado /> : <IconeOlhoAberto />}
        </button>

        <button
          type="button"
          className="sync-pill"
          onClick={onAbrirSync}
          aria-label="Status de sincronização com Google Drive"
        >
          <span className={`sync-dot ${temPendencia ? 'pending' : ''}`} />
          <span>{textoStatus}</span>
          {atualizacaoDisponivel && (
            <span className="update-badge" aria-label="Atualização disponível">
              ↑
            </span>
          )}
        </button>
      </div>
    </header>
  );
};

import React from 'react';
import type { AbaMobile } from '@/tipos/sync';

interface TopBarProps {
  abaAtiva: AbaMobile;
  qtdOffline: number;
  googleConectado: boolean;
  sincronizando: boolean;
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
        <div className="brand-logo">D</div>
        <div className="brand-text">
          <strong>DelogoFin</strong>
          <small>{SUBTITULOS[abaAtiva]}</small>
        </div>
      </div>

      <button
        type="button"
        className="sync-pill"
        onClick={onAbrirSync}
        aria-label="Status de sincronização com Google Drive"
      >
        <span className={`sync-dot ${temPendencia ? 'pending' : ''}`} />
        <span>{textoStatus}</span>
      </button>
    </header>
  );
};

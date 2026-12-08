import React from 'react';
import type { AbaMobile } from '@/tipos/sync';
import {
  IconeCalendario,
  IconeExtrato,
  IconeInicio,
  IconeMais,
  IconeMetas,
} from '@/componentes/Icones';

interface BottomNavProps {
  abaAtiva: AbaMobile;
  onSelecionarAba: (aba: AbaMobile) => void;
  onAbrirNovo: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  abaAtiva,
  onSelecionarAba,
  onAbrirNovo,
}) => {
  return (
    <nav className="bottom-nav" aria-label="Navegação principal">
      <button
        type="button"
        className={`nav-btn ${abaAtiva === 'inicio' ? 'active' : ''}`}
        onClick={() => onSelecionarAba('inicio')}
      >
        <IconeInicio />
        <span>Início</span>
      </button>

      <button
        type="button"
        className={`nav-btn ${abaAtiva === 'calendario' ? 'active' : ''}`}
        onClick={() => onSelecionarAba('calendario')}
      >
        <IconeCalendario />
        <span>Calendário</span>
      </button>

      <div className="fab-wrap">
        <button
          type="button"
          className="fab"
          onClick={onAbrirNovo}
          aria-label="Novo lançamento"
          title="Novo lançamento"
        >
          <IconeMais />
        </button>
      </div>

      <button
        type="button"
        className={`nav-btn ${abaAtiva === 'metas' ? 'active' : ''}`}
        onClick={() => onSelecionarAba('metas')}
      >
        <IconeMetas />
        <span>Metas</span>
      </button>

      <button
        type="button"
        className={`nav-btn ${abaAtiva === 'extrato' ? 'active' : ''}`}
        onClick={() => onSelecionarAba('extrato')}
      >
        <IconeExtrato />
        <span>Extrato</span>
      </button>
    </nav>
  );
};

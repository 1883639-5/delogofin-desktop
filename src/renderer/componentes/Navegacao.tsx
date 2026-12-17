import React from 'react';
import type { StatusSyncInfo, TemaPreferencia } from '@/compartilhado/tipos';
import {
  IconBarChart,
  IconCalendar,
  IconChevronLeft,
  IconChevronRight,
  IconContracheque,
  IconHistory,
  IconHome,
  IconList,
  IconMonitor,
  IconMoon,
  IconPlus,
  IconSettings,
  IconSparkles,
  IconSun,
  IconSync,
  IconTag,
  IconTarget,
  IconUpload,
  IconWallet,
} from './Icones';
import { VERSAO_ATUAL_SISTEMA } from '@/renderer/paginas/AtualizacoesPage';

export type PaginaId =
  | 'inicio'
  | 'extrato'
  | 'calendario'
  | 'contracheque'
  | 'importar'
  | 'consultor'
  | 'estatisticas'
  | 'dividas'
  | 'contas'
  | 'categorias'
  | 'config'
  | 'atualizacoes';

interface NavegacaoProps {
  pagina: PaginaId;
  onMudarPagina: (p: PaginaId) => void;
  onNovoLancamento: () => void;
  tema: TemaPreferencia;
  onMudarTema: (t: TemaPreferencia, ev?: React.MouseEvent) => void;
  statusSync: StatusSyncInfo | null;
  onClicarSync: () => void;
  previstosVencidosCount: number;
  recolhida?: boolean;
  onAlternarRecolhida?: () => void;
}

function rotuloSync(s: StatusSyncInfo | null): { titulo: string; sub: string; classe: string } {
  if (!s || !s.conectado) {
    return {
      titulo: 'Google Drive',
      sub: 'Não conectado (só local)',
      classe: 'desconectado',
    };
  }
  switch (s.estado) {
    case 'sincronizando':
      return { titulo: 'Sincronizando...', sub: s.emailGoogle ?? 'Google Drive', classe: 'sincronizando' };
    case 'sincronizado':
      return {
        titulo: 'Drive sincronizado',
        sub: s.emailGoogle ?? `Versão ${s.versaoLocal}`,
        classe: 'sincronizado',
      };
    case 'pendente':
      return { titulo: 'Envio pendente', sub: 'Clique para sincronizar', classe: 'pendente' };
    case 'offline':
      return { titulo: 'Modo offline', sub: 'Salvo no PC — aguarda rede', classe: 'pendente' };
    case 'conflito':
      return { titulo: 'Conflito entre PCs', sub: 'Clique para resolver', classe: 'conflito' };
    case 'erro':
      return { titulo: 'Erro no Drive', sub: 'Clique para ver detalhes', classe: 'erro' };
    default:
      return { titulo: 'Google Drive', sub: 'Não conectado', classe: 'desconectado' };
  }
}

export function Navegacao({
  pagina,
  onMudarPagina,
  onNovoLancamento,
  tema,
  onMudarTema,
  statusSync,
  onClicarSync,
  previstosVencidosCount,
  recolhida = false,
  onAlternarRecolhida,
}: NavegacaoProps) {
  const syncInfo = rotuloSync(statusSync);

  return (
    <aside
      className={`sidebar ${recolhida ? 'recolhida' : ''}`}
      aria-label="Navegação principal"
    >
      <div className="brand-row">
        <div className="brand">
          <div className="brand-mark" title="DelogoFin Desktop">
            <img src="./icon.png" alt="DelogoFin" className="brand-mark-img" />
          </div>
          {!recolhida && (
            <div>
              <div className="brand-title">DelogoFin</div>
              <div className="brand-sub">Desktop · Google Drive</div>
            </div>
          )}
        </div>

        {onAlternarRecolhida && (
          <button
            type="button"
            className="rail-toggle-btn"
            onClick={onAlternarRecolhida}
            aria-label={recolhida ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            title={recolhida ? 'Expandir menu lateral' : 'Recolher menu lateral'}
          >
            {recolhida ? <IconChevronRight size={14} /> : <IconChevronLeft size={14} />}
          </button>
        )}
      </div>

      <button
        type="button"
        className="btn-novo-cta"
        onClick={onNovoLancamento}
        title="Novo lançamento (Ctrl+N)"
      >
        <span className="btn-novo-cta-left">
          <IconPlus size={16} />
          {!recolhida && 'Novo lançamento'}
        </span>
        {!recolhida && <span className="kbd-hint">Ctrl+N</span>}
      </button>

      <nav className="nav-list">
        {!recolhida && <div className="nav-section-label">Visão Geral</div>}

        <button
          type="button"
          className={`nav-item ${pagina === 'inicio' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('inicio')}
          title="Início"
        >
          <IconHome />
          {!recolhida && 'Início'}
          {previstosVencidosCount > 0 && (
            <span className="nav-badge" title="Pendências e vencimentos próximos">
              {previstosVencidosCount}
            </span>
          )}
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'extrato' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('extrato')}
          title="Extrato"
        >
          <IconList />
          {!recolhida && 'Extrato'}
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'calendario' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('calendario')}
          title="Calendário"
        >
          <IconCalendar />
          {!recolhida && 'Calendário'}
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'estatisticas' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('estatisticas')}
          title="Estatísticas e Desempenho"
        >
          <IconBarChart />
          {!recolhida && 'Estatísticas'}
        </button>

        {!recolhida && <div className="nav-section-label">Planejamento & IA</div>}

        <button
          type="button"
          className={`nav-item ${pagina === 'consultor' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('consultor')}
          title="Consultor IA & Projeção 6M"
        >
          <IconSparkles />
          {!recolhida && 'Consultor IA'}
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'contracheque' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('contracheque')}
          title="Contracheque & Consignados"
        >
          <IconContracheque />
          {!recolhida && 'Contracheque & Consig.'}
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'dividas' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('dividas')}
          title="Dívidas e metas"
        >
          <IconTarget />
          {!recolhida && 'Dívidas e metas'}
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'importar' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('importar')}
          title="Importar extratos e faturas (Ctrl+I)"
        >
          <IconUpload />
          {!recolhida && 'Importar'}
        </button>

        {!recolhida && <div className="nav-section-label">Estrutura</div>}

        <button
          type="button"
          className={`nav-item ${pagina === 'contas' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('contas')}
          title="Contas e cartões"
        >
          <IconWallet />
          {!recolhida && 'Contas e cartões'}
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'categorias' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('categorias')}
          title="Categorias e Subcategorias"
        >
          <IconTag />
          {!recolhida && 'Categorias'}
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'config' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('config')}
          title="Configurações"
        >
          <IconSettings />
          {!recolhida && 'Configurações'}
        </button>
      </nav>

      <div className="sidebar-footer">
        {recolhida ? (
          <>
            <button
              type="button"
              className={`nav-item ${pagina === 'atualizacoes' ? 'ativo' : ''}`}
              onClick={() => onMudarPagina('atualizacoes')}
              title={`Atualizações · v${VERSAO_ATUAL_SISTEMA}`}
            >
              <IconHistory size={16} />
            </button>
            <button
              type="button"
              className="nav-item"
              onClick={onClicarSync}
              title={`${syncInfo.titulo} — ${syncInfo.sub}`}
            >
              <span className={`sync-dot ${syncInfo.classe}`} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={`versao-footer-btn ${pagina === 'atualizacoes' ? 'ativo' : ''}`}
              onClick={() => onMudarPagina('atualizacoes')}
              title="Ver histórico de atualizações e novidades da versão"
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <IconHistory size={14} />
                Atualizações
              </span>
              <span className="tag essencial" style={{ fontSize: 10.5, padding: '1px 7px' }}>
                v{VERSAO_ATUAL_SISTEMA}
              </span>
            </button>

            <button
              type="button"
              className="sync-card"
              onClick={onClicarSync}
              title="Sincronização com Google Drive"
            >
              <span className={`sync-dot ${syncInfo.classe}`} />
              <div className="sync-card-text">
                <div className="sync-card-title">{syncInfo.titulo}</div>
                <div className="sync-card-sub">{syncInfo.sub}</div>
              </div>
              <IconSync size={14} />
            </button>

            <div className="theme-row" role="group" aria-label="Tema da interface">
              <button
                type="button"
                className={`theme-btn ${tema === 'claro' ? 'ativo' : ''}`}
                onClick={(ev) => onMudarTema('claro', ev)}
                title="Tema claro"
              >
                <IconSun /> Claro
              </button>
              <button
                type="button"
                className={`theme-btn ${tema === 'escuro' ? 'ativo' : ''}`}
                onClick={(ev) => onMudarTema('escuro', ev)}
                title="Tema escuro"
              >
                <IconMoon /> Escuro
              </button>
              <button
                type="button"
                className={`theme-btn ${tema === 'sistema' ? 'ativo' : ''}`}
                onClick={(ev) => onMudarTema('sistema', ev)}
                title="Seguir tema do Windows"
              >
                <IconMonitor /> Auto
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

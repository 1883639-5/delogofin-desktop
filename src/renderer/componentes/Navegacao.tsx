import type { StatusSyncInfo, TemaPreferencia } from '@/compartilhado/tipos';
import {
  IconBarChart,
  IconCalendar,
  IconContracheque,
  IconHistory,
  IconHome,
  IconList,
  IconLogoDelogoFin,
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
  onMudarTema: (t: TemaPreferencia) => void;
  statusSync: StatusSyncInfo | null;
  onClicarSync: () => void;
  previstosVencidosCount: number;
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
}: NavegacaoProps) {
  const syncInfo = rotuloSync(statusSync);

  return (
    <aside className="sidebar" aria-label="Navegação principal">
      <div className="brand">
        <div className="brand-mark">
          <IconLogoDelogoFin size={19} />
        </div>
        <div>
          <div className="brand-title">DelogoFin</div>
          <div className="brand-sub">Desktop · Google Drive</div>
        </div>
      </div>

      <button type="button" className="btn-novo-cta" onClick={onNovoLancamento}>
        <span className="btn-novo-cta-left">
          <IconPlus size={16} />
          Novo lançamento
        </span>
        <span className="kbd-hint">Ctrl+N</span>
      </button>

      <nav className="nav-list">
        <button
          type="button"
          className={`nav-item ${pagina === 'inicio' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('inicio')}
        >
          <IconHome />
          Início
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
        >
          <IconList />
          Extrato
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'calendario' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('calendario')}
        >
          <IconCalendar />
          Calendário
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'contracheque' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('contracheque')}
        >
          <IconContracheque />
          Contracheque & Consig.
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'importar' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('importar')}
        >
          <IconUpload />
          Importar
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'consultor' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('consultor')}
        >
          <IconSparkles />
          Consultor IA
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'estatisticas' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('estatisticas')}
        >
          <IconBarChart />
          Estatísticas
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'dividas' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('dividas')}
        >
          <IconTarget />
          Dívidas e metas
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'contas' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('contas')}
        >
          <IconWallet />
          Contas e cartões
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'categorias' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('categorias')}
        >
          <IconTag />
          Categorias
        </button>

        <button
          type="button"
          className={`nav-item ${pagina === 'config' ? 'ativo' : ''}`}
          onClick={() => onMudarPagina('config')}
        >
          <IconSettings />
          Configurações
        </button>
      </nav>

      <div className="sidebar-footer">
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
            onClick={() => onMudarTema('claro')}
            title="Tema claro"
          >
            <IconSun /> Claro
          </button>
          <button
            type="button"
            className={`theme-btn ${tema === 'escuro' ? 'ativo' : ''}`}
            onClick={() => onMudarTema('escuro')}
            title="Tema escuro"
          >
            <IconMoon /> Escuro
          </button>
          <button
            type="button"
            className={`theme-btn ${tema === 'sistema' ? 'ativo' : ''}`}
            onClick={() => onMudarTema('sistema')}
            title="Seguir tema do Windows"
          >
            <IconMonitor /> Auto
          </button>
        </div>
      </div>
    </aside>
  );
}

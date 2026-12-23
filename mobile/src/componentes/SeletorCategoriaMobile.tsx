import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconeBusca } from '@/componentes/Icones';
import {
  corSeguraCategoria,
  IconeCategoriaMobile,
} from '@/componentes/IconeCategoriaMobile';
import {
  agruparCategoriasMobile,
  filtrarGruposCategoriasMobile,
  formatarRotuloCategoriaSelecionada,
} from '@/dominio/categoriasMobile';
import type { CategoriaMobile } from '@/tipos/sync';

interface SeletorCategoriaMobileProps {
  id?: string;
  categorias: CategoriaMobile[];
  valor: string | null;
  tipoTitulo: 'despesa' | 'receita';
  onSelecionar: (categoriaId: string) => void;
}

export const SeletorCategoriaMobile: React.FC<SeletorCategoriaMobileProps> = ({
  id,
  categorias,
  valor,
  tipoTitulo,
  onSelecionar,
}) => {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');

  const grupos = useMemo(() => agruparCategoriasMobile(categorias), [categorias]);
  const gruposFiltrados = useMemo(
    () => filtrarGruposCategoriasMobile(grupos, busca),
    [grupos, busca]
  );

  const selecionada = useMemo(
    () => formatarRotuloCategoriaSelecionada(categorias, valor),
    [categorias, valor]
  );

  useEffect(() => {
    if (!aberto) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [aberto]);

  const abrirSeletor = () => {
    setBusca('');
    setAberto(true);
  };

  const escolher = (categoriaId: string) => {
    onSelecionar(categoriaId);
    setBusca('');
    setAberto(false);
  };

  const corSelecionada = selecionada
    ? corSeguraCategoria(selecionada.categoria.cor)
    : '#648299';

  const alvoPortal =
    typeof document !== 'undefined'
      ? (document.querySelector('.app-shell') ?? document.body)
      : null;

  return (
    <>
      <button
        id={id}
        type="button"
        className="mcat-trigger"
        onClick={abrirSeletor}
        aria-haspopup="dialog"
        aria-expanded={aberto}
      >
        <div className="mcat-trigger-left">
          <span
            className="mcat-icon-box"
            style={{
              background: `${corSelecionada}22`,
              color: corSelecionada,
              borderColor: `${corSelecionada}38`,
            }}
          >
            <IconeCategoriaMobile
              nome={selecionada?.categoria.icone ?? 'tag'}
              size={16}
            />
          </span>
          <div className="mcat-trigger-info">
            {selecionada?.pai && (
              <span className="mcat-trigger-parent">{selecionada.pai.nome}</span>
            )}
            <span className="mcat-trigger-name">
              {selecionada ? selecionada.categoria.nome : 'Selecionar categoria'}
            </span>
          </div>
        </div>

        <svg
          width={16}
          height={16}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ color: 'var(--muted)', flexShrink: 0 }}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {aberto &&
        alvoPortal &&
        createPortal(
          <div
            className="mcat-backdrop"
            onClick={() => setAberto(false)}
            role="dialog"
            aria-modal="true"
            aria-label={`Selecionar categoria da ${tipoTitulo}`}
          >
            <div className="mcat-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-handle" />
              <div className="mcat-header">
                <div>
                  <h3>
                    {tipoTitulo === 'receita'
                      ? 'Categoria da receita'
                      : 'Categoria da despesa'}
                  </h3>
                  <p className="sheet-sub" style={{ marginBottom: 0 }}>
                    Toque em uma categoria ou subcategoria
                  </p>
                </div>
                <button
                  type="button"
                  className="mcat-close"
                  onClick={() => setAberto(false)}
                  aria-label="Fechar seletor de categorias"
                >
                  ×
                </button>
              </div>

              <div className="mcat-search">
                <IconeBusca size={15} />
                <input
                  type="search"
                  placeholder="Buscar categoria ou subcategoria..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
                {busca && (
                  <button
                    type="button"
                    className="mcat-search-clear"
                    onClick={() => setBusca('')}
                    aria-label="Limpar busca"
                  >
                    ×
                  </button>
                )}
              </div>

              <div className="mcat-groups">
                {gruposFiltrados.length === 0 ? (
                  <div className="mcat-empty">
                    <p>Nenhuma categoria encontrada para &ldquo;{busca}&rdquo;.</p>
                    <button
                      type="button"
                      className="btn-secondary-outline"
                      onClick={() => setBusca('')}
                    >
                      Limpar busca
                    </button>
                  </div>
                ) : (
                  gruposFiltrados.map(({ pai, filhas }) => {
                    const corPai = corSeguraCategoria(pai.cor);
                    const paiAtivo = valor === pai.id;

                    return (
                      <div key={pai.id} className="mcat-group">
                        <button
                          type="button"
                          className={`mcat-parent-btn ${paiAtivo ? 'active' : ''}`}
                          onClick={() => escolher(pai.id)}
                        >
                          <span
                            className="mcat-icon-box"
                            style={{
                              background: `${corPai}22`,
                              color: corPai,
                              borderColor: `${corPai}38`,
                            }}
                          >
                            <IconeCategoriaMobile nome={pai.icone} size={17} />
                          </span>
                          <span className="mcat-parent-name">{pai.nome}</span>
                          {filhas.length > 0 && (
                            <span className="mcat-geral-tag">Geral</span>
                          )}
                          {paiAtivo && (
                            <span className="mcat-check" aria-hidden="true">
                              ✓
                            </span>
                          )}
                        </button>

                        {filhas.length > 0 && (
                          <div className="mcat-children-grid">
                            {filhas.map((filha) => {
                              const corFilha = corSeguraCategoria(filha.cor || pai.cor);
                              const filhaAtiva = valor === filha.id;

                              return (
                                <button
                                  key={filha.id}
                                  type="button"
                                  className={`mcat-child-chip ${filhaAtiva ? 'active' : ''}`}
                                  onClick={() => escolher(filha.id)}
                                >
                                  <span
                                    className="mcat-child-icon"
                                    style={{
                                      background: `${corFilha}22`,
                                      color: corFilha,
                                    }}
                                  >
                                    <IconeCategoriaMobile
                                      nome={filha.icone}
                                      size={13}
                                    />
                                  </span>
                                  <span className="mcat-child-name">
                                    {filha.nome}
                                  </span>
                                  {filhaAtiva && (
                                    <span className="mcat-check" aria-hidden="true">
                                      ✓
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          alvoPortal
        )}
    </>
  );
};

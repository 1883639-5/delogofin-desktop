import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Categoria } from '@/compartilhado/tipos';
import {
  agruparCategorias,
  corSeguraCategoria,
  filtrarGruposCategorias,
  obterCategoriaSelecionada,
  rotuloClassificacao,
} from '@/dominio/categoriasSeletor';
import { IconCheck, IconClose, IconeCategoria } from '@/renderer/componentes/Icones';

interface SeletorCategoriaDesktopProps {
  id?: string;
  categorias: Categoria[];
  valor: string;
  placeholder?: string;
  mostrarClassificacao?: boolean;
  permitirVazio?: boolean;
  rotuloVazio?: string;
  onChange: (novoId: string) => void;
}

interface PosicaoPopover {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function SeletorCategoriaDesktop({
  id,
  categorias,
  valor,
  placeholder = 'Escolher categoria / subcategoria',
  mostrarClassificacao = false,
  permitirVazio = false,
  rotuloVazio = 'Sem categoria',
  onChange,
}: SeletorCategoriaDesktopProps) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [pos, setPos] = useState<PosicaoPopover | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const inputBuscaRef = useRef<HTMLInputElement | null>(null);

  const grupos = useMemo(() => agruparCategorias(categorias), [categorias]);
  const gruposFiltrados = useMemo(
    () => filtrarGruposCategorias(grupos, busca),
    [grupos, busca]
  );

  const selecionada = useMemo(
    () => obterCategoriaSelecionada(categorias, valor),
    [categorias, valor]
  );

  const calcularPosicao = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(vw - 24, Math.max(rect.width, 380));
    const left = Math.max(12, Math.min(rect.left, vw - width - 12));

    const espacoAbaixo = vh - rect.bottom - 12;
    const espacoAcima = rect.top - 12;
    const abrirAcima = espacoAbaixo < 290 && espacoAcima > espacoAbaixo;

    if (abrirAcima) {
      const maxHeight = Math.max(220, Math.min(400, espacoAcima));
      const top = Math.max(12, rect.top - maxHeight - 6);
      setPos({ top, left, width, maxHeight });
    } else {
      const maxHeight = Math.max(220, Math.min(400, espacoAbaixo));
      const top = rect.bottom + 6;
      setPos({ top, left, width, maxHeight });
    }
  };

  useLayoutEffect(() => {
    if (!aberto) return;
    calcularPosicao();
    const idFrame = window.requestAnimationFrame(() => {
      inputBuscaRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(idFrame);
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setAberto(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false);
        triggerRef.current?.focus();
      }
    };
    const handleResize = () => calcularPosicao();

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleResize, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleResize, true);
    };
  }, [aberto]);

  const selecionar = (novoId: string) => {
    onChange(novoId);
    setBusca('');
    setAberto(false);
  };

  const handleBuscaKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const primeiro = gruposFiltrados[0];
      if (primeiro) {
        selecionar(primeiro.filhas[0]?.id ?? primeiro.pai.id);
      }
    }
  };

  const corSelecionada = selecionada
    ? corSeguraCategoria(selecionada.categoria.cor)
    : '#648299';
  const classSelecionada = selecionada && mostrarClassificacao
    ? rotuloClassificacao(selecionada.categoria.classificacao)
    : null;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`dcat-trigger ${aberto ? 'open' : ''}`}
        onClick={() => {
          if (aberto) {
            setAberto(false);
          } else {
            setBusca('');
            setAberto(true);
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={aberto}
      >
        <div className="dcat-trigger-left">
          <span
            className="dcat-icon-box"
            style={{
              background: `${corSelecionada}22`,
              color: corSelecionada,
              borderColor: `${corSelecionada}38`,
            }}
          >
            <IconeCategoria
              nome={selecionada?.categoria.icone ?? 'tag'}
              size={15}
            />
          </span>
          <span className={`dcat-trigger-text ${selecionada ? '' : 'placeholder'}`}>
            {selecionada ? selecionada.rotulo : placeholder}
          </span>
          {classSelecionada && (
            <span className="dcat-class-pill">{classSelecionada}</span>
          )}
        </div>

        <div className="dcat-trigger-right">
          {permitirVazio && valor && (
            <span
              role="button"
              tabIndex={-1}
              className="dcat-clear"
              title="Limpar categoria"
              aria-label="Limpar categoria"
              onClick={(e) => {
                e.stopPropagation();
                selecionar('');
              }}
            >
              <IconClose size={13} />
            </span>
          )}
          <svg
            width={15}
            height={15}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ color: 'var(--muted)', flexShrink: 0 }}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </div>
      </button>

      {aberto &&
        pos &&
        createPortal(
          <div
            ref={popoverRef}
            className="dcat-popover"
            role="listbox"
            style={{
              top: pos.top,
              left: pos.left,
              width: pos.width,
              maxHeight: pos.maxHeight,
            }}
          >
            <div className="dcat-search">
              <svg
                width={14}
                height={14}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={inputBuscaRef}
                type="search"
                placeholder="Buscar categoria ou subcategoria..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={handleBuscaKeyDown}
              />
              {busca && (
                <button
                  type="button"
                  className="dcat-clear"
                  onClick={() => setBusca('')}
                  aria-label="Limpar busca"
                >
                  <IconClose size={12} />
                </button>
              )}
            </div>

            {permitirVazio && !busca && (
              <button
                type="button"
                className={`dcat-vazio-btn ${valor === '' ? 'active' : ''}`}
                onClick={() => selecionar('')}
              >
                <span>{rotuloVazio}</span>
                {valor === '' && <IconCheck size={14} />}
              </button>
            )}

            <div className="dcat-groups">
              {gruposFiltrados.length === 0 ? (
                <div className="dcat-empty">
                  <span>Nenhuma categoria encontrada para &ldquo;{busca}&rdquo;.</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setBusca('')}
                  >
                    Limpar busca
                  </button>
                </div>
              ) : (
                gruposFiltrados.map(({ pai, filhas }) => {
                  const corPai = corSeguraCategoria(pai.cor);
                  const paiAtivo = valor === pai.id;
                  const classPai = mostrarClassificacao
                    ? rotuloClassificacao(pai.classificacao)
                    : null;

                  return (
                    <div key={pai.id} className="dcat-group">
                      <button
                        type="button"
                        className={`dcat-parent-btn ${paiAtivo ? 'active' : ''}`}
                        onClick={() => selecionar(pai.id)}
                      >
                        <span
                          className="dcat-icon-box"
                          style={{
                            background: `${corPai}22`,
                            color: corPai,
                            borderColor: `${corPai}38`,
                          }}
                        >
                          <IconeCategoria nome={pai.icone} size={15} />
                        </span>
                        <span className="dcat-parent-name">{pai.nome}</span>
                        {filhas.length > 0 && (
                          <span className="dcat-geral-tag">Geral</span>
                        )}
                        {classPai && (
                          <span className="dcat-class-pill">{classPai}</span>
                        )}
                        {paiAtivo && (
                          <span style={{ color: 'var(--accent)', display: 'grid' }}>
                            <IconCheck size={14} />
                          </span>
                        )}
                      </button>

                      {filhas.length > 0 && (
                        <div className="dcat-children-grid">
                          {filhas.map((filha) => {
                            const corFilha = corSeguraCategoria(
                              filha.cor || pai.cor
                            );
                            const filhaAtiva = valor === filha.id;

                            return (
                              <button
                                key={filha.id}
                                type="button"
                                className={`dcat-child-chip ${filhaAtiva ? 'active' : ''}`}
                                onClick={() => selecionar(filha.id)}
                              >
                                <span
                                  className="dcat-child-icon"
                                  style={{
                                    background: `${corFilha}22`,
                                    color: corFilha,
                                  }}
                                >
                                  <IconeCategoria nome={filha.icone} size={13} />
                                </span>
                                <span className="dcat-child-name">
                                  {filha.nome}
                                </span>
                                {filhaAtiva && (
                                  <span
                                    style={{
                                      color: 'var(--accent)',
                                      display: 'grid',
                                      flexShrink: 0,
                                    }}
                                  >
                                    <IconCheck size={13} />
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
          </div>,
          document.body
        )}
    </>
  );
}

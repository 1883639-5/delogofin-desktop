import React, { useState } from 'react';
import type { Categoria, ClassificacaoGasto, TipoCategoria } from '@/compartilhado/tipos';
import { api } from '@/renderer/api';
import { IconClose, IconPlus, IconTrash } from '@/renderer/componentes/Icones';

interface CategoriasPageProps {
  categorias: Categoria[];
  onRecarregar: (msg?: string) => void;
  onErro: (msg: string) => void;
}

export function CategoriasPage({ categorias, onRecarregar, onErro }: CategoriasPageProps) {
  const [modalAberto, setModalAberto] = useState(false);
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<TipoCategoria>('despesa');
  const [classificacao, setClassificacao] = useState<ClassificacaoGasto>('ajustavel');
  const [cor, setCor] = useState('#1F6F5C');
  const [salvando, setSalvando] = useState(false);

  const essenciais = categorias.filter((c) => c.tipo === 'despesa' && c.classificacao === 'essencial');
  const ajustaveis = categorias.filter((c) => c.tipo === 'despesa' && c.classificacao === 'ajustavel');
  const superfluas = categorias.filter((c) => c.tipo === 'despesa' && c.classificacao === 'superfluo');
  const receitas = categorias.filter((c) => c.tipo === 'receita');

  async function criarCategoria(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      await api.criarCategoria({
        nome,
        tipo,
        cor,
        icone: 'tag',
        classificacao: tipo === 'receita' ? null : classificacao,
      });
      setModalAberto(false);
      setNome('');
      onRecarregar('Categoria criada com sucesso.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao criar categoria.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(cat: Categoria) {
    if (!window.confirm(`Excluir a categoria "${cat.nome}"?`)) return;
    try {
      await api.excluirCategoria(cat.id);
      onRecarregar('Categoria excluída.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao excluir categoria.');
    }
  }

  function renderGrupo(titulo: string, subtitulo: string, lista: Categoria[], classeTag?: string) {
    return (
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{titulo}</h2>
            <div className="card-subtitle">{subtitulo}</div>
          </div>
          <span className={`tag ${classeTag ?? ''}`}>{lista.length}</span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {lista.map((c) => (
            <div
              key={c.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 12px',
                borderRadius: 10,
                border: '1px solid var(--line)',
                background: 'var(--surface-2)',
              }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: c.cor,
                }}
              />
              <span style={{ fontWeight: 600, fontSize: 13.5 }}>{c.nome}</span>
              {!c.padrao && (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  style={{ width: 22, height: 22 }}
                  onClick={() => excluir(c)}
                  title="Excluir categoria personalizada"
                >
                  <IconTrash size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Categorias</h1>
          <div className="page-subtitle">
            Classificação usada no termômetro e pelo Consultor de IA (Essencial, Ajustável e Supérfluo)
          </div>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setModalAberto(true)}>
          <IconPlus size={14} /> Nova categoria
        </button>
      </header>

      <div className="grid-2">
        {renderGrupo('Despesas essenciais', 'Moradia, mercado, contas básicas, saúde', essenciais, 'essencial')}
        {renderGrupo('Despesas ajustáveis', 'Podem ser reduzidas com disciplina', ajustaveis, 'ajustavel')}
        {renderGrupo('Despesas supérfluas', 'Primeiros alvos de corte do Consultor de IA', superfluas, 'superfluo')}
        {renderGrupo('Receitas', 'Fontes de entrada de dinheiro', receitas, 'essencial')}
      </div>

      {modalAberto && (
        <div className="modal-backdrop" onClick={() => setModalAberto(false)}>
          <div className="modal-panel" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Nova categoria</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setModalAberto(false)}
              >
                <IconClose />
              </button>
            </div>

            <form className="form-grid" onSubmit={criarCategoria}>
              <div className="field">
                <label htmlFor="cat-nome">Nome</label>
                <input
                  id="cat-nome"
                  className="input"
                  placeholder="Ex.: Academia, Manutenção carro..."
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="cat-tipo">Tipo</label>
                  <select
                    id="cat-tipo"
                    className="select"
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value as TipoCategoria)}
                  >
                    <option value="despesa">Despesa</option>
                    <option value="receita">Receita</option>
                  </select>
                </div>

                {tipo === 'despesa' && (
                  <div className="field">
                    <label htmlFor="cat-class">Classificação</label>
                    <select
                      id="cat-class"
                      className="select"
                      value={classificacao}
                      onChange={(e) => setClassificacao(e.target.value as ClassificacaoGasto)}
                    >
                      <option value="essencial">Essencial</option>
                      <option value="ajustavel">Ajustável</option>
                      <option value="superfluo">Supérfluo</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="field">
                <label htmlFor="cat-cor">Cor</label>
                <input
                  id="cat-cor"
                  type="color"
                  className="input"
                  style={{ height: 42, padding: 4 }}
                  value={cor}
                  onChange={(e) => setCor(e.target.value)}
                />
              </div>

              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalAberto(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={salvando}>
                  {salvando ? 'Salvando...' : 'Criar categoria'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

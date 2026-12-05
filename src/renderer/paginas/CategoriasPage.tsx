import React, { useMemo, useState } from 'react';
import type { Categoria, ClassificacaoGasto, TipoCategoria } from '@/compartilhado/tipos';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import {
  ICONES_CATEGORIA_DISPONIVEIS,
  IconClose,
  IconEdit,
  IconPlus,
  IconTrash,
  IconeCategoria,
} from '@/renderer/componentes/Icones';

interface CategoriasPageProps {
  categorias: Categoria[];
  onRecarregar: (msg?: string) => void;
  onErro: (msg: string) => void;
}

const CORES_SUGERIDAS = [
  '#1F6F5C',
  '#2A6B84',
  '#476C9B',
  '#5C4D7D',
  '#D48A27',
  '#B97A24',
  '#C9473D',
  '#E2553F',
  '#A83226',
  '#3D5467',
];

function rotuloClassificacao(c: ClassificacaoGasto | null): string {
  if (c === 'essencial') return 'Essencial';
  if (c === 'ajustavel') return 'Ajustável';
  if (c === 'superfluo') return 'Supérfluo';
  return 'Receita';
}

export function CategoriasPage({ categorias, onRecarregar, onErro }: CategoriasPageProps) {
  const [abaTipo, setAbaTipo] = useState<TipoCategoria>('despesa');
  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState<Categoria | null>(null);

  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<TipoCategoria>('despesa');
  const [parentId, setParentId] = useState<string>('');
  const [icone, setIcone] = useState('tag');
  const [classificacao, setClassificacao] = useState<ClassificacaoGasto>('ajustavel');
  const [cor, setCor] = useState('#1F6F5C');
  const [limiteTexto, setLimiteTexto] = useState('');
  const [salvando, setSalvando] = useState(false);

  const raizesDoTipo = useMemo(
    () =>
      categorias
        .filter((c) => c.tipo === abaTipo && !c.parentId)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })),
    [categorias, abaTipo]
  );

  const filhasPorPai = useMemo(() => {
    const map = new Map<string, Categoria[]>();
    for (const c of categorias) {
      if (c.tipo === abaTipo && c.parentId) {
        const arr = map.get(c.parentId) ?? [];
        arr.push(c);
        map.set(c.parentId, arr);
      }
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
    }
    return map;
  }, [categorias, abaTipo]);

  const paisDisponiveisModal = useMemo(
    () =>
      categorias
        .filter((c) => c.tipo === tipo && !c.parentId && c.id !== editando?.id)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })),
    [categorias, tipo, editando?.id]
  );

  const editandoTemFilhas = useMemo(() => {
    if (!editando) return false;
    return categorias.some((c) => c.parentId === editando.id);
  }, [categorias, editando]);

  function abrirNovaCategoria(paiPreset?: Categoria) {
    setEditando(null);
    setNome('');
    const novoTipo = paiPreset ? paiPreset.tipo : abaTipo;
    setTipo(novoTipo);
    setParentId(paiPreset ? paiPreset.id : '');
    setIcone(paiPreset ? paiPreset.icone : novoTipo === 'receita' ? 'wallet' : 'tag');
    setClassificacao(paiPreset?.classificacao ?? 'ajustavel');
    setCor(paiPreset?.cor ?? '#1F6F5C');
    setLimiteTexto('');
    setModalAberto(true);
  }

  function abrirEdicao(cat: Categoria) {
    setEditando(cat);
    setNome(cat.nome);
    setTipo(cat.tipo);
    setParentId(cat.parentId ?? '');
    setIcone(cat.icone || 'tag');
    setClassificacao(cat.classificacao ?? 'ajustavel');
    setCor(cat.cor || '#1F6F5C');
    setLimiteTexto(cat.limiteMensal ? formatarMoedaSemSimbolo(cat.limiteMensal) : '');
    setModalAberto(true);
  }

  async function salvarCategoria(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      let limiteMensal: number | null = null;
      if (tipo === 'despesa' && limiteTexto.trim()) {
        const parsed = parsearCentavos(limiteTexto);
        if (!parsed || parsed <= 0) {
          onErro('Informe um limite mensal válido maior que zero ou deixe em branco.');
          setSalvando(false);
          return;
        }
        limiteMensal = parsed;
      }

      const payload = {
        parentId: parentId || null,
        nome: nome.trim(),
        tipo,
        cor,
        icone,
        classificacao: tipo === 'receita' ? null : classificacao,
        limiteMensal,
      };

      if (editando) {
        await api.editarCategoria({ id: editando.id, ...payload });
        onRecarregar('Categoria atualizada com sucesso.');
      } else {
        await api.criarCategoria(payload);
        onRecarregar(parentId ? 'Subcategoria criada com sucesso.' : 'Categoria criada com sucesso.');
      }
      setModalAberto(false);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao salvar categoria.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(cat: Categoria) {
    const qtdFilhas = categorias.filter((c) => c.parentId === cat.id).length;
    const avisoFilhas =
      qtdFilhas > 0
        ? `\n\nAtenção: as ${qtdFilhas} subcategoria(s) dentro dela também serão removidas (os lançamentos existentes não serão apagados, apenas ficarão sem categoria).`
        : '\n\nOs lançamentos existentes continuarão salvos normalmente (apenas ficarão sem categoria).';

    if (!window.confirm(`Excluir "${cat.nome}"?${avisoFilhas}`)) return;
    try {
      await api.excluirCategoria(cat.id);
      onRecarregar(`"${cat.nome}" excluída.`);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao excluir categoria.');
    }
  }

  const totalSubcategorias = Array.from(filhasPorPai.values()).reduce((a, l) => a + l.length, 0);

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Categorias e subcategorias</h1>
          <div className="page-subtitle">
            Organize suas despesas e receitas em categorias e subcategorias com ícones personalizados · Crie ou edite qualquer item
          </div>
        </div>
        <div className="header-actions">
          <div className="pills">
            <button
              type="button"
              className={`pill ${abaTipo === 'despesa' ? 'ativo' : ''}`}
              onClick={() => setAbaTipo('despesa')}
            >
              Despesas ({raizesDoTipo.length} grupos)
            </button>
            <button
              type="button"
              className={`pill ${abaTipo === 'receita' ? 'ativo' : ''}`}
              onClick={() => setAbaTipo('receita')}
            >
              Receitas
            </button>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => abrirNovaCategoria()}>
            <IconPlus size={14} /> Nova categoria
          </button>
        </div>
      </header>

      <div className="banner" style={{ marginBottom: 16, fontSize: 13 }}>
        <span>
          Exibindo <strong>{raizesDoTipo.length}</strong> categorias principais e{' '}
          <strong>{totalSubcategorias}</strong> subcategorias de {abaTipo === 'despesa' ? 'despesa' : 'receita'}.
          Clique no lápis em qualquer categoria ou subcategoria para renomear, mudar ícone, cor, classificação ou limite mensal.
        </span>
      </div>

      <div className="grid-2">
        {raizesDoTipo.map((pai) => {
          const filhas = filhasPorPai.get(pai.id) ?? [];
          return (
            <section key={pai.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 11,
                      background: pai.cor,
                      color: '#FFFFFF',
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <IconeCategoria nome={pai.icone} size={19} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <h2 className="card-title" style={{ margin: 0 }}>
                        {pai.nome}
                      </h2>
                      {pai.classificacao && (
                        <span className={`tag ${pai.classificacao}`}>
                          {rotuloClassificacao(pai.classificacao)}
                        </span>
                      )}
                      {pai.limiteMensal && (
                        <span className="tag">Teto {formatarMoeda(pai.limiteMensal)}/mês</span>
                      )}
                    </div>
                    <div className="card-subtitle">
                      {filhas.length === 0
                        ? 'Sem subcategorias — clique em + Subcategoria se quiser detalhar'
                        : `${filhas.length} subcategoria(s)`}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => abrirNovaCategoria(pai)}
                    title={`Criar subcategoria dentro de ${pai.nome}`}
                  >
                    <IconPlus size={12} /> Subcategoria
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => abrirEdicao(pai)}
                    title={`Editar ${pai.nome}`}
                  >
                    <IconEdit size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => excluir(pai)}
                    title={`Excluir ${pai.nome}`}
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
              </div>

              {filhas.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {filhas.map((sub) => (
                    <div
                      key={sub.id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 7,
                        padding: '6px 10px',
                        borderRadius: 10,
                        border: '1px solid var(--line)',
                        background: 'var(--surface-2)',
                      }}
                    >
                      <span
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 7,
                          background: `${sub.cor}22`,
                          color: sub.cor,
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <IconeCategoria nome={sub.icone} size={13} />
                      </span>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{sub.nome}</span>
                      {sub.classificacao && sub.classificacao !== pai.classificacao && (
                        <span className={`tag ${sub.classificacao}`} style={{ fontSize: 10.5, padding: '1px 6px' }}>
                          {rotuloClassificacao(sub.classificacao)}
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 22, height: 22 }}
                        onClick={() => abrirEdicao(sub)}
                        title={`Editar subcategoria ${sub.nome}`}
                      >
                        <IconEdit size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 22, height: 22 }}
                        onClick={() => excluir(sub)}
                        title={`Excluir subcategoria ${sub.nome}`}
                      >
                        <IconTrash size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {modalAberto && (
        <div className="modal-backdrop" onClick={() => setModalAberto(false)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 540, maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title">
                {editando
                  ? `Editar ${editando.parentId ? 'subcategoria' : 'categoria'}`
                  : parentId
                    ? 'Nova subcategoria'
                    : 'Nova categoria'}
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setModalAberto(false)}
              >
                <IconClose />
              </button>
            </div>

            <form className="form-grid" onSubmit={salvarCategoria}>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="cat-nome">Nome</label>
                  <input
                    id="cat-nome"
                    className="input"
                    placeholder="Ex.: Alimentação, Cafezinhos, Outras Faturas..."
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                <div className="field">
                  <label htmlFor="cat-pai">Nível / Grupo pai</label>
                  <select
                    id="cat-pai"
                    className="select"
                    value={parentId}
                    disabled={editandoTemFilhas}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setParentId(pid);
                      const pai = categorias.find((c) => c.id === pid);
                      if (pai && !editando) {
                        setCor(pai.cor);
                        if (pai.classificacao) setClassificacao(pai.classificacao);
                      }
                    }}
                  >
                    <option value="">Categoria principal (raiz)</option>
                    {paisDisponiveisModal.map((p) => (
                      <option key={p.id} value={p.id}>
                        Subcategoria de: {p.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="cat-tipo">Tipo</label>
                  <select
                    id="cat-tipo"
                    className="select"
                    value={tipo}
                    disabled={Boolean(parentId) || editandoTemFilhas}
                    onChange={(e) => {
                      const novoTipo = e.target.value as TipoCategoria;
                      setTipo(novoTipo);
                      setParentId('');
                    }}
                  >
                    <option value="despesa">Despesa</option>
                    <option value="receita">Receita</option>
                  </select>
                </div>

                {tipo === 'despesa' ? (
                  <div className="field">
                    <label htmlFor="cat-class">Classificação no Termômetro / IA</label>
                    <select
                      id="cat-class"
                      className="select"
                      value={classificacao}
                      onChange={(e) => setClassificacao(e.target.value as ClassificacaoGasto)}
                    >
                      <option value="essencial">Essencial (necessidade básica)</option>
                      <option value="ajustavel">Ajustável (dá para economizar)</option>
                      <option value="superfluo">Supérfluo (corte prioritário)</option>
                    </select>
                  </div>
                ) : (
                  <div />
                )}
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="cat-cor">Cor de identificação</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      id="cat-cor"
                      type="color"
                      className="input"
                      style={{ width: 48, height: 36, padding: 3 }}
                      value={cor}
                      onChange={(e) => setCor(e.target.value)}
                    />
                    {CORES_SUGERIDAS.map((cHex) => (
                      <button
                        key={cHex}
                        type="button"
                        onClick={() => setCor(cHex)}
                        aria-label={`Cor ${cHex}`}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          background: cHex,
                          border: cor.toLowerCase() === cHex.toLowerCase() ? '2.5px solid var(--ink)' : '1px solid var(--line)',
                        }}
                      />
                    ))}
                  </div>
                </div>

                {tipo === 'despesa' && (
                  <div className="field">
                    <label htmlFor="cat-limite">Limite mensal opcional (R$)</label>
                    <input
                      id="cat-limite"
                      className="input"
                      placeholder="Ex.: 600,00 (ou vazio)"
                      value={limiteTexto}
                      onChange={(e) => setLimiteTexto(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div className="field">
                <label>Ícone ({ICONES_CATEGORIA_DISPONIVEIS.find((i) => i.id === icone)?.label ?? icone})</label>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(38px, 1fr))',
                    gap: 6,
                    maxHeight: 168,
                    overflowY: 'auto',
                    padding: 6,
                    borderRadius: 10,
                    border: '1px solid var(--line)',
                    background: 'var(--surface-2)',
                  }}
                >
                  {ICONES_CATEGORIA_DISPONIVEIS.map((ic) => {
                    const selecionado = icone === ic.id;
                    return (
                      <button
                        key={ic.id}
                        type="button"
                        title={ic.label}
                        onClick={() => setIcone(ic.id)}
                        style={{
                          height: 36,
                          borderRadius: 8,
                          border: selecionado ? `2px solid ${cor}` : '1px solid transparent',
                          background: selecionado ? `${cor}22` : 'var(--surface)',
                          color: selecionado ? cor : 'var(--ink)',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        <IconeCategoria nome={ic.id} size={17} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalAberto(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={salvando}>
                  {salvando ? 'Salvando...' : editando ? 'Salvar alterações' : 'Criar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

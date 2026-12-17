import { useEffect, useState } from 'react';
import type {
  Categoria,
  FiltroExtrato,
  LancamentoEnriquecido,
  ResumoInicio,
} from '@/compartilhado/tipos';
import type { ResultadoExtrato } from '@/dominio/extrato';
import { formatarMesAnoBR } from '@/dominio/datas';
import { formatarMoeda } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import { SeletorMes } from '@/renderer/componentes/SeletorMes';
import { ItemLancamento } from '@/renderer/componentes/ItemLancamento';

interface ExtratoPageProps {
  mesReferencia: string;
  onMudarMes: (mes: string) => void;
  categorias: Categoria[];
  contas: ResumoInicio['contas'];
  cartoes: ResumoInicio['cartoes'];
  versaoRefresh: number;
  onTrocarCategoria: (lancamentoId: string, categoriaId: string | null) => void;
  onConfirmarLancamento: (item: LancamentoEnriquecido) => void;
  onEditarLancamento: (item: LancamentoEnriquecido) => void;
  onExcluirLancamento: (item: LancamentoEnriquecido) => void;
  onNovoLancamento: () => void;
}

const FILTROS: Array<{ id: FiltroExtrato; label: string }> = [
  { id: 'todos', label: 'Todos' },
  { id: 'fixas', label: 'Fixas' },
  { id: 'parceladas', label: 'Parceladas' },
  { id: 'variaveis', label: 'Variáveis' },
  { id: 'receitas', label: 'Receitas' },
  { id: 'transferencias', label: 'Transferências e faturas' },
];

export function ExtratoPage({
  mesReferencia,
  onMudarMes,
  categorias,
  contas,
  cartoes,
  versaoRefresh,
  onTrocarCategoria,
  onConfirmarLancamento,
  onEditarLancamento,
  onExcluirLancamento,
  onNovoLancamento,
}: ExtratoPageProps) {
  const [filtro, setFiltro] = useState<FiltroExtrato>('todos');
  const [origem, setOrigem] = useState<string>('');
  const [busca, setBusca] = useState('');
  const [resultado, setResultado] = useState<ResultadoExtrato | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    setErro(null);
    api
      .obterExtrato(mesReferencia, filtro, busca, origem)
      .then((res) => {
        if (ativo) setResultado(res);
      })
      .catch((err) => {
        if (ativo) {
          setErro(err instanceof Error ? err.message : 'Erro ao carregar extrato.');
        }
      });
    return () => {
      ativo = false;
    };
  }, [mesReferencia, filtro, busca, origem, versaoRefresh]);

  const nomeOrigemSelecionada = (() => {
    if (!origem) return null;
    if (origem.startsWith('conta:')) {
      const id = origem.slice('conta:'.length);
      return contas.find((c) => c.id === id)?.nome ?? null;
    }
    if (origem.startsWith('cartao:')) {
      const id = origem.slice('cartao:'.length);
      const cartao = cartoes.find((c) => c.id === id);
      return cartao ? `Cartão ${cartao.nome}` : null;
    }
    return null;
  })();

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Extrato</h1>
          <div className="page-subtitle">
            Compras no cartão aparecem no mês da fatura · Contas aparecem pela data do movimento
          </div>
        </div>
        <div className="header-actions">
          <SeletorMes mesReferencia={mesReferencia} onMudarMes={onMudarMes} />
        </div>
      </header>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="filtros-bar" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="pills" role="tablist">
            {FILTROS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`pill ${filtro === f.id ? 'ativo' : ''}`}
                onClick={() => setFiltro(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginLeft: 'auto' }}>
            <select
              className="input"
              aria-label="Filtrar por conta ou cartão"
              value={origem}
              onChange={(e) => setOrigem(e.target.value)}
              style={{ minWidth: 210, width: 'auto' }}
            >
              <option value="">Todas as contas e cartões</option>
              {contas.length > 0 && (
                <optgroup label="Contas bancárias e Carteira">
                  {contas.map((c) => (
                    <option key={c.id} value={`conta:${c.id}`}>
                      {c.nome}
                    </option>
                  ))}
                </optgroup>
              )}
              {cartoes.length > 0 && (
                <optgroup label="Cartões de crédito">
                  {cartoes.map((c) => (
                    <option key={c.id} value={`cartao:${c.id}`}>
                      Cartão {c.nome}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <input
              type="search"
              className="search-input"
              placeholder="Buscar descrição ou banco..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
        </div>

        {nomeOrigemSelecionada && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '8px 12px',
              borderRadius: 10,
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
              fontSize: 12.5,
            }}
          >
            <span>
              Filtrando lançamentos de <strong>{nomeOrigemSelecionada}</strong>
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setOrigem('')}
            >
              Mostrar todas as contas
            </button>
          </div>
        )}

        {erro && <div className="banner erro">{erro}</div>}

        {resultado && (
          <div className="grid-3">
            <div className="metrica-box">
              <div className="metrica-rotulo">Receitas filtradas</div>
              <div className="metrica-valor" style={{ color: 'var(--pine)' }}>
                {formatarMoeda(resultado.totalReceitas)}
              </div>
            </div>
            <div className="metrica-box">
              <div className="metrica-rotulo">Despesas filtradas</div>
              <div className="metrica-valor" style={{ color: 'var(--coral)' }}>
                {formatarMoeda(resultado.totalDespesas - resultado.totalEstornos)}
              </div>
            </div>
            <div className="metrica-box">
              <div className="metrica-rotulo">Itens exibidos</div>
              <div className="metrica-valor">{resultado.itens.length}</div>
            </div>
          </div>
        )}

        {!resultado && !erro ? (
          <div className="empty-state">Carregando extrato...</div>
        ) : resultado && resultado.itens.length === 0 ? (
          <div className="empty-state">
            <h3>Nenhum lançamento encontrado</h3>
            <p style={{ margin: 0 }}>
              Não há lançamentos para este filtro em {formatarMesAnoBR(mesReferencia)}.
            </p>
            <button type="button" className="btn btn-lime btn-sm" onClick={onNovoLancamento}>
              + Novo lançamento
            </button>
          </div>
        ) : resultado ? (
          <div className="lanc-lista">
            {resultado.itens.map((item) => (
              <ItemLancamento
                key={item.id}
                item={item}
                categorias={categorias}
                permitirTrocaCategoria
                onTrocarCategoria={onTrocarCategoria}
                onConfirmar={onConfirmarLancamento}
                onEditar={onEditarLancamento}
                onExcluir={onExcluirLancamento}
              />
            ))}
          </div>
        ) : null}
      </section>
    </>
  );
}

import { useEffect, useState } from 'react';
import type { Categoria, FiltroExtrato, LancamentoEnriquecido } from '@/compartilhado/tipos';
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
  versaoRefresh,
  onTrocarCategoria,
  onConfirmarLancamento,
  onEditarLancamento,
  onExcluirLancamento,
  onNovoLancamento,
}: ExtratoPageProps) {
  const [filtro, setFiltro] = useState<FiltroExtrato>('todos');
  const [busca, setBusca] = useState('');
  const [resultado, setResultado] = useState<ResultadoExtrato | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    setErro(null);
    api
      .obterExtrato(mesReferencia, filtro, busca)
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
  }, [mesReferencia, filtro, busca, versaoRefresh]);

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
        <div className="filtros-bar">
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

          <input
            type="search"
            className="search-input"
            placeholder="Buscar descrição ou banco..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>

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

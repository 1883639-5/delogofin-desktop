import type { Categoria, LancamentoEnriquecido } from '@/compartilhado/tipos';
import { formatarDataCurtaBR } from '@/dominio/datas';
import { formatarMoeda } from '@/dominio/dinheiro';
import { IconCheck, IconEdit, IconTrash, IconeCategoria } from './Icones';
import { OpcoesCategoriaSelect } from './OpcoesCategoriaSelect';

interface ItemLancamentoProps {
  item: LancamentoEnriquecido;
  categorias: Categoria[];
  permitirTrocaCategoria?: boolean;
  onTrocarCategoria?: (lancamentoId: string, categoriaId: string | null) => void;
  onConfirmar?: (item: LancamentoEnriquecido) => void;
  onEditar?: (item: LancamentoEnriquecido) => void;
  onExcluir?: (item: LancamentoEnriquecido) => void;
}

export function ItemLancamento({
  item,
  categorias,
  permitirTrocaCategoria = false,
  onTrocarCategoria,
  onConfirmar,
  onEditar,
  onExcluir,
}: ItemLancamentoProps) {
  const corDot =
    item.tipo === 'transferencia' || item.tipo === 'pagamento_fatura'
      ? '#6B7680'
      : item.categoriaCor ?? '#3D5467';

  const sigla =
    item.tipo === 'transferencia'
      ? '⇄'
      : item.tipo === 'pagamento_fatura'
        ? '✓'
        : item.tipo === 'estorno'
          ? '↩'
          : (item.categoriaNome ?? item.descricao).slice(0, 2).toUpperCase();

  const origem =
    item.tipo === 'transferencia'
      ? `${item.contaNome ?? 'Conta'} → ${item.contaDestinoNome ?? 'Conta'}`
      : item.cartaoNome
        ? `${item.cartaoNome} (fatura ${item.faturaMesReferencia ?? ''})`
        : item.contaNome ?? 'Conta';

  const valorClasse =
    item.tipo === 'receita'
      ? 'receita'
      : item.tipo === 'estorno'
        ? 'estorno'
        : item.tipo === 'transferencia' || item.tipo === 'pagamento_fatura'
          ? 'neutro'
          : 'despesa';

  const prefixoValor =
    item.tipo === 'receita' || item.tipo === 'estorno'
      ? '+'
      : item.tipo === 'despesa'
        ? '−'
        : '';

  const categoriasCompativeis =
    item.tipo === 'receita'
      ? categorias.filter((c) => c.tipo === 'receita')
      : item.tipo === 'despesa' || item.tipo === 'estorno'
        ? categorias.filter((c) => c.tipo === 'despesa')
        : [];

  return (
    <div className="lanc-row">
      <div className="lanc-cat-dot" style={{ background: corDot }}>
        {item.tipo !== 'transferencia' && item.tipo !== 'pagamento_fatura' && item.tipo !== 'estorno' && item.categoriaIcone ? (
          <IconeCategoria nome={item.categoriaIcone} size={15} />
        ) : (
          sigla
        )}
      </div>

      <div className="lanc-desc-col">
        <div className="lanc-desc-linha">
          <span className="lanc-desc">{item.descricao}</span>
          {item.parcelaNumero && item.parcelaTotal && (
            <span className="tag parcela">
              {item.parcelaNumero}/{item.parcelaTotal}
            </span>
          )}
          {item.recorrenciaId && <span className="tag">Fixa</span>}
          {item.tipo === 'estorno' && <span className="tag estorno">Estorno</span>}
          {item.status === 'previsto' && <span className="tag previsto">Previsto</span>}
        </div>
        <div className="lanc-meta">
          <span>{formatarDataCurtaBR(item.data)}</span>
          <span>·</span>
          <span>{origem}</span>
          {!permitirTrocaCategoria && item.categoriaNome && (
            <>
              <span>·</span>
              <span>{item.categoriaNome}</span>
            </>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {permitirTrocaCategoria && categoriasCompativeis.length > 0 && onTrocarCategoria && (
          <select
            className="select-inline"
            aria-label={`Categoria de ${item.descricao}`}
            value={item.categoriaId ?? ''}
            onChange={(e) => onTrocarCategoria(item.id, e.target.value || null)}
          >
            <option value="">Sem categoria</option>
            <OpcoesCategoriaSelect categorias={categoriasCompativeis} />
          </select>
        )}

        <div className={`lanc-valor ${valorClasse}`}>
          {prefixoValor}
          {formatarMoeda(item.valor)}
        </div>
      </div>

      <div className="lanc-acoes">
        {item.status === 'previsto' && item.contaId && onConfirmar && (
          <button
            type="button"
            className="btn btn-sm btn-pine"
            onClick={() => onConfirmar(item)}
            title={
              item.tipo === 'receita'
                ? 'Marcar como recebido e escolher a conta'
                : 'Pagar agora e escolher a conta'
            }
          >
            <IconCheck size={13} /> {item.tipo === 'receita' ? 'Recebido' : 'Pagar agora'}
          </button>
        )}
        {onEditar && item.tipo !== 'transferencia' && item.tipo !== 'pagamento_fatura' && (
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => onEditar(item)}
            title="Editar lançamento"
          >
            <IconEdit />
          </button>
        )}
        {onExcluir && (
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => onExcluir(item)}
            title="Excluir lançamento"
          >
            <IconTrash />
          </button>
        )}
      </div>
    </div>
  );
}

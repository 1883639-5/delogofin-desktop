import type { CategoriaMobile } from '@/tipos/sync';

export interface GrupoCategoriaMobile {
  pai: CategoriaMobile;
  filhas: CategoriaMobile[];
}

function compararNomePtBr(a: CategoriaMobile, b: CategoriaMobile): number {
  return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
}

export function normalizarTextoBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Agrupa categorias em Categoria -> Subcategorias para o seletor mobile,
 * promovendo subcategorias órfãs à raiz para nunca ocultar nenhuma opção.
 */
export function agruparCategoriasMobile(
  categorias: CategoriaMobile[]
): GrupoCategoriaMobile[] {
  const idsDisponiveis = new Set(categorias.map((c) => c.id));

  const raizes = categorias
    .filter((c) => !c.parentId || !idsDisponiveis.has(c.parentId))
    .sort(compararNomePtBr);

  const filhasPorPai = new Map<string, CategoriaMobile[]>();
  for (const c of categorias) {
    if (c.parentId && idsDisponiveis.has(c.parentId)) {
      const lista = filhasPorPai.get(c.parentId) ?? [];
      lista.push(c);
      filhasPorPai.set(c.parentId, lista);
    }
  }

  for (const lista of filhasPorPai.values()) {
    lista.sort(compararNomePtBr);
  }

  return raizes.map((pai) => ({
    pai,
    filhas: filhasPorPai.get(pai.id) ?? [],
  }));
}

export function filtrarGruposCategoriasMobile(
  grupos: GrupoCategoriaMobile[],
  busca: string
): GrupoCategoriaMobile[] {
  const termo = normalizarTextoBusca(busca);
  if (!termo) return grupos;

  const resultado: GrupoCategoriaMobile[] = [];
  for (const g of grupos) {
    const paiBate = normalizarTextoBusca(g.pai.nome).includes(termo);
    if (paiBate) {
      resultado.push(g);
      continue;
    }
    const filhasBatidas = g.filhas.filter((f) =>
      normalizarTextoBusca(f.nome).includes(termo)
    );
    if (filhasBatidas.length > 0) {
      resultado.push({ pai: g.pai, filhas: filhasBatidas });
    }
  }
  return resultado;
}

export function formatarRotuloCategoriaSelecionada(
  categorias: CategoriaMobile[],
  categoriaId: string | null
): { categoria: CategoriaMobile; pai: CategoriaMobile | null; rotulo: string } | null {
  if (!categoriaId) return null;
  const categoria = categorias.find((c) => c.id === categoriaId) ?? null;
  if (!categoria) return null;

  const pai = categoria.parentId
    ? (categorias.find((c) => c.id === categoria.parentId) ?? null)
    : null;

  return {
    categoria,
    pai,
    rotulo: pai ? `${pai.nome} › ${categoria.nome}` : categoria.nome,
  };
}

export function obterPrimeiraCategoriaId(
  categorias: CategoriaMobile[]
): string | null {
  return agruparCategoriasMobile(categorias)[0]?.pai.id ?? null;
}

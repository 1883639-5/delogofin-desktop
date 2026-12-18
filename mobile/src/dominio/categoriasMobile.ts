import type { CategoriaMobile } from '@/tipos/sync';

export interface GrupoCategoriaMobile {
  pai: CategoriaMobile;
  filhas: CategoriaMobile[];
}

function compararNomePtBr(a: CategoriaMobile, b: CategoriaMobile): number {
  return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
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

export function obterPrimeiraCategoriaId(
  categorias: CategoriaMobile[]
): string | null {
  return agruparCategoriasMobile(categorias)[0]?.pai.id ?? null;
}

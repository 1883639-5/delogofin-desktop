import type { Categoria, ClassificacaoGasto } from '@/compartilhado/tipos';

export interface GrupoCategoriaDesktop {
  pai: Categoria;
  filhas: Categoria[];
}

function compararNomePtBr(a: Categoria, b: Categoria): number {
  return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
}

export function normalizarTextoBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function corSeguraCategoria(cor?: string | null): string {
  if (typeof cor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cor.trim())) {
    return cor.trim();
  }
  return '#1f8a6e';
}

export function rotuloClassificacao(c: ClassificacaoGasto | null): string | null {
  if (c === 'essencial') return 'Essencial';
  if (c === 'ajustavel') return 'Ajustável';
  if (c === 'superfluo') return 'Supérfluo';
  return null;
}

export function agruparCategorias(categorias: Categoria[]): GrupoCategoriaDesktop[] {
  const idsDisponiveis = new Set(categorias.map((c) => c.id));

  const raizes = categorias
    .filter((c) => !c.parentId || !idsDisponiveis.has(c.parentId))
    .sort(compararNomePtBr);

  const filhasPorPai = new Map<string, Categoria[]>();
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

export function filtrarGruposCategorias(
  grupos: GrupoCategoriaDesktop[],
  busca: string
): GrupoCategoriaDesktop[] {
  const termo = normalizarTextoBusca(busca);
  if (!termo) return grupos;

  const resultado: GrupoCategoriaDesktop[] = [];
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

export function obterCategoriaSelecionada(
  categorias: Categoria[],
  categoriaId: string
): { categoria: Categoria; pai: Categoria | null; rotulo: string } | null {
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

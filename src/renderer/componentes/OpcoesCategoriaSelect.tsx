import type { Categoria } from '@/compartilhado/tipos';

interface OpcoesCategoriaSelectProps {
  categorias: Categoria[];
  mostrarClassificacao?: boolean;
}

/**
 * Renderiza `<optgroup>` e `<option>` organizados por Categoria -> Subcategorias
 * para qualquer `<select>` de categorias do sistema.
 */
export function OpcoesCategoriaSelect({
  categorias,
  mostrarClassificacao = false,
}: OpcoesCategoriaSelectProps) {
  const raizes = categorias
    .filter((c) => !c.parentId)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));

  const filhasPorPai = new Map<string, Categoria[]>();
  for (const c of categorias) {
    if (c.parentId) {
      const arr = filhasPorPai.get(c.parentId) ?? [];
      arr.push(c);
      filhasPorPai.set(c.parentId, arr);
    }
  }
  for (const arr of filhasPorPai.values()) {
    arr.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
  }

  const sufixoClass = (c: Categoria) =>
    mostrarClassificacao && c.classificacao ? ` (${c.classificacao})` : '';

  return (
    <>
      {raizes.map((pai) => {
        const filhas = filhasPorPai.get(pai.id) ?? [];
        if (filhas.length === 0) {
          return (
            <option key={pai.id} value={pai.id}>
              {pai.nome}
              {sufixoClass(pai)}
            </option>
          );
        }
        return (
          <optgroup key={pai.id} label={pai.nome}>
            <option value={pai.id}>
              {pai.nome} (geral){sufixoClass(pai)}
            </option>
            {filhas.map((f) => (
              <option key={f.id} value={f.id}>
                ↳ {f.nome}
                {sufixoClass(f)}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}

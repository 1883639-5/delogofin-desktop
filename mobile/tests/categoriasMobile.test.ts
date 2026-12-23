import { describe, expect, it } from 'vitest';
import {
  agruparCategoriasMobile,
  filtrarGruposCategoriasMobile,
  formatarRotuloCategoriaSelecionada,
  obterPrimeiraCategoriaId,
} from '@/dominio/categoriasMobile';
import type { CategoriaMobile } from '@/tipos/sync';

describe('categoriasMobile', () => {
  it('agrupa subcategorias sob a categoria pai em ordem alfabética pt-BR', () => {
    const categorias: CategoriaMobile[] = [
      { id: 'c-deliv', parentId: 'c-alim', nome: 'Delivery', tipo: 'despesa', icone: 'bike', cor: '#1f8a6e' },
      { id: 'c-transp', parentId: null, nome: 'Transporte', tipo: 'despesa', icone: 'car', cor: '#f4bf58' },
      { id: 'c-alim', parentId: null, nome: 'Alimentação', tipo: 'despesa', icone: 'utensils', cor: '#1f8a6e' },
      { id: 'c-cafe', parentId: 'c-alim', nome: 'Cafezinhos', tipo: 'despesa', icone: 'coffee', cor: '#1f8a6e' },
    ];

    const grupos = agruparCategoriasMobile(categorias);
    expect(grupos.map((g) => g.pai.nome)).toEqual(['Alimentação', 'Transporte']);
    expect(grupos[0].filhas.map((f) => f.nome)).toEqual(['Cafezinhos', 'Delivery']);
    expect(grupos[1].filhas).toEqual([]);
    expect(obterPrimeiraCategoriaId(categorias)).toBe('c-alim');
  });

  it('promove subcategoria órfã para a raiz e aceita categorias legadas sem parentId', () => {
    const categorias: CategoriaMobile[] = [
      { id: 'c-orfa', parentId: 'c-inexistente', nome: 'Comer fora', tipo: 'despesa', icone: 'utensils', cor: '#1f8a6e' },
      { id: 'c-legada', nome: 'Outros', tipo: 'despesa', icone: 'shopping-bag', cor: '#648299' },
    ];

    const grupos = agruparCategoriasMobile(categorias);
    expect(grupos).toHaveLength(2);
    expect(grupos.map((g) => g.pai.id)).toEqual(['c-orfa', 'c-legada']);
    expect(obterPrimeiraCategoriaId([])).toBeNull();
  });

  it('filtra categorias sem acentos e formata rótulo selecionado', () => {
    const categorias: CategoriaMobile[] = [
      { id: 'c-alim', parentId: null, nome: 'Alimentação', tipo: 'despesa', icone: 'utensils', cor: '#1f8a6e' },
      { id: 'c-deliv', parentId: 'c-alim', nome: 'Delivery', tipo: 'despesa', icone: 'bike', cor: '#1f8a6e' },
      { id: 'c-mor', parentId: null, nome: 'Moradia', tipo: 'despesa', icone: 'home', cor: '#496478' },
    ];
    const grupos = agruparCategoriasMobile(categorias);

    const porPai = filtrarGruposCategoriasMobile(grupos, 'alimentacao');
    expect(porPai).toHaveLength(1);
    expect(porPai[0].filhas).toHaveLength(1);

    const porFilha = filtrarGruposCategoriasMobile(grupos, 'deliv');
    expect(porFilha).toHaveLength(1);
    expect(porFilha[0].filhas.map((f) => f.id)).toEqual(['c-deliv']);

    expect(filtrarGruposCategoriasMobile(grupos, 'nada')).toEqual([]);

    expect(formatarRotuloCategoriaSelecionada(categorias, 'c-deliv')?.rotulo).toBe(
      'Alimentação › Delivery'
    );
    expect(formatarRotuloCategoriaSelecionada(categorias, 'c-mor')?.rotulo).toBe(
      'Moradia'
    );
    expect(formatarRotuloCategoriaSelecionada(categorias, null)).toBeNull();
  });
});

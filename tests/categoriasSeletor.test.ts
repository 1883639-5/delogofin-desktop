import { describe, expect, it } from 'vitest';
import type { Categoria } from '@/compartilhado/tipos';
import {
  agruparCategorias,
  filtrarGruposCategorias,
  obterCategoriaSelecionada,
  rotuloClassificacao,
} from '@/dominio/categoriasSeletor';

const CATEGORIAS_TESTE: Categoria[] = [
  {
    id: 'cat-alim',
    parentId: null,
    nome: 'Alimentação',
    tipo: 'despesa',
    icone: 'utensils',
    cor: '#1f8a6e',
    classificacao: 'ajustavel',
    limiteMensal: null,
    padrao: true,
  },
  {
    id: 'cat-deliv',
    parentId: 'cat-alim',
    nome: 'Delivery',
    tipo: 'despesa',
    icone: 'bike',
    cor: '#1f8a6e',
    classificacao: 'superfluo',
    limiteMensal: null,
    padrao: true,
  },
  {
    id: 'cat-cafe',
    parentId: 'cat-alim',
    nome: 'Cafezinhos',
    tipo: 'despesa',
    icone: 'coffee',
    cor: '#1f8a6e',
    classificacao: 'superfluo',
    limiteMensal: null,
    padrao: true,
  },
  {
    id: 'cat-mor',
    parentId: null,
    nome: 'Moradia',
    tipo: 'despesa',
    icone: 'home',
    cor: '#496478',
    classificacao: 'essencial',
    limiteMensal: null,
    padrao: true,
  },
];

describe('categoriasSeletor', () => {
  it('agrupa categorias em pai e filhas ordenadas em pt-BR', () => {
    const grupos = agruparCategorias(CATEGORIAS_TESTE);
    expect(grupos.map((g) => g.pai.nome)).toEqual(['Alimentação', 'Moradia']);
    expect(grupos[0].filhas.map((f) => f.nome)).toEqual(['Cafezinhos', 'Delivery']);
    expect(grupos[1].filhas).toEqual([]);
  });

  it('filtra por nome do pai, apenas pela filha e ignora acentos', () => {
    const grupos = agruparCategorias(CATEGORIAS_TESTE);

    const porPai = filtrarGruposCategorias(grupos, 'alimentacao');
    expect(porPai).toHaveLength(1);
    expect(porPai[0].filhas).toHaveLength(2);

    const porFilha = filtrarGruposCategorias(grupos, 'deliv');
    expect(porFilha).toHaveLength(1);
    expect(porFilha[0].pai.id).toBe('cat-alim');
    expect(porFilha[0].filhas.map((f) => f.id)).toEqual(['cat-deliv']);

    expect(filtrarGruposCategorias(grupos, 'inexistente')).toEqual([]);
  });

  it('formata rótulo de classificação e categoria selecionada com breadcrumb', () => {
    expect(rotuloClassificacao('essencial')).toBe('Essencial');
    expect(rotuloClassificacao('ajustavel')).toBe('Ajustável');
    expect(rotuloClassificacao('superfluo')).toBe('Supérfluo');
    expect(rotuloClassificacao(null)).toBeNull();

    expect(obterCategoriaSelecionada(CATEGORIAS_TESTE, 'cat-deliv')?.rotulo).toBe(
      'Alimentação › Delivery'
    );
    expect(obterCategoriaSelecionada(CATEGORIAS_TESTE, 'cat-mor')?.rotulo).toBe(
      'Moradia'
    );
    expect(obterCategoriaSelecionada(CATEGORIAS_TESTE, '')).toBeNull();
  });
});

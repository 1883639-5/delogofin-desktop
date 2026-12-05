import type { ClassificacaoGasto, TipoCategoria } from '@/compartilhado/tipos';

export interface CategoriaPadraoSeed {
  id: string;
  nome: string;
  tipo: TipoCategoria;
  icone: string;
  cor: string;
  classificacao: ClassificacaoGasto | null;
}

/**
 * As 28 categorias padrão do DelogoFin:
 * - 7 despesas essenciais
 * - 9 despesas ajustáveis
 * - 5 despesas supérfluas
 * - 7 receitas
 */
export const CATEGORIAS_PADRAO: readonly CategoriaPadraoSeed[] = [
  // Despesas essenciais (7)
  { id: 'cat-mercado', nome: 'Mercado', tipo: 'despesa', icone: 'shopping-cart', cor: '#1F6F5C', classificacao: 'essencial' },
  { id: 'cat-moradia', nome: 'Moradia', tipo: 'despesa', icone: 'home', cor: '#2A6B84', classificacao: 'essencial' },
  { id: 'cat-contas-casa', nome: 'Contas da casa', tipo: 'despesa', icone: 'zap', cor: '#3B7A57', classificacao: 'essencial' },
  { id: 'cat-transporte', nome: 'Transporte', tipo: 'despesa', icone: 'bus', cor: '#476C9B', classificacao: 'essencial' },
  { id: 'cat-saude', nome: 'Saúde', tipo: 'despesa', icone: 'heart', cor: '#2D8A6B', classificacao: 'essencial' },
  { id: 'cat-educacao', nome: 'Educação', tipo: 'despesa', icone: 'book', cor: '#365F8A', classificacao: 'essencial' },
  { id: 'cat-seguros', nome: 'Seguros', tipo: 'despesa', icone: 'shield', cor: '#4F6D7A', classificacao: 'essencial' },

  // Despesas ajustáveis (9)
  { id: 'cat-combustivel', nome: 'Combustível', tipo: 'despesa', icone: 'fuel', cor: '#C2851E', classificacao: 'ajustavel' },
  { id: 'cat-restaurantes', nome: 'Restaurantes', tipo: 'despesa', icone: 'utensils', cor: '#D48A27', classificacao: 'ajustavel' },
  { id: 'cat-assinaturas', nome: 'Assinaturas', tipo: 'despesa', icone: 'repeat', cor: '#B97A24', classificacao: 'ajustavel' },
  { id: 'cat-vestuario', nome: 'Vestuário', tipo: 'despesa', icone: 'tag', cor: '#9C7A3C', classificacao: 'ajustavel' },
  { id: 'cat-cuidados', nome: 'Cuidados pessoais', tipo: 'despesa', icone: 'sparkles', cor: '#A8823A', classificacao: 'ajustavel' },
  { id: 'cat-pets', nome: 'Pets', tipo: 'despesa', icone: 'paw', cor: '#8E7745', classificacao: 'ajustavel' },
  { id: 'cat-tarifas', nome: 'Tarifas bancárias', tipo: 'despesa', icone: 'landmark', cor: '#7A6E5D', classificacao: 'ajustavel' },
  { id: 'cat-transf-pessoas', nome: 'Transferência para pessoas', tipo: 'despesa', icone: 'users', cor: '#6B7680', classificacao: 'ajustavel' },
  { id: 'cat-outros', nome: 'Outros', tipo: 'despesa', icone: 'circle-dot', cor: '#6B7680', classificacao: 'ajustavel' },

  // Despesas supérfluas (5)
  { id: 'cat-delivery', nome: 'Delivery', tipo: 'despesa', icone: 'bike', cor: '#E2553F', classificacao: 'superfluo' },
  { id: 'cat-compras-online', nome: 'Compras online', tipo: 'despesa', icone: 'package', cor: '#D64C3B', classificacao: 'superfluo' },
  { id: 'cat-lazer', nome: 'Lazer', tipo: 'despesa', icone: 'ticket', cor: '#C9473D', classificacao: 'superfluo' },
  { id: 'cat-presentes', nome: 'Presentes', tipo: 'despesa', icone: 'gift', cor: '#B84A43', classificacao: 'superfluo' },
  { id: 'cat-juros', nome: 'Juros e encargos', tipo: 'despesa', icone: 'alert-triangle', cor: '#A83226', classificacao: 'superfluo' },

  // Receitas (7)
  { id: 'cat-salario', nome: 'Salário / Renda principal', tipo: 'receita', icone: 'wallet', cor: '#1F6F5C', classificacao: null },
  { id: 'cat-renda-extra', nome: 'Renda extra / Freelance', tipo: 'receita', icone: 'briefcase', cor: '#2A7F68', classificacao: null },
  { id: 'cat-venda', nome: 'Venda / Desapego', tipo: 'receita', icone: 'tag', cor: '#358F74', classificacao: null },
  { id: 'cat-emprestimo', nome: 'Empréstimo recebido', tipo: 'receita', icone: 'landmark', cor: '#4B7D6E', classificacao: null },
  { id: 'cat-rendimentos', nome: 'Rendimentos', tipo: 'receita', icone: 'trending-up', cor: '#1F6F5C', classificacao: null },
  { id: 'cat-reembolso', nome: 'Reembolso', tipo: 'receita', icone: 'rotate-ccw', cor: '#2E7D67', classificacao: null },
  { id: 'cat-outras-receitas', nome: 'Outras receitas', tipo: 'receita', icone: 'plus-circle', cor: '#478772', classificacao: null },
] as const;

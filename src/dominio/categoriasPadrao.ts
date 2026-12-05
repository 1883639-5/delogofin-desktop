import type { Categoria, ClassificacaoGasto, TipoCategoria } from '@/compartilhado/tipos';

export interface CategoriaPadraoSeed {
  id: string;
  parentId: string | null;
  nome: string;
  tipo: TipoCategoria;
  icone: string;
  cor: string;
  classificacao: ClassificacaoGasto | null;
}

/**
 * Árvore padrão de Categorias e Subcategorias do DelogoFin (v2):
 * - 10 Categorias principais de despesa + subcategorias organizadas com ícones
 * - Inclui Cartões / Financeiro -> Outras Faturas (para PIX de faturas externas) e Consignado / Amortização
 * - 7 Categorias de receita (incluindo Salário / Contracheque)
 */
export const CATEGORIAS_PADRAO: readonly CategoriaPadraoSeed[] = [
  // 1. Alimentação
  { id: 'cat-alimentacao', parentId: null, nome: 'Alimentação', tipo: 'despesa', icone: 'utensils', cor: '#D48A27', classificacao: 'ajustavel' },
  { id: 'sub-cafezinhos', parentId: 'cat-alimentacao', nome: 'Cafezinhos', tipo: 'despesa', icone: 'coffee', cor: '#D48A27', classificacao: 'superfluo' },
  { id: 'sub-comer-fora', parentId: 'cat-alimentacao', nome: 'Comer fora', tipo: 'despesa', icone: 'utensils', cor: '#D48A27', classificacao: 'ajustavel' },
  { id: 'cat-delivery', parentId: 'cat-alimentacao', nome: 'Delivery', tipo: 'despesa', icone: 'bike', cor: '#E2553F', classificacao: 'superfluo' },
  { id: 'sub-alimentacao-outros', parentId: 'cat-alimentacao', nome: 'Outros', tipo: 'despesa', icone: 'shopping-bag', cor: '#D48A27', classificacao: 'ajustavel' },

  // 2. Compras/Assinaturas
  { id: 'cat-compras-assinaturas', parentId: null, nome: 'Compras/Assinaturas', tipo: 'despesa', icone: 'shopping-bag', cor: '#B97A24', classificacao: 'ajustavel' },
  { id: 'cat-vestuario', parentId: 'cat-compras-assinaturas', nome: 'Vestuário', tipo: 'despesa', icone: 'shirt', cor: '#9C7A3C', classificacao: 'ajustavel' },
  { id: 'cat-assinaturas', parentId: 'cat-compras-assinaturas', nome: 'Assinaturas', tipo: 'despesa', icone: 'repeat', cor: '#B97A24', classificacao: 'ajustavel' },
  { id: 'sub-eletronicos', parentId: 'cat-compras-assinaturas', nome: 'Eletrônicos', tipo: 'despesa', icone: 'laptop', cor: '#D64C3B', classificacao: 'superfluo' },
  { id: 'cat-presentes', parentId: 'cat-compras-assinaturas', nome: 'Presentes', tipo: 'despesa', icone: 'gift', cor: '#B84A43', classificacao: 'superfluo' },
  { id: 'sub-compras-outros', parentId: 'cat-compras-assinaturas', nome: 'Outros', tipo: 'despesa', icone: 'package', cor: '#B97A24', classificacao: 'superfluo' },

  // 3. Educação
  { id: 'cat-educacao', parentId: null, nome: 'Educação', tipo: 'despesa', icone: 'graduation-cap', cor: '#365F8A', classificacao: 'essencial' },
  { id: 'sub-cursos', parentId: 'cat-educacao', nome: 'Cursos', tipo: 'despesa', icone: 'graduation-cap', cor: '#365F8A', classificacao: 'essencial' },
  { id: 'sub-livros-materiais', parentId: 'cat-educacao', nome: 'Livros/Materiais', tipo: 'despesa', icone: 'book', cor: '#365F8A', classificacao: 'essencial' },
  { id: 'sub-educacao-outros', parentId: 'cat-educacao', nome: 'Outros', tipo: 'despesa', icone: 'file-text', cor: '#365F8A', classificacao: 'ajustavel' },

  // 4. Entretenimento
  { id: 'cat-entretenimento', parentId: null, nome: 'Entretenimento', tipo: 'despesa', icone: 'ticket', cor: '#C9473D', classificacao: 'superfluo' },

  // 5. Moradia
  { id: 'cat-moradia', parentId: null, nome: 'Moradia', tipo: 'despesa', icone: 'home', cor: '#2A6B84', classificacao: 'essencial' },
  { id: 'sub-condominio', parentId: 'cat-moradia', nome: 'Condomínio', tipo: 'despesa', icone: 'building', cor: '#2A6B84', classificacao: 'essencial' },
  { id: 'sub-conta-luz', parentId: 'cat-moradia', nome: 'Conta Luz', tipo: 'despesa', icone: 'zap', cor: '#3B7A57', classificacao: 'essencial' },
  { id: 'sub-financiamento-imob', parentId: 'cat-moradia', nome: 'Financiamento Imobiliário', tipo: 'despesa', icone: 'landmark', cor: '#2A6B84', classificacao: 'essencial' },
  { id: 'sub-internet', parentId: 'cat-moradia', nome: 'Internet', tipo: 'despesa', icone: 'wifi', cor: '#2A6B84', classificacao: 'essencial' },
  { id: 'sub-moradia-impostos', parentId: 'cat-moradia', nome: 'Impostos', tipo: 'despesa', icone: 'file-text', cor: '#2A6B84', classificacao: 'essencial' },
  { id: 'sub-moradia-manutencao', parentId: 'cat-moradia', nome: 'Manutenção', tipo: 'despesa', icone: 'wrench', cor: '#2A6B84', classificacao: 'essencial' },
  { id: 'sub-moveis', parentId: 'cat-moradia', nome: 'Móveis', tipo: 'despesa', icone: 'sofa', cor: '#2A6B84', classificacao: 'ajustavel' },
  { id: 'sub-moradia-outras', parentId: 'cat-moradia', nome: 'Outras', tipo: 'despesa', icone: 'home', cor: '#2A6B84', classificacao: 'essencial' },

  // 6. Juros/Multas
  { id: 'cat-juros', parentId: null, nome: 'Juros/Multas', tipo: 'despesa', icone: 'alert-triangle', cor: '#A83226', classificacao: 'superfluo' },

  // 7. Mercado
  { id: 'cat-mercado', parentId: null, nome: 'Mercado', tipo: 'despesa', icone: 'shopping-cart', cor: '#1F6F5C', classificacao: 'essencial' },

  // 8. Saúde
  { id: 'cat-saude', parentId: null, nome: 'Saúde', tipo: 'despesa', icone: 'heart', cor: '#2D8A6B', classificacao: 'essencial' },
  { id: 'sub-remedios', parentId: 'cat-saude', nome: 'Remédios', tipo: 'despesa', icone: 'pill', cor: '#2D8A6B', classificacao: 'essencial' },
  { id: 'sub-exames-consultas', parentId: 'cat-saude', nome: 'Exames/Consultas', tipo: 'despesa', icone: 'stethoscope', cor: '#2D8A6B', classificacao: 'essencial' },
  { id: 'sub-academia', parentId: 'cat-saude', nome: 'Academia', tipo: 'despesa', icone: 'dumbbell', cor: '#2D8A6B', classificacao: 'ajustavel' },

  // 9. Transporte/Veículo
  { id: 'cat-transporte', parentId: null, nome: 'Transporte/Veículo', tipo: 'despesa', icone: 'car', cor: '#476C9B', classificacao: 'essencial' },
  { id: 'cat-combustivel', parentId: 'cat-transporte', nome: 'Combustível', tipo: 'despesa', icone: 'fuel', cor: '#C2851E', classificacao: 'ajustavel' },
  { id: 'sub-estacionamento', parentId: 'cat-transporte', nome: 'Estacionamento', tipo: 'despesa', icone: 'parking', cor: '#476C9B', classificacao: 'ajustavel' },
  { id: 'sub-ipva-impostos', parentId: 'cat-transporte', nome: 'IPVA/Impostos', tipo: 'despesa', icone: 'file-text', cor: '#476C9B', classificacao: 'essencial' },
  { id: 'sub-veiculo-manutencao', parentId: 'cat-transporte', nome: 'Manutenção/Peças', tipo: 'despesa', icone: 'wrench', cor: '#476C9B', classificacao: 'essencial' },
  { id: 'sub-veiculo-produtos', parentId: 'cat-transporte', nome: 'Produtos', tipo: 'despesa', icone: 'sparkles', cor: '#476C9B', classificacao: 'ajustavel' },
  { id: 'cat-seguros', parentId: 'cat-transporte', nome: 'Seguro', tipo: 'despesa', icone: 'shield', cor: '#4F6D7A', classificacao: 'essencial' },
  { id: 'sub-uber', parentId: 'cat-transporte', nome: 'Uber', tipo: 'despesa', icone: 'car', cor: '#476C9B', classificacao: 'ajustavel' },

  // 10. Cartões / Financeiro (inclui Outras Faturas para PIX de faturas externas e amortizações)
  { id: 'cat-financeiro', parentId: null, nome: 'Cartões / Financeiro', tipo: 'despesa', icone: 'credit-card', cor: '#5C4D7D', classificacao: 'ajustavel' },
  { id: 'sub-outras-faturas', parentId: 'cat-financeiro', nome: 'Outras Faturas', tipo: 'despesa', icone: 'credit-card', cor: '#5C4D7D', classificacao: 'ajustavel' },
  { id: 'cat-tarifas', parentId: 'cat-financeiro', nome: 'Tarifas Bancárias', tipo: 'despesa', icone: 'landmark', cor: '#7A6E5D', classificacao: 'ajustavel' },
  { id: 'sub-consignado-amortizacao', parentId: 'cat-financeiro', nome: 'Quitação / Amortização Consignado', tipo: 'despesa', icone: 'percent', cor: '#1F6F5C', classificacao: 'essencial' },

  // Receitas (7)
  { id: 'cat-salario', parentId: null, nome: 'Salário / Contracheque', tipo: 'receita', icone: 'wallet', cor: '#1F6F5C', classificacao: null },
  { id: 'cat-renda-extra', parentId: null, nome: 'Renda extra / Freelance', tipo: 'receita', icone: 'briefcase', cor: '#2A7F68', classificacao: null },
  { id: 'cat-venda', parentId: null, nome: 'Venda / Desapego', tipo: 'receita', icone: 'tag', cor: '#358F74', classificacao: null },
  { id: 'cat-emprestimo', parentId: null, nome: 'Empréstimo recebido', tipo: 'receita', icone: 'landmark', cor: '#4B7D6E', classificacao: null },
  { id: 'cat-rendimentos', parentId: null, nome: 'Rendimentos', tipo: 'receita', icone: 'trending-up', cor: '#1F6F5C', classificacao: null },
  { id: 'cat-reembolso', parentId: null, nome: 'Reembolso', tipo: 'receita', icone: 'rotate-ccw', cor: '#2E7D67', classificacao: null },
  { id: 'cat-outras-receitas', parentId: null, nome: 'Outras receitas', tipo: 'receita', icone: 'plus-circle', cor: '#478772', classificacao: null },
] as const;

/**
 * Mapeia IDs das categorias padrão antigas (v1) que deixaram de existir como IDs próprios
 * para as novas categorias/subcategorias correspondentes (v2), garantindo zero perda de vínculo.
 */
export const MAPA_MIGRACAO_CATEGORIAS_V1: Readonly<Record<string, string>> = {
  'cat-contas-casa': 'sub-conta-luz',
  'cat-restaurantes': 'sub-comer-fora',
  'cat-cuidados': 'sub-compras-outros',
  'cat-pets': 'sub-compras-outros',
  'cat-transf-pessoas': 'cat-financeiro',
  'cat-outros': 'sub-compras-outros',
  'cat-compras-online': 'sub-compras-outros',
  'cat-lazer': 'cat-entretenimento',
};

export function formatarRotaCategoria(
  cat: Categoria,
  mapa: ReadonlyMap<string, Categoria>
): string {
  if (!cat.parentId) return cat.nome;
  const pai = mapa.get(cat.parentId);
  return pai ? `${pai.nome} › ${cat.nome}` : cat.nome;
}

export function ordenarCategoriasHierarquicamente(categorias: Categoria[]): Categoria[] {
  const mapa = new Map(categorias.map((c) => [c.id, c]));
  return [...categorias].sort((a, b) => {
    if (a.tipo !== b.tipo) return a.tipo.localeCompare(b.tipo);
    const nomeA = formatarRotaCategoria(a, mapa);
    const nomeB = formatarRotaCategoria(b, mapa);
    return nomeA.localeCompare(nomeB, 'pt-BR', { sensitivity: 'base' });
  });
}

import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { ServicosDelogoFin } from '../src/main/servicos';

const DATA_DIR =
  process.env.DELOGOFIN_DEV_DATA ??
  path.join(os.tmpdir(), 'delogofin-dev-preview');

fs.rmSync(DATA_DIR, { recursive: true, force: true });

const servicos = new ServicosDelogoFin({
  diretorioDados: DATA_DIR,
  abrirNavegador: () => undefined,
});

const repo = servicos.getRepositorio();
const hoje = repo.hoje();
const mesAtual = hoje.slice(0, 7);

repo.atualizarConfig({
  nome: 'Jefferson',
  rendaReferencia: 650000,
  nomeDispositivo: 'PC-Casa-Windows',
});

const mp = repo.criarConta({
  nome: 'Mercado Pago',
  banco: 'mercadopago',
  tipo: 'corrente',
  saldoInicial: 185000,
  dataSaldoInicial: `${mesAtual}-01`,
});

const bb = repo.criarConta({
  nome: 'Banco do Brasil',
  banco: 'bb',
  tipo: 'corrente',
  saldoInicial: 42000,
  dataSaldoInicial: `${mesAtual}-01`,
});

const ccBradesco = repo.criarCartao({
  nome: 'Bradesco Visa',
  banco: 'bradesco',
  bandeira: 'visa',
  limite: 600000,
  diaFechamento: 28,
  diaVencimento: 5,
  contaPagamentoId: mp.id,
});

const ccMp = repo.criarCartao({
  nome: 'Mercado Pago Crédito',
  banco: 'mercadopago',
  bandeira: 'visa',
  limite: 400000,
  diaFechamento: 15,
  diaVencimento: 22,
  contaPagamentoId: mp.id,
});

// Renda do mês
repo.criarLancamento({
  modo: 'receita',
  descricao: 'Salário mensal',
  valor: 620000,
  data: `${mesAtual}-05`,
  contaId: mp.id,
  categoriaId: 'cat-salario',
});

// Fixas
repo.criarLancamento({
  modo: 'despesa',
  descricao: 'Aluguel apartamento',
  valor: 195000,
  data: `${mesAtual}-08`,
  contaId: mp.id,
  categoriaId: 'cat-moradia',
  repetir: true,
  duracaoRecorrencia: '12',
});

repo.criarLancamento({
  modo: 'despesa',
  descricao: 'Internet Fibra',
  valor: 11990,
  data: `${mesAtual}-10`,
  contaId: bb.id,
  categoriaId: 'cat-contas-casa',
  repetir: true,
  duracaoRecorrencia: 'sempre',
});

// Variáveis
repo.criarLancamento({
  modo: 'despesa',
  descricao: 'Supermercado Assaí',
  valor: 68450,
  data: `${mesAtual}-03`,
  contaId: mp.id,
  categoriaId: 'cat-mercado',
});

// Compras no cartão (inclusive parcelada)
repo.criarLancamento({
  modo: 'cartao',
  descricao: 'Notebook trabalho',
  valor: 389900,
  data: `${mesAtual}-02`,
  cartaoId: ccMp.id,
  categoriaId: 'cat-compras-online',
  parcelas: 10,
});

repo.criarLancamento({
  modo: 'cartao',
  descricao: 'iFood fim de semana',
  valor: 14890,
  data: `${mesAtual}-04`,
  cartaoId: ccMp.id,
  categoriaId: 'cat-delivery',
  parcelas: 1,
});

repo.criarLancamento({
  modo: 'cartao',
  descricao: 'Farmácia São Paulo',
  valor: 18990,
  data: `${mesAtual}-04`,
  cartaoId: ccBradesco.id,
  categoriaId: 'cat-saude',
  parcelas: 1,
});

// Dívida e meta de exemplo (Etapa 3)
servicos.consultor.criarDivida({
  nome: 'Empréstimo Banco do Brasil',
  tipo: 'emprestimo',
  saldo: 480000,
  jurosMensalBps: 490,
  pagamentoMinimo: 42000,
  diaVencimento: 12,
});

servicos.consultor.criarMeta({
  nome: 'Reserva de emergência',
  valorAlvo: 1000000,
  valorAtual: 185000,
  prazo: '2027-12-31',
});

// Limites mensais de exemplo (Etapa 4)
repo.definirLimiteCategoria('cat-delivery', 12000);
repo.definirLimiteCategoria('cat-mercado', 80000);

repo.fechar();
console.log(`Dados demo populados em ${DATA_DIR}`);

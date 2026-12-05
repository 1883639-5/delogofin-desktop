import { describe, expect, it } from 'vitest';
import { RepositorioDelogoFin } from '@/main/db/repositorio';

function criarRepoEmMemoria(dataIso = '2026-12-10T15:00:00.000Z') {
  let atual = new Date(dataIso);
  const repo = new RepositorioDelogoFin(':memory:', { agora: () => atual });
  return {
    repo,
    avancarTempo(novaIso: string) {
      atual = new Date(novaIso);
    },
  };
}

describe('Repositório SQLite — Critérios de aceite end-to-end', () => {
  it('semeia 28 categorias padrão e perfil único com provedor Gemini', () => {
    const { repo } = criarRepoEmMemoria();
    expect(repo.listarCategorias()).toHaveLength(28);
    const cfg = repo.obterConfig();
    expect(cfg.provedorIa).toBe('gemini');
    expect(cfg.tomIa).toBe('rigido');
    repo.fechar();
  });

  it('compra de R$ 189,90 em 10/12 no cartão (fecha 28, vence 5) cai na fatura de janeiro', () => {
    const { repo } = criarRepoEmMemoria('2026-12-10T15:00:00.000Z');
    const cc = repo.criarCartao({
      nome: 'Bradesco Visa',
      banco: 'bradesco',
      bandeira: 'visa',
      limite: 500000,
      diaFechamento: 28,
      diaVencimento: 5,
      contaPagamentoId: null,
    });

    repo.criarLancamento({
      modo: 'cartao',
      descricao: 'Mercado Livre',
      valor: 18990,
      data: '2026-12-10',
      cartaoId: cc.id,
      categoriaId: 'cat-compras-online',
      parcelas: 1,
    });

    const faturas = repo.listarFaturasComTotaisPorCartao(cc.id);
    expect(faturas).toHaveLength(1);
    expect(faturas[0].mesReferencia).toBe('2027-01');
    expect(faturas[0].totalLiquido).toBe(18990);

    // No extrato de dezembro não aparece; no de janeiro aparece!
    expect(repo.obterExtrato('2026-12', 'todos').itens).toHaveLength(0);
    expect(repo.obterExtrato('2027-01', 'todos').itens).toHaveLength(1);
    repo.fechar();
  });

  it('10x de R$ 3.899,00 em 10/12: 1/10 em jan/2027, 10/10 em out/2027, nada em nov/2027 e compromete limite total', () => {
    const { repo } = criarRepoEmMemoria('2026-12-10T15:00:00.000Z');
    const cc = repo.criarCartao({
      nome: 'Mercado Pago',
      banco: 'mercadopago',
      bandeira: 'visa',
      limite: 600000,
      diaFechamento: 28,
      diaVencimento: 5,
      contaPagamentoId: null,
    });

    const { lancamentosCriados } = repo.criarLancamento({
      modo: 'cartao',
      descricao: 'Notebook',
      valor: 389900,
      data: '2026-12-10',
      cartaoId: cc.id,
      categoriaId: 'cat-compras-online',
      parcelas: 10,
    });

    expect(lancamentosCriados).toHaveLength(10);
    const faturas = repo.listarFaturasComTotaisPorCartao(cc.id);
    expect(faturas.map((f) => f.mesReferencia)).toEqual([
      '2027-01', '2027-02', '2027-03', '2027-04', '2027-05',
      '2027-06', '2027-07', '2027-08', '2027-09', '2027-10',
    ]);
    expect(repo.obterExtrato('2027-11', 'todos').itens).toHaveLength(0);

    // Limite real comprometido deve refletir TODAS as 10 parcelas (R$ 3.899,00)
    const inicio = repo.obterResumoInicio('2027-01');
    expect(inicio.cartoes[0].limiteCalculado.comprometido).toBe(389900);
    expect(inicio.cartoes[0].limiteCalculado.disponivel).toBe(210100);
    repo.fechar();
  });

  it('recorrente de R$ 119,90 por 12 meses: editar "este e os próximos" em março preserva fevereiro', () => {
    const { repo } = criarRepoEmMemoria('2026-12-05T15:00:00.000Z');
    const conta = repo.criarConta({
      nome: 'Caixa',
      banco: 'caixa',
      tipo: 'corrente',
      saldoInicial: 100000,
      dataSaldoInicial: '2026-12-01',
    });

    const { lancamentosCriados } = repo.criarLancamento({
      modo: 'despesa',
      descricao: 'Internet fibra',
      valor: 11990,
      data: '2026-12-10',
      contaId: conta.id,
      categoriaId: 'cat-contas-casa',
      repetir: true,
      duracaoRecorrencia: '12',
    });

    expect(lancamentosCriados).toHaveLength(12);
    expect(lancamentosCriados[0].data).toBe('2026-12-10');
    expect(lancamentosCriados[11].data).toBe('2027-11-10');

    const marco = lancamentosCriados.find((l) => l.data === '2027-03-10')!;
    repo.editarLancamento({
      id: marco.id,
      descricao: 'Internet fibra',
      valor: 12990,
      data: marco.data,
      categoriaId: 'cat-contas-casa',
      escopo: 'este_e_proximos',
    });

    const fev = repo.obterExtrato('2027-02', 'todos').itens[0];
    const mar = repo.obterExtrato('2027-03', 'todos').itens[0];
    const nov = repo.obterExtrato('2027-11', 'todos').itens[0];

    expect(fev.valor).toBe(11990);
    expect(mar.valor).toBe(12990);
    expect(nov.valor).toBe(12990);
    repo.fechar();
  });

  it('pagar fatura parcial sugere restante e apagar pagamento reabre fatura paga automaticamente', () => {
    const { repo, avancarTempo } = criarRepoEmMemoria('2026-12-10T15:00:00.000Z');
    const conta = repo.criarConta({
      nome: 'BB',
      banco: 'bb',
      tipo: 'corrente',
      saldoInicial: 50000,
      dataSaldoInicial: '2026-12-01',
    });
    const cc = repo.criarCartao({
      nome: 'BB Elo',
      banco: 'bb',
      bandeira: 'elo',
      limite: 100000,
      diaFechamento: 20,
      diaVencimento: 5,
      contaPagamentoId: conta.id,
    });

    repo.criarLancamento({
      modo: 'cartao',
      descricao: 'Farmácia',
      valor: 10000, // R$ 100,00
      data: '2026-12-10',
      cartaoId: cc.id,
      categoriaId: 'cat-saude',
    });

    avancarTempo('2026-12-22T15:00:00.000Z');
    const resumoAntes = repo.obterResumoInicio('2027-01');
    const faturaSugerida = resumoAntes.cartoes[0].faturaParaPagar!;
    expect(faturaSugerida.status).toBe('fechada');
    expect(faturaSugerida.restante).toBe(10000);

    // Paga R$ 40,00
    const pag1 = repo.pagarFatura({
      cartaoId: cc.id,
      faturaId: faturaSugerida.id,
      contaId: conta.id,
      valor: 4000,
      data: '2026-12-22',
    });
    expect(pag1.fatura.status).toBe('fechada');
    expect(pag1.fatura.restante).toBe(6000);

    // Paga R$ 60,00 restantes -> status vira paga
    const pag2 = repo.pagarFatura({
      cartaoId: cc.id,
      faturaId: faturaSugerida.id,
      contaId: conta.id,
      valor: 6000,
      data: '2026-12-22',
    });
    expect(pag2.fatura.status).toBe('paga');
    expect(pag2.fatura.restante).toBe(0);

    // Bloqueia exclusão de conta e cartão enquanto houver pagamento de fatura
    expect(() => repo.excluirConta(conta.id)).toThrow(/pagamentos? de fatura/);
    expect(() => repo.excluirCartao(cc.id)).toThrow(/pagamentos? de fatura/);

    // Excluir o segundo pagamento deve voltar status da fatura para 'fechada'
    repo.excluirLancamento({ id: pag2.lancamento.id, escopo: 'so_este' });
    const faturasApos = repo.listarFaturasComTotaisPorCartao(cc.id);
    expect(faturasApos[0].status).toBe('fechada');
    expect(faturasApos[0].restante).toBe(6000);
    repo.fechar();
  });

  it('corrigir saldo no mesmo dia não conta duas vezes pagamento anterior e recusa transferência para mesma conta', () => {
    const { repo, avancarTempo } = criarRepoEmMemoria('2026-12-05T10:00:00.000Z');
    const c1 = repo.criarConta({
      nome: 'Mercado Pago',
      banco: 'mercadopago',
      tipo: 'corrente',
      saldoInicial: 50000,
      dataSaldoInicial: '2026-12-01',
    });

    // Pagamento às 11h
    avancarTempo('2026-12-05T11:00:00.000Z');
    repo.criarLancamento({
      modo: 'despesa',
      descricao: 'Padaria',
      valor: 2500,
      data: '2026-12-05',
      contaId: c1.id,
      categoriaId: 'cat-mercado',
    });

    // Usuário olha o banco às 13h e corrige saldo de hoje para R$ 475,00
    avancarTempo('2026-12-05T13:00:00.000Z');
    repo.editarConta({
      id: c1.id,
      nome: c1.nome,
      banco: c1.banco,
      tipo: c1.tipo,
      saldoInicial: 47500,
      dataSaldoInicial: '2026-12-05',
      atualizarConferenciaSaldo: true,
    });

    const resumo = repo.obterResumoInicio('2026-12');
    expect(resumo.contas[0].saldo.saldoConfirmado).toBe(47500);

    // Recusa transferência para mesma conta
    expect(() =>
      repo.transferirEntreContas({
        contaOrigemId: c1.id,
        contaDestinoId: c1.id,
        valor: 1000,
        data: '2026-12-05',
      })
    ).toThrow(/diferente/);

    repo.fechar();
  });
});

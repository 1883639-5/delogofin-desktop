import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  consolidarDividasComDerivadas,
  simularEconomiaJurosAvalanche,
} from '@/dominio/dividas';
import {
  materializarDiagnosticoSeguro,
  materializarPlanoAlocacaoSeguro,
} from '@/dominio/consultor';
import type { ClienteIaConsultor } from '@/main/ia/geminiClient';
import { ServicosDelogoFin } from '@/main/servicos';

const dirsTemp: string[] = [];

function criarAmbiente(iaConsultorCustom?: ClienteIaConsultor) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'delogofin-cons-'));
  dirsTemp.push(dir);
  return new ServicosDelogoFin({
    diretorioDados: dir,
    abrirNavegador: () => undefined,
    iaConsultorCustom,
  });
}

afterEach(() => {
  while (dirsTemp.length > 0) {
    fs.rmSync(dirsTemp.pop()!, { recursive: true, force: true });
  }
});

describe('Dívidas — Avalanche, Rotativo/Cheque Especial automáticos e Simulador', () => {
  it('detecta rotativo e cheque especial automaticamente e ordena por maior juros (Avalanche)', () => {
    const dividas = consolidarDividasComDerivadas({
      manuais: [
        {
          id: 'd-emp',
          nome: 'Empréstimo BB',
          tipo: 'emprestimo',
          saldo: 500000,
          jurosMensalBps: 350, // 3,5% a.m.
          pagamentoMinimo: 40000,
          diaVencimento: 10,
          recorrenciaId: null,
          ativa: true,
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
      contasComSaldo: [
        {
          id: 'c-cx',
          nome: 'Caixa',
          banco: 'caixa',
          tipo: 'corrente',
          saldoInicial: -100000,
          dataSaldoInicial: '2026-12-01',
          saldoConferidoEm: '2026-12-01T00:00:00Z',
          createdAt: '2026-12-01T00:00:00Z',
          saldo: {
            contaId: 'c-cx',
            saldoConfirmado: -100000, // cheque especial de R$ 1.000,00 (8% a.m.)
            saldoComPrevistos: -100000,
            previstosVencidosTotal: 0,
            previstosVencidosCount: 0,
          },
        },
      ],
      cartoes: [
        {
          id: 'cc-br',
          nome: 'Bradesco',
          banco: 'bradesco',
          bandeira: 'visa',
          limite: 300000,
          diaFechamento: 20,
          diaVencimento: 5,
          contaPagamentoId: null,
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      faturasComTotais: [
        {
          id: 'f1',
          cartaoId: 'cc-br',
          mesReferencia: '2026-12',
          fechamento: '2026-11-20',
          vencimento: '2026-12-05',
          status: 'fechada',
          createdAt: '',
          totalCompras: 200000,
          totalEstornos: 0,
          totalLiquido: 200000,
          totalPago: 50000,
          restante: 150000, // rotativo de R$ 1.500,00 (14,9% a.m.)
        },
      ],
      hoje: '2026-12-05',
    });

    expect(dividas).toHaveLength(3);
    // #1 Rotativo (14,9%), #2 Cheque especial (8,0%), #3 Empréstimo (3,5%)
    expect(dividas[0].tipo).toBe('rotativo');
    expect(dividas[0].ordemPrioridade).toBe(1);
    expect(dividas[0].saldo).toBe(150000);
    expect(dividas[1].tipo).toBe('cheque_especial');
    expect(dividas[1].ordemPrioridade).toBe(2);
    expect(dividas[2].tipo).toBe('emprestimo');
    expect(dividas[2].ordemPrioridade).toBe(3);

    const sim = simularEconomiaJurosAvalanche(dividas, 50000); // +R$ 500/mês
    expect(sim.dividaAlvoNome).toBe('Rotativo Bradesco');
    expect(sim.economia12MesesCentavos).toBeGreaterThan(0);
  });
});

describe('Consultor IA — Garantia matemática anti-alucinação e Plano de Alocação', () => {
  it('ignora IDs inventados pela IA, calcula todos os valores em código e nunca aloca acima do recebido', async () => {
    const mockIa: ClienteIaConsultor = {
      estaConfigurado: () => true,
      obterGastoMesAtualUsdCents: () => 12,
      gerarDiagnostico: async () => ({
        modelo: 'gemini-2.5-pro',
        custoUsdCents: 1.5,
        dados: {
          vereditoCurto: 'Você fecha no vermelho e precisa cortar delivery imediatamente.',
          diagnosticoDetalhado: 'Seus supérfluos estão comendo sua sobra.',
          alertasPrioritarios: ['Delivery elevado'],
          cortes: [
            { categoriaId: 'cat-delivery', percentualReducao: 50, motivo: 'Corte obrigatório' },
            { categoriaId: 'cat-inventada-pela-ia', percentualReducao: 80, motivo: 'Alucinação' },
          ],
          ordemPagamentoDividas: [],
          acoesImediatas: ['Cancelar delivery por 30 dias'],
        },
      }),
      gerarPlanoAlocacao: async (snapshot) => ({
        modelo: 'gemini-2.5-pro',
        custoUsdCents: 1.8,
        dados: {
          resumoEstrategia: 'Pague moradia primeiro e o máximo possível do empréstimo caro.',
          pagarAgora: snapshot.compromissosPendentes.map((c) => ({
            compromissoId: c.id,
            motivo: 'Prioridade alta',
          })),
          deixarProximoMes: [],
          cortarImediatamente: [
            { categoriaId: 'cat-delivery', percentualReducao: 60, motivo: 'Estancar vazamento' },
          ],
          alertaRisco: 'Valor recebido não cobre tudo — negocie o restante.',
        },
      }),
      responderChat: async () => ({
        resposta: 'Não parcele nada enquanto fechar no vermelho.',
        modelo: 'gemini-2.5-pro',
        custoUsdCents: 0.9,
      }),
    };

    const servicos = criarAmbiente(mockIa);
    const repo = servicos.getRepositorio();
    const hoje = repo.hoje();
    const mes = hoje.slice(0, 7);

    const mp = repo.criarConta({
      nome: 'Mercado Pago',
      banco: 'mercadopago',
      tipo: 'corrente',
      saldoInicial: 100000,
      dataSaldoInicial: `${mes}-01`,
    });

    // Renda R$ 3.000,00
    repo.criarLancamento({
      modo: 'receita',
      descricao: 'Salário',
      valor: 300000,
      data: `${mes}-05`,
      contaId: mp.id,
      categoriaId: 'cat-salario',
    });

    // Aluguel previsto R$ 2.000,00 (compromisso pendente!)
    repo.criarLancamento({
      modo: 'despesa',
      descricao: 'Aluguel',
      valor: 200000,
      data: `${mes}-25`,
      contaId: mp.id,
      categoriaId: 'cat-moradia',
    });

    // Delivery confirmado R$ 1.200,00 (faz o mês fechar em -R$ 200,00)
    repo.criarLancamento({
      modo: 'despesa',
      descricao: 'iFood acumulado',
      valor: 120000,
      data: `${mes}-02`,
      contaId: mp.id,
      categoriaId: 'cat-delivery',
    });

    // Dívida manual de R$ 2.500,00 com mínimo R$ 800,00 (compromisso pendente!)
    servicos.consultor.criarDivida({
      nome: 'Empréstimo pessoal',
      tipo: 'emprestimo',
      saldo: 250000,
      jurosMensalBps: 650,
      pagamentoMinimo: 80000,
      diaVencimento: 15,
    });

    // 1. Diagnóstico: categoria inventada descartada, corte 50% de R$ 1.200 = R$ 600 exatamente!
    const diag = await servicos.consultor.executarDiagnosticoIa(mes);
    expect(diag.cortesSugeridos).toHaveLength(1);
    expect(diag.cortesSugeridos[0].categoriaId).toBe('cat-delivery');
    expect(diag.cortesSugeridos[0].valorCorteCentavos).toBe(60000);
    expect(diag.cortesSugeridos[0].novoLimiteCentavos).toBe(60000);
    expect(diag.sobraAtualCentavos).toBe(-20000);
    expect(diag.sobraAposCortesCentavos).toBe(40000);

    // Aplicar cortes como limites na tabela categorias
    const aplicados = servicos.consultor.aplicarCortesComoLimites([
      { categoriaId: 'cat-delivery', novoLimiteCentavos: 60000 },
    ]);
    expect(aplicados.atualizados).toBe(1);
    expect(repo.obterCategoria('cat-delivery')?.limiteMensal).toBe(60000);

    // 2. Plano de Alocação com R$ 2.300,00 recebidos (total pendente é R$ 2.000 + R$ 800 = R$ 2.800!)
    // O código DEVE limitar pagarAgora a R$ 2.300,00 e jogar os R$ 500,00 excedentes para deixarProximoMes!
    const plano = await servicos.consultor.executarPlanoAlocacaoIa({
      mesReferencia: mes,
      valorRecebidoCentavos: 230000,
      observacao: 'Caiu adiantamento',
    });
    expect(plano.totalPagarAgoraCentavos).toBe(230000);
    expect(plano.sobraEmCaixaCentavos).toBe(0);
    expect(plano.totalAdiadoCentavos).toBe(50000);
    expect(plano.deixarProximoMes.length).toBeGreaterThanOrEqual(1);
    expect(plano.cortarImediatamente[0].valorCorteCentavos).toBe(72000); // 60% de R$ 1.200

    // 3. Histórico salvo contém ambas as análises sem precisar chamar IA de novo
    const painel = servicos.consultor.obterPainelConsultor(mes);
    expect(painel.historico).toHaveLength(2);

    // 4. Teste direto de amortização e meta
    const dividaCriada = servicos.consultor.listarDividas().find((d) => !d.automatica)!;
    servicos.consultor.amortizarDivida({ id: dividaCriada.id, valorAmortizado: 250000 });
    expect(servicos.consultor.listarDividas().some((d) => d.id === dividaCriada.id)).toBe(false);

    const meta = servicos.consultor.criarMeta({
      nome: 'Reserva de emergência',
      valorAlvo: 500000,
      valorAtual: 100000,
    });
    const metaApos = servicos.consultor.aportarMeta({ id: meta.id, valor: 150000 });
    expect(metaApos.valorAtual).toBe(250000);
    expect(metaApos.percentualConcluido).toBe(50);

    // Garante que materializadores puros também exportam corretamente
    expect(typeof materializarDiagnosticoSeguro).toBe('function');
    expect(typeof materializarPlanoAlocacaoSeguro).toBe('function');

    repo.fechar();
  });
});

import { describe, expect, it } from 'vitest';
import {
  calcularValorPresenteConsignado,
  casarRubricaComConsignadoExistente,
  enriquecerConsignado,
  gerarAnaliseContracheque,
  parsearContrachequeTextoLocal,
} from '@/dominio/contracheque';
import {
  CATEGORIAS_PADRAO,
  formatarRotaCategoria,
} from '@/dominio/categoriasPadrao';
import type { Categoria } from '@/compartilhado/tipos';

describe('Contracheque (Olerite) e Consignados — Domínio puro', () => {
  it('separa proventos, adicionais variáveis, descontos oficiais e consignados com prazo', () => {
    const textoOlerite = `
      Órgão: Governo do Estado
      Competência: 12/2026
      001 SUBSIDIO / VENCIMENTO BASICO               9.500,00
      018 ADICIONAL NOTURNO EVENTUAL                   800,00
      901 CONTRIBUICAO PREVIDENCIARIA RPPS           1.250,00
      902 IMPOSTO DE RENDA RETIDO IRRF               1.420,00
      450 EMPRESTIMO CONSIGNADO CAIXA 15/96            620,00
      455 BANCO DO BRASIL CONSIG PARC 08/48            380,00
      710 PLANO DE SAUDE MENSALIDADE                   230,00
      TOTAL DE VENCIMENTOS                          10.300,00
      TOTAL DE DESCONTOS                             3.900,00
      VALOR LIQUIDO A RECEBER                        6.400,00
    `;

    const res = parsearContrachequeTextoLocal(textoOlerite, '2026-12');
    expect(res.competencia).toBe('2026-12');
    expect(res.brutoCentavos).toBe(1030000);
    expect(res.descontosCentavos).toBe(390000);
    expect(res.liquidoCentavos).toBe(640000);

    const proventos = res.itens.filter((i) => i.natureza === 'provento');
    const oficiais = res.itens.filter((i) => i.natureza === 'desconto_oficial');
    const consignados = res.itens.filter((i) => i.natureza === 'consignado');
    const outros = res.itens.filter((i) => i.natureza === 'outro_desconto');

    expect(proventos).toHaveLength(2);
    expect(oficiais).toHaveLength(2);
    expect(consignados).toHaveLength(2);
    expect(outros).toHaveLength(1);

    expect(consignados[0]).toMatchObject({
      codigo: '450',
      valorCentavos: 62000,
      parcelaAtual: 15,
      totalParcelas: 96,
    });
    expect(consignados[1]).toMatchObject({
      codigo: '455',
      valorCentavos: 38000,
      parcelaAtual: 8,
      totalParcelas: 48,
    });
  });

  it('calcula quanto falta pagar em cada consignado, valor presente de quitação e análise de margem', () => {
    const c1 = enriquecerConsignado(
      {
        id: 'cons-1',
        nome: 'Consignado Caixa',
        instituicao: 'Caixa',
        codigoRubrica: '450',
        valorParcela: 62000, // R$ 620,00
        parcelaAtual: 15,
        totalParcelas: 96, // faltam 81 parcelas!
        jurosMensalBps: 180, // 1,80% a.m.
        saldoDevedorManual: null,
        ultimaCompetencia: '2026-12',
        ativo: true,
        observacao: null,
        createdAt: '2026-12-01T00:00:00Z',
      },
      '2026-12'
    );

    expect(c1.parcelasRestantes).toBe(81);
    expect(c1.totalRestanteParcelas).toBe(81 * 62000); // R$ 50.220,00
    expect(c1.mesTerminoPrevisto).toBe('2033-09');

    const vp = calcularValorPresenteConsignado(62000, 81, 180);
    expect(vp).toBeLessThan(c1.totalRestanteParcelas);
    expect(c1.saldoQuitacaoEstimado).toBe(vp);
    expect(c1.economiaQuitacaoEstimada).toBe(c1.totalRestanteParcelas - vp);

    // Casa automaticamente no mês seguinte pela rubrica 450
    const casado = casarRubricaComConsignadoExistente(
      {
        codigo: '450',
        descricao: 'EMPRESTIMO CONSIGNADO CAIXA',
        valorCentavos: 62000,
        totalParcelas: 96,
      },
      [c1]
    );
    expect(casado?.id).toBe('cons-1');

    const analise = gerarAnaliseContracheque({
      competencia: '2026-12',
      contracheque: {
        id: 'cc-1',
        competencia: '2026-12',
        dataRecebimento: '2026-12-05',
        orgaoEmpregador: 'Estado',
        brutoTotal: 1000000,
        descontosOficiaisTotal: 250000,
        consignadosTotal: 62000,
        outrosDescontosTotal: 0,
        descontosTotal: 312000,
        liquidoTotal: 688000,
        contaDestinoId: 'c-cx',
        contaDestinoNome: 'Caixa',
        lancamentoLiquidoId: 'l-sal',
        nomeArquivo: 'holerite.pdf',
        createdAt: '2026-12-05T00:00:00Z',
        itens: [
          { id: '1', codigo: '001', descricao: 'Subsídio', natureza: 'provento', valor: 900000, parcelaAtual: null, totalParcelas: null, consignadoId: null },
          { id: '2', codigo: '018', descricao: 'Hora Extra', natureza: 'provento', valor: 100000, parcelaAtual: null, totalParcelas: null, consignadoId: null },
          { id: '3', codigo: '901', descricao: 'IRRF + Previdência', natureza: 'desconto_oficial', valor: 250000, parcelaAtual: null, totalParcelas: null, consignadoId: null },
          { id: '4', codigo: '450', descricao: 'Consignado Caixa', natureza: 'consignado', valor: 62000, parcelaAtual: 15, totalParcelas: 96, consignadoId: 'cons-1' },
        ],
      },
      consignados: [c1],
    });

    expect(analise.proventosBaseTotal).toBe(900000);
    expect(analise.adicionaisVariaveisTotal).toBe(100000);
    expect(analise.liquidoTotal).toBe(688000);
    expect(analise.totalFaltaPagarParcelas).toBe(81 * 62000);
    expect(analise.insights.length).toBeGreaterThanOrEqual(3);
  });

  it('formata rotas hierárquicas das novas categorias e subcategorias', () => {
    const mapa = new Map<string, Categoria>(
      CATEGORIAS_PADRAO.map((c) => [
        c.id,
        { ...c, limiteMensal: null, padrao: true },
      ])
    );
    expect(formatarRotaCategoria(mapa.get('sub-cafezinhos')!, mapa)).toBe(
      'Alimentação › Cafezinhos'
    );
    expect(formatarRotaCategoria(mapa.get('sub-outras-faturas')!, mapa)).toBe(
      'Cartões / Financeiro › Outras Faturas'
    );
    expect(formatarRotaCategoria(mapa.get('cat-mercado')!, mapa)).toBe('Mercado');
  });
});

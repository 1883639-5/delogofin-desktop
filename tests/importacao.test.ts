import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { anonimizarTextoFatura } from '@/dominio/anonimizacao';
import {
  detectarParcelaNaDescricao,
  normalizarEstabelecimento,
  parecePagamentoFatura,
} from '@/dominio/parcelasImportacao';
import { parsearOfx } from '@/dominio/ofx';
import { inspecionarCsv, parsearCsvComMapa } from '@/dominio/csv';
import { conferirTotalFatura } from '@/dominio/conferenciaFatura';
import { ServicosDelogoFin } from '@/main/servicos';
import type { ClienteIaImportacao } from '@/main/ia/geminiClient';

const dirsTemp: string[] = [];

function criarAmbienteTeste(iaCustom?: ClienteIaImportacao) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'delogofin-imp-'));
  dirsTemp.push(dir);
  return new ServicosDelogoFin({
    diretorioDados: dir,
    abrirNavegador: () => undefined,
    iaCustom,
  });
}

afterEach(() => {
  while (dirsTemp.length > 0) {
    fs.rmSync(dirsTemp.pop()!, { recursive: true, force: true });
  }
});

describe('Anonimização de faturas PDF (Privacidade)', () => {
  it('remove CPF, cartão completo, agência, conta, boleto, e-mail e endereço antes de enviar ao Gemini', () => {
    const bruto = `
      Titular: Jefferson Silva Souza
      CPF: 123.456.789-00
      Cartão: 4111 2222 3333 9876
      Agência: 1234-5  Conta Corrente: 98765-4
      Endereço: Rua das Flores, 123 - São Paulo
      E-mail: jefferson@teste.com.br  Tel: (11) 98765-4321
      Linha digitável: 23793.38128 60000.000003 00000.000400 1 84340000019990
      10/12 SUPERMERCADO ASSAI 189,90
    `;

    const res = anonimizarTextoFatura(bruto);
    expect(res.itensRemovidos).toBeGreaterThanOrEqual(7);
    expect(res.textoAnonimizado).not.toContain('123.456.789-00');
    expect(res.textoAnonimizado).not.toContain('4111 2222 3333');
    expect(res.textoAnonimizado).toContain('**** **** **** 9876');
    expect(res.textoAnonimizado).not.toContain('1234-5');
    expect(res.textoAnonimizado).not.toContain('98765-4');
    expect(res.textoAnonimizado).not.toContain('jefferson@teste.com.br');
    expect(res.textoAnonimizado).not.toContain('23793.38128');
    // Mantém os lançamentos intactos!
    expect(res.textoAnonimizado).toContain('10/12 SUPERMERCADO ASSAI 189,90');
  });
});

describe('Parcelas e normalização de estabelecimentos', () => {
  it('reconhece PARC 03/10, 3 DE 10, (2/6) e sufixo 05/12 sem confundir datas', () => {
    expect(detectarParcelaNaDescricao('MERCADOLIVRE PARC 03/10')).toEqual({
      parcelaNumero: 3,
      parcelaTotal: 10,
      descricaoLimpa: 'MERCADOLIVRE',
    });
    expect(detectarParcelaNaDescricao('MAGALU 3 DE 10')).toEqual({
      parcelaNumero: 3,
      parcelaTotal: 10,
      descricaoLimpa: 'MAGALU',
    });
    expect(detectarParcelaNaDescricao('KABUM 05/12')).toEqual({
      parcelaNumero: 5,
      parcelaTotal: 12,
      descricaoLimpa: 'KABUM',
    });
    // 25/12 não é parcela (25 > 12)
    expect(detectarParcelaNaDescricao('COMPRA 25/12')).toBeNull();
  });

  it('normaliza nomes de estabelecimentos e identifica pagamento de fatura', () => {
    expect(normalizarEstabelecimento('PIX ENVIADO SUPERMERCADO ASSAI LJ 123')).toBe(
      'supermercado assai'
    );
    expect(parecePagamentoFatura('PAGAMENTO RECEBIDO FATURA')).toBe(true);
    expect(parecePagamentoFatura('IFOOD RESTAURANTE')).toBe(false);
  });
});

describe('Parsers OFX e CSV brasileiros', () => {
  it('lê OFX SGML sem tags de fechamento (estilo Caixa/BB) e trata FITID repetido/zerado', () => {
    const ofx = `OFXHEADER:100
CHARSET:1252
<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<BANKACCTFROM>
<BANKID>104
</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261205120000[-3:BRT]
<TRNAMT>-189,90
<FITID>0000
<MEMO>PADARIA PAO QUENTE
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261205120000[-3:BRT]
<TRNAMT>-189,90
<FITID>0000
<MEMO>PADARIA PAO QUENTE
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261206120000[-3:BRT]
<TRNAMT>5000.00
<FITID>SAL202612
<MEMO>SALARIO EMPRESA
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

    const res = parsearOfx(ofx);
    expect(res.bancoDetectado).toBe('caixa');
    expect(res.linhas).toHaveLength(3);
    expect(res.linhas[0].valor).toBe(18990);
    expect(res.linhas[0].direcao).toBe('debito');
    // FITIDs gerados para as duas linhas idênticas não colidem entre si
    expect(res.linhas[0].fitid).not.toBe(res.linhas[1].fitid);
    expect(res.linhas[2].valor).toBe(500000);
    expect(res.linhas[2].direcao).toBe('credito');
  });

  it('detecta CSV de fatura Nubank invertendo sinal automaticamente', () => {
    const csv = `date,title,amount
2026-12-03,Uber *Trip,34.90
2026-12-04,Mercado Livre 02/06,150.00
2026-12-05,Pagamento recebido,-800.00`;

    const insp = inspecionarCsv(csv);
    expect(insp.bancoSugerido).toBe('nubank');
    expect(insp.mapaSugerido?.inverterSinal).toBe(true);

    const parsed = parsearCsvComMapa(csv, insp.mapaSugerido!);
    expect(parsed.linhas).toHaveLength(3);
    expect(parsed.linhas[0]).toMatchObject({
      data: '2026-12-03',
      valor: 3490,
      direcao: 'debito',
    });
    expect(parsed.linhas[1]).toMatchObject({
      parcelaNumero: 2,
      parcelaTotal: 6,
    });
    expect(parsed.linhas[2].direcao).toBe('credito');
  });
});

describe('Conferência obrigatória de fatura', () => {
  it('bloqueia quando soma das linhas não fecha com total e libera quando zera', () => {
    const errado = conferirTotalFatura({
      totalInformado: 50000,
      saldoAnterior: 0,
      itens: [
        { incluir: true, tipo: 'despesa', valor: 45000 },
        { incluir: true, tipo: 'pagamento_fatura', valor: 90000 }, // ignorado na soma
      ],
    });
    expect(errado.fechou).toBe(false);
    expect(errado.diferenca).toBe(5000);

    const certo = conferirTotalFatura({
      totalInformado: 50000,
      saldoAnterior: 0,
      itens: [
        { incluir: true, tipo: 'despesa', valor: 45000 },
        { incluir: true, tipo: 'despesa', valor: 7000 },
        { incluir: true, tipo: 'estorno', valor: 2000 },
      ],
    });
    expect(certo.fechou).toBe(true);
    expect(certo.diferenca).toBe(0);
  });
});

describe('ServicoImportacao — Conciliação, Deduplicação, Parcelas e Regras', () => {
  it('concilia manual (±3d), sinaliza ±10%, unifica transferência, evita duplicata por FITID e aprende regra', async () => {
    const servicos = criarAmbienteTeste();
    const repo = servicos.getRepositorio();

    const mp = repo.criarConta({
      nome: 'Mercado Pago',
      banco: 'mercadopago',
      tipo: 'corrente',
      saldoInicial: 100000,
      dataSaldoInicial: '2026-12-01',
    });
    const caixa = repo.criarConta({
      nome: 'Caixa',
      banco: 'caixa',
      tipo: 'corrente',
      saldoInicial: 50000,
      dataSaldoInicial: '2026-12-01',
    });

    // 1. Lançamento manual na conta MP (vai conciliar automaticamente dentro de ±3d)
    const manual = repo.criarLancamento({
      modo: 'despesa',
      descricao: 'Supermercado Assaí',
      valor: 15000,
      data: '2026-12-04',
      contaId: mp.id,
      categoriaId: 'cat-mercado',
      observacao: 'Compras da semana',
    }).lancamentosCriados[0];

    // 2. Lançamento manual com valor próximo (±10%: R$ 50 vs R$ 53 no banco)
    repo.criarLancamento({
      modo: 'despesa',
      descricao: 'Restaurante almoço',
      valor: 5000,
      data: '2026-12-05',
      contaId: mp.id,
      categoriaId: 'sub-comer-fora',
    });

    // 3. Ponta oposta já lançada na Caixa (R$ 300 entrada em 06/12) -> vai virar transferência única!
    repo.criarLancamento({
      modo: 'receita',
      descricao: 'Entrada Pix',
      valor: 30000,
      data: '2026-12-06',
      contaId: caixa.id,
      categoriaId: 'cat-outras-receitas',
    });

    const ofx = `<OFX><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261205<TRNAMT>-150.00<FITID>F1<MEMO>ASSAI ATACADISTA</STMTTRN>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261205<TRNAMT>-53.00<FITID>F2<MEMO>RESTAURANTE CENTRAL</STMTTRN>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261205<TRNAMT>-300.00<FITID>F3<MEMO>PIX PARA CAIXA</STMTTRN>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261206<TRNAMT>-79.90<FITID>F4<MEMO>IFOOD *PEDIDO 99281</STMTTRN>
    </BANKTRANLIST></OFX>`;

    const previa = await servicos.importacao.analisarImportacao({
      nomeArquivo: 'mp-dez.ofx',
      tipoArquivo: 'ofx',
      conteudoBase64: Buffer.from(ofx, 'utf8').toString('base64'),
      destinoTipo: 'conta',
      destinoId: mp.id,
      banco: 'mercadopago',
      usarIaCategorias: false,
    });

    expect(previa.linhas).toHaveLength(4);
    expect(previa.linhas[0].acao).toBe('conciliado_auto');
    expect(previa.linhas[0].lancamentoConciliadoId).toBe(manual.id);
    expect(previa.linhas[0].categoriaId).toBe('cat-mercado'); // preservou categoria do usuário!

    expect(previa.linhas[1].acao).toBe('candidato_valor_proximo');
    expect(previa.linhas[2].tipo).toBe('transferencia');
    expect(previa.linhas[2].acao).toBe('conciliado_auto');
    expect(previa.linhas[3].acao).toBe('novo');

    // Confirma importação salvando regra de estabelecimento para o iFood
    const res = servicos.importacao.confirmarImportacao({
      nomeArquivo: previa.nomeArquivo,
      tipoArquivo: 'ofx',
      banco: 'mercadopago',
      destinoTipo: 'conta',
      destinoId: mp.id,
      faturaMesReferencia: null,
      totalFaturaInformado: null,
      saldoAnterior: 0,
      itens: previa.linhas.map((l, idx) => ({
        ...l,
        categoriaId: idx === 3 ? 'cat-delivery' : l.categoriaId,
        classificacao: idx === 3 ? 'superfluo' : l.classificacao,
        salvarRegraCategoria: idx === 3,
      })),
    });

    expect(res.importados).toBe(2); // F2 (como novo) + F4 (iFood)
    expect(res.conciliados).toBe(2); // F1 (manual) + F3 (transferência unificada)
    expect(res.regrasAprendidas).toBe(1);

    // Verifica que observação do usuário no lançamento conciliado foi preservada e data atualizada para a do banco
    const conciliado = repo.obterLancamentoPorId(manual.id)!;
    expect(conciliado.data).toBe('2026-12-05');
    expect(conciliado.observacao).toBe('Compras da semana');

    // Reimportar o MESMO OFX -> todas as 4 linhas marcadas como duplicado!
    const previa2 = await servicos.importacao.analisarImportacao({
      nomeArquivo: 'mp-dez.ofx',
      tipoArquivo: 'ofx',
      conteudoBase64: Buffer.from(ofx, 'utf8').toString('base64'),
      destinoTipo: 'conta',
      destinoId: mp.id,
      banco: 'mercadopago',
      usarIaCategorias: false,
    });
    expect(previa2.linhas.every((l) => l.acao === 'duplicado' && !l.incluir)).toBe(true);

    // Novo OFX com outro pedido do iFood -> regra aprendida aplica cat-delivery automaticamente sem IA!
    const ofxNovo = `<OFX><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261209<TRNAMT>-62.00<FITID>F5<MEMO>IFOOD *PEDIDO 55443</STMTTRN>
    </BANKTRANLIST></OFX>`;
    const previa3 = await servicos.importacao.analisarImportacao({
      nomeArquivo: 'mp-dez-2.ofx',
      tipoArquivo: 'ofx',
      conteudoBase64: Buffer.from(ofxNovo, 'utf8').toString('base64'),
      destinoTipo: 'conta',
      destinoId: mp.id,
      banco: 'mercadopago',
      usarIaCategorias: false,
    });
    expect(previa3.linhas[0].categoriaId).toBe('cat-delivery');
    expect(previa3.linhas[0].categoriaOrigem).toBe('regra');

    repo.fechar();
  });

  it('confirma parcela prevista, projeta parcelas futuras novas, valida total da fatura e alerta manual sem par', async () => {
    const servicos = criarAmbienteTeste();
    const repo = servicos.getRepositorio();

    const cc = repo.criarCartao({
      nome: 'Nubank',
      banco: 'nubank',
      bandeira: 'mastercard',
      limite: 500000,
      diaFechamento: 28,
      diaVencimento: 5,
      contaPagamentoId: null,
    });

    // Compra parcelada lançada manualmente (1/3 em jan/2027, 2/3 prevista em fev/2027, 3/3 prevista em mar/2027)
    repo.criarLancamento({
      modo: 'cartao',
      descricao: 'Tênis corrida',
      valor: 30000, // 3x R$ 100,00
      data: '2026-12-10',
      cartaoId: cc.id,
      categoriaId: 'cat-vestuario',
      parcelas: 3,
    });

    // Compra manual em fev/2027 que NÃO vai aparecer na fatura -> deve gerar alerta manuaisSemPar!
    repo.criarLancamento({
      modo: 'cartao',
      descricao: 'Compra cancelada manualmente',
      valor: 7500,
      data: '2027-01-10',
      cartaoId: cc.id,
      categoriaId: 'sub-compras-outros',
    });

    // Importa CSV da fatura de fev/2027 contendo:
    // - Parcela 2/3 do tênis (R$ 100,00) -> deve CONFIRMAR a parcela prevista!
    // - Nova compra parcelada 3/5 da Kabum (R$ 200,00) -> deve criar 3/5 confirmada + 4/5 e 5/5 previstas!
    // - Pagamento da fatura anterior (-R$ 500,00) -> marcado pagamento_fatura e ignorado na soma!
    const csv = `date,title,amount
2027-01-10,TENIS CORRIDA PARC 02/03,100.00
2027-01-12,KABUM PARC 03/05,200.00
2027-01-05,Pagamento recebido,-500.00`;

    const previa = await servicos.importacao.analisarImportacao({
      nomeArquivo: 'fatura-fev-2027.csv',
      tipoArquivo: 'csv',
      conteudoBase64: Buffer.from(csv, 'utf8').toString('base64'),
      destinoTipo: 'cartao',
      destinoId: cc.id,
      banco: 'nubank',
      mesFaturaAlvo: '2027-02',
      usarIaCategorias: false,
    });

    expect(previa.linhas[0].acao).toBe('confirmar_parcela');
    expect(previa.linhas[1].parcelaNumero).toBe(3);
    expect(previa.linhas[1].parcelaTotal).toBe(5);
    expect(previa.linhas[2].tipo).toBe('pagamento_fatura');

    // Tentar confirmar com total informado divergente DEVE bloquear
    expect(() =>
      servicos.importacao.confirmarImportacao({
        nomeArquivo: previa.nomeArquivo,
        tipoArquivo: 'csv',
        banco: 'nubank',
        destinoTipo: 'cartao',
        destinoId: cc.id,
        faturaMesReferencia: '2027-02',
        totalFaturaInformado: 35000, // errado: soma real é 30000
        saldoAnterior: 0,
        itens: previa.linhas.map((l) => ({ ...l })),
      })
    ).toThrow(/não fechou com o total da fatura/);

    // Com total correto (30000) -> grava atomicamente!
    const res = servicos.importacao.confirmarImportacao({
      nomeArquivo: previa.nomeArquivo,
      tipoArquivo: 'csv',
      banco: 'nubank',
      destinoTipo: 'cartao',
      destinoId: cc.id,
      faturaMesReferencia: '2027-02',
      totalFaturaInformado: 30000,
      saldoAnterior: 0,
      itens: previa.linhas.map((l) => ({ ...l })),
    });

    expect(res.parcelasConfirmadas).toBe(1);
    expect(res.importados).toBe(1);
    expect(res.parcelasFuturasGeradas).toBe(2); // 4/5 em mar/2027 e 5/5 em abr/2027!
    expect(res.manuaisSemPar).toHaveLength(1);
    expect(res.manuaisSemPar[0].descricao).toBe('Compra cancelada manualmente');

    // Confirma que parcela 5/5 foi projetada em abril/2027
    const extratoAbril = repo.obterExtrato('2027-04', 'parceladas');
    expect(extratoAbril.itens).toHaveLength(1);
    expect(extratoAbril.itens[0].parcelaNumero).toBe(5);
    expect(extratoAbril.itens[0].status).toBe('previsto');

    repo.fechar();
  });

  it('importa PIX de pagamento de fatura na conta bancária: dá baixa em cartão cadastrado ou categoriza em Outras Faturas', async () => {
    const servicos = criarAmbienteTeste();
    const repo = servicos.getRepositorio();

    const caixa = repo.criarConta({
      nome: 'Caixa',
      banco: 'caixa',
      tipo: 'corrente',
      saldoInicial: 500000,
      dataSaldoInicial: '2026-12-01',
    });

    const bradesco = repo.criarCartao({
      nome: 'Bradesco Visa',
      banco: 'bradesco',
      bandeira: 'visa',
      limite: 400000,
      diaFechamento: 25,
      diaVencimento: 5,
      contaPagamentoId: caixa.id,
    });

    // Compra de R$ 1.200,00 em nov/2026 -> fatura 2026-12
    repo.criarLancamento({
      modo: 'cartao',
      descricao: 'Supermercado',
      valor: 120000,
      data: '2026-11-15',
      cartaoId: bradesco.id,
      categoriaId: 'cat-mercado',
    });

    const ofx = `<OFX><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261205<TRNAMT>-1200.00<FITID>PIXFAT1<MEMO>PIX PAGAMENTO FATURA BRADESCO</STMTTRN>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261206<TRNAMT>-2800.69<FITID>PIXFAT2<MEMO>PIX ENVIADO FATURA OUTRO CARTAO</STMTTRN>
    </BANKTRANLIST></OFX>`;

    const previa = await servicos.importacao.analisarImportacao({
      nomeArquivo: 'caixa-dez.ofx',
      tipoArquivo: 'ofx',
      conteudoBase64: Buffer.from(ofx, 'utf8').toString('base64'),
      destinoTipo: 'conta',
      destinoId: caixa.id,
      banco: 'caixa',
      usarIaCategorias: false,
    });

    expect(previa.linhas[0].tipo).toBe('pagamento_fatura');
    expect(previa.linhas[1].tipo).toBe('pagamento_fatura');

    servicos.importacao.confirmarImportacao({
      nomeArquivo: previa.nomeArquivo,
      tipoArquivo: 'ofx',
      banco: 'caixa',
      destinoTipo: 'conta',
      destinoId: caixa.id,
      faturaMesReferencia: null,
      totalFaturaInformado: null,
      saldoAnterior: 0,
      itens: [
        {
          ...previa.linhas[0],
          cartaoPagamentoFaturaId: bradesco.id,
          mesFaturaPagamento: '2026-12',
        },
        {
          ...previa.linhas[1],
          cartaoPagamentoFaturaId: null, // Outro cartão não cadastrado -> Outras Faturas!
        },
      ],
    });

    const faturasBradesco = repo.listarFaturasComTotaisPorCartao(bradesco.id);
    expect(faturasBradesco[0].status).toBe('paga');
    expect(faturasBradesco[0].restante).toBe(0);

    const lancs = repo.listarLancamentosEnriquecidos();
    const pixOutroCartao = lancs.find((l) => l.valor === 280069)!;
    expect(pixOutroCartao.tipo).toBe('despesa');
    expect(pixOutroCartao.categoriaId).toBe('sub-outras-faturas');
    expect(pixOutroCartao.categoriaNome).toBe('Cartões / Financeiro › Outras Faturas');

    repo.fechar();
  });
});

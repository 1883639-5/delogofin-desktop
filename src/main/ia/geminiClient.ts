import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'node:crypto';
import { z } from 'zod';
import type { Categoria, TomIA } from '@/compartilhado/tipos';
import type {
  MensagemChatConsultor,
  SnapshotConsultor,
} from '@/compartilhado/tiposConsultor';
import type {
  SaidaBrutaAlocacaoIa,
  SaidaBrutaDiagnosticoIa,
} from '@/dominio/consultor';
import { formatarMoeda } from '@/dominio/dinheiro';
import type { RepositorioDelogoFin } from '@/main/db/repositorio';
import type { CofreCredenciais } from '@/main/seguranca/cofre';

// Modelo econômico e rápido para leitura de PDF e categorização (Pay-as-you-go)
export const MODELO_GEMINI_RAPIDO = 'gemini-2.5-flash';
export const MODELO_GEMINI_CONSULTOR = 'gemini-2.5-pro';

// Tabela conservadora de custo por 1M de tokens (em centavos de dólar)
const PRECO_POR_MILHAO_USD_CENTS: Record<string, { entrada: number; saida: number }> = {
  'gemini-2.5-flash': { entrada: 30, saida: 250 }, // US$ 0.30 / 1M in, US$ 2.50 / 1M out
  'gemini-2.5-pro': { entrada: 125, saida: 1000 }, // US$ 1.25 / 1M in, US$ 10.00 / 1M out
};

export function estimarCustoGeminiUsdCents(
  modelo: string,
  tokensEntrada: number,
  tokensSaida: number
): number {
  const tabela = PRECO_POR_MILHAO_USD_CENTS[modelo] ?? { entrada: 50, saida: 300 };
  const custo =
    (tokensEntrada / 1_000_000) * tabela.entrada +
    (tokensSaida / 1_000_000) * tabela.saida;
  return Math.round(custo * 10000) / 10000;
}

const faturaPdfExtraidaSchema = z.object({
  fechamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  totalFaturaCentavos: z.number().int().nonnegative().nullable().optional(),
  saldoAnteriorCentavos: z.number().int().optional().default(0),
  itens: z.array(
    z.object({
      data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      descricao: z.string().trim().min(1).max(160),
      valorCentavos: z.number().int().positive(),
      tipo: z.enum(['despesa', 'estorno', 'pagamento_fatura']),
      parcelaNumero: z.number().int().min(1).max(48).nullable().optional(),
      parcelaTotal: z.number().int().min(2).max(48).nullable().optional(),
    })
  ),
});

export type FaturaPdfExtraida = z.infer<typeof faturaPdfExtraidaSchema>;

const contrachequePdfExtraidoSchema = z.object({
  competencia: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).nullable().optional(),
  orgaoEmpregador: z.string().trim().max(100).nullable().optional(),
  brutoCentavos: z.number().int().nonnegative().nullable().optional(),
  descontosCentavos: z.number().int().nonnegative().nullable().optional(),
  liquidoCentavos: z.number().int().nonnegative().nullable().optional(),
  itens: z.array(
    z.object({
      codigo: z.string().trim().max(30).nullable().optional(),
      descricao: z.string().trim().min(1).max(120),
      natureza: z.enum(['provento', 'desconto_oficial', 'consignado', 'outro_desconto']),
      valorCentavos: z.number().int().positive(),
      parcelaAtual: z.number().int().min(0).max(240).nullable().optional(),
      totalParcelas: z.number().int().min(1).max(240).nullable().optional(),
    })
  ),
});

export type ContrachequePdfExtraido = z.infer<typeof contrachequePdfExtraidoSchema>;

const sugestoesCategoriasSchema = z.object({
  sugestoes: z.array(
    z.object({
      indice: z.number().int().nonnegative(),
      categoriaId: z.string().nullable(),
      confianca: z.enum(['alta', 'media', 'baixa']),
    })
  ),
});

const diagnosticoBrutoSchema = z.object({
  vereditoCurto: z.string().trim().min(5).max(240),
  diagnosticoDetalhado: z.string().trim().min(10).max(2000),
  alertasPrioritarios: z.array(z.string().trim().min(1).max(300)).max(6),
  cortes: z
    .array(
      z.object({
        categoriaId: z.string().min(1),
        percentualReducao: z.number().min(5).max(100),
        motivo: z.string().trim().min(3).max(260),
      })
    )
    .max(8),
  ordemPagamentoDividas: z
    .array(
      z.object({
        dividaId: z.string().min(1),
        motivo: z.string().trim().min(3).max(260),
      })
    )
    .max(12),
  acoesImediatas: z.array(z.string().trim().min(3).max(260)).max(6),
});

const alocacaoBrutaSchema = z.object({
  resumoEstrategia: z.string().trim().min(10).max(1200),
  pagarAgora: z
    .array(
      z.object({
        compromissoId: z.string().min(1),
        motivo: z.string().trim().min(3).max(260),
      })
    )
    .max(25),
  deixarProximoMes: z
    .array(
      z.object({
        compromissoId: z.string().min(1),
        motivo: z.string().trim().min(3).max(260),
      })
    )
    .max(25),
  cortarImediatamente: z
    .array(
      z.object({
        categoriaId: z.string().min(1),
        percentualReducao: z.number().min(5).max(100),
        motivo: z.string().trim().min(3).max(260),
      })
    )
    .max(8),
  alertaRisco: z.string().trim().max(400).nullable(),
});

export interface ClienteIaImportacao {
  estaConfigurado(): boolean;
  extrairFaturaPdf(
    textoAnonimizado: string,
    mesReferenciaDica?: string
  ): Promise<{ dados: FaturaPdfExtraida; custoUsdCents: number }>;
  extrairContrachequePdf?(
    textoAnonimizado: string,
    competenciaDica?: string
  ): Promise<{ dados: ContrachequePdfExtraido; custoUsdCents: number }>;
  sugerirCategorias(
    itens: Array<{ indice: number; descricao: string; tipo: 'despesa' | 'receita' }>,
    categorias: Categoria[]
  ): Promise<{ mapa: Map<number, string>; custoUsdCents: number }>;
}

export interface ClienteIaConsultor {
  estaConfigurado(): boolean;
  obterGastoMesAtualUsdCents(): number;
  gerarDiagnostico(
    snapshot: SnapshotConsultor,
    tom: TomIA
  ): Promise<{ dados: SaidaBrutaDiagnosticoIa; modelo: string; custoUsdCents: number }>;
  gerarPlanoAlocacao(
    snapshot: SnapshotConsultor,
    valorRecebidoCentavos: number,
    observacaoUsuario: string | undefined,
    tom: TomIA
  ): Promise<{ dados: SaidaBrutaAlocacaoIa; modelo: string; custoUsdCents: number }>;
  responderChat(
    snapshot: SnapshotConsultor,
    historico: MensagemChatConsultor[],
    pergunta: string,
    tom: TomIA
  ): Promise<{ resposta: string; modelo: string; custoUsdCents: number }>;
}

function resumirSnapshotParaPrompt(s: SnapshotConsultor): string {
  return JSON.stringify(
    {
      mesReferencia: s.mesReferencia,
      hoje: s.hoje,
      termometro: {
        renda: formatarMoeda(s.termometro.renda),
        fixas: formatarMoeda(s.termometro.fixas),
        faturas: formatarMoeda(s.termometro.faturas),
        variaveis: formatarMoeda(s.termometro.variaveis),
        comprometido: formatarMoeda(s.termometro.comprometido),
        sobra: formatarMoeda(s.termometro.sobra),
        noVermelho: s.termometro.noVermelho,
      },
      saldoDisponivelCaixa: formatarMoeda(s.saldoDisponivelCaixa),
      mesesNoVermelhoUltimos6: s.mesesNoVermelhoUltimos6,
      gastosPorClassificacao: {
        essencial: formatarMoeda(s.gastosPorClassificacao.essencial),
        ajustavel: formatarMoeda(s.gastosPorClassificacao.ajustavel),
        superfluo: formatarMoeda(s.gastosPorClassificacao.superfluo),
      },
      gastosPorCategoria: s.gastosPorCategoria.map((c) => ({
        categoriaId: c.categoriaId,
        nome: c.nome,
        classificacao: c.classificacao,
        totalMes: formatarMoeda(c.totalMes),
        media3Meses: formatarMoeda(c.media3Meses),
        variacaoPctVsMedia3: c.variacaoPctVsMedia3,
      })),
      assinaturas: s.assinaturas.map((a) => ({
        descricao: a.descricao,
        valorMensal: formatarMoeda(a.valorMensal),
        custoAnual: formatarMoeda(a.custoAnual),
      })),
      comprasPequenas: {
        quantidade: s.comprasPequenas.quantidade,
        total: formatarMoeda(s.comprasPequenas.totalCentavos),
      },
      parcelasNovasNoVermelho: {
        quantidade: s.parcelasNovasNoVermelho.quantidade,
        totalMensal: formatarMoeda(s.parcelasNovasNoVermelho.totalMensalCentavos),
      },
      proximasFaturas3Meses: s.proximasFaturas3Meses.map((f) => ({
        mes: f.mesReferencia,
        total: formatarMoeda(f.totalCentavos),
      })),
      dividas: s.dividas.map((d) => ({
        dividaId: d.id,
        nome: d.nome,
        tipo: d.tipo,
        saldo: formatarMoeda(d.saldo),
        jurosMensalPct: `${(d.jurosMensalBps / 100).toFixed(2)}%`,
        jurosMes: formatarMoeda(d.jurosMensaisEstimados),
        minimo: formatarMoeda(d.pagamentoMinimo),
        ordemAvalanche: d.ordemPrioridade,
      })),
      compromissosPendentes: s.compromissosPendentes.map((c) => ({
        compromissoId: c.id,
        titulo: c.titulo,
        tipo: c.tipo,
        valor: formatarMoeda(c.valor),
        vencimento: c.vencimento,
        jurosAtrasoPctMes: `${(c.jurosAtrasoMensalBps / 100).toFixed(2)}%`,
      })),
    },
    null,
    2
  );
}

function instrucaoTom(tom: TomIA): string {
  return tom === 'rigido'
    ? 'TOM OBRIGATÓRIO: Consultor financeiro RÍGIDO, direto, sem suavizar nem passar pano. Aponte excessos com clareza, exija corte imediato de supérfluos quando o mês estiver no vermelho ou houver dívidas caras, e fale em português do Brasil simples e objetivo.'
    : 'TOM: Consultor financeiro objetivo, claro e prático em português do Brasil.';
}

/**
 * Cliente Google Gemini (Pay-as-you-go) rodando exclusivamente no Main Process.
 * Controla teto mensal de gasto em `uso_ia` e garante saída JSON estruturada validada com Zod.
 */
export class GeminiClient implements ClienteIaImportacao, ClienteIaConsultor {
  private cofre: CofreCredenciais;
  private getRepo: () => RepositorioDelogoFin;

  constructor(cofre: CofreCredenciais, getRepo: () => RepositorioDelogoFin) {
    this.cofre = cofre;
    this.getRepo = getRepo;
  }

  public estaConfigurado(): boolean {
    return Boolean(this.cofre.ler().geminiApiKey);
  }

  private obterInstancia(): GoogleGenAI {
    const apiKey = this.cofre.ler().geminiApiKey;
    if (!apiKey) {
      throw new Error(
        'Configure sua chave do Google Gemini (Pay-as-you-go) em Configurações → Consultor de IA antes de usar recursos de IA.'
      );
    }
    this.verificarLimiteMensal();
    return new GoogleGenAI({ apiKey });
  }

  public obterGastoMesAtualUsdCents(): number {
    const repo = this.getRepo();
    const mes = repo.hoje().slice(0, 7);
    const row = repo
      .getDb()
      .prepare('SELECT COALESCE(SUM(custo_usd_cents), 0) as total FROM uso_ia WHERE mes_referencia = ?')
      .get(mes) as { total: number };
    return row.total ?? 0;
  }

  private verificarLimiteMensal(): void {
    const cfg = this.getRepo().obterConfig();
    const gastoAtual = this.obterGastoMesAtualUsdCents();
    if (gastoAtual >= cfg.limiteMensalIaUsdCents) {
      const limiteUsd = (cfg.limiteMensalIaUsdCents / 100).toFixed(2);
      throw new Error(
        `Limite mensal de uso da IA atingido (US$ ${limiteUsd}). Aumente o limite em Configurações ou aguarde o próximo mês — o restante do app continua funcionando normalmente.`
      );
    }
  }

  private registrarUso(
    modelo: string,
    finalidade: string,
    tokensEntrada: number,
    tokensSaida: number
  ): number {
    const repo = this.getRepo();
    const mes = repo.hoje().slice(0, 7);
    const custoUsdCents = estimarCustoGeminiUsdCents(modelo, tokensEntrada, tokensSaida);

    repo
      .getDb()
      .prepare(
        `INSERT INTO uso_ia (id, mes_referencia, provedor, modelo, finalidade, tokens_entrada, tokens_saida, custo_usd_cents, created_at)
         VALUES (?, ?, 'gemini', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        mes,
        modelo,
        finalidade,
        tokensEntrada,
        tokensSaida,
        custoUsdCents,
        repo.agoraIso()
      );

    return custoUsdCents;
  }

  public async extrairFaturaPdf(
    textoAnonimizado: string,
    mesReferenciaDica?: string
  ): Promise<{ dados: FaturaPdfExtraida; custoUsdCents: number }> {
    const ai = this.obterInstancia();
    const anoAtual = this.getRepo().hoje().slice(0, 4);

    const prompt = [
      'Você é um extrator rigoroso de faturas de cartão de crédito brasileiro.',
      'Extraia TODAS as linhas de lançamento da fatura abaixo em JSON exato.',
      'REGRAS OBRIGATÓRIAS:',
      '- Converta TODOS os valores monetários para CENTAVOS inteiros positivos (ex.: R$ 189,90 -> 18990).',
      '- Use datas no formato AAAA-MM-DD. Se a fatura só mostrar DD/MM, infira o ano correto considerando o vencimento/ano de referência (' +
        (mesReferenciaDica ?? anoAtual) +
        ').',
      '- Classifique cada linha como:',
      '  * "despesa": compras, parcelamentos, anuidade, juros, IOF, encargos, multas;',
      '  * "estorno": devoluções, estornos, descontos ou créditos que abatem a fatura;',
      '  * "pagamento_fatura": pagamento da fatura anterior (ex.: "Pagamento recebido", "Pgto fatura").',
      '- Para compras parceladas (ex.: PARC 03/10, 3 DE 10, 03/10), preencha parcelaNumero e parcelaTotal.',
      '- Informe fechamento, vencimento, totalFaturaCentavos (total a pagar desta fatura) e saldoAnteriorCentavos (se houver saldo rotativo anterior, senão 0).',
      '- NUNCA invente linhas nem arredonde centavos.',
      '',
      'TEXTO ANONIMIZADO DA FATURA:',
      textoAnonimizado.slice(0, 90_000),
    ].join('\n');

    const response = await ai.models.generateContent({
      model: MODELO_GEMINI_RAPIDO,
      contents: prompt,
      config: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            fechamento: { type: Type.STRING, nullable: true },
            vencimento: { type: Type.STRING, nullable: true },
            totalFaturaCentavos: { type: Type.INTEGER, nullable: true },
            saldoAnteriorCentavos: { type: Type.INTEGER },
            itens: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  data: { type: Type.STRING },
                  descricao: { type: Type.STRING },
                  valorCentavos: { type: Type.INTEGER },
                  tipo: { type: Type.STRING },
                  parcelaNumero: { type: Type.INTEGER, nullable: true },
                  parcelaTotal: { type: Type.INTEGER, nullable: true },
                },
                required: ['data', 'descricao', 'valorCentavos', 'tipo'],
              },
            },
          },
          required: ['itens'],
        },
      },
    });

    const usage = response.usageMetadata;
    const custoUsdCents = this.registrarUso(
      MODELO_GEMINI_RAPIDO,
      'extracao_fatura_pdf',
      usage?.promptTokenCount ?? 0,
      usage?.candidatesTokenCount ?? 0
    );

    const textoResp = response.text;
    if (!textoResp) {
      throw new Error('O Gemini não retornou dados estruturados para esta fatura PDF.');
    }

    const dados = faturaPdfExtraidaSchema.parse(JSON.parse(textoResp));
    return { dados, custoUsdCents };
  }

  public async extrairContrachequePdf(
    textoAnonimizado: string,
    competenciaDica?: string
  ): Promise<{ dados: ContrachequePdfExtraido; custoUsdCents: number }> {
    const ai = this.obterInstancia();

    const prompt = [
      'Você é um extrator rigoroso de contracheques (holerites) brasileiros (SIAPE/SouGov, serviço público estadual/municipal, CLT ou militar).',
      'Extraia TODOS os proventos/adicionais e TODOS os descontos em JSON exato.',
      'REGRAS OBRIGATÓRIAS:',
      '- Converta TODOS os valores monetários para CENTAVOS inteiros positivos (ex.: R$ 1.250,45 -> 125045).',
      `- Informe competencia no formato AAAA-MM (dica caso não conste no documento: ${competenciaDica ?? '2026-12'}).`,
      '- Classifique cada rubrica em `natureza`:',
      '  * "provento": salário base, subsídio, vencimento básico, anuênio, gratificações, adicionais, horas extras, férias, 13º, auxílios pagos em folha;',
      '  * "desconto_oficial": INSS, RPPS, PSS, previdência oficial, IRRF (Imposto de Renda), pensão alimentícia;',
      '  * "consignado": qualquer empréstimo consignado em folha, amortização/cartão consignado de bancos (Caixa, BB, Bradesco, Pan, BMG, Daycoval, Santander, Itaú, etc.);',
      '  * "outro_desconto": demais descontos em folha (plano de saúde, sindicato, associação, coparticipação, vale-transporte, faltas).',
      '- Para itens "consignado", extraia `parcelaAtual` e `totalParcelas` quando constar prazo/parcela (ex.: 15/96 -> parcelaAtual=15, totalParcelas=96; Prazo 84 Pagas 12 -> parcelaAtual=12, totalParcelas=84).',
      '- NÃO inclua linhas informativas de base de cálculo no rodapé (ex.: Base INSS, Base IRRF, FGTS informativo, Margem consignável) como rubricas.',
      '- Informe brutoCentavos, descontosCentavos e liquidoCentavos conforme os totais do contracheque.',
      '',
      'TEXTO ANONIMIZADO DO CONTRACHEQUE:',
      textoAnonimizado.slice(0, 90_000),
    ].join('\n');

    const response = await ai.models.generateContent({
      model: MODELO_GEMINI_RAPIDO,
      contents: prompt,
      config: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            competencia: { type: Type.STRING, nullable: true },
            orgaoEmpregador: { type: Type.STRING, nullable: true },
            brutoCentavos: { type: Type.INTEGER, nullable: true },
            descontosCentavos: { type: Type.INTEGER, nullable: true },
            liquidoCentavos: { type: Type.INTEGER, nullable: true },
            itens: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  codigo: { type: Type.STRING, nullable: true },
                  descricao: { type: Type.STRING },
                  natureza: { type: Type.STRING },
                  valorCentavos: { type: Type.INTEGER },
                  parcelaAtual: { type: Type.INTEGER, nullable: true },
                  totalParcelas: { type: Type.INTEGER, nullable: true },
                },
                required: ['descricao', 'natureza', 'valorCentavos'],
              },
            },
          },
          required: ['itens'],
        },
      },
    });

    const usage = response.usageMetadata;
    const custoUsdCents = this.registrarUso(
      MODELO_GEMINI_RAPIDO,
      'extracao_contracheque_pdf',
      usage?.promptTokenCount ?? 0,
      usage?.candidatesTokenCount ?? 0
    );

    const textoResp = response.text;
    if (!textoResp) {
      throw new Error('O Gemini não retornou dados estruturados para este contracheque.');
    }

    const dados = contrachequePdfExtraidoSchema.parse(JSON.parse(textoResp));
    return { dados, custoUsdCents };
  }

  public async sugerirCategorias(
    itens: Array<{ indice: number; descricao: string; tipo: 'despesa' | 'receita' }>,
    categorias: Categoria[]
  ): Promise<{ mapa: Map<number, string>; custoUsdCents: number }> {
    const mapa = new Map<number, string>();
    if (itens.length === 0 || !this.estaConfigurado()) {
      return { mapa, custoUsdCents: 0 };
    }

    const ai = this.obterInstancia();
    const catsPermitidas = new Map(categorias.map((c) => [c.id, c]));

    const listaCats = categorias
      .map((c) => `- ${c.id}: "${c.nome}" (${c.tipo}${c.classificacao ? `, ${c.classificacao}` : ''})`)
      .join('\n');

    const listaItens = itens
      .map((i) => `${i.indice} | ${i.tipo} | ${i.descricao}`)
      .join('\n');

    const prompt = [
      'Classifique cada lançamento bancário brasileiro abaixo usando APENAS os IDs de categoria permitidos.',
      'Se NÃO tiver certeza (estabelecimento genérico ou ambíguo), retorne categoriaId = null e confianca = "baixa".',
      'NUNCA misture categoria de receita em despesa nem vice-versa.',
      '',
      'CATEGORIAS PERMITIDAS:',
      listaCats,
      '',
      'LANÇAMENTOS (indice | tipo | descricao):',
      listaItens,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: MODELO_GEMINI_RAPIDO,
      contents: prompt,
      config: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sugestoes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  indice: { type: Type.INTEGER },
                  categoriaId: { type: Type.STRING, nullable: true },
                  confianca: { type: Type.STRING },
                },
                required: ['indice', 'confianca'],
              },
            },
          },
          required: ['sugestoes'],
        },
      },
    });

    const usage = response.usageMetadata;
    const custoUsdCents = this.registrarUso(
      MODELO_GEMINI_RAPIDO,
      'sugestao_categorias',
      usage?.promptTokenCount ?? 0,
      usage?.candidatesTokenCount ?? 0
    );

    const textoResp = response.text;
    if (!textoResp) {
      return { mapa, custoUsdCents };
    }

    const parsed = sugestoesCategoriasSchema.parse(JSON.parse(textoResp));
    const itensPorIndice = new Map(itens.map((i) => [i.indice, i]));

    for (const s of parsed.sugestoes) {
      if (s.confianca === 'baixa' || !s.categoriaId) continue;
      const cat = catsPermitidas.get(s.categoriaId);
      const itemOrig = itensPorIndice.get(s.indice);
      if (cat && itemOrig && cat.tipo === itemOrig.tipo) {
        mapa.set(s.indice, cat.id);
      }
    }

    return { mapa, custoUsdCents };
  }

  public async gerarDiagnostico(
    snapshot: SnapshotConsultor,
    tom: TomIA
  ): Promise<{ dados: SaidaBrutaDiagnosticoIa; modelo: string; custoUsdCents: number }> {
    const ai = this.obterInstancia();

    const prompt = [
      instrucaoTom(tom),
      'REGRAS ANTI-ALUCINAÇÃO (INVIOLÁVEIS):',
      '- Use SOMENTE números que existem no snapshot JSON abaixo. NUNCA invente valores, taxas ou gastos.',
      '- Nos cortes sugeridos, use APENAS `categoriaId` presentes em `gastosPorCategoria` e escolha um `percentualReducao` realista entre 10 e 100 (o sistema calculará os valores exatos em reais). Priorize categorias supérfluas e ajustáveis.',
      '- Em `ordemPagamentoDividas`, use APENAS `dividaId` presentes em `dividas`, respeitando a ordem Avalanche (maiores juros primeiro).',
      '- Não recomende investimentos; o foco é estancar o vermelho, cortar desperdícios e quitar dívidas.',
      '',
      'SNAPSHOT CALCULADO PELO SISTEMA:',
      resumirSnapshotParaPrompt(snapshot),
    ].join('\n');

    const response = await ai.models.generateContent({
      model: MODELO_GEMINI_CONSULTOR,
      contents: prompt,
      config: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            vereditoCurto: { type: Type.STRING },
            diagnosticoDetalhado: { type: Type.STRING },
            alertasPrioritarios: { type: Type.ARRAY, items: { type: Type.STRING } },
            cortes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  categoriaId: { type: Type.STRING },
                  percentualReducao: { type: Type.INTEGER },
                  motivo: { type: Type.STRING },
                },
                required: ['categoriaId', 'percentualReducao', 'motivo'],
              },
            },
            ordemPagamentoDividas: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dividaId: { type: Type.STRING },
                  motivo: { type: Type.STRING },
                },
                required: ['dividaId', 'motivo'],
              },
            },
            acoesImediatas: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'vereditoCurto',
            'diagnosticoDetalhado',
            'alertasPrioritarios',
            'cortes',
            'ordemPagamentoDividas',
            'acoesImediatas',
          ],
        },
      },
    });

    const usage = response.usageMetadata;
    const custoUsdCents = this.registrarUso(
      MODELO_GEMINI_CONSULTOR,
      'diagnostico_mensal',
      usage?.promptTokenCount ?? 0,
      usage?.candidatesTokenCount ?? 0
    );

    if (!response.text) {
      throw new Error('O Gemini não retornou o diagnóstico estruturado.');
    }

    const dados = diagnosticoBrutoSchema.parse(JSON.parse(response.text));
    return { dados, modelo: MODELO_GEMINI_CONSULTOR, custoUsdCents };
  }

  public async gerarPlanoAlocacao(
    snapshot: SnapshotConsultor,
    valorRecebidoCentavos: number,
    observacaoUsuario: string | undefined,
    tom: TomIA
  ): Promise<{ dados: SaidaBrutaAlocacaoIa; modelo: string; custoUsdCents: number }> {
    const ai = this.obterInstancia();

    const prompt = [
      instrucaoTom(tom),
      `O usuário acabou de receber/disponibilizar EXATAMENTE ${formatarMoeda(valorRecebidoCentavos)} agora.`,
      observacaoUsuario ? `Contexto informado pelo usuário: "${observacaoUsuario}".` : '',
      'Sua tarefa é decidir com frieza matemática:',
      '1. `pagarAgora`: ordem exata de quais `compromissoId` de `compromissosPendentes` pagar agora (primeiro sobrevivência/essenciais, depois faturas/dívidas com juros mais altos — evitar rotativo de cartão e cheque especial!).',
      '2. `deixarProximoMes`: quais `compromissoId` deixar para o próximo mês ou renegociar caso o dinheiro não dê (sempre empurrando primeiro o que tem menor custo de atraso/juros).',
      '3. `cortarImediatamente`: quais `categoriaId` de `gastosPorCategoria` cortar agora (e o % de redução).',
      'REGRAS ANTI-ALUCINAÇÃO:',
      '- Use APENAS `compromissoId` que existem em `compromissosPendentes` e `categoriaId` que existem em `gastosPorCategoria`.',
      '- O código TypeScript fará toda a alocação exata de centavos — você decide a prioridade estratégica e o motivo direto.',
      '',
      'SNAPSHOT CALCULADO PELO SISTEMA:',
      resumirSnapshotParaPrompt(snapshot),
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: MODELO_GEMINI_CONSULTOR,
      contents: prompt,
      config: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            resumoEstrategia: { type: Type.STRING },
            pagarAgora: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  compromissoId: { type: Type.STRING },
                  motivo: { type: Type.STRING },
                },
                required: ['compromissoId', 'motivo'],
              },
            },
            deixarProximoMes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  compromissoId: { type: Type.STRING },
                  motivo: { type: Type.STRING },
                },
                required: ['compromissoId', 'motivo'],
              },
            },
            cortarImediatamente: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  categoriaId: { type: Type.STRING },
                  percentualReducao: { type: Type.INTEGER },
                  motivo: { type: Type.STRING },
                },
                required: ['categoriaId', 'percentualReducao', 'motivo'],
              },
            },
            alertaRisco: { type: Type.STRING, nullable: true },
          },
          required: [
            'resumoEstrategia',
            'pagarAgora',
            'deixarProximoMes',
            'cortarImediatamente',
            'alertaRisco',
          ],
        },
      },
    });

    const usage = response.usageMetadata;
    const custoUsdCents = this.registrarUso(
      MODELO_GEMINI_CONSULTOR,
      'plano_alocacao_renda',
      usage?.promptTokenCount ?? 0,
      usage?.candidatesTokenCount ?? 0
    );

    if (!response.text) {
      throw new Error('O Gemini não retornou o plano de alocação estruturado.');
    }

    const dados = alocacaoBrutaSchema.parse(JSON.parse(response.text));
    return { dados, modelo: MODELO_GEMINI_CONSULTOR, custoUsdCents };
  }

  public async responderChat(
    snapshot: SnapshotConsultor,
    historico: MensagemChatConsultor[],
    pergunta: string,
    tom: TomIA
  ): Promise<{ resposta: string; modelo: string; custoUsdCents: number }> {
    const ai = this.obterInstancia();

    const contextoSistema = [
      instrucaoTom(tom),
      'Responda exclusivamente com base nos números reais do snapshot abaixo. Se o usuário perguntar sobre algo que não está nos dados, diga claramente que o dado não está registrado ainda. Nunca invente valores nem recomende investimentos.',
      '',
      'SNAPSHOT DO MÊS:',
      resumirSnapshotParaPrompt(snapshot),
    ].join('\n');

    const historicoRecente = historico.slice(-8).map((m) => ({
      role: m.papel === 'usuario' ? 'user' : 'model',
      parts: [{ text: m.texto }],
    }));

    const response = await ai.models.generateContent({
      model: MODELO_GEMINI_CONSULTOR,
      contents: [
        ...historicoRecente,
        { role: 'user', parts: [{ text: pergunta }] },
      ],
      config: {
        systemInstruction: contextoSistema,
        temperature: 0.3,
      },
    });

    const usage = response.usageMetadata;
    const custoUsdCents = this.registrarUso(
      MODELO_GEMINI_CONSULTOR,
      'chat_consultor',
      usage?.promptTokenCount ?? 0,
      usage?.candidatesTokenCount ?? 0
    );

    const resposta = response.text?.trim();
    if (!resposta) {
      throw new Error('O Gemini não devolveu uma resposta. Tente reformular a pergunta.');
    }

    return { resposta, modelo: MODELO_GEMINI_CONSULTOR, custoUsdCents };
  }
}


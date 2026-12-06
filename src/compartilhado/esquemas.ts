import { z } from 'zod';
import { validarDataIntervalo } from '@/dominio/datas';

export const bancoSchema = z.enum([
  'caixa',
  'bb',
  'bradesco',
  'mercadopago',
  'nubank',
  'asaas',
  'carteira',
  'outro',
]);

export const tipoContaSchema = z.enum(['corrente', 'poupanca', 'carteira']);
export const bandeiraSchema = z.enum(['visa', 'mastercard', 'elo', 'outra']);
export const classificacaoSchema = z.enum(['essencial', 'ajustavel', 'superfluo']);
export const duracaoRecorrenciaSchema = z.enum(['6', '12', '24', 'sempre']);
export const temaSchema = z.enum(['claro', 'escuro', 'sistema']);
export const filtroExtratoSchema = z.enum([
  'todos',
  'fixas',
  'parceladas',
  'variaveis',
  'receitas',
  'transferencias',
]);

export const dataIsoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato AAAA-MM-DD')
  .refine(validarDataIntervalo, 'Data fora do intervalo permitido (2000 a 2100)');

export const mesRefSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês deve estar no formato AAAA-MM');

export const centavosPositivosSchema = z
  .number()
  .int('Valor deve estar em centavos inteiros')
  .positive('Valor deve ser maior que zero')
  .max(999_999_999_99, 'Valor acima do limite permitido');

export const centavosQualquerSchema = z
  .number()
  .int('Valor deve estar em centavos inteiros')
  .min(-999_999_999_99)
  .max(999_999_999_99);

export const criarContaSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome da conta').max(60, 'Nome muito longo'),
  banco: bancoSchema,
  tipo: tipoContaSchema,
  saldoInicial: centavosQualquerSchema,
  dataSaldoInicial: dataIsoSchema,
});

export const editarContaSchema = z.object({
  id: z.string().min(1),
  nome: z.string().trim().min(1, 'Informe o nome da conta').max(60, 'Nome muito longo'),
  banco: bancoSchema,
  tipo: tipoContaSchema,
  saldoInicial: centavosQualquerSchema,
  dataSaldoInicial: dataIsoSchema,
  atualizarConferenciaSaldo: z.boolean().optional(),
});

export const criarCartaoSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome do cartão').max(60, 'Nome muito longo'),
  banco: bancoSchema,
  bandeira: bandeiraSchema,
  limite: centavosPositivosSchema,
  diaFechamento: z.number().int().min(1).max(31),
  diaVencimento: z.number().int().min(1).max(31),
  contaPagamentoId: z.string().min(1).nullable(),
});

export const editarCartaoSchema = criarCartaoSchema.extend({
  id: z.string().min(1),
});

export const criarCategoriaSchema = z.object({
  parentId: z.string().min(1).nullable().optional(),
  nome: z.string().trim().min(1, 'Informe o nome da categoria').max(50, 'Nome muito longo'),
  tipo: z.enum(['receita', 'despesa']),
  icone: z.string().trim().min(1).max(40).default('circle-dot'),
  cor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Cor inválida').default('#1F6F5C'),
  classificacao: classificacaoSchema.nullable(),
  limiteMensal: centavosPositivosSchema.nullable().optional(),
});

export const editarCategoriaSchema = criarCategoriaSchema.extend({
  id: z.string().min(1),
});

export const criarLancamentoSchema = z
  .object({
    modo: z.enum(['despesa', 'receita', 'cartao', 'estorno']),
    descricao: z
      .string()
      .trim()
      .min(1, 'Informe uma descrição')
      .max(120, 'Descrição pode ter no máximo 120 caracteres'),
    valor: centavosPositivosSchema,
    data: dataIsoSchema,
    categoriaId: z.string().min(1).nullable(),
    contaId: z.string().min(1).nullable().optional(),
    cartaoId: z.string().min(1).nullable().optional(),
    parcelas: z.number().int().min(1).max(48).default(1),
    repetir: z.boolean().default(false),
    duracaoRecorrencia: duracaoRecorrenciaSchema.optional(),
    observacao: z.string().trim().max(300).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.modo === 'despesa' || val.modo === 'receita') {
      if (!val.contaId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Selecione uma conta bancária.',
          path: ['contaId'],
        });
      }
      if (val.parcelas > 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Parcelamento está disponível apenas para compras no cartão.',
          path: ['parcelas'],
        });
      }
    }
    if (val.modo === 'cartao' || val.modo === 'estorno') {
      if (!val.cartaoId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Selecione um cartão de crédito.',
          path: ['cartaoId'],
        });
      }
    }
    if (val.modo === 'estorno' && (val.parcelas > 1 || val.repetir)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Estorno não pode ser parcelado nem recorrente.',
        path: ['modo'],
      });
    }
    if (val.repetir && val.parcelas > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Escolha parcelar ou repetir, não os dois ao mesmo tempo.',
        path: ['repetir'],
      });
    }
  });

export const editarLancamentoSchema = z.object({
  id: z.string().min(1),
  descricao: z
    .string()
    .trim()
    .min(1, 'Informe uma descrição')
    .max(120, 'Descrição pode ter no máximo 120 caracteres'),
  valor: centavosPositivosSchema,
  data: dataIsoSchema,
  categoriaId: z.string().min(1).nullable(),
  observacao: z.string().trim().max(300).nullable().optional(),
  escopo: z.enum(['so_este', 'este_e_proximos']).default('so_este'),
});

export const excluirLancamentoSchema = z.object({
  id: z.string().min(1),
  escopo: z.enum(['so_este', 'este_e_proximos', 'parcelamento_inteiro']).default('so_este'),
});

export const confirmarLancamentoDetalhadoSchema = z.object({
  id: z.string().min(1),
  contaId: z.string().min(1).optional(),
  data: dataIsoSchema.optional(),
  valor: centavosPositivosSchema.optional(),
});

export const pagarFaturaSchema = z.object({
  cartaoId: z.string().min(1),
  faturaId: z.string().min(1),
  contaId: z.string().min(1),
  valor: centavosPositivosSchema,
  data: dataIsoSchema,
});

export const moverFaturaCartaoSchema = z.object({
  faturaOrigemId: z.string().min(1),
  cartaoDestinoId: z.string().min(1),
  mesReferenciaDestino: mesRefSchema.optional(),
  moverParcelasFuturas: z.boolean().default(true),
});

export const alterarCompetenciaFaturaSchema = z.object({
  faturaId: z.string().min(1),
  novoMesReferencia: mesRefSchema,
});

export const excluirFaturaCompletaSchema = z.object({
  faturaId: z.string().min(1),
  incluirParcelasFuturas: z.boolean().default(true),
});

export const transferirSchema = z
  .object({
    contaOrigemId: z.string().min(1, 'Selecione a conta de origem'),
    contaDestinoId: z.string().min(1, 'Selecione a conta de destino'),
    valor: centavosPositivosSchema,
    data: dataIsoSchema,
    descricao: z.string().trim().max(120).optional(),
  })
  .refine((v) => v.contaOrigemId !== v.contaDestinoId, {
    message: 'A conta de destino precisa ser diferente da conta de origem.',
    path: ['contaDestinoId'],
  });

export const atualizarConfigSchema = z.object({
  nome: z.string().trim().min(1, 'Informe seu nome').max(60).optional(),
  rendaReferencia: z.number().int().min(0).max(999_999_999_99).optional(),
  tema: temaSchema.optional(),
  nomeDispositivo: z.string().trim().min(1).max(60).optional(),
  limiteMensalIaUsdCents: z.number().int().min(50).max(10000).optional(),
});

export const salvarCredenciaisGoogleSchema = z.object({
  clientId: z.string().trim().min(10, 'Client ID do Google inválido').max(200),
  clientSecret: z.string().trim().max(200).optional(),
});

// ==================== ETAPA 3: DÍVIDAS, METAS E CONSULTOR ====================

export const tipoDividaSchema = z.enum([
  'rotativo',
  'cheque_especial',
  'consignado',
  'emprestimo',
  'financiamento',
  'outro',
]);

export const criarDividaSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome da dívida').max(80),
  tipo: tipoDividaSchema,
  saldo: centavosPositivosSchema,
  jurosMensalBps: z.number().int().min(0).max(50000), // até 500% a.m.
  pagamentoMinimo: z.number().int().min(0).max(999_999_999_99),
  diaVencimento: z.number().int().min(1).max(31).nullable().optional(),
  recorrenciaId: z.string().min(1).nullable().optional(),
});

export const editarDividaSchema = criarDividaSchema.extend({
  id: z.string().min(1),
});

export const amortizarDividaSchema = z.object({
  id: z.string().min(1),
  valorAmortizado: centavosPositivosSchema,
});

export const criarMetaSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome da meta').max(80),
  valorAlvo: centavosPositivosSchema,
  valorAtual: z.number().int().min(0).max(999_999_999_99).default(0),
  prazo: dataIsoSchema.nullable().optional(),
});

export const editarMetaSchema = criarMetaSchema.extend({
  id: z.string().min(1),
});

export const aportarMetaSchema = z.object({
  id: z.string().min(1),
  valor: centavosPositivosSchema,
  data: dataIsoSchema.optional(),
});

export const executarAlocacaoSchema = z.object({
  mesReferencia: mesRefSchema,
  valorRecebidoCentavos: centavosPositivosSchema,
  observacao: z.string().trim().max(400).optional(),
});

export const aplicarCortesLimitesSchema = z.array(
  z.object({
    categoriaId: z.string().min(1),
    novoLimiteCentavos: z.number().int().min(0).max(999_999_999_99),
  })
);

// ==================== CONTRACHEQUE (OLERITE) E CONSIGNADOS ====================

export const naturezaRubricaSchema = z.enum([
  'provento',
  'desconto_oficial',
  'consignado',
  'outro_desconto',
]);

export const criarConsignadoSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome do consignado').max(90),
  instituicao: z.string().trim().max(60).default(''),
  codigoRubrica: z.string().trim().max(30).nullable().optional(),
  valorParcela: centavosPositivosSchema,
  parcelaAtual: z.number().int().min(0).max(240),
  totalParcelas: z.number().int().min(1).max(240),
  jurosMensalBps: z.number().int().min(0).max(15000).default(180),
  saldoDevedorManual: centavosPositivosSchema.nullable().optional(),
  ultimaCompetencia: mesRefSchema.nullable().optional(),
  observacao: z.string().trim().max(300).nullable().optional(),
});

export const editarConsignadoSchema = criarConsignadoSchema.extend({
  id: z.string().min(1),
  ativo: z.boolean().optional(),
});

export const quitarAmortizarConsignadoSchema = z.object({
  id: z.string().min(1),
  modo: z.enum(['quitar_total', 'amortizar_parcelas']),
  parcelasAbatidas: z.number().int().min(1).max(240).optional(),
  valorPagoCentavos: centavosPositivosSchema.optional(),
  contaDebitoId: z.string().min(1).nullable().optional(),
  dataPagamento: dataIsoSchema.optional(),
});

export const confirmarContrachequeSchema = z.object({
  competencia: mesRefSchema,
  dataRecebimento: dataIsoSchema,
  orgaoEmpregador: z.string().trim().max(90).default(''),
  nomeArquivo: z.string().trim().max(180).nullable().optional(),
  contaDestinoId: z.string().min(1).nullable(),
  lancarLiquidoNaConta: z.boolean().default(true),
  atualizarRendaReferencia: z.boolean().default(true),
  itens: z
    .array(
      z.object({
        codigo: z.string().trim().max(30).nullable(),
        descricao: z.string().trim().min(1).max(120),
        natureza: naturezaRubricaSchema,
        valor: centavosPositivosSchema,
        parcelaAtual: z.number().int().min(0).max(240).nullable(),
        totalParcelas: z.number().int().min(1).max(240).nullable(),
        consignadoVinculadoId: z.string().min(1).nullable(),
      })
    )
    .min(1, 'Adicione ao menos um item ao contracheque.'),
});


import type {
  Categoria,
  Lancamento,
  LancamentoEnriquecido,
  ResumoInicio,
} from '@/compartilhado/tipos';
import type { Divida, MetaFinanceira } from '@/compartilhado/tiposConsultor';
import type {
  DividaMobile,
  FilaMobile,
  ItemFilaMobile,
  ResumoMobile,
} from '@/compartilhado/tiposMobileSync';
import { montarDataComDiaAjustado, somarMeses } from '@/dominio/datas';
import { calcularAvisosVencimento } from '@/dominio/estatisticas';
import { montarFaturaComTotais } from '@/dominio/fatura';

export interface RepoParaPonteMobile {
  hoje(): string;
  agoraIso(): string;
  obterResumoInicio(mesReferencia: string): ResumoInicio;
  listarCategorias(): Categoria[];
  listarLancamentosEnriquecidos(): LancamentoEnriquecido[];
  listarTodosLancamentos(): Lancamento[];
  listarFaturas(): ReturnType<import('@/main/db/repositorio').RepositorioDelogoFin['listarFaturas']>;
  listarCartoes(): ReturnType<import('@/main/db/repositorio').RepositorioDelogoFin['listarCartoes']>;
  criarLancamento(entrada: unknown): { lancamentosCriados: Lancamento[] };
  confirmarLancamento(entrada: unknown): Lancamento;
  transferirEntreContas(entrada: unknown): Lancamento;
}

export interface ConsultorParaPonteMobile {
  listarMetas(): MetaFinanceira[];
  listarDividas(): Divida[];
  aportarMeta(entrada: unknown): MetaFinanceira;
  amortizarDivida(entrada: unknown): Divida[];
}

function mapDividaParaMobile(d: Divida, mesRef: string): DividaMobile {
  const ano = Number.parseInt(mesRef.slice(0, 4), 10);
  const mes = Number.parseInt(mesRef.slice(5, 7), 10);
  const valorParcela = d.pagamentoMinimo > 0 ? d.pagamentoMinimo : d.saldo;

  const matchParcelas = d.nome.match(/\((\d+)\/(\d+)\)/);
  let parcelasPagas = 0;
  let totalParcelas =
    valorParcela > 0 ? Math.max(1, Math.ceil(d.saldo / valorParcela)) : 1;

  if (matchParcelas) {
    parcelasPagas = Number.parseInt(matchParcelas[1], 10);
    totalParcelas = Math.max(parcelasPagas, Number.parseInt(matchParcelas[2], 10));
  }

  return {
    id: d.id,
    nome: d.nome,
    tipo: d.tipo,
    saldo: d.saldo,
    valorParcela,
    parcelasPagas,
    totalParcelas,
    proximoVencimento: d.diaVencimento
      ? montarDataComDiaAjustado(ano, mes, d.diaVencimento)
      : null,
    jurosMensalBps: d.jurosMensalBps,
    ativa: d.ativa,
  };
}

/**
 * Gera o snapshot compacto `resumo-mobile.json` a partir do SQLite local do Desktop.
 */
export function gerarResumoMobile(
  repo: RepoParaPonteMobile,
  consultor: ConsultorParaPonteMobile
): ResumoMobile {
  const hoje = repo.hoje();
  const mesReferencia = hoje.slice(0, 7);
  const resumoInicio = repo.obterResumoInicio(mesReferencia);
  const categorias = repo.listarCategorias();
  const lancamentosEnriq = repo.listarLancamentosEnriquecidos();
  const lancamentosRaw = repo.listarTodosLancamentos();
  const cartoes = repo.listarCartoes();
  const faturas = repo.listarFaturas();
  const metas = consultor.listarMetas();
  const dividas = consultor.listarDividas();

  const faturasComTotais = faturas.map((f) =>
    montarFaturaComTotais(
      f,
      lancamentosRaw.filter((l) => l.faturaId === f.id),
      hoje
    )
  );

  const avisos = calcularAvisosVencimento({
    hoje,
    cartoes,
    faturasComTotais,
    lancamentos: lancamentosEnriq,
    dividas,
    janelaDias: 7,
  });

  const mesMin = somarMeses(mesReferencia, -2);
  const mesMax = somarMeses(mesReferencia, 2);
  const lancamentosJanela = lancamentosEnriq
    .filter((l) => {
      const m = l.data.slice(0, 7);
      return m >= mesMin && m <= mesMax;
    })
    .slice(0, 400);

  const saldoDisponivel = resumoInicio.contas.reduce(
    (acc, c) => acc + c.saldo.saldoConfirmado,
    0
  );

  return {
    schemaVersion: 1,
    geradoEm: repo.agoraIso(),
    mesReferencia,
    hoje,
    usuario: {
      nome: resumoInicio.config.nome,
    },
    saldoDisponivel,
    termometro: resumoInicio.termometro,
    contas: resumoInicio.contas.map((c) => ({
      id: c.id,
      nome: c.nome,
      banco: c.banco,
      tipo: c.tipo,
      saldoConfirmado: c.saldo.saldoConfirmado,
      saldoComPrevistos: c.saldo.saldoComPrevistos,
    })),
    cartoes: resumoInicio.cartoes.map((cc) => {
      const faturaAtiva = cc.faturaParaPagar ?? cc.faturaAtual;
      return {
        id: cc.id,
        nome: cc.nome,
        banco: cc.banco,
        bandeira: cc.bandeira,
        limite: cc.limite,
        comprometido: cc.limiteCalculado.comprometido,
        disponivel: cc.limiteCalculado.disponivel,
        percentualUsado: cc.limiteCalculado.percentualUsado,
        faturaAtualValor: faturaAtiva?.restante ?? 0,
        faturaAtualVencimento: faturaAtiva?.vencimento ?? null,
        faturaAtualMesReferencia: faturaAtiva?.mesReferencia ?? null,
        faturaStatus: faturaAtiva?.status ?? null,
      };
    }),
    categorias: categorias.map((cat) => ({
      id: cat.id,
      parentId: cat.parentId ?? null,
      nome: cat.nome,
      tipo: cat.tipo,
      icone: cat.icone,
      cor: cat.cor,
    })),
    alertas: avisos,
    lancamentos: lancamentosJanela.map((l) => ({
      id: l.id,
      data: l.data,
      mesAtribuido: l.mesAtribuido,
      descricao: l.descricao,
      valor: l.valor,
      tipo: l.tipo,
      status: l.status,
      contaId: l.contaId,
      contaNome: l.contaNome,
      contaDestinoId: l.contaDestinoId,
      contaDestinoNome: l.contaDestinoNome,
      cartaoId: l.cartaoId,
      cartaoNome: l.cartaoNome,
      categoriaId: l.categoriaId,
      categoriaNome: l.categoriaNome,
      categoriaCor: l.categoriaCor,
      categoriaIcone: l.categoriaIcone,
      grupoParcelasId: l.grupoParcelasId,
      parcelaNumero: l.parcelaNumero,
      parcelaTotal: l.parcelaTotal,
    })),
    metas: metas.map((m) => ({
      id: m.id,
      nome: m.nome,
      valorAlvo: m.valorAlvo,
      valorAtual: m.valorAtual,
      prazo: m.prazo,
      percentualConcluido: m.percentualConcluido,
    })),
    dividas: dividas.map((d) => mapDividaParaMobile(d, mesReferencia)),
  };
}

export interface ResultadoConsumoFilaMobile {
  aplicados: number;
  erros: Array<{ id: string; erro: string }>;
  filaRestante: FilaMobile;
}

/**
 * Aplica os itens pendentes de `fila-mobile.json` no Desktop e retorna a fila restante.
 */
export function consumirFilaMobile(
  fila: FilaMobile,
  repo: RepoParaPonteMobile,
  consultor: ConsultorParaPonteMobile
): ResultadoConsumoFilaMobile {
  const itens = Array.isArray(fila?.itens) ? fila.itens : [];
  const erros: Array<{ id: string; erro: string }> = [];
  const naoAplicados: ItemFilaMobile[] = [];
  let aplicados = 0;

  for (const item of itens) {
    try {
      if (item.acao === 'novo_lancamento') {
        const d = item.dados;
        if (d.tipo === 'transferencia') {
          if (!d.contaId || !d.contaDestinoId) {
            throw new Error('Transferência sem conta de origem ou destino.');
          }
          repo.transferirEntreContas({
            contaOrigemId: d.contaId,
            contaDestinoId: d.contaDestinoId,
            valor: d.valor,
            data: d.data,
            descricao: d.descricao,
          });
        } else {
          const criado = repo.criarLancamento({
            modo: d.tipo,
            descricao: d.descricao,
            valor: d.valor,
            data: d.data,
            categoriaId: d.categoriaId ?? null,
            contaId: d.tipo === 'cartao' ? null : d.contaId,
            cartaoId: d.tipo === 'cartao' ? d.cartaoId : null,
            parcelas: d.tipo === 'cartao' ? Math.max(1, d.totalParcelas || 1) : 1,
            repetir: false,
            observacao: 'Lançado via DelogoFin Mobile',
          });

          const primeiro = criado.lancamentosCriados[0];
          if (
            primeiro &&
            d.tipo !== 'cartao' &&
            d.status === 'confirmado' &&
            primeiro.status === 'previsto'
          ) {
            repo.confirmarLancamento({ id: primeiro.id, data: d.data });
          }
        }
        aplicados += 1;
      } else if (item.acao === 'confirmar_lancamento') {
        repo.confirmarLancamento({
          id: item.dados.lancamentoId,
          data: item.dados.dataPagamento,
        });
        aplicados += 1;
      } else if (item.acao === 'aportar_meta') {
        const metaAtualizada = consultor.aportarMeta({
          id: item.dados.metaId,
          valor: item.dados.valor,
          data: item.dados.data,
        });
        if (item.dados.contaId) {
          const criado = repo.criarLancamento({
            modo: 'despesa',
            descricao: `Aporte: ${metaAtualizada.nome}`,
            valor: item.dados.valor,
            data: item.dados.data,
            categoriaId: null,
            contaId: item.dados.contaId,
            cartaoId: null,
            parcelas: 1,
            repetir: false,
            observacao: 'Aporte via DelogoFin Mobile',
          });
          const primeiro = criado.lancamentosCriados[0];
          if (primeiro && primeiro.status === 'previsto') {
            repo.confirmarLancamento({ id: primeiro.id, data: item.dados.data });
          }
        }
        aplicados += 1;
      } else if (item.acao === 'pagar_parcela_divida') {
        const dividaAlvo = consultor
          .listarDividas()
          .find((d) => d.id === item.dados.dividaId);
        if (!item.dados.dividaId.startsWith('auto-')) {
          consultor.amortizarDivida({
            id: item.dados.dividaId,
            valorAmortizado: item.dados.valor,
          });
        }
        if (item.dados.contaId) {
          const criado = repo.criarLancamento({
            modo: 'despesa',
            descricao: `Parcela: ${dividaAlvo?.nome ?? 'Dívida'}`,
            valor: item.dados.valor,
            data: item.dados.data,
            categoriaId: null,
            contaId: item.dados.contaId,
            cartaoId: null,
            parcelas: 1,
            repetir: false,
            observacao: 'Pagamento via DelogoFin Mobile',
          });
          const primeiro = criado.lancamentosCriados[0];
          if (primeiro && primeiro.status === 'previsto') {
            repo.confirmarLancamento({ id: primeiro.id, data: item.dados.data });
          }
        }
        aplicados += 1;
      } else {
        naoAplicados.push(item);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      erros.push({ id: item.id, erro: msg });
      // Se o registro alvo já não existe no Desktop, descartamos da fila para evitar loop infinito;
      // caso contrário, mantemos na fila.
      if (!/não encontrad/i.test(msg)) {
        naoAplicados.push(item);
      }
    }
  }

  return {
    aplicados,
    erros,
    filaRestante: {
      schemaVersion: 1,
      atualizadoEm: repo.agoraIso(),
      deviceId: fila.deviceId ?? 'desktop',
      itens: naoAplicados,
    },
  };
}

import type {
  CartaoMobile,
  ContaMobile,
  DividaMobile,
  ItemFilaMobile,
  LancamentoMobile,
  MetaMobile,
  ResumoMobile,
  TermometroMobile,
} from '@/tipos/sync';

/**
 * Regra do Desktop v1.4.0 para o Calendário:
 * Compras parceladas no cartão aparecem apenas no dia da compra (parcela 1 ou compra à vista).
 * As parcelas seguintes (parcelaNumero > 1) são filtradas fora do calendário para não poluir meses futuros.
 */
export function filtrarEventosCalendario(
  lancamentos: LancamentoMobile[],
  mesReferencia: string
): LancamentoMobile[] {
  return lancamentos.filter((item) => {
    if (!item.data.startsWith(mesReferencia)) return false;
    if (item.cartaoId && item.parcelaTotal && item.parcelaTotal > 1) {
      return (item.parcelaNumero ?? 1) === 1;
    }
    return true;
  });
}

function recalcularTermometro(base: TermometroMobile): TermometroMobile {
  const comprometido = base.fixas + base.faturas + base.variaveis;
  const sobra = base.renda - comprometido;
  const noVermelho = base.renda > 0 ? comprometido > base.renda : comprometido > 0;
  const semRenda = base.renda <= 0;

  if (semRenda) {
    return {
      ...base,
      comprometido,
      sobra,
      noVermelho,
      semRenda,
      percentuais: { fixas: 0, faturas: 0, variaveis: 0, estourado: 0 },
    };
  }

  const pct = (valor: number) => Math.max(0, Math.round((valor / base.renda) * 100));
  const fixas = pct(base.fixas);
  const faturas = pct(base.faturas);
  const variaveis = pct(base.variaveis);
  const totalPct = Math.round((comprometido / base.renda) * 100);
  const estourado = Math.max(0, totalPct - 100);

  return {
    ...base,
    comprometido,
    sobra,
    noVermelho,
    semRenda,
    percentuais: {
      fixas,
      faturas,
      variaveis,
      estourado,
    },
  };
}

function ajustarSaldoConta(
  contas: ContaMobile[],
  contaId: string | null,
  deltaConfirmado: number,
  deltaPrevisto: number
): void {
  if (!contaId) return;
  const conta = contas.find((c) => c.id === contaId);
  if (!conta) return;
  conta.saldoConfirmado += deltaConfirmado;
  conta.saldoComPrevistos += deltaPrevisto;
}

function ajustarCartao(cartoes: CartaoMobile[], cartaoId: string | null, valorCompra: number): void {
  if (!cartaoId || valorCompra <= 0) return;
  const cartao = cartoes.find((c) => c.id === cartaoId);
  if (!cartao) return;
  cartao.comprometido += valorCompra;
  cartao.disponivel = Math.max(0, cartao.limite - cartao.comprometido);
  cartao.percentualUsado =
    cartao.limite > 0 ? Math.min(100, Math.round((cartao.comprometido / cartao.limite) * 100)) : 0;
  cartao.faturaAtualValor += valorCompra;
}

/**
 * Projeta localmente os itens ainda pendentes na `fila-mobile.json` sobre o último `resumo-mobile.json`
 * recebido do Google Drive, mantendo a interface reativa mesmo offline.
 */
export function aplicarFilaOtimista(resumo: ResumoMobile, fila: ItemFilaMobile[]): ResumoMobile {
  if (fila.length === 0) return resumo;

  const contas: ContaMobile[] = resumo.contas.map((c) => ({ ...c }));
  const cartoes: CartaoMobile[] = resumo.cartoes.map((c) => ({ ...c }));
  const lancamentos: LancamentoMobile[] = resumo.lancamentos.map((l) => ({ ...l }));
  const metas: MetaMobile[] = resumo.metas.map((m) => ({ ...m }));
  const dividas: DividaMobile[] = resumo.dividas.map((d) => ({ ...d }));
  let alertas = resumo.alertas.map((a) => ({ ...a }));
  const termometroBase: TermometroMobile = {
    ...resumo.termometro,
    percentuais: { ...resumo.termometro.percentuais },
  };

  for (const item of fila) {
    if (item.acao === 'novo_lancamento') {
      const d = item.dados;
      const categoria = resumo.categorias.find((c) => c.id === d.categoriaId) ?? null;
      const conta = contas.find((c) => c.id === d.contaId) ?? null;
      const contaDest = contas.find((c) => c.id === d.contaDestinoId) ?? null;
      const cartao = cartoes.find((c) => c.id === d.cartaoId) ?? null;
      const mesAtribuido = d.data.slice(0, 7);

      const tipoLanc = d.tipo === 'cartao' ? 'despesa' : d.tipo;
      const totalParcelas = d.tipo === 'cartao' ? Math.max(1, d.totalParcelas || 1) : null;
      const valorParcela =
        d.tipo === 'cartao' && totalParcelas && totalParcelas > 1
          ? Math.round(d.valor / totalParcelas)
          : d.valor;

      const novo: LancamentoMobile = {
        id: `fila-${item.id}`,
        data: d.data,
        mesAtribuido,
        descricao: d.descricao,
        valor: d.tipo === 'cartao' ? valorParcela : d.valor,
        tipo: tipoLanc,
        status: d.tipo === 'cartao' ? 'confirmado' : d.status,
        contaId: d.tipo === 'cartao' ? null : d.contaId,
        contaNome: d.tipo === 'cartao' ? null : (conta?.nome ?? null),
        contaDestinoId: d.tipo === 'transferencia' ? d.contaDestinoId : null,
        contaDestinoNome: d.tipo === 'transferencia' ? (contaDest?.nome ?? null) : null,
        cartaoId: d.tipo === 'cartao' ? d.cartaoId : null,
        cartaoNome: d.tipo === 'cartao' ? (cartao?.nome ?? null) : null,
        categoriaId: d.categoriaId,
        categoriaNome: categoria?.nome ?? (d.tipo === 'transferencia' ? 'Transferência' : null),
        categoriaCor: categoria?.cor ?? null,
        categoriaIcone: categoria?.icone ?? null,
        grupoParcelasId: totalParcelas && totalParcelas > 1 ? `gp-${item.id}` : null,
        parcelaNumero: totalParcelas && totalParcelas > 1 ? 1 : null,
        parcelaTotal: totalParcelas && totalParcelas > 1 ? totalParcelas : null,
        pendenteSync: true,
      };
      lancamentos.unshift(novo);

      if (d.tipo === 'despesa') {
        const deltaConf = d.status === 'confirmado' ? -d.valor : 0;
        ajustarSaldoConta(contas, d.contaId, deltaConf, -d.valor);
        if (mesAtribuido === resumo.mesReferencia) {
          termometroBase.variaveis += d.valor;
        }
      } else if (d.tipo === 'receita') {
        const deltaConf = d.status === 'confirmado' ? d.valor : 0;
        ajustarSaldoConta(contas, d.contaId, deltaConf, d.valor);
        if (mesAtribuido === resumo.mesReferencia) {
          termometroBase.renda += d.valor;
        }
      } else if (d.tipo === 'transferencia') {
        const deltaConf = d.status === 'confirmado' ? d.valor : 0;
        ajustarSaldoConta(contas, d.contaId, -deltaConf, -d.valor);
        ajustarSaldoConta(contas, d.contaDestinoId, deltaConf, d.valor);
      } else if (d.tipo === 'cartao') {
        ajustarCartao(cartoes, d.cartaoId, d.valor);
        if (mesAtribuido === resumo.mesReferencia) {
          termometroBase.faturas += valorParcela;
        }
      }
    } else if (item.acao === 'confirmar_lancamento') {
      const alvo = lancamentos.find((l) => l.id === item.dados.lancamentoId);
      if (alvo && alvo.status !== 'confirmado') {
        alvo.status = 'confirmado';
        alvo.pendenteSync = true;
        if (alvo.tipo === 'despesa' || alvo.tipo === 'pagamento_fatura') {
          ajustarSaldoConta(contas, alvo.contaId, -alvo.valor, 0);
        } else if (alvo.tipo === 'receita' || alvo.tipo === 'estorno') {
          ajustarSaldoConta(contas, alvo.contaId, alvo.valor, 0);
        } else if (alvo.tipo === 'transferencia') {
          ajustarSaldoConta(contas, alvo.contaId, -alvo.valor, 0);
          ajustarSaldoConta(contas, alvo.contaDestinoId, alvo.valor, 0);
        }
      }
      alertas = alertas.filter((a) => a.referenciaId !== item.dados.lancamentoId);
    } else if (item.acao === 'aportar_meta') {
      const meta = metas.find((m) => m.id === item.dados.metaId);
      if (meta) {
        meta.valorAtual += item.dados.valor;
        meta.percentualConcluido =
          meta.valorAlvo > 0
            ? Math.min(100, Math.round((meta.valorAtual / meta.valorAlvo) * 100))
            : 100;
      }
      ajustarSaldoConta(contas, item.dados.contaId, -item.dados.valor, -item.dados.valor);

      const conta = contas.find((c) => c.id === item.dados.contaId);
      lancamentos.unshift({
        id: `fila-${item.id}`,
        data: item.dados.data,
        mesAtribuido: item.dados.data.slice(0, 7),
        descricao: `Aporte: ${meta?.nome ?? 'Meta'}`,
        valor: item.dados.valor,
        tipo: 'despesa',
        status: 'confirmado',
        contaId: item.dados.contaId,
        contaNome: conta?.nome ?? null,
        contaDestinoId: null,
        contaDestinoNome: null,
        cartaoId: null,
        cartaoNome: null,
        categoriaId: null,
        categoriaNome: 'Metas & Reservas',
        categoriaCor: '#1f8a6e',
        categoriaIcone: 'target',
        grupoParcelasId: null,
        parcelaNumero: null,
        parcelaTotal: null,
        pendenteSync: true,
      });
    } else if (item.acao === 'pagar_parcela_divida') {
      const divida = dividas.find((d) => d.id === item.dados.dividaId);
      if (divida) {
        divida.saldo = Math.max(0, divida.saldo - item.dados.valor);
        if (divida.parcelasPagas < divida.totalParcelas) {
          divida.parcelasPagas += 1;
        }
        if (divida.saldo <= 0) {
          divida.ativa = false;
        }
      }
      ajustarSaldoConta(contas, item.dados.contaId, -item.dados.valor, -item.dados.valor);
      alertas = alertas.filter((a) => a.referenciaId !== item.dados.dividaId);

      const conta = contas.find((c) => c.id === item.dados.contaId);
      lancamentos.unshift({
        id: `fila-${item.id}`,
        data: item.dados.data,
        mesAtribuido: item.dados.data.slice(0, 7),
        descricao: `Parcela: ${divida?.nome ?? 'Dívida'}`,
        valor: item.dados.valor,
        tipo: 'despesa',
        status: 'confirmado',
        contaId: item.dados.contaId,
        contaNome: conta?.nome ?? null,
        contaDestinoId: null,
        contaDestinoNome: null,
        cartaoId: null,
        cartaoNome: null,
        categoriaId: null,
        categoriaNome: 'Dívidas',
        categoriaCor: '#f4bf58',
        categoriaIcone: 'debt',
        grupoParcelasId: null,
        parcelaNumero: null,
        parcelaTotal: null,
        pendenteSync: true,
      });
    }
  }

  const saldoDisponivel = contas.reduce((acc, c) => acc + c.saldoConfirmado, 0);

  return {
    ...resumo,
    saldoDisponivel,
    termometro: recalcularTermometro(termometroBase),
    contas,
    cartoes,
    alertas,
    lancamentos,
    metas,
    dividas,
  };
}

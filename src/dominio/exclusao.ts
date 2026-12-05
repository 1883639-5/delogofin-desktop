import type { Fatura, Lancamento } from '@/compartilhado/tipos';

export interface VerificacaoExclusao {
  permitido: boolean;
  transferencias: number;
  pagamentosFatura: number;
  motivo: string | null;
}

/**
 * Excluir conta apaga em cascata seus lançamentos simples, mas fica BLOQUEADO
 * se existirem transferências ou pagamentos de fatura vinculados, pois afetam
 * outra conta ou cartão.
 */
export function verificarBloqueioExclusaoConta(
  contaId: string,
  lancamentos: Lancamento[]
): VerificacaoExclusao {
  let transferencias = 0;
  let pagamentosFatura = 0;

  for (const l of lancamentos) {
    if (
      l.tipo === 'transferencia' &&
      (l.contaId === contaId || l.contaDestinoId === contaId)
    ) {
      transferencias += 1;
    } else if (l.tipo === 'pagamento_fatura' && l.contaId === contaId) {
      pagamentosFatura += 1;
    }
  }

  if (transferencias === 0 && pagamentosFatura === 0) {
    return {
      permitido: true,
      transferencias: 0,
      pagamentosFatura: 0,
      motivo: null,
    };
  }

  const partes: string[] = [];
  if (transferencias > 0) {
    partes.push(
      transferencias === 1 ? '1 transferência' : `${transferencias} transferências`
    );
  }
  if (pagamentosFatura > 0) {
    partes.push(
      pagamentosFatura === 1
        ? '1 pagamento de fatura'
        : `${pagamentosFatura} pagamentos de fatura`
    );
  }

  const total = transferencias + pagamentosFatura;
  const verbo = total === 1 ? 'existir' : 'existirem';

  return {
    permitido: false,
    transferencias,
    pagamentosFatura,
    motivo: `Não é possível excluir esta conta enquanto ${verbo} ${partes.join(' e ')} vinculados a ela. Exclua esses lançamentos primeiro no Extrato.`,
  };
}

/**
 * Excluir cartão fica BLOQUEADO se existir qualquer pagamento de fatura
 * vinculado às faturas do cartão (pois o pagamento também mexe no saldo de uma conta).
 */
export function verificarBloqueioExclusaoCartao(
  cartaoId: string,
  faturasDoCartao: Fatura[],
  lancamentos: Lancamento[]
): VerificacaoExclusao {
  const faturasIds = new Set(
    faturasDoCartao.filter((f) => f.cartaoId === cartaoId).map((f) => f.id)
  );

  let pagamentosFatura = 0;
  for (const l of lancamentos) {
    if (l.tipo === 'pagamento_fatura' && l.faturaId && faturasIds.has(l.faturaId)) {
      pagamentosFatura += 1;
    }
  }

  if (pagamentosFatura === 0) {
    return {
      permitido: true,
      transferencias: 0,
      pagamentosFatura: 0,
      motivo: null,
    };
  }

  const textoQtd =
    pagamentosFatura === 1
      ? '1 pagamento de fatura'
      : `${pagamentosFatura} pagamentos de fatura`;
  const verbo = pagamentosFatura === 1 ? 'existir' : 'existirem';

  return {
    permitido: false,
    transferencias: 0,
    pagamentosFatura,
    motivo: `Não é possível excluir este cartão enquanto ${verbo} ${textoQtd} registrado(s). Exclua esses pagamentos primeiro no Extrato.`,
  };
}

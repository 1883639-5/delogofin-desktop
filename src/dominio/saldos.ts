import type { Conta, Lancamento, SaldoContaCalculado } from '@/compartilhado/tipos';

/**
 * Calcula o saldo de uma conta bancária seguindo todas as regras de negócio:
 * - Parte de `conta.saldoInicial` na data `conta.dataSaldoInicial`.
 * - Movimentos com data > `dataSaldoInicial` e <= `hoje` contam.
 * - Movimentos na MESMA data de `dataSaldoInicial` só contam se foram criados
 *   DEPOIS de `saldoConferidoEm` (`createdAt > saldoConferidoEm`), evitando
 *   dupla contagem quando o usuário corrige o saldo no mesmo dia.
 * - Lançamentos com data futura (`data > hoje`) nunca entram no saldo.
 * - Compras no cartão nunca alteram saldo de conta.
 * - Separa saldo confirmado (real no banco) de previstos vencidos até hoje,
 *   permitindo exibir claramente pendências a confirmar em 1 clique.
 */
export function calcularSaldoConta(
  conta: Conta,
  lancamentos: Lancamento[],
  hoje: string
): SaldoContaCalculado {
  let deltaConfirmado = 0;
  let previstosVencidosTotal = 0;
  let previstosVencidosCount = 0;

  for (const l of lancamentos) {
    // Cartão não mexe no saldo da conta
    if (l.cartaoId !== null && l.tipo !== 'pagamento_fatura') {
      continue;
    }

    // Lançamentos futuros não contam
    if (l.data > hoje) {
      continue;
    }

    // Antes da data do saldo informado não conta
    if (l.data < conta.dataSaldoInicial) {
      continue;
    }

    // Mesmo dia do saldo informado: só conta se lançado depois da conferência do saldo
    if (l.data === conta.dataSaldoInicial && l.createdAt <= conta.saldoConferidoEm) {
      continue;
    }

    let impacto = 0;
    if (l.tipo === 'receita' && l.contaId === conta.id) {
      impacto = l.valor;
    } else if (
      (l.tipo === 'despesa' || l.tipo === 'pagamento_fatura') &&
      l.contaId === conta.id
    ) {
      impacto = -l.valor;
    } else if (l.tipo === 'transferencia') {
      if (l.contaId === conta.id) {
        impacto -= l.valor;
      }
      if (l.contaDestinoId === conta.id) {
        impacto += l.valor;
      }
    }

    if (impacto === 0) continue;

    if (l.status === 'confirmado') {
      deltaConfirmado += impacto;
    } else {
      previstosVencidosTotal += impacto;
      previstosVencidosCount += 1;
    }
  }

  const saldoConfirmado = conta.saldoInicial + deltaConfirmado;
  const saldoComPrevistos = saldoConfirmado + previstosVencidosTotal;

  return {
    contaId: conta.id,
    saldoConfirmado,
    saldoComPrevistos,
    previstosVencidosTotal,
    previstosVencidosCount,
  };
}

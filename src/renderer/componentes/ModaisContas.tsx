import React, { useState } from 'react';
import type {
  BancoId,
  BandeiraCartao,
  Cartao,
  Conta,
  FaturaComTotais,
  TipoConta,
} from '@/compartilhado/tipos';
import { formatarMesAnoBR } from '@/dominio/datas';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import { IconClose } from './Icones';

const BANCOS_OPCOES: Array<{ id: BancoId; nome: string }> = [
  { id: 'caixa', nome: 'Caixa' },
  { id: 'bb', nome: 'Banco do Brasil' },
  { id: 'bradesco', nome: 'Bradesco' },
  { id: 'mercadopago', nome: 'Mercado Pago' },
  { id: 'nubank', nome: 'Nubank' },
  { id: 'asaas', nome: 'Asaas' },
  { id: 'outro', nome: 'Outro banco' },
];

export function ModalConta({
  conta,
  tipoInicial,
  hoje,
  onFechar,
  onSalvo,
}: {
  conta?: Conta;
  tipoInicial?: TipoConta;
  hoje: string;
  onFechar: () => void;
  onSalvo: (msg: string) => void;
}) {
  const tipoPadrao: TipoConta = conta?.tipo ?? tipoInicial ?? 'corrente';
  const [nome, setNome] = useState(
    conta?.nome ?? (tipoPadrao === 'carteira' ? 'Carteira' : '')
  );
  const [banco, setBanco] = useState<BancoId>(
    conta?.banco ?? (tipoPadrao === 'carteira' ? 'carteira' : 'mercadopago')
  );
  const [tipo, setTipo] = useState<TipoConta>(tipoPadrao);
  const [saldoTexto, setSaldoTexto] = useState(
    conta ? formatarMoedaSemSimbolo(conta.saldoInicial) : '0,00'
  );
  const [dataSaldo, setDataSaldo] = useState(conta?.dataSaldoInicial ?? hoje);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function mudarTipoConta(novoTipo: TipoConta) {
    setTipo(novoTipo);
    if (novoTipo === 'carteira') {
      setBanco('carteira');
      if (!nome.trim()) setNome('Carteira');
    } else if (banco === 'carteira') {
      setBanco('caixa');
      if (nome.trim().toLowerCase() === 'carteira') setNome('');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const centavos = parsearCentavos(saldoTexto);
    if (centavos === null) {
      setErro('Informe um saldo válido (ex.: 1.250,00 ou -150,00).');
      return;
    }

    const bancoEfetivo: BancoId = tipo === 'carteira' ? 'carteira' : banco;

    setSalvando(true);
    try {
      if (conta) {
        await api.editarConta({
          id: conta.id,
          nome,
          banco: bancoEfetivo,
          tipo,
          saldoInicial: centavos,
          dataSaldoInicial: dataSaldo,
          atualizarConferenciaSaldo: true,
        });
        onSalvo('Conta atualizada com sucesso.');
      } else {
        await api.criarConta({
          nome,
          banco: bancoEfetivo,
          tipo,
          saldoInicial: centavos,
          dataSaldoInicial: dataSaldo,
        });
        onSalvo(
          tipo === 'carteira'
            ? 'Carteira (dinheiro físico) cadastrada com sucesso.'
            : 'Conta cadastrada com sucesso.'
        );
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar conta.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onFechar}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">
            {conta
              ? 'Editar conta / corrigir saldo'
              : tipo === 'carteira'
                ? 'Nova Carteira (Dinheiro físico)'
                : 'Nova conta ou carteira'}
          </h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onFechar}>
            <IconClose />
          </button>
        </div>

        {erro && <div className="banner erro">{erro}</div>}

        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="c-tipo">Modalidade da conta</label>
            <select
              id="c-tipo"
              className="select"
              value={tipo}
              onChange={(e) => mudarTipoConta(e.target.value as TipoConta)}
            >
              <option value="corrente">Conta corrente (vinculada a banco)</option>
              <option value="poupanca">Poupança (vinculada a banco)</option>
              <option value="carteira">Carteira — Dinheiro físico em mãos (independente)</option>
            </select>
          </div>

          <div className={tipo === 'carteira' ? 'field' : 'form-row-2'}>
            <div className="field">
              <label htmlFor="c-nome">Nome de identificação</label>
              <input
                id="c-nome"
                className="input"
                placeholder={
                  tipo === 'carteira'
                    ? 'Ex.: Carteira, Cofre em Casa...'
                    : 'Ex.: Caixa Principal, Bradesco...'
                }
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                required
                autoFocus
              />
            </div>

            {tipo !== 'carteira' && (
              <div className="field">
                <label htmlFor="c-banco">Banco</label>
                <select
                  id="c-banco"
                  className="select"
                  value={banco}
                  onChange={(e) => setBanco(e.target.value as BancoId)}
                >
                  {BANCOS_OPCOES.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {tipo === 'carteira' && (
            <div className="banner info" style={{ fontSize: 12.5 }}>
              A <strong>Conta Carteira</strong> representa dinheiro vivo em sua posse, sem vínculo com nenhum banco. Você pode lançar despesas em espécie, recebimentos e transferir valores entre a Carteira e qualquer conta bancária.
            </div>
          )}

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="c-saldo">Saldo informado (R$)</label>
              <input
                id="c-saldo"
                className="input"
                value={saldoTexto}
                onChange={(e) => setSaldoTexto(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="c-data">Data do saldo</label>
              <input
                id="c-data"
                type="date"
                className="input"
                value={dataSaldo}
                onChange={(e) => setDataSaldo(e.target.value)}
                required
              />
            </div>
          </div>

          {conta && (
            <div className="banner alerta" style={{ fontSize: 12.5 }}>
              Ao corrigir o saldo de hoje, lançamentos já registrados antes deste momento no mesmo dia não serão contados duas vezes.
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onFechar}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={salvando}>
              {salvando ? 'Salvando...' : 'Salvar conta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ModalCartao({
  cartao,
  contas,
  onFechar,
  onSalvo,
}: {
  cartao?: Cartao;
  contas: Conta[];
  onFechar: () => void;
  onSalvo: (msg: string) => void;
}) {
  const [nome, setNome] = useState(cartao?.nome ?? '');
  const [banco, setBanco] = useState<BancoId>(cartao?.banco ?? 'bradesco');
  const [bandeira, setBandeira] = useState<BandeiraCartao>(cartao?.bandeira ?? 'visa');
  const [limiteTexto, setLimiteTexto] = useState(
    cartao ? formatarMoedaSemSimbolo(cartao.limite) : ''
  );
  const [diaFechamento, setDiaFechamento] = useState(cartao?.diaFechamento ?? 28);
  const [diaVencimento, setDiaVencimento] = useState(cartao?.diaVencimento ?? 5);
  const [contaPagamentoId, setContaPagamentoId] = useState(
    cartao?.contaPagamentoId ?? contas[0]?.id ?? ''
  );
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const limite = parsearCentavos(limiteTexto);
    if (!limite || limite <= 0) {
      setErro('Informe um limite válido maior que zero.');
      return;
    }

    setSalvando(true);
    try {
      const payload = {
        nome,
        banco,
        bandeira,
        limite,
        diaFechamento,
        diaVencimento,
        contaPagamentoId: contaPagamentoId || null,
      };
      if (cartao) {
        await api.editarCartao({ id: cartao.id, ...payload });
        onSalvo('Cartão atualizado com sucesso.');
      } else {
        await api.criarCartao(payload);
        onSalvo('Cartão cadastrado com sucesso.');
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar cartão.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onFechar}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{cartao ? 'Editar cartão' : 'Novo cartão de crédito'}</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onFechar}>
            <IconClose />
          </button>
        </div>

        {erro && <div className="banner erro">{erro}</div>}

        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="cc-nome">Nome do cartão</label>
            <input
              id="cc-nome"
              className="input"
              placeholder="Ex.: Bradesco Visa"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="cc-banco">Banco</label>
              <select
                id="cc-banco"
                className="select"
                value={banco}
                onChange={(e) => setBanco(e.target.value as BancoId)}
              >
                {BANCOS_OPCOES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="cc-band">Bandeira</label>
              <select
                id="cc-band"
                className="select"
                value={bandeira}
                onChange={(e) => setBandeira(e.target.value as BandeiraCartao)}
              >
                <option value="visa">Visa</option>
                <option value="mastercard">Mastercard</option>
                <option value="elo">Elo</option>
                <option value="outra">Outra</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="cc-lim">Limite total (R$)</label>
            <input
              id="cc-lim"
              className="input"
              placeholder="Ex.: 5.000,00"
              value={limiteTexto}
              onChange={(e) => setLimiteTexto(e.target.value)}
              required
            />
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="cc-fech">Dia de fechamento (1–31)</label>
              <input
                id="cc-fech"
                type="number"
                min={1}
                max={31}
                className="input"
                value={diaFechamento}
                onChange={(e) => setDiaFechamento(Number(e.target.value) || 1)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="cc-venc">Dia de vencimento (1–31)</label>
              <input
                id="cc-venc"
                type="number"
                min={1}
                max={31}
                className="input"
                value={diaVencimento}
                onChange={(e) => setDiaVencimento(Number(e.target.value) || 1)}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="cc-conta">Conta padrão de pagamento</label>
            <select
              id="cc-conta"
              className="select"
              value={contaPagamentoId}
              onChange={(e) => setContaPagamentoId(e.target.value)}
            >
              <option value="">Escolher na hora do pagamento</option>
              {contas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onFechar}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={salvando}>
              {salvando ? 'Salvando...' : 'Salvar cartão'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ModalPagarFatura({
  cartao,
  faturas,
  faturaSugerida,
  contas,
  hoje,
  onFechar,
  onPago,
}: {
  cartao: Cartao;
  faturas: FaturaComTotais[];
  faturaSugerida: FaturaComTotais | null;
  contas: Conta[];
  hoje: string;
  onFechar: () => void;
  onPago: (msg: string) => void;
}) {
  const opcoesFatura = faturas.filter((f) => f.restante > 0 || f.id === faturaSugerida?.id);
  const inicial = faturaSugerida ?? opcoesFatura[0] ?? null;

  const [faturaId, setFaturaId] = useState(inicial?.id ?? '');
  const faturaAtual = opcoesFatura.find((f) => f.id === faturaId) ?? inicial;

  const [valorTexto, setValorTexto] = useState(
    faturaAtual ? formatarMoedaSemSimbolo(faturaAtual.restante) : ''
  );
  const [contaId, setContaId] = useState(cartao.contaPagamentoId ?? contas[0]?.id ?? '');
  const [data, setData] = useState(hoje);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function selecionarFatura(novoId: string) {
    setFaturaId(novoId);
    const f = opcoesFatura.find((x) => x.id === novoId);
    if (f) {
      setValorTexto(formatarMoedaSemSimbolo(f.restante));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const valor = parsearCentavos(valorTexto);
    if (!valor || valor <= 0) {
      setErro('Informe um valor válido maior que zero.');
      return;
    }
    if (!faturaId || !contaId) {
      setErro('Selecione a fatura e a conta de pagamento.');
      return;
    }

    setSalvando(true);
    try {
      const res = await api.pagarFatura({
        cartaoId: cartao.id,
        faturaId,
        contaId,
        valor,
        data,
      });
      onPago(
        res.fatura.status === 'paga'
          ? `Fatura de ${formatarMesAnoBR(res.fatura.mesReferencia)} quitada!`
          : `Pagamento parcial registrado. Restam ${formatarMoeda(res.fatura.restante)}.`
      );
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao registrar pagamento.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onFechar}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Pagar fatura — {cartao.nome}</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onFechar}>
            <IconClose />
          </button>
        </div>

        {opcoesFatura.length === 0 ? (
          <div className="banner sucesso">
            Não há faturas com saldo em aberto neste cartão.
          </div>
        ) : (
          <form className="form-grid" onSubmit={handleSubmit}>
            {erro && <div className="banner erro">{erro}</div>}

            <div className="field">
              <label htmlFor="pf-fat">Fatura</label>
              <select
                id="pf-fat"
                className="select"
                value={faturaId}
                onChange={(e) => selecionarFatura(e.target.value)}
              >
                {opcoesFatura.map((f) => (
                  <option key={f.id} value={f.id}>
                    {formatarMesAnoBR(f.mesReferencia)} — Restante {formatarMoeda(f.restante)} ({f.status})
                  </option>
                ))}
              </select>
            </div>

            {faturaAtual && (
              <div className="banner alerta" style={{ fontSize: 12.5 }}>
                <span>
                  Total líquido: <strong>{formatarMoeda(faturaAtual.totalLiquido)}</strong> · Já pago:{' '}
                  <strong>{formatarMoeda(faturaAtual.totalPago)}</strong> · Falta pagar:{' '}
                  <strong>{formatarMoeda(faturaAtual.restante)}</strong>
                </span>
              </div>
            )}

            <div className="form-row-2">
              <div className="field">
                <label htmlFor="pf-val">Valor a pagar (R$)</label>
                <input
                  id="pf-val"
                  className="input input-valor"
                  value={valorTexto}
                  onChange={(e) => setValorTexto(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="pf-data">Data do pagamento</label>
                <input
                  id="pf-data"
                  type="date"
                  className="input"
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="pf-conta">Pagar usando a conta</label>
              <select
                id="pf-conta"
                className="select"
                value={contaId}
                onChange={(e) => setContaId(e.target.value)}
                required
              >
                {contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn" onClick={onFechar}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-pine" disabled={salvando || contas.length === 0}>
                {salvando ? 'Registrando...' : 'Confirmar pagamento'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function ModalTransferir({
  contas,
  hoje,
  onFechar,
  onTransferido,
}: {
  contas: Conta[];
  hoje: string;
  onFechar: () => void;
  onTransferido: (msg: string) => void;
}) {
  const [origemId, setOrigemId] = useState(contas[0]?.id ?? '');
  const [destinoId, setDestinoId] = useState(contas[1]?.id ?? contas[0]?.id ?? '');
  const [valorTexto, setValorTexto] = useState('');
  const [data, setData] = useState(hoje);
  const [descricao, setDescricao] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const valor = parsearCentavos(valorTexto);
    if (!valor || valor <= 0) {
      setErro('Informe um valor válido maior que zero.');
      return;
    }

    setSalvando(true);
    try {
      await api.transferirEntreContas({
        contaOrigemId: origemId,
        contaDestinoId: destinoId,
        valor,
        data,
        descricao: descricao.trim() || undefined,
      });
      onTransferido('Transferência entre contas registrada.');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao transferir.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onFechar}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Transferir entre minhas contas</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onFechar}>
            <IconClose />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
          Transferências entre suas próprias contas não contam como despesa nem receita no termômetro.
        </p>

        {erro && <div className="banner erro">{erro}</div>}

        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="form-row-2">
            <div className="field">
              <label htmlFor="tr-ori">Conta de origem</label>
              <select
                id="tr-ori"
                className="select"
                value={origemId}
                onChange={(e) => setOrigemId(e.target.value)}
              >
                {contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="tr-dest">Conta de destino</label>
              <select
                id="tr-dest"
                className="select"
                value={destinoId}
                onChange={(e) => setDestinoId(e.target.value)}
              >
                {contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="tr-val">Valor (R$)</label>
              <input
                id="tr-val"
                className="input input-valor"
                placeholder="0,00"
                value={valorTexto}
                onChange={(e) => setValorTexto(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="field">
              <label htmlFor="tr-data">Data</label>
              <input
                id="tr-data"
                type="date"
                className="input"
                value={data}
                onChange={(e) => setData(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="tr-desc">Descrição (opcional)</label>
            <input
              id="tr-desc"
              className="input"
              placeholder="Ex.: Pix para Mercado Pago"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              maxLength={120}
            />
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onFechar}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={salvando || contas.length < 2}>
              {salvando ? 'Transferindo...' : 'Confirmar transferência'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

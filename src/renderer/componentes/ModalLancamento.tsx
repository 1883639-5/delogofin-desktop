import React, { useMemo, useState } from 'react';
import type {
  Cartao,
  Categoria,
  Conta,
  DuracaoRecorrencia,
  LancamentoEnriquecido,
} from '@/compartilhado/tipos';
import { formatarDataBR, formatarMesCurtoBR } from '@/dominio/datas';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { gerarCronogramaParcelas } from '@/dominio/parcelas';
import { api } from '@/renderer/api';
import { IconCheck, IconClose } from './Icones';
import { SeletorCategoriaDesktop } from './SeletorCategoriaDesktop';

export type ModoNovoLancamento =
  | 'despesa'
  | 'receita'
  | 'cartao'
  | 'transferencia'
  | 'estorno';

interface ModalNovoLancamentoProps {
  modoInicial?: ModoNovoLancamento;
  hoje: string;
  contas: Conta[];
  cartoes: Cartao[];
  categorias: Categoria[];
  onFechar: () => void;
  onSalvo: (mensagem: string) => void;
}

export function ModalNovoLancamento({
  modoInicial = 'despesa',
  hoje,
  contas,
  cartoes,
  categorias,
  onFechar,
  onSalvo,
}: ModalNovoLancamentoProps) {
  const [modo, setModo] = useState<ModoNovoLancamento>(modoInicial);
  const [valorTexto, setValorTexto] = useState('');
  const [descricao, setDescricao] = useState('');
  const [data, setData] = useState(hoje);
  const [contaId, setContaId] = useState(contas[0]?.id ?? '');
  const [contaDestinoId, setContaDestinoId] = useState(
    contas[1]?.id ?? contas[0]?.id ?? ''
  );
  const [cartaoId, setCartaoId] = useState(cartoes[0]?.id ?? '');
  const [categoriaId, setCategoriaId] = useState('');
  const [parcelas, setParcelas] = useState(1);
  const [repetir, setRepetir] = useState(false);
  const [duracao, setDuracao] = useState<DuracaoRecorrencia>('12');
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const categoriasFiltradas = useMemo(() => {
    const tipo = modo === 'receita' ? 'receita' : 'despesa';
    return categorias.filter((c) => c.tipo === tipo);
  }, [categorias, modo]);

  const centavos = useMemo(() => parsearCentavos(valorTexto), [valorTexto]);

  const cartaoSelecionado = useMemo(
    () => cartoes.find((c) => c.id === cartaoId) ?? null,
    [cartoes, cartaoId]
  );

  // Prévia instantânea do parcelamento mostrando 1ª e última fatura
  const previaParcelas = useMemo(() => {
    if (modo !== 'cartao' || parcelas <= 1 || !centavos || centavos <= 0 || !cartaoSelecionado) {
      return null;
    }
    try {
      const lista = gerarCronogramaParcelas({
        dataCompra: data,
        valorTotalCentavos: centavos,
        totalParcelas: parcelas,
        diaFechamento: cartaoSelecionado.diaFechamento,
        diaVencimento: cartaoSelecionado.diaVencimento,
        hoje,
      });
      return {
        primeira: lista[0],
        ultima: lista[lista.length - 1],
      };
    } catch {
      return null;
    }
  }, [modo, parcelas, centavos, cartaoSelecionado, data, hoje]);

  function trocarModo(novo: ModoNovoLancamento) {
    setModo(novo);
    setCategoriaId('');
    setErro(null);
    if (novo !== 'cartao') {
      setParcelas(1);
    }
    if (novo === 'estorno' || novo === 'transferencia') {
      setRepetir(false);
      setParcelas(1);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    if (!centavos || centavos <= 0) {
      setErro('Informe um valor válido maior que zero (ex.: 189,90).');
      return;
    }

    setSalvando(true);
    try {
      if (modo === 'transferencia') {
        if (contaId === contaDestinoId) {
          setErro('Selecione uma conta de destino diferente da conta de origem.');
          setSalvando(false);
          return;
        }
        await api.transferirEntreContas({
          contaOrigemId: contaId,
          contaDestinoId,
          valor: centavos,
          data,
          descricao: descricao.trim() || undefined,
        });
        onSalvo('Transferência entre contas registrada no histórico.');
        return;
      }

      const res = await api.criarLancamento({
        modo,
        descricao,
        valor: centavos,
        data,
        categoriaId: categoriaId || null,
        contaId: modo === 'despesa' || modo === 'receita' ? contaId : null,
        cartaoId: modo === 'cartao' || modo === 'estorno' ? cartaoId : null,
        parcelas: modo === 'cartao' && !repetir ? parcelas : 1,
        repetir: modo === 'estorno' ? false : repetir,
        duracaoRecorrencia: repetir ? duracao : undefined,
        observacao: observacao.trim() || null,
      });
      const qtd = res.lancamentosCriados.length;
      onSalvo(
        qtd > 1
          ? `${qtd} lançamentos criados com sucesso.`
          : 'Lançamento salvo com sucesso.'
      );
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar o lançamento.');
    } finally {
      setSalvando(false);
    }
  }

  const faltaConta = (modo === 'despesa' || modo === 'receita') && contas.length === 0;
  const faltaDuasContas = modo === 'transferencia' && contas.length < 2;
  const faltaCartao = (modo === 'cartao' || modo === 'estorno') && cartoes.length === 0;

  return (
    <div className="modal-backdrop" onClick={onFechar}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Novo lançamento"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title">Novo lançamento</h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Fechar"
            onClick={onFechar}
          >
            <IconClose />
          </button>
        </div>

        <div className="tabs" role="tablist">
          <button
            type="button"
            className={`tab-btn despesa ${modo === 'despesa' ? 'ativo' : ''}`}
            onClick={() => trocarModo('despesa')}
          >
            Despesa
          </button>
          <button
            type="button"
            className={`tab-btn receita ${modo === 'receita' ? 'ativo' : ''}`}
            onClick={() => trocarModo('receita')}
          >
            Receita
          </button>
          <button
            type="button"
            className={`tab-btn ${modo === 'cartao' ? 'ativo' : ''}`}
            onClick={() => trocarModo('cartao')}
          >
            Cartão
          </button>
          <button
            type="button"
            className={`tab-btn ${modo === 'transferencia' ? 'ativo' : ''}`}
            onClick={() => trocarModo('transferencia')}
          >
            Transferir
          </button>
          <button
            type="button"
            className={`tab-btn estorno ${modo === 'estorno' ? 'ativo' : ''}`}
            onClick={() => trocarModo('estorno')}
          >
            Estorno
          </button>
        </div>

        {erro && <div className="banner erro">{erro}</div>}

        {faltaConta && (
          <div className="banner alerta">
            Cadastre pelo menos uma conta ou carteira em Contas e cartões antes de lançar.
          </div>
        )}
        {faltaDuasContas && (
          <div className="banner alerta">
            Cadastre pelo menos duas contas (ex.: Carteira e Banco) em Contas e cartões para transferir entre elas.
          </div>
        )}
        {faltaCartao && (
          <div className="banner alerta">
            Cadastre pelo menos um cartão de crédito em Contas e cartões antes de lançar.
          </div>
        )}

        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="novo-valor">
              {modo === 'cartao' && parcelas > 1 ? 'Valor total da compra (R$)' : 'Valor (R$)'}
            </label>
            <input
              id="novo-valor"
              className="input input-valor"
              placeholder="0,00"
              value={valorTexto}
              onChange={(e) => setValorTexto(e.target.value)}
              autoFocus
              required
            />
          </div>

          <div className="field">
            <label htmlFor="novo-desc">
              {modo === 'transferencia' ? 'Descrição (opcional)' : 'Descrição'}
            </label>
            <input
              id="novo-desc"
              className="input"
              placeholder={
                modo === 'receita'
                  ? 'Ex.: Salário, Freelance...'
                  : modo === 'transferencia'
                    ? 'Ex.: Depósito da Carteira para Bradesco'
                    : modo === 'estorno'
                      ? 'Ex.: Estorno compra Mercado Livre'
                      : 'Ex.: Mercado, Energia, Aluguel...'
              }
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              maxLength={120}
              required={modo !== 'transferencia'}
            />
          </div>

          {modo === 'transferencia' ? (
            <>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="novo-tr-ori">Sai da conta</label>
                  <select
                    id="novo-tr-ori"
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

                <div className="field">
                  <label htmlFor="novo-tr-dest">Entra na conta</label>
                  <select
                    id="novo-tr-dest"
                    className="select"
                    value={contaDestinoId}
                    onChange={(e) => setContaDestinoId(e.target.value)}
                    required
                  >
                    {contas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="novo-data">Data da transferência</label>
                <input
                  id="novo-data"
                  type="date"
                  className="input"
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  required
                />
              </div>

              <div className="banner info" style={{ fontSize: 12.5 }}>
                A transferência atualiza o saldo das duas contas e fica registrada no histórico do Extrato e do Calendário sem contar como gasto nem receita.
              </div>
            </>
          ) : (
            <>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="novo-origem">
                    {modo === 'cartao' || modo === 'estorno' ? 'Cartão' : 'Conta'}
                  </label>
                  {modo === 'cartao' || modo === 'estorno' ? (
                    <select
                      id="novo-origem"
                      className="select"
                      value={cartaoId}
                      onChange={(e) => setCartaoId(e.target.value)}
                      required
                    >
                      {cartoes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      id="novo-origem"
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
                  )}
                </div>

                <div className="field">
                  <label htmlFor="novo-data">
                    {repetir
                      ? modo === 'receita'
                        ? 'Data / Vencimento inicial'
                        : 'Data de vencimento'
                      : 'Data'}
                  </label>
                  <input
                    id="novo-data"
                    type="date"
                    className="input"
                    value={data}
                    onChange={(e) => setData(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="novo-cat">Categoria</label>
                <SeletorCategoriaDesktop
                  id="novo-cat"
                  categorias={categoriasFiltradas}
                  valor={categoriaId}
                  placeholder="Escolher categoria / subcategoria"
                  mostrarClassificacao
                  permitirVazio
                  rotuloVazio="Sem categoria"
                  onChange={setCategoriaId}
                />
              </div>
            </>
          )}

          {modo === 'cartao' && !repetir && (
            <div className="field">
              <label htmlFor="novo-parcelas">Parcelas (1 a 48x)</label>
              <input
                id="novo-parcelas"
                type="number"
                min={1}
                max={48}
                className="input"
                value={parcelas}
                onChange={(e) =>
                  setParcelas(Math.max(1, Math.min(48, Number(e.target.value) || 1)))
                }
              />
              {previaParcelas && (
                <div className="banner sucesso" style={{ padding: '9px 12px', marginTop: 4 }}>
                  <span>
                    1/{parcelas} de <strong>{formatarMoeda(previaParcelas.primeira.valor)}</strong> em{' '}
                    <strong>{formatarMesCurtoBR(previaParcelas.primeira.cicloFatura.mesReferencia)}</strong>{' '}
                    até {parcelas}/{parcelas} em{' '}
                    <strong>{formatarMesCurtoBR(previaParcelas.ultima.cicloFatura.mesReferencia)}</strong>.
                  </span>
                </div>
              )}
            </div>
          )}

          {modo !== 'estorno' && modo !== 'transferencia' && (
            <div className="form-row-2" style={{ alignItems: 'end' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '9px 0',
                }}
              >
                <input
                  type="checkbox"
                  checked={repetir}
                  onChange={(e) => {
                    setRepetir(e.target.checked);
                    if (e.target.checked) setParcelas(1);
                  }}
                />
                Repetir mensalmente (fixa)
              </label>

              {repetir && (
                <div className="field">
                  <label htmlFor="novo-duracao">Duração</label>
                  <select
                    id="novo-duracao"
                    className="select"
                    value={duracao}
                    onChange={(e) => setDuracao(e.target.value as DuracaoRecorrencia)}
                  >
                    <option value="6">6 meses</option>
                    <option value="12">12 meses</option>
                    <option value="24">24 meses</option>
                    <option value="sempre">Sempre (renova 12 meses)</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {modo !== 'transferencia' && (
            <div className="field">
              <label htmlFor="novo-obs">Observação (opcional)</label>
              <input
                id="novo-obs"
                className="input"
                placeholder="Anotação pessoal..."
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                maxLength={300}
              />
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onFechar}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-lime"
              disabled={salvando || faltaConta || faltaDuasContas || faltaCartao}
            >
              {salvando
                ? 'Salvando...'
                : modo === 'transferencia'
                  ? 'Confirmar transferência'
                  : 'Salvar lançamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ModalEditarLancamentoProps {
  item: LancamentoEnriquecido;
  categorias: Categoria[];
  onFechar: () => void;
  onSalvo: (mensagem: string) => void;
}

export function ModalEditarLancamento({
  item,
  categorias,
  onFechar,
  onSalvo,
}: ModalEditarLancamentoProps) {
  const [descricao, setDescricao] = useState(item.descricao);
  const [valorTexto, setValorTexto] = useState(formatarMoedaSemSimbolo(item.valor));
  const [data, setData] = useState(item.data);
  const [categoriaId, setCategoriaId] = useState(item.categoriaId ?? '');
  const [observacao, setObservacao] = useState(item.observacao ?? '');
  const [escopo, setEscopo] = useState<'so_este' | 'este_e_proximos'>('so_este');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const categoriasCompativeis = useMemo(() => {
    const tipo = item.tipo === 'receita' ? 'receita' : 'despesa';
    return categorias.filter((c) => c.tipo === tipo);
  }, [categorias, item.tipo]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const centavos = parsearCentavos(valorTexto);
    if (!centavos || centavos <= 0) {
      setErro('Informe um valor válido maior que zero.');
      return;
    }

    setSalvando(true);
    try {
      await api.editarLancamento({
        id: item.id,
        descricao,
        valor: centavos,
        data,
        categoriaId: categoriaId || null,
        observacao: observacao.trim() || null,
        escopo: item.recorrenciaId ? escopo : 'so_este',
      });
      onSalvo('Lançamento atualizado.');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao atualizar lançamento.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onFechar}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Editar lançamento</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onFechar}>
            <IconClose />
          </button>
        </div>

        {erro && <div className="banner erro">{erro}</div>}

        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="ed-valor">Valor (R$)</label>
            <input
              id="ed-valor"
              className="input input-valor"
              value={valorTexto}
              onChange={(e) => setValorTexto(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="ed-desc">Descrição</label>
            <input
              id="ed-desc"
              className="input"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              maxLength={120}
              required
            />
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="ed-data">Data</label>
              <input
                id="ed-data"
                type="date"
                className="input"
                value={data}
                onChange={(e) => setData(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="ed-cat">Categoria</label>
              <SeletorCategoriaDesktop
                id="ed-cat"
                categorias={categoriasCompativeis}
                valor={categoriaId}
                placeholder="Sem categoria"
                mostrarClassificacao
                permitirVazio
                rotuloVazio="Sem categoria"
                onChange={setCategoriaId}
              />
            </div>
          </div>

          {item.recorrenciaId && (
            <div className="field">
              <label>Aplicar alteração em</label>
              <div className="pills">
                <button
                  type="button"
                  className={`pill ${escopo === 'so_este' ? 'ativo' : ''}`}
                  onClick={() => setEscopo('so_este')}
                >
                  Só este mês
                </button>
                <button
                  type="button"
                  className={`pill ${escopo === 'este_e_proximos' ? 'ativo' : ''}`}
                  onClick={() => setEscopo('este_e_proximos')}
                >
                  Este e os próximos
                </button>
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="ed-obs">Observação</label>
            <input
              id="ed-obs"
              className="input"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              maxLength={300}
            />
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onFechar}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={salvando}>
              {salvando ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ModalExcluirLancamentoProps {
  item: LancamentoEnriquecido;
  onFechar: () => void;
  onExcluido: (mensagem: string) => void;
}

export function ModalExcluirLancamento({
  item,
  onFechar,
  onExcluido,
}: ModalExcluirLancamentoProps) {
  const [escopo, setEscopo] = useState<'so_este' | 'este_e_proximos' | 'parcelamento_inteiro'>(
    'so_este'
  );
  const [erro, setErro] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  async function confirmar() {
    setExcluindo(true);
    setErro(null);
    try {
      const res = await api.excluirLancamento({ id: item.id, escopo });
      onExcluido(
        res.removidos > 1
          ? `${res.removidos} lançamentos excluídos.`
          : 'Lançamento excluído.'
      );
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao excluir lançamento.');
    } finally {
      setExcluindo(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onFechar}>
      <div className="modal-panel" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Excluir lançamento</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onFechar}>
            <IconClose />
          </button>
        </div>

        <p style={{ margin: 0, color: 'var(--muted)' }}>
          Tem certeza que deseja excluir <strong>{item.descricao}</strong> (
          {formatarMoeda(item.valor)})?
        </p>

        {item.recorrenciaId && (
          <div className="field">
            <label>Este lançamento é recorrente:</label>
            <div className="pills">
              <button
                type="button"
                className={`pill ${escopo === 'so_este' ? 'ativo' : ''}`}
                onClick={() => setEscopo('so_este')}
              >
                Só este mês
              </button>
              <button
                type="button"
                className={`pill ${escopo === 'este_e_proximos' ? 'ativo' : ''}`}
                onClick={() => setEscopo('este_e_proximos')}
              >
                Este e os próximos
              </button>
            </div>
          </div>
        )}

        {item.grupoParcelasId && (
          <div className="field">
            <label>Esta compra é parcelada ({item.parcelaNumero}/{item.parcelaTotal}):</label>
            <div className="pills">
              <button
                type="button"
                className={`pill ${escopo === 'so_este' ? 'ativo' : ''}`}
                onClick={() => setEscopo('so_este')}
              >
                Só esta parcela
              </button>
              <button
                type="button"
                className={`pill ${escopo === 'parcelamento_inteiro' ? 'ativo' : ''}`}
                onClick={() => setEscopo('parcelamento_inteiro')}
              >
                Compra parcelada inteira
              </button>
            </div>
          </div>
        )}

        {erro && <div className="banner erro">{erro}</div>}

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onFechar}>
            Cancelar
          </button>
          <button type="button" className="btn btn-danger" onClick={confirmar} disabled={excluindo}>
            {excluindo ? 'Excluindo...' : 'Excluir'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ModalConfirmarPrevistoProps {
  item: LancamentoEnriquecido;
  contas: Conta[];
  hoje: string;
  onFechar: () => void;
  onConfirmado: (mensagem: string) => void;
}

export function ModalConfirmarPrevisto({
  item,
  contas,
  hoje,
  onFechar,
  onConfirmado,
}: ModalConfirmarPrevistoProps) {
  const ehReceita = item.tipo === 'receita';
  const [contaId, setContaId] = useState(item.contaId ?? contas[0]?.id ?? '');
  const [dataEfetiva, setDataEfetiva] = useState(hoje);
  const [valorTexto, setValorTexto] = useState(formatarMoedaSemSimbolo(item.valor));
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const adiantado = item.data > hoje && dataEfetiva <= hoje;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const centavos = parsearCentavos(valorTexto);
    if (!centavos || centavos <= 0) {
      setErro('Informe um valor válido maior que zero.');
      return;
    }
    if (!contaId) {
      setErro('Selecione a conta.');
      return;
    }

    setSalvando(true);
    try {
      await api.confirmarLancamento({
        id: item.id,
        contaId,
        data: dataEfetiva,
        valor: centavos,
      });
      const contaNome = contas.find((c) => c.id === contaId)?.nome ?? 'conta selecionada';
      onConfirmado(
        ehReceita
          ? `Recebimento de "${item.descricao}" integrado em ${contaNome}!`
          : `Pagamento de "${item.descricao}" registrado pela conta ${contaNome}!`
      );
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao confirmar lançamento.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onFechar}>
      <div className="modal-panel" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">
            {ehReceita ? 'Confirmar valor recebido' : 'Pagar agora — Conta prevista'}
          </h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onFechar}>
            <IconClose />
          </button>
        </div>

        <div
          className={`banner ${ehReceita ? 'sucesso' : 'alerta'}`}
          style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 4 }}
        >
          <div>
            <strong>{item.descricao}</strong>
            {item.recorrenciaId ? ' · Recorrente (Fixa)' : ''}
          </div>
          <div>
            Vencimento/previsão original: <strong>{formatarDataBR(item.data)}</strong> · Valor previsto:{' '}
            <strong>{formatarMoeda(item.valor)}</strong>
          </div>
          {adiantado && (
            <div>
              {ehReceita
                ? 'Você está registrando este recebimento adiantado na data de hoje.'
                : 'Você está quitando esta despesa adiantada antes do vencimento original.'}
            </div>
          )}
        </div>

        {erro && <div className="banner erro">{erro}</div>}

        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="conf-conta">
              {ehReceita
                ? 'Em qual conta este valor entrou?'
                : 'Com qual conta/carteira você pagou?'}
            </label>
            <select
              id="conf-conta"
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

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="conf-valor">Valor efetivo (R$)</label>
              <input
                id="conf-valor"
                className="input input-valor"
                value={valorTexto}
                onChange={(e) => setValorTexto(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="conf-data">
                {ehReceita ? 'Data do recebimento' : 'Data efetiva do pagamento'}
              </label>
              <input
                id="conf-data"
                type="date"
                className="input"
                value={dataEfetiva}
                onChange={(e) => setDataEfetiva(e.target.value)}
                required
              />
            </div>
          </div>

          {item.data !== hoje && (
            <div className="pills">
              <button
                type="button"
                className={`pill ${dataEfetiva === hoje ? 'ativo' : ''}`}
                onClick={() => setDataEfetiva(hoje)}
              >
                Hoje ({formatarDataBR(hoje)})
              </button>
              <button
                type="button"
                className={`pill ${dataEfetiva === item.data ? 'ativo' : ''}`}
                onClick={() => setDataEfetiva(item.data)}
              >
                Data prevista ({formatarDataBR(item.data)})
              </button>
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onFechar}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-pine" disabled={salvando || contas.length === 0}>
              <IconCheck size={14} />{' '}
              {salvando
                ? 'Confirmando...'
                : ehReceita
                  ? 'Confirmar Recebido'
                  : 'Confirmar Pagamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

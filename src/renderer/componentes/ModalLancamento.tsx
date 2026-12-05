import React, { useMemo, useState } from 'react';
import type {
  Cartao,
  Categoria,
  Conta,
  DuracaoRecorrencia,
  LancamentoEnriquecido,
} from '@/compartilhado/tipos';
import { formatarMesCurtoBR } from '@/dominio/datas';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { gerarCronogramaParcelas } from '@/dominio/parcelas';
import { api } from '@/renderer/api';
import { IconClose } from './Icones';

interface ModalNovoLancamentoProps {
  modoInicial?: 'despesa' | 'receita' | 'cartao' | 'estorno';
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
  const [modo, setModo] = useState<'despesa' | 'receita' | 'cartao' | 'estorno'>(modoInicial);
  const [valorTexto, setValorTexto] = useState('');
  const [descricao, setDescricao] = useState('');
  const [data, setData] = useState(hoje);
  const [contaId, setContaId] = useState(contas[0]?.id ?? '');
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

  function trocarModo(novo: 'despesa' | 'receita' | 'cartao' | 'estorno') {
    setModo(novo);
    setCategoriaId('');
    setErro(null);
    if (novo !== 'cartao') {
      setParcelas(1);
    }
    if (novo === 'estorno') {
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
            className={`tab-btn estorno ${modo === 'estorno' ? 'ativo' : ''}`}
            onClick={() => trocarModo('estorno')}
          >
            Estorno
          </button>
        </div>

        {erro && <div className="banner erro">{erro}</div>}

        {faltaConta && (
          <div className="banner alerta">
            Cadastre pelo menos uma conta bancária em Contas e cartões antes de lançar.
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
            <label htmlFor="novo-desc">Descrição</label>
            <input
              id="novo-desc"
              className="input"
              placeholder={
                modo === 'receita'
                  ? 'Ex.: Salário, Freelance...'
                  : modo === 'estorno'
                    ? 'Ex.: Estorno compra Mercado Livre'
                    : 'Ex.: Mercado, Energia, Aluguel...'
              }
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              maxLength={120}
              required
            />
          </div>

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
              <label htmlFor="novo-data">Data</label>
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
            <select
              id="novo-cat"
              className="select"
              value={categoriaId}
              onChange={(e) => setCategoriaId(e.target.value)}
            >
              <option value="">Escolher categoria</option>
              {categoriasFiltradas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                  {c.classificacao ? ` (${c.classificacao})` : ''}
                </option>
              ))}
            </select>
          </div>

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

          {modo !== 'estorno' && (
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

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onFechar}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-lime"
              disabled={salvando || faltaConta || faltaCartao}
            >
              {salvando ? 'Salvando...' : 'Salvar lançamento'}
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
              <select
                id="ed-cat"
                className="select"
                value={categoriaId}
                onChange={(e) => setCategoriaId(e.target.value)}
              >
                <option value="">Sem categoria</option>
                {categoriasCompativeis.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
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

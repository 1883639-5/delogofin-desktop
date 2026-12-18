import React, { useEffect, useMemo, useState } from 'react';
import { BottomSheet } from '@/componentes/BottomSheet';
import {
  agruparCategoriasMobile,
  obterPrimeiraCategoriaId,
} from '@/dominio/categoriasMobile';
import { formatarBRL, obterHojeLocalISO, parseCentavos } from '@/dominio/formatacao';
import type {
  DadosNovoLancamentoFila,
  ResumoMobile,
  StatusLancamentoMobile,
  TipoNovoLancamento,
} from '@/tipos/sync';

interface SheetLancamentoProps {
  aberto: boolean;
  tipoInicial?: TipoNovoLancamento;
  chaveAbertura?: number;
  resumo: ResumoMobile;
  onFechar: () => void;
  onSalvar: (dados: DadosNovoLancamentoFila) => void;
}

const TIPOS: Array<{ id: TipoNovoLancamento; label: string }> = [
  { id: 'despesa', label: 'Despesa' },
  { id: 'receita', label: 'Receita' },
  { id: 'cartao', label: 'Cartão' },
  { id: 'transferencia', label: 'Transf.' },
];

export const SheetLancamento: React.FC<SheetLancamentoProps> = ({
  aberto,
  tipoInicial = 'despesa',
  chaveAbertura = 0,
  resumo,
  onFechar,
  onSalvar,
}) => {
  const [tipo, setTipo] = useState<TipoNovoLancamento>(tipoInicial);
  const [descricao, setDescricao] = useState('');
  const [valorTexto, setValorTexto] = useState('');
  const [data, setData] = useState(obterHojeLocalISO);
  const [contaId, setContaId] = useState(resumo.contas[0]?.id ?? '');
  const [contaDestinoId, setContaDestinoId] = useState(
    resumo.contas[1]?.id ?? resumo.contas[0]?.id ?? ''
  );
  const [cartaoId, setCartaoId] = useState(resumo.cartoes[0]?.id ?? '');
  const [parcelas, setParcelas] = useState(1);
  const [status, setStatus] = useState<StatusLancamentoMobile>('confirmado');
  const [categoriaId, setCategoriaId] = useState<string>('');

  useEffect(() => {
    if (!aberto) return;
    setTipo(tipoInicial);
    setData(obterHojeLocalISO());
    setParcelas(1);
    setStatus('confirmado');
    if (!contaId && resumo.contas[0]?.id) {
      setContaId(resumo.contas[0].id);
    }
    if (!contaDestinoId && (resumo.contas[1]?.id ?? resumo.contas[0]?.id)) {
      setContaDestinoId(resumo.contas[1]?.id ?? resumo.contas[0]?.id ?? '');
    }
    if (!cartaoId && resumo.cartoes[0]?.id) {
      setCartaoId(resumo.cartoes[0].id);
    }
  }, [aberto, chaveAbertura, tipoInicial, resumo.contas, resumo.cartoes, contaId, contaDestinoId, cartaoId]);

  const categoriasFiltradas = useMemo(() => {
    const alvoTipo = tipo === 'receita' ? 'receita' : 'despesa';
    return resumo.categorias.filter((c) => c.tipo === alvoTipo);
  }, [resumo.categorias, tipo]);

  const gruposCategorias = useMemo(
    () => agruparCategoriasMobile(categoriasFiltradas),
    [categoriasFiltradas]
  );

  const categoriaEfetiva = useMemo(() => {
    if (tipo === 'transferencia') return null;
    if (categoriaId && categoriasFiltradas.some((c) => c.id === categoriaId)) {
      return categoriaId;
    }
    return obterPrimeiraCategoriaId(categoriasFiltradas);
  }, [tipo, categoriaId, categoriasFiltradas]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const centavos = parseCentavos(valorTexto);
    if (centavos <= 0) return;

    const descFinal =
      descricao.trim() ||
      (tipo === 'transferencia'
        ? 'Transferência entre contas'
        : tipo === 'receita'
          ? 'Receita'
          : 'Despesa');

    onSalvar({
      tipo,
      descricao: descFinal,
      valor: centavos,
      data,
      categoriaId: categoriaEfetiva,
      contaId: tipo === 'cartao' ? null : contaId || null,
      cartaoId: tipo === 'cartao' ? cartaoId || null : null,
      contaDestinoId: tipo === 'transferencia' ? contaDestinoId || null : null,
      totalParcelas: tipo === 'cartao' ? parcelas : 1,
      status: tipo === 'cartao' ? 'confirmado' : status,
    });

    setDescricao('');
    setValorTexto('');
    setParcelas(1);
    onFechar();
  };

  const valorCentavosPreview = parseCentavos(valorTexto);

  return (
    <BottomSheet aberto={aberto} onFechar={onFechar}>
      <form onSubmit={handleSubmit}>
        <h3>Novo lançamento</h3>
        <p className="sheet-sub">
          Salvo localmente e enviado na fila do Google Drive.
        </p>

        <div className="type-grid-4">
          {TIPOS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`type-pill ${tipo === t.id ? 'active' : ''}`}
              onClick={() => setTipo(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="field">
          <label htmlFor="lan-desc">Descrição</label>
          <input
            id="lan-desc"
            type="text"
            placeholder={
              tipo === 'transferencia'
                ? 'Ex.: PIX para reserva'
                : 'Ex.: Supermercado, Padaria, Salário...'
            }
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            required={tipo !== 'transferencia'}
          />
        </div>

        <div className="field-grid-2">
          <div className="field">
            <label htmlFor="lan-valor">Valor (R$)</label>
            <input
              id="lan-valor"
              type="text"
              inputMode="decimal"
              placeholder="0,00"
              value={valorTexto}
              onChange={(e) => setValorTexto(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="lan-data">Data</label>
            <input
              id="lan-data"
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              required
            />
          </div>
        </div>

        {tipo === 'cartao' ? (
          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="lan-cartao">Cartão</label>
              <select
                id="lan-cartao"
                value={cartaoId}
                onChange={(e) => setCartaoId(e.target.value)}
              >
                {resumo.cartoes.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="lan-parcelas">Parcelas</label>
              <select
                id="lan-parcelas"
                value={parcelas}
                onChange={(e) => setParcelas(Number(e.target.value))}
              >
                {Array.from({ length: 24 }).map((_, i) => {
                  const n = i + 1;
                  const textoParcela =
                    valorCentavosPreview > 0 && n > 1
                      ? `${n}x de ${formatarBRL(Math.round(valorCentavosPreview / n))}`
                      : `${n}x${n === 1 ? ' (à vista)' : ''}`;
                  return (
                    <option key={n} value={n}>
                      {textoParcela}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
        ) : tipo === 'transferencia' ? (
          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="lan-origem">Conta origem</label>
              <select
                id="lan-origem"
                value={contaId}
                onChange={(e) => setContaId(e.target.value)}
              >
                {resumo.contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="lan-destino">Conta destino</label>
              <select
                id="lan-destino"
                value={contaDestinoId}
                onChange={(e) => setContaDestinoId(e.target.value)}
              >
                {resumo.contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="lan-conta">Conta</label>
              <select
                id="lan-conta"
                value={contaId}
                onChange={(e) => setContaId(e.target.value)}
              >
                {resumo.contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="lan-status">Situação</label>
              <select
                id="lan-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as StatusLancamentoMobile)}
              >
                <option value="confirmado">Confirmado (já pago)</option>
                <option value="previsto">Previsto (agendado)</option>
              </select>
            </div>
          </div>
        )}

        {tipo !== 'transferencia' && (
          <div className="field">
            <label htmlFor="lan-categoria">Categoria</label>
            <select
              id="lan-categoria"
              value={categoriaEfetiva ?? ''}
              onChange={(e) => setCategoriaId(e.target.value)}
            >
              {gruposCategorias.map(({ pai, filhas }) =>
                filhas.length === 0 ? (
                  <option key={pai.id} value={pai.id}>
                    {pai.nome}
                  </option>
                ) : (
                  <optgroup key={pai.id} label={pai.nome}>
                    <option value={pai.id}>{pai.nome} (geral)</option>
                    {filhas.map((f) => (
                      <option key={f.id} value={f.id}>
                        ↳ {f.nome}
                      </option>
                    ))}
                  </optgroup>
                )
              )}
            </select>
          </div>
        )}

        <button type="submit" className="btn-primary">
          Salvar lançamento
        </button>
      </form>
    </BottomSheet>
  );
};

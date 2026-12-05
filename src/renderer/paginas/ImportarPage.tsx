import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BancoId,
  Categoria,
  ResumoInicio,
  TipoLancamento,
} from '@/compartilhado/tipos';
import type {
  ItemConfirmacaoImportacao,
  LoteImportacaoInfo,
  ModeloCsvSalvo,
  PreviaImportacao,
  RegraEstabelecimentoInfo,
  ResultadoConfirmarImportacao,
  ResultadoInspecaoCsv,
  TipoArquivoImportacao,
} from '@/compartilhado/tiposImportacao';
import type { MapaColunasCsv } from '@/dominio/csv';
import { conferirTotalFatura } from '@/dominio/conferenciaFatura';
import { formatarDataBR } from '@/dominio/datas';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { normalizarEstabelecimento } from '@/dominio/parcelasImportacao';
import { api } from '@/renderer/api';
import { IconCheck, IconPlus, IconTrash, IconUpload } from '@/renderer/componentes/Icones';
import { OpcoesCategoriaSelect } from '@/renderer/componentes/OpcoesCategoriaSelect';

interface ImportarPageProps {
  resumo: ResumoInicio;
  categorias: Categoria[];
  mesReferencia: string;
  onImportado: (mensagem: string) => void;
  onErro: (mensagem: string) => void;
}

interface LinhaEditavel extends ItemConfirmacaoImportacao {
  categoriaOrigem: 'regra' | 'ia' | 'manual' | 'nenhuma';
  aviso: string | null;
  candidatos: PreviaImportacao['linhas'][number]['candidatos'];
  valorTexto: string;
}

function arrayBufferParaBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function detectarTipoArquivo(nome: string): TipoArquivoImportacao | null {
  const lower = nome.toLowerCase();
  if (lower.endsWith('.ofx') || lower.endsWith('.qfx')) return 'ofx';
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) return 'csv';
  if (lower.endsWith('.pdf')) return 'pdf';
  return null;
}

export function ImportarPage({
  resumo,
  categorias,
  mesReferencia,
  onImportado,
  onErro,
}: ImportarPageProps) {
  const [aba, setAba] = useState<'importar' | 'historico'>('importar');

  // Passo 1: seleção de arquivo e destino
  const [destinoTipo, setDestinoTipo] = useState<'conta' | 'cartao'>(
    resumo.contas.length > 0 ? 'conta' : 'cartao'
  );
  const [destinoId, setDestinoId] = useState<string>(
    resumo.contas[0]?.id ?? resumo.cartoes[0]?.id ?? ''
  );
  const [mesFaturaAlvo, setMesFaturaAlvo] = useState(mesReferencia);
  const [senhaPdf, setSenhaPdf] = useState('');
  const [usarIaCategorias, setUsarIaCategorias] = useState(true);
  const [arrastando, setArrastando] = useState(false);

  const [arquivoSelecionado, setArquivoSelecionado] = useState<{
    nome: string;
    tipo: TipoArquivoImportacao;
    base64: string;
  } | null>(null);

  // Mapeamento CSV (quando arquivo é CSV)
  const [inspecaoCsv, setInspecaoCsv] = useState<ResultadoInspecaoCsv | null>(null);
  const [mapaCsv, setMapaCsv] = useState<MapaColunasCsv | null>(null);
  const [salvarModeloCsv, setSalvarModeloCsv] = useState(true);

  // Passo 2: prévia obrigatória
  const [analisando, setAnalisando] = useState(false);
  const [previa, setPrevia] = useState<PreviaImportacao | null>(null);
  const [linhas, setLinhas] = useState<LinhaEditavel[]>([]);
  const [totalFaturaTexto, setTotalFaturaTexto] = useState('');
  const [confirmando, setConfirmando] = useState(false);

  // Passo 3: resumo pós-importação
  const [resultadoFinal, setResultadoFinal] = useState<ResultadoConfirmarImportacao | null>(null);

  // Aba Regras e Histórico
  const [lotes, setLotes] = useState<LoteImportacaoInfo[]>([]);
  const [regras, setRegras] = useState<RegraEstabelecimentoInfo[]>([]);
  const [modelosCsv, setModelosCsv] = useState<ModeloCsvSalvo[]>([]);

  const inputFileRef = useRef<HTMLInputElement | null>(null);

  const bancoDestino: BancoId = useMemo(() => {
    if (destinoTipo === 'conta') {
      return resumo.contas.find((c) => c.id === destinoId)?.banco ?? 'outro';
    }
    return resumo.cartoes.find((c) => c.id === destinoId)?.banco ?? 'outro';
  }, [destinoTipo, destinoId, resumo.contas, resumo.cartoes]);

  const carregarHistorico = async () => {
    try {
      const [l, r, m] = await Promise.all([
        api.listarLotesImportacao(),
        api.listarRegrasEstabelecimento(),
        api.listarModelosCsv(),
      ]);
      setLotes(l);
      setRegras(r);
      setModelosCsv(m);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (aba === 'historico') {
      void carregarHistorico();
    }
  }, [aba]);

  function trocarDestinoTipo(novo: 'conta' | 'cartao') {
    setDestinoTipo(novo);
    setDestinoId(
      novo === 'conta' ? (resumo.contas[0]?.id ?? '') : (resumo.cartoes[0]?.id ?? '')
    );
  }

  async function processarArquivo(file: File) {
    const tipo = detectarTipoArquivo(file.name);
    if (!tipo) {
      onErro('Formato não suportado. Envie um arquivo .OFX, .CSV ou .PDF.');
      return;
    }

    const buf = await file.arrayBuffer();
    const base64 = arrayBufferParaBase64(buf);
    setArquivoSelecionado({ nome: file.name, tipo, base64 });
    setPrevia(null);
    setResultadoFinal(null);
    setInspecaoCsv(null);
    setMapaCsv(null);

    if (tipo === 'pdf' && resumo.cartoes.length > 0 && destinoTipo !== 'cartao') {
      setDestinoTipo('cartao');
      setDestinoId(resumo.cartoes[0].id);
    }

    if (tipo === 'csv') {
      try {
        const res = await api.inspecionarCsv({
          conteudoBase64: base64,
          banco: bancoDestino,
        });
        setInspecaoCsv(res);
        setMapaCsv(
          res.modeloSalvo?.mapa ??
            res.inspecao.mapaSugerido ?? {
              separador: res.inspecao.separadorDetectado,
              temCabecalho: true,
              colunaData: 0,
              colunaDescricao: Math.min(1, res.inspecao.cabecalhos.length - 1),
              colunaValor: Math.min(2, res.inspecao.cabecalhos.length - 1),
              colunaTipo: null,
              inverterSinal: false,
            }
        );
      } catch (err) {
        onErro(err instanceof Error ? err.message : 'Erro ao inspecionar CSV.');
      }
    }
  }

  async function gerarPrevia() {
    if (!arquivoSelecionado) return;
    if (!destinoId) {
      onErro('Cadastre e selecione uma conta ou cartão de destino antes de importar.');
      return;
    }

    setAnalisando(true);
    setResultadoFinal(null);
    try {
      const prev = await api.analisarImportacao({
        nomeArquivo: arquivoSelecionado.nome,
        tipoArquivo: arquivoSelecionado.tipo,
        conteudoBase64: arquivoSelecionado.base64,
        destinoTipo,
        destinoId,
        banco: bancoDestino,
        senhaPdf: arquivoSelecionado.tipo === 'pdf' ? senhaPdf || undefined : undefined,
        mapaCsv: arquivoSelecionado.tipo === 'csv' ? (mapaCsv ?? undefined) : undefined,
        salvarModeloCsv: arquivoSelecionado.tipo === 'csv' ? salvarModeloCsv : false,
        mesFaturaAlvo: destinoTipo === 'cartao' ? mesFaturaAlvo : undefined,
        usarIaCategorias,
      });

      setPrevia(prev);
      setTotalFaturaTexto(
        prev.totalFaturaInformado !== null
          ? formatarMoedaSemSimbolo(prev.totalFaturaInformado)
          : ''
      );
      setLinhas(
        prev.linhas.map((l) => {
          let cartaoSugeridoId: string | null = null;
          let mesFaturaSugerido: string | null = l.data.slice(0, 7);
          if (prev.destinoTipo === 'conta' && l.tipo === 'pagamento_fatura') {
            const descLower = l.descricao.toLowerCase();
            const porValorOuNome =
              resumo.cartoes.find((c) => c.faturaParaPagar?.restante === l.valor) ??
              resumo.cartoes.find(
                (c) =>
                  descLower.includes(c.nome.toLowerCase()) ||
                  descLower.includes(c.banco.toLowerCase())
              ) ??
              null;
            if (porValorOuNome) {
              cartaoSugeridoId = porValorOuNome.id;
              mesFaturaSugerido =
                porValorOuNome.faturaParaPagar?.mesReferencia ?? l.data.slice(0, 7);
            }
          }

          return {
            idTemp: l.idTemp,
            incluir: l.incluir,
            data: l.data,
            descricao: l.descricao,
            padraoEstabelecimento: l.padraoEstabelecimento,
            valor: l.valor,
            valorTexto: formatarMoedaSemSimbolo(l.valor),
            tipo: l.tipo,
            categoriaId: l.categoriaId,
            classificacao: l.classificacao,
            categoriaOrigem: l.categoriaOrigem,
            parcelaNumero: l.parcelaNumero,
            parcelaTotal: l.parcelaTotal,
            fitid: l.fitid,
            acao: l.acao,
            lancamentoConciliadoId: l.lancamentoConciliadoId,
            contaDestinoTransferenciaId: l.contaDestinoTransferenciaId,
            cartaoPagamentoFaturaId: cartaoSugeridoId,
            mesFaturaPagamento: mesFaturaSugerido,
            salvarRegraCategoria: false,
            criarParcelasFuturas: true,
            aviso: l.aviso,
            candidatos: l.candidatos,
          };
        })
      );
      // Limpa senha da memória da UI assim que leu
      setSenhaPdf('');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Não foi possível analisar o arquivo.');
    } finally {
      setAnalisando(false);
    }
  }

  const totalFaturaAtual = useMemo(() => {
    if (!previa || previa.destinoTipo !== 'cartao') return null;
    if (!totalFaturaTexto.trim()) return null;
    const c = parsearCentavos(totalFaturaTexto);
    return c !== null && c >= 0 ? c : null;
  }, [previa, totalFaturaTexto]);

  const conferenciaLive = useMemo(() => {
    return conferirTotalFatura({
      totalInformado: totalFaturaAtual,
      saldoAnterior: previa?.saldoAnterior ?? 0,
      itens: linhas.map((l) => ({
        incluir: l.incluir,
        tipo: l.tipo,
        valor: l.valor,
      })),
    });
  }, [totalFaturaAtual, previa?.saldoAnterior, linhas]);

  function atualizarLinha(idTemp: string, patch: Partial<LinhaEditavel>) {
    setLinhas((prev) => prev.map((l) => (l.idTemp === idTemp ? { ...l, ...patch } : l)));
  }

  function adicionarLinhaAjuste() {
    if (!previa) return;
    const dif = conferenciaLive.diferenca;
    const valorCentavos = dif !== 0 ? Math.abs(dif) : 100;
    const tipo: TipoLancamento = dif < 0 ? 'estorno' : 'despesa';
    const desc = dif < 0 ? 'Desconto / crédito na fatura' : 'Juros / IOF / ajuste da fatura';

    setLinhas((prev) => [
      ...prev,
      {
        idTemp: `ajuste-${Date.now()}`,
        incluir: true,
        data: previa.fechamentoDetectado ?? resumo.hoje,
        descricao: desc,
        padraoEstabelecimento: normalizarEstabelecimento(desc),
        valor: valorCentavos,
        valorTexto: formatarMoedaSemSimbolo(valorCentavos),
        tipo,
        categoriaId: tipo === 'despesa' ? 'cat-juros' : null,
        classificacao: tipo === 'despesa' ? 'superfluo' : null,
        categoriaOrigem: 'manual',
        parcelaNumero: null,
        parcelaTotal: null,
        fitid: null,
        acao: 'novo',
        lancamentoConciliadoId: null,
        contaDestinoTransferenciaId: null,
        salvarRegraCategoria: false,
        criarParcelasFuturas: false,
        aviso: 'Linha adicionada manualmente na prévia para fechar o total da fatura.',
        candidatos: [],
      },
    ]);
  }

  async function confirmarGravacao() {
    if (!previa) return;
    if (!conferenciaLive.fechou) {
      onErro('Ajuste as linhas até a diferença com o total da fatura zerar antes de salvar.');
      return;
    }

    setConfirmando(true);
    try {
      const res = await api.confirmarImportacao({
        nomeArquivo: previa.nomeArquivo,
        tipoArquivo: previa.tipoArquivo,
        banco: previa.banco,
        destinoTipo: previa.destinoTipo,
        destinoId: previa.destinoId,
        faturaMesReferencia: previa.faturaMesReferencia,
        totalFaturaInformado: totalFaturaAtual,
        saldoAnterior: previa.saldoAnterior,
        itens: linhas.map((l) => ({
          idTemp: l.idTemp,
          incluir: l.incluir,
          data: l.data,
          descricao: l.descricao,
          padraoEstabelecimento: l.padraoEstabelecimento,
          valor: l.valor,
          tipo: l.tipo,
          categoriaId: l.categoriaId,
          classificacao: l.classificacao,
          parcelaNumero: l.parcelaNumero,
          parcelaTotal: l.parcelaTotal,
          fitid: l.fitid,
          acao: l.acao,
          lancamentoConciliadoId: l.lancamentoConciliadoId,
          contaDestinoTransferenciaId: l.contaDestinoTransferenciaId,
          cartaoPagamentoFaturaId: l.cartaoPagamentoFaturaId ?? null,
          mesFaturaPagamento: l.mesFaturaPagamento ?? null,
          salvarRegraCategoria: l.salvarRegraCategoria,
          criarParcelasFuturas: l.criarParcelasFuturas,
        })),
      });

      setResultadoFinal(res);
      setPrevia(null);
      setArquivoSelecionado(null);
      onImportado(
        `Importação concluída: ${res.importados} novo(s), ${res.conciliados} conciliado(s).`
      );
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao salvar importação.');
    } finally {
      setConfirmando(false);
    }
  }

  function badgeAcao(l: LinhaEditavel) {
    switch (l.acao) {
      case 'duplicado':
        return <span className="tag">Duplicado</span>;
      case 'conciliado_auto':
        return <span className="tag essencial">Já lançado por você</span>;
      case 'confirmar_parcela':
        return <span className="tag parcela">Confirma parcela</span>;
      case 'candidato_valor_proximo':
        return <span className="tag ajustavel">Valor próximo (±10%)</span>;
      case 'multiplos_candidatos':
        return <span className="tag ajustavel">Escolher candidato</span>;
      case 'origem_diferente':
        return <span className="tag superfluo">Outra conta/cartão</span>;
      default:
        return <span className="tag">Novo</span>;
    }
  }

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Importar extratos e faturas</h1>
          <div className="page-subtitle">
            Arraste OFX, CSV ou PDF digital · Prévia obrigatória, detecção de parcelas e conciliação sem duplicatas
          </div>
        </div>
        <div className="pills">
          <button
            type="button"
            className={`pill ${aba === 'importar' ? 'ativo' : ''}`}
            onClick={() => setAba('importar')}
          >
            Importar arquivo
          </button>
          <button
            type="button"
            className={`pill ${aba === 'historico' ? 'ativo' : ''}`}
            onClick={() => setAba('historico')}
          >
            Regras e histórico
          </button>
        </div>
      </header>

      {aba === 'historico' ? (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Regras aprendidas de estabelecimento</h2>
                <div className="card-subtitle">
                  Aplicadas automaticamente antes de chamar a IA
                </div>
              </div>
              <span className="tag">{regras.length}</span>
            </div>
            {regras.length === 0 ? (
              <div className="empty-state">
                Nenhuma regra aprendida ainda. Marque &ldquo;Salvar regra&rdquo; ao categorizar uma linha na prévia.
              </div>
            ) : (
              <div className="lanc-lista">
                {regras.map((r) => (
                  <div
                    key={r.id}
                    className="conta-item"
                    style={{ justifyContent: 'space-between', padding: '10px 12px' }}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>{r.padraoNormalizado}</div>
                      <div className="conta-meta">→ {r.categoriaNome}</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      aria-label="Excluir regra"
                      onClick={async () => {
                        await api.excluirRegraEstabelecimento(r.id);
                        await carregarHistorico();
                      }}
                    >
                      <IconTrash />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Histórico de importações</h2>
                  <div className="card-subtitle">
                    Os arquivos originais são descartados após a importação
                  </div>
                </div>
              </div>
              {lotes.length === 0 ? (
                <div className="empty-state">Nenhuma importação concluída ainda.</div>
              ) : (
                <div className="lanc-lista">
                  {lotes.map((l) => (
                    <div key={l.id} className="conta-item" style={{ padding: '10px 12px' }}>
                      <div className="conta-info">
                        <div className="conta-nome">
                          {l.nomeArquivo} <span className="tag">{l.tipo.toUpperCase()}</span>
                        </div>
                        <div className="conta-meta">
                          {new Date(l.importadoEm).toLocaleString('pt-BR')} ·{' '}
                          {l.resumo.importados} novo(s), {l.resumo.conciliados} conciliado(s),{' '}
                          {l.resumo.parcelasConfirmadas} parcela(s) confirmada(s)
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Modelos de CSV salvos</h2>
                  <div className="card-subtitle">Mapeamentos de colunas lembrados por banco</div>
                </div>
              </div>
              {modelosCsv.length === 0 ? (
                <div className="empty-state">Nenhum modelo CSV salvo.</div>
              ) : (
                <div className="lanc-lista">
                  {modelosCsv.map((m) => (
                    <div
                      key={m.id}
                      className="conta-item"
                      style={{ justifyContent: 'space-between', padding: '10px 12px' }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>{m.nome}</div>
                        <div className="conta-meta">
                          Separador &ldquo;{m.mapa.separador}&rdquo; · Banco {m.banco}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label="Excluir modelo CSV"
                        onClick={async () => {
                          await api.excluirModeloCsv(m.id);
                          await carregarHistorico();
                        }}
                      >
                        <IconTrash />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : (
        <>
          {resultadoFinal && (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="banner sucesso">
                <div>
                  <strong>Importação concluída com sucesso!</strong> O arquivo original não foi
                  armazenado.
                </div>
              </div>

              <div className="termometro-metricas">
                <div className="metrica-box">
                  <div className="metrica-rotulo">Novos importados</div>
                  <div className="metrica-valor">{resultadoFinal.importados}</div>
                </div>
                <div className="metrica-box">
                  <div className="metrica-rotulo">Conciliados</div>
                  <div className="metrica-valor">{resultadoFinal.conciliados}</div>
                </div>
                <div className="metrica-box">
                  <div className="metrica-rotulo">Parcelas confirmadas</div>
                  <div className="metrica-valor">
                    {resultadoFinal.parcelasConfirmadas}
                    {resultadoFinal.parcelasFuturasGeradas > 0 && (
                      <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 6 }}>
                        (+{resultadoFinal.parcelasFuturasGeradas} futuras)
                      </span>
                    )}
                  </div>
                </div>
                <div className="metrica-box">
                  <div className="metrica-rotulo">Regras aprendidas</div>
                  <div className="metrica-valor">{resultadoFinal.regrasAprendidas}</div>
                </div>
              </div>

              {resultadoFinal.manuaisSemPar.length > 0 && (
                <div className="banner alerta" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <strong>
                    Atenção: {resultadoFinal.manuaisSemPar.length} lançamento(s) manual(is) não
                    apareceram nesta fatura
                  </strong>
                  <div style={{ fontSize: 13 }}>
                    Foram pagos de outro jeito, cancelados ou entraram no cartão errado?
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                    {resultadoFinal.manuaisSemPar.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: '6px 10px',
                          background: 'var(--surface)',
                          borderRadius: 8,
                          fontSize: 13,
                        }}
                      >
                        <span>
                          {formatarDataBR(m.data)} · <strong>{m.descricao}</strong>
                        </span>
                        <span className="num">{formatarMoeda(m.valor)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {!previa ? (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div className="form-row-2">
                <div className="field">
                  <label>Onde entram esses lançamentos?</label>
                  <div className="pills">
                    <button
                      type="button"
                      className={`pill ${destinoTipo === 'conta' ? 'ativo' : ''}`}
                      onClick={() => trocarDestinoTipo('conta')}
                    >
                      Conta bancária (OFX / CSV)
                    </button>
                    <button
                      type="button"
                      className={`pill ${destinoTipo === 'cartao' ? 'ativo' : ''}`}
                      onClick={() => trocarDestinoTipo('cartao')}
                    >
                      Fatura de cartão (PDF / OFX / CSV)
                    </button>
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="imp-dest">
                    {destinoTipo === 'conta' ? 'Conta bancária' : 'Cartão de crédito'}
                  </label>
                  <select
                    id="imp-dest"
                    className="select"
                    value={destinoId}
                    onChange={(e) => setDestinoId(e.target.value)}
                  >
                    {destinoTipo === 'conta'
                      ? resumo.contas.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome}
                          </option>
                        ))
                      : resumo.cartoes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome}
                          </option>
                        ))}
                  </select>
                </div>
              </div>

              {destinoTipo === 'cartao' && (
                <div className="form-row-2">
                  <div className="field">
                    <label htmlFor="imp-mes-fat">Mês de vencimento da fatura (opcional)</label>
                    <input
                      id="imp-mes-fat"
                      type="month"
                      className="input"
                      value={mesFaturaAlvo}
                      onChange={(e) => setMesFaturaAlvo(e.target.value)}
                    />
                  </div>
                  <div className="field" style={{ justifyContent: 'end' }}>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        cursor: 'pointer',
                        padding: '10px 0',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={usarIaCategorias}
                        onChange={(e) => setUsarIaCategorias(e.target.checked)}
                      />
                      Sugerir categorias sem regra usando Gemini
                    </label>
                  </div>
                </div>
              )}

              <div
                className={`dropzone ${arrastando ? 'ativo' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setArrastando(true);
                }}
                onDragLeave={() => setArrastando(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setArrastando(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void processarArquivo(file);
                }}
                onClick={() => inputFileRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') inputFileRef.current?.click();
                }}
              >
                <input
                  ref={inputFileRef}
                  type="file"
                  accept=".ofx,.qfx,.csv,.pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void processarArquivo(file);
                    e.target.value = '';
                  }}
                />
                <IconUpload size={26} />
                {arquivoSelecionado ? (
                  <>
                    <strong>{arquivoSelecionado.nome}</strong>
                    <span className="conta-meta">
                      Formato {arquivoSelecionado.tipo.toUpperCase()} pronto para gerar prévia (clique para trocar)
                    </span>
                  </>
                ) : (
                  <>
                    <strong>Arraste e solte seu arquivo OFX, CSV ou PDF aqui</strong>
                    <span className="conta-meta">
                      ou clique para selecionar no computador · Caixa, BB, Bradesco, Mercado Pago, Nubank, Asaas
                    </span>
                  </>
                )}
              </div>

              {arquivoSelecionado?.tipo === 'pdf' && (
                <div className="form-row-2">
                  <div className="field">
                    <label htmlFor="imp-senha">Senha do PDF (se protegido por CPF — opcional)</label>
                    <input
                      id="imp-senha"
                      type="password"
                      className="input"
                      placeholder="Ex.: 3 ou 6 primeiros dígitos do CPF"
                      value={senhaPdf}
                      onChange={(e) => setSenhaPdf(e.target.value)}
                    />
                  </div>
                  <div className="banner sucesso" style={{ fontSize: 12.5 }}>
                    Antes de chamar o Gemini, CPF, cartão, agência, conta e código de barras são removidos localmente.
                  </div>
                </div>
              )}

              {arquivoSelecionado?.tipo === 'csv' && inspecaoCsv && mapaCsv && (
                <div className="cartao-box">
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    Mapeamento de colunas CSV ({inspecaoCsv.inspecao.cabecalhos.length} colunas detectadas)
                  </div>
                  <div className="grid-3">
                    <div className="field">
                      <label>Coluna Data</label>
                      <select
                        className="select"
                        value={mapaCsv.colunaData}
                        onChange={(e) =>
                          setMapaCsv({ ...mapaCsv, colunaData: Number(e.target.value) })
                        }
                      >
                        {inspecaoCsv.inspecao.cabecalhos.map((h, i) => (
                          <option key={i} value={i}>
                            {i + 1}: {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>Coluna Descrição</label>
                      <select
                        className="select"
                        value={mapaCsv.colunaDescricao}
                        onChange={(e) =>
                          setMapaCsv({ ...mapaCsv, colunaDescricao: Number(e.target.value) })
                        }
                      >
                        {inspecaoCsv.inspecao.cabecalhos.map((h, i) => (
                          <option key={i} value={i}>
                            {i + 1}: {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>Coluna Valor</label>
                      <select
                        className="select"
                        value={mapaCsv.colunaValor}
                        onChange={(e) =>
                          setMapaCsv({ ...mapaCsv, colunaValor: Number(e.target.value) })
                        }
                      >
                        {inspecaoCsv.inspecao.cabecalhos.map((h, i) => (
                          <option key={i} value={i}>
                            {i + 1}: {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(mapaCsv.inverterSinal)}
                        onChange={(e) =>
                          setMapaCsv({ ...mapaCsv, inverterSinal: e.target.checked })
                        }
                      />
                      Inverter sinal (compras vêm positivas no CSV)
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={salvarModeloCsv}
                        onChange={(e) => setSalvarModeloCsv(e.target.checked)}
                      />
                      Salvar modelo para este banco
                    </label>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-lime"
                  disabled={!arquivoSelecionado || analisando}
                  onClick={gerarPrevia}
                >
                  {analisando ? 'Analisando e conciliando...' : 'Gerar prévia da importação'}
                </button>
              </div>
            </section>
          ) : (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div>
                  <h2 className="card-title">
                    Prévia obrigatória — {previa.nomeArquivo}
                  </h2>
                  <div className="card-subtitle">
                    Destino: <strong>{previa.destinoNome}</strong>
                    {previa.faturaMesReferencia && <> · Fatura {previa.faturaMesReferencia}</>}
                    {previa.custoIaUsdCents > 0 && (
                      <> · Custo Gemini: US$ {(previa.custoIaUsdCents / 100).toFixed(4)}</>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setPrevia(null);
                    setLinhas([]);
                  }}
                >
                  Trocar arquivo
                </button>
              </div>

              {previa.anonimizacao && (
                <div className="banner sucesso" style={{ fontSize: 12.5 }}>
                  ✓ Privacidade aplicada: {previa.anonimizacao.itensRemovidos} dado(s) sensível(is)
                  removido(s) antes do envio ao Gemini
                  {previa.anonimizacao.tiposRemovidos.length > 0 &&
                    ` (${previa.anonimizacao.tiposRemovidos.join(', ')})`}
                  .
                </div>
              )}

              {previa.avisos.length > 0 && (
                <div className="banner alerta" style={{ fontSize: 12.5 }}>
                  {previa.avisos.join(' ')}
                </div>
              )}

              {previa.destinoTipo === 'cartao' && (
                <div
                  className={`banner ${conferenciaLive.fechou ? 'sucesso' : 'erro'}`}
                  style={{ flexWrap: 'wrap' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <span>
                      Soma das linhas: <strong className="num">{formatarMoeda(conferenciaLive.somaLiquida)}</strong>
                    </span>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                      Total da fatura (R$):
                      <input
                        className="select-inline"
                        style={{ width: 110, fontWeight: 700 }}
                        placeholder="Opcional"
                        value={totalFaturaTexto}
                        onChange={(e) => setTotalFaturaTexto(e.target.value)}
                      />
                    </label>
                    {totalFaturaAtual !== null && (
                      <strong>
                        {conferenciaLive.fechou
                          ? '✓ Total conferido (diferença R$ 0,00)'
                          : `Diferença de ${formatarMoeda(conferenciaLive.diferenca)} — ajuste antes de salvar`}
                      </strong>
                    )}
                  </div>
                  {!conferenciaLive.fechou && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={adicionarLinhaAjuste}
                    >
                      <IconPlus size={13} /> Adicionar linha de ajuste
                    </button>
                  )}
                </div>
              )}

              <div className="lanc-lista">
                {linhas.map((l) => {
                  const catsCompativeis =
                    l.tipo === 'receita'
                      ? categorias.filter((c) => c.tipo === 'receita')
                      : l.tipo === 'despesa' || l.tipo === 'estorno'
                        ? categorias.filter((c) => c.tipo === 'despesa')
                        : [];

                  return (
                    <div
                      key={l.idTemp}
                      className="import-row"
                      style={{ opacity: l.incluir ? 1 : 0.52 }}
                    >
                      <input
                        type="checkbox"
                        checked={l.incluir}
                        aria-label={`Incluir ${l.descricao}`}
                        onChange={(e) => atualizarLinha(l.idTemp, { incluir: e.target.checked })}
                      />

                      <div className="lanc-desc-col">
                        <div className="lanc-desc-linha">
                          <input
                            className="input"
                            style={{ padding: '4px 8px', fontWeight: 600, maxWidth: 280 }}
                            value={l.descricao}
                            onChange={(e) =>
                              atualizarLinha(l.idTemp, {
                                descricao: e.target.value,
                                padraoEstabelecimento: normalizarEstabelecimento(e.target.value),
                              })
                            }
                          />
                          {badgeAcao(l)}
                          {l.parcelaNumero && l.parcelaTotal && (
                            <span className="tag parcela">
                              {l.parcelaNumero}/{l.parcelaTotal}
                            </span>
                          )}
                          {l.categoriaOrigem === 'ia' && <span className="tag">Gemini</span>}
                          {l.categoriaOrigem === 'regra' && <span className="tag essencial">Regra</span>}
                        </div>
                        <div className="lanc-meta">
                          <span>{formatarDataBR(l.data)}</span>
                          {l.aviso && (
                            <>
                              <span>·</span>
                              <span>{l.aviso}</span>
                            </>
                          )}
                        </div>

                        {l.lancamentoConciliadoId && l.acao === 'conciliado_auto' && (
                          <div style={{ marginTop: 4 }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                atualizarLinha(l.idTemp, {
                                  acao: 'novo',
                                  lancamentoConciliadoId: null,
                                  aviso: 'Junção desfeita — será importado como novo lançamento.',
                                })
                              }
                            >
                              Desfazer junção (importar separado)
                            </button>
                          </div>
                        )}

                        {(l.acao === 'candidato_valor_proximo' ||
                          l.acao === 'multiplos_candidatos') &&
                          l.candidatos.length > 0 && (
                            <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <select
                                className="select-inline"
                                style={{ maxWidth: 320 }}
                                value={l.lancamentoConciliadoId ?? ''}
                                onChange={(e) =>
                                  atualizarLinha(l.idTemp, {
                                    lancamentoConciliadoId: e.target.value || null,
                                  })
                                }
                              >
                                <option value="">Importar como novo</option>
                                {l.candidatos.map((cand) => (
                                  <option key={cand.lancamentoId} value={cand.lancamentoId}>
                                    Conciliar com: {cand.descricao} ({formatarMoeda(cand.valor)} em{' '}
                                    {formatarDataBR(cand.data)})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'flex-end' }}>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <select
                            className="select-inline"
                            style={{ width: 118 }}
                            value={l.tipo}
                            onChange={(e) => {
                              const novoTipo = e.target.value as TipoLancamento;
                              atualizarLinha(l.idTemp, {
                                tipo: novoTipo,
                                categoriaId: null,
                                cartaoPagamentoFaturaId:
                                  novoTipo === 'pagamento_fatura'
                                    ? (resumo.cartoes[0]?.id ?? null)
                                    : null,
                                mesFaturaPagamento:
                                  novoTipo === 'pagamento_fatura' ? l.data.slice(0, 7) : null,
                              });
                            }}
                          >
                            <option value="despesa">Despesa</option>
                            {previa.destinoTipo === 'conta' && (
                              <>
                                <option value="receita">Receita</option>
                                <option value="transferencia">Transferência</option>
                              </>
                            )}
                            {previa.destinoTipo === 'cartao' && (
                              <option value="estorno">Estorno</option>
                            )}
                            <option value="pagamento_fatura">Pag. fatura</option>
                          </select>

                          {previa.destinoTipo === 'conta' && l.tipo === 'pagamento_fatura' && (
                            <div style={{ display: 'inline-flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                              <select
                                className="select-inline"
                                style={{ maxWidth: 220 }}
                                value={l.cartaoPagamentoFaturaId ?? ''}
                                onChange={(e) =>
                                  atualizarLinha(l.idTemp, {
                                    cartaoPagamentoFaturaId: e.target.value || null,
                                    mesFaturaPagamento: l.mesFaturaPagamento ?? l.data.slice(0, 7),
                                  })
                                }
                              >
                                <option value="">Outro cartão (Outras Faturas)</option>
                                {resumo.cartoes.map((cc) => (
                                  <option key={cc.id} value={cc.id}>
                                    Cartão: {cc.nome}
                                  </option>
                                ))}
                              </select>
                              {l.cartaoPagamentoFaturaId && (
                                <input
                                  type="month"
                                  className="select-inline"
                                  style={{ width: 126 }}
                                  title="Mês de referência da fatura paga"
                                  value={l.mesFaturaPagamento ?? l.data.slice(0, 7)}
                                  onChange={(e) =>
                                    atualizarLinha(l.idTemp, {
                                      mesFaturaPagamento: e.target.value || l.data.slice(0, 7),
                                    })
                                  }
                                />
                              )}
                            </div>
                          )}

                          {catsCompativeis.length > 0 && (
                            <select
                              className="select-inline"
                              style={{ maxWidth: 210 }}
                              value={l.categoriaId ?? ''}
                              onChange={(e) => {
                                const cid = e.target.value || null;
                                const cat = categorias.find((c) => c.id === cid);
                                atualizarLinha(l.idTemp, {
                                  categoriaId: cid,
                                  classificacao: cat?.classificacao ?? null,
                                  categoriaOrigem: cid ? 'manual' : 'nenhuma',
                                  salvarRegraCategoria: Boolean(cid),
                                });
                              }}
                            >
                              <option value="">Escolher</option>
                              <OpcoesCategoriaSelect categorias={catsCompativeis} />
                            </select>
                          )}

                          <input
                            className="select-inline num"
                            style={{ width: 96, textAlign: 'right', fontWeight: 700 }}
                            value={l.valorTexto}
                            onChange={(e) => {
                              const txt = e.target.value;
                              const parsed = parsearCentavos(txt);
                              atualizarLinha(l.idTemp, {
                                valorTexto: txt,
                                valor: parsed && parsed > 0 ? parsed : l.valor,
                              });
                            }}
                          />
                        </div>

                        {l.categoriaId && (
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              fontSize: 11.5,
                              color: 'var(--muted)',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(l.salvarRegraCategoria)}
                              onChange={(e) =>
                                atualizarLinha(l.idTemp, {
                                  salvarRegraCategoria: e.target.checked,
                                })
                              }
                            />
                            Salvar regra para &ldquo;{l.padraoEstabelecimento.slice(0, 26)}&rdquo;
                          </label>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingTop: 12,
                  borderTop: '1px solid var(--line)',
                }}
              >
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  {linhas.filter((l) => l.incluir).length} de {linhas.length} linhas selecionadas para importar
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setPrevia(null);
                      setLinhas([]);
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="btn btn-pine"
                    disabled={confirmando || !conferenciaLive.fechou}
                    onClick={confirmarGravacao}
                  >
                    <IconCheck /> {confirmando ? 'Importando...' : 'Confirmar e importar'}
                  </button>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}

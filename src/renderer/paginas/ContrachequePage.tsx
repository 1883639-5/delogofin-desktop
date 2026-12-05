import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Conta } from '@/compartilhado/tipos';
import type {
  Consignado,
  NaturezaRubricaContracheque,
  PainelContrachequeData,
} from '@/compartilhado/tiposContracheque';
import { ehAdicionalVariavel } from '@/dominio/contracheque';
import { formatarDataBR, formatarMesCurtoBR } from '@/dominio/datas';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import {
  IconCheck,
  IconClose,
  IconEdit,
  IconPlus,
  IconTrash,
  IconUpload,
} from '@/renderer/componentes/Icones';
import { SeletorMes } from '@/renderer/componentes/SeletorMes';

interface ContrachequePageProps {
  mesReferencia: string;
  onMudarMes: (mes: string) => void;
  hoje: string;
  contas: Conta[];
  versaoRefresh: number;
  onAtualizado: (msg: string) => void;
  onErro: (msg: string) => void;
}

interface RubricaEditavel {
  idTemp: string;
  incluir: boolean;
  codigo: string;
  descricao: string;
  natureza: NaturezaRubricaContracheque;
  valorTexto: string;
  parcelaAtual: string;
  totalParcelas: string;
  consignadoVinculadoId: string;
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

export function ContrachequePage({
  mesReferencia,
  onMudarMes,
  hoje,
  contas,
  versaoRefresh,
  onAtualizado,
  onErro,
}: ContrachequePageProps) {
  const [painel, setPainel] = useState<PainelContrachequeData | null>(null);
  const [carregando, setCarregando] = useState(true);

  // Importação PDF / Edição da prévia do contracheque
  const [modoEditorAberto, setModoEditorAberto] = useState(false);
  const [analisandoPdf, setAnalisandoPdf] = useState(false);
  const [senhaPdf, setSenhaPdf] = useState('');
  const [arquivoNome, setArquivoNome] = useState<string | null>(null);
  const [avisosImportacao, setAvisosImportacao] = useState<string[]>([]);
  const [competenciaForm, setCompetenciaForm] = useState(mesReferencia);
  const [dataRecebimento, setDataRecebimento] = useState(`${mesReferencia}-05`);
  const [orgaoEmpregador, setOrgaoEmpregador] = useState('');
  const [contaDestinoId, setContaDestinoId] = useState<string>('');
  const [lancarLiquidoNaConta, setLancarLiquidoNaConta] = useState(true);
  const [atualizarRendaReferencia, setAtualizarRendaReferencia] = useState(true);
  const [rubricas, setRubricas] = useState<RubricaEditavel[]>([]);
  const [salvandoContracheque, setSalvandoContracheque] = useState(false);

  // Modal Consignado (criar/editar)
  const [modalConsignado, setModalConsignado] = useState<{
    aberto: boolean;
    item?: Consignado;
  }>({ aberto: false });
  const [cNome, setCNome] = useState('');
  const [cInstituicao, setCInstituicao] = useState('Caixa');
  const [cCodigo, setCCodigo] = useState('');
  const [cParcelaValor, setCParcelaValor] = useState('');
  const [cParcelaAtual, setCParcelaAtual] = useState('1');
  const [cTotalParcelas, setCTotalParcelas] = useState('96');
  const [cJurosPct, setCJurosPct] = useState('1,75');
  const [cSaldoManual, setCSaldoManual] = useState('');

  // Modal Quitar / Amortizar Consignado
  const [modalQuitar, setModalQuitar] = useState<Consignado | null>(null);
  const [qModo, setQModo] = useState<'quitar_total' | 'amortizar_parcelas'>('quitar_total');
  const [qParcelasAbatidas, setQParcelasAbatidas] = useState('6');
  const [qValorPago, setQValorPago] = useState('');
  const [qDebitarConta, setQDebitarConta] = useState(true);
  const [qContaDebitoId, setQContaDebitoId] = useState('');

  const inputPdfRef = useRef<HTMLInputElement | null>(null);

  const contaCaixaPadrao = useMemo(
    () => contas.find((c) => c.banco === 'caixa') ?? contas[0] ?? null,
    [contas]
  );

  useEffect(() => {
    if (!contaDestinoId && contaCaixaPadrao) {
      setContaDestinoId(contaCaixaPadrao.id);
    }
    if (!qContaDebitoId && contaCaixaPadrao) {
      setQContaDebitoId(contaCaixaPadrao.id);
    }
  }, [contaCaixaPadrao, contaDestinoId, qContaDebitoId]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const dados = await api.obterPainelContracheque(mesReferencia);
      setPainel(dados);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao carregar contracheque e consignados.');
    } finally {
      setCarregando(false);
    }
  }, [mesReferencia, onErro]);

  useEffect(() => {
    void carregar();
  }, [carregar, versaoRefresh]);

  async function criarContaCaixaRapida() {
    try {
      const nova = await api.criarConta({
        nome: 'Caixa Econômica',
        banco: 'caixa',
        tipo: 'corrente',
        saldoInicial: 0,
        dataSaldoInicial: hoje,
      });
      setContaDestinoId(nova.id);
      setQContaDebitoId(nova.id);
      onAtualizado('Conta Caixa Econômica criada e selecionada!');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao criar conta Caixa.');
    }
  }

  async function processarPdfContracheque(file: File) {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      onErro('Envie o contracheque em formato .PDF (ou clique em Lançar manual).');
      return;
    }

    setAnalisandoPdf(true);
    try {
      const buf = await file.arrayBuffer();
      const base64 = arrayBufferParaBase64(buf);
      const previa = await api.analisarContrachequePdf({
        nomeArquivo: file.name,
        conteudoBase64: base64,
        senhaPdf: senhaPdf.trim() || undefined,
        competenciaAlvo: mesReferencia,
      });

      setSenhaPdf('');
      setArquivoNome(previa.nomeArquivo);
      setCompetenciaForm(previa.competenciaDetectada);
      setDataRecebimento(`${previa.competenciaDetectada}-05`);
      setOrgaoEmpregador(previa.orgaoEmpregadorDetectado || '');
      setAvisosImportacao(previa.avisos);
      if (contaCaixaPadrao) setContaDestinoId(contaCaixaPadrao.id);

      setRubricas(
        previa.itens.length > 0
          ? previa.itens.map((it) => ({
              idTemp: it.idTemp,
              incluir: it.incluir,
              codigo: it.codigo ?? '',
              descricao: it.descricao,
              natureza: it.natureza,
              valorTexto: formatarMoedaSemSimbolo(it.valor),
              parcelaAtual: it.parcelaAtual !== null ? String(it.parcelaAtual) : '',
              totalParcelas: it.totalParcelas !== null ? String(it.totalParcelas) : '',
              consignadoVinculadoId: it.consignadoVinculadoId ?? '',
            }))
          : [
              {
                idTemp: `prov-${Date.now()}`,
                incluir: true,
                codigo: '',
                descricao: 'Salário base / Subsídio',
                natureza: 'provento',
                valorTexto: '',
                parcelaAtual: '',
                totalParcelas: '',
                consignadoVinculadoId: '',
              },
            ]
      );
      setModoEditorAberto(true);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao ler o PDF do contracheque.');
    } finally {
      setAnalisandoPdf(false);
    }
  }

  function abrirEditorManual() {
    const atual = painel?.contrachequeAtual;
    setArquivoNome(atual?.nomeArquivo ?? null);
    setAvisosImportacao([]);
    setCompetenciaForm(mesReferencia);
    setDataRecebimento(atual?.dataRecebimento ?? `${mesReferencia}-05`);
    setOrgaoEmpregador(atual?.orgaoEmpregador ?? '');
    if (atual?.contaDestinoId) {
      setContaDestinoId(atual.contaDestinoId);
    } else if (contaCaixaPadrao) {
      setContaDestinoId(contaCaixaPadrao.id);
    }

    if (atual && atual.itens.length > 0) {
      setRubricas(
        atual.itens.map((it) => ({
          idTemp: it.id,
          incluir: true,
          codigo: it.codigo ?? '',
          descricao: it.descricao,
          natureza: it.natureza,
          valorTexto: formatarMoedaSemSimbolo(it.valor),
          parcelaAtual: it.parcelaAtual !== null ? String(it.parcelaAtual) : '',
          totalParcelas: it.totalParcelas !== null ? String(it.totalParcelas) : '',
          consignadoVinculadoId: it.consignadoId ?? '',
        }))
      );
    } else {
      // Pré-preenche com os consignados ativos já cadastrados para economizar digitação!
      const ativos = (painel?.consignados ?? []).filter((c) => c.ativo && c.parcelasRestantes > 0);
      setRubricas([
        {
          idTemp: `prov-${Date.now()}`,
          incluir: true,
          codigo: '001',
          descricao: 'Salário Base / Vencimento',
          natureza: 'provento',
          valorTexto: '',
          parcelaAtual: '',
          totalParcelas: '',
          consignadoVinculadoId: '',
        },
        {
          idTemp: `ofic-${Date.now() + 1}`,
          incluir: true,
          codigo: '',
          descricao: 'Previdência (INSS / RPPS) + IRRF',
          natureza: 'desconto_oficial',
          valorTexto: '',
          parcelaAtual: '',
          totalParcelas: '',
          consignadoVinculadoId: '',
        },
        ...ativos.map((c, idx) => ({
          idTemp: `cons-${c.id}-${idx}`,
          incluir: true,
          codigo: c.codigoRubrica ?? '',
          descricao: c.nome,
          natureza: 'consignado' as const,
          valorTexto: formatarMoedaSemSimbolo(c.valorParcela),
          parcelaAtual: String(Math.min(c.totalParcelas, c.parcelaAtual + 1)),
          totalParcelas: String(c.totalParcelas),
          consignadoVinculadoId: c.id,
        })),
      ]);
    }
    setModoEditorAberto(true);
  }

  function adicionarRubrica(natureza: NaturezaRubricaContracheque) {
    setRubricas((prev) => [
      ...prev,
      {
        idTemp: `nova-${Date.now()}-${Math.random()}`,
        incluir: true,
        codigo: '',
        descricao: '',
        natureza,
        valorTexto: '',
        parcelaAtual: natureza === 'consignado' ? '1' : '',
        totalParcelas: natureza === 'consignado' ? '84' : '',
        consignadoVinculadoId: '',
      },
    ]);
  }

  function atualizarRubrica(idTemp: string, patch: Partial<RubricaEditavel>) {
    setRubricas((prev) => prev.map((r) => (r.idTemp === idTemp ? { ...r, ...patch } : r)));
  }

  const resumoEditorLive = useMemo(() => {
    let bruto = 0;
    let oficiais = 0;
    let consignados = 0;
    let outros = 0;
    for (const r of rubricas) {
      if (!r.incluir) continue;
      const v = parsearCentavos(r.valorTexto) ?? 0;
      if (v <= 0) continue;
      if (r.natureza === 'provento') bruto += v;
      else if (r.natureza === 'desconto_oficial') oficiais += v;
      else if (r.natureza === 'consignado') consignados += v;
      else outros += v;
    }
    const descontos = oficiais + consignados + outros;
    const liquido = Math.max(0, bruto - descontos);
    return { bruto, oficiais, consignados, outros, descontos, liquido };
  }, [rubricas]);

  async function salvarContracheque(e: React.FormEvent) {
    e.preventDefault();
    const itensValidos = rubricas
      .filter((r) => r.incluir)
      .map((r) => {
        const valor = parsearCentavos(r.valorTexto) ?? 0;
        const pAtual = r.parcelaAtual.trim() ? Number.parseInt(r.parcelaAtual, 10) : null;
        const pTotal = r.totalParcelas.trim() ? Number.parseInt(r.totalParcelas, 10) : null;
        return {
          codigo: r.codigo.trim() || null,
          descricao: r.descricao.trim(),
          natureza: r.natureza,
          valor,
          parcelaAtual: Number.isFinite(pAtual) ? pAtual : null,
          totalParcelas: Number.isFinite(pTotal) ? pTotal : null,
          consignadoVinculadoId: r.consignadoVinculadoId || null,
        };
      })
      .filter((i) => i.descricao.length > 0 && i.valor > 0);

    if (itensValidos.length === 0) {
      onErro('Preencha ao menos uma rubrica com descrição e valor válido.');
      return;
    }

    if (lancarLiquidoNaConta && !contaDestinoId) {
      onErro('Selecione ou crie sua conta da Caixa para receber o valor líquido.');
      return;
    }

    setSalvandoContracheque(true);
    try {
      await api.confirmarContracheque({
        competencia: competenciaForm,
        dataRecebimento,
        orgaoEmpregador,
        nomeArquivo: arquivoNome,
        contaDestinoId: lancarLiquidoNaConta ? contaDestinoId : null,
        lancarLiquidoNaConta,
        atualizarRendaReferencia,
        itens: itensValidos,
      });

      setModoEditorAberto(false);
      if (competenciaForm !== mesReferencia) {
        onMudarMes(competenciaForm);
      }
      await carregar();
      onAtualizado(
        lancarLiquidoNaConta
          ? `Contracheque ${formatarMesCurtoBR(competenciaForm)} salvo, consignados atualizados e líquido de ${formatarMoeda(resumoEditorLive.liquido)} creditado na conta!`
          : `Contracheque ${formatarMesCurtoBR(competenciaForm)} salvo e consignados atualizados!`
      );
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao salvar contracheque.');
    } finally {
      setSalvandoContracheque(false);
    }
  }

  function abrirModalConsignado(c?: Consignado) {
    setCNome(c?.nome ?? '');
    setCInstituicao(c?.instituicao || 'Caixa');
    setCCodigo(c?.codigoRubrica ?? '');
    setCParcelaValor(c ? formatarMoedaSemSimbolo(c.valorParcela) : '');
    setCParcelaAtual(c ? String(c.parcelaAtual) : '12');
    setCTotalParcelas(c ? String(c.totalParcelas) : '96');
    setCJurosPct(c ? (c.jurosMensalBps / 100).toFixed(2).replace('.', ',') : '1,75');
    setCSaldoManual(c?.saldoDevedorManual ? formatarMoedaSemSimbolo(c.saldoDevedorManual) : '');
    setModalConsignado({ aberto: true, item: c });
  }

  async function salvarModalConsignado(e: React.FormEvent) {
    e.preventDefault();
    const valorParcela = parsearCentavos(cParcelaValor);
    if (!valorParcela || valorParcela <= 0) {
      onErro('Informe o valor da parcela mensal do consignado.');
      return;
    }
    const parcelaAtual = Math.max(0, Number.parseInt(cParcelaAtual, 10) || 0);
    const totalParcelas = Math.max(1, Number.parseInt(cTotalParcelas, 10) || 1);
    const jurosFloat = Number.parseFloat(cJurosPct.replace(',', '.'));
    const jurosMensalBps =
      Number.isFinite(jurosFloat) && jurosFloat >= 0 ? Math.round(jurosFloat * 100) : 180;
    const saldoDevedorManual = cSaldoManual.trim() ? parsearCentavos(cSaldoManual) : null;

    try {
      const payload = {
        nome: cNome.trim(),
        instituicao: cInstituicao.trim(),
        codigoRubrica: cCodigo.trim() || null,
        valorParcela,
        parcelaAtual,
        totalParcelas,
        jurosMensalBps,
        saldoDevedorManual,
      };
      if (modalConsignado.item) {
        await api.editarConsignado({ id: modalConsignado.item.id, ...payload });
        onAtualizado('Contrato de consignado atualizado.');
      } else {
        await api.criarConsignado(payload);
        onAtualizado('Consignado cadastrado no plano de quitação.');
      }
      setModalConsignado({ aberto: false });
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao salvar consignado.');
    }
  }

  function abrirQuitarConsignado(c: Consignado) {
    setModalQuitar(c);
    setQModo('quitar_total');
    setQParcelasAbatidas(String(Math.min(6, Math.max(1, c.parcelasRestantes))));
    setQValorPago(formatarMoedaSemSimbolo(c.saldoQuitacaoEstimado));
    setQDebitarConta(Boolean(contaCaixaPadrao));
    if (contaCaixaPadrao) setQContaDebitoId(contaCaixaPadrao.id);
  }

  async function confirmarQuitacaoConsignado(e: React.FormEvent) {
    e.preventDefault();
    if (!modalQuitar) return;
    const valorPago = qValorPago.trim() ? parsearCentavos(qValorPago) : undefined;
    try {
      await api.quitarOuAmortizarConsignado({
        id: modalQuitar.id,
        modo: qModo,
        parcelasAbatidas:
          qModo === 'amortizar_parcelas'
            ? Math.max(1, Number.parseInt(qParcelasAbatidas, 10) || 1)
            : undefined,
        valorPagoCentavos: valorPago ?? undefined,
        contaDebitoId: qDebitarConta && qContaDebitoId ? qContaDebitoId : null,
        dataPagamento: hoje,
      });
      setModalQuitar(null);
      await carregar();
      onAtualizado(
        qModo === 'quitar_total'
          ? `Parabéns! Consignado "${modalQuitar.nome}" marcado como QUITADO!`
          : `Amortização registrada em "${modalQuitar.nome}".`
      );
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao registrar quitação/amortização.');
    }
  }

  async function excluirConsignado(c: Consignado) {
    if (!window.confirm(`Excluir o contrato "${c.nome}"?`)) return;
    try {
      await api.excluirConsignado(c.id);
      await carregar();
      onAtualizado('Consignado excluído.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao excluir consignado.');
    }
  }

  const analise = painel?.analise;
  const ccAtual = painel?.contrachequeAtual ?? null;
  const consignadosAtivos = (painel?.consignados ?? []).filter((c) => c.ativo);
  const consignadosQuitados = (painel?.consignados ?? []).filter((c) => !c.ativo);

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Contracheque & Consignados</h1>
          <div className="page-subtitle">
            Importe seu Olerite todo mês, separe adicionais e descontos, envie o líquido para a Caixa e acompanhe quanto falta para quitar cada consignado
          </div>
        </div>
        <div className="header-actions">
          <SeletorMes mesReferencia={mesReferencia} onMudarMes={onMudarMes} />
          <button type="button" className="btn" onClick={() => abrirModalConsignado()}>
            <IconPlus size={14} /> Novo consignado
          </button>
          <button type="button" className="btn" onClick={abrirEditorManual}>
            <IconEdit size={14} /> {ccAtual ? 'Editar contracheque' : 'Lançar manual'}
          </button>
          <button
            type="button"
            className="btn btn-lime"
            disabled={analisandoPdf}
            onClick={() => inputPdfRef.current?.click()}
          >
            <IconUpload size={15} /> {analisandoPdf ? 'Lendo Olerite...' : 'Importar Olerite (PDF)'}
          </button>
          <input
            ref={inputPdfRef}
            type="file"
            accept=".pdf,application/pdf"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void processarPdfContracheque(f);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      {/* Barra rápida de senha opcional de PDF (ex.: primeiros dígitos do CPF) */}
      <div
        className="card"
        style={{
          padding: '12px 16px',
          marginBottom: 16,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ fontSize: 13 }}>
          <strong>Rotina mensal:</strong> envie o PDF do seu contracheque de{' '}
          <strong>{formatarMesCurtoBR(mesReferencia)}</strong> — o sistema separa cada adicional e desconto, abate as parcelas dos consignados e lança o <strong>valor líquido na sua conta da Caixa</strong>.
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="password"
            className="input"
            style={{ width: 200, padding: '6px 10px', fontSize: 12.5 }}
            placeholder="Senha do PDF (se houver)"
            value={senhaPdf}
            onChange={(e) => setSenhaPdf(e.target.value)}
          />
          {!contas.some((c) => c.banco === 'caixa') && (
            <button type="button" className="btn btn-sm btn-primary" onClick={criarContaCaixaRapida}>
              + Criar conta Caixa
            </button>
          )}
        </div>
      </div>

      {/* Editor / Prévia Interativa do Contracheque */}
      {modoEditorAberto && (
        <section className="card" style={{ marginBottom: 18, border: '2px solid var(--pine)' }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">
                Conferência do Contracheque {arquivoNome ? `— ${arquivoNome}` : ''}
              </h2>
              <div className="card-subtitle">
                Confira os adicionais, descontos oficiais e consignados antes de confirmar o crédito líquido na conta
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setModoEditorAberto(false)}
            >
              <IconClose />
            </button>
          </div>

          {avisosImportacao.map((av, idx) => (
            <div key={idx} className="banner" style={{ marginBottom: 12, fontSize: 12.5 }}>
              {av}
            </div>
          ))}

          <form onSubmit={salvarContracheque} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-row-2">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr', gap: 10 }}>
                <div className="field">
                  <label>Competência</label>
                  <input
                    type="month"
                    className="input"
                    value={competenciaForm}
                    onChange={(e) => setCompetenciaForm(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>Data crédito na conta</label>
                  <input
                    type="date"
                    className="input"
                    value={dataRecebimento}
                    onChange={(e) => setDataRecebimento(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>Órgão / Empregador</label>
                  <input
                    className="input"
                    placeholder="Ex.: Governo / Prefeitura / Empresa..."
                    value={orgaoEmpregador}
                    onChange={(e) => setOrgaoEmpregador(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600 }}>
                  Conta que recebe o Salário Líquido (Caixa)
                </label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <select
                    className="select"
                    value={contaDestinoId}
                    disabled={!lancarLiquidoNaConta}
                    onChange={(e) => setContaDestinoId(e.target.value)}
                  >
                    <option value="">Selecione a conta...</option>
                    {contas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome} ({c.banco.toUpperCase()})
                      </option>
                    ))}
                  </select>
                  {contas.length === 0 && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={criarContaCaixaRapida}>
                      Criar Caixa
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <input
                      type="checkbox"
                      checked={lancarLiquidoNaConta}
                      onChange={(e) => setLancarLiquidoNaConta(e.target.checked)}
                    />
                    Lançar líquido na conta selecionada
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <input
                      type="checkbox"
                      checked={atualizarRendaReferencia}
                      onChange={(e) => setAtualizarRendaReferencia(e.target.checked)}
                    />
                    Atualizar Renda de Referência
                  </label>
                </div>
              </div>
            </div>

            {/* Resumo ao vivo da matemática do contracheque */}
            <div className="banner sucesso" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <span>
                Bruto: <strong className="num">{formatarMoeda(resumoEditorLive.bruto)}</strong>
              </span>
              <span>
                Impostos/Oficiais: <strong className="num">−{formatarMoeda(resumoEditorLive.oficiais)}</strong>
              </span>
              <span>
                Consignados: <strong className="num" style={{ color: 'var(--coral)' }}>−{formatarMoeda(resumoEditorLive.consignados)}</strong>
              </span>
              <span>
                Outros desc.: <strong className="num">−{formatarMoeda(resumoEditorLive.outros)}</strong>
              </span>
              <span>
                Líquido na Caixa: <strong className="num">{formatarMoeda(resumoEditorLive.liquido)}</strong>
              </span>
            </div>

            {/* Lista editável de rubricas */}
            <div className="lanc-lista">
              {rubricas.map((r) => (
                <div
                  key={r.idTemp}
                  className="import-row"
                  style={{ opacity: r.incluir ? 1 : 0.5, alignItems: 'center' }}
                >
                  <input
                    type="checkbox"
                    checked={r.incluir}
                    onChange={(e) => atualizarRubrica(r.idTemp, { incluir: e.target.checked })}
                  />

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
                    <input
                      className="input"
                      style={{ width: 74, padding: '5px 8px', fontSize: 12.5 }}
                      placeholder="Cód."
                      value={r.codigo}
                      onChange={(e) => atualizarRubrica(r.idTemp, { codigo: e.target.value })}
                    />
                    <input
                      className="input"
                      style={{ flex: '1 1 200px', padding: '5px 8px', fontWeight: 600 }}
                      placeholder="Descrição (ex.: Subsídio, Consignado Caixa, IRRF...)"
                      value={r.descricao}
                      onChange={(e) => atualizarRubrica(r.idTemp, { descricao: e.target.value })}
                    />
                    <select
                      className="select-inline"
                      value={r.natureza}
                      onChange={(e) =>
                        atualizarRubrica(r.idTemp, {
                          natureza: e.target.value as NaturezaRubricaContracheque,
                        })
                      }
                    >
                      <option value="provento">+ Adicional / Provento</option>
                      <option value="desconto_oficial">− Desconto Oficial (INSS/IRRF)</option>
                      <option value="consignado">− Consignado em Folha</option>
                      <option value="outro_desconto">− Outro Desconto</option>
                    </select>

                    {r.natureza === 'consignado' && (
                      <>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                          <span>Parc:</span>
                          <input
                            className="select-inline num"
                            style={{ width: 48, textAlign: 'center' }}
                            placeholder="Atual"
                            value={r.parcelaAtual}
                            onChange={(e) =>
                              atualizarRubrica(r.idTemp, { parcelaAtual: e.target.value })
                            }
                          />
                          <span>/</span>
                          <input
                            className="select-inline num"
                            style={{ width: 48, textAlign: 'center' }}
                            placeholder="Total"
                            value={r.totalParcelas}
                            onChange={(e) =>
                              atualizarRubrica(r.idTemp, { totalParcelas: e.target.value })
                            }
                          />
                        </div>
                        <select
                          className="select-inline"
                          style={{ maxWidth: 190 }}
                          value={r.consignadoVinculadoId}
                          onChange={(e) =>
                            atualizarRubrica(r.idTemp, { consignadoVinculadoId: e.target.value })
                          }
                        >
                          <option value="">+ Criar novo contrato</option>
                          {(painel?.consignados ?? []).map((cons) => (
                            <option key={cons.id} value={cons.id}>
                              Vincular: {cons.nome} ({cons.parcelaAtual}/{cons.totalParcelas})
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      className="select-inline num"
                      style={{ width: 104, textAlign: 'right', fontWeight: 700 }}
                      placeholder="0,00"
                      value={r.valorTexto}
                      onChange={(e) => atualizarRubrica(r.idTemp, { valorTexto: e.target.value })}
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() =>
                        setRubricas((prev) => prev.filter((item) => item.idTemp !== r.idTemp))
                      }
                      title="Remover linha"
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => adicionarRubrica('provento')}
                >
                  + Adicional / Provento
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => adicionarRubrica('consignado')}
                >
                  + Consignado
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => adicionarRubrica('desconto_oficial')}
                >
                  + Desconto Oficial / Outro
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setModoEditorAberto(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-lime" disabled={salvandoContracheque}>
                  <IconCheck size={15} />{' '}
                  {salvandoContracheque ? 'Salvando...' : 'Confirmar Contracheque e Atualizar Caixa'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {carregando && !painel ? (
        <div className="card">Carregando dados do contracheque...</div>
      ) : (
        analise && (
          <>
            {/* KPIs principais */}
            <div className="termometro-metricas" style={{ marginBottom: 18 }}>
              <div className="metrica-box">
                <div className="metrica-rotulo">Salário Bruto ({formatarMesCurtoBR(mesReferencia)})</div>
                <div className="metrica-valor">{formatarMoeda(analise.brutoTotal)}</div>
                <div className="metrica-pct">
                  {analise.adicionaisVariaveisTotal > 0
                    ? `Fixo ${formatarMoeda(analise.proventosBaseTotal)} + Adicionais ${formatarMoeda(analise.adicionaisVariaveisTotal)}`
                    : ccAtual
                      ? 'Total de proventos na folha'
                      : 'Nenhum olerite lançado neste mês'}
                </div>
              </div>

              <div className="metrica-box">
                <div className="metrica-rotulo">Descontos Oficiais & Outros</div>
                <div className="metrica-valor">
                  {formatarMoeda(analise.descontosOficiaisTotal + analise.outrosDescontosTotal)}
                </div>
                <div className="metrica-pct">
                  Oficiais {formatarMoeda(analise.descontosOficiaisTotal)} · Outros{' '}
                  {formatarMoeda(analise.outrosDescontosTotal)}
                </div>
              </div>

              <div className="metrica-box">
                <div className="metrica-rotulo">Consignados no Mês</div>
                <div
                  className="metrica-valor"
                  style={{
                    color: analise.consignadosMesTotal > 0 ? 'var(--coral)' : 'var(--pine)',
                  }}
                >
                  {formatarMoeda(analise.consignadosMesTotal)}
                </div>
                <div className="metrica-pct">
                  {analise.baseMargemConsignavel > 0
                    ? `${analise.margemComprometidaPct.toFixed(1)}% da margem líquida (${analise.statusMargem})`
                    : `${analise.totalConsignadosAtivos} contrato(s) ativo(s)`}
                </div>
              </div>

              <div className="metrica-box">
                <div className="metrica-rotulo">Salário Líquido (Conta Caixa)</div>
                <div className="metrica-valor" style={{ color: 'var(--pine)' }}>
                  {formatarMoeda(analise.liquidoTotal)}
                </div>
                <div className="metrica-pct">
                  {analise.brutoTotal > 0
                    ? `${analise.percentualLiquidoSobreBruto.toFixed(1)}% do bruto chega na conta${ccAtual?.contaDestinoNome ? ` (${ccAtual.contaDestinoNome})` : ''}`
                    : 'Importe o PDF para creditar'}
                </div>
              </div>
            </div>

            {/* Análise automática do contracheque e estratégia de quitação */}
            {analise.insights.length > 0 && (
              <section className="card" style={{ marginBottom: 18 }}>
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Análise do Contracheque & Estratégia contra Consignados</h2>
                    <div className="card-subtitle">
                      Diagnóstico automático dos seus adicionais, descontos em folha e plano de libertação
                    </div>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
                  {analise.insights.map((ins) => (
                    <div
                      key={ins.id}
                      className={`banner ${
                        ins.tipo === 'critico'
                          ? 'erro'
                          : ins.tipo === 'atencao'
                            ? 'alerta'
                            : ins.tipo === 'positivo'
                              ? 'sucesso'
                              : ''
                      }`}
                      style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
                    >
                      <strong style={{ fontSize: 13.5 }}>{ins.titulo}</strong>
                      <span style={{ fontSize: 12.5, opacity: 0.92 }}>{ins.detalhe}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Painel principal de Consignados: quanto falta pagar de cada um */}
            <section className="card" style={{ marginBottom: 18 }}>
              <div className="card-header">
                <div>
                  <h2 className="card-title">Meus Consignados — Quanto falta para quitar cada um</h2>
                  <div className="card-subtitle">
                    Acompanhe o saldo das parcelas restantes, previsão de término e economia na quitação antecipada
                  </div>
                </div>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => abrirModalConsignado()}>
                  <IconPlus size={13} /> Cadastrar consignado
                </button>
              </div>

              {consignadosAtivos.length > 0 && (
                <div
                  className="banner"
                  style={{
                    marginBottom: 14,
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                  }}
                >
                  <span>
                    Soma restante nas parcelas:{' '}
                    <strong className="num">{formatarMoeda(analise.totalFaltaPagarParcelas)}</strong>
                  </span>
                  <span>
                    Estimativa p/ quitar hoje:{' '}
                    <strong className="num">{formatarMoeda(analise.totalQuitacaoAntecipada)}</strong>
                  </span>
                  <span>
                    Economia estimada de juros:{' '}
                    <strong className="num" style={{ color: 'var(--pine)' }}>
                      {formatarMoeda(analise.economiaPotencialQuitacao)}
                    </strong>
                  </span>
                  <span>
                    Salário mensal destravado ao quitar todos:{' '}
                    <strong className="num" style={{ color: 'var(--pine)' }}>
                      +{formatarMoeda(analise.somaParcelasConsignadosAtivos)}/mês
                    </strong>
                  </span>
                </div>
              )}

              {consignadosAtivos.length === 0 ? (
                <div style={{ color: 'var(--muted)', fontSize: 13.5, padding: '8px 0' }}>
                  Nenhum consignado ativo cadastrado ainda. Ao importar seu Olerite em PDF, os consignados são identificados e criados aqui automaticamente — ou clique em <strong>Cadastrar consignado</strong>.
                </div>
              ) : (
                <div className="lanc-lista">
                  {consignadosAtivos.map((c) => {
                    const pctPago =
                      c.totalParcelas > 0
                        ? Math.min(100, Math.round((c.parcelaAtual / c.totalParcelas) * 100))
                        : 0;
                    return (
                      <div
                        key={c.id}
                        style={{
                          padding: '14px 16px',
                          borderRadius: 12,
                          border: '1px solid var(--line)',
                          background: 'var(--surface-2)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: 15 }}>{c.nome}</strong>
                              {c.instituicao && <span className="tag">{c.instituicao}</span>}
                              {c.codigoRubrica && <span className="tag">Rubrica {c.codigoRubrica}</span>}
                              <span className="tag parcela">
                                Pagas {c.parcelaAtual}/{c.totalParcelas} ({pctPago}%)
                              </span>
                              <span className="tag superfluo">
                                Faltam {c.parcelasRestantes} parcelas
                              </span>
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 3 }}>
                              Parcela mensal: <strong className="num">{formatarMoeda(c.valorParcela)}</strong>
                              {' · '}Juros ref.: <strong>{(c.jurosMensalBps / 100).toFixed(2)}% a.m.</strong>
                              {c.mesTerminoPrevisto && (
                                <>
                                  {' · '}Última parcela prevista:{' '}
                                  <strong>{formatarMesCurtoBR(c.mesTerminoPrevisto)}</strong>
                                </>
                              )}
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <div style={{ textAlign: 'right', marginRight: 6 }}>
                              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                                Falta pagar nas parcelas
                              </div>
                              <div className="num" style={{ fontWeight: 800, fontSize: 16, color: 'var(--coral)' }}>
                                {formatarMoeda(c.totalRestanteParcelas)}
                              </div>
                              <div style={{ fontSize: 11.5, color: 'var(--pine)' }}>
                                Quitação hoje ~{formatarMoeda(c.saldoQuitacaoEstimado)} (poupa{' '}
                                {formatarMoeda(c.economiaQuitacaoEstimada)})
                              </div>
                            </div>

                            <button
                              type="button"
                              className="btn btn-sm btn-pine"
                              onClick={() => abrirQuitarConsignado(c)}
                            >
                              Quitar / Amortizar
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => abrirModalConsignado(c)}
                              title="Editar contrato / informar juros ou saldo p/ quitação"
                            >
                              <IconEdit size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => excluirConsignado(c)}
                              title="Excluir consignado"
                            >
                              <IconTrash size={15} />
                            </button>
                          </div>
                        </div>

                        {/* Barra de progresso das parcelas pagas */}
                        <div
                          style={{
                            height: 8,
                            borderRadius: 999,
                            background: 'var(--line)',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${pctPago}%`,
                              height: '100%',
                              background: 'var(--pine)',
                              borderRadius: 999,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {consignadosQuitados.length > 0 && (
                <div style={{ marginTop: 14, fontSize: 12.5, color: 'var(--muted)' }}>
                  <strong>Contratos já quitados ({consignadosQuitados.length}):</strong>{' '}
                  {consignadosQuitados.map((q) => q.nome).join(' · ')}
                </div>
              )}
            </section>

            {/* Raio-X detalhado das rubricas do Contracheque do mês selecionado */}
            {ccAtual && (
              <div className="grid-2" style={{ marginBottom: 18 }}>
                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Adicionais & Proventos ({formatarMesCurtoBR(mesReferencia)})</h2>
                      <div className="card-subtitle">
                        Crédito em {formatarDataBR(ccAtual.dataRecebimento)}
                        {ccAtual.orgaoEmpregador ? ` · ${ccAtual.orgaoEmpregador}` : ''}
                      </div>
                    </div>
                    <strong className="num" style={{ color: 'var(--pine)' }}>
                      +{formatarMoeda(ccAtual.brutoTotal)}
                    </strong>
                  </div>

                  <div className="lanc-lista">
                    {ccAtual.itens
                      .filter((i) => i.natureza === 'provento')
                      .map((item) => (
                        <div
                          key={item.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            padding: '8px 10px',
                            borderRadius: 8,
                            background: 'var(--surface-2)',
                          }}
                        >
                          <div>
                            <span style={{ fontWeight: 600 }}>{item.descricao}</span>
                            {ehAdicionalVariavel(item.descricao) && (
                              <span className="tag ajustavel" style={{ marginLeft: 8 }}>
                                Adicional variável
                              </span>
                            )}
                          </div>
                          <strong className="num" style={{ color: 'var(--pine)' }}>
                            +{formatarMoeda(item.valor)}
                          </strong>
                        </div>
                      ))}
                  </div>
                </section>

                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Descontos Separados ({formatarMesCurtoBR(mesReferencia)})</h2>
                      <div className="card-subtitle">
                        Impostos obrigatórios, consignados em folha e demais descontos
                      </div>
                    </div>
                    <strong className="num" style={{ color: 'var(--coral)' }}>
                      −{formatarMoeda(ccAtual.descontosTotal)}
                    </strong>
                  </div>

                  <div className="lanc-lista">
                    {ccAtual.itens
                      .filter((i) => i.natureza !== 'provento')
                      .map((item) => (
                        <div
                          key={item.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            padding: '8px 10px',
                            borderRadius: 8,
                            background: 'var(--surface-2)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 600 }}>{item.descricao}</span>
                            <span
                              className={`tag ${
                                item.natureza === 'consignado'
                                  ? 'superfluo'
                                  : item.natureza === 'desconto_oficial'
                                    ? 'essencial'
                                    : 'ajustavel'
                              }`}
                            >
                              {item.natureza === 'consignado'
                                ? item.parcelaAtual && item.totalParcelas
                                  ? `Consignado ${item.parcelaAtual}/${item.totalParcelas}`
                                  : 'Consignado'
                                : item.natureza === 'desconto_oficial'
                                  ? 'Oficial'
                                  : 'Outro'}
                            </span>
                          </div>
                          <strong className="num" style={{ color: 'var(--coral)' }}>
                            −{formatarMoeda(item.valor)}
                          </strong>
                        </div>
                      ))}
                  </div>
                </section>
              </div>
            )}

            {/* Histórico de contracheques importados */}
            {painel && painel.historico.length > 0 && (
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Histórico de Contracheques</h2>
                    <div className="card-subtitle">Evolução mensal do bruto, consignados e líquido</div>
                  </div>
                </div>
                <div className="lanc-lista">
                  {painel.historico.map((h) => (
                    <div
                      key={h.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '9px 12px',
                        borderRadius: 9,
                        border: '1px solid var(--line)',
                        background:
                          h.competencia === mesReferencia ? 'var(--pine-soft)' : 'var(--surface-2)',
                        flexWrap: 'wrap',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onMudarMes(h.competencia)}
                        >
                          {formatarMesCurtoBR(h.competencia)}
                        </button>
                        <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                          {h.contaDestinoNome ? `Creditado em ${h.contaDestinoNome}` : 'Sem conta vinculada'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 16, alignItems: 'center', fontSize: 13 }}>
                        <span>
                          Bruto: <strong className="num">{formatarMoeda(h.brutoTotal)}</strong>
                        </span>
                        <span>
                          Consignados:{' '}
                          <strong className="num" style={{ color: 'var(--coral)' }}>
                            −{formatarMoeda(h.consignadosTotal)}
                          </strong>
                        </span>
                        <span>
                          Líquido:{' '}
                          <strong className="num" style={{ color: 'var(--pine)' }}>
                            {formatarMoeda(h.liquidoTotal)}
                          </strong>
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `Excluir o contracheque de ${formatarMesCurtoBR(h.competencia)} (e o lançamento líquido vinculado)?`
                              )
                            ) {
                              return;
                            }
                            try {
                              await api.excluirContracheque(h.id);
                              await carregar();
                              onAtualizado('Contracheque excluído.');
                            } catch (err) {
                              onErro(err instanceof Error ? err.message : 'Erro ao excluir.');
                            }
                          }}
                          title="Excluir contracheque"
                        >
                          <IconTrash size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )
      )}

      {/* Modal Criar / Editar Consignado */}
      {modalConsignado.aberto && (
        <div className="modal-backdrop" onClick={() => setModalConsignado({ aberto: false })}>
          <div className="modal-panel" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">
                {modalConsignado.item ? 'Editar Consignado' : 'Novo Consignado'}
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setModalConsignado({ aberto: false })}
              >
                <IconClose />
              </button>
            </div>

            <form className="form-grid" onSubmit={salvarModalConsignado}>
              <div className="field">
                <label>Nome / Identificação do contrato</label>
                <input
                  className="input"
                  placeholder="Ex.: Consignado Caixa Contrato 1, BB Renovação..."
                  value={cNome}
                  onChange={(e) => setCNome(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label>Banco / Instituição</label>
                  <input
                    className="input"
                    placeholder="Ex.: Caixa, Banco do Brasil..."
                    value={cInstituicao}
                    onChange={(e) => setCInstituicao(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Código da rubrica (opcional)</label>
                  <input
                    className="input"
                    placeholder="Ex.: 04512"
                    value={cCodigo}
                    onChange={(e) => setCCodigo(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 10 }}>
                <div className="field">
                  <label>Valor da parcela (R$)</label>
                  <input
                    className="input num"
                    placeholder="450,00"
                    value={cParcelaValor}
                    onChange={(e) => setCParcelaValor(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>Parcelas já pagas</label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    className="input num"
                    value={cParcelaAtual}
                    onChange={(e) => setCParcelaAtual(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>Total de parcelas</label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    className="input num"
                    value={cTotalParcelas}
                    onChange={(e) => setCTotalParcelas(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label>Taxa de juros (% ao mês)</label>
                  <input
                    className="input num"
                    placeholder="1,75"
                    value={cJurosPct}
                    onChange={(e) => setCJurosPct(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Saldo p/ quitação hoje (opcional)</label>
                  <input
                    className="input num"
                    placeholder="Calculado automático se vazio"
                    value={cSaldoManual}
                    onChange={(e) => setCSaldoManual(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setModalConsignado({ aberto: false })}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  Salvar consignado
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Quitar ou Amortizar Consignado */}
      {modalQuitar && (
        <div className="modal-backdrop" onClick={() => setModalQuitar(null)}>
          <div className="modal-panel" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Quitar / Amortizar — {modalQuitar.nome}</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setModalQuitar(null)}
              >
                <IconClose />
              </button>
            </div>

            <form className="form-grid" onSubmit={confirmarQuitacaoConsignado}>
              <div className="pills">
                <button
                  type="button"
                  className={`pill ${qModo === 'quitar_total' ? 'ativo' : ''}`}
                  onClick={() => setQModo('quitar_total')}
                >
                  Quitar contrato inteiro
                </button>
                <button
                  type="button"
                  className={`pill ${qModo === 'amortizar_parcelas' ? 'ativo' : ''}`}
                  onClick={() => setQModo('amortizar_parcelas')}
                >
                  Amortizar parcelas do final
                </button>
              </div>

              {qModo === 'amortizar_parcelas' && (
                <div className="field">
                  <label>Quantas parcelas você abateu do final? (faltam {modalQuitar.parcelasRestantes})</label>
                  <input
                    type="number"
                    min={1}
                    max={modalQuitar.parcelasRestantes}
                    className="input num"
                    value={qParcelasAbatidas}
                    onChange={(e) => setQParcelasAbatidas(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="field">
                <label>Valor efetivamente pago no boleto de quitação/amortização (R$)</label>
                <input
                  className="input num"
                  value={qValorPago}
                  onChange={(e) => setQValorPago(e.target.value)}
                />
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={qDebitarConta}
                  onChange={(e) => setQDebitarConta(e.target.checked)}
                />
                Debitar este pagamento do saldo da minha conta bancária
              </label>

              {qDebitarConta && (
                <div className="field">
                  <label>Conta de onde saiu o pagamento</label>
                  <select
                    className="select"
                    value={qContaDebitoId}
                    onChange={(e) => setQContaDebitoId(e.target.value)}
                  >
                    {contas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalQuitar(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-pine">
                  Confirmar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ProjecaoMesFuturo } from '@/compartilhado/tipos';
import type {
  DiagnosticoConsultorMaterializado,
  MensagemChatConsultor,
  PainelConsultorData,
  PlanoAlocacaoMaterializado,
} from '@/compartilhado/tiposConsultor';
import { formatarDataBR, formatarMesAnoBR, formatarMesCurtoBR } from '@/dominio/datas';
import { formatarMoeda, formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import { IconCheck, IconSparkles } from '@/renderer/componentes/Icones';
import { MoedaAnimada } from '@/renderer/componentes/AnimacoesVisuais';
import { SeletorMes } from '@/renderer/componentes/SeletorMes';

interface ConsultorPageProps {
  mesReferencia: string;
  onMudarMes: (mes: string) => void;
  versaoRefresh: number;
  onIrConfig: () => void;
  onAtualizado: (msg: string) => void;
  onErro: (msg: string) => void;
}

export function ConsultorPage({
  mesReferencia,
  onMudarMes,
  versaoRefresh,
  onIrConfig,
  onAtualizado,
  onErro,
}: ConsultorPageProps) {
  const [aba, setAba] = useState<'projecao' | 'diagnostico' | 'alocacao' | 'chat'>('projecao');
  const [painel, setPainel] = useState<PainelConsultorData | null>(null);
  const [projecoes, setProjecoes] = useState<ProjecaoMesFuturo[]>([]);
  const [mesProjecaoSelecionado, setMesProjecaoSelecionado] = useState<string>(mesReferencia);

  // Estado Diagnóstico & Cortes Interativos
  const [diagnosticoAtivo, setDiagnosticoAtivo] =
    useState<DiagnosticoConsultorMaterializado | null>(null);
  const [cortesMarcados, setCortesMarcados] = useState<Set<string>>(new Set());
  const [assinaturasNaoUsadas, setAssinaturasNaoUsadas] = useState<Set<string>>(new Set());
  const [rodandoDiag, setRodandoDiag] = useState(false);

  // Estado Plano de Alocação ("Recebi R$ X — o que pagar agora vs. próximo mês?")
  const [valorRecebidoTexto, setValorRecebidoTexto] = useState('');
  const [obsAlocacao, setObsAlocacao] = useState('');
  const [planoAtivo, setPlanoAtivo] = useState<PlanoAlocacaoMaterializado | null>(null);
  const [rodandoAloc, setRodandoAloc] = useState(false);

  // Estado Chat
  const [mensagens, setMensagens] = useState<MensagemChatConsultor[]>([]);
  const [pergunta, setPergunta] = useState('');
  const [enviandoChat, setEnviandoChat] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [dados, proj6] = await Promise.all([
        api.obterPainelConsultor(mesReferencia),
        api.obterProjecaoSeisMeses(mesReferencia),
      ]);
      setPainel(dados);
      setProjecoes(proj6);
      setMesProjecaoSelecionado((atual) =>
        proj6.some((p) => p.mesReferencia === atual)
          ? atual
          : proj6[0]?.mesReferencia ?? mesReferencia
      );
      setValorRecebidoTexto((prev) =>
        prev || formatarMoedaSemSimbolo(dados.snapshot.saldoDisponivelCaixa || dados.snapshot.termometro.renda)
      );

      // Carrega o diagnóstico e plano mais recentes deste mês (se já existirem no histórico)
      const diagMes = dados.historico.find(
        (h) => h.tipo === 'diagnostico' && h.mesReferencia === mesReferencia && h.diagnostico
      );
      if (diagMes?.diagnostico) {
        setDiagnosticoAtivo(diagMes.diagnostico);
        setCortesMarcados(new Set(diagMes.diagnostico.cortesSugeridos.map((c) => c.id)));
      } else {
        setDiagnosticoAtivo(null);
        setCortesMarcados(new Set());
      }

      const alocMes = dados.historico.find(
        (h) => h.tipo === 'alocacao' && h.mesReferencia === mesReferencia && h.alocacao
      );
      setPlanoAtivo(alocMes?.alocacao ?? null);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao carregar painel do Consultor.');
    }
  }, [mesReferencia, onErro]);

  useEffect(() => {
    void carregar();
  }, [carregar, versaoRefresh]);

  // Simulação interativa de cortes + assinaturas marcadas "Não uso"
  const simulacaoCortes = useMemo(() => {
    if (!painel) return { totalCortes: 0, novaSobra: 0 };
    const somaCortesIa = (diagnosticoAtivo?.cortesSugeridos ?? [])
      .filter((c) => cortesMarcados.has(c.id))
      .reduce((acc, c) => acc + c.valorCorteCentavos, 0);

    const somaAssinaturas = painel.snapshot.assinaturas
      .filter((a) => assinaturasNaoUsadas.has(a.id))
      .reduce((acc, a) => acc + a.valorMensal, 0);

    const totalCortes = somaCortesIa + somaAssinaturas;
    return {
      totalCortes,
      novaSobra: painel.snapshot.termometro.sobra + totalCortes,
    };
  }, [painel, diagnosticoAtivo, cortesMarcados, assinaturasNaoUsadas]);

  async function rodarDiagnostico() {
    setRodandoDiag(true);
    try {
      const res = await api.executarDiagnosticoIa(mesReferencia);
      setDiagnosticoAtivo(res);
      setCortesMarcados(new Set(res.cortesSugeridos.map((c) => c.id)));
      onAtualizado(`Diagnóstico concluído (custo Gemini: US$ ${(res.custoUsdCents / 100).toFixed(4)}).`);
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao executar análise.');
    } finally {
      setRodandoDiag(false);
    }
  }

  async function aplicarCortesSelecionados() {
    if (!diagnosticoAtivo) return;
    const selecionados = diagnosticoAtivo.cortesSugeridos
      .filter((c) => cortesMarcados.has(c.id))
      .map((c) => ({
        categoriaId: c.categoriaId,
        novoLimiteCentavos: c.novoLimiteCentavos,
      }));

    if (selecionados.length === 0) {
      onErro('Marque pelo menos um corte para aplicar como limite.');
      return;
    }

    try {
      const res = await api.aplicarCortesComoLimites(selecionados);
      onAtualizado(`${res.atualizados} limite(s) mensal(is) salvo(s) nas categorias.`);
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao aplicar limites.');
    }
  }

  async function rodarPlanoAlocacao(e: React.FormEvent) {
    e.preventDefault();
    const valor = parsearCentavos(valorRecebidoTexto);
    if (!valor || valor <= 0) {
      onErro('Informe o valor recebido/disponível maior que zero.');
      return;
    }

    setRodandoAloc(true);
    try {
      const res = await api.executarPlanoAlocacaoIa({
        mesReferencia,
        valorRecebidoCentavos: valor,
        observacao: obsAlocacao.trim() || undefined,
      });
      setPlanoAtivo(res);
      onAtualizado(`Plano de pagamento montado (custo Gemini: US$ ${(res.custoUsdCents / 100).toFixed(4)}).`);
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao montar plano de alocação.');
    } finally {
      setRodandoAloc(false);
    }
  }

  async function enviarChat(e: React.FormEvent) {
    e.preventDefault();
    const txt = pergunta.trim();
    if (!txt) return;

    const msgUser: MensagemChatConsultor = {
      papel: 'usuario',
      texto: txt,
      criadoEm: new Date().toISOString(),
    };
    const novoHist = [...mensagens, msgUser];
    setMensagens(novoHist);
    setPergunta('');
    setEnviandoChat(true);

    try {
      const resp = await api.conversarComConsultor({
        mesReferencia,
        historico: mensagens,
        pergunta: txt,
      });
      setMensagens([...novoHist, resp]);
      await carregar();
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro na conversa com o Consultor.');
    } finally {
      setEnviandoChat(false);
    }
  }

  if (!painel) {
    return <div className="card">Carregando dados do Consultor...</div>;
  }

  const { snapshot } = painel;

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Consultor de IA</h1>
          <div className="page-subtitle">
            Google Gemini (Pay-as-you-go) · Tom rígido · 100% da matemática validada no código
          </div>
        </div>
        <div className="header-actions">
          <span className="tag">
            Consumo IA mês: US$ {(painel.gastoIaMesUsdCents / 100).toFixed(4)} / US${' '}
            {(painel.limiteIaUsdCents / 100).toFixed(2)}
          </span>
          <SeletorMes mesReferencia={mesReferencia} onMudarMes={onMudarMes} />
        </div>
      </header>

      {!painel.chaveGeminiConfigurada && (
        <div className="banner alerta">
          <span>
            <strong>Chave Google Gemini (Pay-as-you-go) não configurada.</strong> Os alertas abaixo e o simulador já funcionam offline; configure sua chave para rodar análises e planos de pagamento com IA.
          </span>
          <button type="button" className="btn btn-sm btn-primary" onClick={onIrConfig}>
            Configurar Gemini
          </button>
        </div>
      )}

      {painel.lembreteMesFechado && (
        <div className="banner sucesso">
          <span>{painel.lembreteMesFechado}</span>
        </div>
      )}

      <div className="pills" role="tablist">
        <button
          type="button"
          className={`pill ${aba === 'projecao' ? 'ativo' : ''}`}
          onClick={() => setAba('projecao')}
        >
          Projeção 6 Meses (Automática · Grátis)
        </button>
        <button
          type="button"
          className={`pill ${aba === 'diagnostico' ? 'ativo' : ''}`}
          onClick={() => setAba('diagnostico')}
        >
          Diagnóstico e cortes (IA)
        </button>
        <button
          type="button"
          className={`pill ${aba === 'alocacao' ? 'ativo' : ''}`}
          onClick={() => setAba('alocacao')}
        >
          Recebi dinheiro (O que pagar?)
        </button>
        <button
          type="button"
          className={`pill ${aba === 'chat' ? 'ativo' : ''}`}
          onClick={() => setAba('chat')}
        >
          Conversar e histórico ({painel.historico.length})
        </button>
      </div>

      {aba === 'projecao' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">
                  Projeção inteligente dos próximos 6 meses (Custo zero · Offline)
                </h2>
                <div className="card-subtitle">
                  Calcula automaticamente seu salário líquido esperado, contas fixas/previstas, faturas futuras de cartão, dívidas e alívio de consignados. Escolha cada mês abaixo:
                </div>
              </div>
              <span className="tag essencial">US$ 0,00 · Sem gastar tokens</span>
            </div>

            {projecoes.length > 0 && (() => {
              const maxBar = Math.max(
                100,
                ...projecoes.map((p) => Math.max(p.entradasPrevistas, p.saidasTotais))
              );
              return (
                <svg
                  key={`proj-bars-${mesReferencia}`}
                  viewBox="0 0 720 150"
                  style={{ width: '100%', height: 150, display: 'block' }}
                  role="img"
                  aria-label="Gráfico animado de barras dos próximos 6 meses"
                >
                  {projecoes.map((p, idx) => {
                    const xBase = 28 + idx * 114;
                    const hEnt = Math.max(6, Math.round((p.entradasPrevistas / maxBar) * 108));
                    const hSai = Math.max(6, Math.round((p.saidasTotais / maxBar) * 108));
                    const sel = p.mesReferencia === mesProjecaoSelecionado;
                    return (
                      <g
                        key={p.mesReferencia}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setMesProjecaoSelecionado(p.mesReferencia)}
                      >
                        <rect
                          x={xBase - 8}
                          y={8}
                          width={84}
                          height={134}
                          rx={12}
                          fill={sel ? 'var(--surface-2)' : 'transparent'}
                        />
                        <rect
                          className="anim-bar-v"
                          style={{ animationDelay: `${idx * 55}ms` }}
                          x={xBase + 6}
                          y={120 - hEnt}
                          width={24}
                          height={hEnt}
                          rx={7}
                          fill={sel ? 'var(--accent)' : 'var(--pine)'}
                          opacity={sel ? 1 : 0.72}
                        />
                        <rect
                          className="anim-bar-v"
                          style={{ animationDelay: `${idx * 55 + 30}ms` }}
                          x={xBase + 36}
                          y={120 - hSai}
                          width={24}
                          height={hSai}
                          rx={7}
                          fill="var(--coral)"
                          opacity={sel ? 0.95 : 0.68}
                        />
                        {sel && (
                          <circle
                            cx={xBase + 18}
                            cy={Math.max(18, 120 - hEnt + 10)}
                            r={4}
                            fill="#ffffff"
                          />
                        )}
                        <text
                          x={xBase + 33}
                          y={138}
                          textAnchor="middle"
                          fill={sel ? 'var(--ink)' : 'var(--muted)'}
                          fontSize="12"
                          fontWeight={sel ? 800 : 500}
                        >
                          {formatarMesCurtoBR(p.mesReferencia)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              );
            })()}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
                gap: 10,
              }}
            >
              {projecoes.map((p) => {
                const ativo = p.mesReferencia === mesProjecaoSelecionado;
                const corStatus =
                  p.statusMes === 'sobra'
                    ? 'var(--pine)'
                    : p.statusMes === 'apertado'
                      ? 'var(--amber)'
                      : 'var(--coral)';
                return (
                  <button
                    key={p.mesReferencia}
                    type="button"
                    className="metrica-box"
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      border: ativo ? '2px solid var(--pine)' : '1px solid var(--line)',
                      background: ativo ? 'var(--surface-2)' : 'var(--surface)',
                    }}
                    onClick={() => setMesProjecaoSelecionado(p.mesReferencia)}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 4,
                      }}
                    >
                      <strong style={{ fontSize: 13 }}>
                        {formatarMesCurtoBR(p.mesReferencia).toUpperCase()}
                      </strong>
                      <span
                        className={`tag ${
                          p.statusMes === 'sobra'
                            ? 'essencial'
                            : p.statusMes === 'apertado'
                              ? 'ajustavel'
                              : 'superfluo'
                        }`}
                        style={{ fontSize: 10 }}
                      >
                        {p.statusMes === 'sobra'
                          ? 'Sobra'
                          : p.statusMes === 'apertado'
                            ? 'Apertado'
                            : 'Falta'}
                      </span>
                    </div>
                    <div
                      className="num"
                      style={{ fontWeight: 800, fontSize: 14.5, color: corStatus }}
                    >
                      {p.saldoProjetadoMes >= 0 ? '+' : ''}
                      {formatarMoeda(p.saldoProjetadoMes)}
                    </div>
                    <div className="metrica-pct">
                      Caixa: {formatarMoeda(p.saldoAcumuladoCaixa)}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {(() => {
            const proj =
              projecoes.find((p) => p.mesReferencia === mesProjecaoSelecionado) ??
              projecoes[0];
            if (!proj) return null;

            const classeBanner =
              proj.statusMes === 'sobra'
                ? 'sucesso'
                : proj.statusMes === 'apertado'
                  ? 'alerta'
                  : 'erro';

            return (
              <>
                <div className={`banner ${classeBanner}`} style={{ fontSize: 14 }}>
                  <div>
                    <strong>Análise de {formatarMesAnoBR(proj.mesReferencia)}:</strong>{' '}
                    {proj.resumoTexto}
                  </div>
                </div>

                <div className="termometro-metricas">
                  <div className="metrica-box">
                    <div className="metrica-rotulo">Entradas Esperadas</div>
                    <div className="metrica-valor" style={{ color: 'var(--pine)' }}>
                      <MoedaAnimada centavos={proj.entradasPrevistas} />
                    </div>
                    <div className="metrica-pct">
                      {proj.detalheEntradas.length} fonte(s) mapeada(s)
                    </div>
                  </div>
                  <div className="metrica-box">
                    <div className="metrica-rotulo">Saídas &amp; Compromissos</div>
                    <div className="metrica-valor" style={{ color: 'var(--coral)' }}>
                      <MoedaAnimada centavos={proj.saidasTotais} />
                    </div>
                    <div className="metrica-pct">Fixas + faturas + dívidas</div>
                  </div>
                  <div className="metrica-box">
                    <div className="metrica-rotulo">Resultado do Mês</div>
                    <div
                      className="metrica-valor"
                      style={{
                        color: proj.saldoProjetadoMes < 0 ? 'var(--coral)' : 'var(--pine)',
                      }}
                    >
                      <MoedaAnimada
                        centavos={proj.saldoProjetadoMes}
                        prefixo={proj.saldoProjetadoMes > 0 ? '+' : ''}
                      />
                    </div>
                    <div className="metrica-pct">
                      {proj.saldoProjetadoMes >= 0 ? 'Vai sobrar no mês' : 'Déficit previsto no mês'}
                    </div>
                  </div>
                  <div className="metrica-box">
                    <div className="metrica-rotulo">Caixa Projetado no Fim do Mês</div>
                    <div
                      className="metrica-valor"
                      style={{
                        color: proj.saldoAcumuladoCaixa < 0 ? 'var(--coral)' : 'var(--pine)',
                      }}
                    >
                      <MoedaAnimada centavos={proj.saldoAcumuladoCaixa} />
                    </div>
                    <div className="metrica-pct">Somando saldo atual + fluxo</div>
                  </div>
                </div>

                <div className="grid-inicio">
                  <section className="card">
                    <div className="card-header">
                      <div>
                        <h3 className="card-title">
                          Quais contas priorizar em {formatarMesAnoBR(proj.mesReferencia)}
                        </h3>
                        <div className="card-subtitle">
                          Ordenadas por risco de juros, essencialidade e data de vencimento
                        </div>
                      </div>
                    </div>

                    {proj.prioridades.length === 0 ? (
                      <div className="empty-state" style={{ padding: 22 }}>
                        Nenhum compromisso em aberto ou previsto para este mês até o momento.
                      </div>
                    ) : (
                      <div className="lanc-lista">
                        {proj.prioridades.map((item, idx) => (
                          <div key={item.id} className="conta-item">
                            <div
                              className="lanc-cat-dot"
                              style={{
                                background:
                                  item.prioridade === 'alta'
                                    ? 'var(--coral)'
                                    : item.prioridade === 'media'
                                      ? 'var(--amber)'
                                      : '#6B7680',
                              }}
                            >
                              {idx + 1}
                            </div>
                            <div className="conta-info">
                              <div className="lanc-desc-linha">
                                <span className="conta-nome">{item.descricao}</span>
                                <span
                                  className={`tag ${
                                    item.prioridade === 'alta'
                                      ? 'superfluo'
                                      : item.prioridade === 'media'
                                        ? 'ajustavel'
                                        : ''
                                  }`}
                                >
                                  Prioridade {item.prioridade}
                                </span>
                              </div>
                              <div className="conta-meta">
                                {item.vencimento
                                  ? `Vencimento: ${formatarDataBR(item.vencimento)} · `
                                  : ''}
                                {item.motivoPrioridade}
                              </div>
                            </div>
                            <div className="conta-saldo">{formatarMoeda(item.valor)}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <section className="card">
                      <div className="card-header">
                        <div>
                          <h3 className="card-title">Valores a receber considerados</h3>
                          <div className="card-subtitle">
                            Inclui lançamentos previstos e repetição automática do líquido
                          </div>
                        </div>
                      </div>

                      {proj.detalheEntradas.length === 0 ? (
                        <div className="empty-state" style={{ padding: 18 }}>
                          Nenhuma receita prevista ou salário de referência cadastrado.
                        </div>
                      ) : (
                        <div className="lanc-lista">
                          {proj.detalheEntradas.map((ent, idx) => (
                            <div key={idx} className="conta-item" style={{ padding: '10px 12px' }}>
                              <div className="conta-info">
                                <div className="conta-nome">{ent.descricao}</div>
                                <div className="conta-meta">
                                  {ent.origem === 'salario_projetado'
                                    ? 'Projeção automática baseada no Contracheque / Renda'
                                    : ent.origem === 'recorrencia'
                                      ? 'Receita recorrente ativa'
                                      : 'Receita lançada no sistema'}
                                </div>
                              </div>
                              <div className="conta-saldo" style={{ color: 'var(--pine)' }}>
                                +{formatarMoeda(ent.valor)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="card">
                      <div className="card-header">
                        <h3 className="card-title">Resumo das saídas do mês</h3>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div className="conta-item" style={{ padding: '10px 12px' }}>
                          <div className="conta-info">
                            <div className="conta-nome">Contas fixas e despesas em conta</div>
                          </div>
                          <div className="conta-saldo">{formatarMoeda(proj.fixasPrevistas)}</div>
                        </div>
                        <div className="conta-item" style={{ padding: '10px 12px' }}>
                          <div className="conta-info">
                            <div className="conta-nome">Faturas de cartão projetadas</div>
                          </div>
                          <div className="conta-saldo">{formatarMoeda(proj.faturasProjetadas)}</div>
                        </div>
                        <div className="conta-item" style={{ padding: '10px 12px' }}>
                          <div className="conta-info">
                            <div className="conta-nome">Parcelas mínimas de dívidas manuais</div>
                          </div>
                          <div className="conta-saldo">
                            {formatarMoeda(proj.dividasConsignadosMes)}
                          </div>
                        </div>
                      </div>
                    </section>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {aba === 'diagnostico' && (
        <>
          <div className="grid-inicio">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="card-header" style={{ marginBottom: 0 }}>
                  <div>
                    <h2 className="card-title">Diagnóstico rígido do mês</h2>
                    <div className="card-subtitle">
                      A IA só roda quando você clicar no botão abaixo · Nunca em segundo plano
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-lime"
                    disabled={rodandoDiag || !painel.chaveGeminiConfigurada}
                    onClick={rodarDiagnostico}
                  >
                    <IconSparkles size={15} />
                    {rodandoDiag ? 'Analisando...' : 'Analisar mês com Gemini'}
                  </button>
                </div>

                {diagnosticoAtivo ? (
                  <>
                    <div className={`banner ${snapshot.termometro.noVermelho ? 'erro' : 'sucesso'}`}>
                      <div>
                        <strong>{diagnosticoAtivo.vereditoCurto}</strong>
                        <div style={{ fontSize: 12, marginTop: 2, opacity: 0.85 }}>
                          Modelo {diagnosticoAtivo.modelo} · Custo: US${' '}
                          {(diagnosticoAtivo.custoUsdCents / 100).toFixed(4)}
                        </div>
                      </div>
                    </div>

                    <p style={{ margin: 0, whiteSpace: 'pre-line', lineHeight: 1.6 }}>
                      {diagnosticoAtivo.diagnosticoDetalhado}
                    </p>

                    {diagnosticoAtivo.acoesImediatas.length > 0 && (
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>
                          Ações imediatas
                        </div>
                        <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {diagnosticoAtivo.acoesImediatas.map((a, idx) => (
                            <li key={idx}>{a}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="empty-state">
                    <h3>Nenhuma análise do Gemini salva para este mês</h3>
                    <p style={{ margin: 0 }}>
                      Clique em <strong>Analisar mês com Gemini</strong> para receber o diagnóstico direto, cortes com valores exatos e a ordem de quitação das dívidas.
                    </p>
                  </div>
                )}
              </section>

              {diagnosticoAtivo && diagnosticoAtivo.cortesSugeridos.length > 0 && (
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="card-header" style={{ marginBottom: 0 }}>
                    <div>
                      <h2 className="card-title">Cortes sugeridos (simulador interativo)</h2>
                      <div className="card-subtitle">
                        Marque os cortes que você topa fazer e veja a nova sobra do mês em tempo real
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-pine"
                      onClick={aplicarCortesSelecionados}
                    >
                      <IconCheck size={14} /> Aplicar como limites
                    </button>
                  </div>

                  <div className="lanc-lista">
                    {diagnosticoAtivo.cortesSugeridos.map((c) => {
                      const marcado = cortesMarcados.has(c.id);
                      return (
                        <label
                          key={c.id}
                          className="conta-item"
                          style={{ cursor: 'pointer', alignItems: 'flex-start' }}
                        >
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={(e) => {
                              const next = new Set(cortesMarcados);
                              if (e.target.checked) next.add(c.id);
                              else next.delete(c.id);
                              setCortesMarcados(next);
                            }}
                          />
                          <div className="conta-info">
                            <div className="lanc-desc-linha">
                              <span className="conta-nome">{c.categoriaNome}</span>
                              <span className="tag superfluo">−{c.percentualReducao}%</span>
                              <span className="tag">
                                Novo limite: {formatarMoeda(c.novoLimiteCentavos)}
                              </span>
                            </div>
                            <div className="conta-meta">{c.motivo}</div>
                          </div>
                          <div className="conta-saldo" style={{ color: 'var(--pine)' }}>
                            +{formatarMoeda(c.valorCorteCentavos)}
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <div
                    className={`banner ${simulacaoCortes.novaSobra < 0 ? 'alerta' : 'sucesso'}`}
                  >
                    <span>
                      Sobra atual: <strong>{formatarMoeda(snapshot.termometro.sobra)}</strong> ·
                      Cortes marcados:{' '}
                      <strong>+{formatarMoeda(simulacaoCortes.totalCortes)}</strong>
                    </span>
                    <strong className="num" style={{ fontSize: 16 }}>
                      Nova sobra: {formatarMoeda(simulacaoCortes.novaSobra)}
                    </strong>
                  </div>
                </section>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Alertas automáticos do mês</h2>
                    <div className="card-subtitle">Calculados localmente pelo DelogoFin (custo zero)</div>
                  </div>
                </div>
                {snapshot.alertas.length === 0 ? (
                  <div className="banner sucesso">Nenhum alerta crítico detectado neste mês.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {snapshot.alertas.map((a) => (
                      <div
                        key={a.id}
                        className={`banner ${a.severidade === 'critico' ? 'erro' : 'alerta'}`}
                        style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 3 }}
                      >
                        <strong>{a.titulo}</strong>
                        <span style={{ fontSize: 12.5 }}>{a.detalhe}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Auditoria de assinaturas</h2>
                    <div className="card-subtitle">
                      Você usou isso no último mês? Marque &ldquo;Não uso&rdquo; para somar ao corte
                    </div>
                  </div>
                </div>
                {snapshot.assinaturas.length === 0 ? (
                  <div className="empty-state" style={{ padding: 20 }}>
                    Nenhuma assinatura recorrente detectada neste mês.
                  </div>
                ) : (
                  <div className="lanc-lista">
                    {snapshot.assinaturas.map((a) => {
                      const cortar = assinaturasNaoUsadas.has(a.id);
                      return (
                        <div key={a.id} className="conta-item" style={{ padding: '10px 12px' }}>
                          <div className="conta-info">
                            <div className="conta-nome">{a.descricao}</div>
                            <div className="conta-meta">
                              {formatarMoeda(a.valorMensal)}/mês · {formatarMoeda(a.custoAnual)}/ano
                            </div>
                          </div>
                          <button
                            type="button"
                            className={`btn btn-sm ${cortar ? 'btn-danger' : ''}`}
                            onClick={() => {
                              const next = new Set(assinaturasNaoUsadas);
                              if (cortar) next.delete(a.id);
                              else next.add(a.id);
                              setAssinaturasNaoUsadas(next);
                            }}
                          >
                            {cortar ? 'Marcada p/ cortar' : 'Não uso'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Próximas 3 faturas comprometidas</h2>
                    <div className="card-subtitle">Parcelas já contratadas</div>
                  </div>
                </div>
                <div className="grid-3">
                  {snapshot.proximasFaturas3Meses.map((f) => (
                    <div key={f.mesReferencia} className="metrica-box">
                      <div className="metrica-rotulo">{formatarMesCurtoBR(f.mesReferencia)}</div>
                      <div className="metrica-valor" style={{ fontSize: 15 }}>
                        {formatarMoeda(f.totalCentavos)}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      {aba === 'alocacao' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Recebi dinheiro — o que pagar agora e o que adiar?</h2>
                <div className="card-subtitle">
                  Informe quanto entrou na sua conta agora. O Consultor prioriza essenciais e juros mais caros e mostra exatamente o que deixar para o próximo mês se não couber.
                </div>
              </div>
            </div>

            <form className="form-grid" onSubmit={rodarPlanoAlocacao}>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="aloc-valor">Valor recebido / disponível agora (R$)</label>
                  <input
                    id="aloc-valor"
                    className="input input-valor"
                    placeholder="Ex.: 3.500,00"
                    value={valorRecebidoTexto}
                    onChange={(e) => setValorRecebidoTexto(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="aloc-obs">Contexto adicional (opcional)</label>
                  <input
                    id="aloc-obs"
                    className="input"
                    placeholder="Ex.: Preciso separar R$ 400 para mercado até dia 20"
                    value={obsAlocacao}
                    onChange={(e) => setObsAlocacao(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <span className="conta-meta">
                  Compromissos pendentes detectados neste mês:{' '}
                  <strong>{snapshot.compromissosPendentes.length}</strong> (total{' '}
                  {formatarMoeda(
                    snapshot.compromissosPendentes.reduce((acc, c) => acc + c.valor, 0)
                  )}
                  )
                </span>
                <button
                  type="submit"
                  className="btn btn-lime"
                  disabled={rodandoAloc || !painel.chaveGeminiConfigurada}
                >
                  <IconSparkles size={15} />
                  {rodandoAloc ? 'Montando plano...' : 'Montar plano de pagamento com Gemini'}
                </button>
              </div>
            </form>
          </section>

          {planoAtivo && (
            <>
              <div className="banner sucesso">
                <div>
                  <strong>Estratégia para {formatarMoeda(planoAtivo.valorRecebidoCentavos)}:</strong>{' '}
                  {planoAtivo.resumoEstrategia}
                </div>
              </div>

              {planoAtivo.alertaRisco && (
                <div className="banner erro">{planoAtivo.alertaRisco}</div>
              )}

              <div className="grid-3">
                <div className="metrica-box">
                  <div className="metrica-rotulo">1. Pagar agora</div>
                  <div className="metrica-valor" style={{ color: 'var(--pine)' }}>
                    {formatarMoeda(planoAtivo.totalPagarAgoraCentavos)}
                  </div>
                  <div className="metrica-pct">{planoAtivo.pagarAgora.length} compromisso(s)</div>
                </div>
                <div className="metrica-box">
                  <div className="metrica-rotulo">Sobra em caixa após pagar</div>
                  <div className="metrica-valor">{formatarMoeda(planoAtivo.sobraEmCaixaCentavos)}</div>
                  <div className="metrica-pct">Validado matematicamente</div>
                </div>
                <div className="metrica-box">
                  <div className="metrica-rotulo">3. Deixar p/ próximo mês</div>
                  <div className="metrica-valor" style={{ color: 'var(--amber)' }}>
                    {formatarMoeda(planoAtivo.totalAdiadoCentavos)}
                  </div>
                  <div className="metrica-pct">{planoAtivo.deixarProximoMes.length} item(ns)</div>
                </div>
              </div>

              <div className="grid-2" style={{ alignItems: 'start' }}>
                <section className="card">
                  <div className="card-header">
                    <h3 className="card-title">1. Pagar agora (em ordem)</h3>
                  </div>
                  {planoAtivo.pagarAgora.length === 0 ? (
                    <div className="empty-state">Nenhum pagamento pendente alocado.</div>
                  ) : (
                    <div className="lanc-lista">
                      {planoAtivo.pagarAgora.map((item, idx) => (
                        <div key={item.compromissoId} className="conta-item">
                          <div className="lanc-cat-dot" style={{ background: 'var(--pine)' }}>
                            {idx + 1}
                          </div>
                          <div className="conta-info">
                            <div className="lanc-desc-linha">
                              <span className="conta-nome">{item.titulo}</span>
                              {item.pagamentoParcial && <span className="tag ajustavel">Parcial</span>}
                            </div>
                            <div className="conta-meta">{item.motivo}</div>
                          </div>
                          <div className="conta-saldo">
                            {formatarMoeda(item.valorAlocadoCentavos)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  <section className="card">
                    <div className="card-header">
                      <h3 className="card-title">2. Cortar imediatamente</h3>
                    </div>
                    {planoAtivo.cortarImediatamente.length === 0 ? (
                      <div className="empty-state" style={{ padding: 18 }}>
                        Nenhum corte imediato sugerido.
                      </div>
                    ) : (
                      <div className="lanc-lista">
                        {planoAtivo.cortarImediatamente.map((c) => (
                          <div key={c.id} className="conta-item">
                            <div className="conta-info">
                              <div className="conta-nome">
                                {c.categoriaNome} (−{c.percentualReducao}%)
                              </div>
                              <div className="conta-meta">{c.motivo}</div>
                            </div>
                            <div className="conta-saldo" style={{ color: 'var(--coral)' }}>
                              −{formatarMoeda(c.valorCorteCentavos)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="card">
                    <div className="card-header">
                      <h3 className="card-title">3. Deixar para o próximo mês / renegociar</h3>
                    </div>
                    {planoAtivo.deixarProximoMes.length === 0 ? (
                      <div className="banner sucesso">
                        Todo compromisso pendente do mês cabe no dinheiro recebido!
                      </div>
                    ) : (
                      <div className="lanc-lista">
                        {planoAtivo.deixarProximoMes.map((a) => (
                          <div key={a.compromissoId} className="conta-item">
                            <div className="conta-info">
                              <div className="conta-nome">{a.titulo}</div>
                              <div className="conta-meta">
                                {a.motivo}
                                {a.custoEstimadoAtrasoCentavos > 0 && (
                                  <>
                                    {' '}
                                    · Juros estimados do atraso:{' '}
                                    <strong>{formatarMoeda(a.custoEstimadoAtrasoCentavos)}</strong>
                                  </>
                                )}
                              </div>
                            </div>
                            <div className="conta-saldo">{formatarMoeda(a.valorCentavos)}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {aba === 'chat' && (
        <div className="grid-inicio">
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Conversar com o Consultor</h2>
                <div className="card-subtitle">
                  Baseado exclusivamente nos números reais calculados de {formatarMesCurtoBR(mesReferencia)}
                </div>
              </div>
            </div>

            <div className="chat-box">
              {mensagens.length === 0 ? (
                <div className="empty-state" style={{ border: 'none' }}>
                  <p style={{ margin: 0 }}>
                    Exemplos: &ldquo;Posso parcelar um celular de R$ 1.200 em 6x?&rdquo;, &ldquo;Qual dívida devo atacar primeiro?&rdquo;, &ldquo;Quanto preciso cortar em Delivery para fechar no azul?&rdquo;
                  </p>
                </div>
              ) : (
                mensagens.map((m, idx) => (
                  <div key={idx} className={`chat-msg ${m.papel}`}>
                    <div style={{ whiteSpace: 'pre-line' }}>{m.texto}</div>
                    {m.custoUsdCents !== undefined && (
                      <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>
                        Custo: US$ {(m.custoUsdCents / 100).toFixed(4)}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <form onSubmit={enviarChat} style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                placeholder="Pergunte ao seu consultor financeiro rígido..."
                value={pergunta}
                onChange={(e) => setPergunta(e.target.value)}
                disabled={enviandoChat || !painel.chaveGeminiConfigurada}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={enviandoChat || !painel.chaveGeminiConfigurada}
              >
                {enviandoChat ? 'Pensando...' : 'Enviar'}
              </button>
            </form>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Histórico salvo de análises</h2>
                <div className="card-subtitle">Clique para abrir sem gastar tokens novamente</div>
              </div>
            </div>
            {painel.historico.length === 0 ? (
              <div className="empty-state">Nenhuma análise salva ainda.</div>
            ) : (
              <div className="lanc-lista">
                {painel.historico.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className="conta-item"
                    style={{ textAlign: 'left', width: '100%' }}
                    onClick={() => {
                      if (h.tipo === 'diagnostico' && h.diagnostico) {
                        setDiagnosticoAtivo(h.diagnostico);
                        setCortesMarcados(
                          new Set(h.diagnostico.cortesSugeridos.map((c) => c.id))
                        );
                        setAba('diagnostico');
                      } else if (h.tipo === 'alocacao' && h.alocacao) {
                        setPlanoAtivo(h.alocacao);
                        setAba('alocacao');
                      }
                    }}
                  >
                    <div className="conta-info">
                      <div className="conta-nome">
                        {h.tipo === 'diagnostico' ? 'Diagnóstico mensal' : 'Plano de alocação'} ·{' '}
                        {formatarMesCurtoBR(h.mesReferencia)}
                      </div>
                      <div className="conta-meta">
                        {formatarDataBR(h.criadoEm.slice(0, 10))} · US${' '}
                        {(h.custoUsdCents / 100).toFixed(4)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

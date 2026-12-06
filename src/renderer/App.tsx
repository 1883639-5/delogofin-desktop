import { useCallback, useEffect, useState } from 'react';
import type {
  Categoria,
  FaturaComTotais,
  LancamentoEnriquecido,
  ResumoInicio,
  StatusSyncInfo,
  TemaPreferencia,
} from '@/compartilhado/tipos';
import { mesAtualSaoPaulo } from '@/dominio/datas';
import { api } from '@/renderer/api';
import { Navegacao, type PaginaId } from '@/renderer/componentes/Navegacao';
import {
  ModalConfirmarPrevisto,
  ModalEditarLancamento,
  ModalExcluirLancamento,
  ModalNovoLancamento,
  type ModoNovoLancamento,
} from '@/renderer/componentes/ModalLancamento';
import { ModalPagarFatura } from '@/renderer/componentes/ModaisContas';
import { ModalConflitoSync } from '@/renderer/componentes/ModalConflitoSync';
import { InicioPage } from '@/renderer/paginas/InicioPage';
import { ExtratoPage } from '@/renderer/paginas/ExtratoPage';
import { CalendarioPage } from '@/renderer/paginas/CalendarioPage';
import { ContrachequePage } from '@/renderer/paginas/ContrachequePage';
import { ImportarPage } from '@/renderer/paginas/ImportarPage';
import { ConsultorPage } from '@/renderer/paginas/ConsultorPage';
import { EstatisticasPage } from '@/renderer/paginas/EstatisticasPage';
import { DividasMetasPage } from '@/renderer/paginas/DividasMetasPage';
import { ContasPage } from '@/renderer/paginas/ContasPage';
import { CategoriasPage } from '@/renderer/paginas/CategoriasPage';
import { ConfiguracoesPage } from '@/renderer/paginas/ConfiguracoesPage';
import { AtualizacoesPage } from '@/renderer/paginas/AtualizacoesPage';

function aplicarTemaNoDom(tema: TemaPreferencia) {
  try {
    localStorage.setItem('delogofin:tema', tema);
  } catch {
    // ignore
  }
  const escuro =
    tema === 'escuro' ||
    (tema === 'sistema' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro';
}

export function App() {
  const [pagina, setPagina] = useState<PaginaId>('inicio');
  const [mesReferencia, setMesReferencia] = useState<string>(() => mesAtualSaoPaulo());
  const [resumo, setResumo] = useState<ResumoInicio | null>(null);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [statusSync, setStatusSync] = useState<StatusSyncInfo | null>(null);
  const [versaoRefresh, setVersaoRefresh] = useState(0);

  const [tema, setTema] = useState<TemaPreferencia>(() => {
    try {
      return (localStorage.getItem('delogofin:tema') as TemaPreferencia) || 'sistema';
    } catch {
      return 'sistema';
    }
  });

  // Modais globais
  const [novoLancamentoModo, setNovoLancamentoModo] = useState<ModoNovoLancamento | null>(
    null
  );
  const [lancamentoEditando, setLancamentoEditando] = useState<LancamentoEnriquecido | null>(null);
  const [lancamentoExcluindo, setLancamentoExcluindo] = useState<LancamentoEnriquecido | null>(
    null
  );
  const [confirmandoPrevisto, setConfirmandoPrevisto] = useState<LancamentoEnriquecido | null>(
    null
  );
  const [pagandoFatura, setPagandoFatura] = useState<{
    cartaoId: string;
    faturas: FaturaComTotais[];
  } | null>(null);
  const [mostrarConflito, setMostrarConflito] = useState(false);

  const [toast, setToast] = useState<{ texto: string; tipo: 'ok' | 'erro' } | null>(null);

  const exibirToast = useCallback((texto: string, tipo: 'ok' | 'erro' = 'ok') => {
    setToast({ texto, tipo });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const carregarTudo = useCallback(async () => {
    try {
      const [res, cats, sync] = await Promise.all([
        api.obterResumoInicio(mesReferencia),
        api.listarCategorias(),
        api.obterStatusSync(),
      ]);
      setResumo(res);
      setCategorias(cats);
      setStatusSync(sync);
      if (sync.estado === 'conflito') {
        setMostrarConflito(true);
      }
      setVersaoRefresh((v) => v + 1);
    } catch (err) {
      exibirToast(err instanceof Error ? err.message : 'Erro ao carregar dados.', 'erro');
    }
  }, [mesReferencia, exibirToast]);

  useEffect(() => {
    void carregarTudo();
  }, [carregarTudo]);

  // Escuta mudanças de status de sync em tempo real (Electron)
  useEffect(() => {
    if (!api.aoMudarStatusSync) return;
    return api.aoMudarStatusSync((st) => {
      setStatusSync(st);
      if (st.estado === 'conflito') {
        setMostrarConflito(true);
      }
      if (st.estado === 'sincronizado') {
        void carregarTudo();
      }
    });
  }, [carregarTudo]);

  // Atalhos de teclado Ctrl+N (novo lançamento), Ctrl+I (importar) e Esc
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setNovoLancamentoModo('despesa');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setPagina('importar');
      } else if (e.key === 'Escape') {
        setNovoLancamentoModo(null);
        setLancamentoEditando(null);
        setLancamentoExcluindo(null);
        setConfirmandoPrevisto(null);
        setPagandoFatura(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  async function mudarTema(novoTema: TemaPreferencia) {
    setTema(novoTema);
    aplicarTemaNoDom(novoTema);
    try {
      await api.atualizarConfig({ tema: novoTema });
    } catch {
      // Tema local já aplicado
    }
  }

  async function abrirPagarFatura(cartaoId: string) {
    try {
      const faturas = await api.listarFaturasCartao(cartaoId);
      setPagandoFatura({ cartaoId, faturas });
    } catch (err) {
      exibirToast(err instanceof Error ? err.message : 'Erro ao carregar faturas.', 'erro');
    }
  }

  async function abrirConfirmarLancamento(itemOuId: LancamentoEnriquecido | string) {
    if (typeof itemOuId !== 'string') {
      setConfirmandoPrevisto(itemOuId);
      return;
    }
    const jaEmMemoria =
      resumo?.previstosVencidos.find((x) => x.id === itemOuId) ??
      resumo?.ultimosLancamentos.find((x) => x.id === itemOuId);
    if (jaEmMemoria) {
      setConfirmandoPrevisto(jaEmMemoria);
      return;
    }
    try {
      const todos = await api.listarTodosLancamentosCalendario();
      const encontrado = todos.find((x) => x.id === itemOuId);
      if (encontrado) {
        setConfirmandoPrevisto(encontrado);
      } else {
        await api.confirmarLancamento(itemOuId);
        exibirToast('Lançamento confirmado no saldo!');
        await carregarTudo();
      }
    } catch (err) {
      exibirToast(err instanceof Error ? err.message : 'Erro ao carregar lançamento.', 'erro');
    }
  }

  async function trocarCategoriaRapida(lancamentoId: string, categoriaId: string | null) {
    try {
      await api.trocarCategoriaRapida(lancamentoId, categoriaId);
      await carregarTudo();
    } catch (err) {
      exibirToast(err instanceof Error ? err.message : 'Erro ao trocar categoria.', 'erro');
    }
  }

  async function clicarCardSync() {
    if (!statusSync?.conectado || statusSync.estado === 'erro') {
      setPagina('config');
      return;
    }
    if (statusSync.estado === 'conflito') {
      setMostrarConflito(true);
      return;
    }
    try {
      const st = await api.sincronizarAgora();
      setStatusSync(st);
      if (st.estado === 'conflito') {
        setMostrarConflito(true);
      } else if (st.estado === 'erro' && st.mensagemErro) {
        exibirToast(st.mensagemErro, 'erro');
      } else {
        exibirToast('Google Drive sincronizado.');
        await carregarTudo();
      }
    } catch (err) {
      exibirToast(err instanceof Error ? err.message : 'Erro ao sincronizar.', 'erro');
    }
  }

  const cartaoPagando = pagandoFatura
    ? resumo?.cartoes.find((c) => c.id === pagandoFatura.cartaoId) ?? null
    : null;

  return (
    <div className="app-shell">
      <Navegacao
        pagina={pagina}
        onMudarPagina={setPagina}
        onNovoLancamento={() => setNovoLancamentoModo('despesa')}
        tema={tema}
        onMudarTema={mudarTema}
        statusSync={statusSync}
        onClicarSync={clicarCardSync}
        previstosVencidosCount={resumo?.avisosVencimento?.length ?? resumo?.previstosVencidos.length ?? 0}
      />

      <main className="main-area">
        {!resumo ? (
          <div className="card">Carregando DelogoFin...</div>
        ) : (
          <>
            {pagina === 'inicio' && (
              <InicioPage
                resumo={resumo}
                categorias={categorias}
                mesReferencia={mesReferencia}
                onMudarMes={setMesReferencia}
                onLancarRenda={() => setNovoLancamentoModo('receita')}
                onIrContas={() => setPagina('contas')}
                onIrExtrato={() => setPagina('extrato')}
                onIrDividas={() => setPagina('dividas')}
                onConfirmarLancamento={abrirConfirmarLancamento}
                onEditarLancamento={setLancamentoEditando}
                onExcluirLancamento={setLancamentoExcluindo}
                onAbrirPagarFatura={abrirPagarFatura}
              />
            )}

            {pagina === 'extrato' && (
              <ExtratoPage
                mesReferencia={mesReferencia}
                onMudarMes={setMesReferencia}
                categorias={categorias}
                versaoRefresh={versaoRefresh}
                onTrocarCategoria={trocarCategoriaRapida}
                onConfirmarLancamento={abrirConfirmarLancamento}
                onEditarLancamento={setLancamentoEditando}
                onExcluirLancamento={setLancamentoExcluindo}
                onNovoLancamento={() => setNovoLancamentoModo('despesa')}
              />
            )}

            {pagina === 'calendario' && (
              <CalendarioPage
                resumo={resumo}
                mesReferencia={mesReferencia}
                onMudarMes={setMesReferencia}
                versaoRefresh={versaoRefresh}
                onNovoLancamento={() => setNovoLancamentoModo('despesa')}
                onConfirmarLancamento={abrirConfirmarLancamento}
                onEditarLancamento={setLancamentoEditando}
                onExcluirLancamento={setLancamentoExcluindo}
                onErro={(msg) => exibirToast(msg, 'erro')}
              />
            )}

            {pagina === 'contracheque' && (
              <ContrachequePage
                mesReferencia={mesReferencia}
                onMudarMes={setMesReferencia}
                hoje={resumo.hoje}
                contas={resumo.contas}
                versaoRefresh={versaoRefresh}
                onAtualizado={(msg) => {
                  exibirToast(msg);
                  void carregarTudo();
                }}
                onErro={(msg) => exibirToast(msg, 'erro')}
              />
            )}

            {pagina === 'importar' && (
              <ImportarPage
                resumo={resumo}
                categorias={categorias}
                mesReferencia={mesReferencia}
                onImportado={(msg) => {
                  exibirToast(msg);
                  void carregarTudo();
                }}
                onErro={(msg) => exibirToast(msg, 'erro')}
              />
            )}

            {pagina === 'consultor' && (
              <ConsultorPage
                mesReferencia={mesReferencia}
                onMudarMes={setMesReferencia}
                versaoRefresh={versaoRefresh}
                onIrConfig={() => setPagina('config')}
                onAtualizado={(msg) => {
                  exibirToast(msg);
                  void carregarTudo();
                }}
                onErro={(msg) => exibirToast(msg, 'erro')}
              />
            )}

            {pagina === 'estatisticas' && (
              <EstatisticasPage
                resumo={resumo}
                categorias={categorias}
                mesReferencia={mesReferencia}
                versaoRefresh={versaoRefresh}
                onAtualizado={(msg) => {
                  exibirToast(msg);
                  void carregarTudo();
                }}
                onErro={(msg) => exibirToast(msg, 'erro')}
              />
            )}

            {pagina === 'dividas' && (
              <DividasMetasPage
                versaoRefresh={versaoRefresh}
                onAtualizado={(msg) => {
                  exibirToast(msg);
                  void carregarTudo();
                }}
                onErro={(msg) => exibirToast(msg, 'erro')}
              />
            )}

            {pagina === 'contas' && (
              <ContasPage
                resumo={resumo}
                categorias={categorias}
                versaoRefresh={versaoRefresh}
                onRecarregar={(msg) => {
                  if (msg) exibirToast(msg);
                  void carregarTudo();
                }}
                onErro={(msg) => exibirToast(msg, 'erro')}
                onAbrirPagarFatura={abrirPagarFatura}
                onEditarLancamento={setLancamentoEditando}
                onExcluirLancamento={setLancamentoExcluindo}
              />
            )}

            {pagina === 'categorias' && (
              <CategoriasPage
                categorias={categorias}
                onRecarregar={(msg) => {
                  if (msg) exibirToast(msg);
                  void carregarTudo();
                }}
                onErro={(msg) => exibirToast(msg, 'erro')}
              />
            )}

            {pagina === 'config' && (
              <ConfiguracoesPage
                config={resumo.config}
                statusSync={statusSync}
                onAtualizado={(msg) => {
                  exibirToast(msg);
                  void carregarTudo();
                }}
                onErro={(msg) => exibirToast(msg, 'erro')}
                onAbrirConflito={() => setMostrarConflito(true)}
                onIrAtualizacoes={() => setPagina('atualizacoes')}
              />
            )}

            {pagina === 'atualizacoes' && <AtualizacoesPage />}
          </>
        )}
      </main>

      {novoLancamentoModo && resumo && (
        <ModalNovoLancamento
          modoInicial={novoLancamentoModo}
          hoje={resumo.hoje}
          contas={resumo.contas}
          cartoes={resumo.cartoes}
          categorias={categorias}
          onFechar={() => setNovoLancamentoModo(null)}
          onSalvo={(msg) => {
            setNovoLancamentoModo(null);
            exibirToast(msg);
            void carregarTudo();
          }}
        />
      )}

      {lancamentoEditando && (
        <ModalEditarLancamento
          item={lancamentoEditando}
          categorias={categorias}
          onFechar={() => setLancamentoEditando(null)}
          onSalvo={(msg) => {
            setLancamentoEditando(null);
            exibirToast(msg);
            void carregarTudo();
          }}
        />
      )}

      {lancamentoExcluindo && (
        <ModalExcluirLancamento
          item={lancamentoExcluindo}
          onFechar={() => setLancamentoExcluindo(null)}
          onExcluido={(msg) => {
            setLancamentoExcluindo(null);
            exibirToast(msg);
            void carregarTudo();
          }}
        />
      )}

      {confirmandoPrevisto && resumo && (
        <ModalConfirmarPrevisto
          item={confirmandoPrevisto}
          contas={resumo.contas}
          hoje={resumo.hoje}
          onFechar={() => setConfirmandoPrevisto(null)}
          onConfirmado={(msg) => {
            setConfirmandoPrevisto(null);
            exibirToast(msg);
            void carregarTudo();
          }}
        />
      )}

      {pagandoFatura && cartaoPagando && resumo && (
        <ModalPagarFatura
          cartao={cartaoPagando}
          faturas={pagandoFatura.faturas}
          faturaSugerida={cartaoPagando.faturaParaPagar}
          contas={resumo.contas}
          hoje={resumo.hoje}
          onFechar={() => setPagandoFatura(null)}
          onPago={(msg) => {
            setPagandoFatura(null);
            exibirToast(msg);
            void carregarTudo();
          }}
        />
      )}

      {mostrarConflito && statusSync?.conflito && (
        <ModalConflitoSync
          conflito={statusSync.conflito}
          onFechar={() => setMostrarConflito(false)}
          onResolvido={() => {
            setMostrarConflito(false);
            exibirToast('Conflito resolvido e backup de segurança salvo no Drive.');
            void carregarTudo();
          }}
        />
      )}

      {toast && <div className={`toast ${toast.tipo === 'erro' ? 'erro' : ''}`}>{toast.texto}</div>}
    </div>
  );
}

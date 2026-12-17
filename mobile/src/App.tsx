import React, { useCallback, useEffect, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { BottomNav } from '@/componentes/BottomNav';
import { SheetLancamento } from '@/componentes/SheetLancamento';
import { SheetSync } from '@/componentes/SheetSync';
import { TopBar } from '@/componentes/TopBar';
import { interpretarDeepLinkWidget } from '@/dominio/formatacao';
import { useAppStore } from '@/store/useAppStore';
import { CalendarioTab } from '@/telas/CalendarioTab';
import { ExtratoTab } from '@/telas/ExtratoTab';
import { InicioTab } from '@/telas/InicioTab';
import { MetasTab } from '@/telas/MetasTab';
import type { AbaMobile, TipoNovoLancamento } from '@/tipos/sync';

export const App: React.FC = () => {
  const {
    resumoEfetivo,
    qtdOffline,
    qtdAguardandoDesktop,
    modelo,
    tema,
    deviceId,
    fonteDados,
    googleConectado,
    temCredenciaisEmbutidas,
    googleEmail,
    googleClientId,
    googleClientSecret,
    ultimaSyncEm,
    sincronizando,
    erroSync,
    ocultarValores,
    statusAtualizacao,
    toast,
    adicionarLancamento,
    confirmarLancamento,
    aportarMeta,
    pagarParcelaDivida,
    definirAparencia,
    conectarGoogleDrive,
    importarCodigoPareamento,
    desconectarGoogleDrive,
    sincronizarAgora,
    alternarOcultarValores,
    verificarAtualizacoes,
    baixarEInstalarAtualizacao,
    instalarAtualizacaoBaixada,
    abrirReleasesGitHub,
  } = useAppStore();

  const [abaAtiva, setAbaAtiva] = useState<AbaMobile>('inicio');
  const [sheetNovoAberto, setSheetNovoAberto] = useState(false);
  const [tipoLancamentoInicial, setTipoLancamentoInicial] =
    useState<TipoNovoLancamento>('despesa');
  const [chaveAberturaSheet, setChaveAberturaSheet] = useState(0);
  const [sheetSyncAberto, setSheetSyncAberto] = useState(false);

  const abrirSheetLancamento = useCallback((tipo: TipoNovoLancamento = 'despesa') => {
    setTipoLancamentoInicial(tipo);
    setChaveAberturaSheet((c) => c + 1);
    setSheetSyncAberto(false);
    setSheetNovoAberto(true);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.modelo = modelo;
    root.dataset.tema = tema;

    if (Capacitor.isNativePlatform()) {
      void StatusBar.setStyle({
        style: tema === 'escuro' ? Style.Dark : Style.Light,
      }).catch(() => undefined);
    }
  }, [modelo, tema]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    void CapacitorApp.getLaunchUrl()
      .then((res) => {
        if (!res?.url) return;
        const tipoWidget = interpretarDeepLinkWidget(res.url);
        if (tipoWidget) {
          abrirSheetLancamento(tipoWidget);
        }
      })
      .catch(() => undefined);

    const handle = CapacitorApp.addListener('appUrlOpen', (evento) => {
      const tipoWidget = interpretarDeepLinkWidget(evento.url);
      if (tipoWidget) {
        abrirSheetLancamento(tipoWidget);
      }
    });

    return () => {
      void handle.then((h) => h.remove()).catch(() => undefined);
    };
  }, [abrirSheetLancamento]);

  return (
    <div className="app-shell">
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      <TopBar
        abaAtiva={abaAtiva}
        qtdOffline={qtdOffline}
        googleConectado={googleConectado}
        sincronizando={sincronizando}
        ocultarValores={ocultarValores}
        atualizacaoDisponivel={
          statusAtualizacao.estado === 'disponivel' ||
          statusAtualizacao.estado === 'permissao_pendente'
        }
        onAlternarOcultarValores={alternarOcultarValores}
        onAbrirSync={() => setSheetSyncAberto(true)}
      />

      <main className="screen-scroll">
        {abaAtiva === 'inicio' && (
          <InicioTab
            resumo={resumoEfetivo}
            ocultarValores={ocultarValores}
            onConfirmarLancamento={confirmarLancamento}
            onIrParaAba={setAbaAtiva}
          />
        )}

        {abaAtiva === 'calendario' && (
          <CalendarioTab
            resumo={resumoEfetivo}
            ocultarValores={ocultarValores}
            onConfirmarLancamento={confirmarLancamento}
          />
        )}

        {abaAtiva === 'metas' && (
          <MetasTab
            resumo={resumoEfetivo}
            ocultarValores={ocultarValores}
            onAportarMeta={aportarMeta}
            onPagarParcelaDivida={pagarParcelaDivida}
          />
        )}

        {abaAtiva === 'extrato' && (
          <ExtratoTab resumo={resumoEfetivo} ocultarValores={ocultarValores} />
        )}
      </main>

      <BottomNav
        abaAtiva={abaAtiva}
        onSelecionarAba={setAbaAtiva}
        onAbrirNovo={() => abrirSheetLancamento('despesa')}
      />

      <SheetLancamento
        aberto={sheetNovoAberto}
        tipoInicial={tipoLancamentoInicial}
        chaveAbertura={chaveAberturaSheet}
        resumo={resumoEfetivo}
        onFechar={() => setSheetNovoAberto(false)}
        onSalvar={adicionarLancamento}
      />

      <SheetSync
        aberto={sheetSyncAberto}
        qtdOffline={qtdOffline}
        qtdAguardandoDesktop={qtdAguardandoDesktop}
        geradoEm={resumoEfetivo.geradoEm}
        ultimaSyncEm={ultimaSyncEm}
        fonteDados={fonteDados}
        deviceId={deviceId}
        googleConectado={googleConectado}
        temCredenciaisEmbutidas={temCredenciaisEmbutidas}
        googleEmail={googleEmail}
        googleClientId={googleClientId}
        googleClientSecret={googleClientSecret}
        sincronizando={sincronizando}
        erroSync={erroSync}
        modelo={modelo}
        tema={tema}
        statusAtualizacao={statusAtualizacao}
        onFechar={() => setSheetSyncAberto(false)}
        onConectarGoogle={(id, secret) => void conectarGoogleDrive(id, secret)}
        onImportarCodigoPareamento={(cod) => void importarCodigoPareamento(cod)}
        onDesconectarGoogle={() => void desconectarGoogleDrive()}
        onSincronizar={() => void sincronizarAgora()}
        onMudarAparencia={definirAparencia}
        onVerificarAtualizacoes={() => void verificarAtualizacoes(false)}
        onBaixarAtualizacao={() => void baixarEInstalarAtualizacao()}
        onInstalarAtualizacaoBaixada={() => void instalarAtualizacaoBaixada()}
        onAbrirReleases={() => void abrirReleasesGitHub()}
      />
    </div>
  );
};

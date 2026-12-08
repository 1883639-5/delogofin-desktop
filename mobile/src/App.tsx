import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { BottomNav } from '@/componentes/BottomNav';
import { SheetLancamento } from '@/componentes/SheetLancamento';
import { SheetSync } from '@/componentes/SheetSync';
import { TopBar } from '@/componentes/TopBar';
import { useAppStore } from '@/store/useAppStore';
import { CalendarioTab } from '@/telas/CalendarioTab';
import { ExtratoTab } from '@/telas/ExtratoTab';
import { InicioTab } from '@/telas/InicioTab';
import { MetasTab } from '@/telas/MetasTab';
import type { AbaMobile } from '@/tipos/sync';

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
    googleEmail,
    googleClientId,
    googleClientSecret,
    ultimaSyncEm,
    sincronizando,
    erroSync,
    toast,
    adicionarLancamento,
    confirmarLancamento,
    aportarMeta,
    pagarParcelaDivida,
    definirAparencia,
    conectarGoogleDrive,
    desconectarGoogleDrive,
    sincronizarAgora,
  } = useAppStore();

  const [abaAtiva, setAbaAtiva] = useState<AbaMobile>('inicio');
  const [sheetNovoAberto, setSheetNovoAberto] = useState(false);
  const [sheetSyncAberto, setSheetSyncAberto] = useState(false);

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
        onAbrirSync={() => setSheetSyncAberto(true)}
      />

      <main className="screen-scroll">
        {abaAtiva === 'inicio' && (
          <InicioTab
            resumo={resumoEfetivo}
            onConfirmarLancamento={confirmarLancamento}
            onIrParaAba={setAbaAtiva}
          />
        )}

        {abaAtiva === 'calendario' && (
          <CalendarioTab
            resumo={resumoEfetivo}
            onConfirmarLancamento={confirmarLancamento}
          />
        )}

        {abaAtiva === 'metas' && (
          <MetasTab
            resumo={resumoEfetivo}
            onAportarMeta={aportarMeta}
            onPagarParcelaDivida={pagarParcelaDivida}
          />
        )}

        {abaAtiva === 'extrato' && <ExtratoTab resumo={resumoEfetivo} />}
      </main>

      <BottomNav
        abaAtiva={abaAtiva}
        onSelecionarAba={setAbaAtiva}
        onAbrirNovo={() => setSheetNovoAberto(true)}
      />

      <SheetLancamento
        aberto={sheetNovoAberto}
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
        googleEmail={googleEmail}
        googleClientId={googleClientId}
        googleClientSecret={googleClientSecret}
        sincronizando={sincronizando}
        erroSync={erroSync}
        modelo={modelo}
        tema={tema}
        onFechar={() => setSheetSyncAberto(false)}
        onConectarGoogle={(id, secret) => void conectarGoogleDrive(id, secret)}
        onDesconectarGoogle={() => void desconectarGoogleDrive()}
        onSincronizar={() => void sincronizarAgora()}
        onMudarAparencia={definirAparencia}
      />
    </div>
  );
};

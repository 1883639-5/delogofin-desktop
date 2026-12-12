import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RESUMO_DEMO } from '@/dados/resumoDemo';
import { aplicarFilaOtimista } from '@/dominio/filaOtimista';
import {
  carregarEstadoPersistido,
  salvarCredenciaisGoogle,
  salvarFilaPendente,
  salvarFonteDados,
  salvarOcultarValores,
  salvarPreferenciaAparencia,
  salvarResumoCache,
  salvarUltimaSyncEm,
} from '@/servicos/armazenamento';
import {
  concluirRedirectOAuthWebSePresente,
  conectarComCodigoPareamento,
  desconectarGoogleMobile,
  iniciarLoginGoogleMobile,
  obterCredenciaisEmbutidas,
} from '@/servicos/googleAuthMobile';
import { sincronizarMobileComDrive } from '@/servicos/googleDriveMobile';
import type {
  CredenciaisGoogleMobile,
  DadosNovoLancamentoFila,
  ItemFilaMobile,
  ModeloVisual,
  ModoFonteDados,
  ResumoMobile,
  TemaVisual,
} from '@/tipos/sync';

function gerarIdItem(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function useAppStore() {
  const [carregado, setCarregado] = useState(false);
  const [resumoBase, setResumoBase] = useState<ResumoMobile>(RESUMO_DEMO);
  const [fila, setFila] = useState<ItemFilaMobile[]>([]);
  const [modelo, setModeloState] = useState<ModeloVisual>('fusao');
  const [tema, setTemaState] = useState<TemaVisual>('escuro');
  const [deviceId, setDeviceId] = useState('android-local');
  const [fonteDados, setFonteDados] = useState<ModoFonteDados>('demo');
  const [googleConfig, setGoogleConfig] = useState<CredenciaisGoogleMobile | null>(null);
  const [ultimaSyncEm, setUltimaSyncEm] = useState<string | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [erroSync, setErroSync] = useState<string | null>(null);
  const [ocultarValores, setOcultarValores] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const mostrarToast = useCallback((mensagem: string) => {
    setToast(mensagem);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  const executarSyncComDrive = useCallback(
    async (filaAtual: ItemFilaMobile[], devId: string) => {
      setSincronizando(true);
      setErroSync(null);
      try {
        const res = await sincronizarMobileComDrive({
          filaLocal: filaAtual,
          deviceId: devId,
        });

        setFila(res.filaAtualizada);
        await salvarFilaPendente(res.filaAtualizada);

        if (res.resumoRemoto) {
          setResumoBase(res.resumoRemoto);
          setFonteDados('drive');
          await Promise.all([
            salvarResumoCache(res.resumoRemoto),
            salvarFonteDados('drive'),
          ]);
        }

        setUltimaSyncEm(res.sincronizadoEm);
        await salvarUltimaSyncEm(res.sincronizadoEm);

        if (!res.resumoRemoto && res.filaAtualizada.length === 0) {
          mostrarToast('Conectado! Sincronize o Desktop para gerar o resumo.');
        } else if (res.consumidosPeloDesktop > 0) {
          mostrarToast(
            `Drive sincronizado (${res.consumidosPeloDesktop} item(ns) já processados no PC)!`
          );
        } else {
          mostrarToast('Sincronizado com o Google Drive!');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErroSync(msg);
        mostrarToast(msg);
      } finally {
        setSincronizando(false);
      }
    },
    [mostrarToast]
  );

  useEffect(() => {
    let ativo = true;
    (async () => {
      let oauthCred: CredenciaisGoogleMobile | null = null;
      let oauthErro: string | null = null;
      try {
        oauthCred = await concluirRedirectOAuthWebSePresente();
      } catch (err) {
        oauthErro = err instanceof Error ? err.message : String(err);
      }

      const estado = await carregarEstadoPersistido();
      if (!ativo) return;

      if (estado.resumoCache) {
        setResumoBase(estado.resumoCache);
      }
      setFila(estado.fila);
      setModeloState(estado.modelo);
      setTemaState(estado.tema);
      setDeviceId(estado.deviceId);
      setFonteDados(estado.fonteDados);
      setGoogleConfig(oauthCred ?? estado.googleConfig);
      setUltimaSyncEm(estado.ultimaSyncEm);
      setOcultarValores(estado.ocultarValores);
      setCarregado(true);

      if (oauthErro) {
        setErroSync(oauthErro);
        mostrarToast(oauthErro);
      } else if (oauthCred) {
        await executarSyncComDrive(estado.fila, estado.deviceId);
      }
    })();

    return () => {
      ativo = false;
    };
  }, [executarSyncComDrive, mostrarToast]);

  const resumoEfetivo = useMemo(
    () => aplicarFilaOtimista(resumoBase, fila),
    [resumoBase, fila]
  );

  const embutidas = useMemo(() => obterCredenciaisEmbutidas(), []);
  const temCredenciaisEmbutidas = Boolean(embutidas.clientId);

  const googleConectado = Boolean(
    googleConfig?.refreshToken || googleConfig?.accessToken
  );

  const qtdOffline = useMemo(
    () => fila.filter((i) => !i.sincronizadoDrive).length,
    [fila]
  );
  const qtdAguardandoDesktop = useMemo(
    () => fila.filter((i) => Boolean(i.sincronizadoDrive)).length,
    [fila]
  );

  const enfileirar = useCallback(
    (item: ItemFilaMobile, mensagemToast: string) => {
      setFila((anterior) => {
        const proxima = [...anterior, item];
        void salvarFilaPendente(proxima);
        return proxima;
      });
      mostrarToast(mensagemToast);
    },
    [mostrarToast]
  );

  const adicionarLancamento = useCallback(
    (dados: DadosNovoLancamentoFila) => {
      enfileirar(
        {
          id: gerarIdItem(),
          criadoEm: new Date().toISOString(),
          sincronizadoDrive: false,
          acao: 'novo_lancamento',
          dados,
        },
        `${dados.descricao} salvo na fila!`
      );
    },
    [enfileirar]
  );

  const confirmarLancamento = useCallback(
    (lancamentoId: string, titulo?: string) => {
      enfileirar(
        {
          id: gerarIdItem(),
          criadoEm: new Date().toISOString(),
          sincronizadoDrive: false,
          acao: 'confirmar_lancamento',
          dados: {
            lancamentoId,
            dataPagamento: resumoBase.hoje,
          },
        },
        `${titulo ?? 'Lançamento'} confirmado na fila!`
      );
    },
    [enfileirar, resumoBase.hoje]
  );

  const aportarMeta = useCallback(
    (metaId: string, nomeMeta: string, valor: number, contaId: string) => {
      enfileirar(
        {
          id: gerarIdItem(),
          criadoEm: new Date().toISOString(),
          sincronizadoDrive: false,
          acao: 'aportar_meta',
          dados: {
            metaId,
            valor,
            contaId,
            data: resumoBase.hoje,
          },
        },
        `Aporte em ${nomeMeta} salvo na fila!`
      );
    },
    [enfileirar, resumoBase.hoje]
  );

  const pagarParcelaDivida = useCallback(
    (dividaId: string, nomeDivida: string, valor: number, contaId: string) => {
      enfileirar(
        {
          id: gerarIdItem(),
          criadoEm: new Date().toISOString(),
          sincronizadoDrive: false,
          acao: 'pagar_parcela_divida',
          dados: {
            dividaId,
            valor,
            contaId,
            data: resumoBase.hoje,
          },
        },
        `Parcela de ${nomeDivida} registrada na fila!`
      );
    },
    [enfileirar, resumoBase.hoje]
  );

  const definirAparencia = useCallback((novoModelo: ModeloVisual, novoTema: TemaVisual) => {
    setModeloState(novoModelo);
    setTemaState(novoTema);
    void salvarPreferenciaAparencia(novoModelo, novoTema);
  }, []);

  const salvarClientIdGoogle = useCallback(
    async (clientId: string, clientSecret?: string) => {
      const atual: CredenciaisGoogleMobile = {
        ...(googleConfig ?? {}),
        clientId: clientId.trim(),
        clientSecret: clientSecret?.trim() || undefined,
      };
      setGoogleConfig(atual);
      await salvarCredenciaisGoogle(atual);
    },
    [googleConfig]
  );

  const conectarGoogleDrive = useCallback(
    async (clientId?: string, clientSecret?: string) => {
      setSincronizando(true);
      setErroSync(null);
      try {
        const cred = await iniciarLoginGoogleMobile(clientId, clientSecret);
        if (cred) {
          setGoogleConfig(cred);
          await executarSyncComDrive(fila, deviceId);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErroSync(msg);
        mostrarToast(msg);
        setSincronizando(false);
      }
    },
    [deviceId, executarSyncComDrive, fila, mostrarToast]
  );

  const importarCodigoPareamento = useCallback(
    async (codigo: string) => {
      setSincronizando(true);
      setErroSync(null);
      try {
        const cred = await conectarComCodigoPareamento(codigo);
        setGoogleConfig(cred);
        await executarSyncComDrive(fila, deviceId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErroSync(msg);
        mostrarToast(msg);
        setSincronizando(false);
      }
    },
    [deviceId, executarSyncComDrive, fila, mostrarToast]
  );

  const desconectarGoogleDrive = useCallback(async () => {
    const limpa = await desconectarGoogleMobile();
    setGoogleConfig(limpa);
    setErroSync(null);
    mostrarToast('Conta Google desconectada.');
  }, [mostrarToast]);

  const sincronizarAgora = useCallback(async () => {
    if (!googleConectado) {
      mostrarToast('Conecte sua conta Google Drive primeiro.');
      return;
    }
    await executarSyncComDrive(fila, deviceId);
  }, [deviceId, executarSyncComDrive, fila, googleConectado, mostrarToast]);

  const alternarOcultarValores = useCallback(() => {
    setOcultarValores((anterior) => {
      const proximo = !anterior;
      void salvarOcultarValores(proximo);
      return proximo;
    });
  }, []);

  return {
    carregado,
    resumoEfetivo,
    fila,
    qtdOffline,
    qtdAguardandoDesktop,
    modelo,
    tema,
    deviceId,
    fonteDados,
    googleConectado,
    temCredenciaisEmbutidas,
    googleEmail: googleConfig?.email ?? null,
    googleClientId: googleConfig?.clientId || embutidas.clientId,
    googleClientSecret: googleConfig?.clientSecret || embutidas.clientSecret || '',
    ultimaSyncEm,
    sincronizando,
    erroSync,
    ocultarValores,
    toast,
    adicionarLancamento,
    confirmarLancamento,
    aportarMeta,
    pagarParcelaDivida,
    definirAparencia,
    salvarClientIdGoogle,
    conectarGoogleDrive,
    importarCodigoPareamento,
    desconectarGoogleDrive,
    sincronizarAgora,
    alternarOcultarValores,
    mostrarToast,
  };
}

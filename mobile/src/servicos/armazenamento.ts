import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type {
  CredenciaisGoogleMobile,
  EstadoOAuthPendente,
  ItemFilaMobile,
  ModeloVisual,
  ModoFonteDados,
  ResumoMobile,
  TemaVisual,
} from '@/tipos/sync';

const CHAVES = {
  resumoCache: 'delogofin_mobile_resumo_v1',
  filaPendente: 'delogofin_mobile_fila_v1',
  modelo: 'delogofin_mobile_modelo_v1',
  tema: 'delogofin_mobile_tema_v1',
  deviceId: 'delogofin_mobile_device_id_v1',
  fonteDados: 'delogofin_mobile_fonte_v1',
  googleConfig: 'delogofin_mobile_google_v1',
  ultimaSyncEm: 'delogofin_mobile_ultima_sync_v1',
  oauthPendente: 'delogofin_mobile_oauth_pendente_v1',
  ocultarValores: 'delogofin_mobile_ocultar_valores_v1',
} as const;

async function lerBruto(chave: string): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    const { value } = await Preferences.get({ key: chave });
    return value;
  }
  try {
    return window.localStorage.getItem(chave);
  } catch {
    return null;
  }
}

async function gravarBruto(chave: string, valor: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Preferences.set({ key: chave, value: valor });
    return;
  }
  try {
    window.localStorage.setItem(chave, valor);
  } catch {
    // Ignora falha de quota em modo privado no navegador
  }
}

async function removerBruto(chave: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Preferences.remove({ key: chave });
    return;
  }
  try {
    window.localStorage.removeItem(chave);
  } catch {
    // ignore
  }
}

export interface EstadoPersistido {
  resumoCache: ResumoMobile | null;
  fila: ItemFilaMobile[];
  modelo: ModeloVisual;
  tema: TemaVisual;
  deviceId: string;
  fonteDados: ModoFonteDados;
  googleConfig: CredenciaisGoogleMobile | null;
  ultimaSyncEm: string | null;
  ocultarValores: boolean;
}

export async function carregarEstadoPersistido(): Promise<EstadoPersistido> {
  const [
    resumoRaw,
    filaRaw,
    modeloRaw,
    temaRaw,
    deviceIdRaw,
    fonteRaw,
    googleRaw,
    ultimaSyncRaw,
    ocultarRaw,
  ] = await Promise.all([
    lerBruto(CHAVES.resumoCache),
    lerBruto(CHAVES.filaPendente),
    lerBruto(CHAVES.modelo),
    lerBruto(CHAVES.tema),
    lerBruto(CHAVES.deviceId),
    lerBruto(CHAVES.fonteDados),
    lerBruto(CHAVES.googleConfig),
    lerBruto(CHAVES.ultimaSyncEm),
    lerBruto(CHAVES.ocultarValores),
  ]);

  let resumoCache: ResumoMobile | null = null;
  if (resumoRaw) {
    try {
      resumoCache = JSON.parse(resumoRaw) as ResumoMobile;
    } catch {
      resumoCache = null;
    }
  }

  let fila: ItemFilaMobile[] = [];
  if (filaRaw) {
    try {
      const parsed = JSON.parse(filaRaw);
      if (Array.isArray(parsed)) fila = parsed as ItemFilaMobile[];
    } catch {
      fila = [];
    }
  }

  let googleConfig: CredenciaisGoogleMobile | null = null;
  if (googleRaw) {
    try {
      googleConfig = JSON.parse(googleRaw) as CredenciaisGoogleMobile;
    } catch {
      googleConfig = null;
    }
  }

  let deviceId = deviceIdRaw ?? '';
  if (!deviceId) {
    deviceId = `android-${Math.random().toString(36).slice(2, 10)}`;
    await gravarBruto(CHAVES.deviceId, deviceId);
  }

  return {
    resumoCache,
    fila,
    modelo: modeloRaw === 'embrix' ? 'embrix' : 'fusao',
    tema: temaRaw === 'claro' ? 'claro' : 'escuro',
    deviceId,
    fonteDados: fonteRaw === 'drive' ? 'drive' : 'demo',
    googleConfig,
    ultimaSyncEm: ultimaSyncRaw || null,
    ocultarValores: ocultarRaw === '1',
  };
}

export async function salvarResumoCache(resumo: ResumoMobile): Promise<void> {
  await gravarBruto(CHAVES.resumoCache, JSON.stringify(resumo));
}

export async function salvarFilaPendente(fila: ItemFilaMobile[]): Promise<void> {
  await gravarBruto(CHAVES.filaPendente, JSON.stringify(fila));
}

export async function salvarPreferenciaAparencia(
  modelo: ModeloVisual,
  tema: TemaVisual
): Promise<void> {
  await Promise.all([
    gravarBruto(CHAVES.modelo, modelo),
    gravarBruto(CHAVES.tema, tema),
  ]);
}

export async function salvarFonteDados(fonte: ModoFonteDados): Promise<void> {
  await gravarBruto(CHAVES.fonteDados, fonte);
}

export async function salvarUltimaSyncEm(iso: string): Promise<void> {
  await gravarBruto(CHAVES.ultimaSyncEm, iso);
}

export async function salvarOcultarValores(ocultar: boolean): Promise<void> {
  await gravarBruto(CHAVES.ocultarValores, ocultar ? '1' : '0');
}

export async function lerCredenciaisGoogle(): Promise<CredenciaisGoogleMobile | null> {
  const raw = await lerBruto(CHAVES.googleConfig);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CredenciaisGoogleMobile;
  } catch {
    return null;
  }
}

export async function salvarCredenciaisGoogle(
  cred: CredenciaisGoogleMobile
): Promise<void> {
  await gravarBruto(CHAVES.googleConfig, JSON.stringify(cred));
}

export async function salvarOAuthPendente(
  pendente: EstadoOAuthPendente | null
): Promise<void> {
  if (!pendente) {
    await removerBruto(CHAVES.oauthPendente);
    return;
  }
  await gravarBruto(CHAVES.oauthPendente, JSON.stringify(pendente));
}

export async function lerOAuthPendente(): Promise<EstadoOAuthPendente | null> {
  const raw = await lerBruto(CHAVES.oauthPendente);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as EstadoOAuthPendente;
  } catch {
    return null;
  }
}

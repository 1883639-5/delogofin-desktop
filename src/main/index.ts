import { app, BrowserWindow, nativeImage, safeStorage, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { StatusAtualizacaoApp, StatusSyncInfo } from '@/compartilhado/tipos';
import type { ProvedorCriptografia } from '@/main/seguranca/cofre';
import { GerenciadorAtualizacaoElectron } from '@/main/atualizador';
import { ServicosDelogoFin } from '@/main/servicos';
import { registrarHandlersIpc } from '@/main/ipc';

// Identificador único no Windows para fixar corretamente na Barra de Tarefas com o ícone oficial
if (process.platform === 'win32') {
  app.setAppUserModelId('com.delogofin.desktop');
}

function carregarIconeJanela(): Electron.NativeImage | undefined {
  const candidatos = [
    path.join(process.resourcesPath ?? '', 'app.asar.unpacked', 'build', 'icon.ico'),
    path.join(process.resourcesPath ?? '', 'app.asar.unpacked', 'build', 'icon.png'),
    path.join(__dirname, '../../build/icon.ico'),
    path.join(__dirname, '../../build/icon.png'),
    path.join(__dirname, '../../dist/icon.ico'),
    path.join(__dirname, '../../dist/icon.png'),
  ];
  for (const caminho of candidatos) {
    if (!fs.existsSync(caminho)) continue;
    const img = nativeImage.createFromPath(caminho);
    if (!img.isEmpty()) {
      return img;
    }
  }
  return undefined;
}

let janelaPrincipal: BrowserWindow | null = null;
let servicos: ServicosDelogoFin | null = null;
let encerrando = false;

const criptoElectron: ProvedorCriptografia = {
  disponivel: () => safeStorage.isEncryptionAvailable(),
  criptografar: (texto) => safeStorage.encryptString(texto),
  descriptografar: (buf) => safeStorage.decryptString(buf),
};

function enviarStatusSyncParaJanela(status: StatusSyncInfo): void {
  if (janelaPrincipal && !janelaPrincipal.isDestroyed()) {
    janelaPrincipal.webContents.send('delogofin:status-sync', status);
  }
}

function enviarStatusAtualizacaoParaJanela(status: StatusAtualizacaoApp): void {
  if (janelaPrincipal && !janelaPrincipal.isDestroyed()) {
    janelaPrincipal.webContents.send('delogofin:status-atualizacao', status);
  }
}

function criarJanela(): void {
  const icone = carregarIconeJanela();
  janelaPrincipal = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    title: 'DelogoFin',
    icon: icone,
    backgroundColor: '#EEF0EC',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.platform === 'win32' && icone) {
    janelaPrincipal.setIcon(icone);
  }

  // Abrir links externos no navegador padrão do Windows (nunca dentro do Electron)
  janelaPrincipal.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void janelaPrincipal.loadURL(devUrl);
  } else {
    void janelaPrincipal.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  janelaPrincipal.on('closed', () => {
    janelaPrincipal = null;
  });
}

// Garante apenas uma instância aberta por vez no Windows
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (janelaPrincipal) {
      if (janelaPrincipal.isMinimized()) janelaPrincipal.restore();
      janelaPrincipal.focus();
    }
  });

  app.whenReady().then(() => {
    const diretorioDados = path.join(app.getPath('userData'), 'dados');

    const atualizador = new GerenciadorAtualizacaoElectron({
      aoMudarStatus: enviarStatusAtualizacaoParaJanela,
      antesDeInstalar: async () => {
        if (!encerrando && servicos) {
          encerrando = true;
          await servicos.encerrarComSync();
        }
      },
    });

    servicos = new ServicosDelogoFin({
      diretorioDados,
      cripto: criptoElectron,
      abrirNavegador: (url) => shell.openExternal(url),
      aoMudarStatusSync: enviarStatusSyncParaJanela,
      atualizador,
    });

    registrarHandlersIpc(servicos.criarApi());
    criarJanela();

    // Sincronização inicial automática ao abrir o app (se Google Drive estiver conectado)
    if (servicos.sync.obterStatus().conectado) {
      void servicos.sync.sincronizarAgora();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        criarJanela();
      }
    });
  });

  app.on('before-quit', (event) => {
    if (!encerrando && servicos) {
      event.preventDefault();
      encerrando = true;
      void servicos.encerrarComSync().finally(() => {
        app.quit();
      });
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

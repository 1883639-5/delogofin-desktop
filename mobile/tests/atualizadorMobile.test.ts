import { describe, expect, it } from 'vitest';
import {
  compararVersoes,
  normalizarVersao,
  selecionarReleaseComApk,
  traduzirErroAtualizacaoMobile,
} from '@/servicos/atualizadorMobile';

describe('atualizadorMobile', () => {
  it('normaliza tags v*, mobile-v* e strings semver', () => {
    expect(normalizarVersao('v1.5.2')).toBe('1.5.2');
    expect(normalizarVersao('mobile-v0.2.3')).toBe('0.2.3');
    expect(normalizarVersao('1.10.0')).toBe('1.10.0');
    expect(normalizarVersao('sem-versao')).toBe('0.0.0');
  });

  it('compara versões semanticamente', () => {
    expect(compararVersoes('1.5.2', '1.5.1')).toBe(1);
    expect(compararVersoes('1.10.0', '1.5.9')).toBe(1);
    expect(compararVersoes('v1.5.1', '1.5.1')).toBe(0);
    expect(compararVersoes('1.5.0', '1.5.1')).toBe(-1);
  });

  it('seleciona a release estável mais recente com asset .apk', () => {
    const escolhida = selecionarReleaseComApk([
      {
        tag_name: 'v1.6.0-beta.1',
        prerelease: true,
        assets: [
          {
            name: 'DelogoFin-Mobile.apk',
            browser_download_url: 'https://example.com/beta.apk',
            size: 5000000,
          },
        ],
      },
      {
        tag_name: 'v1.5.3',
        draft: true,
        assets: [
          {
            name: 'DelogoFin-Mobile.apk',
            browser_download_url: 'https://example.com/draft.apk',
          },
        ],
      },
      {
        tag_name: 'v1.5.0',
        assets: [
          {
            name: 'DelogoFin-Setup-1.5.0.exe',
            browser_download_url: 'https://example.com/setup.exe',
          },
        ],
      },
      {
        tag_name: 'v1.5.2',
        body: 'Correções gerais',
        html_url: 'https://github.com/1883639-5/delogofin-desktop/releases/tag/v1.5.2',
        assets: [
          {
            name: 'outro.apk',
            browser_download_url: 'https://example.com/outro.apk',
            size: 4200000,
          },
          {
            name: 'DelogoFin-Mobile.apk',
            browser_download_url: 'https://example.com/mobile-1.5.2.apk',
            size: 4900000,
          },
        ],
      },
    ]);

    expect(escolhida).not.toBeNull();
    expect(escolhida?.versao).toBe('1.5.2');
    expect(escolhida?.tag).toBe('v1.5.2');
    expect(escolhida?.apkUrl).toBe('https://example.com/mobile-1.5.2.apk');
    expect(escolhida?.tamanhoBytes).toBe(4900000);
    expect(escolhida?.notasVersao).toBe('Correções gerais');
  });

  it('traduz erros comuns para português claro', () => {
    expect(traduzirErroAtualizacaoMobile(new Error('HTTP 404 Not Found'))).toContain('Nenhuma Release');
    expect(traduzirErroAtualizacaoMobile(new Error('HTTP 403 rate limit'))).toContain('Limite');
    expect(traduzirErroAtualizacaoMobile(new Error('Failed to fetch'))).toContain('Sem conexão');
  });
});

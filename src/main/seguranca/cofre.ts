import fs from 'node:fs';
import path from 'node:path';

export interface DadosCofre {
  googleClientId?: string;
  googleClientSecret?: string;
  googleRefreshToken?: string;
  googleAccessToken?: string;
  googleTokenExpiraEm?: number;
  googleEmail?: string;
  geminiApiKey?: string;
  anthropicApiKey?: string;
}

export interface ProvedorCriptografia {
  disponivel: () => boolean;
  criptografar: (texto: string) => Buffer;
  descriptografar: (buf: Buffer) => string;
}

const CRIPTO_FALLBACK: ProvedorCriptografia = {
  disponivel: () => false,
  criptografar: (texto) => Buffer.from(texto, 'utf8'),
  descriptografar: (buf) => buf.toString('utf8'),
};

/**
 * Cofre local de credenciais.
 * No Electron (Windows), usa `safeStorage` (Windows DPAPI) para criptografar
 * tokens OAuth do Google e chaves de IA antes de gravar no disco.
 * Nenhuma credencial do cofre é enviada ao Google Drive.
 */
export class CofreCredenciais {
  private arquivo: string;
  private cripto: ProvedorCriptografia;

  constructor(diretorioDados: string, cripto: ProvedorCriptografia = CRIPTO_FALLBACK) {
    this.arquivo = path.join(diretorioDados, 'cofre.enc');
    this.cripto = cripto;
  }

  public ler(): DadosCofre {
    if (!fs.existsSync(this.arquivo)) {
      return {};
    }
    try {
      const bruto = fs.readFileSync(this.arquivo);
      if (bruto.length === 0) return {};

      const cabecalho = bruto.subarray(0, 4).toString('utf8');
      let jsonStr: string;
      if (cabecalho === 'ENC1' && this.cripto.disponivel()) {
        jsonStr = this.cripto.descriptografar(bruto.subarray(4));
      } else if (cabecalho === 'RAW1') {
        jsonStr = bruto.subarray(4).toString('utf8');
      } else {
        jsonStr = bruto.toString('utf8');
      }

      const parsed = JSON.parse(jsonStr) as DadosCofre;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  public salvar(parcial: Partial<DadosCofre>): DadosCofre {
    const atual = this.ler();
    const proximo: DadosCofre = { ...atual, ...parcial };

    // Remove chaves explicitamente undefined
    for (const k of Object.keys(proximo) as Array<keyof DadosCofre>) {
      if (proximo[k] === undefined) {
        delete proximo[k];
      }
    }

    const dir = path.dirname(this.arquivo);
    fs.mkdirSync(dir, { recursive: true });

    const jsonStr = JSON.stringify(proximo);
    let payload: Buffer;
    if (this.cripto.disponivel()) {
      payload = Buffer.concat([Buffer.from('ENC1', 'utf8'), this.cripto.criptografar(jsonStr)]);
    } else {
      payload = Buffer.concat([Buffer.from('RAW1', 'utf8'), Buffer.from(jsonStr, 'utf8')]);
    }

    const tmp = `${this.arquivo}.tmp`;
    fs.writeFileSync(tmp, payload, { mode: 0o600 });
    fs.renameSync(tmp, this.arquivo);
    return proximo;
  }

  public limparGoogleTokens(): void {
    const atual = this.ler();
    delete atual.googleRefreshToken;
    delete atual.googleAccessToken;
    delete atual.googleTokenExpiraEm;
    delete atual.googleEmail;
    this.salvar(atual);
  }
}

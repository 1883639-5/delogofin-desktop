/**
 * Extrator de texto de faturas PDF 100% em memória (nunca salva o PDF nem a senha no disco).
 * Suporta PDFs protegidos por senha (ex.: primeiros dígitos do CPF) e rejeita PDFs escaneados.
 */

export class ErroPdfSenha extends Error {
  public readonly codigo: 'SENHA_NECESSARIA' | 'SENHA_INCORRETA';

  constructor(codigo: 'SENHA_NECESSARIA' | 'SENHA_INCORRETA', mensagem: string) {
    super(mensagem);
    this.name = 'ErroPdfSenha';
    this.codigo = codigo;
  }
}

export interface ResultadoExtracaoPdf {
  texto: string;
  totalPaginas: number;
}

export async function extrairTextoPdfEmMemoria(
  buffer: Buffer,
  senha?: string
): Promise<ResultadoExtracaoPdf> {
  // Import dinâmico do build legacy compatível com Node/Electron sem exigir worker externo
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

  const dados = new Uint8Array(buffer);
  const loadingTask = pdfjs.getDocument({
    data: dados,
    password: senha || undefined,
    useSystemFonts: true,
    disableFontFace: true,
  });

  let doc;
  try {
    doc = await loadingTask.promise;
  } catch (err) {
    const e = err as { name?: string; code?: number; message?: string };
    if (e?.name === 'PasswordException') {
      if (e.code === 2 || senha) {
        throw new ErroPdfSenha(
          'SENHA_INCORRETA',
          'Senha do PDF incorreta. Verifique os dígitos do CPF ou a senha informada pelo banco.'
        );
      }
      throw new ErroPdfSenha(
        'SENHA_NECESSARIA',
        'Esta fatura PDF está protegida por senha (geralmente os primeiros dígitos do CPF). Informe a senha para abrir.'
      );
    }
    throw new Error(
      'Não foi possível ler este arquivo PDF. Verifique se o arquivo não está corrompido.'
    );
  }

  try {
    const paginasTexto: string[] = [];

    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();

      // Agrupa itens na mesma linha (eixo Y próximo) para preservar colunas de data, descrição e valor
      const linhasMap = new Map<number, Array<{ x: number; str: string }>>();

      for (const item of content.items) {
        if (!('str' in item) || typeof item.str !== 'string') continue;
        const txt = item.str.trim();
        if (!txt) continue;

        const transform =
          'transform' in item && Array.isArray(item.transform)
            ? item.transform
            : [0, 0, 0, 0, 0, 0];
        const x = Math.round(Number(transform[4] ?? 0));
        const y = Math.round(Number(transform[5] ?? 0) / 3) * 3; // tolerância de 3pt

        const bucket = linhasMap.get(y) ?? [];
        bucket.push({ x, str: txt });
        linhasMap.set(y, bucket);
      }

      const linhasOrdenadas = Array.from(linhasMap.entries())
        .sort((a, b) => b[0] - a[0]) // Y decrescente (topo -> base)
        .map(([, itens]) =>
          itens
            .sort((a, b) => a.x - b.x)
            .map((i) => i.str)
            .join(' ')
        );

      paginasTexto.push(linhasOrdenadas.join('\n'));
    }

    const texto = paginasTexto.join('\n\n--- PAGINA ---\n\n').trim();
    const caracteresUteis = texto.replace(/\s+/g, '').length;
    const temDigitos = /\d{2,}/.test(texto);

    // Regra obrigatória (Seção 9.10): rejeitar PDF escaneado ou foto
    if (caracteresUteis < 40 || !temDigitos) {
      throw new Error(
        'Baixe a fatura em PDF pelo app ou site do banco. PDF escaneado ou foto não é aceito.'
      );
    }

    return {
      texto,
      totalPaginas: doc.numPages,
    };
  } finally {
    await loadingTask.destroy();
  }
}

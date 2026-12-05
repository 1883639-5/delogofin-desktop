/**
 * Anonimização obrigatória de texto extraído de faturas PDF antes de enviar à API do Gemini.
 * Remove CPF, número completo do cartão, agência, conta, linha digitável de boleto,
 * e-mail, telefone e linhas de endereço/titular.
 */

export interface ResultadoAnonimizacao {
  textoAnonimizado: string;
  itensRemovidos: number;
  tiposRemovidos: string[];
}

export function anonimizarTextoFatura(textoBruto: string): ResultadoAnonimizacao {
  let texto = textoBruto;
  let itensRemovidos = 0;
  const tipos = new Set<string>();

  const substituir = (regex: RegExp, reposicao: string | ((...args: string[]) => string), tipo: string) => {
    texto = texto.replace(regex, (...args) => {
      itensRemovidos += 1;
      tipos.add(tipo);
      if (typeof reposicao === 'function') {
        return reposicao(...(args as string[]));
      }
      return reposicao;
    });
  };

  // 1. Linha digitável de boleto (ex.: 23793.38128 60000.000003 00000.000400 1 84340000019990)
  substituir(
    /\b\d{5}\.\d{5}\s+\d{5}\.\d{6}\s+\d{5}\.\d{6}\s+\d\s+\d{14}\b/g,
    '[BOLETO-REMOVIDO]',
    'boleto'
  );
  // Código de barras contínuo (44 a 48 dígitos)
  substituir(/\b\d{44,48}\b/g, '[CODIGO-BARRAS-REMOVIDO]', 'boleto');

  // 2. CPF formatado (000.000.000-00) e CPF com rótulo sem pontuação
  substituir(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF-REMOVIDO]', 'cpf');
  substituir(
    /\b(CPF\s*[:-]?\s*)\d{11}\b/gi,
    (_m, prefixo) => `${prefixo}[CPF-REMOVIDO]`,
    'cpf'
  );

  // 3. Número completo de cartão (16 dígitos com espaços, traços ou pontos — mantém só 4 finais)
  substituir(
    /\b(?:\d{4}[\s.-]?){3}(\d{4})\b/g,
    (_m, ultimos4) => `**** **** **** ${ultimos4}`,
    'cartao'
  );

  // 4. Agência e Conta bancária
  substituir(
    /\b(Ag[eê]ncia|Ag\.?)\s*[:-]?\s*\d{3,6}(?:-\w)?\b/gi,
    '$1 [AGENCIA-REMOVIDA]',
    'agencia'
  );
  substituir(
    /\b(Conta(?:\s+Corrente|\s+Poupan[cç]a)?|C\/C)\s*[:-]?\s*\d{4,12}(?:-\w)?\b/gi,
    '$1 [CONTA-REMOVIDA]',
    'conta'
  );

  // 5. E-mail e telefone brasileiro
  substituir(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    '[EMAIL-REMOVIDO]',
    'email'
  );
  substituir(
    /\b(?:\+55\s?)?\(?\d{2}\)?\s?9?\d{4}-\d{4}\b/g,
    '[TELEFONE-REMOVIDO]',
    'telefone'
  );

  // 6. Linhas explícitas de titular / servidor / matrícula / PIS / endereço / CEP
  substituir(
    /\b(Matr[ií]cula|SIAPE|PIS\/PASEP|PIS|PASEP)\s*[:-]?\s*[\d.-]{4,16}\b/gi,
    '$1 [MATRICULA-REMOVIDA]',
    'matricula'
  );
  substituir(
    /^(\s*(?:Titular|Servidor|Funcion[aá]rio|Cliente|Endere[cç]o|Logradouro|CEP)\s*[:-]\s*).+$/gim,
    '$1[DADO-PESSOAL-REMOVIDO]',
    'endereco'
  );
  substituir(/\bCEP\s*[:-]?\s*\d{5}-?\d{3}\b/gi, 'CEP [REMOVIDO]', 'endereco');

  return {
    textoAnonimizado: texto,
    itensRemovidos,
    tiposRemovidos: Array.from(tipos),
  };
}

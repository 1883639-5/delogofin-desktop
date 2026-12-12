import type { TipoNovoLancamento } from '@/tipos/sync';

export const MASCARA_VALOR = 'R$ •••••';

const MESES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const MESES_CURTOS_PT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

export function formatarBRL(centavos: number): string {
  const valor = centavos / 100;
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatarBRLCompacto(centavos: number): string {
  const valor = centavos / 100;
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: Math.abs(centavos) % 100 === 0 ? 0 : 2,
  });
}

export function formatarBRLVisivel(centavos: number, ocultar: boolean): string {
  return ocultar ? MASCARA_VALOR : formatarBRL(centavos);
}

export function formatarBRLCompactoVisivel(centavos: number, ocultar: boolean): string {
  return ocultar ? MASCARA_VALOR : formatarBRLCompacto(centavos);
}

export function obterHojeLocalISO(): string {
  const agora = new Date();
  const y = agora.getFullYear();
  const m = String(agora.getMonth() + 1).padStart(2, '0');
  const d = String(agora.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Interpreta URLs de deep link disparadas pelo Widget Android 2x1:
 * ex.: `com.delogofin.mobile://novo?tipo=despesa|receita|cartao`
 */
export function interpretarDeepLinkWidget(url: string): TipoNovoLancamento | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'com.delogofin.mobile:') return null;
    const rota = `${parsed.hostname}${parsed.pathname}`.replace(/^\/+/, '');
    if (rota !== 'novo') return null;
    const tipo = parsed.searchParams.get('tipo');
    if (tipo === 'despesa' || tipo === 'receita' || tipo === 'cartao') {
      return tipo;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Converte texto digitado pelo usuário (ex.: "120,50", "120.50", "1.250,90") em centavos inteiros.
 */
export function parseCentavos(texto: string): number {
  const limpo = texto.trim().replace(/\s+/g, '').replace(/^R\$\s*/i, '');
  if (!limpo) return 0;

  let normalizado = limpo;
  if (limpo.includes(',') && limpo.includes('.')) {
    normalizado = limpo.replace(/\./g, '').replace(',', '.');
  } else if (limpo.includes(',')) {
    normalizado = limpo.replace(',', '.');
  }

  const num = Number(normalizado);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

export function formatarCentavosInput(centavos: number): string {
  if (centavos <= 0) return '';
  return (centavos / 100).toFixed(2).replace('.', ',');
}

export function formatarMesAno(mesRef: string): string {
  const [anoStr, mesStr] = mesRef.split('-');
  const ano = Number(anoStr);
  const mes = Number(mesStr);
  if (!ano || !mes || mes < 1 || mes > 12) return mesRef;
  return `${MESES_PT[mes - 1]} ${ano}`;
}

export function formatarMesCurto(mesRef: string): string {
  const [anoStr, mesStr] = mesRef.split('-');
  const mes = Number(mesStr);
  if (!mes || mes < 1 || mes > 12) return mesRef;
  return `${MESES_CURTOS_PT[mes - 1]}/${anoStr.slice(-2)}`;
}

export function deslocarMes(mesRef: string, delta: number): string {
  const [anoStr, mesStr] = mesRef.split('-');
  const ano = Number(anoStr);
  const mes = Number(mesStr);
  if (!ano || !mes) return mesRef;
  const d = new Date(ano, mes - 1 + delta, 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatarDiaMes(dataISO: string): string {
  const [, mesStr, diaStr] = dataISO.split('-');
  if (!mesStr || !diaStr) return dataISO;
  return `${diaStr}/${mesStr}`;
}

export function formatarDataExtensoDia(dataISO: string): string {
  const [, mesStr, diaStr] = dataISO.split('-');
  const mes = Number(mesStr);
  if (!mes || !diaStr || mes < 1 || mes > 12) return dataISO;
  return `${diaStr} de ${MESES_PT[mes - 1]}`;
}

export interface GradeCalendarioMes {
  espacosIniciais: number;
  totalDias: number;
}

export function obterGradeCalendario(mesRef: string): GradeCalendarioMes {
  const [anoStr, mesStr] = mesRef.split('-');
  const ano = Number(anoStr);
  const mes = Number(mesStr);
  const primeiroDia = new Date(ano, mes - 1, 1);
  const ultimoDia = new Date(ano, mes, 0);
  return {
    espacosIniciais: primeiroDia.getDay(), // 0 (Dom) .. 6 (Sáb)
    totalDias: ultimoDia.getDate(),
  };
}

export function obterSiglaBanco(banco: string, nome: string): string {
  const mapa: Record<string, string> = {
    caixa: 'CX',
    bb: 'BB',
    bradesco: 'BR',
    mercadopago: 'MP',
    nubank: 'NU',
    asaas: 'AS',
    carteira: 'R$',
    inter: 'IN',
  };
  if (mapa[banco]) return mapa[banco];
  return nome.trim().slice(0, 2).toUpperCase() || 'CT';
}

export function obterCorBanco(banco: string): string {
  const mapa: Record<string, string> = {
    caixa: '#005CA9',
    bb: '#0038A8',
    bradesco: '#CC092F',
    mercadopago: '#009EE3',
    nubank: '#820AD1',
    asaas: '#0030B9',
    carteira: '#19735B',
    inter: '#FF7A00',
  };
  return mapa[banco] || '#3b4a54';
}

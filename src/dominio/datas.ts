/**
 * Utilitários puros de datas no padrão ISO (AAAA-MM-DD) e fuso de São Paulo.
 */

const FUSO_SP = 'America/Sao_Paulo';
const ANO_MIN = 2000;
const ANO_MAX = 2100;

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

export function hojeSaoPaulo(agora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO_SP,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(agora);

  const ano = partes.find((p) => p.type === 'year')?.value ?? '2026';
  const mes = partes.find((p) => p.type === 'month')?.value ?? '01';
  const dia = partes.find((p) => p.type === 'day')?.value ?? '01';
  return `${ano}-${mes}-${dia}`;
}

export function mesAtualSaoPaulo(agora: Date = new Date()): string {
  return hojeSaoPaulo(agora).slice(0, 7);
}

export function obterUltimoDiaMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function montarDataComDiaAjustado(ano: number, mes: number, dia: number): string {
  const ultimo = obterUltimoDiaMes(ano, mes);
  const diaSeguro = Math.max(1, Math.min(dia, ultimo));
  return `${ano}-${pad2(mes)}-${pad2(diaSeguro)}`;
}

export function extrairPartesData(iso: string): { ano: number; mes: number; dia: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) {
    throw new Error(`Data inválida: "${iso}". Esperado AAAA-MM-DD.`);
  }
  const ano = Number.parseInt(match[1], 10);
  const mes = Number.parseInt(match[2], 10);
  const dia = Number.parseInt(match[3], 10);
  if (mes < 1 || mes > 12) {
    throw new Error(`Mês inválido na data: "${iso}".`);
  }
  const ultimo = obterUltimoDiaMes(ano, mes);
  if (dia < 1 || dia > ultimo) {
    throw new Error(`Dia inválido na data: "${iso}".`);
  }
  return { ano, mes, dia };
}

export function validarDataIntervalo(iso: string): boolean {
  try {
    const { ano } = extrairPartesData(iso);
    return ano >= ANO_MIN && ano <= ANO_MAX;
  } catch {
    return false;
  }
}

export function extrairPartesMes(mesRef: string): { ano: number; mes: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(mesRef);
  if (!match) {
    throw new Error(`Mês de referência inválido: "${mesRef}". Esperado AAAA-MM.`);
  }
  const ano = Number.parseInt(match[1], 10);
  const mes = Number.parseInt(match[2], 10);
  if (mes < 1 || mes > 12) {
    throw new Error(`Mês inválido: "${mesRef}".`);
  }
  return { ano, mes };
}

export function somarMeses(mesRef: string, delta: number): string {
  const { ano, mes } = extrairPartesMes(mesRef);
  const totalMeses = ano * 12 + (mes - 1) + delta;
  const novoAno = Math.floor(totalMeses / 12);
  const novoMes = ((totalMeses % 12) + 12) % 12 + 1;
  return `${novoAno}-${pad2(novoMes)}`;
}

export function diferencaEmMeses(mesInicio: string, mesFim: string): number {
  const a = extrairPartesMes(mesInicio);
  const b = extrairPartesMes(mesFim);
  return (b.ano - a.ano) * 12 + (b.mes - a.mes);
}

export function formatarDataBR(iso: string): string {
  const { ano, mes, dia } = extrairPartesData(iso);
  return `${pad2(dia)}/${pad2(mes)}/${ano}`;
}

export function formatarDataCurtaBR(iso: string): string {
  const { mes, dia } = extrairPartesData(iso);
  return `${pad2(dia)}/${MESES_CURTOS_PT[mes - 1]}`;
}

export function formatarMesAnoBR(mesRef: string): string {
  const { ano, mes } = extrairPartesMes(mesRef);
  return `${MESES_PT[mes - 1]} ${ano}`;
}

export function formatarMesCurtoBR(mesRef: string): string {
  const { ano, mes } = extrairPartesMes(mesRef);
  return `${MESES_CURTOS_PT[mes - 1]}/${ano}`;
}

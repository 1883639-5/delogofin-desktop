import { formatarMesAnoBR, somarMeses } from '@/dominio/datas';
import { IconChevronLeft, IconChevronRight } from './Icones';

interface SeletorMesProps {
  mesReferencia: string;
  onMudarMes: (novoMes: string) => void;
}

export function SeletorMes({ mesReferencia, onMudarMes }: SeletorMesProps) {
  return (
    <div className="mes-selector" role="group" aria-label="Seletor de mês">
      <button
        type="button"
        className="mes-btn"
        onClick={() => onMudarMes(somarMeses(mesReferencia, -1))}
        aria-label="Mês anterior"
      >
        <IconChevronLeft />
      </button>
      <span className="mes-label">{formatarMesAnoBR(mesReferencia)}</span>
      <button
        type="button"
        className="mes-btn"
        onClick={() => onMudarMes(somarMeses(mesReferencia, 1))}
        aria-label="Próximo mês"
      >
        <IconChevronRight />
      </button>
    </div>
  );
}

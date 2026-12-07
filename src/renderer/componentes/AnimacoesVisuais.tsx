import React, { useEffect, useRef, useState } from 'react';
import { formatarMoeda } from '@/dominio/dinheiro';

/**
 * Executa uma transição circular expansiva (estilo Embrix) a partir do ponto do clique
 * usando a View Transitions API nativa do Chromium/Electron, com fallback instantâneo.
 */
export function executarComTransicaoCircular(
  evento: React.MouseEvent | null,
  aplicarMudanca: () => void
): void {
  const reduzMovimento =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (typeof document.startViewTransition !== 'function' || !evento || reduzMovimento) {
    aplicarMudanca();
    return;
  }

  const x = evento.clientX;
  const y = evento.clientY;
  const raioFinal = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const transicao = document.startViewTransition(() => {
    aplicarMudanca();
  });

  transicao.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${raioFinal}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 460,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    })
    .catch(() => {
      // Fallback silencioso caso outra transição esteja em curso
    });
}

/**
 * Renderiza um valor em centavos animando suavemente (Count-Up) ao montar
 * ou quando o valor muda entre meses/filtros. Puramente visual.
 */
export function MoedaAnimada({
  centavos,
  prefixo = '',
  duracaoMs = 640,
  className,
}: {
  centavos: number;
  prefixo?: string;
  duracaoMs?: number;
  className?: string;
}) {
  const [exibido, setExibido] = useState<number>(0);
  const anteriorRef = useRef<number>(0);

  useEffect(() => {
    const reduzMovimento =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduzMovimento) {
      anteriorRef.current = centavos;
      setExibido(centavos);
      return;
    }

    const origem = anteriorRef.current;
    const destino = centavos;
    if (origem === destino) {
      setExibido(destino);
      return;
    }

    let rafId = 0;
    const inicio = performance.now();

    const animar = (agora: number) => {
      const t = Math.min(1, (agora - inicio) / duracaoMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const atual = Math.round(origem + (destino - origem) * eased);
      setExibido(atual);

      if (t < 1) {
        rafId = window.requestAnimationFrame(animar);
      } else {
        anteriorRef.current = destino;
      }
    };

    rafId = window.requestAnimationFrame(animar);
    return () => {
      window.cancelAnimationFrame(rafId);
      anteriorRef.current = destino;
    };
  }, [centavos, duracaoMs]);

  return (
    <span className={className}>
      {prefixo}
      {formatarMoeda(exibido)}
    </span>
  );
}

/**
 * Anel circular SVG animado (estilo Metas / Goals do Code & Chill).
 */
export function AnelProgressoSvg({
  percentual,
  tamanho = 62,
  espessura = 6,
  cor = 'var(--accent)',
}: {
  percentual: number;
  tamanho?: number;
  espessura?: number;
  cor?: string;
}) {
  const [animadoPct, setAnimadoPct] = useState(0);
  const pctSeguro = Math.max(0, Math.min(100, percentual));
  const centro = tamanho / 2;
  const raio = centro - espessura;
  const circunferencia = 2 * Math.PI * raio;
  const offset = circunferencia - (animadoPct / 100) * circunferencia;

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      setAnimadoPct(pctSeguro);
    });
    return () => window.cancelAnimationFrame(id);
  }, [pctSeguro]);

  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox={`0 0 ${tamanho} ${tamanho}`}
      style={{ flexShrink: 0 }}
      aria-hidden="true"
    >
      <circle
        cx={centro}
        cy={centro}
        r={raio}
        fill="none"
        stroke="var(--line-strong)"
        strokeWidth={espessura}
      />
      <circle
        cx={centro}
        cy={centro}
        r={raio}
        fill="none"
        stroke={cor}
        strokeWidth={espessura}
        strokeLinecap="round"
        strokeDasharray={circunferencia}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${centro} ${centro})`}
        style={{
          transition: 'stroke-dashoffset 900ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
      <text
        x={centro}
        y={centro + 4}
        textAnchor="middle"
        fill="var(--ink)"
        fontSize="12"
        fontWeight={800}
        className="num"
      >
        {Math.round(pctSeguro)}%
      </text>
    </svg>
  );
}

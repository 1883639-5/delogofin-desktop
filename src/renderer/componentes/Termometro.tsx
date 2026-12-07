import type { TermometroMes } from '@/compartilhado/tipos';
import { formatarMoeda } from '@/dominio/dinheiro';
import { MoedaAnimada } from './AnimacoesVisuais';

interface TermometroProps {
  termometro: TermometroMes;
  onLancarRenda: () => void;
}

export function Termometro({ termometro, onLancarRenda }: TermometroProps) {
  const { renda, fixas, faturas, variaveis, comprometido, sobra, noVermelho, semRenda, percentuais } =
    termometro;

  // Escala visual da barra: se estourou a renda, escala sobre comprometido para mostrar a parte hachurada
  const baseBarra = noVermelho ? Math.max(comprometido, 1) : Math.max(renda, 1);
  const wFixas = semRenda ? 0 : Math.min(100, (fixas / baseBarra) * 100);
  const wFaturas = semRenda ? 0 : Math.min(100 - wFixas, (faturas / baseBarra) * 100);
  const wVariaveis = semRenda
    ? 0
    : Math.min(100 - wFixas - wFaturas, (variaveis / baseBarra) * 100);

  // Quando no vermelho, a porção acima de 100% da renda é destacada hachurada em coral
  const limiteRendaPct = noVermelho && comprometido > 0 ? (renda / comprometido) * 100 : 100;
  const wEstourado = noVermelho ? Math.max(0, 100 - limiteRendaPct) : 0;

  // Para a barra ficar fiel ao visual quando estoura, encaixamos os 3 segmentos dentro de limiteRendaPct
  const fatorDentro = noVermelho && comprometido > 0 ? renda / comprometido : 1;

  return (
    <section className="termometro-card" aria-label="Termômetro do mês">
      <div className="termometro-topo">
        <div>
          <div className="termometro-sobra-label">
            {semRenda
              ? 'Comprometido no mês'
              : noVermelho
                ? 'Fechando no vermelho'
                : 'Sobra prevista no mês'}
          </div>
          <div
            className={`termometro-sobra-valor ${
              semRenda ? '' : noVermelho ? 'negativo' : 'positivo'
            }`}
          >
            <MoedaAnimada centavos={semRenda ? comprometido : sobra} />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {semRenda ? (
            <>
              <span className="termometro-status-chip neutro">Sem renda lançada neste mês</span>
              <button type="button" className="btn btn-pine btn-sm" onClick={onLancarRenda}>
                + Lançar renda
              </button>
            </>
          ) : noVermelho ? (
            <span className="termometro-status-chip negativo">
              {Math.round((comprometido / renda) * 100)}% da renda comprometida (+{percentuais.estourado}% acima)
            </span>
          ) : (
            <span className="termometro-status-chip positivo">
              {Math.round((comprometido / renda) * 100)}% da renda comprometida
            </span>
          )}
        </div>
      </div>

      {!semRenda && (
        <div className="termometro-bar-wrap">
          <div className="termometro-track" role="img" aria-label="Distribuição do orçamento do mês">
            <div
              className="termometro-seg fixas"
              style={{ width: `${(wFixas * fatorDentro).toFixed(2)}%` }}
              title={`Fixas: ${formatarMoeda(fixas)} (${percentuais.fixas}%)`}
            />
            <div
              className="termometro-seg faturas"
              style={{ width: `${(wFaturas * fatorDentro).toFixed(2)}%` }}
              title={`Faturas: ${formatarMoeda(faturas)} (${percentuais.faturas}%)`}
            />
            <div
              className="termometro-seg variaveis"
              style={{ width: `${(wVariaveis * fatorDentro).toFixed(2)}%` }}
              title={`Variáveis: ${formatarMoeda(variaveis)} (${percentuais.variaveis}%)`}
            />
            {noVermelho && wEstourado > 0 && (
              <>
                <div
                  className="termometro-seg estourado"
                  style={{ width: `${wEstourado.toFixed(2)}%` }}
                  title={`Excedente acima da renda: ${formatarMoeda(Math.abs(sobra))}`}
                />
                <div
                  className="termometro-meta-linha"
                  style={{ left: `${limiteRendaPct.toFixed(2)}%` }}
                  title={`Limite da renda: ${formatarMoeda(renda)}`}
                />
              </>
            )}
          </div>
        </div>
      )}

      <div className="termometro-metricas">
        <div className="metrica-box">
          <div className="metrica-rotulo">
            Renda prevista
          </div>
          <div className="metrica-valor">
            <MoedaAnimada centavos={renda} />
          </div>
          <div className="metrica-pct">Receitas do mês</div>
        </div>

        <div className="metrica-box">
          <div className="metrica-rotulo">
            <span className="dot-legenda" style={{ background: 'var(--slate-bar)' }} />
            Contas fixas
          </div>
          <div className="metrica-valor">
            <MoedaAnimada centavos={fixas} />
          </div>
          <div className="metrica-pct">{semRenda ? '—' : `${percentuais.fixas}% da renda`}</div>
        </div>

        <div className="metrica-box">
          <div className="metrica-rotulo">
            <span className="dot-legenda" style={{ background: 'var(--amber)' }} />
            Faturas do mês
          </div>
          <div className="metrica-valor">
            <MoedaAnimada centavos={faturas} />
          </div>
          <div className="metrica-pct">{semRenda ? '—' : `${percentuais.faturas}% da renda`}</div>
        </div>

        <div className="metrica-box">
          <div className="metrica-rotulo">
            <span className="dot-legenda" style={{ background: 'var(--accent)' }} />
            Variáveis (conta)
          </div>
          <div className="metrica-valor">
            <MoedaAnimada centavos={variaveis} />
          </div>
          <div className="metrica-pct">{semRenda ? '—' : `${percentuais.variaveis}% da renda`}</div>
        </div>
      </div>
    </section>
  );
}

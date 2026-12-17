import { useEffect, useState } from 'react';
import type { StatusAtualizacaoApp } from '@/compartilhado/tipos';
import { api } from '@/renderer/api';
import { IconCheck, IconSync } from '@/renderer/componentes/Icones';

interface PainelAtualizacaoAppProps {
  versaoFallback: string;
  onNotificar?: (msg: string) => void;
  onErro?: (msg: string) => void;
}

export function PainelAtualizacaoApp({
  versaoFallback,
  onNotificar,
  onErro,
}: PainelAtualizacaoAppProps) {
  const [status, setStatus] = useState<StatusAtualizacaoApp | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let ativo = true;
    void api
      .obterStatusAtualizacao()
      .then((st) => {
        if (ativo) setStatus(st);
      })
      .catch(() => undefined);

    const desinscrever = api.aoMudarStatusAtualizacao?.((st) => {
      if (ativo) setStatus(st);
    });

    return () => {
      ativo = false;
      desinscrever?.();
    };
  }, []);

  async function verificar() {
    setOcupado(true);
    try {
      const st = await api.verificarAtualizacoes();
      setStatus(st);
      if (st.estado === 'atualizado') {
        onNotificar?.(`Você já está na versão mais recente (v${st.versaoAtual}).`);
      } else if (st.estado === 'disponivel' && st.versaoDisponivel) {
        onNotificar?.(`Nova versão v${st.versaoDisponivel} encontrada!`);
      } else if (st.estado === 'erro' && st.mensagem) {
        onErro?.(st.mensagem);
      }
    } catch (err) {
      onErro?.(err instanceof Error ? err.message : 'Erro ao verificar atualizações.');
    } finally {
      setOcupado(false);
    }
  }

  async function baixar() {
    setOcupado(true);
    try {
      const st = await api.baixarAtualizacao();
      setStatus(st);
      if (st.estado === 'erro' && st.mensagem) {
        onErro?.(st.mensagem);
      }
    } catch (err) {
      onErro?.(err instanceof Error ? err.message : 'Erro ao baixar atualização.');
    } finally {
      setOcupado(false);
    }
  }

  async function instalar() {
    setOcupado(true);
    try {
      await api.instalarAtualizacao();
    } catch (err) {
      setOcupado(false);
      onErro?.(err instanceof Error ? err.message : 'Erro ao iniciar instalação.');
    }
  }

  const versaoAtual = status?.versaoAtual ?? versaoFallback;
  const estado = status?.estado ?? 'ocioso';
  const emAndamento = ocupado || estado === 'verificando' || estado === 'baixando';

  const badge = (() => {
    switch (estado) {
      case 'disponivel':
        return { classe: 'parcela', texto: `Nova v${status?.versaoDisponivel ?? ''}` };
      case 'baixando':
        return { classe: 'ajustavel', texto: `Baixando ${status?.progressoPercentual ?? 0}%` };
      case 'pronto':
        return { classe: 'essencial', texto: 'Pronta para instalar' };
      case 'atualizado':
        return { classe: 'essencial', texto: 'Atualizado' };
      case 'erro':
        return { classe: 'superfluo', texto: 'Falha na consulta' };
      default:
        return { classe: '', texto: `v${versaoAtual}` };
    }
  })();

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Atualização do Aplicativo (GitHub Releases)</h2>
          <div className="card-subtitle">
            Verifique e instale novas versões diretamente pelo DelogoFin, mantendo seus dados no SQLite
          </div>
        </div>
        <span className={`tag ${badge.classe}`}>{badge.texto}</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>
          Versão instalada: <strong style={{ color: 'var(--ink)' }}>v{versaoAtual}</strong>
          {status?.verificadoEm && (
            <> · Última verificação: {new Date(status.verificadoEm).toLocaleString('pt-BR')}</>
          )}
        </div>

        {status?.mensagem && (
          <div
            className={`banner ${
              estado === 'erro'
                ? 'erro'
                : estado === 'pronto' || estado === 'atualizado'
                  ? 'sucesso'
                  : ''
            }`}
            style={{
              background:
                estado !== 'erro' && estado !== 'pronto' && estado !== 'atualizado'
                  ? 'var(--surface-2)'
                  : undefined,
              border:
                estado !== 'erro' && estado !== 'pronto' && estado !== 'atualizado'
                  ? '1px solid var(--line)'
                  : undefined,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
              <span>{status.mensagem}</span>
              {estado === 'baixando' && (
                <div
                  style={{
                    width: '100%',
                    height: 8,
                    borderRadius: 999,
                    background: 'var(--line)',
                    overflow: 'hidden',
                    marginTop: 6,
                  }}
                >
                  <div
                    style={{
                      width: `${status.progressoPercentual}%`,
                      height: '100%',
                      background: 'var(--pine)',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
              )}
              {status.notasVersao && estado === 'disponivel' && (
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                  {status.notasVersao}
                </div>
              )}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={emAndamento}
            onClick={verificar}
          >
            <IconSync /> {estado === 'verificando' ? 'Verificando...' : 'Verificar atualizações'}
          </button>

          {estado === 'disponivel' && status?.suportado && (
            <button
              type="button"
              className="btn btn-lime"
              disabled={emAndamento}
              onClick={baixar}
            >
              Baixar v{status.versaoDisponivel}
            </button>
          )}

          {estado === 'pronto' && (
            <button
              type="button"
              className="btn btn-pine"
              disabled={ocupado}
              onClick={instalar}
            >
              <IconCheck size={15} /> Instalar e reiniciar agora
            </button>
          )}

          <a
            href={status?.urlRelease ?? 'https://github.com/1883639-5/delogofin-desktop/releases'}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
            style={{ textDecoration: 'none' }}
          >
            Ver Releases no GitHub
          </a>
        </div>
      </div>
    </section>
  );
}

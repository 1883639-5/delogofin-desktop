import { useState } from 'react';
import type { ConflitoSyncInfo } from '@/compartilhado/tipos';
import { api } from '@/renderer/api';

interface ModalConflitoSyncProps {
  conflito: ConflitoSyncInfo;
  onResolvido: () => void;
  onFechar: () => void;
}

export function ModalConflitoSync({
  conflito,
  onResolvido,
  onFechar,
}: ModalConflitoSyncProps) {
  const [processando, setProcessando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function escolher(opcao: 'usar_local' | 'usar_remoto') {
    setProcessando(true);
    setErro(null);
    try {
      await api.resolverConflitoSync(opcao);
      onResolvido();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao resolver conflito.');
    } finally {
      setProcessando(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal-panel" style={{ maxWidth: 580 }}>
        <div className="modal-header">
          <h2 className="modal-title">Conflito entre computadores detectado</h2>
        </div>

        <p style={{ margin: 0, color: 'var(--muted)' }}>
          Este computador e <strong>{conflito.dispositivoRemoto}</strong> tiveram alterações sem
          sincronizar antes. Para não perder nada, a versão que você não escolher será salva
          automaticamente em <strong>DelogoFin/backups/</strong> no seu Google Drive.
        </p>

        <div className="grid-2">
          <div className="cartao-box">
            <div style={{ fontWeight: 700 }}>Neste computador</div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              Base v{conflito.versaoLocal} (com edições pendentes)
            </div>
            <div style={{ fontSize: 13 }}>
              {conflito.resumoLocal.contas} contas · {conflito.resumoLocal.cartoes} cartões ·{' '}
              <strong>{conflito.resumoLocal.lancamentos} lançamentos</strong>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={processando}
              onClick={() => escolher('usar_local')}
            >
              Manter dados deste PC
            </button>
          </div>

          <div className="cartao-box">
            <div style={{ fontWeight: 700 }}>No Google Drive ({conflito.dispositivoRemoto})</div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              Versão v{conflito.versaoRemota} ·{' '}
              {new Date(conflito.atualizadoRemotoEm).toLocaleString('pt-BR')}
            </div>
            <div style={{ fontSize: 13 }}>
              {conflito.resumoRemoto ? (
                <>
                  {conflito.resumoRemoto.contas} contas · {conflito.resumoRemoto.cartoes} cartões ·{' '}
                  <strong>{conflito.resumoRemoto.lancamentos} lançamentos</strong>
                </>
              ) : (
                'Resumo indisponível'
              )}
            </div>
            <button
              type="button"
              className="btn btn-pine"
              disabled={processando}
              onClick={() => escolher('usar_remoto')}
            >
              Usar versão do Google Drive
            </button>
          </div>
        </div>

        {erro && <div className="banner erro">{erro}</div>}

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onFechar} disabled={processando}>
            Decidir depois (ficar local)
          </button>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { BottomSheet } from '@/componentes/BottomSheet';
import type { ModeloVisual, ModoFonteDados, TemaVisual } from '@/tipos/sync';

interface SheetSyncProps {
  aberto: boolean;
  qtdOffline: number;
  qtdAguardandoDesktop: number;
  geradoEm: string;
  ultimaSyncEm: string | null;
  fonteDados: ModoFonteDados;
  deviceId: string;
  googleConectado: boolean;
  temCredenciaisEmbutidas: boolean;
  googleEmail: string | null;
  googleClientId: string;
  googleClientSecret: string;
  sincronizando: boolean;
  erroSync: string | null;
  modelo: ModeloVisual;
  tema: TemaVisual;
  onFechar: () => void;
  onConectarGoogle: (clientId?: string, clientSecret?: string) => void;
  onImportarCodigoPareamento: (codigo: string) => void;
  onDesconectarGoogle: () => void;
  onSincronizar: () => void;
  onMudarAparencia: (modelo: ModeloVisual, tema: TemaVisual) => void;
}

function formatarHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SheetSync: React.FC<SheetSyncProps> = ({
  aberto,
  qtdOffline,
  qtdAguardandoDesktop,
  geradoEm,
  ultimaSyncEm,
  fonteDados,
  deviceId,
  googleConectado,
  temCredenciaisEmbutidas,
  googleEmail,
  googleClientId,
  googleClientSecret,
  sincronizando,
  erroSync,
  modelo,
  tema,
  onFechar,
  onConectarGoogle,
  onImportarCodigoPareamento,
  onDesconectarGoogle,
  onSincronizar,
  onMudarAparencia,
}) => {
  const [clientIdInput, setClientIdInput] = useState(googleClientId);
  const [clientSecretInput, setClientSecretInput] = useState(googleClientSecret);
  const [codigoPareamento, setCodigoPareamento] = useState('');
  const [mostrarOpcoesManuais, setMostrarOpcoesManuais] = useState(false);

  useEffect(() => {
    setClientIdInput(googleClientId);
  }, [googleClientId]);

  useEffect(() => {
    setClientSecretInput(googleClientSecret);
  }, [googleClientSecret]);

  const handleConectarManual = (e: React.FormEvent) => {
    e.preventDefault();
    onConectarGoogle(clientIdInput, clientSecretInput);
  };

  const handleConectarCodigo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!codigoPareamento.trim()) return;
    onImportarCodigoPareamento(codigoPareamento.trim());
    setCodigoPareamento('');
  };

  return (
    <BottomSheet aberto={aberto} onFechar={onFechar}>
      <h3>Sincronização Google Drive</h3>
      <p className="sheet-sub">
        Usuário único · Pasta <strong>DelogoFin/</strong> · Login único permanente
      </p>

      {erroSync && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--bad-soft)',
            color: 'var(--bad)',
            fontSize: 12,
            fontWeight: 600,
            marginBottom: 12,
          }}
        >
          {erroSync}
        </div>
      )}

      {!googleConectado ? (
        <>
          {temCredenciaisEmbutidas && !mostrarOpcoesManuais ? (
            <div>
              <button
                type="button"
                className="btn-primary"
                disabled={sincronizando}
                onClick={() => onConectarGoogle()}
              >
                {sincronizando ? 'Conectando...' : 'Entrar com Google Drive'}
              </button>
              <button
                type="button"
                onClick={() => setMostrarOpcoesManuais(true)}
                style={{
                  width: '100%',
                  marginTop: 10,
                  padding: 8,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--muted)',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Usar Código Rápido do PC ou editar Client ID
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <form
                onSubmit={handleConectarCodigo}
                className="m-sub"
                style={{ padding: 12 }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 4 }}>
                  Conexão direta com o PC (sem navegador)
                </div>
                <p style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 8 }}>
                  No DelogoFin Desktop, vá em <strong>Configurações → Google Drive</strong>, copie o{' '}
                  <strong>Código Rápido p/ o Celular</strong> e cole abaixo:
                </p>
                <div className="field" style={{ marginBottom: 8 }}>
                  <input
                    type="text"
                    placeholder="DFMOB1:..."
                    value={codigoPareamento}
                    onChange={(e) => setCodigoPareamento(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={sincronizando || !codigoPareamento.trim()}
                >
                  {sincronizando ? 'Conectando...' : 'Conectar pelo Código do PC'}
                </button>
              </form>

              <form onSubmit={handleConectarManual}>
                <div className="field">
                  <label htmlFor="sync-client-id">Google Cloud Client ID</label>
                  <input
                    id="sync-client-id"
                    type="text"
                    placeholder="123456789-xxxx.apps.googleusercontent.com"
                    value={clientIdInput}
                    onChange={(e) => setClientIdInput(e.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="sync-client-secret">Client Secret</label>
                  <input
                    id="sync-client-secret"
                    type="password"
                    placeholder="GOCSPX-..."
                    value={clientSecretInput}
                    onChange={(e) => setClientSecretInput(e.target.value)}
                  />
                </div>

                <button type="submit" className="btn-primary" disabled={sincronizando}>
                  {sincronizando ? 'Conectando...' : 'Entrar com Google Drive'}
                </button>

                {temCredenciaisEmbutidas && (
                  <button
                    type="button"
                    onClick={() => setMostrarOpcoesManuais(false)}
                    style={{
                      width: '100%',
                      marginTop: 8,
                      padding: 6,
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--muted)',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Voltar ao login de 1 toque
                  </button>
                )}
              </form>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="m-sub" style={{ padding: 12, marginBottom: 12 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                marginBottom: 6,
              }}
            >
              <span style={{ color: 'var(--muted)' }}>Conta Google</span>
              <strong style={{ maxWidth: '62%', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {googleEmail ?? 'Conectada'}
              </strong>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                marginBottom: 6,
              }}
            >
              <span style={{ color: 'var(--muted)' }}>resumo-mobile.json</span>
              <strong>
                {fonteDados === 'drive'
                  ? `Drive · ${formatarHora(geradoEm)}`
                  : `Demo · ${formatarHora(geradoEm)}`}
              </strong>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                marginBottom: 6,
              }}
            >
              <span style={{ color: 'var(--muted)' }}>Fila offline / Aguardando PC</span>
              <strong
                style={{
                  color:
                    qtdOffline > 0 || qtdAguardandoDesktop > 0
                      ? 'var(--warn)'
                      : 'var(--good)',
                }}
              >
                {qtdOffline} offline · {qtdAguardandoDesktop} no PC
              </strong>
            </div>

            {ultimaSyncEm && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 11,
                  marginBottom: 4,
                }}
              >
                <span style={{ color: 'var(--muted)' }}>Última sincronização</span>
                <span className="num">{formatarHora(ultimaSyncEm)}</span>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
              <span style={{ color: 'var(--muted)' }}>Dispositivo</span>
              <span className="num">{deviceId}</span>
            </div>
          </div>

          <button
            type="button"
            className="btn-primary"
            onClick={onSincronizar}
            disabled={sincronizando}
          >
            {sincronizando ? 'Sincronizando...' : 'Sincronizar com Google Drive agora'}
          </button>

          <button
            type="button"
            onClick={onDesconectarGoogle}
            style={{
              width: '100%',
              marginTop: 8,
              padding: 9,
              borderRadius: 12,
              border: '1px solid var(--line)',
              background: 'transparent',
              color: 'var(--muted)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Desconectar conta Google
          </button>
        </>
      )}

      <div style={{ marginTop: 18 }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: 'var(--muted)',
            marginBottom: 8,
          }}
        >
          Aparência (Desktop v1.4.0)
        </div>

        <div className="appearance-grid" style={{ marginBottom: 8 }}>
          <button
            type="button"
            className={`option-card-btn ${modelo === 'fusao' ? 'active' : ''}`}
            onClick={() => onMudarAparencia('fusao', tema)}
          >
            Fusão DelogoFin
          </button>
          <button
            type="button"
            className={`option-card-btn ${modelo === 'embrix' ? 'active' : ''}`}
            onClick={() => onMudarAparencia('embrix', tema)}
          >
            Embrix
          </button>
        </div>

        <div className="appearance-grid">
          <button
            type="button"
            className={`option-card-btn ${tema === 'escuro' ? 'active' : ''}`}
            onClick={() => onMudarAparencia(modelo, 'escuro')}
          >
            Modo Escuro
          </button>
          <button
            type="button"
            className={`option-card-btn ${tema === 'claro' ? 'active' : ''}`}
            onClick={() => onMudarAparencia(modelo, 'claro')}
          >
            Modo Claro
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};

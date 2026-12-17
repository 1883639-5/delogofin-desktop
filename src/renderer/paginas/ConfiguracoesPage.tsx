import React, { useEffect, useState } from 'react';
import type { StatusIaConfig } from '@/compartilhado/api';
import type {
  BackupRemotoInfo,
  ConfiguracaoUsuario,
  StatusSyncInfo,
} from '@/compartilhado/tipos';
import { formatarMoedaSemSimbolo, parsearCentavos } from '@/dominio/dinheiro';
import { api } from '@/renderer/api';
import { IconHistory, IconSync } from '@/renderer/componentes/Icones';
import { PainelAtualizacaoApp } from '@/renderer/componentes/PainelAtualizacaoApp';
import { VERSAO_ATUAL_SISTEMA } from '@/renderer/paginas/AtualizacoesPage';

interface ConfiguracoesPageProps {
  config: ConfiguracaoUsuario;
  statusSync: StatusSyncInfo | null;
  onAtualizado: (msg: string) => void;
  onErro: (msg: string) => void;
  onAbrirConflito: () => void;
  onIrAtualizacoes?: () => void;
  modeloVisual?: 'embrix' | 'fusao';
  onMudarModeloVisual?: (modelo: 'embrix' | 'fusao', ev?: React.MouseEvent) => void;
}

export function ConfiguracoesPage({
  config,
  statusSync,
  onAtualizado,
  onErro,
  onAbrirConflito,
  onIrAtualizacoes,
  modeloVisual = 'fusao',
  onMudarModeloVisual,
}: ConfiguracoesPageProps) {
  const [nome, setNome] = useState(config.nome);
  const [nomePc, setNomePc] = useState(config.nomeDispositivo);
  const [rendaTexto, setRendaTexto] = useState(formatarMoedaSemSimbolo(config.rendaReferencia));
  const [limiteIaUsd, setLimiteIaUsd] = useState((config.limiteMensalIaUsdCents / 100).toFixed(2));

  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [backups, setBackups] = useState<BackupRemotoInfo[]>([]);
  const [carregandoBackups, setCarregandoBackups] = useState(false);
  const [ocupadoSync, setOcupadoSync] = useState(false);

  const [statusIa, setStatusIa] = useState<StatusIaConfig | null>(null);
  const [geminiKey, setGeminiKey] = useState('');
  const [salvandoIa, setSalvandoIa] = useState(false);

  const [pareamentoMobile, setPareamentoMobile] = useState<{
    clientId: string;
    clientSecret: string;
    email: string | null;
    codigoPareamento: string | null;
  } | null>(null);

  async function revelarPareamentoMobile() {
    try {
      const info = await api.obterPareamentoMobile();
      setPareamentoMobile(info);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao ler credenciais para o Mobile.');
    }
  }

  async function copiarTexto(valor: string, rotulo: string) {
    try {
      await navigator.clipboard.writeText(valor);
      onAtualizado(`${rotulo} copiado para a área de transferência!`);
    } catch {
      onErro('Não foi possível copiar automaticamente.');
    }
  }

  useEffect(() => {
    void api.obterStatusIa().then(setStatusIa).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (statusSync?.conectado) {
      setCarregandoBackups(true);
      void api
        .listarBackupsRemotos()
        .then(setBackups)
        .catch(() => setBackups([]))
        .finally(() => setCarregandoBackups(false));
    } else {
      setBackups([]);
    }
  }, [statusSync?.conectado, statusSync?.ultimaSyncEm]);

  async function salvarPerfil(e: React.FormEvent) {
    e.preventDefault();
    try {
      const renda = parsearCentavos(rendaTexto) ?? 0;
      const limiteCents = Math.round(Number.parseFloat(limiteIaUsd.replace(',', '.')) * 100);
      await api.atualizarConfig({
        nome,
        nomeDispositivo: nomePc,
        rendaReferencia: Math.max(0, renda),
        limiteMensalIaUsdCents: Number.isFinite(limiteCents) && limiteCents >= 50 ? limiteCents : 300,
      });
      onAtualizado('Configurações salvas.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    }
  }

  async function salvarCredenciaisGoogle(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.salvarCredenciaisGoogle({
        clientId,
        clientSecret: clientSecret || undefined,
      });
      setClientId('');
      setClientSecret('');
      onAtualizado('Credenciais Google salvas com segurança no cofre do Windows.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao salvar Client ID do Google.');
    }
  }

  async function conectarDrive() {
    setOcupadoSync(true);
    try {
      await api.conectarGoogleDrive();
      onAtualizado('Google Drive conectado e sincronizado!');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Não foi possível conectar ao Google Drive.');
    } finally {
      setOcupadoSync(false);
    }
  }

  async function sincronizarAgora() {
    setOcupadoSync(true);
    try {
      const st = await api.sincronizarAgora();
      if (st.estado === 'conflito') {
        onAbrirConflito();
      } else if (st.estado === 'erro' && st.mensagemErro) {
        onErro(st.mensagemErro);
      } else {
        onAtualizado('Sincronização concluída com o Google Drive.');
      }
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro na sincronização.');
    } finally {
      setOcupadoSync(false);
    }
  }

  async function desconectarDrive() {
    if (!window.confirm('Desconectar este computador do Google Drive? Os dados locais continuam salvos.')) {
      return;
    }
    try {
      await api.desconectarGoogleDrive();
      onAtualizado('Google Drive desconectado neste computador.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao desconectar.');
    }
  }

  async function restaurarBackup(b: BackupRemotoInfo) {
    if (
      !window.confirm(
        `Restaurar o backup "${b.nome}"? Uma cópia de segurança do estado atual será salva antes no Drive.`
      )
    ) {
      return;
    }
    setOcupadoSync(true);
    try {
      await api.restaurarBackupRemoto(b.id);
      onAtualizado('Backup restaurado com sucesso.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao restaurar backup.');
    } finally {
      setOcupadoSync(false);
    }
  }

  async function salvarChaveGemini(e: React.FormEvent) {
    e.preventDefault();
    setSalvandoIa(true);
    try {
      const st = await api.salvarChaveGemini(geminiKey);
      setStatusIa(st);
      setGeminiKey('');
      onAtualizado('Chave da API Gemini (Pay-as-you-go) salva no cofre do Windows.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao salvar chave Gemini.');
    } finally {
      setSalvandoIa(false);
    }
  }

  async function removerChaveGemini() {
    try {
      const st = await api.removerChaveGemini();
      setStatusIa(st);
      onAtualizado('Chave Gemini removida.');
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao remover chave.');
    }
  }

  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Configurações</h1>
          <div className="page-subtitle">
            Perfil local, sincronização entre PC A e PC B via Google Drive e API Gemini (Pay-as-you-go)
          </div>
        </div>
        {onIrAtualizacoes && (
          <div className="header-actions">
            <button type="button" className="btn btn-sm" onClick={onIrAtualizacoes}>
              <IconHistory size={15} /> Versão v{VERSAO_ATUAL_SISTEMA} · Ver atualizações
            </button>
          </div>
        )}
      </header>

      {onMudarModeloVisual && (
        <section className="card">
          <div className="card-header" style={{ marginBottom: 12 }}>
            <div>
              <h2 className="card-title">Aparência e Modelo de Design</h2>
              <div className="card-subtitle">
                Alterne instantaneamente entre os dois modelos visuais modernos (também disponível na barra superior)
              </div>
            </div>
          </div>

          <div className="grid-2">
            <button
              type="button"
              className="conta-item"
              style={{
                textAlign: 'left',
                borderColor: modeloVisual === 'embrix' ? 'var(--accent)' : undefined,
                borderWidth: modeloVisual === 'embrix' ? 2 : 1,
              }}
              onClick={(ev) => onMudarModeloVisual('embrix', ev)}
            >
              <div
                className="lanc-cat-dot"
                style={{ background: '#FF5B1F', color: '#FFFFFF', fontWeight: 800 }}
              >
                E
              </div>
              <div className="conta-info">
                <div className="lanc-desc-linha">
                  <span className="conta-nome">1. Modelo Embrix</span>
                  {modeloVisual === 'embrix' && <span className="tag parcela">Ativo</span>}
                </div>
                <div className="conta-meta">
                  Carvão studio profundo + Laranja Vermilion vibrante (#FF5B1F)
                </div>
              </div>
            </button>

            <button
              type="button"
              className="conta-item"
              style={{
                textAlign: 'left',
                borderColor: modeloVisual === 'fusao' ? 'var(--accent)' : undefined,
                borderWidth: modeloVisual === 'fusao' ? 2 : 1,
              }}
              onClick={(ev) => onMudarModeloVisual('fusao', ev)}
            >
              <div
                className="lanc-cat-dot"
                style={{ background: '#19735B', color: '#D4F06A', fontWeight: 800 }}
              >
                D+
              </div>
              <div className="conta-info">
                <div className="lanc-desc-linha">
                  <span className="conta-nome">4. Fusão DelogoFin</span>
                  {modeloVisual === 'fusao' && <span className="tag essencial">Ativo</span>}
                </div>
                <div className="conta-meta">
                  Esmeralda &amp; Lima com superfícies translúcidas e brilho ambiente
                </div>
              </div>
            </button>
          </div>
        </section>
      )}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Sincronização Google Drive (PC A ↔ PC B)</h2>
              <div className="card-subtitle">
                Pasta isolada <code>DelogoFin/</code> · Escopo mínimo <code>drive.file</code>
              </div>
            </div>
          </div>

          {statusSync?.estado === 'conflito' && (
            <div className="banner erro" style={{ marginBottom: 14 }}>
              <span>Conflito entre computadores detectado.</span>
              <button type="button" className="btn btn-sm btn-primary" onClick={onAbrirConflito}>
                Resolver agora
              </button>
            </div>
          )}

          {statusSync?.mensagemErro && statusSync.estado !== 'conflito' && (
            <div
              className="banner erro"
              style={{
                marginBottom: 14,
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              <div>{statusSync.mensagemErro}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <a
                  href={
                    statusSync.mensagemErro.match(/https:\/\/[^\s),]+/)?.[0] ??
                    'https://console.cloud.google.com/apis/library/drive.googleapis.com'
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm btn-primary"
                  style={{ textDecoration: 'none' }}
                >
                  1. Ativar Google Drive API no Google Cloud
                </a>
                {statusSync.clientIdConfigurado && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={ocupadoSync}
                    onClick={conectarDrive}
                  >
                    2. Reconectar e marcar permissão do Drive
                  </button>
                )}
              </div>
            </div>
          )}

          {statusSync?.conectado ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="banner sucesso">
                <div>
                  <strong>Conectado:</strong> {statusSync.emailGoogle ?? 'Conta Google'}
                  <div style={{ fontSize: 12, marginTop: 2 }}>
                    Versão local: v{statusSync.versaoLocal}
                    {statusSync.ultimaSyncEm && (
                      <> · Último sync: {new Date(statusSync.ultimaSyncEm).toLocaleString('pt-BR')}</>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-pine"
                  disabled={ocupadoSync}
                  onClick={sincronizarAgora}
                >
                  <IconSync /> {ocupadoSync ? 'Sincronizando...' : 'Sincronizar agora'}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={ocupadoSync}
                  onClick={conectarDrive}
                >
                  Reconectar e autorizar
                </button>
                <button type="button" className="btn btn-danger" onClick={desconectarDrive}>
                  Desconectar
                </button>
              </div>

              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: 'var(--surface-2)',
                  border: '1px solid var(--line)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13 }}>
                  Conectar DelogoFin Mobile (Android)
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Copie o Código Rápido para conectar o celular direto sem login no navegador, ou copie o Client ID / Secret para configurar nos Secrets do GitHub.
                </div>
                {!pareamentoMobile ? (
                  <div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={revelarPareamentoMobile}
                    >
                      Gerar Código Rápido e ver IDs do Google
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {pareamentoMobile.codigoPareamento && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() =>
                            copiarTexto(
                              pareamentoMobile.codigoPareamento!,
                              'Código Rápido Mobile'
                            )
                          }
                        >
                          Copiar Código Rápido p/ o Celular (DFMOB1)
                        </button>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {pareamentoMobile.clientId && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            copiarTexto(pareamentoMobile.clientId, 'GOOGLE_CLIENT_ID')
                          }
                        >
                          Copiar GOOGLE_CLIENT_ID
                        </button>
                      )}
                      {pareamentoMobile.clientSecret && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            copiarTexto(pareamentoMobile.clientSecret, 'GOOGLE_CLIENT_SECRET')
                          }
                        >
                          Copiar GOOGLE_CLIENT_SECRET
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setPareamentoMobile(null)}
                      >
                        Ocultar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>
                  Backups automáticos no Drive (últimos 10)
                </div>
                {carregandoBackups ? (
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Carregando backups...</div>
                ) : backups.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    Nenhum backup listado ainda.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                    {backups.map((b) => (
                      <div
                        key={b.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'var(--surface-2)',
                          border: '1px solid var(--line)',
                          fontSize: 12.5,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {b.nome}
                          </div>
                          <div style={{ color: 'var(--muted)', fontSize: 11.5 }}>
                            {new Date(b.criadoEm).toLocaleString('pt-BR')} ·{' '}
                            {Math.max(1, Math.round(b.tamanhoBytes / 1024))} KB
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={ocupadoSync}
                          onClick={() => restaurarBackup(b)}
                        >
                          Restaurar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                Informe o <strong>Client ID (App Desktop)</strong> do Google Cloud (guia em{' '}
                <code>docs/configurar-google-drive.md</code>) e clique em conectar. Você só faz isso
                uma vez em cada computador.
              </p>

              <form className="form-grid" onSubmit={salvarCredenciaisGoogle}>
                <div className="field">
                  <label htmlFor="g-cid">
                    Google OAuth Client ID{' '}
                    {statusSync?.clientIdConfigurado && (
                      <span style={{ color: 'var(--pine)' }}>(já configurado)</span>
                    )}
                  </label>
                  <input
                    id="g-cid"
                    className="input"
                    placeholder="123456789-xxxx.apps.googleusercontent.com"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="g-csec">Client Secret (se exigido pelo Google Cloud)</label>
                  <input
                    id="g-csec"
                    type="password"
                    className="input"
                    placeholder="Opcional"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="submit" className="btn">
                    Salvar credenciais
                  </button>
                  <button
                    type="button"
                    className="btn btn-pine"
                    disabled={!statusSync?.clientIdConfigurado || ocupadoSync}
                    onClick={conectarDrive}
                  >
                    {ocupadoSync ? 'Abrindo Google...' : 'Entrar com Google Drive'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Perfil e este computador</h2>
                <div className="card-subtitle">Nome usado para identificar alterações entre PC A e PC B</div>
              </div>
            </div>

            <form className="form-grid" onSubmit={salvarPerfil}>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="cfg-nome">Seu nome</label>
                  <input
                    id="cfg-nome"
                    className="input"
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="cfg-pc">Nome deste PC</label>
                  <input
                    id="cfg-pc"
                    className="input"
                    placeholder="Ex.: PC Casa / Notebook"
                    value={nomePc}
                    onChange={(e) => setNomePc(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="cfg-renda">Renda mensal de referência (R$)</label>
                  <input
                    id="cfg-renda"
                    className="input"
                    value={rendaTexto}
                    onChange={(e) => setRendaTexto(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cfg-limite-ia">Teto mensal da IA (US$)</label>
                  <input
                    id="cfg-limite-ia"
                    className="input"
                    value={limiteIaUsd}
                    onChange={(e) => setLimiteIaUsd(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary">
                  Salvar perfil
                </button>
              </div>
            </form>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Consultor de IA — Google Gemini (Pay-as-you-go)</h2>
                <div className="card-subtitle">
                  Chave guardada no cofre criptografado do Windows (nunca vai para o Drive)
                </div>
              </div>
              <span className={`tag ${statusIa?.chaveConfigurada ? 'essencial' : 'ajustavel'}`}>
                {statusIa?.chaveConfigurada ? 'Chave ativa' : 'Pendente'}
              </span>
            </div>

            <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--muted)' }}>
              Use uma chave do <strong>Google AI Studio com faturamento Pay-as-you-go ativo</strong>{' '}
              (assim o Google não utiliza seus dados financeiros para treinar modelos).
              {statusIa && (
                <>
                  {' '}
                  Consumo neste mês:{' '}
                  <strong>
                    US$ {(statusIa.gastoMesAtualUsdCents / 100).toFixed(4)} / US${' '}
                    {(statusIa.limiteMensalUsdCents / 100).toFixed(2)}
                  </strong>
                  .
                </>
              )}
            </p>

            <form className="form-grid" onSubmit={salvarChaveGemini}>
              <div className="field">
                <label htmlFor="cfg-gemini">GEMINI_API_KEY</label>
                <input
                  id="cfg-gemini"
                  type="password"
                  className="input"
                  placeholder={
                    statusIa?.chaveConfigurada
                      ? '•••••••••••••••••••• (informe nova para substituir)'
                      : 'AIzaSy...'
                  }
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-primary" disabled={salvandoIa}>
                  {salvandoIa ? 'Salvando...' : 'Salvar chave Gemini'}
                </button>
                {statusIa?.chaveConfigurada && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={removerChaveGemini}
                  >
                    Remover chave
                  </button>
                )}
              </div>
            </form>
          </section>

          <PainelAtualizacaoApp
            versaoFallback={VERSAO_ATUAL_SISTEMA}
            onNotificar={onAtualizado}
            onErro={onErro}
          />
        </div>
      </div>
    </>
  );
}

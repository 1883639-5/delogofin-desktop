# Guia de Configuração — Google Drive (PC A ↔ PC B) e Gemini (Pay-as-you-go)

Tudo no **DelogoFin Desktop** roda 100% no ecossistema Google + seu computador local. Não há Supabase, Vercel nem banco de terceiros.

---

## Parte 1 — Conectar o Google Drive (leva ~5 minutos, 100% gratuito)

Você só precisa criar a credencial uma única vez no Google Cloud e usá-la no PC A e no PC B.

1. Acesse [Google Cloud Console](https://console.cloud.google.com/) com a sua conta Google pessoal.
2. Crie um projeto novo (ex.: `DelogoFin-Pessoal`).
3. No menu lateral, vá em **APIs e serviços → Biblioteca**, procure por **Google Drive API** e clique em **Ativar**.
4. Vá em **APIs e serviços → Tela de permissão OAuth (Google Auth Platform → Público-alvo)**:
   - Tipo de usuário: **Externo** (em modo **Teste** — não precisa publicar na loja nem passar por revisão do Google!).
   - Em **Usuários de teste**, adicione o **seu e-mail do Gmail**.
   - Escopos: `https://www.googleapis.com/auth/drive.file` e `userinfo.email`.
5. Vá em **Clientes (Credenciais) → Criar credencial → ID do cliente OAuth**:
   - Tipo de aplicativo: **App para computador (Desktop app)**.
   - Nome: `DelogoFin Windows`.
6. Copie o **Client ID** (e o **Client Secret**, se exibido).
7. No **DelogoFin**, abra **Configurações → Sincronização Google Drive**:
   - Cole o Client ID (e Client Secret) e clique em **Salvar credenciais**.
   - Clique em **Entrar com Google Drive**, autorize no navegador e pronto!
8. Repita o passo 7 no **PC B** usando o mesmo Client ID e a mesma conta Google: ele baixará automaticamente o banco `DelogoFin/delogofin.db` do seu Drive.

> **Privacidade:** O escopo `drive.file` limita o DelogoFin exclusivamente aos arquivos que o próprio app cria dentro da pasta `DelogoFin/`. Ele não consegue ler nenhum outro arquivo do seu Google Drive.

---

## Parte 2 — Chave da API do Google Gemini (Pay-as-you-go)

Para as Etapas 2 (leitura de faturas PDF) e 3 (Consultor de IA rígido e plano de alocação):

1. Acesse [Google AI Studio](https://aistudio.google.com/) com a mesma conta Google.
2. Associe uma conta de faturamento (**Pay-as-you-go**) ao seu projeto Google Cloud para garantir a política de privacidade (no plano pago, o Google **não usa** seus dados para treinar modelos).
3. Gere uma API Key (`AIzaSy...`).
4. No **DelogoFin**, abra **Configurações → Consultor de IA — Google Gemini** e salve a chave. Ela fica criptografada no cofre nativo do Windows (DPAPI) e **nunca** é enviada ao Google Drive.

---

## Parte 3 — Gerar o instalador do Windows (`.exe`)

- **Via GitHub Actions (mais prático):** suba este repositório para o GitHub (pode ser privado), vá na aba **Actions → Build Windows Installer (.exe) → Run workflow** e baixe o `.exe` pronto na seção *Artifacts*.
- **Localmente no Windows:** com Node.js 22 instalado, execute:
  ```bash
  npm install
  npm run build:win
  ```
  O instalador ficará em `release/`.

---

## Parte 4 — Conectar o DelogoFin Mobile (Android `.apk`)

O aplicativo Android usa **exatamente o mesmo projeto do Google Cloud** e a mesma pasta `DelogoFin/` no seu Google Drive pessoal (`resumo-mobile.json` gerado pelo Desktop e `fila-mobile.json` gravada pelo Mobile).

1. No [Google Cloud Console](https://console.cloud.google.com/) do seu projeto `DelogoFin-Pessoal`, confirme que o seu e-mail do Gmail está listado em **Público-alvo → Usuários de teste**.
2. Em **Clientes (Credenciais) → Criar credencial → ID do cliente OAuth**, crie/utilize o cliente OAuth para o fluxo PKCE com redirect `com.delogofin.mobile:/oauth2redirect`.
3. No **DelogoFin Desktop**, faça uma sincronização com o Google Drive para publicar o arquivo inicial `DelogoFin/resumo-mobile.json`.
4. No **DelogoFin Mobile**, toque na pílula no topo direito (**Conectar** / **Drive OK**), cole o **Client ID** e toque em **Conectar com Google Drive**.
5. A partir daí, lançamentos, baixas (*Pagar agora* / *Recebido*), aportes em metas e pagamentos de parcelas feitos no celular ficam salvos offline na fila local e são aplicados no Desktop na próxima sincronização.

<p align="center">
  <img src="docs/assets/banner-github.jpg" alt="DelogoFin — Controle Financeiro 100% Local para Windows e Android" width="100%" />
</p>

<h1 align="center">DelogoFin</h1>

<p align="center">
  <strong>Controle financeiro pessoal 100% local, sem mensalidade e sem servidores de terceiros.</strong><br/>
  Seus dados ficam no seu computador (<strong>SQLite</strong>) e sincronizam com segurança entre <strong>PC A ↔ PC B ↔ Android</strong> usando apenas o <strong>seu próprio Google Drive</strong>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-0F1519?style=for-the-badge&logo=windows&logoColor=D4F06A" alt="Windows" />
  <img src="https://img.shields.io/badge/Android-APK%20Nativo-19735B?style=for-the-badge&logo=android&logoColor=FFFFFF" alt="Android" />
  <img src="https://img.shields.io/badge/Banco-SQLite%20Local-0F1519?style=for-the-badge&logo=sqlite&logoColor=D4F06A" alt="SQLite Local" />
  <img src="https://img.shields.io/badge/Sync-Google%20Drive%20Pessoal-19735B?style=for-the-badge&logo=googledrive&logoColor=FFFFFF" alt="Google Drive" />
  <img src="https://img.shields.io/badge/Auto--Update-GitHub%20Releases-0F1519?style=for-the-badge&logo=github&logoColor=D4F06A" alt="Auto Update" />
</p>

<p align="center">
  <a href="https://github.com/1883639-5/delogofin-desktop/releases/latest"><strong>⬇️ Baixar Última Versão (Windows .exe & Android .apk)</strong></a>
  &nbsp;·&nbsp;
  <a href="#-como-funciona-o-sistema">Como funciona</a>
  &nbsp;·&nbsp;
  <a href="#-funcionalidades-principais">Funcionalidades</a>
  &nbsp;·&nbsp;
  <a href="#-tutorial-como-sincronizar-com-seu-google-drive-pessoal">Tutorial Google Drive</a>
</p>

---

## ⬇️ Download e Instalação

Acesse a página de [**Releases do GitHub**](https://github.com/1883639-5/delogofin-desktop/releases/latest) e baixe o arquivo para o seu dispositivo:

| Plataforma | Arquivo na Release | Como instalar |
| :--- | :--- | :--- |
| **Windows (Recomendado)** | `DelogoFin Setup X.Y.Z.exe` | Execute o instalador. **Suporta atualização automática dentro do próprio aplicativo!** |
| **Windows (Portátil)** | `DelogoFin X.Y.Z.exe` | Execute direto sem instalar. |
| **Android** | `DelogoFin-Mobile.apk` | Baixe no celular e toque para instalar (autorize *"Instalar apps desconhecidos"* se solicitado). |

> **Aviso sobre o Windows SmartScreen:** Como o DelogoFin é um projeto independente e gratuito (sem certificado comercial pago da Microsoft), na primeira execução o Windows pode exibir *"O Windows protegeu o computador"*. Clique em **Mais informações → Executar assim mesmo**.
>
> **Atualizações automáticas:** Após instalar pelo `DelogoFin Setup.exe`, sempre que sair uma versão nova basta abrir **Configurações → Atualização do Aplicativo → Verificar atualizações** para baixar e instalar sem perder nenhum dado.

---

## 🧠 Como funciona o sistema

O DelogoFin foi projetado com a filosofia **Local-First & Privacidade Total**:

```text
┌──────────────────────────────┐        Google Drive Pessoal        ┌──────────────────────────┐
│     DelogoFin Desktop        │          (pasta DelogoFin/)        │    DelogoFin Mobile      │
│   Windows · SQLite Local     │ ─────────────────────────────────► │  Android · Modo Offline  │
│                              │  • delogofin.db (snapshot atômico) │                          │
│  • Banco local em %APPDATA%  │  • backups/ (rotação de 10 cópias) │  • Lê resumo-mobile.json │
│  • Importação OFX / CSV / PDF│  • resumo-mobile.json              │  • Grava fila-mobile.json│
│  • Estatísticas & Consultor  │ ◄───────────────────────────────── │  • Widget 2×1 na Home    │
└──────────────────────────────┘   Absorção segura sem corromper    └──────────────────────────┘
```

- **Zero servidores intermediários:** nenhum dado financeiro passa por banco externo (sem Supabase, sem Firebase, sem assinatura mensal).
- **Segurança de ponta a ponta:** credenciais OAuth e chave opcional da IA ficam criptografadas no cofre nativo do Windows (`DPAPI / safeStorage`) e **nunca** são enviadas para o Google Drive.
- **Sync anti-corrupção:** o banco SQLite é exportado com `VACUUM INTO`, validado com `SHA-256` e `PRAGMA integrity_check`, com detecção de conflitos entre PCs e rotação automática dos **últimos 10 backups** no seu Drive.
- **Mobile seguro e leve:** o app Android nunca altera o arquivo `.db` diretamente — ele lê o resumo em tempo real (`resumo-mobile.json`) e envia seus lançamentos unitários, baixas e aportes por uma fila segura (`fila-mobile.json`), funcionando inclusive **offline**.

---

## ✨ Funcionalidades Principais

### 💻 DelogoFin Desktop (Windows)
- **Termômetro do Mês:** enxergue antes de gastar quanto da sua renda já está comprometido entre contas fixas, faturas de cartão e despesas variáveis — destacando estouros visualmente.
- **Contas Bancárias, Carteira e Cartões de Crédito:**
  - Controle todas as contas bancárias + **Conta Carteira** (dinheiro em espécie), com conferência de saldo sem dupla contagem.
  - Cartões com fechamento/vencimento exatos, parcelamentos (1× a 48×), estornos nativos, limite comprometido considerando **todas as parcelas futuras** e gerenciador completo de faturas.
- **Extrato Inteligente com Filtro por Conta e Cartão:** filtre por tipo (*Fixas, Parceladas, Variáveis, Receitas, Transferências*), por busca textual e **isoladamente por banco, carteira ou cartão de crédito**.
- **Calendário Financeiro (Mês, Semana e Dia):** visualize vencimentos, receitas e compras por cores, com botões **`Pagar agora`** e **`Recebido`** (escolhendo conta e data) e exibição limpa de parceladas apenas na data da compra.
- **Importação Drag & Drop e Conciliação:**
  - **OFX brasileiro** (Caixa, BB, Bradesco, etc.), **CSV** com mapeador visual salvo por banco e **faturas em PDF** com anonimização local obrigatória de dados sensíveis.
  - Módulo dedicado para **Contracheque (Olerite) e Empréstimos Consignados**.
- **Estatísticas, Pizza Interativa, Meu Desempenho e Projeção de 6 Meses:**
  - Gráficos mensais e anuais animados, comparativo de categorias, clique em qualquer categoria para ver a lista exata de lançamentos, **Score de Saúde Financeira**, Patrimônio Líquido e projeção gratuita de 6 meses.
- **Dívidas (Método Avalanche) & Metas Financeiras:** simulador de economia de juros, metas com anéis de progresso e aportes em 1 clique.
- **Consultor de IA (Opcional — Google Gemini Pay-as-you-go):** diagnóstico numérico anti-alucinação, auditoria de assinaturas e **Plano de Alocação da Renda** (*"Recebi R$ X — o que pagar agora?"*).
- **2 Modelos Visuais + Claro/Escuro:** alterne instantaneamente entre **Fusão DelogoFin** (Esmeralda & Lima) e **Embrix** (Carvão Studio & Laranja Vermilion) em modo Claro ou Escuro.

### 📱 DelogoFin Mobile (Android)
- **4 Abas focadas no dia a dia:** **Início** (saldo, termômetro, alertas com *Pagar agora* e carrossel de contas/cartões), **Calendário**, **Dívidas & Metas** (*+ Aportar* e *Pagar parcela*) e **Extrato**.
- **Lançamento Rápido (`+`):** lance despesas, receitas, compras parceladas no cartão ou transferências em segundos — com suporte **offline**.
- **Widget 2×1 na tela inicial:** atalhos diretos para lançar Despesa, Receita ou Cartão com 1 toque.
- **Modo Privacidade (Olhinho):** oculte valores da tela quando estiver em público.
- **Mesmo visual do Desktop:** alternância entre **Fusão DelogoFin** e **Embrix** (Claro e Escuro).

---

## ☁️ Tutorial: Como sincronizar com seu Google Drive pessoal

Cada usuário usa o **seu próprio Google Drive** de forma 100% gratuita e privada. A configuração no Google Cloud é feita **uma única vez** (leva ~5 minutos) e serve para quantos computadores e celulares você quiser.

### Passo 1 — Criar sua credencial gratuita no Google Cloud
1. Acesse o [Google Cloud Console](https://console.cloud.google.com/) logado na sua conta Google pessoal.
2. No topo, clique no seletor de projetos e em **Novo Projeto** (ex.: `DelogoFin-Pessoal`).
3. No menu lateral, vá em **APIs e serviços → Biblioteca**, pesquise por **Google Drive API** e clique em **Ativar**.
4. Vá em **Google Auth Platform → Público-alvo** (ou *APIs e serviços → Tela de permissão OAuth*):
   - Escolha **Externo** e mantenha o status em **Teste** *(você NÃO precisa publicar nem enviar o app para revisão do Google!)*.
   - Na seção **Usuários de teste**, clique em **Adicionar usuários** e informe o **seu próprio e-mail do Gmail**.
   - Em **Acesso a dados / Escopos**, adicione `https://www.googleapis.com/auth/drive.file` e `userinfo.email`.
5. Vá em **Clientes (Credenciais) → Criar credencial → ID do cliente OAuth**:
   - Tipo de aplicativo: **App para computador (Desktop app)**.
   - Nome: `DelogoFin`.
   - Clique em **Criar** e copie o **Client ID** e o **Client Secret**.

> **Privacidade garantida:** o escopo `drive.file` permite que o DelogoFin acesse **exclusivamente** os arquivos que ele próprio criar na pasta `DelogoFin/`. Ele não consegue ver, ler nem modificar nenhum outro arquivo ou foto do seu Google Drive.

### Passo 2 — Conectar o DelogoFin Desktop (PC A e PC B)
1. Abra o **DelogoFin** no Windows e vá em **Configurações → Sincronização Google Drive**.
2. Cole o **Client ID** e o **Client Secret** e clique em **Salvar credenciais**.
3. Clique em **Entrar com Google Drive**, autorize sua conta no navegador e aguarde a sincronização inicial.
4. *(Opcional — PC B)* Para sincronizar um segundo computador, basta repetir os passos 1–3 usando o **mesmo Client ID/Secret** e a mesma conta Google: ele baixará seu banco automaticamente.

### Passo 3 — Conectar o DelogoFin Mobile (Android) em 10 segundos
Com o Desktop já conectado e sincronizado:
1. No **DelogoFin Desktop**, vá em **Configurações → Sincronização Google Drive → Conectar DelogoFin Mobile (Android)**.
2. Clique em **Gerar Código Rápido e ver IDs do Google** e depois em **Copiar Código Rápido p/ o Celular (`DFMOB1`)**.
3. Envie esse código para você mesmo (ex.: mensagem salva) e, no **DelogoFin Mobile**, toque na pílula **Conectar** no topo direito → cole o código `DFMOB1` (ou informe seu Client ID/Secret e faça login pelo navegador).
4. Pronto! O celular já passa a exibir seu panorama financeiro e enviar lançamentos para o Desktop automaticamente via Google Drive.

---

## 🤖 Opcional: Ativar IA (Leitura de Faturas PDF e Consultor)

O uso de IA no DelogoFin é **100% opcional** — todas as finanças, gráficos, projeção de 6 meses e sync funcionam sem ela. Caso queira usar leitura inteligente de faturas/contracheques em PDF e o Consultor de IA:

1. Acesse o [Google AI Studio](https://aistudio.google.com/) com sua conta Google.
2. Ative faturamento **Pay-as-you-go** (no plano pago por uso, o Google garante que **não utiliza seus dados para treinar modelos**, e o custo pessoal típico fica em poucos centavos por mês).
3. Gere uma chave `AIzaSy...` e salve em **Configurações → Consultor de IA — Google Gemini** (você pode definir um teto mensal em dólares direto no app).

Mais detalhes técnicos em [docs/configurar-google-drive.md](docs/configurar-google-drive.md).

---

## 🛠️ Para Desenvolvedores (Compilar localmente)

### Desktop (Windows / Electron + React 19 + TypeScript)
```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build        # Compila renderer + Electron
npm run build:win    # Gera instalador NSIS (.exe) e portátil em release/
```

### Mobile (Android / Capacitor + React 19 + TypeScript)
```bash
cd mobile
npm install
npm run typecheck
npm test
npm run build
```

---

<p align="center">
  Feito com foco em clareza financeira, velocidade e privacidade real.
</p>

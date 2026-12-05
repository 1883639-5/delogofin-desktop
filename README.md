# DelogoFin Desktop

Controle financeiro pessoal para **Windows**, 100% local com **SQLite**, sincronização segura entre **PC A ↔ PC B via Google Drive pessoal** e preparado para **Consultor de IA com Google Gemini (Pay-as-you-go)**.

## Principais recursos

### Etapa 1 — Base Desktop & Sync Google Drive
- **Termômetro do mês:** mostra antes de gastar quanto da renda já está comprometido entre contas fixas, faturas de cartão e despesas variáveis, destacando estouro acima da renda em coral hachurado.
- **Contas bancárias e correção de saldo:** controle de contas (Caixa, Banco do Brasil, Bradesco, Mercado Pago, Nubank, Asaas) com proteção contra dupla contagem no dia da conferência do saldo e separação de previstos vencidos com confirmação em 1 clique.
- **Cartões de crédito, faturas e parcelas (1–48x):** cálculo exato de fechamento/vencimento, sobra de centavos na 1ª parcela, tipo `estorno` nativo, barra de limite real considerando todas as parcelas futuras, prévia das próximas faturas e pagamento parcial/total com recálculo automático de status.
- **Recorrências:** 6, 12, 24 meses ou "sempre" (renova janela de 12 meses usando `gerado_ate` para não recriar itens excluídos), com edição/exclusão "Só este" ou "Este e os próximos".
- **Sincronização segura via Google Drive:** login OAuth 2.0 Desktop (PKCE) com escopo mínimo `drive.file`, snapshots atômicos via `VACUUM INTO`, verificação SHA-256 + `PRAGMA integrity_check`, detecção de conflitos entre PCs e rotação automática de 10 backups em `DelogoFin/backups/`.
- **Segurança local:** tokens do Google e chave `GEMINI_API_KEY` (Pay-as-you-go) guardados criptografados no cofre do Windows (`safeStorage` / DPAPI).

### Etapa 2 — Importação Drag & Drop e Conciliação
- **OFX brasileiro:** suporta SGML sem tags de fechamento (Caixa, BB, Bradesco), codificação Windows-1252/Latin-1 e fallback de deduplicação para FITID repetido ou zerado.
- **CSV inteligente:** autodetecção de separador e bancos (Nubank, Mercado Pago, etc.) + mapeador visual de colunas salvo por banco em `modelos_csv`.
- **Fatura em PDF com Google Gemini (Pay-as-you-go):** extração de texto 100% em memória com suporte a senha (CPF), recusa de PDF escaneado/foto, **anonimização local obrigatória** (remove CPF, número do cartão, agência, conta, boleto, e-mail, telefone e endereço antes do envio) e controle de custo mensal.
- **Prévia obrigatória + Conferência de fatura:** bloqueia o salvamento se a soma das linhas divergir do total da fatura e permite editar ou adicionar linha de ajuste na tela até zerar a diferença.
- **Conciliação e aprendizado:** deduplicação por FITID, conciliação automática manual (±3 dias conta / ±5 dias cartão), alerta de valor próximo (±10%), múltiplos candidatos, origem diferente, unificação de transferências entre contas próprias (±2 dias), confirmação de parcelas previstas, projeção automática de parcelas futuras, alerta de manuais sem par e regras aprendidas por estabelecimento.

### Etapa 3 — Dívidas, Metas e Consultor de IA (Google Gemini Pay-as-you-go)
- **Dívidas em ordem Avalanche + automáticas:** detecta automaticamente rotativo de cartões (faturas fechadas em aberto) e cheque especial (saldo negativo), ordena pelos maiores juros mensais e inclui simulador determinístico de economia de juros em 12 meses.
- **Metas financeiras:** acompanhamento de metas com barra de progresso e aportes em 1 clique.
- **Consultor de IA rígido (sob demanda):** usa a família `gemini-3.5 / 3.6` com fallback automático e entrada 100% numérica (nunca extrato bruto), regra matemática anti-alucinação (o código valida e calcula todos os centavos), simulador interativo de cortes com aplicação direta como limites por categoria, **Plano de Alocação da Renda ("Recebi R$ X — o que pagar agora, o que cortar e o que deixar para o próximo mês")**, auditoria de assinaturas, chat contextualizado, histórico salvo e teto mensal de gasto em dólares.

### Etapa 4 — Estatísticas, Limites e Avisos de Vencimento
- **Evolução mês a mês (12 meses):** gráficos SVG nativos (claro/escuro) com filtros por ano, conta ou cartão, tipo (`Todos`, `Despesas`, `Receitas`, `Fixas`, `Parceladas`, `Variáveis`) e comparativo simultâneo de até **3 categorias**.
- **Limites mensais por categoria:** acompanhamento visual por barras (`ok`, `alerta >= 80%`, `estourado > 100%`), edição rápida na tela e destaque de atenção no Início.
- **Avisos internos de vencimento:** painel no Início listando faturas não pagas, contas previstas e parcelas de dívidas vencidas ou vencendo nos próximos 7 dias com ação direta em 1 clique.

## Comandos

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

Para gerar o instalador Windows (`.exe`):
- Localmente no Windows: `npm run build:win`
- Ou via GitHub Actions: execute o workflow `.github/workflows/build-windows.yml`.

## Guias

- [Configurar Google Drive e Google Gemini (Pay-as-you-go)](docs/configurar-google-drive.md)

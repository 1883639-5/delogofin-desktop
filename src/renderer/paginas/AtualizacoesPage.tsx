import { IconCheck, IconHistory } from '@/renderer/componentes/Icones';
import { PainelAtualizacaoApp } from '@/renderer/componentes/PainelAtualizacaoApp';

export const VERSAO_ATUAL_SISTEMA = '1.5.3';

interface ItemChangelog {
  tipo: 'recurso' | 'melhoria' | 'correcao';
  titulo: string;
  detalhe: string;
}

interface VersaoChangelog {
  versao: string;
  data: string;
  resumo: string;
  atual?: boolean;
  itens: ItemChangelog[];
}

const HISTORICO_VERSOES: readonly VersaoChangelog[] = [
  {
    versao: 'v1.5.3',
    data: 'Dezembro 2026',
    atual: true,
    resumo:
      'Novo seletor visual de categorias no Mobile e no Desktop com ícones coloridos, busca instantânea e subcategorias organizadas em chips.',
    itens: [
      {
        tipo: 'melhoria',
        titulo: 'Seletor visual de categorias no DelogoFin Mobile',
        detalhe:
          'Substituído o seletor padrão do sistema por um painel dedicado com busca, ícones SVG coloridos por categoria e subcategorias em grade de acesso rápido.',
      },
      {
        tipo: 'melhoria',
        titulo: 'Seletor visual de categorias no DelogoFin Desktop',
        detalhe:
          'Novo menu flutuante ao lançar ou editar lançamentos com ícones coloridos, busca sem acentos, chips de subcategorias e rótulos de classificação em português.',
      },
    ],
  },
  {
    versao: 'v1.5.2',
    data: 'Dezembro 2026',
    resumo:
      'Sincronização da fatura aberta real e hierarquia de categorias para o app Mobile, separação de Contas Bancárias & Carteira e Faturas Abertas no Início do celular, seletor de categorias limpo e atualização direta de APK pelo app.',
    itens: [
      {
        tipo: 'correcao',
        titulo: 'Sincronização da fatura aberta real e hierarquia de categorias no Drive',
        detalhe:
          'A ponte Mobile passou a enviar a fatura ativa a pagar (faturaParaPagar) em vez de uma fatura já quitada do mês, além do parentId das categorias.',
      },
      {
        tipo: 'melhoria',
        titulo: 'Início do Mobile separado em Contas Bancárias & Carteira e Faturas Abertas',
        detalhe:
          'Grade de 2 colunas exibindo todas as contas bancárias e Carteira visíveis na tela, com seção dedicada de Faturas Abertas mostrando total aberto, vencimento, status e barra de limite.',
      },
      {
        tipo: 'correcao',
        titulo: 'Seletor de categorias limpo e agrupado no Mobile',
        detalhe:
          'Removidos os identificadores técnicos em inglês dos ícones e agrupadas as subcategorias sob suas categorias principais, igual ao Desktop.',
      },
      {
        tipo: 'recurso',
        titulo: 'Atualização direta de APK pelo app Mobile',
        detalhe:
          'Novo verificador e instalador de atualizações no menu do Drive do aplicativo Android com barra de progresso.',
      },
    ],
  },
  {
    versao: 'v1.5.1',
    data: 'Dezembro 2026',
    resumo:
      'Correção na troca de faturas do gerenciador, novo logo oficial na barra lateral e barra de tarefas do Windows, e gráfico Evolução mês a mês com colunas lado a lado e escala de valores.',
    itens: [
      {
        tipo: 'correcao',
        titulo: 'Troca de faturas no Gerenciador de Faturas',
        detalhe:
          'Corrigido o bug que impedia alternar para outras faturas (ex.: jan/2027, fev/2027) no pop-up de cartões, permitindo conferir o extrato previsto de cada mês.',
      },
      {
        tipo: 'correcao',
        titulo: 'Novo logo na barra lateral e ícone oficial na Barra de Tarefas',
        detalhe:
          'Atualizados os ícones em public/ e o carregamento via nativeImage no Electron para exibir o novo logotipo DelogoFin também na barra de tarefas e no canto superior esquerdo.',
      },
      {
        tipo: 'melhoria',
        titulo: 'Gráfico Evolução mês a mês com colunas lado a lado e eixo Y',
        detalhe:
          'Despesas agora permanecem sempre em coral ao lado das receitas em verde, com escala de valores no eixo Y, rótulos no mês em destaque e resumo no cabeçalho.',
      },
    ],
  },
  {
    versao: 'v1.5.0',
    data: 'Dezembro 2026',
    resumo:
      'Filtro por conta bancária e cartão no Extrato, atualização automática direto pelo aplicativo via GitHub Releases e nova identidade visual do ícone DelogoFin no Windows e Android.',
    itens: [
      {
        tipo: 'recurso',
        titulo: 'Filtro por Conta Bancária, Carteira e Cartão de Crédito no Extrato',
        detalhe:
          'Novo seletor na página de Extrato permitindo visualizar isoladamente os lançamentos de um banco específico, da Carteira ou de um cartão de crédito, com recálculo instantâneo dos totais filtrados.',
      },
      {
        tipo: 'recurso',
        titulo: 'Atualização Automática Direto pelo Aplicativo (GitHub Releases)',
        detalhe:
          'Novo painel em Configurações e na aba Atualizações para verificar novas versões, acompanhar o progresso de download e instalar/reiniciar com 1 clique, sem precisar baixar instaladores manualmente.',
      },
      {
        tipo: 'melhoria',
        titulo: 'Novo Ícone Oficial Minimalista (Emblema D + Gráfico Ascendente)',
        detalhe:
          'Identidade visual unificada aplicada ao aplicativo Windows (.ico/.png), ao app Android (ícones adaptativos em todas as densidades) e à página pública oficial do DelogoFin no GitHub.',
      },
    ],
  },
  {
    versao: 'v1.4.0',
    data: 'Dezembro 2026',
    resumo:
      'Redesign completo estilo Code & Chill (modelos Embrix e Fusão DelogoFin), gráficos e saldos animados, correção de parceladas no Calendário e lista detalhada de lançamentos por categoria nas Estatísticas.',
    itens: [
      {
        tipo: 'recurso',
        titulo: 'Novo Design System com 2 Modelos Selecionáveis (Embrix & Fusão DelogoFin)',
        detalhe:
          'Moldura .stage arredondada, Topbar translúcida com seletor deslizante e transição circular expansiva entre o modelo Embrix (Carvão Studio + Laranja Vermilion) e o modelo Fusão DelogoFin (Esmeralda + Lima com vidro fosco).',
      },
      {
        tipo: 'recurso',
        titulo: 'Gráficos Animados, Contadores Count-Up, Anéis SVG e Menu Retrátil',
        detalhe:
          'Saldos e indicadores contam suavemente ao abrir a página, barras mensais crescem em cascata, curvas desenham o traço, metas exibem anéis circulares animados e a barra lateral recolhe para trilho de ícones.',
      },
      {
        tipo: 'recurso',
        titulo: 'Lista de Lançamentos ao Clicar na Categoria nas Estatísticas',
        detalhe:
          'Ao clicar em qualquer categoria (como Mercado, Alimentação ou Moradia) na Pizza, no seletor ou no ranking, o sistema exibe imediatamente abaixo a lista completa de lançamentos que compõem aquele valor, com ordenação por data ou valor e edição rápida.',
      },
      {
        tipo: 'correcao',
        titulo: 'Listagem Completa de Todas as Categorias Principais nas Estatísticas',
        detalhe:
          'Atualização do seletor "Todas as categorias principais" e da barra de comparação para incluir 100% das categorias principais (inclusive as sem subcategorias, como Mercado, e novas categorias criadas pelo usuário).',
      },
      {
        tipo: 'correcao',
        titulo: 'Compras Parceladas no Cartão Exibidas Apenas na Data da Compra no Calendário',
        detalhe:
          'Correção no Calendário Financeiro para registrar compras parceladas somente no dia em que a compra foi realizada, sem repetir as demais parcelas nos meses seguintes.',
      },
    ],
  },
  {
    versao: 'v1.3.0',
    data: 'Dezembro 2026',
    resumo:
      'Calendário financeiro espacial, Projeção de 6 meses gratuita, Meu Desempenho, Pizza interativa, Conta Carteira e confirmação inteligente de previstos.',
    itens: [
      {
        tipo: 'recurso',
        titulo: 'Calendário Financeiro Mensal, Semanal e Diário',
        detalhe:
          'Nova página de Calendário com cores dedicadas (vermelho p/ despesas, verde p/ receitas, cinza p/ cartão, laranja p/ conta prevista e azul claro p/ receita prevista), filtros rápidos e pop-up com detalhes e edição.',
      },
      {
        tipo: 'recurso',
        titulo: 'Projeção Automática dos Próximos 6 Meses (100% Gratuita)',
        detalhe:
          'Nova aba no Consultor que projeta mês a mês seu salário líquido, contas fixas, faturas futuras de cartão, dívidas e alívio de consignados sem consumir saldo do Gemini.',
      },
      {
        tipo: 'recurso',
        titulo: 'Ferramenta "Meu Desempenho" nas Estatísticas',
        detalhe:
          'Histórico descritivo mensal com % economizado ou estourado sobre ganhos, total pago em juros, valor guardado em metas, quitações de consignados, Patrimônio Líquido e Score de Saúde Financeira (0 a 100).',
      },
      {
        tipo: 'recurso',
        titulo: 'Gráfico em Pizza Interativo com Subcategorias + Filtro por Mês',
        detalhe:
          'Estatísticas agora filtram tanto por Ano Inteiro quanto por Mês específico, com gráfico de pizza que detalha as subcategorias ao clicar em qualquer categoria principal.',
      },
      {
        tipo: 'recurso',
        titulo: 'Conta Carteira (Dinheiro Físico Independente)',
        detalhe:
          'Nova modalidade de conta para controlar valores em espécie na mão, sem vínculo com nenhum banco, integrada a saldos, extrato e patrimônio.',
      },
      {
        tipo: 'melhoria',
        titulo: 'Transferência Rápida entre Contas e Carteira no Ctrl+N',
        detalhe:
          'Nova aba "Transferir" diretamente dentro do modal "+ Novo lançamento", gravando o movimento entre contas no histórico do Extrato e do Calendário.',
      },
      {
        tipo: 'recurso',
        titulo: 'Botões "Pagar agora" e "Recebido" com Escolha de Conta e Data',
        detalhe:
          'Ao confirmar uma despesa fixa/prevista (mesmo adiantada antes do vencimento) ou uma receita prevista, você escolhe com qual conta pagou ou em qual conta recebeu e a data efetiva.',
      },
      {
        tipo: 'melhoria',
        titulo: 'Central de Notificações na Página Inicial',
        detalhe:
          'Quadro de alertas em linguagem clara ("Hoje vence...", "Amanhã vence...", "Venceu há X dias...") cobrindo contas previstas, faturas, receitas previstas e limites mensais.',
      },
      {
        tipo: 'recurso',
        titulo: 'Página de Histórico de Atualizações e Versões',
        detalhe:
          'Quadro dedicado listando individualmente cada recurso e correção implementada em todas as versões do DelogoFin.',
      },
    ],
  },
  {
    versao: 'v1.2.0',
    data: 'Dezembro 2026',
    resumo:
      'Gestão e edição completa de faturas de cartão, correção de aportes em metas no Electron e diagnóstico detalhado do Google Drive.',
    itens: [
      {
        tipo: 'recurso',
        titulo: 'Gerenciador e Editor de Faturas de Cartão',
        detalhe:
          'Possibilidade de inspecionar itens da fatura, mover faturas lançadas no banco errado para outro cartão (com parcelas futuras), alterar mês de competência ou excluir faturas inteiras.',
      },
      {
        tipo: 'correcao',
        titulo: 'Correção do botão "+ Aportar" em Metas e "Amortizar" em Dívidas',
        detalhe:
          'Substituição de diálogos nativos bloqueados pelo Electron por modais próprios com validação em reais.',
      },
      {
        tipo: 'correcao',
        titulo: 'Diagnóstico e Reconexão para Erro HTTP 403 no Google Drive',
        detalhe:
          'Identificação exata de API Google Drive desativada no projeto Cloud ou falta de permissão OAuth, com botão direto de reconexão.',
      },
    ],
  },
  {
    versao: 'v1.1.1',
    data: 'Dezembro 2026',
    resumo: 'Atualização dos modelos de Inteligência Artificial do Google Gemini.',
    itens: [
      {
        tipo: 'correcao',
        titulo: 'Migração para Gemini 3.5 Flash-Lite / 3.6 Flash',
        detalhe:
          'Correção do erro 404 na análise de faturas e contracheques causado pela aposentadoria do modelo gemini-2.5-flash para novas contas, com descoberta automática de modelos.',
      },
    ],
  },
  {
    versao: 'v1.1.0',
    data: 'Dezembro 2026',
    resumo:
      'Importação de Contracheque (Olerite) e Consignados, Categorias Hierárquicas com Subcategorias e Ícone Nativo no Windows.',
    itens: [
      {
        tipo: 'recurso',
        titulo: 'Módulo Contracheque (Olerite) & Estratégia contra Consignados',
        detalhe:
          'Importação via PDF ou lançamento manual separando proventos, descontos oficiais e cada empréstimo consignado, calculando parcelas restantes e integrando o salário líquido à conta Caixa.',
      },
      {
        tipo: 'recurso',
        titulo: 'Categorias e Subcategorias com 36 Ícones + Criação e Edição',
        detalhe:
          'Reorganização completa em árvore (Alimentação, Compras/Assinaturas, Educação, Entretenimento, Moradia, Juros/Multas, Mercado, Saúde, Transporte/Veículo e Cartões/Financeiro).',
      },
      {
        tipo: 'correcao',
        titulo: 'Tratamento de PIX de Pagamento de Fatura na Importação',
        detalhe:
          'Detecção inteligente diferenciando pagamento de fatura de cartão cadastrado (sem duplicar gasto) vs. subcategoria "Outras Faturas" para cartões externos.',
      },
      {
        tipo: 'melhoria',
        titulo: 'Ícone Oficial na Barra de Tarefas do Windows e Migração Segura',
        detalhe:
          'Configuração de AppUserModelId e ícone multi-resolução .ico para fixar na barra do Windows, mantendo 100% dos dados salvos entre atualizações.',
      },
    ],
  },
  {
    versao: 'v1.0.0',
    data: 'Dezembro 2026',
    resumo: 'Lançamento inicial do DelogoFin Desktop para Windows.',
    itens: [
      {
        tipo: 'recurso',
        titulo: 'Núcleo Financeiro Local em SQLite + Termômetro do Mês',
        detalhe:
          'Controle de contas, cartões com limite comprometido por parcelas futuras, recorrências mensais e extrato inteligente.',
      },
      {
        tipo: 'recurso',
        titulo: 'Importação OFX, CSV e PDF + Consultor IA + Sincronização Google Drive',
        detalhe:
          'Conciliação de extratos e faturas, simulador Avalanche de dívidas, planos de alocação com Gemini e backup criptografado/atômico via Google Drive.',
      },
    ],
  },
];

export function AtualizacoesPage() {
  return (
    <>
      <header className="page-header">
        <div className="page-title-group">
          <h1 className="page-title">Atualizações e histórico de versões</h1>
          <div className="page-subtitle">
            Acompanhe individualmente cada novo recurso, melhoria e correção implementada no DelogoFin
          </div>
        </div>
        <div className="header-actions">
          <span className="tag essencial" style={{ fontSize: 13, padding: '5px 12px' }}>
            Versão instalada: v{VERSAO_ATUAL_SISTEMA}
          </span>
        </div>
      </header>

      <PainelAtualizacaoApp versaoFallback={VERSAO_ATUAL_SISTEMA} />

      <div className="banner sucesso">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <IconCheck size={17} />
          <span>
            <strong>Seus dados estão sempre protegidos ao atualizar:</strong> instalar uma nova versão do{' '}
            <code>DelogoFin Setup.exe</code> atualiza apenas o programa e migra automaticamente a estrutura do banco em{' '}
            <code>%APPDATA%\delogofin-desktop\dados\delogofin.db</code>, sem apagar seus lançamentos, contas ou metas.
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {HISTORICO_VERSOES.map((ver) => (
          <section
            key={ver.versao}
            className="card"
            style={{
              border: ver.atual ? '2px solid var(--pine)' : undefined,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: ver.atual ? 'var(--pine)' : 'var(--surface-2)',
                    color: ver.atual ? '#FFFFFF' : 'var(--muted)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <IconHistory size={17} />
                </span>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h2 className="card-title" style={{ fontSize: 17 }}>
                      DelogoFin {ver.versao}
                    </h2>
                    {ver.atual && <span className="tag essencial">Versão Atual</span>}
                  </div>
                  <div className="card-subtitle">{ver.resumo}</div>
                </div>
              </div>
              <span className="tag">{ver.data}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {ver.itens.map((item, idx) => {
                const badgeClasse =
                  item.tipo === 'recurso'
                    ? 'essencial'
                    : item.tipo === 'melhoria'
                      ? 'ajustavel'
                      : 'superfluo';
                const badgeLabel =
                  item.tipo === 'recurso'
                    ? 'Novo recurso'
                    : item.tipo === 'melhoria'
                      ? 'Melhoria'
                      : 'Correção';
                return (
                  <div
                    key={idx}
                    className="conta-item"
                    style={{ alignItems: 'flex-start', padding: '11px 14px' }}
                  >
                    <span
                      className={`tag ${badgeClasse}`}
                      style={{ flexShrink: 0, marginTop: 2 }}
                    >
                      {badgeLabel}
                    </span>
                    <div className="conta-info">
                      <div className="conta-nome">{item.titulo}</div>
                      <div className="conta-meta" style={{ marginTop: 2 }}>
                        {item.detalhe}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

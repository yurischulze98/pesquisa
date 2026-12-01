# Central de Serviços

Portal com as consultas e ferramentas do dia a dia da Central de Serviços. As páginas são HTML, CSS e JavaScript puro (pasta `public/`), e as ferramentas de IA usam funções serverless da Vercel na pasta `api/`.

## Estrutura

```text
├── public/                  Site publicado pela Vercel (outputDirectory)
│   ├── *.html               Uma página por ferramenta (endereços continuam /dossie.html etc.)
│   ├── favicon.ico, apple-touch-icon.png
│   └── assets/
│       ├── css/             styles.css (tema e componentes) e estilos específicos de página
│       ├── js/              Script de cada página (mesmo nome do .html)
│       │   └── comum/       theme.js (tema claro/escuro) e ui.js (copiar, avisos, POST JSON)
│       ├── img/             Logotipo
│       └── vendor/          Bibliotecas de terceiros (Chart.js, SheetJS)
├── api/                     Funções serverless (uma rota por arquivo: /api/<nome>)
│   └── _lib/                Código compartilhado e prompts (não vira rota)
├── extensao/
│   └── copiar-historico/    Extensão do Chrome/Edge para o Seven Suite
├── vercel.json              Pasta publicada, tempo das funções, cabeçalhos e redirecionamentos
└── package.json
```

### Adicionar uma ferramenta nova

1. Copie uma página parecida em `public/` (ex.: `crm-sla.html`) e crie o script em `public/assets/js/`.
2. Se usar IA, crie a função em `api/` reaproveitando `api/_lib/openai.js` e defina o `maxDuration` em `vercel.json`.
3. Inclua o link no menu lateral de todas as páginas e na tabela abaixo.

## Páginas

| Página | Arquivo | O que faz |
| --- | --- | --- |
| Chamados | `public/index.html` | Abre chamados do Seven Suite pelo ID e guarda o histórico recente |
| Painel de chamados | `public/painel-chamados.html` | Indicadores, gráficos e detalhamento por analista, classificação, status etc. a partir da planilha importada (dados ficam só no navegador) |
| Mapa funcional | `public/funcional.html` | Responsáveis por módulo e atribuições dos atendentes |
| Nomes para Teams | `public/nomes.html` | Sugestões de nomes para copiar |
| Informações | `public/informacoes.html` | Guias com botão para copiar a mensagem pronta para o Teams |
| Central de Acessos | `/acessos` → app Google Apps Script | Acessos dos analistas por cliente e e-mail padrão de solicitação de acesso (abre em nova aba) |
| Análise de dossiê | `public/dossie.html` → `api/analisar-dossie.js` | Classificação, CRM, continuidade, SLA e cobrança a partir do histórico com prints |
| Resumo do histórico | `public/resumo-historico.html` → `api/resumir-historico.js` | Resume chamados com muitos apontamentos: situação, linha do tempo, pendências e mensagem para o analista no Teams |
| CRM e SLA | `public/crm-sla.html` → `api/crm-sla.js` | Atualização de CRM e justificativa de SLA a partir da anotação do analista |
| Título de chamado | `public/titulo.html` → `api/gerar-titulo.js` | Título do chamado externo Renner-ServiceNow, com o RITM detectado |

## Variáveis de ambiente (Vercel)

| Variável | Obrigatória | Padrão |
| --- | --- | --- |
| `OPENAI_API_KEY` | Sim | — |
| `OPENAI_MODEL_DOSSIE` | Não | `gpt-5-mini` |
| `OPENAI_MODEL_RESUMO` | Não | `gpt-5-mini` |
| `OPENAI_MODEL_CRM` | Não | `gpt-4o-mini` |
| `OPENAI_MODEL_TITULO` | Não | `gpt-4.1-mini` |

A chave fica só no servidor; nunca coloque a chave no HTML ou no JavaScript das páginas.

## Rodar localmente

```bash
npm i -g vercel
vercel dev
```

## Central de Acessos

O item **Central de Acessos** do menu leva a `/acessos`, que a Vercel redireciona para o app da Web do Google Apps Script ligado à planilha Acesso_Geral. Para trocar o endereço, edite o `destination` do redirecionamento em `vercel.json` com a URL da implantação (`https://script.google.com/macros/s/.../exec`).

## Extensão "Copiar histórico com imagens"

A pasta `extensao/copiar-historico` tem uma extensão do Chrome/Edge para o Seven Suite que copia o chamado com os prints embutidos, para colar no Análise de dossiê sem o erro "Failed to fetch" do Ctrl+A. Instalação e uso no [README da extensão](extensao/copiar-historico/README.md).

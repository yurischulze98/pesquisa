# Central de Acessos

App em Google Apps Script ligado à planilha **Acesso_Geral**. Consulta e edita os acessos dos analistas aos clientes, monta o e-mail de solicitação de acesso, o comunicado de desligamento e o chamado para a equipe Microsoft (clientes em que a By Seven cria o acesso).

O portal abre o app pelo item **Central de Acessos** do menu, que aponta para `/acessos` (redirecionamento em `vercel.json`).

Esta pasta guarda uma cópia do código. Ela não é publicada pela Vercel (`.vercelignore`). O app roda no Apps Script.

## Arquivos

| Arquivo | No Apps Script |
| --- | --- |
| `Code.gs` | `Código.gs` |
| `Index.html` | arquivo HTML chamado `Index` |

## Atualizar o app

1. Na planilha, abra **Extensões → Apps Script**.
2. Cole `Code.gs` em `Código.gs` e `Index.html` no arquivo `Index`. Salve.
3. **Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar**. O link `/exec` não muda.

Configuração da implantação: **Executar como: Eu** · **Quem pode acessar: Qualquer pessoa com Conta do Google**.

## Dados e configurações

Tudo fica na planilha: abas `Base de Acessos`, `Contatos Clientes`, `Status`, `Equipes`, `Líderes`, `Pós Vendas`, `Modelo E-mail`, `Desligamentos` e `Histórico`. As listas de líderes e de Pós Vendas não ficam no código (o repositório é público). Elas são lidas das abas `Líderes` e `Pós Vendas`, que são criadas na primeira vez que você salva essas seções em **Configurações**.

## Validação e histórico

Cada inclusão, alteração de status, nome ou equipe e remoção feita pelo site (ou pela API) grava uma linha na aba `Histórico` (Data, Cliente, Tipo, Analista, E-mail, Detalhe). A aba é criada sozinha na primeira vez.

Na tela do cliente, **Validação e atualizações** mostra:

- **Última validação**: data em que a lista de usuários ativos enviada pelo Pós Vendas foi conferida. O botão **Registrar validação** grava uma linha do tipo `Validação` (dá para escolher uma data passada e escrever uma observação). Passados 90 dias (`VALIDADE_DIAS` no Index.html), o cartão fica amarelo.
- **Última atualização**: data da última mudança e a lista dos analistas incluídos, alterados ou removidos desde a última validação.

Na lista de clientes, o filtro **A validar** mostra os clientes com analistas que nunca foram validados ou estão com a validação vencida. Alterações feitas direto na planilha não entram no histórico.

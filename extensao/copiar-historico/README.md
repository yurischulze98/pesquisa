# Copiar histórico com imagens

Extensão do Chrome/Edge para o Seven Suite (`support.sevensuite.com.br`). Copia o chamado **com os prints embutidos**, para colar no **Análise de dossiê** da Central de Serviços sem o erro "Imagem indisponível. Failed to fetch".

## Por que existe

No Ctrl+A + Ctrl+C, o navegador copia só o **endereço** de cada print. O portal, em outro domínio, não consegue baixar essas imagens: elas exigem o login do Seven Suite e o site não libera a leitura para outros domínios (CORS). A extensão roda dentro do Seven Suite, lê os prints com o seu login e os coloca na área de transferência já como imagem.

## Instalar

1. Baixe/extraia esta pasta (`extensao/copiar-historico`).
2. Abra `chrome://extensions` (ou `edge://extensions`) e ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta.
4. Recarregue as abas do Seven Suite que já estavam abertas.

## Usar

1. Abra o chamado no Seven Suite e role até o fim do histórico, para que todos os prints carreguem.
2. Clique no botão azul **Copiar histórico com imagens** (canto inferior direito), no ícone da extensão ou use **Alt+Shift+H**.
   - Sem texto selecionado, copia a página inteira (como o Ctrl+A).
   - Com um trecho selecionado, copia só esse trecho.
3. No portal, abra **Análise de dossiê** e cole com **Ctrl+V**. Os prints entram anexados, cada um na posição do texto.

Ícones, avatares e logotipos pequenos (menos de 60 px) e elementos ocultos ficam de fora. Prints maiores que 2000 px são reduzidos.

## Se algum print falhar

O aviso mostra quais falharam. Os motivos mais comuns são sessão expirada (recarregue o Seven Suite) ou print hospedado em outro domínio. Nesse caso, inclua o domínio em `host_permissions` no `manifest.json`, recarregue a extensão e, em `background.js`, libere a origem na verificação de `url.origin`.

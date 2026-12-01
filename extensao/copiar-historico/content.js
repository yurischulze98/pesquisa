// Copia o histórico do chamado (seleção atual ou página inteira, como o Ctrl+A)
// com os prints embutidos como data:image, que o Análise de dossiê aceita no Ctrl+V.
(() => {
    if (window.__csCopiarHistorico) return;
    window.__csCopiarHistorico = true;

    const ATRIBUTO = 'data-cs-copia';
    const LADO_MAXIMO = 2000;       // reduz prints enormes antes de copiar
    const TAMANHO_MINIMO = 60;      // ignora ícones, avatares e logotipos pequenos
    const ICONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
    const ROTULO = `${ICONE}<span>Copiar histórico com imagens</span>`;

    let ocupado = false;
    let toastTimer;

    // ------------------------------------------------------------ Interface

    const botao = document.createElement('button');
    botao.id = 'cs-copiar-historico';
    botao.type = 'button';
    botao.title = 'Copia o chamado com os prints para colar no Análise de dossiê (Alt+Shift+H). Se houver texto selecionado, copia só a seleção.';
    botao.innerHTML = ROTULO;
    // Evita que o clique desfaça a seleção do usuário antes da cópia.
    botao.addEventListener('mousedown', evento => evento.preventDefault());
    botao.addEventListener('click', () => copiar());
    document.documentElement.append(botao);

    function avisar(texto, tipo = 'ok') {
        let toast = document.getElementById('cs-copiar-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'cs-copiar-toast';
            toast.setAttribute('role', 'status');
            document.documentElement.append(toast);
        }
        toast.className = tipo === 'ok' ? '' : `is-${tipo}`;
        toast.textContent = texto;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.remove(), tipo === 'ok' ? 4000 : 9000);
    }

    chrome.runtime.onMessage.addListener(mensagem => {
        if (mensagem?.tipo === 'copiar') copiar();
    });

    // ------------------------------------------------------------ Área copiada

    function nossaInterface(no) {
        const elemento = no?.nodeType === Node.ELEMENT_NODE ? no : no?.parentElement;
        return Boolean(elemento?.closest('#cs-copiar-historico, #cs-copiar-toast'));
    }

    /** Usa a seleção do usuário; sem seleção, a página inteira (equivalente ao Ctrl+A). */
    function intervaloParaCopiar() {
        const selecao = window.getSelection();
        if (selecao && selecao.rangeCount && !selecao.isCollapsed && !nossaInterface(selecao.anchorNode)) {
            return { intervalo: selecao.getRangeAt(0), textoSelecionado: selecao.toString() };
        }
        const intervalo = document.createRange();
        intervalo.selectNodeContents(document.body);
        return { intervalo, textoSelecionado: null };
    }

    function visivel(elemento) {
        if (typeof elemento.checkVisibility === 'function') {
            return elemento.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
        }
        const estilo = getComputedStyle(elemento);
        return estilo.display !== 'none' && estilo.visibility !== 'hidden';
    }

    function imagemRelevante(img) {
        const largura = img.naturalWidth || img.getBoundingClientRect().width;
        const altura = img.naturalHeight || img.getBoundingClientRect().height;
        if (!largura && !altura) return Boolean(img.getAttribute('data-src')); // lazy-load ainda não carregado
        return largura >= TAMANHO_MINIMO || altura >= TAMANHO_MINIMO;
    }

    /**
     * Marca no DOM original o que fica de fora (oculto, ícones, nossa interface) e numera as imagens,
     * para reconhecê-las no clone. Devolve a lista de imagens originais e uma função que limpa as marcas.
     */
    function marcar(intervalo) {
        const marcados = [];
        const imagens = [];
        const raiz = intervalo.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? intervalo.commonAncestorContainer
            : intervalo.commonAncestorContainer.parentElement;
        const caminhante = document.createTreeWalker(raiz, NodeFilter.SHOW_ELEMENT, {
            acceptNode(elemento) {
                if (!intervalo.intersectsNode(elemento)) return NodeFilter.FILTER_REJECT;
                if (nossaInterface(elemento) || !visivel(elemento)) {
                    elemento.setAttribute(ATRIBUTO, 'remover');
                    marcados.push(elemento);
                    return NodeFilter.FILTER_REJECT; // descendentes saem junto
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        for (let elemento = caminhante.currentNode; elemento; elemento = caminhante.nextNode()) {
            if (elemento.tagName !== 'IMG' || elemento.getAttribute(ATRIBUTO)) continue;
            elemento.setAttribute(ATRIBUTO, imagemRelevante(elemento) ? `img-${imagens.length}` : 'remover');
            if (elemento.getAttribute(ATRIBUTO) !== 'remover') imagens.push(elemento);
            marcados.push(elemento);
        }
        return { imagens, limpar: () => marcados.forEach(elemento => elemento.removeAttribute(ATRIBUTO)) };
    }

    // ------------------------------------------------------------ Imagens

    function enderecoDa(img) {
        return img.currentSrc || img.getAttribute('src') || img.getAttribute('data-src') || '';
    }

    /** Desenha em canvas, reduzindo se necessário. Falha se a imagem for de outro domínio (canvas "contaminado"). */
    function viaCanvas(fonte, largura, altura) {
        const escala = Math.min(1, LADO_MAXIMO / Math.max(largura, altura));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(largura * escala));
        canvas.height = Math.max(1, Math.round(altura * escala));
        canvas.getContext('2d').drawImage(fonte, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/png');
    }

    async function blobParaDataUrl(blob) {
        if (!blob.type.startsWith('image/')) throw new Error('O endereço não devolveu uma imagem.');
        try {
            const bitmap = await createImageBitmap(blob);
            const dataUrl = viaCanvas(bitmap, bitmap.width, bitmap.height);
            bitmap.close();
            return dataUrl;
        } catch {
            return await new Promise((resolve, reject) => {
                const leitor = new FileReader();
                leitor.onload = () => resolve(leitor.result);
                leitor.onerror = () => reject(new Error('Falha ao ler a imagem.'));
                leitor.readAsDataURL(blob);
            });
        }
    }

    async function converter(img) {
        const endereco = enderecoDa(img);
        if (!endereco) throw new Error('Imagem sem endereço.');
        if (endereco.startsWith('data:image/')) return endereco;

        // 1) A imagem já está carregada na página: reaproveita sem nova requisição.
        if (img.complete && img.naturalWidth) {
            try { return viaCanvas(img, img.naturalWidth, img.naturalHeight); } catch { /* outro domínio */ }
        }

        // 2) Busca a partir da própria página do Seven Suite, com o login do usuário.
        const url = new URL(endereco, location.href);
        try {
            const resposta = await fetch(url, { credentials: 'include' });
            if (resposta.ok) return await blobParaDataUrl(await resposta.blob());
        } catch { /* CORS ou rede: tenta pela extensão */ }

        // 3) Busca pelo service worker da extensão (permissão no domínio do Seven Suite).
        const resultado = await chrome.runtime.sendMessage({ tipo: 'baixar-imagem', url: url.toString() });
        if (!resultado?.dataUrl) throw new Error(resultado?.erro || 'Imagem inacessível.');
        if (!resultado.dataUrl.startsWith('data:image/')) throw new Error('Formato de imagem inválido.');
        return resultado.dataUrl;
    }

    // ------------------------------------------------------------ Área de transferência

    function escreverNaAreaDeTransferencia(html, texto) {
        let gravou = false;
        const aoCopiar = evento => {
            evento.preventDefault();
            evento.clipboardData.setData('text/html', html);
            evento.clipboardData.setData('text/plain', texto);
            gravou = true;
        };
        document.addEventListener('copy', aoCopiar, true);
        try {
            document.execCommand('copy'); // liberado pela permissão clipboardWrite, mesmo após operações assíncronas
        } finally {
            document.removeEventListener('copy', aoCopiar, true);
        }
        if (gravou) return Promise.resolve();
        return navigator.clipboard.write([new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([texto], { type: 'text/plain' })
        })]);
    }

    // ------------------------------------------------------------ Fluxo principal

    async function copiar() {
        if (ocupado) return;
        ocupado = true;
        botao.disabled = true;
        botao.innerHTML = `${ICONE}<span>Copiando…</span>`;
        try {
            const { intervalo, textoSelecionado } = intervaloParaCopiar();
            const { imagens, limpar } = marcar(intervalo);
            let fragmento;
            try { fragmento = intervalo.cloneContents(); } finally { limpar(); }

            const container = document.createElement('div');
            container.append(fragmento);
            container.querySelectorAll(`[${ATRIBUTO}="remover"], script, style, noscript, template, iframe`).forEach(el => el.remove());

            const clones = Array.from(container.querySelectorAll(`img[${ATRIBUTO}^="img-"]`));
            avisar(clones.length ? `Baixando ${clones.length} ${clones.length === 1 ? 'imagem' : 'imagens'}…` : 'Copiando o texto…');

            const falhas = [];
            await Promise.all(clones.map(async (clone, posicao) => {
                const original = imagens[Number(clone.getAttribute(ATRIBUTO).slice(4))];
                clone.removeAttribute(ATRIBUTO);
                clone.removeAttribute('srcset');
                clone.removeAttribute('loading');
                if (!clone.getAttribute('alt')) clone.setAttribute('alt', `Print ${posicao + 1}`);
                try {
                    clone.setAttribute('src', await converter(original));
                } catch (erro) {
                    falhas.push(`Print ${posicao + 1}: ${erro.message}`);
                }
            }));

            const texto = textoSelecionado ?? document.body.innerText.replace(/Copiar histórico com imagens|Copiando…/g, '');
            await escreverNaAreaDeTransferencia(container.innerHTML, texto);

            const ok = clones.length - falhas.length;
            if (falhas.length) {
                avisar(`Copiado com ${ok} de ${clones.length} imagens. Não foi possível ler: ${falhas.join('; ')}. Cole no dossiê e anexe as que faltarem pelo botão direito > Copiar imagem.`, 'aviso');
            } else {
                avisar(`Copiado${clones.length ? ` com ${ok} ${ok === 1 ? 'imagem' : 'imagens'}` : ' (nenhuma imagem encontrada)'}. Cole no Análise de dossiê com Ctrl+V.`);
            }
        } catch (erro) {
            avisar(`Não foi possível copiar: ${erro.message}`, 'erro');
        } finally {
            ocupado = false;
            botao.disabled = false;
            botao.innerHTML = ROTULO;
        }
    }
})();

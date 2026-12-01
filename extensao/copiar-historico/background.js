// Atalho/ícone da extensão e download de imagens que o content script não conseguiu ler.

function pedirCopia(tab) {
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { tipo: 'copiar' }).catch(() => {
        // A aba não é do Seven Suite ou foi aberta antes da instalação da extensão.
    });
}

chrome.action.onClicked.addListener(pedirCopia);
chrome.commands.onCommand.addListener(async command => {
    if (command !== 'copiar-historico') return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    pedirCopia(tab);
});

function paraBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binario = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binario += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(binario);
}

// Só baixa imagens do próprio Seven Suite (mesmo domínio liberado no manifest).
chrome.runtime.onMessage.addListener((mensagem, remetente, responder) => {
    if (mensagem?.tipo !== 'baixar-imagem') return false;
    let url;
    try { url = new URL(mensagem.url); } catch { responder({ erro: 'Endereço inválido.' }); return false; }
    if (url.origin !== 'https://support.sevensuite.com.br') {
        responder({ erro: 'Imagem fora do Seven Suite.' });
        return false;
    }
    fetch(url.toString(), { credentials: 'include' })
        .then(async resposta => {
            if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
            const tipo = (resposta.headers.get('content-type') || 'image/png').split(';')[0];
            if (!tipo.startsWith('image/')) throw new Error('O endereço não devolveu uma imagem (sessão expirada?).');
            responder({ dataUrl: `data:${tipo};base64,${paraBase64(await resposta.arrayBuffer())}` });
        })
        .catch(erro => responder({ erro: erro.message || 'Falha ao baixar.' }));
    return true; // resposta assíncrona
});

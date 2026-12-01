// Resumo do histórico de chamados com muitos apontamentos, para preparar o contato com o analista.
const resumoForm = document.getElementById('resumoForm');
const chamadoId = document.getElementById('chamadoId');
const historico = document.getElementById('historico');
const foco = document.getElementById('foco');
const resumoCount = document.getElementById('resumoCount');
const resumoError = document.getElementById('resumoError');
const resumoSubmit = document.getElementById('resumoSubmit');
const resumoSubmitIdle = resumoSubmit.innerHTML;
const resultEmpty = document.getElementById('resultEmpty');
const resultLoading = document.getElementById('resultLoading');
const resultContent = document.getElementById('resultContent');

const campos = {
    assunto: document.getElementById('resAssunto'),
    analista: document.getElementById('resAnalista'),
    status: document.getElementById('resStatus'),
    ultimoApontamento: document.getElementById('resUltimo'),
    resumo: document.getElementById('resResumo'),
    linhaDoTempo: document.getElementById('resLinha'),
    pontosEmAberto: document.getElementById('resPontos'),
    mensagemTeams: document.getElementById('resMensagem')
};

function updateCount() {
    const total = historico.value.length;
    resumoCount.textContent = `${total.toLocaleString('pt-BR')} ${total === 1 ? 'caractere' : 'caracteres'}`;
}

function showState(state) {
    resultEmpty.hidden = state !== 'empty';
    resultLoading.hidden = state !== 'loading';
    resultContent.hidden = state !== 'content';
}

function fillResult(data) {
    for (const [key, element] of Object.entries(campos)) {
        const value = String(data[key] || '').trim();
        if ('value' in element && element.tagName === 'TEXTAREA') element.value = value;
        else element.textContent = value || '—';
    }
}

resumoForm.addEventListener('submit', async event => {
    event.preventDefault();
    const texto = historico.value.trim();
    showNotice(resumoError, '');

    if (texto.length < 50) {
        showNotice(resumoError, 'Cole o histórico do chamado antes de resumir (mínimo de 50 caracteres).');
        historico.focus();
        return;
    }

    showState('loading');
    setButtonLoading(resumoSubmit, true, resumoSubmitIdle, 'Resumindo…');
    try {
        const data = await postJson('/api/resumir-historico', {
            chamado: chamadoId.value.trim(),
            historico: texto,
            foco: foco.value.trim()
        });
        fillResult(data);
        showState('content');
    } catch (error) {
        showNotice(resumoError, error.message);
        showState('empty');
    } finally {
        setButtonLoading(resumoSubmit, false, resumoSubmitIdle);
    }
});

document.getElementById('resumoClear').addEventListener('click', () => {
    chamadoId.value = '';
    historico.value = '';
    foco.value = '';
    fillResult({});
    showNotice(resumoError, '');
    showState('empty');
    updateCount();
    historico.focus();
});

document.querySelectorAll('[data-copy-target]').forEach(button => {
    button.addEventListener('click', () => {
        copyWithFeedback(button, document.getElementById(button.dataset.copyTarget).value);
    });
});

historico.addEventListener('input', updateCount);
[historico, foco, chamadoId].forEach(field => field.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        resumoForm.requestSubmit();
    }
}));
updateCount();

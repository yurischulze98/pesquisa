/**
 * Central de Acessos — By Seven
 * Web app em Google Apps Script que lê e grava a planilha Acesso_Geral
 * e monta o e-mail de solicitação de acesso para cada cliente.
 */

const CFG = {
  ABA_BASE: 'Base de Acessos',
  ABA_CONTATOS: 'Contatos Clientes',
  ABA_MODELO: 'Modelo E-mail',
  ABA_LIDERES: 'Líderes',
  ABA_STATUS: 'Status',
  ABA_EQUIPES: 'Equipes',
  ABA_DESLIG: 'Desligamentos',
  ABA_POSVENDAS: 'Pós Vendas',
  ABA_HIST: 'Histórico',
};

// Usado quando a aba "Pós Vendas" não existe. Depois de criada, edite por Configurações → Pós Vendas.
const POSVENDAS_PADRAO = [
  // ['Nome', 'email@byseven.com.br'],  (a lista real fica na aba "Pós Vendas" da planilha)
];

const STATUS_DESLIGADO = 'Desligado';

// Usado quando a aba "Líderes" não existe. Depois de criada, edite os líderes por lá.
const LIDERES_PADRAO = [
  // ['Equipe', 'lider@byseven.com.br; outro@byseven.com.br'],  (a lista real fica na aba "Líderes" da planilha)
];

// Status usados quando a aba "Status" ainda não existe. Cores: verde, azul, ambar, cinza, vermelho, roxo.
const STATUS_PADRAO = [
  ['Ativo', 'verde'],
  ['Aguardando cliente', 'azul'],
  ['Aguardando reset de senha', 'ambar'],
  ['Inativo', 'cinza'],
  ['Não devem ter acesso', 'vermelho'],
  ['Desligado', 'vermelho'],
  ['Aguardando By Seven', 'ambar'],
];

// Usado quando a aba "Modelo E-mail" não existe ou alguma chave está vazia.
const MODELO_PADRAO = {
  'Assunto': 'Solicitação de acesso – {EMPRESA}',
  'CC Padrão': 'requisicoes@byseven.com.br',
  'Corpo':
    '{SAUDACAO}! Tudo bem?\n\n' +
    'Solicitamos o cadastro {A:do analista abaixo|dos analistas abaixo} no ambiente da {EMPRESA}, com as permissões necessárias para consultar e atender as demandas de chamados encaminhados à By Seven.\n\n' +
    '{ANALISTAS}\n\n' +
    'Por gentileza, {D:confirme|confirmem} quando o acesso estiver liberado para que {A:o analista possa validá-lo|os analistas possam validá-los}. Caso seja necessário preencher algum formulário ou enviar documentação adicional, pedimos que nos {D:oriente|orientem} sobre o procedimento.',
  'Bloco Analista':
    '• Nome completo: {NOME}\n' +
    '• E-mail corporativo: {EMAIL}\n' +
    '• Equipe técnica: {EQUIPE}',
  'Desligamento Assunto': 'Comunicado importante – {NOME}',
  'Desligamento Para': 'requisicoes@byseven.com.br',
  'Desligamento Corpo': '',
  'Chamado Título': 'Liberação de acessos - {NOME}',
  'Chamado Descrição':
    'Prezados,\n\n' +
    'Poderiam providenciar os acessos do novo analista {NOME} {C:ao cliente|aos clientes} de acesso nominal?\n\n' +
    '{CLIENTES}\n\n' +
    'Dúvidas estou à disposição.',
};

/* ================= Web app (tela) ================= */

function doGet() {
  // A implantação deve ser "Executar como: Eu", para a planilha ser lida sempre com a conta do dono.
  // Com conta Gmail o Google não informa quem está acessando, então não há bloqueio por e-mail aqui.
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Central de Acessos — By Seven')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Chamado pela página: devolve tudo que ela precisa, lido na hora. */
function getData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const contatos = lerAba_(ss, CFG.ABA_CONTATOS)
    .filter(r => limpar_(r.cliente))
    .map(r => ({
      cliente: limpar_(r.cliente),
      respCriacao: limpar_(r.responsavelcriacao),
      respExclusao: limpar_(r.responsavelexclusao),
      contato: limpar_(r.contato),
      observacao: limpar_(r.observacao),
      teams: limpar_(r.temteams),
      posVendas: limpar_(r.posvendas),
      camposExtras: limpar_(r.camposextras),
      anexo: limpar_(r.anexo),
      localAnexo: limpar_(r.localdoanexo),
      pendencias: limpar_(r.pendencias),
    }));

  const acessos = lerAba_(ss, CFG.ABA_BASE)
    .filter(r => limpar_(r.nome))
    .map(r => ({
      nome: limpar_(r.nome),
      email: limpar_(r.email).toLowerCase(),
      depto: limpar_(r.depto),
      cliente: limpar_(r.cliente),
      acesso: limpar_(r.acesso),
    }));

  const statusCfg = lerStatus_(ss);
  const status = statusCfg.map(x => x.nome);
  acessos.forEach(a => {
    if (a.acesso && !status.some(s => normalizar_(s) === normalizar_(a.acesso))) status.push(a.acesso);
  });

  return {
    contatos,
    acessos,
    status,
    statusCfg,
    equipes: lerEquipes_(ss, acessos),
    lideres: lerLideres_(ss),
    posVendasLista: lerPosVendas_(ss),
    desligamentos: lerDesligamentos_(ss),
    modelo: lerModelo_(ss),
    historico: lerHistorico_(ss),
    atualizadoEm: new Date().toISOString(),
  };
}

/* ================= Gravação ================= */

/**
 * Cria ou atualiza linhas da Base de Acessos.
 * Cada registro: { nome, email, depto, cliente, acesso }.
 * A chave é e-mail + cliente: se já existir, atualiza; se não, cria uma linha nova.
 */
function salvarAcessos(registros) {
  if (!Array.isArray(registros) || !registros.length) throw new Error('Nenhum registro enviado.');
  registros = registros.map(validarRegistro_);

  return comTrava_(() => {
    const { sh, col, valores } = abrirBase_();
    const resultado = [];
    const hist = [];

    registros.forEach(r => {
      const i = valores.findIndex((linha, n) => n > 0 &&
        limpar_(linha[col.email]).toLowerCase() === r.email &&
        normalizar_(linha[col.cliente]) === normalizar_(r.cliente));

      if (i > 0) {
        const linha = valores[i];
        const mudou = [];
        if (r.nome && limpar_(linha[col.nome]) !== r.nome) mudou.push('Nome: ' + limpar_(linha[col.nome]) + ' → ' + r.nome);
        if (r.depto && limpar_(linha[col.depto]) !== r.depto) mudou.push('Equipe: ' + (limpar_(linha[col.depto]) || '—') + ' → ' + r.depto);
        if (r.acesso && limpar_(linha[col.acesso]) !== r.acesso) mudou.push('Status: ' + (limpar_(linha[col.acesso]) || '—') + ' → ' + r.acesso);
        if (r.nome) linha[col.nome] = r.nome;
        if (r.depto) linha[col.depto] = r.depto;
        if (r.acesso) linha[col.acesso] = r.acesso;
        sh.getRange(i + 1, 1, 1, linha.length).setValues([linha]);
        if (mudou.length) hist.push([limpar_(linha[col.cliente]), 'Alteração', limpar_(linha[col.nome]), r.email, mudou.join(' · ')]);
        resultado.push({ email: r.email, cliente: r.cliente, acao: 'atualizado' });
      } else {
        const linha = new Array(valores[0].length).fill('');
        linha[col.nome] = r.nome;
        linha[col.email] = r.email;
        linha[col.depto] = r.depto;
        linha[col.cliente] = clienteOficial_(r.cliente);
        linha[col.acesso] = r.acesso || 'Aguardando cliente';
        sh.appendRow(linha);
        valores.push(linha);
        hist.push([linha[col.cliente], 'Inclusão', r.nome, r.email, 'Status: ' + linha[col.acesso]]);
        resultado.push({ email: r.email, cliente: r.cliente, acao: 'criado' });
      }
    });

    registrarHistorico_(hist);
    return resultado;
  });
}

/**
 * Atualiza nome, e-mail e equipe de um analista em todas as linhas dele.
 * dados: { emailAtual, nome, email, depto }
 */
function salvarAnalista(dados) {
  const emailAtual = limpar_(dados && dados.emailAtual).toLowerCase();
  const nome = limpar_(dados.nome);
  const email = limpar_(dados.email).toLowerCase();
  const depto = limpar_(dados.depto);
  if (!emailAtual) throw new Error('Analista não informado.');
  if (!nome) throw new Error('Informe o nome.');
  if (!emailValido_(email)) throw new Error('E-mail inválido: ' + email);

  return comTrava_(() => {
    const { sh, col, valores } = abrirBase_();
    let alteradas = 0;
    const hist = [];
    valores.forEach((linha, i) => {
      if (i === 0 || limpar_(linha[col.email]).toLowerCase() !== emailAtual) return;
      const mudou = [];
      if (limpar_(linha[col.nome]) !== nome) mudou.push('Nome: ' + limpar_(linha[col.nome]) + ' → ' + nome);
      if (limpar_(linha[col.email]).toLowerCase() !== email) mudou.push('E-mail: ' + limpar_(linha[col.email]) + ' → ' + email);
      if (limpar_(linha[col.depto]) !== depto) mudou.push('Equipe: ' + (limpar_(linha[col.depto]) || '—') + ' → ' + (depto || '—'));
      if (mudou.length) hist.push([limpar_(linha[col.cliente]), 'Alteração', nome, email, mudou.join(' · ')]);
      linha[col.nome] = nome;
      linha[col.email] = email;
      linha[col.depto] = depto;
      sh.getRange(i + 1, 1, 1, linha.length).setValues([linha]);
      alteradas++;
    });
    if (!alteradas) throw new Error('Analista não encontrado na Base de Acessos: ' + emailAtual);
    registrarHistorico_(hist);
    return { alteradas };
  });
}

/**
 * Remove analistas de clientes (apaga as linhas da Base de Acessos).
 * itens: [{ email, cliente }]
 */
function removerAcessos(itens) {
  if (!Array.isArray(itens) || !itens.length) throw new Error('Nada para remover.');
  const alvo = itens.map(i => limpar_(i.email).toLowerCase() + '|' + normalizar_(i.cliente));
  return comTrava_(() => {
    const { sh, col, valores } = abrirBase_();
    const linhas = [];
    const hist = [];
    valores.forEach((linha, i) => {
      if (i > 0 && alvo.indexOf(limpar_(linha[col.email]).toLowerCase() + '|' + normalizar_(linha[col.cliente])) !== -1) {
        linhas.push(i + 1);
        hist.push([limpar_(linha[col.cliente]), 'Remoção', limpar_(linha[col.nome]), limpar_(linha[col.email]).toLowerCase(), 'Removido do cliente']);
      }
    });
    linhas.reverse().forEach(n => sh.deleteRow(n)); // de baixo para cima, para não deslocar as próximas
    registrarHistorico_(hist);
    return { removidas: linhas.length };
  });
}

/**
 * Cria ou edita um cliente na aba Contatos Clientes.
 * dados: { clienteAtual (vazio para novo), cliente, respCriacao, respExclusao, contato, observacao, teams, posVendas }
 * Se o nome mudar, as linhas da Base de Acessos também são renomeadas.
 */
function salvarCliente(dados) {
  const atual = limpar_(dados && dados.clienteAtual);
  const nome = limpar_(dados && dados.cliente);
  if (!nome) throw new Error('Informe o nome do cliente.');

  return comTrava_(() => {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(CFG.ABA_CONTATOS);
    if (!sh) throw new Error('Aba "' + CFG.ABA_CONTATOS + '" não encontrada.');
    const valores = sh.getDataRange().getValues();
    const cab = valores[0].map(normalizar_);
    const largura = valores[0].length;

    const campos = { cliente: nome, responsavelcriacao: dados.respCriacao, responsavelexclusao: dados.respExclusao,
      contato: dados.contato, observacao: dados.observacao, temteams: dados.teams, posvendas: dados.posVendas,
      camposextras: dados.camposExtras, anexo: dados.anexo, localdoanexo: dados.localAnexo, pendencias: dados.pendencias };
    const rotulos = { posvendas: 'Pós Vendas', temteams: 'Tem Teams?', observacao: 'Observação', contato: 'Contato',
      responsavelcriacao: 'Responsavel Criação', responsavelexclusao: 'Responsavel Exclusão',
      camposextras: 'Campos Extras', anexo: 'Anexo', localdoanexo: 'Local do Anexo', pendencias: 'Pendências' };

    // cria as colunas que faltarem (ex.: Pós Vendas)
    Object.keys(campos).forEach(k => {
      if (cab.indexOf(k) === -1) {
        let c = cab.findIndex(h => !h);
        if (c === -1) c = cab.length;
        cab[c] = k;
        sh.getRange(1, c + 1).setValue(rotulos[k] || k).setFontWeight('bold');
      }
    });

    const chave = normalizar_(atual || nome);
    const idx = valores.findIndex((l, i) => i > 0 && normalizar_(l[cab.indexOf('cliente')]) === chave);
    if (!atual && idx > 0) throw new Error('Já existe um cliente chamado "' + nome + '".');
    if (atual && idx === -1) throw new Error('Cliente não encontrado: ' + atual);
    if (atual && normalizar_(atual) !== normalizar_(nome) &&
        valores.some((l, i) => i > 0 && normalizar_(l[cab.indexOf('cliente')]) === normalizar_(nome))) {
      throw new Error('Já existe um cliente chamado "' + nome + '".');
    }

    const linha = idx > 0 ? valores[idx].slice() : [];
    while (linha.length < cab.length) linha.push('');
    Object.keys(campos).forEach(k => { if (campos[k] !== undefined) linha[cab.indexOf(k)] = limpar_(campos[k]); });

    if (idx > 0) sh.getRange(idx + 1, 1, 1, linha.length).setValues([linha]);
    else sh.appendRow(linha);

    // renomeia na Base de Acessos e no Histórico
    let renomeadas = 0;
    if (atual && normalizar_(atual) !== normalizar_(nome)) {
      const hs = ss.getSheetByName(CFG.ABA_HIST);
      if (hs) hs.getDataRange().getValues().forEach((l, i) => {
        if (i > 0 && normalizar_(l[1]) === normalizar_(atual)) hs.getRange(i + 1, 2).setValue(nome);
      });
    }
    if (atual && normalizar_(atual) !== normalizar_(nome)) {
      const base = abrirBase_();
      base.valores.forEach((l, i) => {
        if (i > 0 && normalizar_(l[base.col.cliente]) === normalizar_(atual)) {
          base.sh.getRange(i + 1, base.col.cliente + 1).setValue(nome);
          renomeadas++;
        }
      });
    }
    return { acao: idx > 0 ? 'atualizado' : 'criado', cliente: nome, renomeadas };
  });
}

/**
 * Salva uma parte das configurações feitas na tela.
 * req: { secao: 'status' | 'lideres' | 'modelo', dados, renomear }
 *   status:  dados = [{ nome, cor }], renomear = [{ de, para }] (atualiza a Base de Acessos)
 *   lideres: dados = [{ equipe, emails }]
 *   modelo:  dados = { 'Assunto', 'CC Padrão', 'Corpo', 'Bloco Analista' }
 *   equipes: dados = [{ nome }], renomear = [{ de, para }] (atualiza a coluna Depto da Base de Acessos)
 */
function salvarConfig(req) {
  const secao = req && req.secao;
  return comTrava_(() => {
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (secao === 'status') {
      const vistos = {};
      const lista = (req.dados || [])
        .map(x => [limpar_(x.nome), limpar_(x.cor) || 'cinza'])
        .filter(([n]) => n && !vistos[normalizar_(n)] && (vistos[normalizar_(n)] = true));
      if (!lista.length) throw new Error('Deixe pelo menos um status.');
      escreverAba_(ss, CFG.ABA_STATUS, [['Status', 'Cor']].concat(lista));

      return { ok: true, renomeadas: renomearNaBase_('acesso', req.renomear) };
    }

    if (secao === 'equipes') {
      const vistos = {};
      const lista = (req.dados || []).map(x => limpar_(x.nome))
        .filter(n => n && !vistos[normalizar_(n)] && (vistos[normalizar_(n)] = true));
      if (!lista.length) throw new Error('Deixe pelo menos uma equipe.');
      escreverAba_(ss, CFG.ABA_EQUIPES, [['Equipe']].concat(lista.map(n => [n])));
      return { ok: true, renomeadas: renomearNaBase_('depto', req.renomear) };
    }

    if (secao === 'posvendas') {
      const vistos = {};
      const lista = (req.dados || [])
        .map(x => [limpar_(x.nome), limpar_(x.email).toLowerCase()])
        .filter(([n, e]) => n && emailValido_(e) && !vistos[e] && (vistos[e] = true));
      escreverAba_(ss, CFG.ABA_POSVENDAS, [['Nome', 'E-mail']].concat(lista));
      return { ok: true };
    }

    if (secao === 'lideres') {
      const lista = (req.dados || [])
        .map(x => [limpar_(x.equipe), (String(x.emails || '').match(/[^\s;,<>"]+@[^\s;,<>"]+\.[a-z]{2,}/gi) || []).map(e => e.toLowerCase()).join('; ')])
        .filter(([e, m]) => e && m);
      escreverAba_(ss, CFG.ABA_LIDERES, [['Equipe', 'E-mails']].concat(lista));
      return { ok: true };
    }

    if (secao === 'modelo') {
      const d = req.dados || {};
      const linhas = [['Chave', 'Valor']].concat(Object.keys(MODELO_PADRAO).map(k => [k, String(d[k] == null ? MODELO_PADRAO[k] : d[k])]));
      escreverAba_(ss, CFG.ABA_MODELO, linhas);
      return { ok: true };
    }

    throw new Error('Seção de configuração desconhecida: ' + secao);
  });
}

/**
 * Registra o desligamento de um analista.
 * dados: { nome, email, depto, clientes: [nomes], marcar: true|false }
 *  - marcar: muda o status para "Desligado" nos clientes escolhidos (cria a linha se ele não estiver no cliente)
 *  - sempre grava uma linha no histórico (aba Desligamentos)
 */
function registrarDesligamento(dados) {
  const nome = limpar_(dados && dados.nome);
  const email = limpar_(dados && dados.email).toLowerCase();
  const depto = limpar_(dados && dados.depto);
  const clientes = (dados.clientes || []).map(limpar_).filter(Boolean);
  if (!nome) throw new Error('Informe o nome do analista.');
  if (!emailValido_(email)) throw new Error('E-mail inválido: ' + (email || '(vazio)'));
  if (!clientes.length) throw new Error('Marque pelo menos um cliente.');

  let resultado = [];
  if (dados.marcar !== false) {
    resultado = salvarAcessos(clientes.map(c => ({ nome, email, depto, cliente: c, acesso: STATUS_DESLIGADO })));
    garantirStatus_(STATUS_DESLIGADO, 'vermelho');
  }

  comTrava_(() => {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(CFG.ABA_DESLIG);
    if (!sh) {
      sh = ss.insertSheet(CFG.ABA_DESLIG);
      sh.getRange(1, 1, 1, 5).setValues([['Data', 'Nome', 'E-mail', 'Equipe', 'Clientes comunicados']]);
      sh.getRange(1, 1, 1, 5).setFontWeight('bold');
    }
    sh.appendRow([Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm'), nome, email, depto, clientes.join('; ')]);
  });

  return {
    criados: resultado.filter(r => r.acao === 'criado').length,
    atualizados: resultado.filter(r => r.acao === 'atualizado').length,
  };
}

/**
 * Chamado para a equipe Microsoft (clientes em que a By Seven cria o acesso).
 * dados: { nome, email, depto, clientes: [nomes] } -> status "Aguardando By Seven"
 */
function registrarChamadoBy7(dados) {
  const clientes = (dados && dados.clientes || []).map(limpar_).filter(Boolean);
  if (!clientes.length) throw new Error('Marque pelo menos um cliente.');
  const r = salvarAcessos(clientes.map(c => ({ nome: dados.nome, email: dados.email, depto: dados.depto, cliente: c, acesso: 'Aguardando By Seven' })));
  garantirStatus_('Aguardando By Seven', 'ambar');
  return r;
}

/**
 * Registra que a lista de usuários ativos do cliente foi conferida (validação com o Pós Vendas).
 * dados: { cliente, data: 'aaaa-mm-dd' (opcional, padrão hoje), obs }
 */
function registrarValidacao(dados) {
  const cliente = limpar_(dados && dados.cliente);
  if (!cliente) throw new Error('Cliente não informado.');
  const tz = Session.getScriptTimeZone() || 'America/Sao_Paulo';
  let quando = Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm');
  const m = String(dados.data || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const hoje = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    if (dados.data > hoje) throw new Error('A data da validação não pode ser no futuro.');
    if (dados.data !== hoje) quando = m[3] + '/' + m[2] + '/' + m[1] + ' 00:00';
  }
  comTrava_(() => {
    const base = abrirBase_();
    const ativos = base.valores.filter((l, i) => i > 0 && normalizar_(l[base.col.cliente]) === normalizar_(cliente)).length;
    registrarHistorico_([[clienteOficial_(cliente), 'Validação', '', '', limpar_(dados.obs) || (ativos + ' registro' + (ativos === 1 ? '' : 's') + ' conferido' + (ativos === 1 ? '' : 's'))]], quando);
  });
  return { cliente, data: quando };
}

/** Grava linhas [cliente, tipo, analista, email, detalhe] na aba Histórico (cria a aba se precisar). */
function registrarHistorico_(linhas, quando) {
  if (!linhas || !linhas.length) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(CFG.ABA_HIST);
  if (!sh) {
    sh = ss.insertSheet(CFG.ABA_HIST);
    sh.getRange(1, 1, 1, 6).setValues([['Data', 'Cliente', 'Tipo', 'Analista', 'E-mail', 'Detalhe']]);
    sh.getRange(1, 1, 1, 6).setFontWeight('bold');
  }
  const data = quando || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm');
  const ultima = sh.getLastRow();
  sh.getRange(ultima + 1, 1, linhas.length, 6).setNumberFormat('@')
    .setValues(linhas.map(l => [data].concat(l.map(v => String(v == null ? '' : v)))));
}

function lerHistorico_(ss) {
  const sh = ss.getSheetByName(CFG.ABA_HIST);
  if (!sh) return [];
  return sh.getDataRange().getDisplayValues().slice(1)
    .filter(r => limpar_(r[1]) && limpar_(r[2]))
    .map(r => ({ data: limpar_(r[0]), cliente: limpar_(r[1]), tipo: limpar_(r[2]), nome: limpar_(r[3]),
      email: limpar_(r[4]).toLowerCase(), detalhe: limpar_(r[5]) }));
}

/** Se a aba Status existe e não tem esse status, inclui no fim. */
function garantirStatus_(nome, cor) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(CFG.ABA_STATUS);
  if (!sh) return;
  const tem = sh.getDataRange().getDisplayValues().some(r => normalizar_(r[0]) === normalizar_(nome));
  if (!tem) sh.appendRow([nome, cor]);
}

/* ================= API para a extensão ================= */

/**
 * POST com corpo JSON: { chave, acao, ... }
 *   acao "dados"    -> mesmo retorno de getData()
 *   acao "salvar"   -> { registros: [...] } -> salvarAcessos
 *   acao "analista" -> { analista: {...} }  -> salvarAnalista
 *   acao "remover"  -> { itens: [{email, cliente}] } -> removerAcessos
 *   acao "cliente"  -> { cliente: {...} }   -> salvarCliente
 *   acao "validacao" -> { validacao: { cliente, data, obs } } -> registrarValidacao
 * Só funciona numa implantação com acesso "Qualquer pessoa" e com a chave certa.
 */
function doPost(e) {
  let resposta;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const chave = PropertiesService.getScriptProperties().getProperty('API_CHAVE');
    if (!chave || req.chave !== chave) throw new Error('Chave da API inválida.');

    if (req.acao === 'dados') resposta = getData();
    else if (req.acao === 'salvar') resposta = salvarAcessos(req.registros);
    else if (req.acao === 'analista') resposta = salvarAnalista(req.analista);
    else if (req.acao === 'remover') resposta = removerAcessos(req.itens);
    else if (req.acao === 'cliente') resposta = salvarCliente(req.cliente);
    else if (req.acao === 'config') resposta = salvarConfig(req.config);
    else if (req.acao === 'desligamento') resposta = registrarDesligamento(req.desligamento);
    else if (req.acao === 'chamado') resposta = registrarChamadoBy7(req.chamado);
    else if (req.acao === 'validacao') resposta = registrarValidacao(req.validacao);
    else throw new Error('Ação desconhecida: ' + req.acao);

    resposta = { ok: true, dados: resposta };
  } catch (err) {
    resposta = { ok: false, erro: err.message };
  }
  return ContentService.createTextOutput(JSON.stringify(resposta)).setMimeType(ContentService.MimeType.JSON);
}

/** Gera (ou troca) a chave que a extensão usa. Rodar pelo menu da planilha. */
function gerarChaveApi() {
  const chave = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('API_CHAVE', chave);
  SpreadsheetApp.getUi().alert(
    'Chave da API (guarde, ela não aparece de novo):\n\n' + chave +
    '\n\nCole essa chave na configuração do módulo Acessos da extensão. Gerar outra invalida esta.');
}

/* ================= Configuração inicial ================= */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Central de Acessos')
    .addItem('Configurar planilha (abas e colunas)', 'configurarPlanilha')
    .addItem('Gerar chave da API (extensão)', 'gerarChaveApi')
    .addToUi();
}

/** Cria a aba "Modelo E-mail" e a coluna "Pós Vendas", se ainda não existirem. */
function configurarPlanilha() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let modelo = ss.getSheetByName(CFG.ABA_MODELO);
  if (!modelo) {
    modelo = ss.insertSheet(CFG.ABA_MODELO);
    const linhas = [['Chave', 'Valor']].concat(
      Object.keys(MODELO_PADRAO).map(k => [k, MODELO_PADRAO[k]])
    );
    modelo.getRange(1, 1, linhas.length, 2).setValues(linhas);
    modelo.getRange('A1:B1').setFontWeight('bold');
    modelo.setColumnWidth(1, 140);
    modelo.setColumnWidth(2, 700);
    modelo.getRange(2, 2, linhas.length - 1, 1).setWrap(true).setVerticalAlignment('top');
    modelo.getRange(linhas.length + 2, 1, 4, 1).setValues([
      ['Marcadores:'],
      ['{EMPRESA} nome do cliente · {SAUDACAO} Bom dia pessoal / Bom dia, Nome · {A:singular|plural} pelo nº de analistas · {D:singular|plural} pelo nº de destinatários'],
      ['{ANALISTAS} lista de analistas (cada um usa o "Bloco Analista")'],
      ['{NOME} {EMAIL} {EQUIPE} dentro do Bloco Analista · CC: separe e-mails com ;'],
    ]).setFontColor('#666666');
  }

  if (!ss.getSheetByName(CFG.ABA_LIDERES)) {
    const li = ss.insertSheet(CFG.ABA_LIDERES);
    const linhas = [['Equipe', 'E-mails']].concat(LIDERES_PADRAO);
    li.getRange(1, 1, linhas.length, 2).setValues(linhas);
    li.getRange('A1:B1').setFontWeight('bold');
    li.setColumnWidth(1, 160);
    li.setColumnWidth(2, 520);
    li.getRange(linhas.length + 2, 1).setValue('Separe mais de um e-mail com ;').setFontColor('#666666');
  }

  const contatos = ss.getSheetByName(CFG.ABA_CONTATOS);
  if (contatos) {
    const ultimaCol = contatos.getLastColumn();
    const cab = contatos.getRange(1, 1, 1, ultimaCol).getValues()[0].map(normalizar_);
    if (cab.indexOf('posvendas') === -1) {
      let col = cab.findIndex(h => !h) + 1;
      if (col === 0) col = ultimaCol + 1;
      contatos.getRange(1, col).setValue('Pós Vendas').setFontWeight('bold');
    }
  }

  SpreadsheetApp.getUi().alert(
    'Pronto! Edite o texto na aba "' + CFG.ABA_MODELO + '", os líderes na aba "' + CFG.ABA_LIDERES +
    '" e preencha a coluna "Pós Vendas" (e-mails separados por ;) em "' + CFG.ABA_CONTATOS + '".'
  );
}

/* ================= Helpers ================= */

function abrirBase_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(CFG.ABA_BASE);
  if (!sh) throw new Error('Aba "' + CFG.ABA_BASE + '" não encontrada.');
  const valores = sh.getDataRange().getValues();
  const cab = valores[0].map(normalizar_);
  const col = {};
  ['nome', 'email', 'depto', 'cliente', 'acesso'].forEach(k => {
    col[k] = cab.indexOf(k);
    if (col[k] === -1) throw new Error('Coluna "' + k + '" não encontrada na aba ' + CFG.ABA_BASE + '.');
  });
  return { sh, col, valores };
}

/** Usa a grafia do cliente que já existe na planilha (ex.: "mills" -> "Mills"). */
function clienteOficial_(nome) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const alvo = normalizar_(nome);
  const nomes = []
    .concat(lerAba_(ss, CFG.ABA_CONTATOS).map(r => limpar_(r.cliente)))
    .concat(lerAba_(ss, CFG.ABA_BASE).map(r => limpar_(r.cliente)));
  return nomes.find(n => n && normalizar_(n) === alvo) || limpar_(nome);
}

function validarRegistro_(r) {
  const reg = {
    nome: limpar_(r && r.nome),
    email: limpar_(r && r.email).toLowerCase(),
    depto: limpar_(r && r.depto),
    cliente: limpar_(r && r.cliente),
    acesso: limpar_(r && r.acesso),
  };
  if (!emailValido_(reg.email)) throw new Error('E-mail inválido: ' + (reg.email || '(vazio)'));
  if (!reg.cliente) throw new Error('Cliente não informado para ' + reg.email);
  return reg;
}

function comTrava_(fn) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(15000)) throw new Error('A planilha está ocupada. Tente de novo em alguns segundos.');
  try { return fn(); } finally { trava.releaseLock(); }
}

function lerAba_(ss, nome) {
  const sh = ss.getSheetByName(nome);
  if (!sh) throw new Error('Aba "' + nome + '" não encontrada na planilha.');
  const valores = sh.getDataRange().getDisplayValues();
  if (valores.length < 2) return [];
  const cab = valores[0].map(normalizar_);
  return valores.slice(1).map(linha => {
    const o = {};
    cab.forEach((h, i) => { if (h) o[h] = linha[i]; });
    return o;
  });
}

function lerModelo_(ss) {
  const m = Object.assign({}, MODELO_PADRAO);
  const sh = ss.getSheetByName(CFG.ABA_MODELO);
  if (!sh) return m;
  const chaves = {};
  Object.keys(MODELO_PADRAO).forEach(k => { chaves[normalizar_(k)] = k; });
  sh.getDataRange().getValues().forEach(([k, v]) => {
    const chave = chaves[normalizar_(k)];
    if (chave && String(v).trim()) m[chave] = String(v);
  });
  return m;
}

/** Troca valores antigos por novos numa coluna da Base de Acessos (acesso ou depto). */
function renomearNaBase_(campo, renomear) {
  const ren = (renomear || []).filter(r => limpar_(r.de) && limpar_(r.para) && normalizar_(r.de) !== normalizar_(r.para));
  if (!ren.length) return 0;
  const { sh, col, valores } = abrirBase_();
  let n = 0;
  valores.forEach((l, i) => {
    if (i === 0) return;
    const r = ren.find(x => normalizar_(x.de) === normalizar_(l[col[campo]]));
    if (r) { sh.getRange(i + 1, col[campo] + 1).setValue(limpar_(r.para)); n++; }
  });
  return n;
}

/** Equipes da aba "Equipes"; sem a aba, usa as que já aparecem na coluna Depto. */
function lerEquipes_(ss, acessos) {
  const sh = ss.getSheetByName(CFG.ABA_EQUIPES);
  let lista = sh ? sh.getDataRange().getDisplayValues().slice(1).map(r => limpar_(r[0])) : [];
  if (!lista.filter(Boolean).length) {
    lista = acessos.map(a => a.depto);
    lista.sort((a, b) => a.localeCompare(b, 'pt'));
  }
  const vistos = {};
  return lista.filter(n => n && !vistos[normalizar_(n)] && (vistos[normalizar_(n)] = true));
}

function lerDesligamentos_(ss) {
  const sh = ss.getSheetByName(CFG.ABA_DESLIG);
  if (!sh) return [];
  return sh.getDataRange().getDisplayValues().slice(1)
    .filter(r => limpar_(r[1]))
    .map(r => ({ data: limpar_(r[0]), nome: limpar_(r[1]), email: limpar_(r[2]).toLowerCase(), depto: limpar_(r[3]),
      clientes: String(r[4] || '').split(';').map(limpar_).filter(Boolean) }))
    .reverse(); // mais recente primeiro
}

function lerStatus_(ss) {
  const sh = ss.getSheetByName(CFG.ABA_STATUS);
  const linhas = sh ? sh.getDataRange().getDisplayValues().slice(1) : STATUS_PADRAO;
  const lista = linhas.map(([nome, cor]) => ({ nome: limpar_(nome), cor: limpar_(cor).toLowerCase() || 'cinza' })).filter(x => x.nome);
  return lista.length ? lista : STATUS_PADRAO.map(([nome, cor]) => ({ nome, cor }));
}

function escreverAba_(ss, nome, linhas) {
  const sh = ss.getSheetByName(nome) || ss.insertSheet(nome);
  sh.clearContents();
  const largura = Math.max.apply(null, linhas.map(l => l.length));
  const cheias = linhas.map(l => l.concat(new Array(largura - l.length).fill('')));
  sh.getRange(1, 1, cheias.length, largura).setValues(cheias);
  sh.getRange(1, 1, 1, largura).setFontWeight('bold');
}

function lerPosVendas_(ss) {
  const sh = ss.getSheetByName(CFG.ABA_POSVENDAS);
  const linhas = sh ? sh.getDataRange().getDisplayValues().slice(1) : POSVENDAS_PADRAO;
  return linhas.map(([nome, email]) => ({ nome: limpar_(nome), email: limpar_(email).toLowerCase() }))
    .filter(x => x.nome && emailValido_(x.email));
}

function lerLideres_(ss) {
  const sh = ss.getSheetByName(CFG.ABA_LIDERES);
  const linhas = sh ? sh.getDataRange().getDisplayValues().slice(1) : LIDERES_PADRAO;
  return linhas
    .map(([equipe, mails]) => ({
      equipe: limpar_(equipe),
      emails: (String(mails || '').match(/[^\s;,<>"]+@[^\s;,<>"]+\.[a-z]{2,}/gi) || []).map(e => e.toLowerCase()),
    }))
    .filter(l => l.equipe && l.emails.length);
}

function emailValido_(e) {
  return /^[^\s@;,<>]+@[^\s@;,<>]+\.[a-z]{2,}$/i.test(String(e || ''));
}

/** "Responsável Criação" -> "responsavelcriacao" */
function normalizar_(s) {
  return String(s == null ? '' : s)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]/g, '');
}

function limpar_(s) {
  return String(s == null ? '' : s).replace(/ /g, ' ').trim();
}

import config from './config.mjs';
import {
  categorias, premios, modalidades, situacoes, etapasProjeto, LIMITE_NOTAS,
  lerProjetoNotas, serializarProjetoNotas, projetoPreenchido,
  dataLocal, dataExibida, dataDestaque, diasRestantes,
  inscricaoRegistrada, janela, urgenciaPrazo, classificacao, pontuacao, priorizar
} from './rank.mjs';

const get = id => document.getElementById(id);
const login = get('login');
const password = get('new-password');
const filtros = get('filters');
const editForm = get('edit-form');
const trackForm = get('track-form');
const formatTime = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza', hour: '2-digit', minute: '2-digit' });
const publico = config.publico === true;
const modoLocal = publico || (config.preview === true && (location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)));
const expansao = { abertas: 'Inscrições abertas', acompanhamento: 'Acompanhamento', acompanhar: 'Próximas chamadas', arquivo: 'Fora do perfil e encerradas' };
const sufixoInscricao = { todas: '', faltam: ' · Faltam inscrever', inscritos: ' · Já inscritos' };
const situacaoOportunidade = { pronta: 'Compatível', pendente: 'A verificar', incompativel: 'Fora do perfil', arquivo: 'Em observação' };
const marcas = [
  'categoria', 'modalidade', 'status', 'inscricao_badge', 'titulo', 'organizador',
  'datas_box', 'urgencia', 'urgencia_extra', 'data1_label', 'data1_valor', 'data2_box', 'data2_label', 'data2_valor',
  'resumo', 'premio', 'modo', 'idioma', 'regra', 'metadados',
  'projeto_box', 'projeto_nome', 'projeto_etapa', 'projeto_resumo', 'projeto_link', 'andamento'
];
const dados = { catalogo: [], andamento: [], modo: 'abertas', inscricao: 'todas', sessao: null };
const inscricoesPendentes = new Set();
let logEmEdicao = [];
let client;
let authSequence = 0;
let loadSequence = 0;
let recovery = ['invite', 'recovery'].includes(new URLSearchParams(location.hash.slice(1)).get('type'));

function setOptions(select, opcoes) {
  for (const [value, text] of Object.entries(opcoes)) select.add(new Option(text, value));
}

setOptions(filtros.elements.premio, premios);
setOptions(filtros.elements.modalidade, modalidades);
setOptions(editForm.elements.categoria, categorias);
setOptions(editForm.elements.premio_tipo, premios);
setOptions(editForm.elements.modalidade, modalidades);
setOptions(trackForm.elements.situacao, situacoes);
setOptions(trackForm.elements.etapa, etapasProjeto);

function status(element, texto, erro = false) {
  element.textContent = texto;
  element.dataset.error = String(erro);
  element.hidden = !texto;
}

function itemPorId(id) {
  return dados.catalogo.find(item => item.id === id);
}

function progresso(id, membro) {
  return dados.andamento.find(item => item.oportunidade_id === id && item.membro_id === membro);
}

function acompanhamentoRelevante(info) {
  if (!info) return false;
  return info.situacao !== 'avaliar' || Boolean(info.responsavel?.trim()) || Boolean(info.notas?.trim());
}

function linkSeguro(link) {
  try {
    const url = new URL(link);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function montarCard(item, agora) {
  const card = get('card').content.cloneNode(true);
  const article = card.querySelector('.card');
  const campos = Object.fromEntries(marcas.map(chave => [chave, card.querySelector(`[data-field=${chave}]`)]));
  const resultado = classificacao(item, agora);
  const fase = janela(item, agora);
  const urgencia = urgenciaPrazo(item, agora);
  const equipe = progresso(item.id, null);
  const registrada = inscricaoRegistrada(equipe);
  const modos = [item.solo ? 'Solo' : '', item.equipe ? 'Equipe de 4' : ''].filter(Boolean).join(' ou ');
  const detalhes = [
    `Verificada em ${dataExibida(item.verificada_em)}`,
    item.inscricao_inicio ? `Início das inscrições: ${dataExibida(item.inscricao_inicio)}` : '',
    item.entrega_fim ? `Entrega: ${dataExibida(item.entrega_fim)}` : '',
    resultado === 'pronta' ? `Relevância: ${pontuacao(item, agora)}/100` : ''
  ];
  const estado = fase === 'encerrada' ? 'Encerrada' : situacaoOportunidade[resultado];

  article.dataset.registered = String(registrada);
  article.dataset.urgency = registrada ? 'inscrito' : urgencia.nivel;

  let data1Label = 'Inscrição até';
  let data1Valor = item.inscricao_fim ? dataDestaque(item.inscricao_fim, item.inscricao_fim_em) : 'Fluxo contínuo';
  let data2Label = 'Entrega do projeto';
  let data2Valor = 'Ver regulamento';

  if (fase === 'acompanhar') {
    data1Label = 'Abertura';
    data1Valor = item.inscricao_inicio ? dataDestaque(item.inscricao_inicio) : 'A confirmar';
    data2Label = item.inscricao_fim ? 'Encerramento previsto' : 'Entrega';
    data2Valor = item.inscricao_fim
      ? dataDestaque(item.inscricao_fim, item.inscricao_fim_em)
      : item.entrega_fim ? dataDestaque(item.entrega_fim) : 'A confirmar';
  } else if (!item.inscricao_fim && item.entrega_fim) {
    data1Label = 'Entrega final';
    data1Valor = dataDestaque(item.entrega_fim);
    data2Label = 'Inscrição';
    data2Valor = 'Até a entrega · ver regras';
  } else if (item.entrega_fim) {
    data2Valor = item.inscricao_fim && item.entrega_fim === item.inscricao_fim
      ? 'Mesmo dia da inscrição'
      : dataDestaque(item.entrega_fim);
  }

  let urgenciaExtra = '';
  if (fase === 'aberta' && item.entrega_fim && item.inscricao_fim && item.entrega_fim !== item.inscricao_fim) {
    const diasEntrega = diasRestantes(item.entrega_fim, agora);
    if (diasEntrega === 0) urgenciaExtra = 'Entrega hoje';
    else if (diasEntrega === 1) urgenciaExtra = 'Entrega amanhã';
    else if (diasEntrega > 1) urgenciaExtra = `Entrega em ${diasEntrega} dias`;
  }

  const texto = {
    categoria: categorias[item.categoria], modalidade: modalidades[item.modalidade], status: estado,
    titulo: item.titulo, organizador: item.organizador, resumo: item.resumo, premio: item.premio,
    modo: modos || 'Consulte as regras', idioma: item.idioma,
    urgencia: urgencia.rotulo, data1_label: data1Label, data1_valor: data1Valor,
    data2_label: data2Label, data2_valor: data2Valor,
    regra: item.regra, metadados: detalhes.filter(Boolean).join(' · ')
  };
  for (const [chave, valor] of Object.entries(texto)) campos[chave].textContent = valor;
  campos.status.dataset.kind = resultado;
  campos.datas_box.dataset.urgency = urgencia.nivel;
  campos.urgencia.dataset.level = urgencia.nivel;
  campos.urgencia_extra.textContent = urgenciaExtra;
  campos.urgencia_extra.hidden = !urgenciaExtra;

  if (registrada) {
    campos.inscricao_badge.textContent = equipe.situacao === 'enviado' ? '✓ Enviado' : equipe.situacao === 'resultado' ? '✓ Resultado' : '✓ Equipe inscrita';
    campos.inscricao_badge.dataset.state = 'inscrito';
    campos.inscricao_badge.hidden = false;
  } else if (fase === 'aberta' && resultado !== 'incompativel') {
    campos.inscricao_badge.textContent = 'Falta inscrever';
    campos.inscricao_badge.dataset.state = 'pendente';
    campos.inscricao_badge.hidden = false;
  } else {
    campos.inscricao_badge.hidden = true;
  }

  const link = card.querySelector('[data-field=link]');
  const destino = linkSeguro(item.fonte);
  if (destino) link.href = destino;
  else link.hidden = true;

  for (const botao of card.querySelectorAll('[data-action]')) botao.dataset.id = item.id;
  const inscrever = card.querySelector('[data-action=register]');
  inscrever.disabled = inscricoesPendentes.has(item.id);
  if (equipe?.situacao === 'enviado') {
    inscrever.textContent = '✓ Enviado';
    inscrever.dataset.registered = 'true';
    inscrever.title = 'Abrir acompanhamento da equipe';
  } else if (equipe?.situacao === 'resultado') {
    inscrever.textContent = '✓ Resultado';
    inscrever.dataset.registered = 'true';
    inscrever.title = 'Abrir acompanhamento da equipe';
  } else if (equipe?.situacao === 'inscrito') {
    inscrever.textContent = '✓ Inscrito · Desmarcar';
    inscrever.dataset.registered = 'true';
    inscrever.title = 'Clique para desmarcar a inscrição da equipe';
  } else {
    inscrever.textContent = 'Marcar inscrito';
    inscrever.dataset.registered = 'false';
    inscrever.title = 'Marcar que a equipe já concluiu a inscrição';
  }

  const solo = progresso(item.id, dados.sessao?.user.id ?? 'preview');
  const andamentos = [[equipe, 'Equipe'], [solo, 'Meu solo']].filter(([info]) => acompanhamentoRelevante(info));
  const projetoEquipe = lerProjetoNotas(equipe?.notas);
  const projetoSolo = lerProjetoNotas(solo?.notas);
  const projetoAtivo = projetoPreenchido(projetoEquipe) ? projetoEquipe : projetoSolo;
  const temProjeto = projetoPreenchido(projetoAtivo);

  const botaoProjeto = card.querySelector('[data-action=track]');
  const totalNotas = projetoAtivo.log.length + (projetoAtivo.consideracoes ? 1 : 0);
  if (temProjeto) {
    botaoProjeto.textContent = totalNotas ? `Projeto (${totalNotas})` : 'Projeto';
    botaoProjeto.dataset.hasProject = 'true';
  }

  campos.projeto_box.hidden = !andamentos.length && !temProjeto;
  if (!campos.projeto_box.hidden) {
    const cabecalho = campos.projeto_box.querySelector('.project-head');
    const mostrarCabecalho = Boolean(projetoAtivo.nome || projetoAtivo.etapa);
    cabecalho.hidden = !mostrarCabecalho;
    campos.projeto_nome.textContent = projetoAtivo.nome || 'Projeto da equipe';
    if (projetoAtivo.etapa) {
      campos.projeto_etapa.textContent = etapasProjeto[projetoAtivo.etapa];
      campos.projeto_etapa.dataset.stage = projetoAtivo.etapa;
      campos.projeto_etapa.hidden = false;
    } else {
      campos.projeto_etapa.hidden = true;
    }

    let resumoProjeto = '';
    if (projetoAtivo.log.length) {
      const ultima = projetoAtivo.log[0];
      const prefixo = [ultima.d, ultima.a].filter(Boolean).join(' · ');
      const extra = projetoAtivo.log.length > 1 ? ` (+${projetoAtivo.log.length - 1} no diário)` : '';
      resumoProjeto = `${prefixo ? `${prefixo}: ` : ''}${ultima.t}${extra}`;
    } else if (projetoAtivo.consideracoes) {
      resumoProjeto = projetoAtivo.consideracoes;
    }
    if (resumoProjeto.length > 190) resumoProjeto = `${resumoProjeto.slice(0, 190)}…`;
    campos.projeto_resumo.textContent = resumoProjeto;
    campos.projeto_resumo.hidden = !resumoProjeto;

    const linkProjeto = linkSeguro(projetoAtivo.link);
    if (linkProjeto) {
      campos.projeto_link.href = linkProjeto;
      campos.projeto_link.hidden = false;
    } else {
      campos.projeto_link.hidden = true;
    }

    campos.andamento.textContent = andamentos.map(([info, nome]) => (
      `${nome} · ${situacoes[info.situacao]}${info.responsavel ? ` · ${info.responsavel}` : ''}`
    )).join('  |  ');
  }
  return card;
}

function normalizar(texto) {
  return texto.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function sincronizarBotoesNavegacao() {
  for (const opcao of get('views').querySelectorAll('button')) {
    opcao.setAttribute('aria-pressed', String(opcao.dataset.view === dados.modo));
  }
  for (const opcao of get('inscricao-filter').querySelectorAll('button')) {
    opcao.setAttribute('aria-pressed', String(opcao.dataset.inscricao === dados.inscricao));
  }
}

function selecionarVisao(modo, inscricao = dados.inscricao) {
  dados.modo = modo;
  dados.inscricao = inscricao;
  sincronizarBotoesNavegacao();
  renderizar();
}

function renderizar() {
  const agora = new Date();
  const selecao = Object.fromEntries(new FormData(filtros));
  const termo = normalizar(selecao.termo.trim());
  const baseVisao = priorizar(dados.catalogo, selecao.ordem, agora).filter(item => {
    const fase = janela(item, agora);
    const classe = classificacao(item, agora);
    const vistas = {
      abertas: fase === 'aberta' && classe !== 'incompativel',
      acompanhamento: dados.andamento.some(info => info.oportunidade_id === item.id && acompanhamentoRelevante(info)),
      acompanhar: fase === 'acompanhar',
      arquivo: fase === 'encerrada' || classe === 'incompativel'
    };
    const equipe = progresso(item.id, null);
    const projeto = lerProjetoNotas(equipe?.notas);
    const textoBusca = [
      item.titulo, item.organizador, item.resumo,
      equipe?.responsavel ?? '', projeto.nome, projeto.consideracoes,
      etapasProjeto[projeto.etapa] ?? '', ...projeto.log.map(entry => `${entry.a} ${entry.t}`)
    ].join(' ');
    return vistas[dados.modo] && (!selecao.categoria || item.categoria === selecao.categoria) &&
      (!selecao.premio || item.premio_tipo === selecao.premio) && (!selecao.modalidade || item.modalidade === selecao.modalidade) &&
      (!selecao.modo || item[selecao.modo]) && (!termo || normalizar(textoBusca).includes(termo));
  });

  const inscritosNaVisao = baseVisao.filter(item => inscricaoRegistrada(progresso(item.id, null)));
  const faltamNaVisao = baseVisao.filter(item => !inscricaoRegistrada(progresso(item.id, null)));
  const resultado = dados.inscricao === 'inscritos'
    ? inscritosNaVisao
    : dados.inscricao === 'faltam' ? faltamNaVisao : baseVisao;

  const abertasAtivas = dados.catalogo.filter(item => janela(item, agora) === 'aberta' && classificacao(item, agora) !== 'incompativel');
  const abertasInscritas = abertasAtivas.filter(item => inscricaoRegistrada(progresso(item.id, null)));
  const abertasFaltam = abertasAtivas.filter(item => !inscricaoRegistrada(progresso(item.id, null)));
  const totalInscritas = dados.catalogo.filter(item => inscricaoRegistrada(progresso(item.id, null))).length;

  const pendentesComData = priorizar(abertasFaltam.filter(item => item.inscricao_fim || item.entrega_fim), 'prazo', agora);
  const proximo = pendentesComData[0];

  get('stat-missing').textContent = abertasFaltam.length;
  get('stat-registered').textContent = totalInscritas;
  get('stat-watch').textContent = dados.catalogo.filter(item => janela(item, agora) === 'acompanhar').length;
  if (proximo) {
    const urg = urgenciaPrazo(proximo, agora);
    const dataRef = proximo.inscricao_fim || proximo.entrega_fim;
    const diaMes = dataExibida(dataRef).slice(0, 5);
    get('stat-next').textContent = `${diaMes} · ${urg.rotulo}`;
    get('stat-next-sub').textContent = proximo.titulo;
  } else {
    get('stat-next').textContent = 'Em dia';
    get('stat-next-sub').textContent = 'Nenhuma inscrição pendente com prazo';
  }

  get('count-todas').textContent = baseVisao.length;
  get('count-faltam').textContent = faltamNaVisao.length;
  get('count-inscritos').textContent = inscritosNaVisao.length;
  const pct = abertasAtivas.length ? Math.round((abertasInscritas.length / abertasAtivas.length) * 100) : 0;
  get('progress-text').textContent = `${abertasInscritas.length} de ${abertasAtivas.length} abertas inscritas (${pct}%)`;
  get('progress-fill').style.width = `${pct}%`;

  get('list-title').textContent = `${expansao[dados.modo]}${sufixoInscricao[dados.inscricao]}`;
  get('result-count').textContent = `${resultado.length} ${resultado.length === 1 ? 'oportunidade' : 'oportunidades'}`;
  get('empty').hidden = resultado.length !== 0;
  get('results').replaceChildren(...resultado.map(item => montarCard(item, agora)));
}

function mostrarPainel() {
  get('access').hidden = true;
  get('dashboard').hidden = false;
  get('sign-out').hidden = modoLocal;
  get('context').textContent = publico ? 'Catálogo de oportunidades' : modoLocal ? 'Prévia local' : 'Área da equipe';
  renderizar();
}

function mostrarAcesso(mensagem, { erro = false, novaSenha = false, esconderLogin = false } = {}) {
  get('dashboard').hidden = true;
  get('access').hidden = false;
  get('sign-out').hidden = !dados.sessao;
  get('context').textContent = 'Painel privado';
  login.hidden = novaSenha || esconderLogin;
  password.hidden = !novaSenha;
  status(get('auth-status'), mensagem, erro);
}

async function carregarNuvem() {
  const seq = ++loadSequence;
  const [catalogo, acompanhamento] = await Promise.all([
    client.from('radar_oportunidades').select('*'), client.from('radar_acompanhamento').select('*')
  ]);
  if (seq !== loadSequence || !dados.sessao) return false;
  if (catalogo.error || acompanhamento.error) throw new Error('Não foi possível carregar os dados. Verifique a conexão e o acesso ao projeto.');
  dados.catalogo = catalogo.data;
  dados.andamento = acompanhamento.data;
  return true;
}

async function sessaoAlterada(evento, sessao) {
  const seq = ++authSequence;
  dados.sessao = sessao;
  if (!sessao) {
    loadSequence++;
    dados.catalogo = [];
    dados.andamento = [];
    get('results').replaceChildren();
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    editForm.reset();
    trackForm.reset();
    mostrarAcesso('Entre com o e-mail autorizado pela equipe.');
    return;
  }
  if (evento === 'PASSWORD_RECOVERY') recovery = true;
  if (recovery) {
    mostrarAcesso('Defina sua senha para acessar o painel.', { novaSenha: true });
    return;
  }
  const { data, error } = await client.from('radar_membros').select('id').eq('id', sessao.user.id).maybeSingle();
  if (seq !== authSequence) return;
  if (error || !data) {
    mostrarAcesso(error ? 'Não foi possível verificar seu acesso ao painel.' : 'Esta conta não consta na lista de integrantes autorizados.', { erro: true });
    return;
  }
  if (await carregarNuvem() && seq === authSequence) mostrarPainel();
}

function dadosLocais(defaults) {
  try {
    const anterior = localStorage.getItem('radar-painel-previa-v1');
    if (anterior) return JSON.parse(anterior);
  } catch {
    // A abertura da prévia independe da disponibilidade do armazenamento do navegador.
  }
  return { catalogo: defaults, andamento: [] };
}

function manterPrevia(andamento = dados.andamento) {
  localStorage.setItem('radar-painel-previa-v1', JSON.stringify({ catalogo: dados.catalogo, andamento }));
}

async function iniciar() {
  if (modoLocal) {
    Object.assign(dados, dadosLocais(config.catalogo));
    mostrarPainel();
    status(get('app-status'), publico ? 'Edições e acompanhamento ficam neste navegador.' : 'Prévia local · alterações ficam neste navegador.');
    return;
  }
  if (!config.supabaseUrl || !config.publishableKey) throw new Error('O painel aguarda a configuração do Supabase.');
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.107.0/+esm');
  client = createClient(config.supabaseUrl, config.publishableKey);
  client.auth.onAuthStateChange((evento, sessao) => {
    // Afaste as consultas ao banco da seção crítica da biblioteca de autenticação.
    setTimeout(() => sessaoAlterada(evento, sessao).catch(erro => mostrarAcesso(erro.message, { erro: true })), 0);
  });
}

async function processar(form, feedback, operacao) {
  const botao = form.querySelector('[type=submit]');
  botao.disabled = true;
  status(feedback, 'Processando…');
  try {
    await operacao();
    if (feedback.textContent === 'Processando…') status(feedback, '');
  } catch (erro) {
    status(feedback, erro.message, true);
  } finally {
    botao.disabled = false;
  }
}

login.addEventListener('submit', evento => {
  evento.preventDefault();
  processar(login, get('auth-status'), async () => {
    const { error } = await client.auth.signInWithPassword({ email: login.elements.email.value.trim(), password: login.elements.senha.value });
    if (error) throw new Error('Não foi possível entrar. Confira o e-mail e a senha.');
    login.elements.senha.value = '';
  });
});

get('recover').addEventListener('click', () => {
  if (!login.elements.email.reportValidity()) return;
  const botao = get('recover');
  botao.disabled = true;
  processar(login, get('auth-status'), async () => {
    const { error } = await client.auth.resetPasswordForEmail(login.elements.email.value.trim(), { redirectTo: new URL('./', location.href).href });
    if (error) throw new Error('Não foi possível solicitar a recuperação agora.');
    status(get('auth-status'), 'Se o endereço estiver cadastrado, confira a caixa de entrada.');
  }).finally(() => { botao.disabled = false; });
});

password.addEventListener('submit', evento => {
  evento.preventDefault();
  processar(password, get('auth-status'), async () => {
    const { error } = await client.auth.updateUser({ password: password.elements.senha.value });
    if (error) throw new Error('Não foi possível definir a senha. Tente outra senha ou solicite um novo link.');
    password.reset();
    recovery = false;
    await sessaoAlterada('SIGNED_IN', dados.sessao);
  });
});

get('sign-out').addEventListener('click', async () => {
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) status(get('dashboard').hidden ? get('auth-status') : get('app-status'), 'Não foi possível sair. Tente novamente.', true);
});

get('refresh').addEventListener('click', async () => {
  try {
    if (modoLocal) Object.assign(dados, dadosLocais(dados.catalogo));
    else if (!await carregarNuvem()) return;
    renderizar();
    status(get('app-status'), modoLocal ? 'Dados deste navegador atualizados.' : 'Dados compartilhados atualizados.');
  } catch (erro) {
    status(get('app-status'), erro.message, true);
  }
});

get('views').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-view]');
  if (!botao) return;
  selecionarVisao(botao.dataset.view, dados.inscricao);
});

get('inscricao-filter').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-inscricao]');
  if (!botao) return;
  selecionarVisao(dados.modo, botao.dataset.inscricao);
});

document.querySelector('.stats').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-quick]');
  if (!botao) return;
  const acao = botao.dataset.quick;
  if (acao === 'faltam') selecionarVisao('abertas', 'faltam');
  else if (acao === 'inscritos') selecionarVisao('acompanhamento', 'inscritos');
  else if (acao === 'proximo') {
    filtros.elements.ordem.value = 'prazo';
    selecionarVisao('abertas', 'faltam');
  } else if (acao === 'acompanhar') selecionarVisao('acompanhar', 'todas');
});

filtros.addEventListener('submit', evento => evento.preventDefault());
filtros.addEventListener('input', renderizar);
filtros.addEventListener('change', renderizar);
document.querySelectorAll('[data-close]').forEach(botao => botao.addEventListener('click', () => botao.closest('dialog').close()));

function abrirEdicao(item = null) {
  editForm.reset();
  status(get('edit-feedback'), '');
  get('edit-title').textContent = item ? 'Editar oportunidade' : 'Nova oportunidade';
  editForm.elements.id.value = item?.id ?? '';
  editForm.elements.versao.value = item?.versao ?? 1;
  editForm.elements.verificada_em.value = dataLocal();
  editForm.elements.modalidade.value = 'online';
  editForm.elements.premio_tipo.value = 'incerto';
  editForm.elements.evidencia.value = 'anuncio';
  if (item) {
    for (const [chave, valor] of Object.entries(item)) {
      const campo = editForm.elements.namedItem(chave);
      if (campo?.type === 'checkbox') campo.checked = valor;
      else if (campo) campo.value = valor ?? '';
    }
    if (item.inscricao_fim_em) editForm.elements.inscricao_hora.value = formatTime.format(new Date(item.inscricao_fim_em));
  }
  get('edit-dialog').showModal();
}

get('add').addEventListener('click', () => abrirEdicao());

editForm.addEventListener('submit', evento => {
  evento.preventDefault();
  processar(editForm, get('edit-feedback'), async () => {
    const { id, versao, inscricao_hora: hora, ...campos } = Object.fromEntries(new FormData(editForm));
    const valor = Object.fromEntries(Object.entries(campos).map(([chave, texto]) => [chave, texto.trim()]));
    if (!linkSeguro(valor.fonte)) throw new Error('Informe um link que comece com https:// e não inclua credenciais.');
    for (const campo of ['inscricao_inicio', 'inscricao_fim', 'entrega_fim']) valor[campo] ||= null;
    if (hora && !valor.inscricao_fim) throw new Error('Preencha a data de encerramento junto com a hora.');
    if (valor.inscricao_inicio && valor.inscricao_fim && valor.inscricao_inicio > valor.inscricao_fim) throw new Error('O início da inscrição precisa ser anterior ao encerramento.');
    valor.inscricao_fim_em = hora ? `${valor.inscricao_fim}T${hora}:00-03:00` : null;
    valor.aderencia = Number(valor.aderencia);
    valor.solo = editForm.elements.solo.checked;
    valor.equipe = editForm.elements.equipe.checked;

    let salvo;
    if (modoLocal) {
      salvo = { id: id || crypto.randomUUID(), versao: id ? Number(versao) + 1 : 1, ...valor };
    } else {
      const tabela = client.from('radar_oportunidades');
      const query = id ? tabela.update({ ...valor, versao: Number(versao) + 1 }).eq('id', id).eq('versao', versao) : tabela.insert(valor);
      const { data, error } = await query.select().maybeSingle();
      if (error) throw new Error('Falha ao salvar. Revise os campos e confira se sua sessão continua ativa.');
      if (!data) throw new Error('Outro integrante editou este registro. Feche, atualize os dados e reabra antes de salvar novamente.');
      salvo = data;
    }
    dados.catalogo = [...dados.catalogo.filter(item => item.id !== salvo.id), salvo];
    if (modoLocal) manterPrevia();
    else loadSequence++;
    get('edit-dialog').close();
    renderizar();
    status(get('app-status'), 'Oportunidade salva.');
  });
});

function membroAtual() {
  return trackForm.elements.escopo.value === 'solo' ? dados.sessao?.user.id ?? 'preview' : null;
}

function autorPadrao() {
  try {
    return localStorage.getItem('radar-autor-v1') ?? '';
  } catch {
    return '';
  }
}

function salvarAutorPadrao(autor) {
  if (!autor) return;
  try {
    localStorage.setItem('radar-autor-v1', autor);
  } catch {
    // Armazenamento opcional.
  }
}

function coletarProjetoDoFormulario(incluirRascunho = false) {
  const log = [...logEmEdicao];
  if (incluirRascunho) {
    const rascunho = trackForm.elements.log_texto.value.trim();
    if (rascunho) {
      const autor = trackForm.elements.log_autor.value.trim() || trackForm.elements.responsavel.value.trim();
      salvarAutorPadrao(autor);
      log.unshift({ d: dataExibida(dataLocal()).slice(0, 5), a: autor, t: rascunho });
    }
  }
  return {
    nome: trackForm.elements.projeto_nome.value.trim(),
    etapa: trackForm.elements.etapa.value,
    link: trackForm.elements.projeto_link.value.trim(),
    consideracoes: trackForm.elements.consideracoes.value.trim(),
    log
  };
}

function atualizarCapacidadeNotas() {
  const serializado = serializarProjetoNotas(coletarProjetoDoFormulario(true));
  const usado = serializado.length;
  const el = get('notes-capacity');
  el.textContent = `${usado} / ${LIMITE_NOTAS} caracteres`;
  el.dataset.over = String(usado > LIMITE_NOTAS);
}

function renderizarDiario() {
  const lista = get('devlog-list');
  const vazio = get('devlog-empty');
  vazio.hidden = logEmEdicao.length !== 0;
  lista.replaceChildren(...logEmEdicao.map((entrada, indice) => {
    const li = document.createElement('li');
    li.className = 'devlog-item';
    const meta = document.createElement('div');
    meta.className = 'devlog-meta';
    const info = document.createElement('span');
    info.textContent = [entrada.d || 'Sem data', entrada.a].filter(Boolean).join(' · ');
    const remover = document.createElement('button');
    remover.type = 'button';
    remover.className = 'devlog-remove';
    remover.dataset.removeLog = String(indice);
    remover.textContent = 'Remover';
    meta.append(info, remover);
    const corpo = document.createElement('p');
    corpo.textContent = entrada.t;
    li.append(meta, corpo);
    return li;
  }));
  atualizarCapacidadeNotas();
}

function adicionarEntradaDiario() {
  const texto = trackForm.elements.log_texto.value.trim();
  if (!texto) {
    trackForm.elements.log_texto.focus();
    return;
  }
  const autor = trackForm.elements.log_autor.value.trim() || trackForm.elements.responsavel.value.trim();
  salvarAutorPadrao(autor);
  logEmEdicao.unshift({ d: dataExibida(dataLocal()).slice(0, 5), a: autor, t: texto });
  trackForm.elements.log_texto.value = '';
  renderizarDiario();
  trackForm.elements.log_texto.focus();
}

function preencherAcompanhamento() {
  const registro = progresso(trackForm.elements.id.value, membroAtual());
  const projeto = lerProjetoNotas(registro?.notas);
  trackForm.elements.situacao.value = registro?.situacao ?? 'avaliar';
  trackForm.elements.responsavel.value = registro?.responsavel ?? '';
  trackForm.elements.etapa.value = projeto.etapa;
  trackForm.elements.projeto_nome.value = projeto.nome;
  trackForm.elements.projeto_link.value = projeto.link;
  trackForm.elements.consideracoes.value = projeto.consideracoes;
  trackForm.elements.log_autor.value = autorPadrao() || registro?.responsavel || '';
  trackForm.elements.log_texto.value = '';
  logEmEdicao = projeto.log.map(item => ({ ...item }));
  renderizarDiario();
}

function abrirAcompanhamento(item) {
  trackForm.reset();
  trackForm.elements.id.value = item.id;
  get('track-title').textContent = item.titulo;
  status(get('track-feedback'), '');
  preencherAcompanhamento();
  get('track-dialog').showModal();
}

function aplicarAcompanhamento(registro) {
  const andamento = dados.andamento.filter(info => info.oportunidade_id !== registro.oportunidade_id || info.membro_id !== registro.membro_id);
  andamento.push(registro);
  if (modoLocal) manterPrevia(andamento);
  else loadSequence++;
  dados.andamento = andamento;
}

async function alternarInscricao(item, botao) {
  if (inscricoesPendentes.has(item.id)) return;
  const equipe = progresso(item.id, null);
  if (equipe?.situacao === 'enviado' || equipe?.situacao === 'resultado') {
    abrirAcompanhamento(item);
    return;
  }

  const desmarcar = equipe?.situacao === 'inscrito';
  const novaSituacao = desmarcar ? 'avaliar' : 'inscrito';
  const conta = dados.sessao?.user.id;
  const feedback = get('app-status');
  inscricoesPendentes.add(item.id);
  botao.disabled = true;
  status(feedback, desmarcar ? 'Desmarcando inscrição da equipe…' : 'Salvando inscrição da equipe…');
  try {
    if (modoLocal) {
      aplicarAcompanhamento({
        oportunidade_id: item.id, membro_id: null, responsavel: '', notas: '', ...equipe, situacao: novaSituacao
      });
    } else {
      const tabela = client.from('radar_acompanhamento');
      const query = equipe
        ? tabela.update({ situacao: novaSituacao }).eq('id', equipe.id).eq('situacao', equipe.situacao)
        : tabela.insert({ oportunidade_id: item.id, membro_id: null, situacao: novaSituacao });
      const { data, error } = await query.select().maybeSingle();
      if (conta !== dados.sessao?.user.id) return;
      if (error && error.code !== '23505') throw new Error('Não foi possível atualizar a inscrição. Tente novamente.');
      if (data) aplicarAcompanhamento(data);
      else {
        if (!await carregarNuvem()) return;
        const atual = progresso(item.id, null);
        const concluido = desmarcar ? !inscricaoRegistrada(atual) : inscricaoRegistrada(atual);
        if (!concluido) {
          throw new Error('O acompanhamento mudou desde a última leitura. Confira a situação atual antes de alterar.');
        }
      }
    }
    status(feedback, desmarcar ? `Inscrição desmarcada: ${item.titulo}.` : `Inscrição da equipe marcada: ${item.titulo}.`);
  } catch (erro) {
    status(feedback, modoLocal ? 'O navegador não conseguiu guardar a inscrição.' : erro.message, true);
  } finally {
    inscricoesPendentes.delete(item.id);
    if (conta === dados.sessao?.user.id) {
      const retomarFoco = [botao, document.body].includes(document.activeElement);
      renderizar();
      if (retomarFoco) get('results').querySelector(`[data-action=register][data-id="${CSS.escape(item.id)}"]`)?.focus();
    }
  }
}

get('results').addEventListener('click', evento => {
  const botao = evento.target.closest('button[data-id]');
  const item = botao && itemPorId(botao.dataset.id);
  if (!item) return;
  if (botao.dataset.action === 'edit') abrirEdicao(item);
  else if (botao.dataset.action === 'register') alternarInscricao(item, botao);
  else if (botao.dataset.action === 'track') abrirAcompanhamento(item);
});

get('add-log').addEventListener('click', adicionarEntradaDiario);
trackForm.elements.log_texto.addEventListener('keydown', evento => {
  if (evento.key === 'Enter') {
    evento.preventDefault();
    adicionarEntradaDiario();
  }
});
get('devlog-list').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-remove-log]');
  if (!botao) return;
  logEmEdicao.splice(Number(botao.dataset.removeLog), 1);
  renderizarDiario();
});
trackForm.addEventListener('input', atualizarCapacidadeNotas);
trackForm.elements.escopo.addEventListener('change', preencherAcompanhamento);
trackForm.addEventListener('submit', evento => {
  evento.preventDefault();
  processar(trackForm, get('track-feedback'), async () => {
    const id = trackForm.elements.id.value;
    const situacao = trackForm.elements.situacao.value;
    const responsavel = trackForm.elements.responsavel.value.trim();
    const projeto = coletarProjetoDoFormulario(true);
    if (projeto.link && !linkSeguro(projeto.link)) {
      throw new Error('O link do projeto precisa começar com https:// e não incluir credenciais.');
    }
    const notas = serializarProjetoNotas(projeto);
    if (notas.length > LIMITE_NOTAS) {
      throw new Error(`O conteúdo do projeto passou do limite (${notas.length}/${LIMITE_NOTAS} caracteres). Resuma as considerações ou remova anotações antigas do diário.`);
    }
    const registro = { oportunidade_id: id, membro_id: membroAtual(), situacao, responsavel, notas };
    let salvo = registro;
    if (!modoLocal) {
      const { data, error } = await client.from('radar_acompanhamento').upsert(registro, { onConflict: 'oportunidade_id,membro_id' }).select().single();
      if (error) throw new Error('Falha ao salvar o projeto. Confira a conexão e seu acesso.');
      salvo = data;
    }
    aplicarAcompanhamento(salvo);
    get('track-dialog').close();
    renderizar();
    status(get('app-status'), registro.membro_id ? 'Projeto individual salvo.' : 'Projeto e considerações da equipe salvos.');
  });
});

iniciar().catch(erro => mostrarAcesso(erro.message, { erro: true, esconderLogin: true }));

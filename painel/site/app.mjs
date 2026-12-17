import config from './config.mjs';
import { categorias, premios, modalidades, situacoes, dataLocal, dataExibida, janela, classificacao, pontuacao, priorizar } from './rank.mjs';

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
const situacaoOportunidade = { pronta: 'Compatível', pendente: 'A verificar', incompativel: 'Fora do perfil', arquivo: 'Em observação' };
const marcas = ['categoria', 'modalidade', 'status', 'titulo', 'organizador', 'resumo', 'premio', 'prazo', 'modo', 'regra', 'metadados', 'andamento'];
const dados = { catalogo: [], andamento: [], modo: 'abertas', sessao: null };
const inscricoesPendentes = new Set();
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

function inscricaoRegistrada(registro) {
  return ['inscrito', 'enviado', 'resultado'].includes(registro?.situacao);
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
  const campos = Object.fromEntries(marcas.map(chave => [chave, card.querySelector(`[data-field=${chave}]`)]));
  const resultado = classificacao(item, agora);
  const fase = janela(item, agora);
  const modos = [item.solo ? 'Solo' : '', item.equipe ? 'Equipe de 4' : ''].filter(Boolean).join(' ou ');
  const detalhes = [
    `Verificada em ${dataExibida(item.verificada_em)}`,
    `Idioma da entrega: ${item.idioma}`,
    item.inscricao_inicio ? `Início das inscrições: ${dataExibida(item.inscricao_inicio)}` : '',
    item.entrega_fim ? `Entrega: ${dataExibida(item.entrega_fim)}` : '',
    resultado === 'pronta' ? `Relevância: ${pontuacao(item, agora)}/100` : ''
  ];
  const estado = fase === 'encerrada' ? 'Encerrada' : situacaoOportunidade[resultado];
  const texto = {
    categoria: categorias[item.categoria], modalidade: modalidades[item.modalidade], status: estado,
    titulo: item.titulo, organizador: item.organizador, resumo: item.resumo, premio: item.premio,
    prazo: dataExibida(item.inscricao_fim, item.inscricao_fim_em), modo: modos || 'Consulte as regras',
    regra: item.regra, metadados: detalhes.filter(Boolean).join(' · ')
  };
  for (const [chave, valor] of Object.entries(texto)) campos[chave].textContent = valor;
  campos.status.dataset.kind = resultado;

  const link = card.querySelector('[data-field=link]');
  const destino = linkSeguro(item.fonte);
  if (destino) link.href = destino;
  else link.hidden = true;

  for (const botao of card.querySelectorAll('[data-action]')) botao.dataset.id = item.id;
  const equipe = progresso(item.id, null);
  const inscrever = card.querySelector('[data-action=register]');
  inscrever.hidden = item.categoria !== 'hackathon';
  inscrever.disabled = inscricoesPendentes.has(item.id);
  if (inscricaoRegistrada(equipe)) {
    inscrever.textContent = 'Editar inscrição da equipe';
    inscrever.dataset.registered = 'true';
  }
  const solo = progresso(item.id, dados.sessao?.user.id ?? 'preview');
  const andamentos = [[equipe, 'Equipe'], [solo, 'Meu solo']].filter(([info]) => info);
  campos.andamento.hidden = !andamentos.length;
  campos.andamento.textContent = andamentos.map(([info, nome]) => `${nome} · ${situacoes[info.situacao]}${info.responsavel ? ` · ${info.responsavel}` : ''}`).join('\n');
  return card;
}

function normalizar(texto) {
  return texto.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function renderizar() {
  const agora = new Date();
  const selecao = Object.fromEntries(new FormData(filtros));
  const termo = normalizar(selecao.termo.trim());
  const resultado = priorizar(dados.catalogo, selecao.ordem, agora).filter(item => {
    const fase = janela(item, agora);
    const classe = classificacao(item, agora);
    const vistas = {
      abertas: fase === 'aberta' && classe !== 'incompativel',
      acompanhamento: dados.andamento.some(info => info.oportunidade_id === item.id),
      acompanhar: fase === 'acompanhar',
      arquivo: fase === 'encerrada' || classe === 'incompativel'
    };
    return vistas[dados.modo] && (!selecao.categoria || item.categoria === selecao.categoria) &&
      (!selecao.premio || item.premio_tipo === selecao.premio) && (!selecao.modalidade || item.modalidade === selecao.modalidade) &&
      (!selecao.modo || item[selecao.modo]) && (!termo || normalizar([item.titulo, item.organizador, item.resumo].join(' ')).includes(termo));
  });

  get('stat-ready').textContent = dados.catalogo.filter(item => classificacao(item, agora) === 'pronta').length;
  get('stat-pending').textContent = dados.catalogo.filter(item => classificacao(item, agora) === 'pendente').length;
  get('stat-tracked').textContent = new Set(dados.andamento.map(item => item.oportunidade_id)).size;
  get('stat-watch').textContent = dados.catalogo.filter(item => janela(item, agora) === 'acompanhar').length;
  get('list-title').textContent = expansao[dados.modo];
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
  dados.modo = botao.dataset.view;
  for (const opcao of get('views').querySelectorAll('button')) opcao.setAttribute('aria-pressed', String(opcao === botao));
  renderizar();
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

function preencherAcompanhamento() {
  const registro = progresso(trackForm.elements.id.value, membroAtual());
  trackForm.elements.situacao.value = registro?.situacao ?? 'avaliar';
  trackForm.elements.responsavel.value = registro?.responsavel ?? '';
  trackForm.elements.notas.value = registro?.notas ?? '';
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

async function marcarInscricao(item, botao) {
  if (inscricoesPendentes.has(item.id)) return;
  const equipe = progresso(item.id, null);
  if (inscricaoRegistrada(equipe)) {
    abrirAcompanhamento(item);
    return;
  }

  const conta = dados.sessao?.user.id;
  const feedback = get('app-status');
  inscricoesPendentes.add(item.id);
  botao.disabled = true;
  status(feedback, 'Salvando inscrição da equipe…');
  try {
    if (modoLocal) {
      aplicarAcompanhamento({
        oportunidade_id: item.id, membro_id: null, responsavel: '', notas: '', ...equipe, situacao: 'inscrito'
      });
    } else {
      const tabela = client.from('radar_acompanhamento');
      const query = equipe
        ? tabela.update({ situacao: 'inscrito' }).eq('id', equipe.id).eq('situacao', equipe.situacao)
        : tabela.insert({ oportunidade_id: item.id, membro_id: null, situacao: 'inscrito' });
      const { data, error } = await query.select().maybeSingle();
      if (conta !== dados.sessao?.user.id) return;
      if (error && error.code !== '23505') throw new Error('Não foi possível salvar a inscrição. Tente novamente.');
      if (data) aplicarAcompanhamento(data);
      else {
        if (!await carregarNuvem()) return;
        if (!inscricaoRegistrada(progresso(item.id, null))) {
          throw new Error('O acompanhamento mudou desde a última leitura. Confira a situação atual antes de marcar.');
        }
      }
    }
    status(feedback, 'Inscrição da equipe marcada.');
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
  else if (botao.dataset.action === 'register' && item.categoria === 'hackathon') marcarInscricao(item, botao);
  else if (botao.dataset.action === 'track') abrirAcompanhamento(item);
});

trackForm.elements.escopo.addEventListener('change', preencherAcompanhamento);
trackForm.addEventListener('submit', evento => {
  evento.preventDefault();
  processar(trackForm, get('track-feedback'), async () => {
    const { id, situacao, responsavel, notas } = Object.fromEntries(new FormData(trackForm));
    const registro = { oportunidade_id: id, membro_id: membroAtual(), situacao, responsavel: responsavel.trim(), notas: notas.trim() };
    let salvo = registro;
    if (!modoLocal) {
      const { data, error } = await client.from('radar_acompanhamento').upsert(registro, { onConflict: 'oportunidade_id,membro_id' }).select().single();
      if (error) throw new Error('Falha ao salvar o acompanhamento. Confira a conexão e seu acesso.');
      salvo = data;
    }
    aplicarAcompanhamento(salvo);
    get('track-dialog').close();
    renderizar();
    status(get('app-status'), registro.membro_id ? 'Acompanhamento individual salvo.' : 'Acompanhamento da equipe salvo.');
  });
});

iniciar().catch(erro => mostrarAcesso(erro.message, { erro: true, esconderLogin: true }));

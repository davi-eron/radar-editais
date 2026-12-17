export const categorias = { hackathon: 'Hackathon', edital: 'Edital ou desafio', bolsa: 'Iniciação científica' };
export const premios = { dinheiro: 'Dinheiro', equipamento: 'Equipamento', fomento: 'Fomento', bolsa: 'Bolsa', misto: 'Misto', incerto: 'A verificar' };
export const modalidades = { online: 'Online', hibrido: 'Híbrido', presencial: 'Presencial', indefinido: 'A confirmar' };
export const situacoes = { avaliar: 'A avaliar', preparar: 'Em preparação', inscrito: 'Inscrito', enviado: 'Enviado', resultado: 'Resultado registrado', descartado: 'Descartado' };

const formatDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza' });
const formatHour = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', hour: '2-digit', minute: '2-digit' });

export function dataLocal(agora = new Date()) {
  return formatDate.format(agora);
}

export function dataExibida(data, instante) {
  if (instante) return `${dataExibida(dataLocal(new Date(instante)))} às ${formatHour.format(new Date(instante))}`;
  if (!data) return 'A confirmar';
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

export function janela(item, agora = new Date()) {
  const hoje = dataLocal(agora);
  const limite = item.inscricao_fim || item.entrega_fim;
  const expirou = item.inscricao_fim_em ? new Date(item.inscricao_fim_em) <= agora : limite && limite < hoje;
  if (item.fase === 'encerrada' || expirou) return 'encerrada';
  if (item.fase === 'acompanhar' || (item.inscricao_inicio && item.inscricao_inicio > hoje)) return 'acompanhar';
  return 'aberta';
}

export function classificacao(item, agora = new Date()) {
  if (janela(item, agora) !== 'aberta') return 'arquivo';
  if (item.elegibilidade === 'incompativel' || item.viagem === 'sem_custeio') return 'incompativel';
  if (item.elegibilidade === 'pendente' || item.viagem === 'a_confirmar' || item.premio_tipo === 'incerto' || item.evidencia === 'divergente') return 'pendente';
  return 'pronta';
}

export function pontuacao(item, agora = new Date()) {
  const tipos = { dinheiro: 24, equipamento: 22, misto: 24, bolsa: 24, fomento: 24, incerto: 0 };
  const evidencias = { regulamento: 18, anuncio: 10, divergente: 0 };
  const formatos = { online: 13, hibrido: 8, presencial: 5, indefinido: 0 };
  const dias = item.inscricao_fim ? (Date.parse(item.inscricao_fim) - Date.parse(dataLocal(agora))) / 86400000 : null;
  // Prazos viáveis ganham peso. A ordenação por prazo continua disponível para casos urgentes.
  const prazo = dias === null ? 2 : dias >= 5 && dias <= 28 ? 10 : dias >= 2 ? 6 : 2;
  return item.aderencia * 6 + tipos[item.premio_tipo] + evidencias[item.evidencia] + formatos[item.modalidade] + (item.solo && item.equipe ? 5 : 0) + prazo;
}

export function priorizar(itens, ordem, agora = new Date()) {
  const classes = { pronta: 0, pendente: 1, incompativel: 2, arquivo: 3 };
  function prazo(item) {
    return item.inscricao_fim_em ?? `${item.inscricao_fim ?? '9999-12-31'}T23:59:59-03:00`;
  }
  return [...itens].sort((a, b) => (
    classes[classificacao(a, agora)] - classes[classificacao(b, agora)] ||
    (ordem === 'prazo' ? Date.parse(prazo(a)) - Date.parse(prazo(b)) : pontuacao(b, agora) - pontuacao(a, agora)) ||
    a.titulo.localeCompare(b.titulo, 'pt-BR')
  ));
}

export const categorias = { hackathon: 'Hackathon', edital: 'Edital ou desafio', bolsa: 'Iniciação científica' };
export const premios = { dinheiro: 'Dinheiro', equipamento: 'Equipamento', fomento: 'Fomento', bolsa: 'Bolsa', misto: 'Misto', incerto: 'A verificar' };
export const modalidades = { online: 'Online', hibrido: 'Híbrido', presencial: 'Presencial', indefinido: 'A confirmar' };
export const situacoes = { avaliar: 'A avaliar', preparar: 'Em preparação', inscrito: 'Inscrito', enviado: 'Enviado', resultado: 'Resultado registrado', descartado: 'Descartado' };

const formatDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza' });
const formatHour = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', hour: '2-digit', minute: '2-digit' });
const formatWeekday = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', weekday: 'short' });

export function dataLocal(agora = new Date()) {
  return formatDate.format(agora);
}

export function dataExibida(data, instante) {
  if (instante) return `${dataExibida(dataLocal(new Date(instante)))} às ${formatHour.format(new Date(instante))}`;
  if (!data) return 'A confirmar';
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

export function dataDestaque(data, instante) {
  if (!data && !instante) return 'A confirmar';
  const dataIso = instante ? dataLocal(new Date(instante)) : data;
  const ref = new Date(`${dataIso}T12:00:00-03:00`);
  const bruto = formatWeekday.format(ref).replace(/\.$/, '');
  const diaSemana = bruto.charAt(0).toUpperCase() + bruto.slice(1);
  const [ano, mes, dia] = dataIso.split('-');
  const hora = instante ? ` · ${formatHour.format(new Date(instante))}` : '';
  return `${diaSemana}, ${dia}/${mes}/${ano}${hora}`;
}

export function diasRestantes(data, agora = new Date()) {
  if (!data) return null;
  return Math.round((Date.parse(`${data}T00:00:00Z`) - Date.parse(`${dataLocal(agora)}T00:00:00Z`)) / 86400000);
}

export function inscricaoRegistrada(registro) {
  return ['inscrito', 'enviado', 'resultado'].includes(registro?.situacao);
}

export function janela(item, agora = new Date()) {
  const hoje = dataLocal(agora);
  const limite = item.inscricao_fim || item.entrega_fim;
  const expirou = item.inscricao_fim_em ? new Date(item.inscricao_fim_em) <= agora : limite && limite < hoje;
  if (item.fase === 'encerrada' || expirou) return 'encerrada';
  if (item.fase === 'acompanhar' || (item.inscricao_inicio && item.inscricao_inicio > hoje)) return 'acompanhar';
  return 'aberta';
}

export function prazoEfetivo(item, agora = new Date()) {
  if (janela(item, agora) === 'acompanhar' && item.inscricao_inicio) {
    return `${item.inscricao_inicio}T00:00:00-03:00`;
  }
  return item.inscricao_fim_em ?? `${item.inscricao_fim ?? item.entrega_fim ?? '9999-12-31'}T23:59:59-03:00`;
}

export function urgenciaPrazo(item, agora = new Date()) {
  const fase = janela(item, agora);
  if (fase === 'encerrada') {
    const ref = item.inscricao_fim || item.entrega_fim;
    return {
      nivel: 'encerrada',
      tipo: 'encerrada',
      dias: ref ? diasRestantes(ref, agora) : null,
      rotulo: ref ? `Encerrada em ${dataExibida(ref)}` : 'Encerrada'
    };
  }
  if (fase === 'acompanhar') {
    if (item.inscricao_inicio) {
      const dias = diasRestantes(item.inscricao_inicio, agora);
      const rotulo = dias <= 0 ? 'Abre hoje' : dias === 1 ? 'Abre amanhã' : `Abre em ${dias} dias`;
      return { nivel: 'futura', tipo: 'abertura', dias, rotulo };
    }
    if (item.inscricao_fim) {
      const dias = diasRestantes(item.inscricao_fim, agora);
      return {
        nivel: 'futura',
        tipo: 'prevista',
        dias,
        rotulo: dias >= 0 ? `Prevista · ${dias} ${dias === 1 ? 'dia' : 'dias'}` : 'A acompanhar'
      };
    }
    return { nivel: 'indefinida', tipo: 'sem_data', dias: null, rotulo: 'Sem data publicada' };
  }

  const usaEntrega = !item.inscricao_fim && Boolean(item.entrega_fim);
  const dataAlvo = item.inscricao_fim || item.entrega_fim;
  if (!dataAlvo) {
    return { nivel: 'continua', tipo: 'continua', dias: null, rotulo: 'Fluxo contínuo' };
  }

  const dias = diasRestantes(dataAlvo, agora);
  let rotulo;
  if (dias <= 0) {
    if (!usaEntrega && item.inscricao_fim_em) {
      rotulo = `Vence hoje às ${formatHour.format(new Date(item.inscricao_fim_em))}`;
    } else {
      rotulo = usaEntrega ? 'Entrega vence hoje!' : 'Vence hoje!';
    }
  } else if (dias === 1) {
    rotulo = usaEntrega ? 'Entrega amanhã' : 'Vence amanhã';
  } else {
    rotulo = usaEntrega ? `Entrega em ${dias} dias` : `Faltam ${dias} dias`;
  }

  const nivel = dias <= 3 ? 'critico' : dias <= 7 ? 'alerta' : dias <= 15 ? 'proximo' : 'tranquilo';
  return { nivel, tipo: usaEntrega ? 'entrega' : 'inscricao', dias, rotulo };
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
  const dataRef = item.inscricao_fim || item.entrega_fim;
  const dias = dataRef ? diasRestantes(dataRef, agora) : null;
  // Prazos viáveis ganham peso. A ordenação por prazo continua disponível para casos urgentes.
  const prazo = dias === null ? 2 : dias >= 5 && dias <= 28 ? 10 : dias >= 2 ? 6 : 2;
  return item.aderencia * 6 + tipos[item.premio_tipo] + evidencias[item.evidencia] + formatos[item.modalidade] + (item.solo && item.equipe ? 5 : 0) + prazo;
}

export function priorizar(itens, ordem, agora = new Date()) {
  const classes = { pronta: 0, pendente: 1, incompativel: 2, arquivo: 3 };
  function grupoPrazo(item) {
    const fase = janela(item, agora);
    const classe = classificacao(item, agora);
    if (fase === 'aberta' && classe !== 'incompativel') return 0;
    if (fase === 'acompanhar') return 1;
    return 2;
  }
  function entregaEfetiva(item) {
    return `${item.entrega_fim ?? item.inscricao_fim ?? '9999-12-31'}T23:59:59-03:00`;
  }
  return [...itens].sort((a, b) => {
    if (ordem === 'prazo') {
      return (
        grupoPrazo(a) - grupoPrazo(b) ||
        Date.parse(prazoEfetivo(a, agora)) - Date.parse(prazoEfetivo(b, agora)) ||
        pontuacao(b, agora) - pontuacao(a, agora) ||
        a.titulo.localeCompare(b.titulo, 'pt-BR')
      );
    }
    if (ordem === 'entrega') {
      return (
        grupoPrazo(a) - grupoPrazo(b) ||
        Date.parse(entregaEfetiva(a)) - Date.parse(entregaEfetiva(b)) ||
        Date.parse(prazoEfetivo(a, agora)) - Date.parse(prazoEfetivo(b, agora)) ||
        a.titulo.localeCompare(b.titulo, 'pt-BR')
      );
    }
    return (
      classes[classificacao(a, agora)] - classes[classificacao(b, agora)] ||
      pontuacao(b, agora) - pontuacao(a, agora) ||
      a.titulo.localeCompare(b.titulo, 'pt-BR')
    );
  });
}

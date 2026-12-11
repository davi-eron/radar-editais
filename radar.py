import argparse
import json
import logging
import math
import os
import re
import tempfile
import time
import unicodedata
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

import feedparser
import requests
from bs4 import BeautifulSoup
from soupsieve import SelectorSyntaxError, closest

from triagem import DINHEIRO, Evidencias, intervalo, normalizar as normalizar_regras, prazo_aberto, verificar


PASTA = Path(__file__).resolve().parent
HORARIO_BRASILIA = timezone(timedelta(hours=-3))
TIMEOUT = (8, 20)
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36"
)
POSITIVAS = (
    "edital", "chamada", "subvenção", "fomento", "startup", "centelha", "tecnova",
    "catalisa", "hackathon", "bolsa", "inovação", "pré-aceleração", "aceleração",
    "pré-incubação", "incubação", "prêmio", "seleção", "seleções", "subvenções",
    "prize", "maratona de programação", "desafio", "challenge", "solve for tomorrow",
)
NEGATIVAS = (
    "resultado final", "resultados finais", "homologação", "retificação de contrato",
    "extrato de dispensa", "licitação", "licitações", "pregão", "pregões", "concurso público",
    "estágio remunerado", "processo eleitoral", "cancelado", "cancelamento", "vagas de emprego",
    "seleção de servidores", "seleção de discentes", "curso de pós-graduação",
    "cursos de pós-graduação", "curso superior de pós-graduação", "cursos superiores de pós-graduação",
)
ENCERRADAS = (
    "inscrições encerradas", "inscrições fechadas", "inscrições finalizadas",
    "registration closed", "registrations closed", "celebrating results",
)
PREFERENCIAS = (
    (6, ("centelha", "sebrae", "startup nordeste")),
    (3, ("pessoa física", "pessoas físicas", "sem cnpj", "sem empresa formalizada",
         "cnpj após aprovação", "cnpj após a aprovação")),
    (2, ("rio grande do norte", "rn", "parelhas", "ifrn", "nordeste", "online", "remoto")),
    (2, ("subvenção", "bolsa", "fundo perdido", "não reembolsável")),
    (1, ("software", "inteligência artificial", "artificial intelligence", "automação",
         "aplicativo", "mobile", "tecnologia", "inovação", "socioambiental")),
)
RASTREAMENTO = {"fbclid", "gclid", "dclid", "msclkid", "mc_cid", "mc_eid"}
LOG = logging.getLogger("radar")


@dataclass(frozen=True)
class Oportunidade:
    titulo: str
    link: str
    fonte: str
    resumo: str = ""
    hackathon: bool = False
    janela: tuple[date, date] | None = None
    texto_oficial: str = ""
    evidencias: Evidencias | None = None
    edicao_anual: bool = False
    observacao: str = ""

    def link_historico(self):
        if not self.edicao_anual or self.evidencias is None:
            return self.link
        url = urlsplit(self.link)
        consulta = parse_qsl(url.query, keep_blank_values=True)
        consulta.append(("radar_edicao", str(self.evidencias.prazo.year)))
        return urlunsplit(url._replace(query=urlencode(consulta)))


@dataclass(frozen=True)
class Destino:
    canal: str
    url: str
    chat_id: str = ""


def texto_limpo(texto):
    return " ".join(str(texto or "").split())


def normalizar(texto):
    texto = unicodedata.normalize("NFKD", texto.casefold())
    texto = "".join(letra for letra in texto if not unicodedata.combining(letra))
    return texto_limpo(re.sub(r"[-–—]", " ", texto))


def termos(*palavras):
    alternativas = "|".join(re.escape(normalizar(palavra)) + "s?" for palavra in palavras)
    return re.compile(rf"\b(?:{alternativas})\b")


REGRA_POSITIVA = termos(*POSITIVAS)
REGRA_NEGATIVA = termos(*NEGATIVAS, *ENCERRADAS)
REGRA_PREFERENCIAS = [(peso, termos(*palavras)) for peso, palavras in PREFERENCIAS]
REGRA_STATUS_FECHADO = re.compile(
    r"^(?:finished|ended|completed|end of the|celebrating results)\b|\b(?:ended|finished)$"
)


def url_canonica(valor, base="", *, resolver_google=True):
    try:
        url = urlsplit(urljoin(base, valor.strip()))
        if url.scheme not in {"http", "https"} or not url.hostname or url.username is not None:
            return ""
        parametros = parse_qsl(url.query, keep_blank_values=True)
        if resolver_google and url.hostname in {"google.com", "www.google.com"} and url.path == "/url":
            destino = dict(parametros)
            return url_canonica(destino.get("url") or destino.get("q", ""), resolver_google=False)
        parametros = [(chave, valor) for chave, valor in parametros
                      if not chave.lower().startswith("utm_") and chave.lower() not in RASTREAMENTO]
        return urlunsplit((url.scheme, url.netloc.lower(), url.path or "/", urlencode(parametros), ""))
    except ValueError:
        return ""


def chave_url(url):
    partes = urlsplit(url_canonica(url))
    parametros = sorted(parse_qsl(partes.query, keep_blank_values=True), key=lambda par: par[0])
    return urlunsplit(("", partes.netloc.removeprefix("www."), partes.path.rstrip("/"), urlencode(parametros), ""))


def data_de_deteccao():
    return datetime.now(HORARIO_BRASILIA).date()


def classificar(item):
    texto = normalizar(f"{item.titulo} {item.resumo}")
    if REGRA_NEGATIVA.search(texto) or not (item.hackathon or REGRA_POSITIVA.search(texto)):
        return None
    contexto = normalizar(f"{texto} {item.fonte}")
    return sum(peso for peso, regra in REGRA_PREFERENCIAS if regra.search(contexto))


def obter(session, url):
    resposta = session.get(url, timeout=TIMEOUT)
    resposta.raise_for_status()
    return resposta


def ler_pagina(session, url):
    resposta = obter(session, url)
    return BeautifulSoup(resposta.content, "html.parser"), resposta.url


def texto_principal(pagina, seletor=None):
    corpo = pagina.select_one(seletor) if seletor else pagina.find("main") or pagina.find("article") or pagina.body
    if not corpo:
        return ""
    for elemento in corpo.select("script, style, header, footer, nav, aside"):
        elemento.decompose()
    return texto_limpo(corpo.get_text(" ", strip=True))


def dominio_permitido(url, fonte):
    host = (urlsplit(url).hostname or "").removeprefix("www.")
    padrao = (urlsplit(fonte["url"]).hostname or "").removeprefix("www.")
    return any(host == dominio or host.endswith(f".{dominio}") for dominio in fonte.get("dominios", [padrao]))


def verificar_item(session, fonte, item, hoje):
    texto = item.texto_oficial
    if not texto:
        if not dominio_permitido(item.link, fonte):
            return None
        pagina, url = ler_pagina(session, item.link)
        if not dominio_permitido(url, fonte):
            return None
        if fonte["tipo"] == "devpost":
            texto = texto_devpost(session, pagina, url, item)
        else:
            texto = texto_principal(pagina, fonte.get("seletor_oficial"))
    if not texto:
        return None
    criterio_gratis = fonte.get("gratuidade_quando")
    gratuito = bool(criterio_gratis and criterio_gratis in normalizar_regras(texto))
    evidencias = verificar(item.titulo, texto, hoje, janela=item.janela, gratuito=gratuito)
    return replace(item, evidencias=evidencias, observacao=fonte.get("observacao", "")) if evidencias else None


def coletar_programa(session, fonte, hoje):
    pagina, url = ler_pagina(session, fonte["url"])
    if not dominio_permitido(url, fonte):
        raise ValueError("o programa redirecionou para um domínio fora da configuração")
    texto = texto_principal(pagina, fonte.get("seletor_oficial"))
    if not texto:
        raise ValueError("não foi encontrado o conteúdo do programa")
    titulo = fonte["nome"]
    if config := fonte.get("regras_complementares"):
        # Só consulta a regra complementar quando existe janela válida na página da edição.
        if prazo_aberto(normalizar_regras(texto), hoje):
            regra, endereco = ler_pagina(session, config)
            if dominio_permitido(endereco, fonte):
                texto += " " + texto_principal(regra)
    return [Oportunidade(titulo, url, fonte["nome"], "Edital de inovação", texto_oficial=texto, edicao_anual=True)]


def coletar_html(session, fonte, hoje):
    pagina, url = ler_pagina(session, fonte["url"])
    seletor = fonte.get("seletor", "main a[href], article a[href]")
    padrao = re.compile(fonte.get("padrao_link", "."))
    seletor_anual = fonte.get("seletor_anual")
    if seletor_anual:
        pagina_anual = pagina.select_one(seletor_anual.format(ano=hoje.year))
        if pagina_anual is None:
            raise ValueError(f"listagem de editais de {hoje.year} ausente")
        pagina, url = ler_pagina(session, urljoin(url, pagina_anual["href"]))

    encontrados = []
    reconhecidos = 0
    seletor_card = fonte.get("cartao")
    hackathons = fonte.get("hackathons", False)
    foco = re.compile(fonte.get("foco_titulo", "."))
    for ancora in pagina.select(seletor):
        link = url_canonica(ancora.get("href", ""), url)
        if not link or chave_url(link) == chave_url(url) or not padrao.search(link):
            continue
        cartao = (closest(seletor_card, ancora) or ancora) if seletor_card else ancora
        partes_titulo = cartao.select(fonte.get("titulo", "h2, h3, h4, h5"))
        titulo = texto_limpo(ancora.get("title") or ancora.get("aria-label"))
        if not titulo:
            titulo = texto_limpo(" ".join(parte.get_text(" ", strip=True) for parte in partes_titulo or [ancora]))
        if not titulo:
            continue
        reconhecidos += 1
        if not foco.search(normalizar(titulo)):
            continue
        resumo = texto_limpo(cartao.get_text(" ", strip=True))
        if hackathons and REGRA_STATUS_FECHADO.search(normalizar(resumo)):
            continue
        encontrados.append(Oportunidade(titulo, link, fonte["nome"], resumo, hackathons))
    if not reconhecidos:
        raise ValueError("nenhum link de oportunidade no HTML; confira a página e o seletor")
    return encontrados


def coletar_rss(session, fonte, _hoje):
    resposta = obter(session, fonte["url"])
    feed = feedparser.parse(resposta.content, sanitize_html=True, resolve_relative_uris=False)
    if not feed.version or (feed.bozo and not feed.entries):
        raise ValueError("o endereço não retornou um feed RSS ou Atom válido")
    itens = []
    for entrada in feed.entries:
        link = url_canonica(entrada.get("link", ""), resposta.url)
        titulo = BeautifulSoup(entrada.get("title", ""), "html.parser").get_text(" ", strip=True)
        resumo = BeautifulSoup(entrada.get("summary", ""), "html.parser").get_text(" ", strip=True)
        if link and titulo:
            itens.append(Oportunidade(texto_limpo(titulo), link, fonte["nome"], texto_limpo(resumo)))
    return itens


def coletar_finep(session, fonte, hoje):
    resposta = obter(session, fonte["url"])
    chamadas = resposta.json()["items"]
    if not isinstance(chamadas, list):
        raise ValueError("listagem inesperada na resposta da Finep")
    itens = []
    for chamada in chamadas:
        if chamada["situacao"]["key"] != "aberta":
            continue
        prazo = chamada.get("prazoProposto")
        if not prazo:
            continue
        fechamento = datetime.fromisoformat(prazo).astimezone(HORARIO_BRASILIA)
        dia = fechamento.date()
        if dia < hoje or (dia == hoje and fechamento <= datetime.now(HORARIO_BRASILIA)):
            continue
        titulo = texto_limpo(chamada.get("titulo"))
        link = urljoin(resposta.url, f"/e/chamada-publica/222684/{int(chamada['id'])}")
        tipo = chamada.get("tipoDeOportunidade", {}).get("name", "")
        descricao = texto_limpo(chamada.get("descricaoRawText"))
        if titulo:
            itens.append(Oportunidade(titulo, link, fonte["nome"], f"Chamada pública {tipo}",
                                      janela=(hoje, fechamento.date()), texto_oficial=descricao))
    return itens


def coletar_devpost(session, fonte, hoje):
    resposta = obter(session, fonte["url"])
    eventos = resposta.json()["hackathons"]
    if not isinstance(eventos, list):
        raise ValueError("listagem inesperada na resposta do Devpost")
    itens = []
    for evento in eventos:
        if evento.get("invite_only") or evento.get("open_state", "").lower() != "open":
            continue
        link = url_canonica(evento.get("url", ""), resposta.url)
        titulo = texto_limpo(evento.get("title"))
        premio = BeautifulSoup(evento.get("prize_amount") or "", "html.parser").get_text(" ", strip=True)
        janela = intervalo(texto_limpo(evento.get("submission_period_dates")).casefold())
        local = (evento.get("displayed_location") or {}).get("location", "")
        if (not link or not dominio_permitido(link, fonte) or not titulo or not janela
                or not janela[0] <= hoje <= janela[1] or "online" not in normalizar(local)
                or not re.search(DINHEIRO, normalizar(premio))):
            continue
        itens.append(Oportunidade(titulo, link, fonte["nome"], local, True, janela))
    return itens


def texto_devpost(session, pagina, endereco, item):
    ancora = pagina.select_one('a[href$="/rules"]')
    regras = url_canonica(ancora["href"], endereco) if ancora else ""
    if not regras or urlsplit(regras).hostname != urlsplit(endereco).hostname:
        return ""
    regulamento, final = ler_pagina(session, regras)
    if urlsplit(final).hostname != urlsplit(endereco).hostname:
        return ""
    premios = " ".join(secao.get_text(" ", strip=True) for secao in pagina.select('a[href="#prizes"], #prizes'))
    return f"Hackathon {item.resumo}. {premios}. {texto_principal(pagina)} {texto_principal(regulamento)}"


COLETORES = {
    "html": coletar_html, "rss": coletar_rss, "finep": coletar_finep,
    "devpost": coletar_devpost, "programa": coletar_programa,
}


def carregar_fontes(caminho):
    config = json.loads(caminho.read_text(encoding="utf-8-sig"))
    fontes = config.get("fontes", []) + [{**feed, "tipo": "rss"} for feed in config.get("rss", [])]
    if not fontes:
        raise ValueError("configure pelo menos uma fonte em fontes.json")
    for fonte in fontes:
        if not fonte.get("nome") or not url_canonica(fonte.get("url", "")) or fonte.get("tipo") not in COLETORES:
            raise ValueError("cada fonte precisa de nome, URL HTTP(S) e tipo válido")
    return fontes


def coletar_novidades(session, fontes, vistos, hoje):
    candidatos = {}
    sucessos = 0
    for fonte in fontes:
        try:
            itens = COLETORES[fonte["tipo"]](session, fonte, hoje)
        except requests.RequestException as erro:
            codigo = erro.response.status_code if erro.response is not None else type(erro).__name__
            LOG.warning("%s: falha na consulta (%s)", fonte["nome"], codigo)
            continue
        except (ValueError, KeyError, TypeError, AttributeError, SelectorSyntaxError, re.error) as erro:
            LOG.warning("%s: falha na leitura (%s)", fonte["nome"], erro)
            continue
        sucessos += 1
        confirmados = 0
        consultados = set()
        for item in itens:
            chave = chave_url(item.link)
            peso = classificar(item)
            if chave in vistos or chave in consultados or peso is None:
                continue
            if len(consultados) >= fonte.get("limite_verificacao", 12):
                break
            consultados.add(chave)
            try:
                item = verificar_item(session, fonte, item, hoje)
            except requests.RequestException as erro:
                codigo = erro.response.status_code if erro.response is not None else type(erro).__name__
                LOG.warning("%s: página da oportunidade indisponível (%s)", fonte["nome"], codigo)
                continue
            except (ValueError, SelectorSyntaxError) as erro:
                LOG.warning("%s: regras da oportunidade não puderam ser lidas (%s)", fonte["nome"], erro)
                continue
            if item is None:
                continue
            chave = chave_url(item.link_historico())
            if chave in vistos:
                continue
            confirmados += 1
            anterior = candidatos.get(chave)
            if anterior is None or peso > anterior[0]:
                candidatos[chave] = (peso, item)
        LOG.info("%s: %d candidatos, %d novidades verificadas", fonte["nome"], len(itens), confirmados)
    ordem = sorted(candidatos.values(), key=lambda par: par[0], reverse=True)
    return [item for _, item in ordem], sucessos


def carregar_vistos(caminho):
    links = json.loads(caminho.read_text(encoding="utf-8-sig"))
    if not isinstance(links, list) or any(not isinstance(link, str) or not url_canonica(link) for link in links):
        raise ValueError("vistos.json precisa conter uma lista de URLs HTTP(S)")
    return links


def salvar_vistos(caminho, vistos):
    temporario = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=caminho.parent, delete=False) as arquivo:
            temporario = Path(arquivo.name)
            json.dump(vistos, arquivo, ensure_ascii=False, indent=2)
            arquivo.write("\n")
        temporario.replace(caminho)
    finally:
        if temporario is not None:
            temporario.unlink(missing_ok=True)


def configurar_destino():
    webhook = os.getenv("DISCORD_WEBHOOK_URL", "").strip()
    if webhook:
        url = urlsplit(webhook)
        if (url.scheme != "https" or url.netloc not in {"discord.com", "discordapp.com"}
                or not re.fullmatch(r"/api(?:/v\d+)?/webhooks/\d+/[\w-]+", url.path)):
            raise ValueError("DISCORD_WEBHOOK_URL não contém um webhook HTTPS válido do Discord")
        parametros = dict(parse_qsl(url.query))
        parametros["wait"] = "true"
        return Destino("Discord", urlunsplit(url._replace(query=urlencode(parametros), fragment="")))
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.getenv("TELEGRAM_CHAT_ID", "").strip()
    if token and chat_id and re.fullmatch(r"\d+:[\w-]+", token):
        return Destino("Telegram", f"https://api.telegram.org/bot{token}/sendMessage", chat_id)
    raise ValueError("configure DISCORD_WEBHOOK_URL ou TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID")


def montar_mensagem(destino, item, hoje):
    data = hoje.strftime("%d/%m/%Y")
    prazo = item.evidencias.prazo.strftime("%d/%m/%Y")
    premio = item.evidencias.premiacao
    if destino.canal == "Discord":
        return {
            "allowed_mentions": {"parse": []},
            "embeds": [{
                "title": item.titulo[:256],
                "url": item.link,
                **({"description": item.observacao} if item.observacao else {}),
                "color": 0x136D5E,
                "fields": [
                    {"name": "Inscrições até", "value": prazo, "inline": True},
                    {"name": "Participação", "value": "Gratuita", "inline": True},
                    {"name": "Premiação", "value": premio, "inline": False},
                ],
                "footer": {"text": f"{item.fonte[:256]} · Detectado em {data}"},
            }],
        }
    observacao = f"{item.observacao}\n" if item.observacao else ""
    return {
        "chat_id": destino.chat_id,
        "text": (f"{item.titulo[:256]}\nInscrições até: {prazo}\nParticipação gratuita\n"
                 f"Premiação: {premio}\n{observacao}"
                 f"{item.fonte[:256]} · Detectado em {data}\n{item.link}"),
        "link_preview_options": {"is_disabled": True},
    }


def espera_rate_limit(resposta):
    try:
        dados = resposta.json()
        segundos = dados.get("retry_after") or dados.get("parameters", {}).get("retry_after")
    except (ValueError, AttributeError):
        segundos = None
    try:
        return float(segundos or resposta.headers.get("Retry-After", 3))
    except (ValueError, TypeError):
        return 3


def enviar(session, destino, item, hoje):
    mensagem = montar_mensagem(destino, item, hoje)
    for tentativa in range(3):
        try:
            resposta = session.post(destino.url, json=mensagem, timeout=TIMEOUT, allow_redirects=False)
        except requests.RequestException as erro:
            # Exceções da biblioteca podem conter a URL com o token.
            raise RuntimeError(f"falha de conexão com {destino.canal} ({type(erro).__name__})") from None
        if resposta.status_code == 429 and tentativa < 2:
            espera = espera_rate_limit(resposta)
            if math.isfinite(espera) and 0 <= espera <= 60:
                time.sleep(max(1, espera))
                continue
        if not 200 <= resposta.status_code < 300:
            raise RuntimeError(f"{destino.canal} retornou HTTP {resposta.status_code}")
        try:
            dados = resposta.json()
            confirmado = dados.get("id") if destino.canal == "Discord" else dados.get("ok") is True
        except (ValueError, AttributeError):
            confirmado = False
        if not confirmado:
            raise RuntimeError(f"{destino.canal} não confirmou a entrega")
        return


def main(argv=None):
    parser = argparse.ArgumentParser(description="Monitora oportunidades de fomento e hackathons.")
    parser.add_argument("--simular", action="store_true", help="lista novidades sem enviar nem gravar o histórico")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    historico = PASTA / "vistos.json"
    try:
        fontes = carregar_fontes(PASTA / "fontes.json")
        vistos = carregar_vistos(historico)
        destino = None if args.simular else configurar_destino()
        hoje = data_de_deteccao()
        with requests.Session() as session:
            session.headers["User-Agent"] = USER_AGENT
            novidades, sucessos = coletar_novidades(session, fontes, {chave_url(link) for link in vistos}, hoje)
            if not sucessos:
                raise RuntimeError("nenhuma fonte pôde ser consultada; confira os avisos acima")
            LOG.info("%d/%d fontes consultadas; %d novidades", sucessos, len(fontes), len(novidades))
            for indice, item in enumerate(novidades):
                if destino is None:
                    LOG.info("%s | %s | %s", item.fonte, item.titulo, item.link)
                    continue
                if indice:
                    time.sleep(2.1)
                enviar(session, destino, item, hoje)
                vistos.append(item.link_historico())
                salvar_vistos(historico, vistos)
                LOG.info("Alerta enviado via %s: %s", destino.canal, item.titulo)
    except (OSError, ValueError, TypeError, KeyError, AttributeError, RuntimeError) as erro:
        LOG.error("%s", erro)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

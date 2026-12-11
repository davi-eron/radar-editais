import re
import unicodedata
from dataclasses import dataclass
from datetime import date


MESES = {
    mes: numero
    for numero, mes in enumerate((
        "janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho",
        "agosto", "setembro", "outubro", "novembro", "dezembro",
    ), 1)
}
MESES_EN = {
    mes: numero
    for numero, mes in enumerate((
        "january", "february", "march", "april", "may", "june", "july", "august",
        "september", "october", "november", "december",
    ), 1)
}
MESES_EN.update({mes[:3]: numero for mes, numero in tuple(MESES_EN.items())})
MES = "|".join(MESES)
MES_EN = "|".join(MESES_EN)
SEP = r"\s*(?:a|ate|e|[-–—]|to|through)\s*"
REGISTRO = r"(?:inscricoes|inscricao|submissoes|submissions|applications|registration|entry period)"
DATA_PT = rf"(?:\d{{1,2}}/\d{{1,2}}/\d{{4}}|\d{{1,2}}\s+de\s+(?:{MES})\s+de\s+\d{{4}})"
JANELA_NUMERICA = re.compile(rf"\b({DATA_PT}){SEP}({DATA_PT})\b")
JANELA_PT = re.compile(
    rf"\b(?:de |entre )?(\d{{1,2}})(?: de ({MES})(?: de (\d{{4}}))?)?{SEP}"
    rf"(\d{{1,2}}) de ({MES}) de (\d{{4}})\b"
)
JANELA_EN = re.compile(
    rf"\b({MES_EN}) (\d{{1,2}})(?:,? (\d{{4}}))?{SEP}"
    rf"(?:({MES_EN}) )?(\d{{1,2}}),? (\d{{4}})\b"
)
TRECHO_INSCRICAO = re.compile(rf"\b{REGISTRO}\b[^.!?]{{0,130}}")
PRAZO_LIMITE = re.compile(rf"\b(?:ate|encerra[m]? em|fecha[m]? em)\s+({DATA_PT})\b")
ABERTAS = re.compile(rf"\b{REGISTRO}\s+(?:(?:estao|seguem|permanecem|are|is)\s+)?(?:abertas?|open)\b")
ENCERRADAS = re.compile(
    rf"\b{REGISTRO}\s+(?:(?:estao|foram|are|is)\s+)?(?:encerrad[ao]s?|fechad[ao]s?|closed)\b"
)
GRATUITA = re.compile(
    r"\b(?:(?:inscricoes|inscricao|participacao|entrada)\s+(?:(?:sao|e|sera|serao)\s+)?"
    r"(?:totalmente\s+)?(?:gratuitas?|gratuitos?|sem custo)|sem taxa de inscricao|"
    r"free to (?:enter|join|participate|register)|(?:free|no cost to enter),? (?:global |online |student )*hackathon|"
    r"(?:entry|registration|participation) (?:is |are )?(?:completely )?free|"
    r"no (?:registration|entry|participation) fees?|no purchase (?:is )?(?:necessary|required))\b"
)
COBRANCA = re.compile(
    r"\b(?:inscricao paga|inscricoes pagas|ingresso pago|mensalidade obrigatoria|compra obrigatoria|"
    r"contrapartida financeira obrigatoria|contrapartida (?:da|do) (?:startup|participante)|"
    r"(?:taxa de inscricao|entry fee|registration fee)\s*(?:(?:de|of|is|e)\s+)?[:=]?\s*(?:r\$|us\$|\$|€)\s*[1-9]\d*|"
    r"(?:must|required to) purchase|paid registration)\b"
)
PUBLICO = re.compile(
    r"\b(?:pessoas? fisicas?|sem (?:cnpj|empresa formalizada)|eligible individuals?|students?|estudantes?|alunos?|"
    r"(?:open to|abert[ao] a) (?:anyone|everyone|todos|todas)|teens?|ensino medio|equipes? de estudantes)\b"
)
BRASIL = re.compile(
    r"\b(?:brasil|brazil|rio grande do norte|rn|parelhas|ifrn|(?:todo|qualquer) (?:o )?pais|"
    r"(?:territorio|abrangencia) nacional|worldwide|(?:all|any) countr(?:y|ies)|global (?:student |online )*hackathon)\b"
)
LOCAL = re.compile(r"\b(?:online|on\s*line|virtual|remot[ao]|rn|parelhas|ifrn|rio grande do norte)\b")
LOCAL_RESTRITO = re.compile(
    r"\b(?:(?:only open to|open only to|limited to) (?:legal )?residents|"
    r"(?:exclusiv[ao]s?|exclusivamente|apenas|somente)\s+(?:para\s+)?(?:os\s+)?(?:residentes|moradores)|"
    r"(?:must be|must reside in) (?:a (?:legal )?resident of )?(?:the united states|canada|india))\b[^.!?]{0,120}"
)
INCOMPATIVEL = re.compile(
    r"\b(?:somente pessoas juridicas|exclusiv[ao] para (?:cnpj|pessoas juridicas)|required (?:company|business) registration|"
    r"cnpj obrigatorio para (?:a )?(?:inscricao|participar)|cnpj ativo (?:na|no ato da) inscricao|"
    r"(?:must be|at least|minimum age(?: of)?|ter|idade minima de) (?:de )?18 (?:anos|years)|"
    r"(?:18 or older|maiores de 18 anos|must (?:be|have reached) (?:at least )?the age of majority)|"
    r"(?:only|exclusivamente para) (?:estudantes de pos graduacao|graduate students|universitarios)|"
    r"(?:must attend in person|required to attend in person|participacao presencial obrigatoria)|"
    r"pessoas? fisicas?[^.!?]{0,80}(?:nao concorr[a-z]+|nao terao? direito) (?:a[o]? )?(?:premio|premiacao))\b"
    r"|\b18\+(?!\w)"
)
PROJETO = re.compile(
    r"\b(?:projetos?|proposals?|propostas?|prototipos?|submissao|ideia inovadora|hackathons?|"
    r"desafio[s]? de (?:tecnologia|inovacao|programacao)|app|software|submissions)\b"
)
AREA = re.compile(
    r"\b(?:software|apps?|aplicativos?|hackathons?|programacao|coding|prototipos?|stem|"
    r"inteligencia artificial|artificial intelligence|(?:inovacao|base|solucoes?) tecnologica[s]?|"
    r"(?:projetos?|ideias?) inovador[ae]s?|impacto (?:social|socioambiental|ambiental))\b"
)
DINHEIRO = r"(?:(?:r\$|us\$|\$|€|£|brl|usd|eur)\s*[1-9][\d.,]*|[1-9][\d.,]*\s*(?:reais|dolares|euros|€|\$))"
PREMIO_DINHEIRO = re.compile(
    rf"(?:\b(?:premi[oa]s? em dinheiro|premiacao em dinheiro|cash (?:prizes?|awards?))\b|"
    rf"{DINHEIRO}\s*(?:in cash|em dinheiro)\b)"
)
SEM_PREMIO = re.compile(r"\b(?:no cash (?:prizes?|awards?)|sem (?:premios?|premiacao) em dinheiro|sem premiacao)\b")
PREMIO_VALOR = re.compile(rf"\b(?:premios?|premiacao|prize pool)\b[^.!?]{{0,28}}?({DINHEIRO})(?![\d])")
FOMENTO = re.compile(r"\b(?:subvencao economica|recursos financeiros nao reembolsaveis|bolsas? de fomento)\b")
PREMIO_FISICO = re.compile(
    r"\b(?:premios?|premiacao|vencedores|ganhadores|prizes?|winners)\b[^.!?]{0,115}\b"
    r"(?:smartphones?|tablets?|laptops?|notebooks?|computadores?|kindles?|iphones?|ipads?|consoles?|"
    r"fone[s]? de ouvido|hardware|presente especial)\b"
)
INDEFINIDO = re.compile(r"\b(?:credits?|creditos?|voucher[s]?|mentoria|gift cards?|cupons?|descontos?|tokens?)\b")


@dataclass(frozen=True)
class Evidencias:
    prazo: date
    premiacao: str


def normalizar(texto):
    letras = unicodedata.normalize("NFKD", texto.casefold())
    return " ".join("".join(letra for letra in letras if not unicodedata.combining(letra)).split())


def ler_data(texto):
    if "/" in texto:
        dia, mes, ano = map(int, texto.split("/"))
        return date(ano, mes, dia)
    dia, mes, ano = texto.split(" de ")
    return date(int(ano), MESES[mes], int(dia))


def intervalo(texto):
    try:
        if datas := JANELA_NUMERICA.search(texto):
            return ler_data(datas[1]), ler_data(datas[2])
        if datas := JANELA_PT.search(texto):
            dia1, mes1, ano1, dia2, mes2, ano2 = datas.groups()
            meses = MESES
        elif datas := JANELA_EN.search(texto):
            mes1, dia1, ano1, mes2, dia2, ano2 = datas.groups()
            meses = MESES_EN
        else:
            return None
        mes1, mes2 = meses[mes1 or mes2], meses[mes2 or mes1]
        ano1 = int(ano1) if ano1 else int(ano2) - (mes1 > mes2)
        return date(ano1, mes1, int(dia1)), date(int(ano2), mes2, int(dia2))
    except ValueError:
        return None


def prazo_aberto(texto, hoje, janela=None):
    if ENCERRADAS.search(texto):
        return None
    if janela:
        inicio, fim = janela
        return fim if inicio <= hoje <= fim else None
    for trecho in TRECHO_INSCRICAO.finditer(texto):
        frase = trecho[0]
        if datas := intervalo(frase):
            inicio, fim = datas
            if inicio <= hoje <= fim:
                return fim
        elif ABERTAS.search(frase) and (limite := PRAZO_LIMITE.search(frase)):
            try:
                fim = ler_data(limite[1])
            except ValueError:
                continue
            if fim >= hoje:
                return fim
    return None


def obter_premiacao(texto):
    dinheiro = not SEM_PREMIO.search(texto)
    if dinheiro and PREMIO_DINHEIRO.search(texto):
        return "Prêmio em dinheiro"
    if FOMENTO.search(texto):
        return "Subvenção ou bolsa de fomento"
    if PREMIO_FISICO.search(texto):
        return "Prêmio em produto"
    if dinheiro and (valor := PREMIO_VALOR.search(texto)):
        if not INDEFINIDO.search(texto[valor.start():valor.end() + 35]):
            return valor[1].upper()
    return None


def verificar(titulo, descricao, hoje, *, janela=None, gratuito=False):
    texto = normalizar(f"{titulo} {descricao}")
    if not (PROJETO.search(texto) and AREA.search(texto) and (gratuito or GRATUITA.search(texto))):
        return None
    if COBRANCA.search(texto) or INCOMPATIVEL.search(texto):
        return None
    if not (PUBLICO.search(texto) and BRASIL.search(texto) and LOCAL.search(texto)):
        return None
    if any(not BRASIL.search(restricao[0]) for restricao in LOCAL_RESTRITO.finditer(texto)):
        return None
    prazo = prazo_aberto(texto, hoje, janela)
    premiacao = obter_premiacao(texto)
    if prazo and premiacao:
        return Evidencias(prazo, premiacao)
    return None

import unittest
from datetime import date

from triagem import intervalo, normalizar, prazo_aberto, verificar


HOJE = date(2026, 12, 11)
EDITAL = (
    "Edital de projetos de software para estudantes e pessoas físicas do Rio Grande do Norte. "
    "Inscrições gratuitas. Inscrições abertas de 3 a 30 de dezembro de 2026. "
    "Prêmio em dinheiro de R$ 3.000."
)


class TestTriagem(unittest.TestCase):
    def test_aceita_inscricao_gratuita_com_premio_e_perfil_compativel(self):
        resultado = verificar("Edital de projetos", EDITAL, HOJE)

        self.assertEqual(resultado.prazo, date(2026, 12, 30))
        self.assertEqual(resultado.premiacao, "Prêmio em dinheiro")

    def test_descarta_datas_passadas_futuras_e_desconhecidas(self):
        for prazo in ("3 a 30 de novembro de 2026", "8 a 28 de fevereiro de 2027", "em breve"):
            with self.subTest(prazo=prazo):
                texto = EDITAL.replace("3 a 30 de dezembro de 2026", prazo)
                self.assertIsNone(verificar("Edital de projetos", texto, HOJE))

    def test_status_encerrado_prevalece_sobre_calendario(self):
        self.assertIsNone(verificar("Edital de projetos", EDITAL + " Inscrições encerradas.", HOJE))

    def test_descarta_criterios_incompativeis_mesmo_com_gratuidade_anunciada(self):
        requisitos = (
            "Taxa de inscrição: R$ 50.",
            "CNPJ obrigatório para a inscrição.",
            "É necessário ter 18 anos completos.",
            "Exclusivo para residentes de São Paulo.",
            "Contrapartida da startup: R$ 500.",
            "Pessoas físicas não concorrem ao prêmio.",
        )
        for requisito in requisitos:
            with self.subTest(requisito=requisito):
                self.assertIsNone(verificar("Edital de projetos", f"{EDITAL} {requisito}", HOJE))

    def test_exige_gratuidade_da_inscricao_e_premio_concreto(self):
        for premio in ("Mentoria e visibilidade.", "Prêmio de R$ 500 em créditos.", "No cash prizes."):
            with self.subTest(premio=premio):
                texto = EDITAL.replace("Prêmio em dinheiro de R$ 3.000.", premio)
                self.assertIsNone(verificar("Edital de projetos", texto, HOJE))
        texto = EDITAL.replace("Inscrições gratuitas.", "Haverá um curso gratuito.")
        self.assertIsNone(verificar("Edital de projetos", texto, HOJE))

    def test_aceita_subvencao_e_produto(self):
        for premio in ("Subvenção econômica de R$ 10 mil.", "Os vencedores receberão notebooks."):
            with self.subTest(premio=premio):
                texto = EDITAL.replace("Prêmio em dinheiro de R$ 3.000.", premio)
                self.assertIsNotNone(verificar("Edital de projetos", texto, HOJE))

    def test_reconhece_janelas_com_meses_em_ingles_e_portugues(self):
        self.assertEqual(intervalo(normalizar("Nov 17, 2026 - Jan 12, 2027")),
                         (date(2026, 11, 17), date(2027, 1, 12)))
        self.assertEqual(intervalo(normalizar("Oct 27 - Dec 22, 2026")),
                         (date(2026, 10, 27), date(2026, 12, 22)))
        self.assertEqual(intervalo(normalizar("23 de abril a 30 de junho de 2026")),
                         (date(2026, 4, 23), date(2026, 6, 30)))
        calendario = normalizar("As inscrições estarão abertas de 8 a 28 de fevereiro de 2027.")
        self.assertIsNone(prazo_aberto(calendario, HOJE))
        self.assertEqual(prazo_aberto(calendario, date(2027, 2, 8)), date(2027, 2, 28))


if __name__ == "__main__":
    unittest.main()

# Radar de Editais e Oportunidades

Radar para estudantes do Técnico em Informática do IFRN Campus Parelhas. O robô busca editais de fomento, bolsas, programas de aceleração e hackathons com indício de prêmio em dinheiro. As oportunidades do RN, as que citam participação como pessoa física e as ligadas a tecnologia aparecem primeiro.

O GitHub Actions roda o radar diariamente às 08h de Brasília (11h UTC). Um repositório público com o runner padrão `ubuntu-latest` mantém a execução gratuita. O histórico fica no próprio repositório. [Gratuidade no GitHub Actions](https://docs.github.com/en/actions/concepts/billing-and-usage)

## Configurar no GitHub

1. Crie um repositório público e envie os arquivos desta pasta para a branch padrão. A pasta `.github` contém o workflow e também precisa ser enviada.
2. Configure **um** destino em **Settings → Secrets and variables → Actions → New repository secret**.
   - **Discord**. Abra **Editar canal → Integrações → Webhooks → Novo webhook**, copie a URL e salve em `DISCORD_WEBHOOK_URL`. O título do embed é o link direto da oportunidade. [Webhooks no Discord](https://discord.com/safety/using-webhooks-and-embeds)
   - **Telegram**. Crie um bot com `@BotFather`, adicione-o ao grupo com permissão de enviar mensagens e salve seu token em `TELEGRAM_BOT_TOKEN`. Envie um comando direcionado ao bot no grupo e consulte `getUpdates` da Bot API para encontrar `message.chat.id`. Salve esse valor, incluindo o sinal negativo se houver, em `TELEGRAM_CHAT_ID`. [Bot API do Telegram](https://core.telegram.org/bots/api#getupdates)
3. Abra **Actions → Radar de Editais → Run workflow**, escolha a branch padrão e mantenha **simular** marcado. Confira as fontes e novidades no log da etapa **Consultar fontes e processar novidades**.
4. Execute novamente com **simular** desmarcado para enviar alertas. Se houver novidades, a etapa **Salvar links entregues** atualiza `vistos.json` na branch padrão. O primeiro envio pode incluir oportunidades já publicadas e ainda ausentes do histórico.

Quando os dois destinos estão configurados, o radar usa o Discord. Guarde os tokens e o webhook nos secrets do GitHub.

O token do workflow precisa poder gravar na branch padrão. Confira as regras da branch se os alertas chegarem, mas o passo de persistência falhar. O GitHub pode atrasar execuções agendadas e pode desativá-las em repositórios públicos após 60 dias sem atividade. [Agendamentos do GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## Adicionar Google Alerts

Em [Google Alerts](https://www.google.com/alerts), crie um alerta por consulta. Abra **Mostrar opções**, selecione **Feed RSS** em **Entregar em** e copie o endereço do feed. Use apenas feeds cujo endereço possa ficar público se o repositório for público.

As consultas sugeridas e um exemplo de feed estão em `fontes.json`. Adicione cada feed ao array `rss` com `nome` e `url`. Com `rss` vazio, o radar já consulta as fontes diretas.

## Simular localmente

Com Python 3.13, rode na pasta do projeto.

```powershell
python -m pip install -r requirements.txt
python -B radar.py --simular
```

A simulação faz as consultas e lista as novidades no terminal. O histórico e os canais de alerta ficam intactos.

## Ajustar a coleta

- `fontes.json` lista os portais e feeds. Em páginas HTML, `seletor` seleciona os links e `padrao_link` limita as URLs consideradas. `cartao`, quando definido, identifica o elemento que contém o título e o contexto de cada oportunidade.
- `radar.py` contém as palavras-chave e os pesos. Termos negativos descartam itens como resultados finais e licitações. O filtro usa o título e o resumo disponíveis. Consulte o regulamento para confirmar prazo, premiação, idade mínima e exigência de CNPJ.
- Se um portal ficar indisponível ou mudar o HTML, a execução registra o problema e continua. Os logs mostram quantos itens foram lidos por fonte. Feeds RSS complementam portais com listagens geradas por JavaScript.
- O radar usa o Observatório oficial do Sebrae, a listagem pública da Finep (até 50 chamadas recentes) e as notícias do Metrópole Parque. Para o Devpost, verifica os prêmios das primeiras 15 oportunidades listadas como abertas ou futuras na consulta pública.
- O radar registra cada link após o serviço confirmar o envio. O workflow tenta salvar também os links já entregues se um envio posterior falhar. Uma entrega pode se repetir caso o serviço aceite a mensagem e a conexão caia antes da confirmação, ou caso o push do histórico falhe.

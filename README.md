# Radar de Editais e Oportunidades

Radar para estudantes do Técnico em Informática do IFRN Campus Parelhas. O robô verifica inscrições abertas e gratuitas para submeter projetos de tecnologia ou impacto. Ele procura editais com subvenção, bolsas de fomento, prêmios em dinheiro ou produtos e prioriza Centelha, Sebrae e oportunidades do RN.

O GitHub Actions roda o radar diariamente às 08h de Brasília (11h UTC). Um repositório público com o runner padrão `ubuntu-latest` mantém a execução gratuita. O histórico fica no próprio repositório. [Gratuidade no GitHub Actions](https://docs.github.com/en/actions/concepts/billing-and-usage)

## Painel da equipe

O painel tem uma prévia offline e pode ser publicado na Vercel com dados e logins privados no Supabase. Consulte a [configuração e os testes do painel](painel/README.md).

## Configurar no GitHub

1. Crie um repositório público e envie os arquivos desta pasta para a branch padrão. A pasta `.github` contém o workflow e também precisa ser enviada.
2. Configure **um** destino em **Settings → Secrets and variables → Actions → New repository secret**.
   - **Discord**. Abra **Editar canal → Integrações → Webhooks → Novo webhook**, copie a URL e salve em `DISCORD_WEBHOOK_URL`. O título do embed é o link direto da oportunidade. [Webhooks no Discord](https://discord.com/safety/using-webhooks-and-embeds)
   - **Telegram**. Crie um bot com `@BotFather`, adicione-o ao grupo com permissão de enviar mensagens e salve seu token em `TELEGRAM_BOT_TOKEN`. Envie um comando direcionado ao bot no grupo e consulte `getUpdates` da Bot API para encontrar `message.chat.id`. Salve esse valor, incluindo o sinal negativo se houver, em `TELEGRAM_CHAT_ID`. [Bot API do Telegram](https://core.telegram.org/bots/api#getupdates)
3. Abra **Actions → Radar de Editais → Run workflow**, escolha a branch padrão e mantenha **simular** marcado. Confira as fontes e novidades no log da etapa **Consultar fontes e processar novidades**.
4. Execute novamente com **simular** desmarcado para enviar alertas. Cada card inclui prazo, gratuidade e tipo ou valor da premiação. Se houver novidades, a etapa **Salvar links entregues** atualiza `vistos.json` na branch padrão.

Quando os dois destinos estão configurados, o radar usa o Discord. Guarde os tokens e o webhook nos secrets do GitHub.

O token do workflow precisa poder gravar na branch padrão. Confira as regras da branch se os alertas chegarem, mas o passo de persistência falhar. O GitHub pode atrasar execuções agendadas e pode desativá-las em repositórios públicos após 60 dias sem atividade. [Agendamentos do GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## Adicionar Google Alerts

Em [Google Alerts](https://www.google.com/alerts), crie um alerta por consulta. Abra **Mostrar opções**, selecione **Feed RSS** em **Entregar em** e copie o endereço do feed. Use apenas feeds cujo endereço possa ficar público se o repositório for público.

As consultas sugeridas e um exemplo de feed estão em `fontes.json`. Adicione cada feed ao array `rss` com `nome`, `url` e `dominios` dos organizadores que poderão aparecer nos resultados. O radar confirma as regras nas páginas oficiais. Há uma consulta sugerida para a Xiaomi Community. Ela passa a funcionar quando o feed correspondente for cadastrado.

## Simular localmente

Com Python 3.13, rode na pasta do projeto.

```powershell
python -m pip install -r requirements.txt
python -B radar.py --simular
```

A simulação faz as consultas e lista as novidades no terminal. O histórico e os canais de alerta ficam intactos.

## Ajustar a coleta

- `fontes.json` lista páginas oficiais, portais e feeds. Centelha RN, Sebrae RN, Samsung Solve for Tomorrow Brasil e Apple Swift Student Challenge têm consultas próprias. Em listagens HTML, `seletor` identifica links e `padrao_link` limita as URLs.
- `triagem.py` exige evidência de inscrição aberta dentro da janela publicada, participação gratuita, público compatível com estudantes ou pessoas físicas, acesso a partir do RN e recompensa concreta. O filtro descarta taxa obrigatória, exigência de CNPJ na inscrição, idade mínima identificada de 18 anos e benefícios restritos a mentoria, créditos ou visibilidade.
- A Finep consulta até 50 chamadas recentes. O Devpost consulta até 25 eventos abertos e lê a página e o regulamento de cada candidato online. O histórico permite alertar uma nova edição anual de um programa que reutiliza o endereço.
- Uma execução pode encontrar zero novidades. As condições precisam estar legíveis nas páginas consultadas. Regras disponíveis só em PDF, em JavaScript ou atrás de login podem deixar oportunidades de fora. Consulte no edital os horários de encerramento, a idade mínima e as condições específicas de participação.
- O radar registra cada link após o serviço confirmar o envio. O workflow tenta salvar também os links já entregues se um envio posterior falhar. Uma entrega pode se repetir caso o serviço aceite a mensagem e a conexão caia antes da confirmação, ou caso o push do histórico falhe.

# Painel privado do Radar de Editais

## Prévia no computador

A prévia carrega o catálogo inicial sem criar conta na Vercel ou no Supabase. Ela funciona como um arquivo único, sem servidor. As alterações da prévia ficam no navegador, quando ele permitir armazenamento local, e podem ser apagadas limpando os dados do site.

Na raiz do Radar-Editais:

```powershell
npm.cmd --prefix painel run preview
```

Abra `painel/preview/index.html` no navegador. Use **Inscrições abertas**, **Acompanhamento** e **Próximas chamadas** para navegar. A visão **Fora do perfil e encerradas** preserva a justificativa do descarte. Datas de inscrição e de entrega são independentes. Os horários são mostrados em Fortaleza.

## Publicar para os quatro integrantes

1. Crie o projeto no Supabase. No **SQL Editor**, execute `db/schema.sql` e depois `db/catalogo.sql`. O catálogo inicial foi verificado em 15 de dezembro de 2026. Atualize as fichas e os prazos antes de usar a lista para inscrições.
2. Na Vercel, importe o repositório e escolha **`painel`** como **Root Directory**. Use a configuração de projeto estático **Other**. O arquivo `vercel.json` usa `npm run build` e publica `dist`. Configure `SUPABASE_URL` com a URL do projeto e `SUPABASE_PUBLISHABLE_KEY` com a chave que começa com `sb_publishable_`. [Configuração da compilação na Vercel](https://vercel.com/docs/builds/configure-a-build) · [Chaves do Supabase](https://supabase.com/docs/guides/getting-started/api-keys)
3. No Supabase, configure a URL publicada em **Authentication → URL Configuration → Site URL**, autorize o redirecionamento para ela e desative o cadastro público. Configure o envio de e-mails do projeto se for usar convites e recuperação de senha com endereços externos. [Configuração de Auth](https://supabase.com/docs/guides/auth/general-configuration) · [SMTP para Auth](https://supabase.com/docs/guides/auth/auth-smtp)
4. Crie ou convide os quatro integrantes em **Authentication → Users**. Copie os UUIDs dessas quatro contas e inclua-os em `radar_membros` pelo **SQL Editor**. Use este modelo após substituir os valores pelos UUIDs reais:

   ```sql
   insert into public.radar_membros (id)
   values ('uuid-do-integrante-1'), ('uuid-do-integrante-2'),
          ('uuid-do-integrante-3'), ('uuid-do-integrante-4');
   ```

   Cada pessoa entra com seu próprio e-mail e senha. A Vercel serve a tela de login. Somente as quatro contas autorizadas podem ler e alterar o catálogo no Supabase. O acompanhamento de equipe é compartilhado. O individual fica visível para a conta que o criou. [Convites de usuários](https://supabase.com/docs/guides/auth/users) · [Controle de acesso por linha](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Atualizar e validar

- O painel recalcula a ordem a partir da elegibilidade para residentes no Brasil, do tipo de prêmio, da qualidade da informação publicada, da modalidade, da adesão aos interesses do grupo e do prazo. A compatibilidade depende da ficha e das regras confirmadas, e pode mudar com a conclusão do curso. Data futura anunciada fica em **Próximas chamadas** até alguém confirmar a abertura e atualizar a ficha.
- Use **Marcar inscrito** em qualquer oportunidade para registrar que a equipe já se inscreveu (clique novamente em **✓ Inscrito · Desmarcar** para desfazer, mantendo notas). Use o filtro **Todas / Faltam inscrever / Já inscritos** e a ordenação por **Prazo mais próximo** ou **Prazo de entrega** para priorizar o que fazer primeiro.
- Use **Projeto e notas** em cada oportunidade para registrar nome/ideia do projeto, etapa do desenvolvimento, link do repositório/protótipo, considerações sobre o processo e um diário de andamento por data (compartilhado entre a equipe no Supabase sem exigir alterações no esquema).
- No painel privado, os integrantes veem a inscrição da equipe após **Atualizar dados**. Na prévia e no HTML sem login, a marcação fica no navegador. Use **Nova oportunidade**, **Editar** e **Acompanhar** para atualizar o catálogo e os demais registros.
- Se modificar `dados/inicial.json` para uma nova instalação, rode `npm.cmd --prefix painel run seed` para regenerar `db/catalogo.sql`. O arquivo introduz novas fichas e preserva as já existentes. O coletor em Python continua com o fluxo de alertas anterior. A inclusão de oportunidades no painel é feita pela interface e pela carga inicial.
- Durante a configuração, teste o catálogo com uma conta convidada e com uma conta fora de `radar_membros`. Na conta de fora, confirme que a interface bloqueia o painel. Para testar a sincronização, salve um acompanhamento de equipe com uma conta e confira com outra após **Atualizar dados**.
- Rode `npm.cmd --prefix painel test` para verificar o ranking, as restrições e os horários. A publicação exige `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`. A prévia usa outro diretório e o arquivo local de exemplo fica de fora da publicação.

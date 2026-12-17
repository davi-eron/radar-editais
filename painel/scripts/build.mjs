import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const preview = process.argv.includes('--preview');
const publico = process.argv.includes('--publico');
const estatico = preview || publico;
const directory = new URL(publico ? '../publico/' : preview ? '../preview/' : '../dist/', import.meta.url);
const frontend = new URL('../site/', import.meta.url);
const supabaseUrl = (process.env.SUPABASE_URL ?? '').trim();
const publishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY ?? '').trim();

if (!estatico && (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(supabaseUrl) || !/^sb_publishable_[\w-]+$/.test(publishableKey))) {
  throw new Error('Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY com a URL do projeto e a chave publicável do Supabase.');
}

await mkdir(directory, { recursive: true });

if (estatico) {
  const [html, css, app, rank, data] = await Promise.all([
    ...['index.html', 'styles.css', 'app.mjs', 'rank.mjs'].map(file => readFile(new URL(file, frontend), 'utf8')),
    readFile(new URL('../dados/inicial.json', import.meta.url), 'utf8')
  ]);
  const moduleUrl = codigo => `data:text/javascript;base64,${Buffer.from(codigo).toString('base64')}`;
  const config = moduleUrl(`export default ${JSON.stringify({ preview, publico, catalogo: JSON.parse(data) })};`);
  const script = app.replace("'./config.mjs'", `'${config}'`).replace("'./rank.mjs'", `'${moduleUrl(rank)}'`);
  const modelo = publico
    ? html.replace('<section id="access"', '<section id="access" hidden')
      .replace('Painel privado', 'Catálogo de oportunidades')
      .replace('<p class="kicker">IFRN Parelhas</p>', '')
    : html;
  const pagina = modelo.replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}</style>`)
    .replace('<script type="module" src="app.mjs"></script>', () => `<script type="module">\n${script}</script>`);
  await writeFile(new URL('index.html', directory), pagina);
  console.log(publico ? 'Versão sem login disponível em painel/publico/index.html.' : 'Prévia local disponível em painel/preview/index.html.');
  process.exit(0);
}

for (const file of ['index.html', 'styles.css', 'app.mjs', 'rank.mjs']) {
  await copyFile(new URL(file, frontend), new URL(file, directory));
}

const config = { supabaseUrl, publishableKey };
await writeFile(new URL('config.mjs', directory), `export default ${JSON.stringify(config)};\n`);
console.log('Arquivos para publicação disponíveis em painel/dist.');

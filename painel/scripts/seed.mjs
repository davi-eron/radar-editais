import { readFile, writeFile } from 'node:fs/promises';

const data = JSON.parse(await readFile(new URL('../dados/inicial.json', import.meta.url), 'utf8'));
const json = JSON.stringify(data, null, 2);
const literal = `$catalogo$${json}$catalogo$`;
if (json.includes('$catalogo$')) throw new Error('Delimitador SQL presente no catálogo.');
const fields = Object.keys(data[0]);
if (!fields.every(field => /^[a-z_]+$/.test(field))) throw new Error('Campo inválido no catálogo.');
const columns = fields.join(', ');
const sql = `-- Gerado a partir de dados/inicial.json. Execute depois de schema.sql.\nINSERT INTO public.radar_oportunidades (${columns})\nSELECT ${columns} FROM jsonb_populate_recordset(NULL::public.radar_oportunidades, ${literal}::jsonb)\nON CONFLICT (id) DO NOTHING;\n`;
await writeFile(new URL('../db/catalogo.sql', import.meta.url), sql);

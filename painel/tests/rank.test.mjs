import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { classificacao, dataExibida, dataLocal, janela, pontuacao, priorizar } from '../site/rank.mjs';

const catalogo = JSON.parse(await readFile(new URL('../dados/inicial.json', import.meta.url), 'utf8'));
const agora = new Date('2026-12-15T15:00:00Z');
const obter = id => catalogo.find(item => item.id === id);

test('o prazo com hora vira encerrado na hora de Fortaleza, não na meia-noite', () => {
  const item = obter('stem-for-tomorrow');
  assert.equal(janela(item, new Date('2026-12-19T07:58:59Z')), 'aberta');
  assert.equal(janela(item, new Date('2026-12-19T07:59:00Z')), 'encerrada');
  assert.equal(dataExibida(item.inscricao_fim, item.inscricao_fim_em), '19/12/2026 às 04:59');
});

test('data sem hora usa o dia inteiro em Fortaleza', () => {
  const item = obter('jam-for-the-planet-iv');
  assert.equal(dataLocal(new Date('2026-12-21T02:59:59Z')), '2026-12-20');
  assert.equal(janela(item, new Date('2026-12-21T02:59:59Z')), 'aberta');
  assert.equal(janela(item, new Date('2026-12-21T03:00:00Z')), 'encerrada');
});

test('limite de entrega encerra um evento sem prazo de inscrição publicado', () => {
  assert.equal(janela(obter('fireworks-ultrafast'), new Date('2026-12-22T03:00:00Z')), 'encerrada');
});

test('a próxima edição e as restrições de residência, prêmio ou viagem continuam visíveis sem ganhar prioridade', () => {
  const chamada = obter('apple-swift-2027');
  assert.equal(janela(chamada, new Date('2027-02-10T14:00:00Z')), 'acompanhar');
  assert.equal(classificacao(obter('stem-for-tomorrow'), agora), 'incompativel');
  assert.equal(classificacao(obter('hackthefashion-2026'), agora), 'pendente');
  assert.equal(classificacao({ ...obter('callin-jan-2027'), modalidade: 'hibrido', viagem: 'a_confirmar' }, agora), 'pendente');
  assert.equal(classificacao({ ...obter('callin-jan-2027'), modalidade: 'presencial', viagem: 'sem_custeio' }, agora), 'incompativel');
});

test('o catálogo tem IDs únicos, prazos coerentes, fontes HTTPS e pontuações de até 100', () => {
  assert.equal(new Set(catalogo.map(item => item.id)).size, catalogo.length);
  for (const item of catalogo) {
    assert.equal(new URL(item.fonte).protocol, 'https:', item.id);
    assert.ok(pontuacao(item, agora) <= 100, item.id);
    if (item.inscricao_fim_em) assert.equal(dataLocal(new Date(item.inscricao_fim_em)), item.inscricao_fim, item.id);
    if (item.inscricao_inicio && item.inscricao_fim) assert.ok(item.inscricao_inicio <= item.inscricao_fim, item.id);
  }
  const ranking = priorizar(catalogo, 'relevancia', agora);
  assert.equal(classificacao(ranking[0], agora), 'pronta');
  assert.ok(ranking.indexOf(obter('callin-jan-2027')) < ranking.indexOf(obter('stem-for-tomorrow')));
});

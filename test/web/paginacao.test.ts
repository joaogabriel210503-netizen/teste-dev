// Paginação aplicada no servidor: o tamanho da página, a ordem e o total vêm da consulta, nunca do pedido.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, semear } from './ajuda.ts';

type App = Awaited<ReturnType<typeof iniciar>>;
let app: App;
let marina: string;
let wagner: string;
before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
  wagner = (await app.entrar('wagner@exemplo.com')).cookie;
});
after(() => { app.fechar(); });

const idDe = (email: string) => (app.db.prepare('SELECT id FROM pessoas WHERE email = ?').get(email) as { id: string }).id;
const dia = (deslocamento: number) => new Date(Date.UTC(2026, 0, 1 + deslocamento)).toISOString().slice(0, 10);
const contar = (texto: string, marca: string) => texto.split(marca).length - 1;
const ids = (texto: string, padrao: RegExp) => [...texto.matchAll(padrao)].map((m) => m[1] as string);
const NAV = /<nav class="paginas"/;

describe('Meus Agendamentos: 45 no histórico, 20 por página', () => {
  const meus: string[] = [];
  before(() => {
    for (let i = 0; i < 45; i++) meus.push(semear(app.db, { email: 'marina@exemplo.com', inicio: `${dia(i)}T10:00:00-03:00`, fim: `${dia(i)}T11:00:00-03:00`, estado: 'confirmado' }));
    for (let i = 0; i < 3; i++) semear(app.db, { email: 'beatriz@exemplo.com', inicio: `${dia(i)}T14:00:00-03:00`, fim: `${dia(i)}T15:00:00-03:00`, estado: 'confirmado' });
  });
  const pagina = (n: string) => app.pedir(`/morador/meus?pagina=${n}`, { cookie: marina });
  const linhas = (texto: string) => ids(texto, /href="\/morador\/agendamentos\/([^"?]+)"/g);

  test('a página 1 traz os 20 mais recentes, e as páginas seguintes continuam de onde parou, sem repetir nem pular', async () => {
    const [p1, p2, p3] = [linhas((await pagina('1')).texto), linhas((await pagina('2')).texto), linhas((await pagina('3')).texto)];
    assert.deepEqual([p1.length, p2.length, p3.length], [20, 20, 5]);
    assert.deepEqual([...p1, ...p2, ...p3].sort(), [...meus].sort(), 'todos os 45, uma vez cada');
    assert.deepEqual(new Set(p1), new Set(meus.slice(25)), 'a primeira página é a dos mais recentes');
  });

  test('não vaza Agendamento de outra pessoa nem de outro Apartamento', async () => {
    const todos = (await Promise.all(['1', '2', '3'].map(async (n) => linhas((await pagina(n)).texto)))).flat();
    assert.equal(todos.length, 45);
  });

  test('página inválida vira a primeira, e página além do fim vira a última', async () => {
    const primeira = linhas((await pagina('1')).texto);
    for (const ruim of ['abc', '0', '-1', '1.5', '1e3', '', '99999999999']) assert.deepEqual(linhas((await pagina(ruim)).texto), primeira, ruim);
    assert.equal(linhas((await pagina('999')).texto).length, 5);
    assert.equal(linhas((await app.pedir('/morador/meus', { cookie: marina })).texto).length, 20, 'sem parâmetro, é a primeira');
  });

  test('o tamanho da página não vem do pedido', async () => {
    for (const extra of ['tamanho=1000', 'limite=1000', 'por_pagina=1000', 'limit=1000', 'size=1000']) {
      assert.equal(linhas((await app.pedir(`/morador/meus?${extra}`, { cookie: marina })).texto).length, 20, extra);
    }
  });

  test('a navegação mostra a página e os links certos, e preserva a visão escolhida', async () => {
    const meio = (await pagina('2')).texto;
    assert.match(meio, NAV);
    assert.match(meio, /Página 2 de 3/);
    assert.match(meio, /rel="prev" href="\/morador\/meus\?pagina=1"/);
    assert.match(meio, /rel="next" href="\/morador\/meus\?pagina=3"/);
    const ultima = (await pagina('3')).texto;
    assert.doesNotMatch(ultima, /rel="next"/);
    const apto = (await app.pedir('/morador/meus?visao=apto&pagina=2', { cookie: marina })).texto;
    assert.match(apto, /rel="next" href="\/morador\/meus\?visao=apto&amp;pagina=3"/);
  });

  test('com uma página só, não há navegação', async () => {
    const beatriz = (await app.entrar('beatriz@exemplo.com')).cookie;
    assert.doesNotMatch((await app.pedir('/morador/meus', { cookie: beatriz })).texto, NAV);
  });
});

describe('Pendentes: 25 pedidos, 20 por página, e o selo conta todos', () => {
  before(() => {
    for (let i = 0; i < 25; i++) {
      const d = dia(370 + i); // janeiro de 2027
      semear(app.db, { email: 'teodoro@exemplo.com', inicio: `${d}T09:00:00-03:00`, fim: `${d}T14:00:00-03:00`, estado: 'pendente', justificativa: `Evento ${i}`, prazo: `${dia(369 + i)}T09:00:00-03:00` });
    }
  });
  const fila = (n: string) => app.pedir(`/aprovador/pendentes?pagina=${n}`, { cookie: wagner });

  test('20 na primeira página e 5 na segunda, do prazo mais curto ao mais longo', async () => {
    const p1 = (await fila('1')).texto;
    const p2 = (await fila('2')).texto;
    assert.equal(contar(p1, 'class="ap-pedido'), 20);
    assert.equal(contar(p2, 'class="ap-pedido'), 5);
    assert.match(p1, /Evento 0\b/);
    assert.doesNotMatch(p1, /Evento 20\b/);
    assert.match(p2, /Evento 24\b/);
  });

  test('o selo da aba e o subtítulo contam os 25, em qualquer página', async () => {
    for (const n of ['1', '2']) {
      const t = (await fila(n)).texto;
      assert.match(t, /<b class="num">25<\/b>/, `página ${n}`);
      assert.match(t, /25 pedidos esperam decisão/, `página ${n}`);
    }
  });

  test('o selo de outras telas do Aprovador também conta todos os pendentes', async () => {
    assert.match((await app.pedir('/aprovador/decisoes', { cookie: wagner })).texto, /<b class="num">25<\/b>/);
    assert.match((await app.pedir('/aprovador/moradores', { cookie: wagner })).texto, /<b class="num">25<\/b>/);
  });

  test('só o Aprovador vê a fila, página por página', async () => {
    assert.equal((await app.pedir('/aprovador/pendentes?pagina=2', { cookie: marina })).local, '/morador/agenda');
    assert.equal((await app.pedir('/aprovador/pendentes?pagina=2')).local, '/entrar');
  });
});

describe('Decisões: 45 registros, 20 por página, do mais recente ao mais antigo', () => {
  before(() => {
    const decisor = idDe('wagner@exemplo.com');
    for (let i = 0; i < 45; i++) {
      const id = semear(app.db, { email: 'beatriz@exemplo.com', inicio: `${dia(100 + i)}T09:00:00-03:00`, fim: `${dia(100 + i)}T14:00:00-03:00`, estado: 'aprovado', justificativa: 'x', prazo: `${dia(99 + i)}T09:00:00-03:00` });
      app.db.prepare("INSERT INTO auditoria (id, tipo, agendamento_id, pessoa_id, em, observacao, autoaprovacao) VALUES (?, 'aprovacao', ?, ?, ?, ?, 0)")
        .run(`aud-${i}`, id, decisor, new Date(`${dia(200 + i)}T12:00:00-03:00`).getTime(), `decisão ${i}`);
    }
  });
  const registros = (n: string) => app.pedir(`/aprovador/decisoes?pagina=${n}`, { cookie: wagner });

  test('20, 20 e 5, com os mais recentes primeiro', async () => {
    const [p1, p2, p3] = [(await registros('1')).texto, (await registros('2')).texto, (await registros('3')).texto];
    assert.deepEqual([contar(p1, 'class="ap-registro"'), contar(p2, 'class="ap-registro"'), contar(p3, 'class="ap-registro"')], [20, 20, 5]);
    assert.match(p1, /decisão 44/);
    assert.doesNotMatch(p1, /decisão 24\b/);
    assert.match(p3, /decisão 0\b/);
  });

  test('página inválida ou além do fim não quebra', async () => {
    assert.equal(contar((await registros('abc')).texto, 'class="ap-registro"'), 20);
    assert.equal(contar((await registros('999')).texto, 'class="ap-registro"'), 5);
  });
});

describe('Moradores: 45 pessoas a mais, 20 por página, e a folha de uma pessoa não depende da página', () => {
  before(() => {
    for (let i = 0; i < 45; i++) {
      app.db.prepare("INSERT INTO pessoas (id, nome, email, apartamento, aprovador, senha_hash) VALUES (?, ?, ?, ?, 0, '!')")
        .run(`pessoa-${i}`, `Convidado ${String(i).padStart(2, '0')}`, `convidado${i}@exemplo.com`, String(1000 + i));
    }
  });
  const lista = (n: string) => app.pedir(`/aprovador/moradores?pagina=${n}`, { cookie: wagner });
  const total = () => (app.db.prepare('SELECT COUNT(*) AS n FROM pessoas').get() as { n: number }).n;

  test('as páginas somam todo mundo, sem repetir', async () => {
    const paginas = Math.ceil(total() / 20);
    const todos: string[] = [];
    for (let n = 1; n <= paginas; n++) {
      const t = (await lista(String(n))).texto;
      assert.ok(contar(t, 'class="cel-lista-linha"') <= 20, `página ${n}`);
      todos.push(...ids(t, /href="\/aprovador\/moradores\?pessoa=([^&"]+)/g));
    }
    assert.equal(todos.length, total());
    assert.equal(new Set(todos).size, total());
  });

  test('os Aprovadores vêm primeiro, na primeira página', async () => {
    const t = (await lista('1')).texto;
    assert.ok(t.indexOf('Aprovadores') < t.indexOf('Moradores</h2>'));
    assert.match(t, /Helena Cardoso/);
    assert.match(t, /Wagner Teixeira/);
  });

  test('a folha de uma pessoa abre mesmo que ela esteja numa página que não é a pedida', async () => {
    const r = await app.pedir('/aprovador/moradores?pessoa=pessoa-44', { cookie: wagner });
    assert.equal(r.status, 200);
    assert.match(r.texto, /Convidado 44/);
    assert.match(r.texto, /Reenviar convite/);
  });

  test('a navegação preserva a página ao abrir e fechar a folha', async () => {
    const t = (await lista('2')).texto;
    assert.match(t, /Página 2 de 3/);
    assert.match(t, /href="\/aprovador\/moradores\?pessoa=[^"&]+&amp;pagina=2"/);
  });
});

describe('Avisos: 45 avisos, 20 por página, e só os da própria pessoa', () => {
  before(() => {
    for (let i = 0; i < 45; i++) app.db.prepare("INSERT INTO avisos (id, pessoa_id, agendamento_id, tipo, titulo, texto, lido, criado_em) VALUES (?, ?, NULL, 'aprovado', ?, 'ok', 0, ?)").run(`av-${i}`, idDe('teodoro@exemplo.com'), `Aviso ${i}`, 1000 + i);
    app.db.prepare("INSERT INTO avisos (id, pessoa_id, agendamento_id, tipo, titulo, texto, lido, criado_em) VALUES ('av-alheio', ?, NULL, 'aprovado', 'Aviso alheio', 'ok', 0, 9999)").run(idDe('beatriz@exemplo.com'));
  });
  let teodoro: string;
  before(async () => { teodoro = (await app.entrar('teodoro@exemplo.com')).cookie; });
  const avisos = (n: string) => app.pedir(`/morador/avisos?pagina=${n}`, { cookie: teodoro });

  test('20, 20 e 5, do mais recente ao mais antigo, sem o aviso de outra pessoa', async () => {
    const [p1, p2, p3] = [(await avisos('1')).texto, (await avisos('2')).texto, (await avisos('3')).texto];
    assert.deepEqual([contar(p1, '<article class="mo-aviso'), contar(p2, '<article class="mo-aviso'), contar(p3, '<article class="mo-aviso')], [20, 20, 5]);
    assert.match(p1, /Aviso 44\b/);
    assert.doesNotMatch(p1 + p2 + p3, /Aviso alheio/);
  });

  test('o contador de não lidos é o total, e "marcar todos como lidos" vale para todas as páginas', async () => {
    assert.match((await avisos('2')).texto, /45 avisos novos/);
    assert.equal((await app.pedir('/morador/avisos/ler-todos', { cookie: teodoro, corpo: {} })).status, 303);
    const lidos = (app.db.prepare("SELECT COUNT(*) AS n FROM avisos WHERE pessoa_id = ? AND lido = 0").get(idDe('teodoro@exemplo.com')) as { n: number }).n;
    assert.equal(lidos, 0);
    assert.equal((app.db.prepare("SELECT lido FROM avisos WHERE id = 'av-alheio'").get() as { lido: number }).lido, 0, 'o aviso de outra pessoa não foi tocado');
  });
});

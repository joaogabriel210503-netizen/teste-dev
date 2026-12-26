import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AGORA, iniciar, semear } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
let marina: string;
let helena: string;

before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
  helena = (await app.entrar('helena@exemplo.com')).cookie;
});
after(() => { app.fechar(); });

const estado = (id: string) => (app.db.prepare('SELECT estado FROM agendamentos WHERE id = ?').get(id) as { estado: string }).estado;
const pedirLongo = (cookie = marina, dia = '2027-01-06', just = 'Torneio de futsal do prédio, com 6 times e árbitro.') =>
  app.pedir('/morador/agendar', { cookie, corpo: { dia, ini: '09:00', fim: '14:00', justificativa: just } });
const idDe = (local: string | null) => /agendamentos\/([^?]+)/.exec(local ?? '')?.[1] as string;

describe('fila vazia', () => {
  test('cenário sem-pendentes: mostra o estado vazio', async () => {
    const { status, texto } = await app.pedir('/aprovador/pendentes', { cookie: helena });
    assert.equal(status, 200);
    assert.match(texto, /Nenhum pedido pendente/);
    assert.match(texto, /Nada esperando decisão/);
  });
});

describe('roteiro "Pedido de 5 horas, aprovado pela síndica"', () => {
  let id: string;

  test('Marina pede, e Helena vê o pedido na fila com Justificativa, Morador, Apartamento e prazo', async () => {
    const enviado = await pedirLongo();
    assert.equal(enviado.status, 303);
    id = idDe(enviado.local);

    const fila = await app.pedir('/aprovador/pendentes', { cookie: helena });
    assert.match(fila.texto, /1 pedido espera decisão, ordenados pelo prazo/);
    assert.match(fila.texto, /qua 06\/01 · 09:00–14:00/);
    assert.match(fila.texto, /Marina Duarte · Apto 304/);
    assert.match(fila.texto, /Torneio de futsal do prédio, com 6 times e árbitro\./);
    assert.match(fila.texto, /Decidir até 05\/01 às 09:00/);
    assert.match(fila.texto, /em 8 dias/);
    assert.ok(fila.texto.includes(`href="/aprovador/pedidos/${id}"`));
  });

  test('o menu do Aprovador mostra a contagem de pendentes', async () => {
    const { texto } = await app.pedir('/aprovador/pendentes', { cookie: helena });
    assert.match(texto, /Pendentes<\/span><b class="num"[^>]*>1<\/b>/);
  });

  test('Helena abre o pedido e vê o que precisa para decidir', async () => {
    const { texto } = await app.pedir(`/aprovador/pedidos/${id}`, { cookie: helena });
    assert.match(texto, /Pendente/);
    assert.match(texto, /Marina Duarte/);
    assert.match(texto, /Prazo de Aprovação/);
    assert.match(texto, /Aprovar pedido/);
  });

  test('Helena aprova: o pedido vira Aprovado, a decisão fica na auditoria e Marina recebe o registro do aviso', async () => {
    const r = await app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 303);
    assert.equal(r.local, `/aprovador/pedidos/${id}?feito=aprovado`);
    assert.equal(estado(id), 'aprovado');

    const depois = await app.pedir(r.local as string, { cookie: helena });
    assert.match(depois.texto, /Pedido aprovado\./);
    assert.match(depois.texto, /Aprovado por Helena Cardoso/);
    assert.ok(!depois.texto.includes('Aprovar pedido</'), 'sem botão depois de decidido');

    const registro = app.db.prepare("SELECT a.tipo, a.em, a.observacao, a.autoaprovacao, p.email FROM auditoria a JOIN pessoas p ON p.id = a.pessoa_id WHERE a.agendamento_id = ?").get(id) as Record<string, unknown>;
    assert.deepEqual({ ...registro }, { tipo: 'aprovacao', em: AGORA.getTime(), observacao: '', autoaprovacao: 0, email: 'helena@exemplo.com' });

    const aviso = app.db.prepare("SELECT v.tipo, v.titulo, v.texto, v.lido, p.email FROM avisos v JOIN pessoas p ON p.id = v.pessoa_id WHERE v.agendamento_id = ?").get(id) as Record<string, unknown>;
    assert.deepEqual({ ...aviso }, { tipo: 'aprovado', titulo: 'Pedido aprovado', texto: 'Seu pedido de 06/01 às 09:00 foi aprovado por Helena Cardoso.', lido: 0, email: 'marina@exemplo.com' });
  });

  test('Marina vê o pedido como Aprovado, e a fila fica vazia', async () => {
    const { texto } = await app.pedir(`/morador/agendamentos/${id}`, { cookie: marina });
    assert.match(texto, /Aprovado/);
    assert.match(texto, /Aprovado por Helena Cardoso/);
    const fila = await app.pedir('/aprovador/pendentes', { cookie: helena });
    assert.match(fila.texto, /Nenhum pedido pendente/);
  });

  test('aprovar de novo é recusado e não duplica a auditoria nem o aviso', async () => {
    const r = await app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 422);
    assert.match(r.texto, /Este pedido já não está pendente \(aprovado\)\./);
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM auditoria WHERE agendamento_id = ?').get(id) as { n: number }).n, 1);
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM avisos WHERE agendamento_id = ?').get(id) as { n: number }).n, 1);
  });
});

describe('a fila', () => {
  test('vem ordenada pelo prazo, o mais urgente primeiro, e destaca o que vence em menos de 24h', async () => {
    semear(app.db, { email: 'teodoro@exemplo.com', inicio: '2027-01-20T09:00:00-03:00', fim: '2027-01-20T14:00:00-03:00', estado: 'pendente', justificativa: 'Terceiro', prazo: '2027-01-19T09:00:00-03:00' });
    semear(app.db, { email: 'beatriz@exemplo.com', inicio: '2026-12-29T09:00:00-03:00', fim: '2026-12-29T14:00:00-03:00', estado: 'pendente', justificativa: 'Primeiro', prazo: '2026-12-28T16:30:00-03:00' });
    semear(app.db, { email: 'rafael@exemplo.com', inicio: '2027-01-10T09:00:00-03:00', fim: '2027-01-10T14:00:00-03:00', estado: 'pendente', justificativa: 'Segundo', prazo: '2027-01-09T09:00:00-03:00' });
    const { texto } = await app.pedir('/aprovador/pendentes', { cookie: helena });
    const ordem = ['Primeiro', 'Segundo', 'Terceiro'].map((t) => texto.indexOf(t));
    assert.ok(ordem[0]! > 0 && ordem[0]! < ordem[1]! && ordem[1]! < ordem[2]!, 'Primeiro, Segundo, Terceiro');
    assert.match(texto, /ap-pedido urgente[^]*Primeiro/);
    assert.match(texto, /Decidir até 28\/12 às 16:30/);
    assert.match(texto, /em 7h30/);
  });

  test('o texto da Justificativa não vira HTML', async () => {
    semear(app.db, { email: 'wagner@exemplo.com'.replace('wagner', 'teodoro'), inicio: '2027-02-01T09:00:00-03:00', fim: '2027-02-01T14:00:00-03:00', estado: 'pendente', justificativa: '<script>alert(1)</script>', prazo: '2027-01-31T09:00:00-03:00' });
    const { texto } = await app.pedir('/aprovador/pendentes', { cookie: helena });
    assert.ok(!texto.includes('<script>alert(1)</script>'));
  });
});

describe('quem pode decidir é decidido no servidor', () => {
  let pendente: string;
  before(() => {
    pendente = semear(app.db, { email: 'beatriz@exemplo.com', inicio: '2027-03-01T09:00:00-03:00', fim: '2027-03-01T14:00:00-03:00', estado: 'pendente', justificativa: 'Evento', prazo: '2027-02-28T09:00:00-03:00' });
  });

  test('cenário morador-sem-permissao: o Morador não aprova, mesmo chamando a rota direto', async () => {
    const r = await app.pedir(`/aprovador/pedidos/${pendente}/aprovar`, { cookie: marina, corpo: {} });
    assert.equal(r.status, 403);
    assert.match(r.texto, /Só um Aprovador pode decidir pedidos\./);
    assert.equal(estado(pendente), 'pendente');
  });

  test('o Morador não abre a fila nem o pedido', async () => {
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: marina })).local, '/morador/agenda');
    assert.equal((await app.pedir(`/aprovador/pedidos/${pendente}`, { cookie: marina })).local, '/morador/agenda');
  });

  test('sem sessão vai para /entrar, e sem a origem do app o POST é recusado', async () => {
    assert.equal((await app.pedir('/aprovador/pendentes')).local, '/entrar');
    assert.equal((await app.pedir(`/aprovador/pedidos/${pendente}/aprovar`, { corpo: {} })).local, '/entrar');
    assert.equal((await app.pedir(`/aprovador/pedidos/${pendente}/aprovar`, { cookie: helena, corpo: {}, origem: null })).status, 403);
    assert.equal(estado(pendente), 'pendente');
  });

  test('um pedido com o prazo vencido não é aprovado: é tratado como negado', async () => {
    const vencido = semear(app.db, { email: 'rafael@exemplo.com', inicio: '2026-12-29T09:00:00-03:00', fim: '2026-12-29T14:00:00-03:00', estado: 'pendente', justificativa: 'Atrasado', prazo: '2026-12-28T08:59:00-03:00' });
    const r = await app.pedir(`/aprovador/pedidos/${vencido}/aprovar`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 422);
    assert.match(r.texto, /O Prazo de Aprovação já passou\. O pedido é tratado como negado\./);
    assert.equal(estado(vencido), 'pendente');
  });

  test('um pedido que já foi recusado não é aprovado', async () => {
    const recusado = semear(app.db, { email: 'rafael@exemplo.com', inicio: '2027-04-01T09:00:00-03:00', fim: '2027-04-01T14:00:00-03:00', estado: 'recusado', justificativa: 'x', prazo: '2027-03-31T09:00:00-03:00' });
    const r = await app.pedir(`/aprovador/pedidos/${recusado}/aprovar`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 422);
    assert.match(r.texto, /Este pedido já não está pendente \(recusado\)\./);
    assert.equal(estado(recusado), 'recusado');
  });

  test('um Agendamento que não passa por Aprovação (sem Justificativa) não é um pedido', async () => {
    const simples = semear(app.db, { email: 'rafael@exemplo.com', inicio: '2027-04-02T09:00:00-03:00', fim: '2027-04-02T11:00:00-03:00' });
    const r = await app.pedir(`/aprovador/pedidos/${simples}/aprovar`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 404);
    assert.match(r.texto, /Não encontramos esse pedido\./);
    assert.equal(estado(simples), 'confirmado');
  });

  test('um identificador que não existe dá 404', async () => {
    assert.equal((await app.pedir('/aprovador/pedidos/nao-existe/aprovar', { cookie: helena, corpo: {} })).status, 404);
    assert.equal((await app.pedir('/aprovador/pedidos/nao-existe', { cookie: helena })).status, 404);
  });
});

describe('autoaprovação', () => {
  test('o Aprovador que decide o pedido que ele mesmo fez deixa a marca de autoaprovação na auditoria', async () => {
    const proprio = semear(app.db, { email: 'helena@exemplo.com', inicio: '2027-05-01T09:00:00-03:00', fim: '2027-05-01T14:00:00-03:00', estado: 'pendente', justificativa: 'Reunião do condomínio', prazo: '2027-04-30T09:00:00-03:00' });
    const r = await app.pedir(`/aprovador/pedidos/${proprio}/aprovar`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 303);
    const l = app.db.prepare('SELECT autoaprovacao FROM auditoria WHERE agendamento_id = ?').get(proprio) as { autoaprovacao: number };
    assert.equal(l.autoaprovacao, 1);
  });
});

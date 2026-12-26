import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { expirarPedidos } from '../../src/expiracao.ts';
import { iniciar, semear } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
let marina: string;
let helena: string;

before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
  helena = (await app.entrar('helena@exemplo.com')).cookie;
});
after(() => { app.fechar(); });

const instante = (texto: string) => new Date(`${texto}:00-03:00`);
const estado = (id: string) => (app.db.prepare('SELECT estado FROM agendamentos WHERE id = ?').get(id) as { estado: string }).estado;
const avisos = (id: string) => app.db.prepare('SELECT v.tipo, v.titulo, v.texto, v.lido, v.criado_em, p.email FROM avisos v JOIN pessoas p ON p.id = v.pessoa_id WHERE v.agendamento_id = ?').all(id) as Record<string, unknown>[];
const idDe = (local: string | null) => /agendamentos\/([^?]+)/.exec(local ?? '')?.[1] as string;

describe('a rotina de expiração, com o relógio injetado', () => {
  let id: string;
  before(async () => {
    const r = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2027-01-06', ini: '09:00', fim: '14:00', justificativa: 'Torneio' } });
    id = idDe(r.local); // prazo: 05/01 às 09:00
  });

  test('um segundo antes do prazo o pedido ainda está pendente', () => {
    assert.equal(expirarPedidos(app.db, new Date(instante('2027-01-05T09:00').getTime() - 1000)), 0);
    assert.equal(estado(id), 'pendente');
    assert.equal(avisos(id).length, 0);
  });

  test('no instante exato do prazo o pedido expira e o Morador recebe o aviso do protótipo', () => {
    assert.equal(expirarPedidos(app.db, instante('2027-01-05T09:00')), 1);
    assert.equal(estado(id), 'expirado');
    assert.deepEqual(avisos(id).map((a) => ({ ...a })), [{
      tipo: 'expirado', titulo: 'Pedido expirou sem decisão', lido: 0, email: 'marina@exemplo.com',
      texto: 'O pedido de 06/01 às 09:00 não foi decidido a tempo e foi negado. Os Blocos e o Limite diário do dia voltaram.',
      criado_em: instante('2027-01-05T09:00').getTime()
    }]);
  });

  test('a rotina é idempotente: rodar de novo não expira nem avisa outra vez', () => {
    assert.equal(expirarPedidos(app.db, instante('2027-01-05T09:00')), 0);
    assert.equal(expirarPedidos(app.db, instante('2027-01-07T12:00')), 0);
    assert.equal(avisos(id).length, 1);
    assert.equal(estado(id), 'expirado');
  });

  test('depois de expirar, a agenda mostra os Blocos Livres e o Apartamento agenda de novo no dia', async () => {
    const teodoro = (await app.entrar('teodoro@exemplo.com')).cookie;
    app.relogio.agora = instante('2027-01-05T09:30');
    try {
      const agenda = await app.pedir('/morador/agenda?dia=2027-01-06', { cookie: teodoro });
      assert.ok(!agenda.texto.includes('mo-pend'), 'sem Blocos pendentes');
      const outra = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2027-01-06', ini: '15:00', fim: '16:00' } });
      assert.equal(outra.status, 303, 'o Limite diário voltou');
    } finally {
      app.relogio.agora = new Date('2026-12-28T09:00:00-03:00');
    }
  });

  test('o Morador vê o pedido como Expirado, com o motivo', async () => {
    const { texto } = await app.pedir(`/morador/agendamentos/${id}`, { cookie: marina });
    assert.match(texto, /Expirado/);
    assert.match(texto, /Sem decisão a tempo/);
  });

  test('o pedido some da fila e o Aprovador não consegue mais decidi-lo', async () => {
    const fila = await app.pedir('/aprovador/pendentes', { cookie: helena });
    assert.ok(!fila.texto.includes(`/aprovador/pedidos/${id}`));
    const r = await app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 422);
    assert.match(r.texto, /Este pedido já não está pendente \(expirado\)\./);
  });
});

describe('só expira o que venceu e ainda está pendente', () => {
  test('pedidos decididos, confirmados e com prazo no futuro não mudam; todos os vencidos expiram de uma vez', () => {
    const base = { inicio: '2027-02-10T09:00:00-03:00', fim: '2027-02-10T14:00:00-03:00', justificativa: 'x', prazo: '2027-02-09T09:00:00-03:00' };
    const aprovado = semear(app.db, { ...base, email: 'teodoro@exemplo.com', estado: 'aprovado' });
    const recusado = semear(app.db, { ...base, email: 'beatriz@exemplo.com', estado: 'recusado' });
    const cancelado = semear(app.db, { ...base, email: 'rafael@exemplo.com', estado: 'cancelado' });
    const confirmado = semear(app.db, { email: 'marina@exemplo.com', inicio: '2027-02-11T09:00:00-03:00', fim: '2027-02-11T11:00:00-03:00' });
    const futuro = semear(app.db, { ...base, email: 'teodoro@exemplo.com', estado: 'pendente', prazo: '2027-02-09T09:00:01-03:00' });
    const vencido1 = semear(app.db, { ...base, email: 'beatriz@exemplo.com', estado: 'pendente', prazo: '2027-02-08T09:00:00-03:00' });
    const vencido2 = semear(app.db, { ...base, email: 'rafael@exemplo.com', estado: 'pendente', prazo: '2027-02-09T08:00:00-03:00' });

    assert.equal(expirarPedidos(app.db, instante('2027-02-09T09:00')), 2);
    assert.deepEqual([aprovado, recusado, cancelado, confirmado, futuro, vencido1, vencido2].map(estado),
      ['aprovado', 'recusado', 'cancelado', 'confirmado', 'pendente', 'expirado', 'expirado']);
    for (const intocado of [aprovado, recusado, cancelado, confirmado, futuro]) assert.equal(avisos(intocado).length, 0);
    assert.equal(avisos(vencido1).length, 1);
    assert.equal(avisos(vencido2).length, 1);
    assert.equal(avisos(vencido1)[0]?.criado_em, instante('2027-02-08T09:00').getTime(), 'o aviso leva a hora em que o prazo venceu');
  });
});

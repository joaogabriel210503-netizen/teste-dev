import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, semear } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
let marina: string;
let rafael: string;
let teodoro: string;
let helena: string;

before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
  rafael = (await app.entrar('rafael@exemplo.com')).cookie;
  teodoro = (await app.entrar('teodoro@exemplo.com')).cookie;
  helena = (await app.entrar('helena@exemplo.com')).cookie;
});
after(() => { app.fechar(); });

const instante = (texto: string) => new Date(`${texto}:00-03:00`);
const estado = (id: string) => (app.db.prepare('SELECT estado FROM agendamentos WHERE id = ?').get(id) as { estado: string }).estado;
const idDe = (local: string | null) => /agendamentos\/([^?]+)/.exec(local ?? '')?.[1] as string;
const pedirLongo = (dia: string, cookie = marina) =>
  app.pedir('/morador/agendar', { cookie, corpo: { dia, ini: '09:00', fim: '14:00', justificativa: 'Torneio do prédio.' } });
const cancelar = (id: string, cookie = marina) => app.pedir(`/morador/agendamentos/${id}/cancelar`, { cookie, corpo: {} });

describe('cenário pedido-vence-em-1h: cancelar o pedido pendente', () => {
  let id: string;
  before(async () => { id = idDe((await pedirLongo('2027-01-06')).local); }); // prazo: 05/01 às 09:00

  test('o detalhe do pedido pendente mostra "Cancelar pedido" e a folha de confirmação diz "pedido"', async () => {
    const { texto } = await app.pedir(`/morador/agendamentos/${id}`, { cookie: marina });
    assert.match(texto, /Cancelar pedido<\/a>/);
    const folha = await app.pedir(`/morador/agendamentos/${id}?cancelar=1`, { cookie: marina });
    assert.match(folha.texto, /Cancelar este pedido\?/);
    assert.match(folha.texto, /Os Blocos e o Limite diário do dia são liberados na hora/);
  });

  test('a 1 minuto do prazo (e a menos de 2h do início) o pedido ainda se cancela, e a auditoria registra', async () => {
    app.relogio.agora = instante('2027-01-05T08:59');
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    const detalhe = await app.pedir(`/morador/agendamentos/${id}`, { cookie: marina });
    assert.match(detalhe.texto, /Cancelar pedido<\/a>/);
    const r = await cancelar(id);
    assert.equal(r.status, 303);
    assert.equal(r.local, `/morador/agendamentos/${id}?feito=cancelado`);
    assert.equal(estado(id), 'cancelado');
    const a = app.db.prepare('SELECT a.tipo, a.em, a.observacao, a.autoaprovacao, p.email FROM auditoria a JOIN pessoas p ON p.id = a.pessoa_id WHERE a.agendamento_id = ?').get(id) as Record<string, unknown>;
    assert.deepEqual({ ...a }, { tipo: 'cancelamento', em: instante('2027-01-05T08:59').getTime(), observacao: '', autoaprovacao: 0, email: 'marina@exemplo.com' });
  });

  test('depois de cancelar, o pedido some da fila do Aprovador e o Aprovador não o decide mais', async () => {
    helena = (await app.entrar('helena@exemplo.com')).cookie;
    const fila = await app.pedir('/aprovador/pendentes', { cookie: helena });
    assert.ok(!fila.texto.includes(`/aprovador/pedidos/${id}`));
    const r = await app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 422);
    assert.match(r.texto, /Este pedido já não está pendente \(cancelado\)\./);
  });

  test('o Cancelamento aparece na tela Decisões, sem observação', async () => {
    const { texto } = await app.pedir('/aprovador/decisoes', { cookie: helena });
    assert.match(texto, /<strong>Marina Duarte<\/strong> cancelou qua 06\/01 · 09:00–14:00/);
    assert.match(texto, /selo selo-cinza">Cancelado</);
  });

  test('os Blocos e o Limite diário do dia voltam', async () => {
    teodoro = (await app.entrar('teodoro@exemplo.com')).cookie;
    const agenda = await app.pedir('/morador/agenda?dia=2027-01-06', { cookie: teodoro });
    assert.ok(!agenda.texto.includes('mo-pend'));
    const outra = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2027-01-06', ini: '15:00', fim: '16:00' } });
    assert.equal(outra.status, 303);
  });
});

describe('cancelar o Agendamento aprovado', () => {
  test('até 2h antes do início cancela; com menos de 2h o Agendamento segue valendo', async () => {
    app.relogio.agora = instante('2026-12-28T09:00');
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    helena = (await app.entrar('helena@exemplo.com')).cookie;
    const cedo = idDe((await pedirLongo('2027-01-20')).local);
    const tarde = idDe((await pedirLongo('2027-01-21')).local);
    for (const id of [cedo, tarde]) await app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: helena, corpo: {} });
    assert.equal(estado(cedo), 'aprovado');

    app.relogio.agora = instante('2027-01-21T07:30'); // 1h30 antes do início das 09:00
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    const detalhe = await app.pedir(`/morador/agendamentos/${tarde}`, { cookie: marina });
    assert.match(detalhe.texto, /Faltam menos de 2h para o início, então o Agendamento segue valendo\./);
    assert.match(detalhe.texto, /Cancelar Agendamento<\/button>/);
    const recusada = await cancelar(tarde);
    assert.equal(recusada.status, 422);
    assert.equal(estado(tarde), 'aprovado');

    app.relogio.agora = instante('2027-01-20T07:00'); // 2h antes: ainda cancela
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    assert.equal((await cancelar(cedo)).status, 303);
    assert.equal(estado(cedo), 'cancelado');
  });

  test('o aprovado que já aconteceu não se cancela', async () => {
    app.relogio.agora = instante('2027-01-21T15:00');
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    const aprovado = (app.db.prepare("SELECT id FROM agendamentos WHERE estado = 'aprovado'").get() as { id: string }).id;
    const r = await cancelar(aprovado);
    assert.equal(r.status, 422);
    assert.match(r.texto, /Este Agendamento já aconteceu\./);
    assert.equal(estado(aprovado), 'aprovado');
  });
});

describe('quem pode cancelar e o que não cancela', () => {
  test('outro Morador, mesmo do Apartamento, e o Aprovador não cancelam o pedido; o estado não muda', async () => {
    app.relogio.agora = instante('2026-12-28T09:00');
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    rafael = (await app.entrar('rafael@exemplo.com')).cookie;
    helena = (await app.entrar('helena@exemplo.com')).cookie;
    const id = idDe((await pedirLongo('2027-01-13')).local);
    for (const cookie of [rafael, helena]) {
      const r = await cancelar(id, cookie);
      assert.equal(r.status, 403);
      assert.match(r.texto, /Só o Morador responsável pode cancelar este Agendamento\./);
    }
    assert.equal(estado(id), 'pendente');
    const detalheDoRafael = await app.pedir(`/morador/agendamentos/${id}`, { cookie: rafael });
    assert.match(detalheDoRafael.texto, /Só Marina, responsável, pode cancelar\./);
  });

  test('pedido recusado, expirado ou já cancelado não cancela', async () => {
    const base = { inicio: '2027-03-10T09:00:00-03:00', fim: '2027-03-10T14:00:00-03:00', justificativa: 'x', prazo: '2027-03-09T09:00:00-03:00' };
    for (const e of ['recusado', 'expirado', 'cancelado']) {
      const id = semear(app.db, { ...base, email: 'marina@exemplo.com', estado: e });
      const r = await cancelar(id);
      assert.equal(r.status, 422, e);
      assert.match(r.texto, /Este Agendamento já não está ativo\./);
      assert.equal(estado(id), e);
    }
  });

  test('o cancelamento do pedido pendente não cria aviso para ninguém', async () => {
    const id = idDe((await pedirLongo('2027-01-14')).local);
    const antes = (app.db.prepare('SELECT COUNT(*) AS n FROM avisos').get() as { n: number }).n;
    assert.equal((await cancelar(id)).status, 303);
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM avisos').get() as { n: number }).n, antes);
  });
});

describe('o Cancelamento confere o estado dentro da transação', () => {
  test('um pedido que já foi decidido no meio não é sobrescrito pelo Cancelamento', async () => {
    app.relogio.agora = instante('2026-12-28T09:00');
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    const id = idDe((await pedirLongo('2027-01-15')).local);
    const { cancelar: cancelarNoServico } = await import('../../src/agendamentos.ts');
    const pessoa = app.db.prepare("SELECT id, nome, email, apartamento, aprovador FROM pessoas WHERE email = 'marina@exemplo.com'").get() as
      { id: string; nome: string; email: string; apartamento: string; aprovador: number };
    // Simula a rotina expirando o pedido entre o clique e a gravação: o estado muda, e o Cancelamento deve recusar.
    app.db.prepare("UPDATE agendamentos SET estado = 'expirado' WHERE id = ?").run(id);
    const r = cancelarNoServico(app.db, { ...pessoa, aprovador: false }, 'morador', id, app.relogio.agora, app.config);
    assert.equal(r.ok, false);
    assert.equal(estado(id), 'expirado');
    assert.equal((app.db.prepare("SELECT COUNT(*) AS n FROM auditoria WHERE agendamento_id = ?").get(id) as { n: number }).n, 0, 'nenhuma auditoria de Cancelamento');
  });

  test('o pedido pendente cujo início já passou, e que a rotina ainda não expirou, mostra o botão como no protótipo', async () => {
    const id = semear(app.db, { email: 'marina@exemplo.com', inicio: '2026-12-28T07:00:00-03:00', fim: '2026-12-28T08:00:00-03:00', estado: 'pendente', justificativa: 'x', prazo: '2026-12-27T07:00:00-03:00' });
    const { texto } = await app.pedir(`/morador/agendamentos/${id}`, { cookie: marina });
    assert.match(texto, /Cancelar pedido<\/a>/);
  });
});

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
const registros = (id: string) => (app.db.prepare('SELECT COUNT(*) AS n FROM auditoria WHERE agendamento_id = ?').get(id) as { n: number }).n;
const OBS = 'Nesse dia a Quadra estará em manutenção.';
const pedirLongo = (dia: string, cookie = marina) =>
  app.pedir('/morador/agendar', { cookie, corpo: { dia, ini: '09:00', fim: '14:00', justificativa: 'Torneio de futsal do prédio.' } });
const idDe = (local: string | null) => /agendamentos\/([^?]+)/.exec(local ?? '')?.[1] as string;
const recusar = (id: string, obs: string | undefined, cookie = helena) =>
  app.pedir(`/aprovador/pedidos/${id}/recusar`, { cookie, corpo: obs === undefined ? {} : { obs } });

describe('roteiro "Recusa sem observação é bloqueada"', () => {
  let id: string;
  before(async () => { id = idDe((await pedirLongo('2027-01-06')).local); });

  test('a folha de recusa abre pelo pedido, com o campo da observação', async () => {
    const { texto } = await app.pedir(`/aprovador/pedidos/${id}?recusar=1`, { cookie: helena });
    assert.match(texto, /Recusar pedido/);
    assert.match(texto, /Marina vai ver esta observação\. Explique o motivo\./);
    assert.match(texto, /<textarea[^>]*name="obs"/);
    assert.match(texto, new RegExp(`action="/aprovador/pedidos/${id}/recusar"`));
  });

  test('o pedido mostra o botão "Recusar com observação" ao lado de Aprovar', async () => {
    const { texto } = await app.pedir(`/aprovador/pedidos/${id}`, { cookie: helena });
    assert.match(texto, /Aprovar pedido/);
    assert.match(texto, new RegExp(`href="/aprovador/pedidos/${id}\\?recusar=1"[^>]*>Recusar com observação`));
  });

  test('sem observação (vazia, só espaços ou ausente) a recusa é barrada e nada muda', async () => {
    for (const obs of ['', '   ', '\n\t', undefined]) {
      const r = await recusar(id, obs);
      assert.equal(r.status, 422);
      assert.match(r.texto, /Escreva uma observação para o Morador entender o motivo da recusa\./);
      assert.match(r.texto, /<textarea[^>]*name="obs"/, 'a folha continua aberta');
      assert.equal(estado(id), 'pendente');
      assert.equal(registros(id), 0);
    }
  });

  test('o HTML da observação é escapado e uma observação longa não é barrada', async () => {
    const longa = 'x'.repeat(5000);
    const r = await recusar(id, '   ');
    assert.ok(!r.texto.includes('<script>'));
    assert.match(r.texto, /<textarea[^>]*name="obs"/);
    assert.equal(registros(id), 0);
    const outro = semear(app.db, { email: 'teodoro@exemplo.com', inicio: '2027-06-01T09:00:00-03:00', fim: '2027-06-01T14:00:00-03:00', estado: 'pendente', justificativa: 'Evento', prazo: '2027-05-31T09:00:00-03:00' });
    assert.equal((await recusar(outro, `<b>${longa}</b>`)).status, 303);
    const gravada = (app.db.prepare('SELECT decisao_obs FROM agendamentos WHERE id = ?').get(outro) as { decisao_obs: string }).decisao_obs;
    assert.equal(gravada.length, longa.length + 7);
    const detalhe = await app.pedir(`/aprovador/pedidos/${outro}`, { cookie: helena });
    assert.ok(!detalhe.texto.includes('<b>x'), 'a observação não vira HTML');
  });

  test('com observação a recusa vale: vira Recusado, grava a auditoria e avisa o Morador', async () => {
    const r = await recusar(id, `  ${OBS}  `);
    assert.equal(r.status, 303);
    assert.equal(r.local, `/aprovador/pedidos/${id}?feito=recusado`);

    const linha = app.db.prepare('SELECT estado, decisao_em, decisao_obs, p.email FROM agendamentos a JOIN pessoas p ON p.id = a.decisao_por WHERE a.id = ?').get(id) as Record<string, unknown>;
    assert.deepEqual({ ...linha }, { estado: 'recusado', decisao_em: AGORA.getTime(), decisao_obs: OBS, email: 'helena@exemplo.com' });

    const auditoria = app.db.prepare('SELECT a.tipo, a.em, a.observacao, a.autoaprovacao, p.email FROM auditoria a JOIN pessoas p ON p.id = a.pessoa_id WHERE a.agendamento_id = ?').get(id) as Record<string, unknown>;
    assert.deepEqual({ ...auditoria }, { tipo: 'recusa', em: AGORA.getTime(), observacao: OBS, autoaprovacao: 0, email: 'helena@exemplo.com' });

    const aviso = app.db.prepare('SELECT v.tipo, v.titulo, v.texto, p.email FROM avisos v JOIN pessoas p ON p.id = v.pessoa_id WHERE v.agendamento_id = ?').get(id) as Record<string, unknown>;
    assert.deepEqual({ ...aviso }, { tipo: 'recusado', titulo: 'Pedido recusado', texto: 'Seu pedido de 06/01 às 09:00 foi recusado por Helena Cardoso. Veja a observação.', email: 'marina@exemplo.com' });

    const depois = await app.pedir(r.local as string, { cookie: helena });
    assert.match(depois.texto, /Pedido recusado\./);
    assert.match(depois.texto, /Recusado por Helena Cardoso/);
    assert.ok(!depois.texto.includes('Aprovar pedido</'), 'sem botões depois de decidido');
  });

  test('cenário pedido-recusado: Marina vê a observação no detalhe do pedido', async () => {
    const { texto } = await app.pedir(`/morador/agendamentos/${id}`, { cookie: marina });
    assert.match(texto, /Recusado/);
    assert.match(texto, /Recusado por Helena Cardoso/);
    assert.match(texto, new RegExp(`<blockquote class="mo-citacao">${OBS}</blockquote>`));
  });

  test('recusar de novo é recusado e não duplica auditoria nem aviso', async () => {
    const r = await recusar(id, 'Outra');
    assert.equal(r.status, 422);
    assert.match(r.texto, /Este pedido já não está pendente \(recusado\)\./);
    assert.equal(registros(id), 1);
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM avisos WHERE agendamento_id = ?').get(id) as { n: number }).n, 1);
  });
});

describe('depois da recusa, a Quadra e o Limite diário voltam', () => {
  test('os Blocos ficam livres para os outros e o Apartamento agenda de novo no mesmo dia', async () => {
    const dia = '2027-01-12';
    const teodoro = (await app.entrar('teodoro@exemplo.com')).cookie;
    const id = idDe((await pedirLongo(dia)).local);

    const durante = await app.pedir(`/morador/agenda?dia=${dia}`, { cookie: teodoro });
    assert.match(durante.texto, /mo-oc mo-pend/, 'pendente ocupa os Blocos');
    const barrado = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia, ini: '15:00', fim: '16:00' } });
    assert.equal(barrado.status, 422, 'o pedido pendente já conta no Limite diário');

    assert.equal((await recusar(id, OBS)).status, 303);

    const depois = await app.pedir(`/morador/agenda?dia=${dia}`, { cookie: teodoro });
    assert.ok(!depois.texto.includes('mo-pend'), 'sem Blocos pendentes');
    assert.match(depois.texto, /Livre/);
    const outra = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia, ini: '15:00', fim: '16:00' } });
    assert.equal(outra.status, 303, 'o Apartamento agenda de novo no mesmo dia');
  });
});

describe('quem pode recusar é decidido no servidor', () => {
  let pendente: string;
  before(() => {
    pendente = semear(app.db, { email: 'beatriz@exemplo.com', inicio: '2027-03-01T09:00:00-03:00', fim: '2027-03-01T14:00:00-03:00', estado: 'pendente', justificativa: 'Evento', prazo: '2027-02-28T09:00:00-03:00' });
  });

  test('o Morador não recusa, mesmo chamando a rota direto', async () => {
    const r = await recusar(pendente, OBS, marina);
    assert.equal(r.status, 403);
    assert.match(r.texto, /Só um Aprovador pode decidir pedidos\./);
    assert.equal(estado(pendente), 'pendente');
    assert.equal(registros(pendente), 0);
  });

  test('sem sessão vai para /entrar, e sem a origem do app o POST é recusado', async () => {
    assert.equal((await app.pedir(`/aprovador/pedidos/${pendente}/recusar`, { corpo: { obs: OBS } })).local, '/entrar');
    assert.equal((await app.pedir(`/aprovador/pedidos/${pendente}/recusar`, { cookie: helena, corpo: { obs: OBS }, origem: null })).status, 403);
    assert.equal(estado(pendente), 'pendente');
  });

  test('o Morador não abre a folha de recusa', async () => {
    assert.equal((await app.pedir(`/aprovador/pedidos/${pendente}?recusar=1`, { cookie: marina })).local, '/morador/agenda');
  });

  test('o estado e o decisor não vêm do formulário', async () => {
    const r = await app.pedir(`/aprovador/pedidos/${pendente}/recusar`, { cookie: helena, corpo: { obs: OBS, estado: 'aprovado', decisao_por: 'outro' } });
    assert.equal(r.status, 303);
    assert.equal(estado(pendente), 'recusado');
    const por = app.db.prepare('SELECT p.email FROM agendamentos a JOIN pessoas p ON p.id = a.decisao_por WHERE a.id = ?').get(pendente) as { email: string };
    assert.equal(por.email, 'helena@exemplo.com');
  });

  test('um pedido com o prazo vencido não é recusado: é tratado como negado', async () => {
    const vencido = semear(app.db, { email: 'rafael@exemplo.com', inicio: '2026-12-29T09:00:00-03:00', fim: '2026-12-29T14:00:00-03:00', estado: 'pendente', justificativa: 'Atrasado', prazo: '2026-12-28T08:59:00-03:00' });
    const r = await recusar(vencido, OBS);
    assert.equal(r.status, 422);
    assert.match(r.texto, /O Prazo de Aprovação já passou\./);
    assert.equal(estado(vencido), 'pendente');
  });

  test('um Agendamento sem Justificativa não é pedido (404), e um identificador que não existe também', async () => {
    const simples = semear(app.db, { email: 'rafael@exemplo.com', inicio: '2027-04-02T09:00:00-03:00', fim: '2027-04-02T11:00:00-03:00' });
    assert.equal((await recusar(simples, OBS)).status, 404);
    assert.equal(estado(simples), 'confirmado');
    assert.equal((await recusar('nao-existe', OBS)).status, 404);
  });

  test('o Aprovador que recusa o próprio pedido deixa a marca de autoaprovação', async () => {
    const proprio = semear(app.db, { email: 'helena@exemplo.com', inicio: '2027-05-01T09:00:00-03:00', fim: '2027-05-01T14:00:00-03:00', estado: 'pendente', justificativa: 'Reunião', prazo: '2027-04-30T09:00:00-03:00' });
    assert.equal((await recusar(proprio, OBS)).status, 303);
    assert.equal((app.db.prepare('SELECT autoaprovacao FROM auditoria WHERE agendamento_id = ?').get(proprio) as { autoaprovacao: number }).autoaprovacao, 1);
  });
});

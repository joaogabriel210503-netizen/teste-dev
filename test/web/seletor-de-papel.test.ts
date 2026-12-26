import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar } from './ajuda.ts';

type App = Awaited<ReturnType<typeof iniciar>>;
let app: App;
beforeEach(async () => { app = await iniciar(); });
afterEach(() => { app.fechar(); });

const SELETOR = /<form[^>]*action="\/papel"/;
const idDe = (email: string) => (app.db.prepare('SELECT id FROM pessoas WHERE email = ?').get(email) as { id: string }).id;
const promover = (email: string) => { app.db.prepare('UPDATE pessoas SET aprovador = 1 WHERE email = ?').run(email); };
const trocar = (cookie: string, papel: string) => app.pedir('/papel', { cookie, corpo: { papel } });
const pedidoLongo = (cookie: string) => app.pedir('/morador/agendar', { cookie, corpo: { dia: '2027-01-06', ini: '09:00', fim: '14:00', justificativa: 'Festa da turma' } });
const idDoPedido = (local: string | null) => /agendamentos\/([^?]+)/.exec(local ?? '')?.[1] as string;

describe('quem vê o seletor', () => {
  test('só quem tem Apartamento e o papel de Aprovador: Morador comum e fiscal sem Apartamento não veem', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    assert.match((await app.pedir('/aprovador/pendentes', { cookie: helena })).texto, SELETOR);

    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    assert.doesNotMatch((await app.pedir('/morador/agenda', { cookie: marina })).texto, SELETOR);

    const wagner = (await app.entrar('wagner@exemplo.com')).cookie;
    assert.doesNotMatch((await app.pedir('/aprovador/pendentes', { cookie: wagner })).texto, SELETOR);

    assert.doesNotMatch((await app.pedir('/entrar')).texto, SELETOR);
  });

  test('quem recebe o papel de Aprovador e tem Apartamento passa a ver o seletor, sem entrar de novo', async () => {
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    promover('marina@exemplo.com');
    const r = await app.pedir('/morador/agenda', { cookie: marina });
    assert.equal(r.local, '/aprovador/pendentes', 'sem escolha na sessão, o papel de Aprovador vale');
    assert.match((await app.pedir('/aprovador/pendentes', { cookie: marina })).texto, SELETOR);
  });

  test('o seletor marca o papel ativo e oferece os dois', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const t = (await app.pedir('/aprovador/pendentes', { cookie: helena })).texto;
    assert.match(t, /<button[^>]*name="papel"[^>]*value="aprovador"[^>]*aria-pressed="true"[^>]*>Aprovador<\/button>/);
    assert.match(t, /<button[^>]*name="papel"[^>]*value="morador"[^>]*aria-pressed="false"[^>]*>Morador<\/button>/);
  });
});

describe('o seletor fica só nas telas do app', () => {
  test('uma página de erro de quem tem os dois papéis não leva o seletor', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const erro = await pedidoLongo(helena);
    assert.equal(erro.status, 403);
    assert.doesNotMatch(erro.texto, SELETOR);
    assert.match((await app.pedir('/aprovador/pendentes', { cookie: helena })).texto, SELETOR);
  });
});

describe('trocar de papel', () => {
  test('entra como Aprovador, troca para Morador e volta, e cada papel mostra a sua casca', async () => {
    const helena = await app.entrar('helena@exemplo.com');
    assert.equal(helena.local, '/aprovador/pendentes');

    const r = await trocar(helena.cookie, 'morador');
    assert.equal(r.status, 303);
    assert.equal(r.local, '/morador/agenda');
    const agenda = await app.pedir('/morador/agenda', { cookie: helena.cookie });
    assert.equal(agenda.status, 200);
    assert.match(agenda.texto, /<button[^>]*value="morador"[^>]*aria-pressed="true"/);
    assert.match(agenda.texto, /href="\/morador\/avisos"/);
    assert.doesNotMatch(agenda.texto, /href="\/aprovador\/moradores"/);

    const volta = await trocar(helena.cookie, 'aprovador');
    assert.equal(volta.local, '/aprovador/pendentes');
    const fila = await app.pedir('/aprovador/pendentes', { cookie: helena.cookie });
    assert.equal(fila.status, 200);
    assert.match(fila.texto, /href="\/aprovador\/moradores"/);
    assert.doesNotMatch(fila.texto, /href="\/morador\/avisos"/);
  });

  test('a página inicial e a conta seguem o papel ativo', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    await trocar(helena, 'morador');
    assert.equal((await app.pedir('/', { cookie: helena })).local, '/morador/agenda');
    assert.match((await app.pedir('/conta', { cookie: helena })).texto, /href="\/morador\/avisos"/);
    await trocar(helena, 'aprovador');
    assert.equal((await app.pedir('/', { cookie: helena })).local, '/aprovador/pendentes');
  });

  test('a troca vale só para a sessão que a fez, e uma entrada nova começa como Aprovador', async () => {
    const a = (await app.entrar('helena@exemplo.com')).cookie;
    const b = (await app.entrar('helena@exemplo.com')).cookie;
    await trocar(a, 'morador');
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: b })).status, 200, 'a outra sessão segue Aprovador');
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: a })).local, '/morador/agenda');
    assert.equal((await app.entrar('helena@exemplo.com')).local, '/aprovador/pendentes');
  });
});

describe('o servidor confere o papel ativo em cada rota', () => {
  test('como Morador, a pessoa agenda, vê Avisos e cancela o próprio pedido', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    await trocar(helena, 'morador');
    const r = await pedidoLongo(helena);
    assert.equal(r.status, 303);
    const id = idDoPedido(r.local);
    assert.equal((await app.pedir('/morador/avisos', { cookie: helena })).status, 200);
    const cancelar = await app.pedir(`/morador/agendamentos/${id}/cancelar`, { cookie: helena, corpo: {} });
    assert.equal(cancelar.status, 303);
    assert.equal((app.db.prepare('SELECT estado FROM agendamentos WHERE id = ?').get(id) as { estado: string }).estado, 'cancelado');
  });

  test('como Aprovador, a mesma pessoa não agenda nem vê Avisos de Morador', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const r = await pedidoLongo(helena);
    assert.equal(r.status, 403);
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM agendamentos').get() as { n: number }).n, 0);
    assert.equal((await app.pedir('/morador/avisos', { cookie: helena })).local, '/aprovador/pendentes');
    assert.equal((await app.pedir('/morador/avisos/ler-todos', { cookie: helena, corpo: {} })).status, 403);
  });

  test('como Morador, a pessoa não decide pedidos, não cadastra Moradores nem dá o papel', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    const pedido = idDoPedido((await pedidoLongo(marina)).local);
    await trocar(helena, 'morador');

    assert.notEqual((await app.pedir(`/aprovador/pedidos/${pedido}/aprovar`, { cookie: helena, corpo: {} })).status, 303);
    assert.equal((app.db.prepare('SELECT estado FROM agendamentos WHERE id = ?').get(pedido) as { estado: string }).estado, 'pendente');
    assert.equal((await app.pedir('/aprovador/moradores', { cookie: helena })).local, '/morador/agenda');
    const cadastro = await app.pedir('/aprovador/moradores', { cookie: helena, corpo: { nome: 'Novo', email: 'novo@exemplo.com', apartamento: '9' } });
    assert.equal(cadastro.status, 403);
    assert.equal(app.db.prepare("SELECT 1 FROM pessoas WHERE email = 'novo@exemplo.com'").get(), undefined);
    const papel = await app.pedir(`/aprovador/moradores/${idDe('teodoro@exemplo.com')}/papel/dar`, { cookie: helena, corpo: {} });
    assert.equal(papel.status, 403);
    assert.equal((app.db.prepare("SELECT aprovador FROM pessoas WHERE email = 'teodoro@exemplo.com'").get() as { aprovador: number }).aprovador, 0);
  });

  test('o papel não vem de um campo de formulário nem de um parâmetro na URL', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const r = await app.pedir('/morador/agendar?papel=morador', { cookie: helena, corpo: { papel: 'morador', dia: '2027-01-06', ini: '09:00', fim: '10:00' } });
    assert.equal(r.status, 403);
  });
});

describe('quem não tem o papel não o assume', () => {
  test('o Morador comum e o fiscal sem Apartamento levam 403, e nada muda para eles', async () => {
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    assert.equal((await trocar(marina, 'aprovador')).status, 403);
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: marina })).local, '/morador/agenda');

    const wagner = (await app.entrar('wagner@exemplo.com')).cookie;
    assert.equal((await trocar(wagner, 'morador')).status, 403);
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: wagner })).status, 200);
  });

  test('um valor que não é papel é recusado', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    for (const valor of ['', 'admin', 'APROVADOR', 'morador,aprovador']) {
      assert.equal((await trocar(helena, valor)).status, 403, valor);
    }
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: helena })).status, 200);
  });

  test('sem sessão vai para /entrar, e sem a origem do app é recusado', async () => {
    assert.equal((await app.pedir('/papel', { corpo: { papel: 'morador' } })).local, '/entrar');
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    assert.equal((await app.pedir('/papel', { cookie: helena, corpo: { papel: 'morador' }, origem: null })).status, 403);
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: helena })).status, 200);
  });

  test('perder o papel de Aprovador com ele ativo leva a pessoa ao papel de Morador, sem entrar de novo', async () => {
    promover('marina@exemplo.com');
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: marina })).status, 200);
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    assert.equal((await app.pedir(`/aprovador/moradores/${idDe('marina@exemplo.com')}/papel/tirar`, { cookie: helena, corpo: {} })).status, 303);

    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: marina })).local, '/morador/agenda');
    const agenda = await app.pedir('/morador/agenda', { cookie: marina });
    assert.equal(agenda.status, 200);
    assert.doesNotMatch(agenda.texto, SELETOR);
  });

  test('o papel guardado de uma pessoa que perdeu o Apartamento não vale', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    await trocar(helena, 'morador');
    app.db.prepare("UPDATE pessoas SET apartamento = NULL WHERE email = 'helena@exemplo.com'").run();
    assert.equal((await app.pedir('/morador/agenda', { cookie: helena })).local, '/aprovador/pendentes');
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: helena })).status, 200);
  });
});

describe('ponta a ponta: o Aprovador que mora no prédio pede, troca de papel e decide o próprio pedido', () => {
  test('o pedido longo vira aprovado e a auditoria marca a autoaprovação', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    await trocar(helena, 'morador');
    const pedido = await pedidoLongo(helena);
    assert.equal(pedido.status, 303);
    const id = idDoPedido(pedido.local);
    assert.match(pedido.local ?? '', /feito=pendente/);

    await trocar(helena, 'aprovador');
    const fila = await app.pedir('/aprovador/pendentes', { cookie: helena });
    assert.match(fila.texto, new RegExp(`/aprovador/pedidos/${id}`));
    const detalhe = await app.pedir(`/aprovador/pedidos/${id}`, { cookie: helena });
    assert.equal(detalhe.status, 200);

    const r = await app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 303);
    const l = app.db.prepare('SELECT estado FROM agendamentos WHERE id = ?').get(id) as { estado: string };
    assert.equal(l.estado, 'aprovado');
    const a = app.db.prepare('SELECT tipo, autoaprovacao, p.email FROM auditoria JOIN pessoas p ON p.id = pessoa_id WHERE agendamento_id = ?').get(id) as { tipo: string; autoaprovacao: number; email: string };
    assert.deepEqual({ ...a }, { tipo: 'aprovacao', autoaprovacao: 1, email: 'helena@exemplo.com' });

    await trocar(helena, 'morador');
    const meus = await app.pedir('/morador/meus', { cookie: helena });
    assert.match(meus.texto, /Aprovado/);
  });
});

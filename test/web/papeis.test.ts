import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AGORA, iniciar } from './ajuda.ts';

type App = Awaited<ReturnType<typeof iniciar>>;
let app: App;
before(async () => { app = await iniciar(); });
after(() => { app.fechar(); });

const idDe = (email: string) => (app.db.prepare('SELECT id FROM pessoas WHERE email = ?').get(email) as { id: string }).id;
const ehAprovador = (email: string) => (app.db.prepare('SELECT aprovador FROM pessoas WHERE email = ?').get(email) as { aprovador: number }).aprovador === 1;
const auditoria = (email: string) => app.db.prepare(`SELECT a.concedido, a.em, por.email AS por FROM auditoria_papeis a JOIN pessoas alvo ON alvo.id = a.pessoa_id JOIN pessoas por ON por.id = a.por_id WHERE alvo.email = ? ORDER BY a.rowid`).all(email) as { concedido: number; em: number; por: string }[];
const dar = (cookie: string, alvo: string) => app.pedir(`/aprovador/moradores/${idDe(alvo)}/papel/dar`, { cookie, corpo: {} });
const tirar = (cookie: string, alvo: string) => app.pedir(`/aprovador/moradores/${idDe(alvo)}/papel/tirar`, { cookie, corpo: {} });

describe('a folha da pessoa mostra a ação certa para cada caso', () => {
  test('Morador: "Dar o papel de Aprovador"; outro Aprovador: "Tirar"; o próprio: desabilitado, com o motivo', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const moradora = await app.pedir(`/aprovador/moradores?pessoa=${idDe('marina@exemplo.com')}`, { cookie: helena });
    assert.match(moradora.texto, /Dar o papel de Aprovador passa esta pessoa a decidir pedidos\. Aprovadores não agendam a Quadra\./);
    assert.match(moradora.texto, new RegExp(`action="/aprovador/moradores/${idDe('marina@exemplo.com')}/papel/dar"`));
    assert.match(moradora.texto, />Dar o papel de Aprovador<\/button>/);

    const outro = await app.pedir(`/aprovador/moradores?pessoa=${idDe('wagner@exemplo.com')}`, { cookie: helena });
    assert.match(outro.texto, /Aprovador decide pedidos acima de três horas, cadastra Moradores e dá ou tira o papel de outras pessoas\./);
    assert.match(outro.texto, new RegExp(`action="/aprovador/moradores/${idDe('wagner@exemplo.com')}/papel/tirar"`));
    assert.match(outro.texto, />Tirar o papel de Aprovador<\/button>/);

    const eu = await app.pedir(`/aprovador/moradores?pessoa=${idDe('helena@exemplo.com')}`, { cookie: helena });
    assert.match(eu.texto, /<button[^>]*disabled[^>]*>Tirar o papel de Aprovador<\/button>/);
    assert.match(eu.texto, /Você não pode tirar o próprio papel\. Peça a outro Aprovador\./);
  });
});

describe('dar o papel', () => {
  test('Helena dá o papel a Marina: ela vira Aprovador na hora, a concessão fica na auditoria e Aprovador não agenda', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    assert.equal((await app.pedir('/morador/agenda', { cookie: marina })).status, 200);

    const r = await dar(helena, 'marina@exemplo.com');
    assert.equal(r.status, 303);
    assert.equal(r.local, '/aprovador/moradores?feito=papel-dado');
    assert.equal(ehAprovador('marina@exemplo.com'), true);
    assert.deepEqual(auditoria('marina@exemplo.com').map((a) => ({ ...a })), [{ concedido: 1, em: AGORA.getTime(), por: 'helena@exemplo.com' }]);
    assert.match((await app.pedir(r.local as string, { cookie: helena })).texto, /Papel de Aprovador concedido\./);

    // a sessão que Marina já tinha passa a valer como Aprovador, sem entrar de novo
    assert.equal((await app.pedir('/morador/agenda', { cookie: marina })).local, '/aprovador/pendentes');
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: marina })).status, 200);
    const agendar = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2026-12-30', ini: '10:00', fim: '11:00' } });
    assert.equal(agendar.status, 403);
    assert.match(agendar.texto, /Só um Morador pode agendar a Quadra\./);
  });

  test('dar o papel a quem já o tem não muda nada nem duplica a auditoria', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    assert.equal((await dar(helena, 'marina@exemplo.com')).status, 303);
    assert.equal((await dar(helena, 'helena@exemplo.com')).status, 303);
    assert.equal(auditoria('marina@exemplo.com').length, 1);
    assert.equal(auditoria('helena@exemplo.com').length, 0);
  });
});

describe('tirar o papel', () => {
  test('quem tem Apartamento volta a ser Morador e continua entrando no app', async () => {
    const wagner = (await app.entrar('wagner@exemplo.com')).cookie;
    const r = await tirar(wagner, 'marina@exemplo.com');
    assert.equal(r.status, 303);
    assert.equal(r.local, '/aprovador/moradores?feito=papel-tirado');
    assert.equal(ehAprovador('marina@exemplo.com'), false);
    assert.deepEqual(auditoria('marina@exemplo.com').map((a) => [a.concedido, a.por]), [[1, 'helena@exemplo.com'], [0, 'wagner@exemplo.com']]);
    assert.match((await app.pedir(r.local as string, { cookie: wagner })).texto, /Papel de Aprovador retirado\./);
    const login = await app.entrar('marina@exemplo.com');
    assert.equal(login.local, '/morador/agenda');
    assert.equal((await app.pedir('/morador/agenda', { cookie: login.cookie })).status, 200);
  });

  test('quem não tem Apartamento deixa de entrar no app, e a sessão que tinha acaba', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const wagner = (await app.entrar('wagner@exemplo.com')).cookie;
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: wagner })).status, 200);
    assert.equal((await tirar(helena, 'wagner@exemplo.com')).status, 303);

    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: wagner })).local, '/entrar', 'a sessão antiga não vale mais');
    assert.equal((await app.pedir('/', { cookie: wagner })).local, '/entrar');
    const login = await app.entrar('wagner@exemplo.com');
    assert.equal(login.status, 200);
    assert.match(login.texto, /Esta pessoa não tem acesso ao app no momento\./);
  });

  test('quem perdeu o papel não decide mais pedidos, mesmo com a sessão aberta', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    await dar(helena, 'wagner@exemplo.com');
    const wagner = (await app.entrar('wagner@exemplo.com')).cookie;
    const pedido = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2027-01-06', ini: '09:00', fim: '14:00', justificativa: 'Torneio' } });
    const id = /agendamentos\/([^?]+)/.exec(pedido.local ?? '')?.[1] as string;
    assert.equal((await tirar(helena, 'wagner@exemplo.com')).status, 303);
    const r = await app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: wagner, corpo: {} });
    assert.equal(r.local, '/entrar', 'sem papel nem Apartamento, a sessão acabou');
    assert.equal((app.db.prepare('SELECT estado FROM agendamentos WHERE id = ?').get(id) as { estado: string }).estado, 'pendente');
  });

  test('tirar o papel de quem não o tem não muda nada', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const antes = (app.db.prepare('SELECT COUNT(*) AS n FROM auditoria_papeis').get() as { n: number }).n;
    assert.equal((await tirar(helena, 'teodoro@exemplo.com')).status, 303);
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM auditoria_papeis').get() as { n: number }).n, antes);
  });
});

describe('ninguém tira o próprio papel', () => {
  test('Helena não tira o próprio, mesmo sendo a única Aprovadora: a recusa vem do servidor', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    app.db.prepare("UPDATE pessoas SET aprovador = 0 WHERE email = 'wagner@exemplo.com'").run();
    const r = await tirar(helena, 'helena@exemplo.com');
    assert.equal(r.status, 422);
    assert.match(r.texto, /Você não pode tirar o próprio papel\. Peça a outro Aprovador\./);
    assert.equal(ehAprovador('helena@exemplo.com'), true);
    assert.equal(auditoria('helena@exemplo.com').length, 0);
    assert.equal((await app.pedir('/aprovador/pendentes', { cookie: helena })).status, 200);
  });
});

describe('só o Aprovador mexe nos papéis, e o servidor recusa o resto', () => {
  test('o Morador não dá nem tira o papel, e nada muda', async () => {
    const teodoro = (await app.entrar('teodoro@exemplo.com')).cookie;
    const antes = (app.db.prepare('SELECT COUNT(*) AS n FROM auditoria_papeis').get() as { n: number }).n;
    const d = await dar(teodoro, 'teodoro@exemplo.com');
    assert.equal(d.status, 403);
    assert.match(d.texto, /Só um Aprovador pode dar ou tirar o papel de Aprovador\./);
    assert.equal(ehAprovador('teodoro@exemplo.com'), false);
    const t = await tirar(teodoro, 'helena@exemplo.com');
    assert.equal(t.status, 403);
    assert.equal(ehAprovador('helena@exemplo.com'), true);
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM auditoria_papeis').get() as { n: number }).n, antes);
  });

  test('sem sessão vai para /entrar, sem a origem do app é recusado, e pessoa que não existe dá 404', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const alvo = idDe('teodoro@exemplo.com');
    assert.equal((await app.pedir(`/aprovador/moradores/${alvo}/papel/dar`, { corpo: {} })).local, '/entrar');
    assert.equal((await app.pedir(`/aprovador/moradores/${alvo}/papel/dar`, { cookie: helena, corpo: {}, origem: null })).status, 403);
    assert.equal(ehAprovador('teodoro@exemplo.com'), false);
    const r = await app.pedir('/aprovador/moradores/nao-existe/papel/dar', { cookie: helena, corpo: {} });
    assert.equal(r.status, 404);
    assert.match(r.texto, /Não encontramos essa pessoa\./);
  });

  test('o papel não vem de um campo do formulário', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const r = await app.pedir(`/aprovador/moradores/${idDe('beatriz@exemplo.com')}/papel/tirar`, { cookie: helena, corpo: { aprovador: '1', valor: 'sim' } });
    assert.equal(r.status, 303);
    assert.equal(ehAprovador('beatriz@exemplo.com'), false);
  });
});

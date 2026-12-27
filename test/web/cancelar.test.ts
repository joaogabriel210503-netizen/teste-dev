import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AGORA, iniciar, semear } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
let marina: string;
const id: Record<string, string> = {};

before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
  id.futuro = semear(app.db, { email: 'marina@exemplo.com', inicio: '2026-12-29T20:00:00-03:00', fim: '2026-12-29T21:00:00-03:00' });
  id.tarde = semear(app.db, { email: 'marina@exemplo.com', inicio: '2026-12-28T10:30:00-03:00', fim: '2026-12-28T11:30:00-03:00' });
  id.borda = semear(app.db, { email: 'beatriz@exemplo.com', inicio: '2026-12-28T11:00:00-03:00', fim: '2026-12-28T12:00:00-03:00' });
  id.aconteceu = semear(app.db, { email: 'rafael@exemplo.com', inicio: '2026-12-28T08:00:00-03:00', fim: '2026-12-28T08:30:00-03:00' });
  id.teodoro = semear(app.db, { email: 'teodoro@exemplo.com', inicio: '2026-12-31T18:00:00-03:00', fim: '2026-12-31T19:00:00-03:00' });
});
after(() => { app.fechar(); });

const estado = (qual: string) => (app.db.prepare('SELECT estado FROM agendamentos WHERE id = ?').get(id[qual] as string) as { estado: string }).estado;
const cancelar = (qual: string, cookie = marina) => app.pedir(`/morador/agendamentos/${id[qual]}/cancelar`, { cookie, corpo: {} });
const MENSAGEM_DONO = 'Só o Morador responsável pode cancelar este Agendamento.';

describe('roteiro "Cancelar libera o horário"', () => {
  test('Marina cancela o Agendamento de 29/12 às 20:00 e o Bloco volta a ficar livre', async () => {
    const detalhe = await app.pedir(`/morador/agendamentos/${id.futuro}`, { cookie: marina });
    assert.match(detalhe.texto, new RegExp(`href="/morador/agendamentos/${id.futuro}\\?cancelar=1"[^>]*>[^<]*(<svg.*?</svg>)?Cancelar Agendamento`, 's'));

    const confirmacao = await app.pedir(`/morador/agendamentos/${id.futuro}?cancelar=1`, { cookie: marina });
    assert.match(confirmacao.texto, /Cancelar este Agendamento\?/);
    assert.match(confirmacao.texto, /Os Blocos e o Limite diário do dia são liberados na hora/);
    assert.ok(confirmacao.texto.includes(`action="/morador/agendamentos/${id.futuro}/cancelar"`));

    const feito = await cancelar('futuro');
    assert.equal(feito.status, 303);
    assert.equal(feito.local, `/morador/agendamentos/${id.futuro}?feito=cancelado`);
    assert.equal(estado('futuro'), 'cancelado');

    const depois = await app.pedir(feito.local as string, { cookie: marina });
    assert.match(depois.texto, /Cancelado/);
    assert.match(depois.texto, /Agendamento cancelado\. A Quadra está livre de novo nesse horário\./);
    assert.match(depois.texto, /Por Marina Duarte em 28\/12 às 09:00\. Os Blocos e o Limite diário foram liberados\./);
    assert.ok(!depois.texto.includes('Cancelar Agendamento</'), 'o botão some depois de cancelar');

    const agenda = await app.pedir('/morador/agenda?dia=2026-12-29', { cookie: marina });
    assert.ok(!agenda.texto.includes('Seu Agendamento'));
    assert.equal(agenda.texto.match(/mo-txt">Livre</g)?.length, 28);
  });

  test('e o Apartamento pode agendar de novo no mesmo dia', async () => {
    const r = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2026-12-29', ini: '20:00', fim: '21:00' } });
    assert.equal(r.status, 303);
  });

  test('um segundo cancelamento do mesmo Agendamento é recusado e não duplica a auditoria', async () => {
    const r = await cancelar('futuro');
    assert.equal(r.status, 422);
    assert.match(r.texto, /Este Agendamento já não está ativo\./);
    const n = (app.db.prepare("SELECT COUNT(*) AS n FROM auditoria WHERE agendamento_id = ?").get(id.futuro as string) as { n: number }).n;
    assert.equal(n, 1);
  });

  test('a auditoria guarda quem cancelou, quando e a observação (vazia)', async () => {
    const l = app.db.prepare("SELECT a.tipo, a.em, a.observacao, p.email FROM auditoria a JOIN pessoas p ON p.id = a.pessoa_id WHERE a.agendamento_id = ?").get(id.futuro as string) as { tipo: string; em: number; observacao: string; email: string };
    assert.deepEqual({ ...l }, { tipo: 'cancelamento', em: AGORA.getTime(), observacao: '', email: 'marina@exemplo.com' });
  });
});

describe('cenário cancelamento-tarde', () => {
  test('com 1h30 para o início, o botão fica desabilitado e a explicação aparece', async () => {
    const { texto } = await app.pedir(`/morador/agendamentos/${id.tarde}`, { cookie: marina });
    assert.match(texto, /Faltam menos de 2h para o início, então o Agendamento segue valendo\./);
    assert.match(texto, /<button[^>]*disabled[^>]*>[^]*?Cancelar Agendamento/);
  });

  test('chamando a rota direto, o servidor recusa pelo mesmo motivo e nada muda', async () => {
    const r = await cancelar('tarde');
    assert.equal(r.status, 422);
    assert.match(r.texto, /Faltam menos de 2h para o início/);
    assert.equal(estado('tarde'), 'confirmado');
  });

  test('com exatamente 2h para o início ainda dá para cancelar', async () => {
    const { cookie } = await app.entrar('beatriz@exemplo.com');
    assert.equal((await cancelar('borda', cookie)).status, 303);
    assert.equal(estado('borda'), 'cancelado');
  });

  test('o que já aconteceu não se cancela', async () => {
    const { cookie } = await app.entrar('rafael@exemplo.com');
    const r = await cancelar('aconteceu', cookie);
    assert.equal(r.status, 422);
    assert.match(r.texto, /Este Agendamento já aconteceu\./);
  });
});

describe('quem pode cancelar é decidido no servidor', () => {
  test('outro Morador do mesmo Apartamento não cancela', async () => {
    const { cookie } = await app.entrar('rafael@exemplo.com');
    const r = await cancelar('tarde', cookie);
    assert.equal(r.status, 403);
    assert.ok(r.texto.includes(MENSAGEM_DONO));
    assert.equal(estado('tarde'), 'confirmado');
  });

  test('o detalhe mostra a quem é do Apartamento, mas de outro Morador, quem pode cancelar', async () => {
    const { cookie } = await app.entrar('rafael@exemplo.com');
    const { texto } = await app.pedir(`/morador/agendamentos/${id.tarde}`, { cookie });
    assert.match(texto, /Só Marina, responsável, pode cancelar\./);
    assert.ok(!/<button[^>]*>[^<]*Cancelar/.test(texto));
  });

  test('outro Apartamento e um identificador que não existe recebem a mesma recusa', async () => {
    const { cookie } = await app.entrar('beatriz@exemplo.com');
    const outro = await cancelar('teodoro', cookie);
    const inexistente = await app.pedir('/morador/agendamentos/nao-existe/cancelar', { cookie, corpo: {} });
    assert.equal(outro.status, 403);
    assert.equal(inexistente.status, 403);
    assert.equal(outro.texto, inexistente.texto);
    assert.equal(estado('teodoro'), 'confirmado');
  });

  test('Aprovador não cancela, sem sessão vai para /entrar e sem a origem do app é recusado', async () => {
    const { cookie } = await app.entrar('helena@exemplo.com');
    assert.equal((await cancelar('tarde', cookie)).status, 403);
    assert.equal((await app.pedir(`/morador/agendamentos/${id.tarde}/cancelar`, { corpo: {} })).local, '/entrar');
    const semOrigem = await app.pedir(`/morador/agendamentos/${id.tarde}/cancelar`, { cookie: marina, corpo: {}, origem: null });
    assert.equal(semOrigem.status, 403);
    assert.equal(estado('tarde'), 'confirmado');
  });

  test('cancelar não é possível por GET', async () => {
    const r = await app.pedir(`/morador/agendamentos/${id.tarde}/cancelar`, { cookie: marina });
    assert.notEqual(r.status, 200);
    assert.equal(estado('tarde'), 'confirmado');
  });
});

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, semear } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
let marina: string;
let idTeodoro: string;
let idRafael: string;
let idMarina: string;

before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
  idTeodoro = semear(app.db, { email: 'teodoro@exemplo.com', inicio: '2026-12-31T18:00:00-03:00', fim: '2026-12-31T19:30:00-03:00' });
  idRafael = semear(app.db, { email: 'rafael@exemplo.com', inicio: '2026-12-31T10:00:00-03:00', fim: '2026-12-31T11:00:00-03:00' });
  idMarina = semear(app.db, { email: 'marina@exemplo.com', inicio: '2026-12-31T14:00:00-03:00', fim: '2026-12-31T15:00:00-03:00' });
  semear(app.db, { email: 'teodoro@exemplo.com', inicio: '2027-01-02T09:00:00-03:00', fim: '2027-01-02T10:00:00-03:00', estado: 'pendente' });
  semear(app.db, { email: 'teodoro@exemplo.com', inicio: '2026-12-29T08:00:00-03:00', fim: '2026-12-29T22:00:00-03:00' });
});
after(() => { app.fechar(); });

const total = () => (app.db.prepare('SELECT COUNT(*) AS n FROM agendamentos').get() as { n: number }).n;

describe('sobreposição', () => {
  test('o app recusa um pedido que se sobrepõe a outro Agendamento e não grava nada', async () => {
    const n = total();
    const r = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2026-12-31', ini: '19:00', fim: '20:00' } });
    assert.equal(r.status, 422);
    assert.match(r.texto, /Esse horário se sobrepõe a outro Agendamento, das 18:00 às 19:30\. Escolha Blocos livres\./);
    assert.match(r.texto, /name="ini"[^>]*value="19:00"/);
    assert.equal(total(), n);
  });

  test('Agendamentos encostados não colidem', async () => {
    // Beatriz (Apto 202) não tem nada nesse dia, então só a sobreposição está em jogo.
    const { cookie } = await app.entrar('beatriz@exemplo.com');
    const r = await app.pedir('/morador/agendar', { cookie, corpo: { dia: '2026-12-31', ini: '19:30', fim: '20:30' } });
    assert.equal(r.status, 303);
  });
});

describe('agenda: o que cada um enxerga', () => {
  test('Blocos de outro Apartamento aparecem só como Ocupado, sem nome, Apartamento, e-mail nem identificador', async () => {
    const { texto } = await app.pedir('/morador/agenda?dia=2026-12-31', { cookie: marina });
    assert.match(texto, /<strong>Ocupado<\/strong> <small>18:00–19:30/);
    // 2 Blocos de continuação do Teodoro (18:30 e 19:00) e 1 da Beatriz (20:00, criada no teste anterior).
    assert.equal(texto.match(/Ocupado · continua/g)?.length, 3);
    for (const proibido of ['Teodoro', 'Salles', 'teodoro@', 'Apto 103', '103', idTeodoro]) {
      assert.ok(!texto.includes(proibido), `a resposta não pode conter "${proibido}"`);
    }
  });

  test('os do próprio Morador aparecem como "Seu Agendamento" e abrem o detalhe', async () => {
    const { texto } = await app.pedir('/morador/agenda?dia=2026-12-31', { cookie: marina });
    assert.match(texto, /<strong>Seu Agendamento<\/strong> <small>14:00–15:00/);
    assert.ok(texto.includes(`href="/morador/agendamentos/${idMarina}"`));
  });

  test('o nome de quem agendou aparece só dentro do próprio Apartamento', async () => {
    const { texto } = await app.pedir('/morador/agenda?dia=2026-12-31', { cookie: marina });
    assert.match(texto, /<strong>Seu Apartamento · Rafael<\/strong> <small>10:00–11:00/);
    assert.ok(texto.includes(`href="/morador/agendamentos/${idRafael}"`));
    const deFora = await app.entrar('teodoro@exemplo.com');
    const visto = await app.pedir('/morador/agenda?dia=2026-12-31', { cookie: deFora.cookie });
    assert.ok(!visto.texto.includes('Rafael') && !visto.texto.includes('Marina'));
  });

  test('um pedido pendente de outro Apartamento aparece como "Pendente de Aprovação"', async () => {
    const { texto } = await app.pedir('/morador/agenda?dia=2027-01-02', { cookie: marina });
    assert.match(texto, /<strong>Pendente de Aprovação<\/strong> <small>09:00–10:00/);
    assert.ok(!texto.includes('Teodoro'));
  });

  test('a legenda mostra Livre, Confirmado e Pendente de Aprovação', async () => {
    const { texto } = await app.pedir('/morador/agenda', { cookie: marina });
    assert.match(texto, /aria-label="Legenda"[^]*Livre[^]*Confirmado[^]*Pendente de Aprovação/);
  });

  test('cenário dia-lotado: terça 29/12 sem nenhum Bloco livre', async () => {
    const { texto } = await app.pedir('/morador/agenda?dia=2026-12-29', { cookie: marina });
    assert.match(texto, /Nenhum Bloco livre neste dia/);
    assert.match(texto, /Este dia está <strong>lotado<\/strong>\. Tente outro dia da semana acima\./);
    assert.equal(texto.match(/Ocupado/g)?.length, 28);
  });
});

describe('o detalhe de um Agendamento só abre dentro do Apartamento', () => {
  test('o servidor recusa o de outro Apartamento, e um identificador que não existe também', async () => {
    const outro = await app.pedir(`/morador/agendamentos/${idTeodoro}`, { cookie: marina });
    const inexistente = await app.pedir('/morador/agendamentos/nao-existe', { cookie: marina });
    assert.equal(outro.status, 403);
    assert.equal(inexistente.status, 403);
    assert.equal(outro.texto, inexistente.texto, 'não revela se o Agendamento existe');
  });

  test('o próprio e o do Apartamento abrem', async () => {
    assert.equal((await app.pedir(`/morador/agendamentos/${idMarina}`, { cookie: marina })).status, 200);
    assert.equal((await app.pedir(`/morador/agendamentos/${idRafael}`, { cookie: marina })).status, 200);
  });

  test('sem sessão, vai para /entrar', async () => {
    assert.equal((await app.pedir(`/morador/agendamentos/${idMarina}`)).local, '/entrar');
  });
});

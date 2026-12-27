import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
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

const em = (texto: string) => { app.relogio.agora = new Date(`${texto}:00-03:00`); };
const idDe = (local: string | null) => /agendamentos\/([^?]+)/.exec(local ?? '')?.[1] as string;

describe('sem nada decidido', () => {
  test('mostra o estado vazio', async () => {
    const { status, texto } = await app.pedir('/aprovador/decisoes', { cookie: helena });
    assert.equal(status, 200);
    assert.match(texto, /Nenhuma decisão ainda/);
    assert.match(texto, /Aprovações, recusas e Cancelamentos ficam registrados aqui\./);
  });
});

describe('quem pode ver', () => {
  test('o Morador não abre a tela, e sem sessão vai para /entrar', async () => {
    assert.equal((await app.pedir('/aprovador/decisoes', { cookie: marina })).local, '/morador/agenda');
    assert.equal((await app.pedir('/aprovador/decisoes')).local, '/entrar');
  });
});

describe('o rastro de aprovação, recusa, cancelamento e autoaprovação', () => {
  let aprovado: string;
  let recusado: string;
  let cancelado: string;
  let proprio: string;

  before(async () => {
    em('2026-12-28T09:00');
    aprovado = idDe((await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2027-01-06', ini: '09:00', fim: '14:00', justificativa: 'Torneio' } })).local);
    recusado = semear(app.db, { email: 'teodoro@exemplo.com', inicio: '2027-01-20T09:00:00-03:00', fim: '2027-01-20T14:00:00-03:00', estado: 'pendente', justificativa: 'Festa', prazo: '2027-01-19T09:00:00-03:00' });
    proprio = semear(app.db, { email: 'helena@exemplo.com', inicio: '2027-02-10T09:00:00-03:00', fim: '2027-02-10T14:00:00-03:00', estado: 'pendente', justificativa: 'Reunião do condomínio', prazo: '2027-02-09T09:00:00-03:00' });

    assert.equal((await app.pedir(`/aprovador/pedidos/${aprovado}/aprovar`, { cookie: helena, corpo: {} })).status, 303);
    em('2026-12-28T10:00');
    assert.equal((await app.pedir(`/aprovador/pedidos/${recusado}/recusar`, { cookie: helena, corpo: { obs: 'Nesse dia a Quadra estará em <b>manutenção</b>.' } })).status, 303);
    em('2026-12-28T11:00');
    assert.equal((await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2027-01-15', ini: '18:00', fim: '19:00' } })).status, 303);
    cancelado = (app.db.prepare("SELECT id FROM agendamentos WHERE estado = 'confirmado' AND inicio = ?").get(new Date('2027-01-15T18:00:00-03:00').getTime()) as { id: string }).id;
    assert.equal((await app.pedir(`/morador/agendamentos/${cancelado}/cancelar`, { cookie: marina, corpo: {} })).status, 303);
    em('2026-12-28T12:00');
    assert.equal((await app.pedir(`/aprovador/pedidos/${proprio}/aprovar`, { cookie: helena, corpo: {} })).status, 303);
    em('2026-12-28T13:00');
  });

  test('lista os quatro registros, do mais recente para o mais antigo', async () => {
    const { status, texto } = await app.pedir('/aprovador/decisoes', { cookie: helena });
    assert.equal(status, 200);
    const posicoes = ['12:00', '11:00', '10:00', '09:00'].map((h) => texto.indexOf(`28/12 às ${h}`));
    assert.ok(posicoes.every((p) => p > 0), 'os quatro horários aparecem');
    assert.deepEqual([...posicoes].sort((a, b) => a - b), posicoes, 'do mais recente ao mais antigo');
  });

  test('cada registro diz quem fez, o quê, qual pedido e de quem', async () => {
    const { texto } = await app.pedir('/aprovador/decisoes', { cookie: helena });
    assert.match(texto, /<strong>Helena Cardoso<\/strong> aprovou qua 06\/01 · 09:00–14:00 · Marina, Apto 304/);
    assert.match(texto, /<strong>Helena Cardoso<\/strong> recusou qua 20\/01 · 09:00–14:00 · Teodoro, Apto 103/);
    assert.match(texto, /<strong>Marina Duarte<\/strong> cancelou sex 15\/01 · 18:00–19:00 · Marina, Apto 304/);
    assert.match(texto, /<strong>Helena Cardoso<\/strong> aprovou qua 10\/02 · 09:00–14:00 · Helena, Apto 601/);
  });

  test('mostra o selo de cada tipo e a observação da recusa, sem virar HTML', async () => {
    const { texto } = await app.pedir('/aprovador/decisoes', { cookie: helena });
    assert.equal((texto.match(/selo selo-verde">Aprovado</g) ?? []).length, 2);
    assert.equal((texto.match(/selo selo-perigo">Recusado</g) ?? []).length, 1);
    assert.equal((texto.match(/selo selo-cinza">Cancelado</g) ?? []).length, 1);
    assert.match(texto, /<blockquote class="mo-citacao">Nesse dia a Quadra estará em &lt;b&gt;manutenção&lt;\/b&gt;\.<\/blockquote>/);
    assert.ok(!texto.includes('<b>manutenção'));
  });

  test('só a autoaprovação leva a marca', async () => {
    const { texto } = await app.pedir('/aprovador/decisoes', { cookie: helena });
    assert.equal((texto.match(/Autoaprovação/g) ?? []).length, 1);
    assert.match(texto, /Autoaprovação[^]*Helena, Apto 601/);
  });

  test('aprovação e recusa levam ao pedido; Cancelamento não é um link', async () => {
    const { texto } = await app.pedir('/aprovador/decisoes', { cookie: helena });
    for (const id of [aprovado, recusado, proprio]) assert.ok(texto.includes(`<a class="ap-registro" href="/aprovador/pedidos/${id}">`), id);
    assert.ok(!texto.includes(`/aprovador/pedidos/${cancelado}`));
    assert.match(texto, /<article class="ap-registro">/);
  });

  test('o menu do Aprovador tem Decisões e marca a aba ativa', async () => {
    const { texto } = await app.pedir('/aprovador/decisoes', { cookie: helena });
    assert.match(texto, /<a href="\/aprovador\/decisoes" class="ativo" aria-current="page">[^]*?<span>Decisões<\/span>/);
    assert.match(texto, /<a href="\/aprovador\/pendentes">[^]*?<span>Pendentes<\/span>/);
  });

  test('Wagner, Aprovador sem Apartamento, também vê o rastro', async () => {
    const { cookie } = await app.entrar('wagner@exemplo.com');
    const { status, texto } = await app.pedir('/aprovador/decisoes', { cookie });
    assert.equal(status, 200);
    assert.match(texto, /aprovou qua 06\/01/);
  });
});

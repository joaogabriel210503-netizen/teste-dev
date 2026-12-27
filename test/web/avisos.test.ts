import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rodarRotinas } from '../../src/rotinas.ts';
import { AGORA, iniciar, semear } from './ajuda.ts';

const PORTARIA = '5511987654321';
const instante = (texto: string) => new Date(`${texto}:00-03:00`);
const idDe = (local: string | null) => /agendamentos\/([^?]+)/.exec(local ?? '')?.[1] as string;
const referencia = (id: string) => id.slice(0, 8).toUpperCase();

type App = Awaited<ReturnType<typeof iniciar>>;
const avisosDe = (app: App, email: string) => app.db.prepare(
  `SELECT v.id, v.tipo, v.titulo, v.texto, v.lido, v.criado_em, v.agendamento_id FROM avisos v JOIN pessoas p ON p.id = v.pessoa_id WHERE p.email = ? ORDER BY v.criado_em, v.rowid`
).all(email) as { id: string; tipo: string; titulo: string; texto: string; lido: number; criado_em: number; agendamento_id: string }[];
const pedirLongo = (app: App, cookie: string, dia: string) =>
  app.pedir('/morador/agendar', { cookie, corpo: { dia, ini: '09:00', fim: '14:00', justificativa: 'Torneio de futsal do prédio.' } });

describe('lista de Avisos vazia', () => {
  let app: App;
  before(async () => { app = await iniciar({ portaria: PORTARIA }); });
  after(() => { app.fechar(); });

  test('mostra o estado vazio e "Tudo em dia"', async () => {
    const { cookie } = await app.entrar('marina@exemplo.com');
    const { status, texto } = await app.pedir('/morador/avisos', { cookie });
    assert.equal(status, 200);
    assert.match(texto, /Tudo em dia/);
    assert.match(texto, /Nenhum aviso por enquanto/);
    assert.match(texto, /Decisões, prazos e expirações dos seus pedidos aparecem aqui, dentro do app\./);
    assert.ok(!texto.includes('Marcar todos como lidos'));
  });

  test('o menu do Morador tem Avisos, sem contagem quando não há novos', async () => {
    const { cookie } = await app.entrar('marina@exemplo.com');
    const { texto } = await app.pedir('/morador/avisos', { cookie });
    assert.match(texto, /<a href="\/morador\/avisos" class="ativo" aria-current="page">[^]*?<span>Avisos<\/span><\/a>/);
  });

  test('o Aprovador não abre a tela do Morador, e sem sessão vai para /entrar', async () => {
    const { cookie } = await app.entrar('helena@exemplo.com');
    assert.equal((await app.pedir('/morador/avisos', { cookie })).local, '/aprovador/pendentes');
    assert.equal((await app.pedir('/morador/avisos')).local, '/entrar');
  });
});

describe('roteiros pedido-longo-aprovado e recusa-exige-observacao: o Morador recebe os avisos', () => {
  let app: App;
  let marina: string;
  let helena: string;
  before(async () => {
    app = await iniciar({ portaria: PORTARIA });
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    helena = (await app.entrar('helena@exemplo.com')).cookie;
  });
  after(() => { app.fechar(); });

  test('a aprovação chega como aviso novo, com contagem no menu, e abrir o Agendamento marca como lido', async () => {
    const id = idDe((await pedirLongo(app, marina, '2027-01-06')).local);
    await app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: helena, corpo: {} });

    const { texto } = await app.pedir('/morador/avisos', { cookie: marina });
    assert.match(texto, /1 aviso novo/);
    assert.match(texto, /<article class="mo-aviso novo tipo-aprovado">/);
    assert.match(texto, /<strong>Pedido aprovado<\/strong>/);
    assert.match(texto, /selo selo-destaque">Novo</);
    assert.match(texto, /Seu pedido de 06\/01 às 09:00 foi aprovado por Helena Cardoso\./);
    assert.match(texto, /28\/12 às 09:00/);
    assert.match(texto, /<span>Avisos<\/span><b class="num">1<\/b>/);

    const agenda = await app.pedir('/morador/agenda', { cookie: marina });
    assert.match(agenda.texto, /<span>Avisos<\/span><b class="num">1<\/b>/, 'a contagem aparece em todas as telas do Morador');

    const aviso = avisosDe(app, 'marina@exemplo.com')[0];
    assert.ok(aviso);
    assert.ok(texto.includes(`action="/morador/avisos/${aviso.id}/abrir"`));
    const abrir = await app.pedir(`/morador/avisos/${aviso.id}/abrir`, { cookie: marina, corpo: {} });
    assert.equal(abrir.status, 303);
    assert.equal(abrir.local, `/morador/agendamentos/${id}`);
    assert.equal(avisosDe(app, 'marina@exemplo.com')[0]?.lido, 1);

    const depois = await app.pedir('/morador/avisos', { cookie: marina });
    assert.match(depois.texto, /Tudo em dia/);
    assert.match(depois.texto, /<article class="mo-aviso tipo-aprovado">/);
    assert.ok(!/<span>Avisos<\/span><b/.test(depois.texto), 'sem contagem quando tudo foi lido');
  });

  test('a recusa chega como aviso, mais recente primeiro, e "Marcar todos como lidos" limpa a contagem', async () => {
    const id = idDe((await pedirLongo(app, marina, '2027-01-13')).local);
    app.relogio.agora = instante('2026-12-28T10:00');
    await app.pedir(`/aprovador/pedidos/${id}/recusar`, { cookie: helena, corpo: { obs: 'Nesse dia a Quadra estará em manutenção.' } });
    const { texto } = await app.pedir('/morador/avisos', { cookie: marina });
    assert.match(texto, /1 aviso novo/);
    assert.match(texto, /<strong>Pedido recusado<\/strong>/);
    assert.match(texto, /foi recusado por Helena Cardoso\. Veja a observação\./);
    assert.ok(texto.indexOf('Pedido recusado') < texto.indexOf('Pedido aprovado'), 'o mais recente vem primeiro');
    assert.match(texto, /<form method="post" action="\/morador\/avisos\/ler-todos"><button[^>]*>Marcar todos como lidos<\/button><\/form>/);

    const r = await app.pedir('/morador/avisos/ler-todos', { cookie: marina, corpo: {} });
    assert.equal(r.status, 303);
    assert.equal(r.local, '/morador/avisos');
    assert.ok(avisosDe(app, 'marina@exemplo.com').every((a) => a.lido === 1));
    assert.match((await app.pedir('/morador/avisos', { cookie: marina })).texto, /Tudo em dia/);
  });
});

describe('um Morador só vê os avisos dele', () => {
  let app: App;
  before(async () => { app = await iniciar({ portaria: PORTARIA }); });
  after(() => { app.fechar(); });

  test('não lista, não abre e não marca o aviso de outra pessoa; id inexistente recebe a mesma resposta', async () => {
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    const teodoro = (await app.entrar('teodoro@exemplo.com')).cookie;
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const id = idDe((await pedirLongo(app, marina, '2027-01-06')).local);
    await app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: helena, corpo: {} });
    const aviso = avisosDe(app, 'marina@exemplo.com')[0];
    assert.ok(aviso);

    assert.match((await app.pedir('/morador/avisos', { cookie: teodoro })).texto, /Nenhum aviso por enquanto/);
    const alheio = await app.pedir(`/morador/avisos/${aviso.id}/abrir`, { cookie: teodoro, corpo: {} });
    const inexistente = await app.pedir('/morador/avisos/nao-existe/abrir', { cookie: teodoro, corpo: {} });
    assert.equal(alheio.status, 403);
    assert.equal(inexistente.status, 403);
    assert.equal(alheio.texto, inexistente.texto);
    assert.equal(avisosDe(app, 'marina@exemplo.com')[0]?.lido, 0, 'o aviso de Marina continua não lido');

    await app.pedir('/morador/avisos/ler-todos', { cookie: teodoro, corpo: {} });
    assert.equal(avisosDe(app, 'marina@exemplo.com')[0]?.lido, 0, 'ler todos de Teodoro não mexe nos de Marina');
    assert.equal((await app.pedir(`/morador/avisos/${aviso.id}/abrir`, { cookie: marina, corpo: {}, origem: null })).status, 403, 'sem a origem do app, recusa');
  });
});

describe('roteiro pedido-expira e cenário pedido-vence-em-1h: o aviso de 1h', () => {
  let app: App;
  let marina: string;
  let id: string;
  before(async () => {
    app = await iniciar({ portaria: PORTARIA });
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    id = idDe((await pedirLongo(app, marina, '2027-01-06')).local); // prazo: 05/01 às 09:00
  });
  after(() => { app.fechar(); });

  test('um segundo antes de prazo − 60 min não há aviso; no instante exato, aparece, uma vez só', () => {
    assert.deepEqual(rodarRotinas(app.db, new Date(instante('2027-01-05T08:00').getTime() - 1000), app.config), { expirados: 0, avisados: 0 });
    assert.equal(avisosDe(app, 'marina@exemplo.com').length, 0);

    assert.deepEqual(rodarRotinas(app.db, instante('2027-01-05T08:00'), app.config), { expirados: 0, avisados: 1 });
    assert.deepEqual(rodarRotinas(app.db, instante('2027-01-05T08:30'), app.config), { expirados: 0, avisados: 0 });
    const avisos = avisosDe(app, 'marina@exemplo.com');
    assert.equal(avisos.length, 1);
    assert.deepEqual({ tipo: avisos[0]?.tipo, titulo: avisos[0]?.titulo, lido: avisos[0]?.lido, criado_em: avisos[0]?.criado_em }, {
      tipo: 'prazo-1h', titulo: 'Seu pedido vence em 1 hora', lido: 0, criado_em: instante('2027-01-05T08:00').getTime()
    });
    assert.equal(avisos[0]?.texto, 'O pedido de 06/01 às 09:00 ainda está sem decisão e vence às 09:00 de 05/01. Sem decisão até lá, ele é negado. Fale com a Portaria para cobrar.');
  });

  test('o aviso de 1h traz "Falar com a Portaria", que abre a folha com a mensagem pronta e o link do WhatsApp', async () => {
    app.relogio.agora = instante('2027-01-05T08:10');
    marina = (await app.entrar('marina@exemplo.com')).cookie; // a sessão dura 7 dias: entra de novo com o relógio andado
    const lista = await app.pedir('/morador/avisos', { cookie: marina });
    assert.match(lista.texto, /<article class="mo-aviso novo tipo-prazo-1h">/);
    assert.ok(lista.texto.includes(`href="/morador/avisos?portaria=${id}"`));
    assert.match(lista.texto, /Falar com a Portaria/);
    assert.ok(!lista.texto.includes('wa.me'), 'o link só aparece na folha');

    const folha = await app.pedir(`/morador/avisos?portaria=${id}`, { cookie: marina });
    const mensagem = `Olá, sou Marina Duarte (Apto 304). Meu pedido ${referencia(id)} para 06/01 às 09:00 ainda está sem decisão. Podem me ajudar?`;
    assert.match(folha.texto, /\+55 \(11\) 98765-4321/);
    assert.ok(folha.texto.includes(mensagem));
    assert.ok(folha.texto.includes(`href="https://wa.me/${PORTARIA}?text=${encodeURIComponent(mensagem)}" target="_blank" rel="noopener noreferrer"`));
    assert.match(folha.texto, /Abrir WhatsApp/);
  });

  test('a folha da Portaria só abre para o Morador responsável e para pedido ainda pendente', async () => {
    const rafael = (await app.entrar('rafael@exemplo.com')).cookie; // mesmo Apartamento, mas não é o responsável
    const teodoro = (await app.entrar('teodoro@exemplo.com')).cookie;
    for (const cookie of [rafael, teodoro]) {
      assert.ok(!(await app.pedir(`/morador/avisos?portaria=${id}`, { cookie })).texto.includes('wa.me'));
    }
    assert.ok(!(await app.pedir('/morador/avisos?portaria=nao-existe', { cookie: marina })).texto.includes('wa.me'));
    app.db.prepare("UPDATE agendamentos SET estado = 'aprovado' WHERE id = ?").run(id);
    const decidido = await app.pedir(`/morador/avisos?portaria=${id}`, { cookie: marina });
    assert.ok(!decidido.texto.includes('wa.me'), 'pedido já decidido não chama a Portaria');
    assert.ok(!decidido.texto.includes(`portaria=${id}"`), 'e o botão some');
    app.db.prepare("UPDATE agendamentos SET estado = 'pendente' WHERE id = ?").run(id);
  });

  test('no prazo o pedido expira e o aviso de expiração chega, sem repetir o de 1h', async () => {
    assert.deepEqual(rodarRotinas(app.db, instante('2027-01-05T09:00'), app.config), { expirados: 1, avisados: 0 });
    const tipos = avisosDe(app, 'marina@exemplo.com').map((a) => a.tipo);
    assert.deepEqual(tipos, ['prazo-1h', 'expirado']);
    app.relogio.agora = instante('2027-01-05T09:30');
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    const { texto } = await app.pedir('/morador/avisos', { cookie: marina });
    assert.match(texto, /<strong>Pedido expirou sem decisão<\/strong>/);
    assert.match(texto, /não foi decidido a tempo e foi negado\./);
    assert.ok(!texto.includes('wa.me') && !texto.includes('?portaria='), 'depois de expirado não há mais o que cobrar');
    assert.equal(avisosDe(app, 'marina@exemplo.com').length, 2);
  });
});

describe('quando o aviso de 1h não aparece', () => {
  let app: App;
  before(async () => { app = await iniciar({ portaria: PORTARIA }); });
  after(() => { app.fechar(); });
  const prazoPerto = '2027-01-05T09:00:00-03:00';

  test('pedido já decidido, cancelado, expirado ou confirmado não gera aviso de 1h', () => {
    const base = { inicio: '2027-01-06T09:00:00-03:00', fim: '2027-01-06T14:00:00-03:00', justificativa: 'x', prazo: prazoPerto };
    for (const estado of ['aprovado', 'recusado', 'cancelado', 'expirado', 'confirmado']) semear(app.db, { ...base, email: 'teodoro@exemplo.com', estado });
    assert.deepEqual(rodarRotinas(app.db, instante('2027-01-05T08:30'), app.config), { expirados: 0, avisados: 0 });
    assert.equal(avisosDe(app, 'teodoro@exemplo.com').length, 0);
  });

  test('servidor parado até depois do prazo: o pedido expira e não ganha um aviso de 1h atrasado', () => {
    const id = semear(app.db, { email: 'beatriz@exemplo.com', inicio: '2027-02-04T09:00:00-03:00', fim: '2027-02-04T14:00:00-03:00', estado: 'pendente', justificativa: 'x', prazo: '2027-02-03T09:00:00-03:00' });
    assert.deepEqual(rodarRotinas(app.db, instante('2027-02-03T12:00'), app.config), { expirados: 1, avisados: 0 });
    assert.deepEqual(avisosDe(app, 'beatriz@exemplo.com').map((a) => [a.agendamento_id, a.tipo]), [[id, 'expirado']]);
  });

  test('pedido que nasce com menos de 1h para o prazo ganha o aviso na hora do envio', async () => {
    app.relogio.agora = instante('2027-03-06T10:30'); // sábado; o prazo do pedido de segunda 09:00 é sábado 11:00
    const beatriz = (await app.entrar('beatriz@exemplo.com')).cookie;
    const r = await app.pedir('/morador/agendar', { cookie: beatriz, corpo: { dia: '2027-03-08', ini: '09:00', fim: '13:00', justificativa: 'Torneio' } });
    assert.match(r.local ?? '', /^\/morador\/agendamentos\/[^?]+\?feito=pendente$/);
    const aviso = avisosDe(app, 'beatriz@exemplo.com').find((a) => a.tipo === 'prazo-1h');
    assert.ok(aviso, 'o aviso nasce junto do pedido');
    assert.equal(aviso.criado_em, instante('2027-03-06T10:30').getTime());
    assert.equal(rodarRotinas(app.db, instante('2027-03-06T10:45'), app.config).avisados, 0, 'e a rotina não repete');
    app.relogio.agora = AGORA;
  });
});

describe('Portaria e referência no detalhe do pedido', () => {
  let app: App;
  before(async () => { app = await iniciar({ portaria: PORTARIA }); });
  after(() => { app.fechar(); });

  test('o Morador responsável vê a referência e o botão da Portaria; o outro Morador do Apartamento vê só a referência', async () => {
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    const rafael = (await app.entrar('rafael@exemplo.com')).cookie;
    const id = idDe((await pedirLongo(app, marina, '2027-01-06')).local);

    const dono = await app.pedir(`/morador/agendamentos/${id}`, { cookie: marina });
    assert.ok(dono.texto.includes(`<small>${referencia(id)}</small>`), 'a referência da mensagem da Portaria aparece na ficha');
    assert.ok(dono.texto.includes(`href="/morador/avisos?portaria=${id}"`));
    assert.match(dono.texto, /Falar com a Portaria/);

    const outro = await app.pedir(`/morador/agendamentos/${id}`, { cookie: rafael });
    assert.ok(outro.texto.includes(`<small>${referencia(id)}</small>`));
    assert.ok(!outro.texto.includes('Falar com a Portaria'), 'só o responsável fala sobre o pedido');
  });

  test('o Aprovador vê a mesma referência no pedido, para cruzar com a mensagem da Portaria', async () => {
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const id = (app.db.prepare("SELECT id FROM agendamentos WHERE estado = 'pendente'").get() as { id: string }).id;
    const { texto } = await app.pedir(`/aprovador/pedidos/${id}`, { cookie: helena });
    assert.ok(texto.includes(`<small>${referencia(id)}</small>`));
  });

  test('pedido já decidido não chama a Portaria, e sem número configurado o botão some', async () => {
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    const id = (app.db.prepare("SELECT id FROM agendamentos WHERE estado = 'pendente'").get() as { id: string }).id;
    await app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: helena, corpo: {} });
    assert.ok(!(await app.pedir(`/morador/agendamentos/${id}`, { cookie: marina })).texto.includes('Falar com a Portaria'));

    const semNumero = await iniciar();
    try {
      const m = (await semNumero.entrar('marina@exemplo.com')).cookie;
      const outro = idDe((await pedirLongo(semNumero, m, '2027-01-06')).local);
      assert.ok(!(await semNumero.pedir(`/morador/agendamentos/${outro}`, { cookie: m })).texto.includes('Falar com a Portaria'));
    } finally { semNumero.fechar(); }
  });
});

describe('Portaria sem número configurado', () => {
  test('o botão "Falar com a Portaria" não aparece', async () => {
    const app = await iniciar();
    try {
      const marina = (await app.entrar('marina@exemplo.com')).cookie;
      const id = idDe((await pedirLongo(app, marina, '2027-01-06')).local);
      rodarRotinas(app.db, instante('2027-01-05T08:00'), app.config);
      const { texto } = await app.pedir(`/morador/avisos?portaria=${id}`, { cookie: marina });
      assert.match(texto, /Seu pedido vence em 1 hora/);
      assert.ok(!texto.includes('Falar com a Portaria') && !texto.includes('wa.me'));
    } finally { app.fechar(); }
  });
});

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, semear } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
let marina: string;
const id: Record<string, string> = {};

before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
  id.proximo = semear(app.db, { email: 'marina@exemplo.com', inicio: '2026-12-30T10:00:00-03:00', fim: '2026-12-30T12:00:00-03:00' });
  id.depois = semear(app.db, { email: 'marina@exemplo.com', inicio: '2027-01-05T09:00:00-03:00', fim: '2027-01-05T14:00:00-03:00', estado: 'pendente', justificativa: 'Torneio de futsal do prédio', prazo: '2027-01-04T16:30:00-03:00' });
  id.passado = semear(app.db, { email: 'marina@exemplo.com', inicio: '2026-12-20T10:00:00-03:00', fim: '2026-12-20T11:00:00-03:00' });
  id.recusado = semear(app.db, { email: 'marina@exemplo.com', inicio: '2026-12-22T09:00:00-03:00', fim: '2026-12-22T14:00:00-03:00', estado: 'recusado', justificativa: 'Festa', prazo: '2026-12-21T16:30:00-03:00', decisaoPor: 'helena@exemplo.com', decisaoEm: '2026-12-21T10:00:00-03:00', observacao: 'A Quadra está reservada para manutenção.' });
  id.expirado = semear(app.db, { email: 'marina@exemplo.com', inicio: '2026-12-15T09:00:00-03:00', fim: '2026-12-15T14:00:00-03:00', estado: 'expirado', justificativa: 'Evento', prazo: '2026-12-14T16:30:00-03:00' });
  id.rafael = semear(app.db, { email: 'rafael@exemplo.com', inicio: '2027-01-03T15:00:00-03:00', fim: '2027-01-03T16:00:00-03:00' });
  id.teodoro = semear(app.db, { email: 'teodoro@exemplo.com', inicio: '2026-12-31T18:00:00-03:00', fim: '2026-12-31T19:00:00-03:00' });
});
after(() => { app.fechar(); });

const linhas = (html: string) => [...html.matchAll(/class="cel-lista-linha"[^>]*>(.*?)<\/a>/gs)].map((m) => (m[1] ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

describe('lista: Meus Agendamentos', () => {
  test('mostra só os do Morador, separados em Próximos (mais cedo primeiro) e Anteriores (mais recente primeiro)', async () => {
    const { texto } = await app.pedir('/morador/meus', { cookie: marina });
    assert.match(texto, /Próximos[^]*Anteriores/);
    assert.deepEqual(linhas(texto), [
      'qua 30/12 · 10:00–12:00 2h Confirmado',
      'ter 05/01 · 09:00–14:00 5h · decisão até 04/01 às 16:30 Pendente',
      'ter 22/12 · 09:00–14:00 5h Recusado',
      'dom 20/12 · 10:00–11:00 1h Realizado',
      'ter 15/12 · 09:00–14:00 5h Expirado'
    ]);
  });

  test('não traz os Agendamentos de outros Apartamentos nem os de outros Moradores', async () => {
    const { texto } = await app.pedir('/morador/meus', { cookie: marina });
    assert.ok(!texto.includes(id.teodoro as string) && !texto.includes(id.rafael as string) && !texto.includes('Teodoro'));
  });

  test('a aba do Apartamento inclui os de outro Morador do mesmo Apartamento, com o primeiro nome', async () => {
    const { texto } = await app.pedir('/morador/meus?visao=apto', { cookie: marina });
    assert.ok(linhas(texto).includes('dom 03/01 · 15:00–16:00 1h · Rafael Confirmado'));
    assert.equal(linhas(texto).length, 6);
    assert.ok(!texto.includes(id.teodoro as string) && !texto.includes('Teodoro'));
    assert.match(texto, /Apto 304/);
  });

  test('cada linha leva ao detalhe', async () => {
    const { texto } = await app.pedir('/morador/meus', { cookie: marina });
    assert.ok(texto.includes(`href="/morador/agendamentos/${id.proximo}"`));
  });

  test('sem nenhum Agendamento, mostra o estado vazio com o caminho para a agenda', async () => {
    const { cookie } = await app.entrar('beatriz@exemplo.com');
    const { texto } = await app.pedir('/morador/meus', { cookie });
    assert.match(texto, /Você ainda não agendou a Quadra/);
    assert.match(texto, /href="\/morador\/agenda"/);
    const apto = await app.pedir('/morador/meus?visao=apto', { cookie });
    assert.match(apto.texto, /Nenhum Agendamento no seu Apartamento/);
  });

  test('o menu tem Agenda e Agendamentos', async () => {
    const { texto } = await app.pedir('/morador/meus', { cookie: marina });
    assert.match(texto, /<nav class="cel-nav"[^]*href="\/morador\/agenda"[^]*href="\/morador\/meus"[^]*aria-current="page"[^]*Agendamentos/);
  });

  test('exige sessão de Morador', async () => {
    assert.equal((await app.pedir('/morador/meus')).local, '/entrar');
    const { cookie } = await app.entrar('wagner@exemplo.com');
    assert.equal((await app.pedir('/morador/meus', { cookie })).local, '/aprovador/pendentes');
  });
});

describe('detalhe', () => {
  const abrir = (qual: string) => app.pedir(`/morador/agendamentos/${id[qual]}`, { cookie: marina });

  test('confirmado: estado, dia, horário, duração e responsável', async () => {
    const { texto } = await abrir('proximo');
    assert.match(texto, /Confirmado/);
    assert.match(texto, /quarta-feira, 30 de dez/);
    assert.match(texto, /10:00 – 12:00 <span>2h<\/span>/);
    assert.match(texto, /Marina Duarte \(você\)/);
  });

  test('o que já terminou aparece como Realizado', async () => {
    assert.match((await abrir('passado')).texto, /Realizado/);
  });

  test('pendente: Prazo de Aprovação com quanto falta, e a Justificativa', async () => {
    const { texto } = await abrir('depois');
    assert.match(texto, /Pendente/);
    assert.match(texto, /Prazo de Aprovação/);
    assert.match(texto, /04\/01 às 16:30 <span>em 7 dias e 7h<\/span>/);
    assert.match(texto, /Torneio de futsal do prédio/);
  });

  test('cenário pedido-recusado: quem recusou, quando e a observação', async () => {
    const { texto } = await abrir('recusado');
    assert.match(texto, /Recusado por Helena Cardoso/);
    assert.match(texto, /21\/12 às 10:00/);
    assert.match(texto, /A Quadra está reservada para manutenção\./);
  });

  test('cenário pedido-expirado: explica que foi tratado como negado', async () => {
    const { texto } = await abrir('expirado');
    assert.match(texto, /Sem decisão a tempo/);
    assert.match(texto, /14\/12 às 16:30/);
    assert.match(texto, /tratado como negado/);
  });

  test('o detalhe de um Agendamento do Apartamento, feito por outro Morador, abre e diz quem é o responsável', async () => {
    const { status, texto } = await abrir('rafael');
    assert.equal(status, 200);
    assert.match(texto, /Rafael Duarte/);
    assert.ok(!texto.includes('(você)'));
  });

  test('pela URL, o detalhe de outro Apartamento é recusado pelo servidor', async () => {
    const r = await abrir('teodoro');
    assert.equal(r.status, 403);
    assert.ok(!r.texto.includes('Teodoro'));
  });

  test('um endereço malformado recebe a mesma recusa, sem quebrar o servidor', async () => {
    const r = await app.pedir('/morador/agendamentos/%E0%A4%A', { cookie: marina });
    assert.equal(r.status, 403);
  });

  test('o texto da Justificativa não vira HTML', async () => {
    const perigoso = semear(app.db, { email: 'marina@exemplo.com', inicio: '2027-01-10T09:00:00-03:00', fim: '2027-01-10T14:00:00-03:00', estado: 'pendente', justificativa: '<script>alert(1)</script>', prazo: '2027-01-09T16:30:00-03:00' });
    const { texto } = await app.pedir(`/morador/agendamentos/${perigoso}`, { cookie: marina });
    assert.ok(!texto.includes('<script>alert(1)</script>'));
  });
});

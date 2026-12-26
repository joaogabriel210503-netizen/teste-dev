import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
let marina: string;
before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
});
after(() => { app.fechar(); });

const linha = (email: string) => app.db.prepare(`SELECT a.* FROM agendamentos a JOIN pessoas p ON p.id = a.morador_id WHERE p.email = ? ORDER BY a.criado_em DESC, a.inicio DESC LIMIT 1`).get(email) as
  { id: string; estado: string; justificativa: string | null; prazo: number | null } | undefined;
const total = () => (app.db.prepare('SELECT COUNT(*) AS n FROM agendamentos').get() as { n: number }).n;
const enviar = (cookie: string, corpo: Record<string, string>) => app.pedir('/morador/agendar', { cookie, corpo });

describe('formulário', () => {
  test('acima de três horas, explica que vira pedido pendente, mostra o prazo e muda o botão', async () => {
    const { texto } = await app.pedir('/morador/agendar?dia=2027-01-06&ini=09:00&fim=14:00', { cookie: marina });
    assert.match(texto, /5h: acima do Limite de 3h/);
    assert.match(texto, /Vira um pedido pendente/);
    assert.match(texto, /Prazo de Aprovação: <b>05\/01 às 09:00<\/b>/);
    assert.match(texto, /name="justificativa"/);
    assert.match(texto, /Enviar pedido para Aprovação/);
  });

  test('até três horas, o botão segue sendo "Confirmar Agendamento"', async () => {
    const { texto } = await app.pedir('/morador/agendar?dia=2027-01-06&ini=09:00&fim=11:00', { cookie: marina });
    assert.match(texto, /Confirmar Agendamento/);
    assert.ok(!texto.includes('Enviar pedido para Aprovação'));
  });
});

describe('roteiro "Pedido de 5 horas": o pedido', () => {
  test('sem Justificativa o app recusa e mantém o que foi digitado', async () => {
    const n = total();
    const r = await enviar(marina, { dia: '2027-01-06', ini: '09:00', fim: '14:00', justificativa: '   ' });
    assert.equal(r.status, 422);
    assert.match(r.texto, /Agendamentos acima de 3h pedem uma Justificativa\. Explique por que precisa de mais tempo\./);
    assert.match(r.texto, /name="fim"[^>]*value="14:00"/);
    assert.equal(total(), n);
  });

  test('com Justificativa, vira pendente, grava o prazo e abre o detalhe com quanto falta', async () => {
    const r = await enviar(marina, { dia: '2027-01-06', ini: '09:00', fim: '14:00', justificativa: 'Torneio de futsal do prédio, com 6 times e árbitro.' });
    assert.equal(r.status, 303);
    const gravado = linha('marina@exemplo.com');
    assert.equal(gravado?.estado, 'pendente');
    assert.equal(gravado?.justificativa, 'Torneio de futsal do prédio, com 6 times e árbitro.');
    assert.equal(gravado?.prazo, new Date('2027-01-05T09:00:00-03:00').getTime());
    assert.equal(r.local, `/morador/agendamentos/${gravado?.id}?feito=pendente`);

    const detalhe = await app.pedir(r.local as string, { cookie: marina });
    assert.match(detalhe.texto, /Pedido enviado\. Os Blocos já estão reservados para você\./);
    assert.match(detalhe.texto, /Prazo de Aprovação/);
    assert.match(detalhe.texto, /05\/01 às 09:00 <span>em 8 dias<\/span>/);
    assert.match(detalhe.texto, /Torneio de futsal do prédio/);
  });
});

describe('o pedido pendente ocupa os Blocos desde o envio', () => {
  test('outro Apartamento vê "Pendente de Aprovação", listrado e sem dados pessoais', async () => {
    const { cookie } = await app.entrar('teodoro@exemplo.com');
    const { texto } = await app.pedir('/morador/agenda?dia=2027-01-06', { cookie });
    assert.match(texto, /<strong>Pendente de Aprovação<\/strong> <small>09:00–14:00/);
    assert.match(texto, /mo-oc mo-pend/);
    for (const proibido of ['Marina', 'Duarte', 'marina@', 'Torneio', 'Apto 304']) assert.ok(!texto.includes(proibido), proibido);
  });

  test('para quem pediu, aparece como "Seu Agendamento", no estilo pendente', async () => {
    const { texto } = await app.pedir('/morador/agenda?dia=2027-01-06', { cookie: marina });
    assert.match(texto, /mo-oc mo-pend mo-meu/);
    assert.match(texto, /<strong>Seu Agendamento<\/strong> <small>09:00–14:00/);
  });

  test('outro pedido que se sobreponha é recusado, e a mensagem diz que o outro é pendente', async () => {
    const { cookie } = await app.entrar('teodoro@exemplo.com');
    const r = await enviar(cookie, { dia: '2027-01-06', ini: '13:00', fim: '14:30' });
    assert.equal(r.status, 422);
    assert.match(r.texto, /das 09:00 às 14:00 \(pedido pendente de Aprovação\)/);
  });

  test('o pedido pendente já conta no Limite diário do Apartamento', async () => {
    const { cookie } = await app.entrar('rafael@exemplo.com');
    const r = await enviar(cookie, { dia: '2027-01-06', ini: '16:00', fim: '17:00' });
    assert.equal(r.status, 422);
    assert.match(r.texto, /O Apto 304 já tem um Agendamento em 06\/01\..*\(um pedido pendente já conta\)/);
  });
});

describe('cenário pedido-longo-curto', () => {
  test('amanhã às 08:00, quatro horas, com menos de 24h: o app recusa', async () => {
    const n = total();
    const r = await enviar(marina, { dia: '2026-12-29', ini: '08:00', fim: '12:00', justificativa: 'Treino' });
    assert.equal(r.status, 422);
    assert.match(r.texto, /Pedidos acima de 3h precisam de pelo menos 24h de antecedência\. Com menos tempo, a Quadra aceita Agendamentos de até 3h\./);
    assert.equal(total(), n);
  });

  test('com menos de 24h, um Agendamento de até três horas ainda confirma na hora', async () => {
    const { cookie } = await app.entrar('beatriz@exemplo.com');
    const r = await enviar(cookie, { dia: '2026-12-29', ini: '08:00', fim: '10:00' });
    assert.equal(r.status, 303);
    assert.equal(linha('beatriz@exemplo.com')?.estado, 'confirmado');
    assert.equal(linha('beatriz@exemplo.com')?.prazo, null);
  });
});

describe('o estado vem do servidor', () => {
  test('campos forjados no formulário não escolhem o estado nem o prazo', async () => {
    const { cookie } = await app.entrar('wagner@exemplo.com');
    void cookie;
    const { cookie: c } = await app.entrar('teodoro@exemplo.com');
    const r = await enviar(c, { dia: '2027-01-08', ini: '09:00', fim: '14:00', justificativa: 'Evento', estado: 'aprovado', prazo: '2030-01-01T00:00:00Z' });
    assert.equal(r.status, 303);
    const g = linha('teodoro@exemplo.com');
    assert.equal(g?.estado, 'pendente');
    assert.equal(g?.prazo, new Date('2027-01-07T09:00:00-03:00').getTime());
  });
});

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, semear } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
let marina: string;

before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
  // Cenário `limite-diario`: o Apto 304 já tem um Agendamento hoje, às 10:30.
  semear(app.db, { email: 'marina@exemplo.com', inicio: '2026-12-28T10:30:00-03:00', fim: '2026-12-28T11:30:00-03:00' });
  // Em 03/01 quem agendou foi Rafael, do mesmo Apartamento.
  semear(app.db, { email: 'rafael@exemplo.com', inicio: '2027-01-03T15:00:00-03:00', fim: '2027-01-03T16:00:00-03:00' });
  semear(app.db, { email: 'rafael@exemplo.com', inicio: '2027-01-04T15:00:00-03:00', fim: '2027-01-04T16:00:00-03:00', estado: 'pendente', prazo: '2027-01-03T16:30:00-03:00' });
  semear(app.db, { email: 'marina@exemplo.com', inicio: '2027-01-05T09:00:00-03:00', fim: '2027-01-05T10:00:00-03:00', estado: 'recusado' });
  semear(app.db, { email: 'rafael@exemplo.com', inicio: '2027-01-06T09:00:00-03:00', fim: '2027-01-06T10:00:00-03:00', estado: 'expirado' });
  semear(app.db, { email: 'rafael@exemplo.com', inicio: '2027-01-07T09:00:00-03:00', fim: '2027-01-07T10:00:00-03:00', estado: 'cancelado' });
});
after(() => { app.fechar(); });

const total = () => (app.db.prepare('SELECT COUNT(*) AS n FROM agendamentos').get() as { n: number }).n;
const agendar = (cookie: string, dia: string, ini: string, fim: string) => app.pedir('/morador/agendar', { cookie, corpo: { dia, ini, fim } });

describe('cenário limite-diario', () => {
  test('o Apto 304 já tem Agendamento hoje: o segundo é barrado, com a mensagem do protótipo e os campos preenchidos', async () => {
    const n = total();
    const r = await agendar(marina, '2026-12-28', '15:00', '16:00');
    assert.equal(r.status, 422);
    assert.match(r.texto, /O Apto 304 já tem um Agendamento em 28\/12\. O Limite diário é de 1 por Apartamento, somando todos os Moradores\./);
    assert.match(r.texto, /name="ini"[^>]*value="15:00"/);
    assert.match(r.texto, /name="fim"[^>]*value="16:00"/);
    assert.equal(total(), n);
  });

  test('o limite soma os Moradores do Apartamento: Marina é barrada em 03/01, que Rafael já agendou', async () => {
    const r = await agendar(marina, '2027-01-03', '17:00', '18:00');
    assert.equal(r.status, 422);
    assert.match(r.texto, /O Apto 304 já tem um Agendamento em 03\/01/);
  });

  test('um pedido pendente já conta, e a mensagem avisa', async () => {
    const r = await agendar(marina, '2027-01-04', '17:00', '18:00');
    assert.equal(r.status, 422);
    assert.match(r.texto, /\(um pedido pendente já conta\)/);
  });
});

describe('quando o limite do dia volta', () => {
  for (const [estado, dia] of [['recusado', '2027-01-05'], ['expirado', '2027-01-06'], ['cancelado', '2027-01-07']] as const) {
    test(`com um pedido ${estado} no dia, o Apartamento agenda outra vez`, async () => {
      const r = await agendar(marina, dia, '14:00', '15:00');
      assert.equal(r.status, 303, estado);
    });
  }
});

describe('o limite é por Apartamento e por dia', () => {
  test('outro Apartamento agenda no mesmo dia', async () => {
    const { cookie } = await app.entrar('teodoro@exemplo.com');
    assert.equal((await agendar(cookie, '2026-12-28', '15:00', '16:00')).status, 303);
  });

  test('o mesmo Apartamento agenda em outro dia', async () => {
    assert.equal((await agendar(marina, '2026-12-29', '15:00', '16:00')).status, 303);
  });

  test('a regra vale no servidor, mesmo com a chamada direta e campos extras forjados', async () => {
    const n = total();
    const r = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2026-12-28', ini: '18:00', fim: '19:00', apartamento: '999', limiteDiario: '99' } });
    assert.equal(r.status, 422);
    assert.equal(total(), n);
  });
});

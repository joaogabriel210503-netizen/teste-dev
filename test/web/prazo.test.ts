import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AGORA, iniciar } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
let marina: string;
before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
});
after(() => { app.fechar(); });

const gravado = (email: string) => app.db.prepare(`SELECT a.estado, a.prazo, a.prazo_ajuste FROM agendamentos a JOIN pessoas p ON p.id = a.morador_id WHERE p.email = ?`).get(email) as
  { estado: string; prazo: number; prazo_ajuste: string | null } | undefined;

describe('cenário prazo-ajustado (quinta 31/12 às 17:00)', () => {
  const url = '/morador/agendar?dia=2026-12-31&ini=17:00&fim=21:00&just=Amistoso%20de%20fim%20de%20ano';

  test('o formulário mostra o prazo ajustado e diz por quê', async () => {
    const { texto } = await app.pedir(url, { cookie: marina });
    assert.match(texto, /Prazo de Aprovação: <b>31\/12 às 16:30<\/b> \(ajustado ao Expediente da administração: na última hora do Expediente\)/);
    assert.match(texto, /Amistoso de fim de ano/, 'a Justificativa vem preenchida');
  });

  test('ao enviar, grava o prazo ajustado e o motivo, e o detalhe os mostra', async () => {
    const r = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2026-12-31', ini: '17:00', fim: '21:00', justificativa: 'Amistoso de fim de ano' } });
    assert.equal(r.status, 303);
    const g = gravado('marina@exemplo.com');
    assert.equal(g?.prazo, new Date('2026-12-31T16:30:00-03:00').getTime());
    assert.equal(g?.prazo_ajuste, 'na última hora do Expediente');
    const detalhe = await app.pedir(r.local as string, { cookie: marina });
    assert.match(detalhe.texto, /31\/12 às 16:30 <span>em 3 dias e 7h<\/span>/);
    assert.match(detalhe.texto, /O prazo foi ajustado ao Expediente da administração \(na última hora do Expediente\)\./);
  });
});

describe('cenário prazo-fim-de-semana (segunda 04/01 às 09:00)', () => {
  test('o prazo cairia no domingo e vai para sábado 11:00', async () => {
    const { cookie } = await app.entrar('teodoro@exemplo.com');
    const { texto } = await app.pedir('/morador/agendar?dia=2027-01-04&ini=09:00&fim=13:00', { cookie });
    assert.match(texto, /Prazo de Aprovação: <b>02\/01 às 11:00<\/b> \(ajustado ao Expediente da administração: domingo, sem Expediente; o próximo Expediente já passaria do início, então vale o último antes dele\)/);
  });

  test('um prazo sem ajuste não traz a observação de ajuste', async () => {
    const { texto } = await app.pedir('/morador/agendar?dia=2027-01-06&ini=14:00&fim=18:00', { cookie: marina });
    assert.match(texto, /Prazo de Aprovação: <b>05\/01 às 14:00<\/b>\./);
    assert.ok(!texto.includes('ajustado ao Expediente'));
  });
});

describe('pedido sem Expediente a tempo', () => {
  test('sábado à tarde, para segunda de manhã: o app recusa e mantém o que foi digitado', async () => {
    const { cookie } = await app.entrar('beatriz@exemplo.com');
    app.relogio.agora = new Date('2027-01-02T15:00:00-03:00');
    try {
      const r = await app.pedir('/morador/agendar', { cookie, corpo: { dia: '2027-01-04', ini: '09:00', fim: '13:00', justificativa: 'Torneio' } });
      assert.equal(r.status, 422);
      assert.match(r.texto, /A administração não tem Expediente a tempo de decidir esse pedido antes do evento\. Escolha uma data um pouco mais à frente\./);
      assert.match(r.texto, /Torneio/);
      assert.equal(gravado('beatriz@exemplo.com'), undefined);
    } finally {
      app.relogio.agora = AGORA;
    }
  });
});

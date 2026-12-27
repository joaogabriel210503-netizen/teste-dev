import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { configPadrao as cfg } from '../../src/config.ts';
import { prazoDeAprovacao, validarPedido } from '../../src/dominio/agenda.ts';

// Calendário usado: 28/12/2026 é segunda-feira. 31/12 quinta, 02/01 sábado, 03/01 domingo, 04/01 segunda, 05/01 terça, 06/01 quarta.
const em = (texto: string) => new Date(`${texto}:00-03:00`);
const prazo = (inicio: string) => prazoDeAprovacao(em(inicio), cfg);

function ajustado(inicio: string) {
  const r = prazo(inicio);
  assert.ok(r, 'deveria haver prazo');
  return { prazo: r.prazo.toISOString(), ajustado: r.ajustado, motivo: r.motivo };
}

describe('Prazo de Aprovação: 24h antes, ajustado ao Expediente', () => {
  test('dentro do Expediente, o prazo é 24h antes e não há ajuste', () => {
    const r = ajustado('2027-01-06T14:00');
    assert.deepEqual(r, { prazo: em('2027-01-05T14:00').toISOString(), ajustado: false, motivo: '' });
  });

  test('as pontas do Expediente: abertura vale; uma hora antes do fechamento já é a última hora', () => {
    assert.equal(ajustado('2027-01-06T08:00').ajustado, false, 'abertura, 08:00');
    assert.equal(ajustado('2027-01-06T16:29').ajustado, false, 'um minuto antes da última hora');
    assert.equal(ajustado('2027-01-06T16:30').ajustado, true, 'começo da última hora, 16:30');
  });

  test('antes da abertura: vai para 1h antes do fim do Expediente do mesmo dia', () => {
    const r = ajustado('2027-01-06T07:00'); // 24h antes: terça 07:00, antes das 8h
    assert.deepEqual(r, { prazo: em('2027-01-05T16:30').toISOString(), ajustado: true, motivo: 'fora do Expediente' });
  });

  test('depois do fechamento: vai para o fim do próximo Expediente', () => {
    const r = ajustado('2027-01-06T18:00'); // 24h antes: terça 18:00, depois das 17:30
    assert.deepEqual(r, { prazo: em('2027-01-06T16:30').toISOString(), ajustado: true, motivo: 'fora do Expediente' });
  });

  test('cenário prazo-ajustado: quinta 31/12 às 17:00, o prazo cairia na última hora de quarta e passa para quinta 16:30', () => {
    const r = ajustado('2026-12-31T17:00');
    assert.deepEqual(r, { prazo: em('2026-12-31T16:30').toISOString(), ajustado: true, motivo: 'na última hora do Expediente' });
  });

  test('cenário prazo-fim-de-semana: segunda 04/01 às 09:00, o prazo cairia no domingo e vale o último Expediente antes do evento, sábado 11:00', () => {
    const r = ajustado('2027-01-04T09:00');
    assert.equal(r.prazo, em('2027-01-02T11:00').toISOString());
    assert.equal(r.ajustado, true);
    assert.match(r.motivo, /^domingo, sem Expediente; o próximo Expediente já passaria do início, então vale o último antes dele$/);
  });

  test('domingo sem Expediente, com o próximo Expediente cabendo antes do evento: vale o fim dele', () => {
    // evento em segunda 18:00 (hipotético): 24h antes é domingo 18:00; segunda tem Expediente e fecha antes do evento.
    const r = ajustado('2027-01-04T18:00');
    assert.deepEqual(r, { prazo: em('2027-01-04T16:30').toISOString(), ajustado: true, motivo: 'domingo, sem Expediente' });
  });

  test('o prazo nunca passa do início: segunda 08:00 vira sábado 11:00, e não segunda 16:30', () => {
    assert.equal(ajustado('2027-01-04T08:00').prazo, em('2027-01-02T11:00').toISOString());
  });

  test('última hora do sábado (11h–12h): vale o último Expediente antes do evento', () => {
    const r = ajustado('2027-01-03T11:30'); // 24h antes: sábado 11:30
    assert.equal(r.prazo, em('2027-01-02T11:00').toISOString());
    assert.match(r.motivo, /^na última hora do Expediente; o próximo/);
  });

  test('sábado depois das 12h: vale o último Expediente antes do evento', () => {
    const r = ajustado('2027-01-03T14:00'); // 24h antes: sábado 14:00
    assert.equal(r.prazo, em('2027-01-02T11:00').toISOString());
    assert.match(r.motivo, /^fora do Expediente; o próximo/);
  });

  test('quando o próximo Expediente cabe antes do evento, ele vale (segunda 17:00 depois de um sábado tarde)', () => {
    // evento em terça 10:00: 24h antes é segunda 10:00, dentro do Expediente.
    assert.equal(ajustado('2027-01-05T10:00').ajustado, false);
    // evento em terça 18:00 (hipotético): 24h antes é segunda 18:00; o próximo Expediente é terça, que cabe antes das 18:00.
    assert.equal(ajustado('2027-01-05T18:00').prazo, em('2027-01-05T16:30').toISOString());
  });

  test('o Expediente vem da configuração', () => {
    const domingoAberto = { ...cfg, expediente: { ...cfg.expediente, 0: [480, 720] as [number, number] } };
    const r = prazoDeAprovacao(em('2027-01-04T09:00'), domingoAberto);
    assert.ok(r);
    assert.equal(r.prazo.toISOString(), em('2027-01-03T09:00').toISOString(), 'domingo 09:00 já está dentro do Expediente');
    assert.equal(r.ajustado, false);
  });

  test('sem nenhum Expediente configurado, não há prazo possível', () => {
    const nenhum = { ...cfg, expediente: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null } };
    assert.equal(prazoDeAprovacao(em('2027-01-04T09:00'), nenhum), null);
  });
});

describe('pedido sem Expediente a tempo', () => {
  const pedir = (agora: string) => validarPedido({ dia: '2027-01-04', ini: '09:00', fim: '13:00', justificativa: 'Torneio' }, em(agora), cfg, { apartamento: '304', agendamentos: [] });

  test('se o prazo ajustado já passou na hora do pedido, o app recusa', () => {
    const r = pedir('2027-01-02T15:00'); // sábado à tarde, para segunda de manhã
    assert.equal(r.ok, false);
    assert.equal(r.ok ? '' : r.erro, 'sem-expediente');
    assert.equal(r.ok ? '' : r.mensagem, 'A administração não tem Expediente a tempo de decidir esse pedido antes do evento. Escolha uma data um pouco mais à frente.');
  });

  test('no instante exato do prazo ainda vale (não passou); um milissegundo depois, já é tarde', () => {
    assert.equal(pedir('2027-01-02T11:00').ok, true);
    const r = validarPedido({ dia: '2027-01-04', ini: '09:00', fim: '13:00', justificativa: 'x' }, new Date(em('2027-01-02T11:00').getTime() + 1), cfg, { apartamento: '304', agendamentos: [] });
    assert.equal(r.ok, false);
    assert.equal(r.ok ? '' : r.erro, 'sem-expediente');
  });

  test('um pedido aceito leva o prazo ajustado e o motivo', () => {
    const r = pedir('2026-12-28T09:00');
    assert.ok(r.ok && r.prazo);
    assert.equal(r.prazo.toISOString(), em('2027-01-02T11:00').toISOString());
    assert.match(r.prazoAjuste, /^domingo, sem Expediente/);
  });
});

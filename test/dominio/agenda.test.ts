import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { configPadrao as cfg } from '../../src/config.ts';
import { blocosDoDia, dentroDaJanela, diasDaJanela } from '../../src/dominio/agenda.ts';

// Segunda-feira, 28/12/2026, 09:00 no fuso do Condomínio (UTC-3).
const agora = new Date('2026-12-28T09:00:00-03:00');

describe('blocos do dia', () => {
  test('um dia futuro tem 28 Blocos de 08:00 a 21:30, todos livres', () => {
    const blocos = blocosDoDia('2026-12-29', agora, cfg);
    assert.equal(blocos.length, 28);
    assert.equal(blocos[0]?.rotulo, '08:00');
    assert.equal(blocos[27]?.rotulo, '21:30');
    assert.ok(blocos.every((b) => b.situacao === 'livre'));
  });

  test('o Bloco que começa exatamente agora ainda está livre; o anterior já passou', () => {
    const blocos = blocosDoDia('2026-12-28', new Date('2026-12-28T10:00:00-03:00'), cfg);
    const situacao = (rotulo: string) => blocos.find((b) => b.rotulo === rotulo)?.situacao;
    assert.equal(situacao('09:30'), 'passou');
    assert.equal(situacao('10:00'), 'livre');
  });

  test('um Bloco que já começou, mesmo por um minuto, não está mais disponível', () => {
    const blocos = blocosDoDia('2026-12-28', new Date('2026-12-28T10:01:00-03:00'), cfg);
    assert.equal(blocos.find((b) => b.rotulo === '10:00')?.situacao, 'passou');
    assert.equal(blocos.find((b) => b.rotulo === '10:30')?.situacao, 'livre');
  });

  test('um dia que já passou não tem nenhum Bloco livre', () => {
    const blocos = blocosDoDia('2026-12-27', agora, cfg);
    assert.ok(blocos.every((b) => b.situacao === 'passou'));
  });

  test('o Horário de funcionamento vem da configuração', () => {
    const blocos = blocosDoDia('2026-12-29', agora, { ...cfg, abre: 9 * 60, fecha: 12 * 60 });
    assert.deepEqual(blocos.map((b) => b.rotulo), ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30']);
  });
});

describe('Janela de agendamento', () => {
  test('a faixa mostra 31 dias, de hoje até hoje + 30', () => {
    const dias = diasDaJanela(agora, cfg);
    assert.equal(dias.length, 31);
    assert.equal(dias[0], '2026-12-28');
    assert.equal(dias[30], '2027-01-27');
  });

  test('"hoje" é o dia do Condomínio (UTC-3), não o dia em UTC', () => {
    // 23:30 em UTC-3 já é 02:30 do dia 29 em UTC.
    const tarde = new Date('2026-12-28T23:30:00-03:00');
    assert.equal(diasDaJanela(tarde, cfg)[0], '2026-12-28');
  });

  test('o primeiro instante da Janela é agora; um milissegundo antes está fora', () => {
    assert.equal(dentroDaJanela(agora, agora, cfg), true);
    assert.equal(dentroDaJanela(new Date(agora.getTime() - 1), agora, cfg), false);
  });

  test('o último instante da Janela é agora + 30 dias; um milissegundo depois está fora', () => {
    const limite = new Date(agora.getTime() + 30 * 24 * 3600_000);
    assert.equal(dentroDaJanela(limite, agora, cfg), true);
    assert.equal(dentroDaJanela(new Date(limite.getTime() + 1), agora, cfg), false);
  });
});

describe('Horário de funcionamento', () => {
  test('antes das 8h de hoje, todos os Blocos de hoje ainda estão livres', () => {
    const cedo = new Date('2026-12-28T07:59:00-03:00');
    assert.ok(blocosDoDia('2026-12-28', cedo, cfg).every((b) => b.situacao === 'livre'));
  });

  test('às 22h em ponto, nenhum Bloco de hoje está livre', () => {
    const fechada = new Date('2026-12-28T22:00:00-03:00');
    assert.ok(blocosDoDia('2026-12-28', fechada, cfg).every((b) => b.situacao === 'passou'));
  });

  test('às 21:30 em ponto, só o último Bloco (21:30) ainda está livre', () => {
    const ultimo = new Date('2026-12-28T21:30:00-03:00');
    const livres = blocosDoDia('2026-12-28', ultimo, cfg).filter((b) => b.situacao === 'livre');
    assert.deepEqual(livres.map((b) => b.rotulo), ['21:30']);
  });
});

describe('Blocos ocupados', () => {
  const ocupacao = { inicio: new Date('2026-12-29T18:00:00-03:00'), fim: new Date('2026-12-29T19:30:00-03:00'), estado: 'confirmado' as const };

  test('um Agendamento ocupa os Blocos que cobre, e só o primeiro leva o nome e o horário', () => {
    const blocos = blocosDoDia('2026-12-29', agora, cfg, [ocupacao]);
    const ocupados = blocos.filter((b) => b.situacao === 'ocupado');
    assert.deepEqual(ocupados.map((b) => b.rotulo), ['18:00', '18:30', '19:00']);
    assert.deepEqual(ocupados.map((b) => b.primeiro), [true, false, false]);
    assert.equal(blocos.find((b) => b.rotulo === '19:30')?.situacao, 'livre', 'o Bloco que começa quando ele termina está livre');
    assert.equal(blocos.find((b) => b.rotulo === '17:30')?.situacao, 'livre');
  });
});

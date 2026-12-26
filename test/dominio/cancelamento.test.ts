import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { configPadrao as cfg } from '../../src/config.ts';
import { podeCancelar } from '../../src/dominio/agenda.ts';

const agora = new Date('2026-12-28T09:00:00-03:00');
const horas = (h: number) => new Date(agora.getTime() + h * 3600_000);
const ag = (inicio: Date, estado = 'confirmado') => ({ estado, inicio, fim: new Date(inicio.getTime() + 3600_000) });
const pode = (a: ReturnType<typeof ag>) => podeCancelar(a, agora, cfg);

describe('Cancelamento de Agendamento confirmado', () => {
  test('com exatamente 2h para o início, ainda pode cancelar', () => {
    assert.deepEqual(pode(ag(horas(2))), { pode: true });
  });

  test('com 1h59 para o início, não pode: o Agendamento segue valendo', () => {
    const r = pode(ag(new Date(horas(2).getTime() - 60_000)));
    assert.deepEqual(r, { pode: false, motivo: 'Faltam menos de 2h para o início, então o Agendamento segue valendo.' });
  });

  test('bem antes do início, pode cancelar', () => {
    assert.equal(pode(ag(horas(72))).pode, true);
  });

  test('um Agendamento que já aconteceu não se cancela', () => {
    assert.deepEqual(pode(ag(horas(-3))), { pode: false, motivo: 'Este Agendamento já aconteceu.' });
  });

  test('no instante exato em que termina, já aconteceu', () => {
    const terminando = { estado: 'confirmado', inicio: horas(-1), fim: agora };
    assert.equal(pode(terminando).pode, false);
  });

  test('o que já foi cancelado, recusado ou expirado não está mais ativo', () => {
    for (const estado of ['cancelado', 'recusado', 'expirado']) {
      assert.deepEqual(pode(ag(horas(72), estado)), { pode: false, motivo: 'Este Agendamento já não está ativo.' }, estado);
    }
  });

  test('o prazo de Cancelamento vem da configuração', () => {
    const tres = { ...cfg, cancelaH: 3 };
    assert.equal(podeCancelar(ag(horas(2.5)), agora, tres).pode, false);
    assert.match((podeCancelar(ag(horas(2.5)), agora, tres) as { motivo: string }).motivo, /Faltam menos de 3h/);
    assert.equal(podeCancelar(ag(horas(3)), agora, tres).pode, true);
  });
});

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { ehProximo, rotuloDoEstado } from '../../src/dominio/agenda.ts';

const agora = new Date('2026-12-28T09:00:00-03:00');
const depois = new Date('2026-12-28T10:00:00-03:00');
const antes = new Date('2026-12-28T08:00:00-03:00');

describe('rótulo do estado', () => {
  test('cada estado tem o seu rótulo e o seu tom', () => {
    assert.deepEqual(rotuloDoEstado('confirmado', depois, agora), { texto: 'Confirmado', tom: 'verde' });
    assert.deepEqual(rotuloDoEstado('aprovado', depois, agora), { texto: 'Aprovado', tom: 'verde' });
    assert.deepEqual(rotuloDoEstado('pendente', depois, agora), { texto: 'Pendente', tom: 'alerta' });
    assert.deepEqual(rotuloDoEstado('recusado', depois, agora), { texto: 'Recusado', tom: 'perigo' });
    assert.deepEqual(rotuloDoEstado('expirado', depois, agora), { texto: 'Expirado', tom: 'cinza' });
    assert.deepEqual(rotuloDoEstado('cancelado', depois, agora), { texto: 'Cancelado', tom: 'cinza' });
  });

  test('confirmado ou aprovado que já terminou vira "Realizado", sem mudar o estado guardado', () => {
    assert.equal(rotuloDoEstado('confirmado', antes, agora).texto, 'Realizado');
    assert.equal(rotuloDoEstado('aprovado', antes, agora).texto, 'Realizado');
    assert.equal(rotuloDoEstado('confirmado', antes, agora).tom, 'cinza');
  });

  test('no instante exato do fim já é Realizado; um instante antes ainda é Confirmado', () => {
    assert.equal(rotuloDoEstado('confirmado', agora, agora).texto, 'Realizado');
    assert.equal(rotuloDoEstado('confirmado', new Date(agora.getTime() + 1), agora).texto, 'Confirmado');
  });

  test('só confirmado e aprovado viram Realizado: recusado, expirado e cancelado seguem como são', () => {
    for (const estado of ['recusado', 'expirado', 'cancelado', 'pendente']) {
      assert.notEqual(rotuloDoEstado(estado, antes, agora).texto, 'Realizado', estado);
    }
  });
});

describe('próximos e anteriores', () => {
  test('é próximo o que ocupa Blocos e ainda não terminou', () => {
    assert.equal(ehProximo('confirmado', depois, agora), true);
    assert.equal(ehProximo('pendente', depois, agora), true);
    assert.equal(ehProximo('aprovado', depois, agora), true);
  });

  test('o que terminou, ou não ocupa mais Blocos, é anterior', () => {
    assert.equal(ehProximo('confirmado', agora, agora), false);
    assert.equal(ehProximo('confirmado', antes, agora), false);
    for (const estado of ['recusado', 'expirado', 'cancelado']) assert.equal(ehProximo(estado, depois, agora), false, estado);
  });
});

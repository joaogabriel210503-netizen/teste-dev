import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { criarLimitador } from '../src/limitador.ts';

const REGRA = { max: 3, janelaMs: 60_000 };
function criar() {
  const relogio = { agora: new Date('2026-12-28T09:00:00-03:00') };
  return { relogio, l: criarLimitador(() => relogio.agora) };
}
const passa = (s: number) => (r: { agora: Date }) => { r.agora = new Date(r.agora.getTime() + s * 1000); };

describe('limitador', () => {
  test('deixa passar até o máximo e recusa o seguinte, dizendo quanto falta', () => {
    const { l, relogio } = criar();
    for (let i = 0; i < 3; i++) { assert.deepEqual(l.gastar('a', REGRA), { ok: true }); passa(10)(relogio); }
    assert.deepEqual(l.gastar('a', REGRA), { ok: false, esperaS: 30 });
  });

  test('a recusa não conta como uso: esperar o tempo certo libera exatamente um', () => {
    const { l, relogio } = criar();
    for (let i = 0; i < 3; i++) l.gastar('a', REGRA);
    for (let i = 0; i < 10; i++) l.gastar('a', REGRA);
    passa(60)(relogio);
    assert.deepEqual(l.gastar('a', REGRA), { ok: true });
  });

  test('a janela desliza: o uso mais antigo sai primeiro', () => {
    const { l, relogio } = criar();
    l.gastar('a', REGRA); passa(40)(relogio); l.gastar('a', REGRA); l.gastar('a', REGRA);
    assert.equal(l.gastar('a', REGRA).ok, false);
    passa(21)(relogio); // o primeiro uso tem 61s
    assert.equal(l.gastar('a', REGRA).ok, true);
    assert.equal(l.gastar('a', REGRA).ok, false);
  });

  test('chaves diferentes não se afetam, e zerar libera a chave', () => {
    const { l } = criar();
    for (let i = 0; i < 3; i++) l.gastar('a', REGRA);
    assert.equal(l.gastar('b', REGRA).ok, true);
    l.zerar('a');
    assert.equal(l.gastar('a', REGRA).ok, true);
  });

  test('bloqueado só consulta e não gasta', () => {
    const { l } = criar();
    for (let i = 0; i < 10; i++) assert.equal(l.bloqueado('a', REGRA).ok, true);
    for (let i = 0; i < 3; i++) l.gastar('a', REGRA);
    assert.equal(l.bloqueado('a', REGRA).ok, false);
  });

  test('uma chave enorme é cortada, e duas chaves que só diferem depois do corte valem a mesma', () => {
    const { l } = criar();
    const base = 'x'.repeat(300);
    for (let i = 0; i < 3; i++) l.gastar(base + 'um', REGRA);
    assert.equal(l.gastar(base + 'dois', REGRA).ok, false);
  });
});

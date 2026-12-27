import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { intervaloDaPagina, paginaPedida, TAMANHO_DA_PAGINA } from '../../src/dominio/paginacao.ts';

describe('paginaPedida: o número da página vem de fora e não é confiável', () => {
  test('aceita só inteiro positivo em dígitos; qualquer outra coisa vira a página 1', () => {
    assert.equal(paginaPedida('3'), 3);
    assert.equal(paginaPedida('1'), 1);
    for (const ruim of [null, '', '0', '-1', '1.5', '1e3', 'abc', ' 2', '2 ', '+2', '٣', '0x10', '007', '9999999999', '1;DROP', '%00']) {
      assert.equal(paginaPedida(ruim), 1, String(ruim));
    }
  });
});

describe('intervaloDaPagina', () => {
  test('o tamanho da página é fixo no servidor', () => assert.equal(TAMANHO_DA_PAGINA, 20));

  test('sem itens, há uma página vazia', () => {
    assert.deepEqual(intervaloDaPagina(0, 1), { pagina: 1, totalPaginas: 1, desvio: 0 });
    assert.deepEqual(intervaloDaPagina(0, 50), { pagina: 1, totalPaginas: 1, desvio: 0 });
  });

  test('conta as páginas e calcula o desvio, nas bordas de 20 e 21 itens', () => {
    assert.deepEqual(intervaloDaPagina(20, 1), { pagina: 1, totalPaginas: 1, desvio: 0 });
    assert.deepEqual(intervaloDaPagina(21, 1), { pagina: 1, totalPaginas: 2, desvio: 0 });
    assert.deepEqual(intervaloDaPagina(21, 2), { pagina: 2, totalPaginas: 2, desvio: 20 });
    assert.deepEqual(intervaloDaPagina(45, 3), { pagina: 3, totalPaginas: 3, desvio: 40 });
  });

  test('uma página além do fim cai na última, nunca numa vazia', () => {
    assert.deepEqual(intervaloDaPagina(45, 999), { pagina: 3, totalPaginas: 3, desvio: 40 });
  });
});

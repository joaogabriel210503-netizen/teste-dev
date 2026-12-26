import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { observacaoDaRecusa, podeDecidir, prazoVenceu } from '../../src/dominio/agenda.ts';

const agora = new Date('2026-12-28T09:00:00-03:00');
const pedido = (estado: string, prazo: Date | null) => ({ estado, prazo, fim: new Date('2027-01-06T14:00:00-03:00') });

describe('decidir um pedido pendente', () => {
  test('um pedido pendente dentro do prazo pode ser decidido', () => {
    assert.deepEqual(podeDecidir(pedido('pendente', new Date('2027-01-05T09:00:00-03:00')), agora), { pode: true });
  });

  test('um milissegundo antes do prazo ainda pode; no instante exato já venceu', () => {
    assert.equal(podeDecidir(pedido('pendente', new Date(agora.getTime() + 1)), agora).pode, true);
    assert.deepEqual(podeDecidir(pedido('pendente', agora), agora), {
      pode: false, erro: 'prazo-vencido', motivo: 'O Prazo de Aprovação já passou. O pedido é tratado como negado.'
    });
  });

  test('um pedido que já foi decidido não pode ser decidido de novo, e a mensagem diz em que estado está', () => {
    for (const [estado, texto] of [['aprovado', 'aprovado'], ['recusado', 'recusado'], ['expirado', 'expirado'], ['cancelado', 'cancelado']]) {
      assert.deepEqual(podeDecidir(pedido(estado as string, new Date('2027-01-05T09:00:00-03:00')), agora), {
        pode: false, erro: 'ja-decidido', motivo: `Este pedido já não está pendente (${texto}).`
      });
    }
  });

  test('um Agendamento confirmado (até três horas) não passa por Aprovação', () => {
    const r = podeDecidir(pedido('confirmado', null), agora);
    assert.equal(r.pode, false);
  });

  test('o estado é conferido antes do prazo', () => {
    const r = podeDecidir(pedido('recusado', new Date(agora.getTime() - 1000)), agora);
    assert.equal(r.pode === false && r.erro, 'ja-decidido');
  });
});

describe('observação da recusa', () => {
  test('uma observação escrita vale, sem os espaços das pontas', () => {
    assert.deepEqual(observacaoDaRecusa('  Nesse dia a Quadra estará em manutenção.  '), { ok: true, observacao: 'Nesse dia a Quadra estará em manutenção.' });
  });

  test('vazia, só espaços ou ausente não vale', () => {
    for (const texto of ['', '   ', '\n\t ', undefined]) {
      assert.deepEqual(observacaoDaRecusa(texto), { ok: false, erro: 'sem-observacao', motivo: 'Escreva uma observação para o Morador entender o motivo da recusa.' });
    }
  });
});

describe('quando o Prazo de Aprovação venceu', () => {
  const prazo = new Date('2027-01-05T09:00:00-03:00');

  test('no instante exato do prazo já venceu; um segundo antes ainda não', () => {
    assert.equal(prazoVenceu(prazo, new Date('2027-01-05T08:59:59-03:00')), false);
    assert.equal(prazoVenceu(prazo, new Date('2027-01-05T09:00:00-03:00')), true);
    assert.equal(prazoVenceu(prazo, new Date('2027-01-05T09:00:01-03:00')), true);
  });
});

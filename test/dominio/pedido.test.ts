import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { configPadrao as cfg } from '../../src/config.ts';
import { validarPedido } from '../../src/dominio/agenda.ts';

// Segunda-feira, 28/12/2026, 09:00 no fuso do Condomínio (UTC-3).
const agora = new Date('2026-12-28T09:00:00-03:00');
const pedir = (dia: string, ini: string, fim: string, quando = agora) => validarPedido({ dia, ini, fim }, quando, cfg);

function recusa(r: ReturnType<typeof pedir>) {
  assert.equal(r.ok, false, 'deveria recusar');
  return r.ok ? { erro: '', mensagem: '' } : r;
}

describe('pedido de Agendamento aceito', () => {
  test('duas horas dentro das regras confirmam, com início e fim no fuso do Condomínio', () => {
    const r = pedir('2026-12-30', '20:00', '22:00');
    assert.ok(r.ok);
    assert.equal(r.inicio.toISOString(), '2026-12-30T23:00:00.000Z');
    assert.equal(r.fim.toISOString(), '2026-12-31T01:00:00.000Z');
    assert.equal(r.duracaoMin, 120);
  });

  test('exatamente três horas ainda são aceitas', () => {
    assert.ok(pedir('2026-12-30', '10:00', '13:00').ok);
  });

  test('três horas e meia não confirmam (pedido longo é outro caminho)', () => {
    assert.equal(recusa(pedir('2026-12-30', '10:00', '13:30')).erro, 'acima-do-limite');
  });
});

describe('Horário de funcionamento', () => {
  test('início às 08:00 vale; às 07:30 não', () => {
    assert.ok(pedir('2026-12-30', '08:00', '09:00').ok);
    const r = recusa(pedir('2026-12-30', '07:30', '09:00'));
    assert.equal(r.erro, 'antes-abertura');
    assert.equal(r.mensagem, 'A Quadra abre às 08:00. Escolha um início a partir desse horário.');
  });

  test('fim às 22:00 vale; às 22:30 não', () => {
    assert.ok(pedir('2026-12-30', '21:00', '22:00').ok);
    const r = recusa(pedir('2026-12-30', '21:00', '22:30'));
    assert.equal(r.erro, 'depois-fechamento');
    assert.equal(r.mensagem, 'A Quadra fecha às 22:00. O Agendamento precisa terminar até lá.');
  });
});

describe('Blocos de 30 minutos', () => {
  test('18:17 é recusado e o app sugere o Bloco mais próximo', () => {
    const r = recusa(pedir('2026-12-30', '18:17', '19:30'));
    assert.equal(r.erro, 'fora-bloco');
    assert.equal(r.mensagem, 'Os horários seguem Blocos de 30 minutos. Use 18:30 no lugar de 18:17.');
  });

  test('a sugestão nunca passa do fechamento (23:59 não vira 24:00)', () => {
    const r = recusa(pedir('2026-12-30', '21:00', '23:59'));
    assert.equal(r.mensagem, 'Os horários seguem Blocos de 30 minutos. Use 22:00 no lugar de 23:59.');
  });

  test('o fim também precisa ser fronteira de Bloco', () => {
    const r = recusa(pedir('2026-12-30', '18:00', '19:10'));
    assert.equal(r.mensagem, 'Os horários seguem Blocos de 30 minutos. Use 19:00 no lugar de 19:10.');
  });

  test('o fim precisa ser depois do início', () => {
    assert.equal(recusa(pedir('2026-12-30', '18:00', '18:00')).erro, 'ordem');
    assert.equal(recusa(pedir('2026-12-30', '18:30', '18:00')).erro, 'ordem');
  });
});

describe('Janela de agendamento', () => {
  test('o último instante da Janela (agora + 30 dias) ainda vale', () => {
    assert.ok(pedir('2027-01-27', '09:00', '10:00').ok);
  });

  test('um minuto depois do último instante, está fora da Janela', () => {
    const r = recusa(pedir('2027-01-27', '09:00', '10:00', new Date('2026-12-28T08:59:00-03:00')));
    assert.equal(r.erro, 'janela');
    assert.equal(r.mensagem, 'Esse dia está fora da Janela de agendamento. A agenda abre até 27/01 (30 dias à frente).');
  });

  test('um dia além da Janela é recusado', () => {
    assert.equal(recusa(pedir('2027-02-15', '09:00', '10:00')).erro, 'janela');
  });

  test('um horário que já passou é recusado; o que começa agora vale', () => {
    const r = recusa(pedir('2026-12-28', '08:30', '09:30'));
    assert.equal(r.erro, 'janela');
    assert.match(r.mensagem, /^Esse horário já passou\./);
    assert.ok(pedir('2026-12-28', '09:00', '10:00').ok);
  });
});

describe('campos', () => {
  test('dia, início e fim são obrigatórios', () => {
    const r = recusa(pedir('', '18:00', '19:00'));
    assert.equal(r.erro, 'campos');
    assert.equal(r.mensagem, 'Preencha o dia, o início e o fim do Agendamento.');
    assert.equal(recusa(pedir('2026-12-30', '', '19:00')).erro, 'campos');
  });

  test('um dia que não existe e um horário malformado são recusados, sem quebrar', () => {
    assert.equal(recusa(pedir('2026-02-30', '18:00', '19:00')).erro, 'campos');
    assert.equal(recusa(pedir('2026-12-30', '6pm', '19:00')).mensagem, 'Preencha o início e o fim no formato 18:00.');
    assert.equal(recusa(pedir('2026-12-30', '25:00', '26:00')).erro, 'campos');
  });
});

describe('sobreposição', () => {
  const existente = (inicio: string, fim: string, estado: 'confirmado' | 'pendente' | 'aprovado' = 'confirmado') =>
    ({ id: 'x', moradorId: 'm', apartamento: '103', inicio: new Date(`2026-12-29T${inicio}:00-03:00`), fim: new Date(`2026-12-29T${fim}:00-03:00`), estado });
  const com = (ocupacoes: ReturnType<typeof existente>[], ini: string, fim: string) =>
    validarPedido({ dia: '2026-12-29', ini, fim }, agora, cfg, ocupacoes);

  test('Agendamentos que se encostam não colidem (fim às 10:00 e início às 10:00)', () => {
    const o = [existente('09:00', '10:00')];
    assert.ok(com(o, '10:00', '11:00').ok);
    assert.ok(com(o, '08:00', '09:00').ok);
  });

  test('sobreposição de um único Bloco colide, com a mensagem do protótipo', () => {
    const r = recusa(com([existente('18:00', '19:30')], '19:00', '20:00'));
    assert.equal(r.erro, 'sobreposicao');
    assert.equal(r.mensagem, 'Esse horário se sobrepõe a outro Agendamento, das 18:00 às 19:30. Escolha Blocos livres.');
  });

  test('um pedido dentro do outro, ou que o contém, também colide', () => {
    const o = [existente('18:00', '19:30')];
    assert.equal(recusa(com(o, '18:30', '19:00')).erro, 'sobreposicao');
    assert.equal(recusa(com(o, '17:00', '21:00')).erro, 'sobreposicao');
  });

  test('confirmado, aprovado e pendente ocupam; a mensagem avisa quando o outro é pendente', () => {
    assert.equal(recusa(com([existente('18:00', '19:00', 'aprovado')], '18:00', '19:00')).erro, 'sobreposicao');
    const r = recusa(com([existente('18:00', '19:30', 'pendente')], '19:00', '20:00'));
    assert.equal(r.mensagem, 'Esse horário se sobrepõe a outro Agendamento, das 18:00 às 19:30 (pedido pendente de Aprovação). Escolha Blocos livres.');
  });

  test('a sobreposição vale antes do limite de três horas', () => {
    assert.equal(recusa(com([existente('12:00', '13:00')], '10:00', '14:00')).erro, 'sobreposicao');
  });
});

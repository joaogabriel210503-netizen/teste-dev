import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { configPadrao as cfg } from '../../src/config.ts';
import { validarPedido } from '../../src/dominio/agenda.ts';

// Segunda-feira, 28/12/2026, 09:00 no fuso do Condomínio (UTC-3).
const agora = new Date('2026-12-28T09:00:00-03:00');
const pedir = (dia: string, ini: string, fim: string, quando = agora) => validarPedido({ dia, ini, fim }, quando, cfg, { apartamento: '304', agendamentos: [] });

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

  test('três horas ficam abaixo do limite e confirmam na hora, sem prazo nem Justificativa', () => {
    const r = pedir('2026-12-30', '10:00', '13:00');
    assert.ok(r.ok);
    assert.equal(r.longo, false);
    assert.equal(r.prazo, null);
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
  const existente = (inicio: string, fim: string, estado = 'confirmado', apartamento = '103', dia = '2026-12-29') =>
    ({ apartamento, inicio: new Date(`${dia}T${inicio}:00-03:00`), fim: new Date(`${dia}T${fim}:00-03:00`), estado });
  const com = (agendamentos: ReturnType<typeof existente>[], ini: string, fim: string) =>
    validarPedido({ dia: '2026-12-29', ini, fim }, agora, cfg, { apartamento: '304', agendamentos });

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

  test('o que não ocupa mais Blocos (recusado, expirado, cancelado) não bloqueia o horário', () => {
    for (const estado of ['recusado', 'expirado', 'cancelado']) {
      assert.ok(com([existente('18:00', '19:30', estado)], '19:00', '20:00').ok, estado);
    }
  });
});

describe('Limite diário', () => {
  const doApto = (estado: string, extra: { apartamento?: string; dia?: string } = {}) =>
    [{ apartamento: extra.apartamento ?? '304', inicio: new Date(`${extra.dia ?? '2026-12-29'}T10:00:00-03:00`), fim: new Date(`${extra.dia ?? '2026-12-29'}T11:00:00-03:00`), estado }];
  const segundo = (agendamentos: ReturnType<typeof doApto>, config = cfg) =>
    validarPedido({ dia: '2026-12-29', ini: '15:00', fim: '16:00' }, agora, config, { apartamento: '304', agendamentos });

  test('confirmado, pendente e aprovado contam: o segundo Agendamento do dia é barrado', () => {
    for (const estado of ['confirmado', 'pendente', 'aprovado']) {
      const r = recusa(segundo(doApto(estado)));
      assert.equal(r.erro, 'limite-diario', estado);
    }
  });

  test('recusado, expirado e cancelado deixam de contar: o limite do dia volta', () => {
    for (const estado of ['recusado', 'expirado', 'cancelado']) {
      assert.ok(segundo(doApto(estado)).ok, estado);
    }
  });

  test('a mensagem diz o Apartamento e o dia, e avisa quando o que conta é um pedido pendente', () => {
    assert.equal(recusa(segundo(doApto('confirmado'))).mensagem,
      'O Apto 304 já tem um Agendamento em 29/12. O Limite diário é de 1 por Apartamento, somando todos os Moradores.');
    assert.equal(recusa(segundo(doApto('pendente'))).mensagem,
      'O Apto 304 já tem um Agendamento em 29/12. O Limite diário é de 1 por Apartamento, somando todos os Moradores (um pedido pendente já conta).');
  });

  test('outro Apartamento não é afetado', () => {
    assert.ok(segundo(doApto('confirmado', { apartamento: '103' })).ok);
  });

  test('outro dia não é afetado: o limite vale pelo dia do uso', () => {
    assert.ok(segundo(doApto('confirmado', { dia: '2026-12-30' })).ok);
    assert.ok(segundo(doApto('confirmado', { dia: '2026-12-28' })).ok);
  });

  test('o dia do Agendamento é o dia do Condomínio (UTC-3), não o dia em UTC', () => {
    // 29/12 às 23:30 em UTC-3 já é 30/12 às 02:30 em UTC: continua sendo dia 29.
    const tarde = [{ apartamento: '304', inicio: new Date('2026-12-29T23:30:00-03:00'), fim: new Date('2026-12-30T00:30:00-03:00'), estado: 'confirmado' }];
    assert.equal(recusa(segundo(tarde)).erro, 'limite-diario');
    assert.ok(validarPedido({ dia: '2026-12-30', ini: '15:00', fim: '16:00' }, agora, cfg, { apartamento: '304', agendamentos: tarde }).ok);
  });

  test('o Limite diário vem da configuração', () => {
    const dois = { ...cfg, limiteDiario: 2 };
    assert.ok(segundo(doApto('confirmado'), dois).ok);
    const dois_existentes = [...doApto('confirmado'), { ...doApto('confirmado')[0]!, inicio: new Date('2026-12-29T12:00:00-03:00'), fim: new Date('2026-12-29T13:00:00-03:00') }];
    assert.equal(recusa(segundo(dois_existentes, dois)).erro, 'limite-diario');
  });

  test('a sobreposição é checada antes do Limite diário', () => {
    const r = recusa(validarPedido({ dia: '2026-12-29', ini: '10:00', fim: '11:00' }, agora, cfg, { apartamento: '304', agendamentos: doApto('confirmado') }));
    assert.equal(r.erro, 'sobreposicao');
  });
});

describe('pedido acima do Limite de três horas', () => {
  const longo = (dia: string, ini: string, fim: string, justificativa: string | undefined, quando = agora, config = cfg) =>
    validarPedido({ dia, ini, fim, justificativa }, quando, config, { apartamento: '304', agendamentos: [] });

  test('três horas e meia viram pedido pendente, com a Justificativa sem os espaços das pontas', () => {
    const r = longo('2026-12-30', '10:00', '13:30', '  Torneio de futsal do prédio  ');
    assert.ok(r.ok);
    assert.equal(r.longo, true);
    assert.equal(r.justificativa, 'Torneio de futsal do prédio');
    assert.equal(r.duracaoMin, 210);
  });

  test('o Prazo de Aprovação é 24h antes do início (o ajuste ao Expediente é de outro ticket)', () => {
    const r = longo('2026-12-30', '10:00', '13:30', 'Torneio');
    assert.ok(r.ok && r.prazo);
    assert.equal(r.prazo.toISOString(), new Date('2026-12-29T10:00:00-03:00').toISOString());
  });

  test('exatamente 24h de antecedência aceita; 23h59 recusa', () => {
    assert.ok(longo('2026-12-29', '09:00', '13:00', 'Evento').ok);
    const cedo = new Date('2026-12-28T09:01:00-03:00');
    const r = recusa(longo('2026-12-29', '09:00', '13:00', 'Evento', cedo));
    assert.equal(r.erro, 'antecedencia');
    assert.equal(r.mensagem, 'Pedidos acima de 3h precisam de pelo menos 24h de antecedência. Com menos tempo, a Quadra aceita Agendamentos de até 3h.');
  });

  test('Justificativa vazia ou só com espaços recusa', () => {
    for (const vazia of [undefined, '', '   ', '\n\t ']) {
      const r = recusa(longo('2026-12-30', '10:00', '13:30', vazia));
      assert.equal(r.erro, 'sem-justificativa');
      assert.equal(r.mensagem, 'Agendamentos acima de 3h pedem uma Justificativa. Explique por que precisa de mais tempo.');
    }
  });

  test('uma Justificativa longa demais é recusada', () => {
    assert.ok(longo('2026-12-30', '10:00', '13:30', 'a'.repeat(1000)).ok);
    assert.equal(recusa(longo('2026-12-30', '10:00', '13:30', 'a'.repeat(1001))).erro, 'justificativa-longa');
    // O navegador conta uma quebra de linha como 1 caractere e envia 2 (CRLF): o servidor conta como o navegador.
    assert.ok(longo('2026-12-30', '10:00', '13:30', 'a\r\n'.repeat(500)).ok, '500 linhas de 1 letra');
    assert.equal(recusa(longo('2026-12-30', '10:00', '13:30', 'a\r\n'.repeat(501))).erro, 'justificativa-longa');
  });

  test('a antecedência é checada antes da Justificativa', () => {
    const r = recusa(longo('2026-12-28', '14:00', '18:00', ''));
    assert.equal(r.erro, 'antecedencia');
  });

  test('até três horas, a Justificativa não é exigida e a antecedência não vale', () => {
    const r = longo('2026-12-28', '14:00', '17:00', undefined);
    assert.ok(r.ok);
    assert.equal(r.longo, false);
  });

  test('o Limite de três horas e a antecedência vêm da configuração', () => {
    const duas = { ...cfg, limiteMin: 120, antecedenciaLongoH: 48 };
    assert.ok(longo('2026-12-29', '10:00', '12:30', undefined, agora, { ...cfg, limiteMin: 180 }).ok);
    assert.equal(recusa(longo('2026-12-29', '10:00', '12:30', 'x', agora, duas)).erro, 'antecedencia');
    assert.ok(longo('2026-12-30', '10:00', '12:30', 'x', agora, duas).ok);
  });
});

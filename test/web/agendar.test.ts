import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
let marina: string;
before(async () => {
  app = await iniciar();
  marina = (await app.entrar('marina@exemplo.com')).cookie;
});
after(() => { app.fechar(); });

const total = () => (app.db.prepare('SELECT COUNT(*) AS n FROM agendamentos').get() as { n: number }).n;

describe('roteiro "Morador agenda duas horas e confirma na hora"', () => {
  test('Marina abre a agenda, agenda das 20:00 às 22:00 em 30/12 e vê o horário como dela', async () => {
    const agenda = await app.pedir('/morador/agenda?dia=2026-12-30', { cookie: marina });
    assert.match(agenda.texto, /href="\/morador\/agendar\?dia=2026-12-30"[^>]*>[^<]*(<svg.*?<\/svg>)?Agendar a Quadra/s);

    const formulario = await app.pedir('/morador/agendar?dia=2026-12-30&ini=20:00', { cookie: marina });
    assert.match(formulario.texto, /name="ini"[^>]*value="20:00"/);
    assert.match(formulario.texto, /name="fim"[^>]*value="21:00"/, 'o fim sugerido é uma hora depois');

    const enviado = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2026-12-30', ini: '20:00', fim: '22:00' } });
    assert.equal(enviado.status, 303);
    assert.equal(enviado.local, '/morador/agenda?dia=2026-12-30&feito=confirmado');

    const depois = await app.pedir(enviado.local as string, { cookie: marina });
    assert.match(depois.texto, /Agendamento confirmado/);
    assert.equal(depois.texto.match(/mo-meu/g)?.length, 4, 'quatro Blocos de 30 minutos');
    assert.match(depois.texto, /Seu Agendamento<\/strong> <small>20:00–22:00/);
  });

  test('um Bloco livre da agenda leva ao formulário já preenchido', async () => {
    const agenda = await app.pedir('/morador/agenda?dia=2026-12-31', { cookie: marina });
    assert.match(agenda.texto, /href="\/morador\/agendar\?dia=2026-12-31&amp;ini=18:30"/);
  });
});

describe('o app recusa e mantém o que a pessoa digitou', () => {
  const tentar = (corpo: Record<string, string>) => app.pedir('/morador/agendar', { cookie: marina, corpo });
  const antes = () => total();

  for (const [nome, corpo, mensagem] of [
    ['início às 07:30', { dia: '2026-12-31', ini: '07:30', fim: '09:00' }, 'A Quadra abre às 08:00.'],
    ['fim às 22:30', { dia: '2026-12-31', ini: '21:00', fim: '22:30' }, 'A Quadra fecha às 22:00.'],
    ['18:17', { dia: '2026-12-31', ini: '18:17', fim: '19:30' }, 'Use 18:30 no lugar de 18:17.'],
    ['dia fora da Janela', { dia: '2027-02-15', ini: '09:00', fim: '10:00' }, 'Esse dia está fora da Janela de agendamento'],
    ['horário que já passou', { dia: '2026-12-28', ini: '08:00', fim: '09:00' }, 'Esse horário já passou.']
  ] as const) {
    test(`${nome}: erro no topo, campos preenchidos, nada gravado`, async () => {
      const n = antes();
      const r = await tentar(corpo);
      assert.equal(r.status, 422);
      assert.ok(r.texto.indexOf(mensagem) > 0 && r.texto.indexOf(mensagem) < r.texto.indexOf('name="dia"'), 'o erro vem antes dos campos');
      assert.match(r.texto, new RegExp(`name="ini"[^>]*value="${corpo.ini}"`));
      assert.match(r.texto, new RegExp(`name="fim"[^>]*value="${corpo.fim}"`));
      assert.equal(total(), n);
    });
  }

  test('o texto digitado não vira HTML', async () => {
    const r = await tentar({ dia: '"><script>x</script>', ini: '<b>', fim: '' });
    assert.equal(r.status, 422);
    assert.ok(!r.texto.includes('<script>x</script>') && !r.texto.includes('<b>'));
  });
});

describe('quem pode agendar é decidido no servidor', () => {
  const corpo = { dia: '2026-12-31', ini: '10:00', fim: '11:00' };

  test('Aprovador sem Apartamento é recusado mesmo chamando a rota direto', async () => {
    const { cookie } = await app.entrar('wagner@exemplo.com');
    const n = total();
    const r = await app.pedir('/morador/agendar', { cookie, corpo });
    assert.equal(r.status, 403);
    assert.match(r.texto, /Só um Morador pode agendar a Quadra/);
    assert.equal(total(), n);
  });

  test('Aprovador no papel de Aprovador também é recusado (o seletor de papel vem em outro ticket)', async () => {
    const { cookie } = await app.entrar('helena@exemplo.com');
    assert.equal((await app.pedir('/morador/agendar', { cookie, corpo })).status, 403);
    assert.equal((await app.pedir('/morador/agendar?dia=2026-12-31', { cookie })).status, 303);
  });

  test('sem sessão, nada é gravado e a pessoa vai para /entrar', async () => {
    const n = total();
    const r = await app.pedir('/morador/agendar', { corpo });
    assert.equal(r.local, '/entrar');
    assert.equal(total(), n);
  });

  test('o Agendamento é gravado em nome do Morador da sessão, com o Apartamento dele', async () => {
    const r = await app.pedir('/morador/agendar', { cookie: marina, corpo: { dia: '2027-01-02', ini: '10:00', fim: '11:00', moradorId: 'outro', apartamento: '999' } });
    assert.equal(r.status, 303);
    const linha = app.db.prepare("SELECT apartamento, estado FROM agendamentos WHERE inicio = ?").get(new Date('2027-01-02T10:00:00-03:00').getTime()) as { apartamento: string; estado: string };
    assert.deepEqual({ ...linha }, { apartamento: '304', estado: 'confirmado' });
  });
});

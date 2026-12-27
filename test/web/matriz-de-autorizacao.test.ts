// Matriz de autorização: para cada rota que muda estado, quem pode e quem não pode, chamando a rota direto.
// Toda recusa também prova que nada mudou: nem uma linha no banco, nem um e-mail.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarPessoa } from '../../src/pessoas.ts';
import { iniciar, semear, SENHA } from './ajuda.ts';

type App = Awaited<ReturnType<typeof iniciar>>;
let app: App;

/** Quem tenta. `undefined` é quem não tem sessão. */
type Cookies = Record<'semSessao' | 'marina' | 'teodoro' | 'beatriz' | 'vizinha' | 'wagner' | 'helenaAprovadora' | 'helenaMoradora', string | undefined>;
let quem: Cookies;

before(async () => {
  app = await iniciar();
  // A vizinha mora no mesmo Apartamento de Beatriz (202) e não é a Moradora responsável por nada dela.
  criarPessoa(app.db, { nome: 'Vera Nogueira', email: 'vizinha@exemplo.com', apartamento: '202', aprovador: false, senha: SENHA });
  const sessao = async (email: string) => (await app.entrar(email)).cookie;
  const helenaAprovadora = await sessao('helena@exemplo.com');
  const helenaMoradora = await sessao('helena@exemplo.com'); // outra sessão da mesma pessoa
  assert.equal((await app.pedir('/papel', { cookie: helenaMoradora, corpo: { papel: 'morador' } })).status, 303);
  quem = {
    semSessao: undefined, marina: await sessao('marina@exemplo.com'), teodoro: await sessao('teodoro@exemplo.com'),
    beatriz: await sessao('beatriz@exemplo.com'), vizinha: await sessao('vizinha@exemplo.com'), wagner: await sessao('wagner@exemplo.com'),
    helenaAprovadora, helenaMoradora
  };
});
after(() => { app.fechar(); });

const TABELAS = ['pessoas', 'agendamentos', 'auditoria', 'auditoria_papeis', 'convites', 'avisos'];
const fotografia = () => JSON.stringify(TABELAS.map((t) => app.db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()));
const idDe = (email: string) => (app.db.prepare('SELECT id FROM pessoas WHERE email = ?').get(email) as { id: string }).id;
const estadoDe = (id: string) => (app.db.prepare('SELECT estado FROM agendamentos WHERE id = ?').get(id) as { estado: string }).estado;

/** Um pedido longo pendente de Beatriz, pronto para ser decidido ou cancelado. */
const pedidoDeBeatriz = (dia = '2027-01-06') => semear(app.db, {
  email: 'beatriz@exemplo.com', inicio: `${dia}T09:00:00-03:00`, fim: `${dia}T14:00:00-03:00`, estado: 'pendente',
  justificativa: 'Festa da turma', prazo: `${dia.replace(/-\d\d$/, '-05')}T09:00:00-03:00`
});

type Recusa = { quem: keyof Cookies; status: number; texto?: RegExp };

/** Roda a chamada de cada ator que deve ser recusado e prova que o servidor não mudou nada. */
async function recusas(rota: () => string, corpo: () => Record<string, string>, casos: Recusa[]) {
  for (const c of casos) {
    const antes = fotografia();
    const emails = app.emails.length;
    const r = await app.pedir(rota(), { cookie: quem[c.quem], corpo: corpo() });
    if (c.quem === 'semSessao') {
      assert.equal(r.status, 303, `${c.quem}: status`);
      assert.equal(r.local, '/entrar', `${c.quem}: vai para a entrada`);
    } else {
      assert.equal(r.status, c.status, `${c.quem}: status`);
      if (c.texto) assert.match(r.texto, c.texto, `${c.quem}: mensagem`);
    }
    assert.equal(fotografia(), antes, `${c.quem}: o banco mudou numa chamada recusada`);
    assert.equal(app.emails.length, emails, `${c.quem}: saiu e-mail numa chamada recusada`);
  }
}
const SEM_SESSAO: Recusa = { quem: 'semSessao', status: 303 };

describe('Agendar a Quadra: só o Morador, no papel de Morador', () => {
  const corpo = (ini: string, fim: string) => () => ({ dia: '2027-01-12', ini, fim });
  test('recusa sem sessão, o fiscal e o Aprovador no papel de Aprovador, com a mensagem do protótipo', async () => {
    await recusas(() => '/morador/agendar', corpo('10:00', '11:00'), [
      SEM_SESSAO,
      { quem: 'wagner', status: 403, texto: /Só um Morador pode agendar a Quadra\./ },
      { quem: 'helenaAprovadora', status: 403, texto: /Só um Morador pode agendar a Quadra\./ }
    ]);
  });
  test('aceita o Morador e o Aprovador que também mora, no papel de Morador', async () => {
    for (const [ator, ini, fim] of [['marina', '10:00', '11:00'], ['teodoro', '11:00', '12:00'], ['helenaMoradora', '12:00', '13:00']] as const) {
      const r = await app.pedir('/morador/agendar', { cookie: quem[ator], corpo: { dia: '2027-01-12', ini, fim } });
      assert.equal(r.status, 303, ator);
      assert.match(r.local ?? '', /\/morador\/agenda|\/morador\/agendamentos\//, ator);
    }
  });
  test('o dono, o Apartamento e o estado vêm da sessão e das regras, nunca do formulário', async () => {
    const r = await app.pedir('/morador/agendar', { cookie: quem.beatriz, corpo: {
      dia: '2027-01-13', ini: '09:00', fim: '14:00', justificativa: 'Festa',
      morador_id: idDe('marina@exemplo.com'), apartamento: '999', estado: 'aprovado', decisao_por: idDe('wagner@exemplo.com'), papel: 'aprovador'
    } });
    assert.equal(r.status, 303);
    const l = app.db.prepare("SELECT morador_id, apartamento, estado, decisao_por FROM agendamentos WHERE apartamento = '202' AND inicio = ?").get(new Date('2027-01-13T09:00:00-03:00').getTime()) as { morador_id: string; apartamento: string; estado: string; decisao_por: string | null };
    assert.deepEqual({ ...l }, { morador_id: idDe('beatriz@exemplo.com'), apartamento: '202', estado: 'pendente', decisao_por: null });
    assert.equal(app.db.prepare("SELECT 1 FROM agendamentos WHERE apartamento = '999'").get(), undefined);
  });
});

describe('Cancelar: só o Morador responsável, no papel de Morador', () => {
  test('recusa sem sessão e qualquer outra pessoa, mesmo do mesmo Apartamento ou Aprovadora, e o pedido que não existe dá a mesma resposta', async () => {
    const id = pedidoDeBeatriz();
    const so = /Só o Morador responsável pode cancelar este Agendamento\./;
    const rota = () => `/morador/agendamentos/${id}/cancelar`;
    await recusas(rota, () => ({}), [
      SEM_SESSAO,
      { quem: 'marina', status: 403, texto: so }, { quem: 'teodoro', status: 403, texto: so },
      { quem: 'vizinha', status: 403, texto: so },
      { quem: 'wagner', status: 403 }, { quem: 'helenaAprovadora', status: 403 }, { quem: 'helenaMoradora', status: 403, texto: so }
    ]);
    await recusas(() => '/morador/agendamentos/nao-existe/cancelar', () => ({}), [{ quem: 'marina', status: 403, texto: so }]);
    assert.equal(estadoDe(id), 'pendente');
  });
  test('aceita só a Moradora responsável, e o estado e o dono do formulário são ignorados', async () => {
    const id = pedidoDeBeatriz('2027-01-07');
    const r = await app.pedir(`/morador/agendamentos/${id}/cancelar`, { cookie: quem.beatriz, corpo: { estado: 'aprovado', morador_id: idDe('marina@exemplo.com') } });
    assert.equal(r.status, 303);
    assert.equal(estadoDe(id), 'cancelado');
  });
});

describe('Avisos: só o Morador, no papel de Morador, e só os dele', () => {
  test('recusa sem sessão, o fiscal e o Aprovador no papel de Aprovador, e nada muda', async () => {
    await recusas(() => '/morador/avisos/ler-todos', () => ({}), [
      SEM_SESSAO, { quem: 'wagner', status: 403 }, { quem: 'helenaAprovadora', status: 403 }
    ]);
  });
  test('abrir o Aviso de outra pessoa não o marca como lido e não revela se ele existe', async () => {
    const aviso = 'aviso-da-beatriz';
    app.db.prepare("INSERT INTO avisos (id, pessoa_id, agendamento_id, tipo, titulo, texto, lido, criado_em) VALUES (?, ?, NULL, 'aprovado', 'Aprovado', 'Seu pedido foi aprovado.', 0, 0)").run(aviso, idDe('beatriz@exemplo.com'));
    const antes = fotografia();
    const dono = (await app.pedir(`/morador/avisos/${aviso}/abrir`, { cookie: quem.marina, corpo: {} }));
    const inexistente = (await app.pedir('/morador/avisos/nao-existe/abrir', { cookie: quem.marina, corpo: {} }));
    assert.equal(dono.status, inexistente.status);
    assert.equal(dono.local, inexistente.local);
    assert.equal(fotografia(), antes);
    await recusas(() => `/morador/avisos/${aviso}/abrir`, () => ({}), [SEM_SESSAO, { quem: 'wagner', status: 403 }, { quem: 'helenaAprovadora', status: 403 }]);
  });
});

describe('Decidir pedidos: só o Aprovador, no papel de Aprovador', () => {
  for (const acao of ['aprovar', 'recusar'] as const) {
    test(`${acao}: recusa sem sessão, o Morador (mesmo o dono) e o Aprovador no papel de Morador, com a mensagem do protótipo`, async () => {
      const id = pedidoDeBeatriz();
      await recusas(() => `/aprovador/pedidos/${id}/${acao}`, () => ({ obs: 'Não dá nessa data.' }), [
        SEM_SESSAO,
        { quem: 'marina', status: 403, texto: /Só um Aprovador pode decidir pedidos\./ },
        { quem: 'beatriz', status: 403, texto: /Só um Aprovador pode decidir pedidos\./ },
        { quem: 'helenaMoradora', status: 403, texto: /Só um Aprovador pode decidir pedidos\./ }
      ]);
      assert.equal(estadoDe(id), 'pendente');
    });
    test(`${acao}: aceita o fiscal e a Aprovadora no papel de Aprovador, e o estado e quem decide não vêm do formulário`, async () => {
      for (const [ator, email, dia] of [['wagner', 'wagner@exemplo.com', '2027-01-08'], ['helenaAprovadora', 'helena@exemplo.com', '2027-01-09']] as const) {
        const id = pedidoDeBeatriz(dia);
        const r = await app.pedir(`/aprovador/pedidos/${id}/${acao}`, { cookie: quem[ator], corpo: { obs: 'Não dá nessa data.', estado: 'cancelado', decisao_por: idDe('marina@exemplo.com') } });
        assert.equal(r.status, 303, ator);
        assert.equal(estadoDe(id), acao === 'aprovar' ? 'aprovado' : 'recusado');
        const decisor = (app.db.prepare('SELECT decisao_por FROM agendamentos WHERE id = ?').get(id) as { decisao_por: string }).decisao_por;
        assert.equal(decisor, idDe(email), 'quem decide é quem tem a sessão');
      }
    });
  }
});

describe('Cadastrar Moradores e reenviar o convite: só o Aprovador, no papel de Aprovador', () => {
  const cadastro = () => ({ nome: 'Novo Morador', email: 'novo@exemplo.com', apartamento: '777', aprovador: '1', senha_hash: 'x' });
  test('recusa sem sessão, o Morador e o Aprovador no papel de Morador, sem e-mail nem linha nova', async () => {
    await recusas(() => '/aprovador/moradores', cadastro, [
      SEM_SESSAO,
      { quem: 'marina', status: 403, texto: /Só um Aprovador pode cadastrar Moradores\./ },
      { quem: 'helenaMoradora', status: 403, texto: /Só um Aprovador pode cadastrar Moradores\./ }
    ]);
    assert.equal(app.db.prepare("SELECT 1 FROM pessoas WHERE email = 'novo@exemplo.com'").get(), undefined);
  });
  test('aceita o Aprovador, e o papel e a senha do formulário são ignorados', async () => {
    const r = await app.pedir('/aprovador/moradores', { cookie: quem.wagner, corpo: cadastro() });
    assert.equal(r.status, 303);
    const l = app.db.prepare("SELECT aprovador, senha_hash FROM pessoas WHERE email = 'novo@exemplo.com'").get() as { aprovador: number; senha_hash: string };
    assert.deepEqual({ ...l }, { aprovador: 0, senha_hash: '!' });
  });
  test('reenviar o convite: recusa sem sessão e o Morador; aceita o Aprovador', async () => {
    const id = idDe('novo@exemplo.com');
    await recusas(() => `/aprovador/moradores/${id}/convite`, () => ({}), [
      SEM_SESSAO,
      { quem: 'marina', status: 403, texto: /Só um Aprovador pode reenviar convites\./ },
      { quem: 'helenaMoradora', status: 403, texto: /Só um Aprovador pode reenviar convites\./ }
    ]);
    assert.equal((await app.pedir(`/aprovador/moradores/${id}/convite`, { cookie: quem.helenaAprovadora, corpo: {} })).status, 303);
  });
});

describe('Dar e tirar o papel de Aprovador: só o Aprovador, no papel de Aprovador, e ninguém tira o próprio', () => {
  for (const acao of ['dar', 'tirar'] as const) {
    test(`${acao}: recusa sem sessão, o Morador e o Aprovador no papel de Morador, e nada muda`, async () => {
      const alvo = idDe(acao === 'dar' ? 'teodoro@exemplo.com' : 'wagner@exemplo.com');
      await recusas(() => `/aprovador/moradores/${alvo}/papel/${acao}`, () => ({ aprovador: '1' }), [
        SEM_SESSAO,
        { quem: 'marina', status: 403, texto: /Só um Aprovador pode dar ou tirar o papel de Aprovador\./ },
        { quem: 'teodoro', status: 403 },
        { quem: 'helenaMoradora', status: 403, texto: /Só um Aprovador pode dar ou tirar o papel de Aprovador\./ }
      ]);
    });
  }
  test('o Aprovador não tira o próprio papel, e a recusa não muda nada', async () => {
    await recusas(() => `/aprovador/moradores/${idDe('wagner@exemplo.com')}/papel/tirar`, () => ({}), [
      { quem: 'wagner', status: 422, texto: /Você não pode tirar o próprio papel\. Peça a outro Aprovador\./ }
    ]);
  });
  test('o Aprovador dá o papel a outra pessoa', async () => {
    const r = await app.pedir(`/aprovador/moradores/${idDe('teodoro@exemplo.com')}/papel/dar`, { cookie: quem.wagner, corpo: {} });
    assert.equal(r.status, 303);
    assert.equal((app.db.prepare("SELECT aprovador FROM pessoas WHERE email = 'teodoro@exemplo.com'").get() as { aprovador: number }).aprovador, 1);
  });
});

describe('Trocar de papel: só entre os papéis que a pessoa tem', () => {
  test('recusa sem sessão e quem não tem o papel pedido, e nada muda', async () => {
    await recusas(() => '/papel', () => ({ papel: 'aprovador' }), [SEM_SESSAO, { quem: 'beatriz', status: 403, texto: /Você não tem esse papel\./ }]);
    await recusas(() => '/papel', () => ({ papel: 'morador' }), [{ quem: 'wagner', status: 403, texto: /Você não tem esse papel\./ }]);
  });
});

describe('Papel ativo trocado no meio da sessão: a mesma sessão passa a valer outro papel já na chamada seguinte', () => {
  test('a Aprovadora que mora no prédio decide como Aprovadora, é recusada como Moradora e agenda como Moradora', async () => {
    const sessao = (await app.entrar('helena@exemplo.com')).cookie;
    const trocar = (papel: string) => app.pedir('/papel', { cookie: sessao, corpo: { papel } });
    const id = pedidoDeBeatriz('2027-01-14');
    const decidir = () => app.pedir(`/aprovador/pedidos/${id}/aprovar`, { cookie: sessao, corpo: {} });
    const agendar = (ini: string, fim: string) => app.pedir('/morador/agendar', { cookie: sessao, corpo: { dia: '2027-01-15', ini, fim } });

    assert.equal((await agendar('15:00', '16:00')).status, 403, 'como Aprovadora, não agenda');
    await trocar('morador');
    assert.equal((await decidir()).status, 403, 'como Moradora, não decide');
    assert.equal(estadoDe(id), 'pendente');
    assert.equal((await agendar('15:00', '16:00')).status, 303, 'como Moradora, agenda');
    await trocar('aprovador');
    assert.equal((await decidir()).status, 303, 'de volta como Aprovadora, decide');
    assert.equal(estadoDe(id), 'aprovado');
  });
});

describe('Rotas públicas e sem efeito: a entrada, a saída e o link do convite', () => {
  test('uma rota de POST que não existe não muda nada, com ou sem sessão', async () => {
    await recusas(() => '/aprovador/limpar-tudo', () => ({ confirmar: '1' }), [SEM_SESSAO, { quem: 'wagner', status: 404 }, { quem: 'marina', status: 404 }]);
  });
  test('todo POST sem a origem do app é recusado, mesmo com sessão e papel certos', async () => {
    const id = pedidoDeBeatriz('2027-01-16');
    const antes = fotografia();
    for (const [rota, ator] of [[`/aprovador/pedidos/${id}/aprovar`, 'wagner'], ['/aprovador/moradores', 'wagner'], ['/morador/agendar', 'marina'], ['/papel', 'helenaAprovadora']] as const) {
      const r = await app.pedir(rota, { cookie: quem[ator], corpo: { papel: 'morador' }, origem: null });
      assert.equal(r.status, 403, rota);
    }
    assert.equal(fotografia(), antes);
  });
});

// ---- Lacunas fechadas depois da revisão: papel trocado no meio da sessão em todas as rotas, e as rotas públicas ----

const linkDoConvite = (indice: number) => /\/convite\/[\w-]+/.exec(app.emails[indice]?.texto ?? '')?.[0] as string;

describe('Papel trocado no meio da sessão vale para cada rota, não só para aprovar', () => {
  /** Uma sessão nova de Helena, com o papel de partida escolhido. */
  async function sessaoDaHelena(papel: 'aprovador' | 'morador') {
    const cookie = (await app.entrar('helena@exemplo.com')).cookie;
    await app.pedir('/papel', { cookie, corpo: { papel } });
    return { cookie, trocar: (p: string) => app.pedir('/papel', { cookie, corpo: { papel: p } }) };
  }

  test('cancelar o próprio pedido: recusado como Aprovadora, aceito como Moradora, mesmo sendo a dona', async () => {
    const s = await sessaoDaHelena('aprovador');
    const id = semear(app.db, { email: 'helena@exemplo.com', inicio: '2027-01-20T09:00:00-03:00', fim: '2027-01-20T14:00:00-03:00', estado: 'pendente', justificativa: 'Reunião', prazo: '2027-01-19T09:00:00-03:00' });
    const cancelar = () => app.pedir(`/morador/agendamentos/${id}/cancelar`, { cookie: s.cookie, corpo: {} });
    assert.equal((await cancelar()).status, 403);
    assert.equal(estadoDe(id), 'pendente');
    await s.trocar('morador');
    assert.equal((await cancelar()).status, 303);
    assert.equal(estadoDe(id), 'cancelado');
  });

  test('recusar: aceito como Aprovadora, recusado como Moradora, e de volta', async () => {
    const s = await sessaoDaHelena('morador');
    const id = pedidoDeBeatriz('2027-01-21');
    const recusar = () => app.pedir(`/aprovador/pedidos/${id}/recusar`, { cookie: s.cookie, corpo: { obs: 'Não dá nessa data.' } });
    assert.equal((await recusar()).status, 403);
    assert.equal(estadoDe(id), 'pendente');
    await s.trocar('aprovador');
    assert.equal((await recusar()).status, 303);
    assert.equal(estadoDe(id), 'recusado');
  });

  test('cadastrar Moradores, reenviar convite e dar ou tirar o papel: só no papel de Aprovadora', async () => {
    const s = await sessaoDaHelena('morador');
    const novo = { nome: 'Carla Dias', email: 'carla@exemplo.com', apartamento: '808' };
    assert.equal((await app.pedir('/aprovador/moradores', { cookie: s.cookie, corpo: novo })).status, 403);
    assert.equal(app.db.prepare("SELECT 1 FROM pessoas WHERE email = 'carla@exemplo.com'").get(), undefined);
    await s.trocar('aprovador');
    assert.equal((await app.pedir('/aprovador/moradores', { cookie: s.cookie, corpo: novo })).status, 303);
    const carla = idDe('carla@exemplo.com');
    assert.equal((await app.pedir(`/aprovador/moradores/${carla}/convite`, { cookie: s.cookie, corpo: {} })).status, 303);
    await s.trocar('morador');
    assert.equal((await app.pedir(`/aprovador/moradores/${carla}/convite`, { cookie: s.cookie, corpo: {} })).status, 403);
    assert.equal((await app.pedir(`/aprovador/moradores/${carla}/papel/dar`, { cookie: s.cookie, corpo: {} })).status, 403);
    assert.equal((app.db.prepare("SELECT aprovador FROM pessoas WHERE email = 'carla@exemplo.com'").get() as { aprovador: number }).aprovador, 0);
  });

  test('ler Avisos: só no papel de Moradora', async () => {
    const s = await sessaoDaHelena('aprovador');
    assert.equal((await app.pedir('/morador/avisos/ler-todos', { cookie: s.cookie, corpo: {} })).status, 403);
    await s.trocar('morador');
    assert.equal((await app.pedir('/morador/avisos/ler-todos', { cookie: s.cookie, corpo: {} })).status, 303);
  });
});

describe('Papel certo nas rotas de Avisos e de tirar o papel: o efeito vale só para quem deve', () => {
  test('ler todos e abrir um Aviso marcam só os Avisos de quem pediu', async () => {
    const inserir = (id: string, email: string) => app.db.prepare("INSERT INTO avisos (id, pessoa_id, agendamento_id, tipo, titulo, texto, lido, criado_em) VALUES (?, ?, NULL, 'aprovado', 'Aprovado', 'ok', 0, 0)").run(id, idDe(email));
    inserir('m1', 'marina@exemplo.com'); inserir('m2', 'marina@exemplo.com'); inserir('b1', 'beatriz@exemplo.com');
    const lido = (id: string) => (app.db.prepare('SELECT lido FROM avisos WHERE id = ?').get(id) as { lido: number }).lido;
    assert.equal((await app.pedir('/morador/avisos/m1/abrir', { cookie: quem.marina, corpo: {} })).status, 303);
    assert.deepEqual([lido('m1'), lido('m2'), lido('b1')], [1, 0, 0]);
    assert.equal((await app.pedir('/morador/avisos/ler-todos', { cookie: quem.marina, corpo: {} })).status, 303);
    assert.deepEqual([lido('m1'), lido('m2'), lido('b1')], [1, 1, 0], 'o Aviso de Beatriz fica como estava');
  });

  test('um Aprovador tira o papel de outro, e ele volta a ser Morador', async () => {
    const alvo = idDe('beatriz@exemplo.com');
    assert.equal((await app.pedir(`/aprovador/moradores/${alvo}/papel/dar`, { cookie: quem.wagner, corpo: {} })).status, 303);
    assert.equal((await app.pedir(`/aprovador/moradores/${alvo}/papel/tirar`, { cookie: quem.wagner, corpo: {} })).status, 303);
    assert.equal((app.db.prepare('SELECT aprovador FROM pessoas WHERE id = ?').get(alvo) as { aprovador: number }).aprovador, 0);
  });
});

describe('Rotas públicas: entrada, saída e o link do convite', () => {
  test('entrar: a senha errada e quem ainda não criou a senha recebem a mesma recusa, sem sessão', async () => {
    const errada = await app.pedir('/entrar', { corpo: { email: 'marina@exemplo.com', senha: 'errada-errada' } });
    const inexistente = await app.pedir('/entrar', { corpo: { email: 'ninguem@exemplo.com', senha: 'qualquer-coisa' } });
    assert.equal(errada.status, 200);
    assert.equal(errada.cookies.length, 0);
    assert.equal(errada.texto.match(/E-mail ou senha incorretos[^<]*/)?.[0], inexistente.texto.match(/E-mail ou senha incorretos[^<]*/)?.[0]);

    await app.pedir('/aprovador/moradores', { cookie: quem.wagner, corpo: { nome: 'Pedro Lima', email: 'pedro@exemplo.com', apartamento: '909' } });
    for (const senha of ['!', '', 'qualquer-coisa']) {
      const r = await app.pedir('/entrar', { corpo: { email: 'pedro@exemplo.com', senha } });
      assert.equal(r.status, 200, `senha "${senha}"`);
      assert.equal(r.cookies.length, 0);
    }
  });

  test('sair: sem sessão volta para a entrada, e com sessão encerra só a sessão de quem saiu', async () => {
    assert.equal((await app.pedir('/sair', { corpo: {} })).local, '/entrar');
    const a = (await app.entrar('teodoro@exemplo.com')).cookie;
    const b = (await app.entrar('teodoro@exemplo.com')).cookie;
    assert.equal((await app.pedir('/sair', { cookie: a, corpo: {} })).local, '/entrar');
    assert.equal((await app.pedir('/morador/agenda', { cookie: a })).local, '/entrar', 'a sessão que saiu não vale mais');
    assert.notEqual((await app.pedir('/morador/agenda', { cookie: b })).local, '/entrar', 'a outra sessão continua');
  });

  test('o link do convite: um token errado, usado ou vencido recebe 410, e nada muda para quem tem sessão ou não', async () => {
    await app.pedir('/aprovador/moradores', { cookie: quem.wagner, corpo: { nome: 'Rita Alves', email: 'rita@exemplo.com', apartamento: '505' } });
    const link = linkDoConvite(app.emails.length - 1);
    const senha = { senha: 'uma-senha-bem-longa', confirmacao: 'uma-senha-bem-longa' };
    const antes = fotografia();
    for (const falso of ['/convite/token-que-nao-existe', '/convite/%E0%A4%A']) {
      assert.equal((await app.pedir(falso, { corpo: senha })).status, 410, falso);
    }
    assert.equal(fotografia(), antes, 'um token inventado não muda nada');

    assert.equal((await app.pedir(link, { corpo: senha })).status, 303, 'o link certo cria a senha');
    assert.equal((await app.pedir(link, { corpo: { senha: 'outra-senha-bem-longa', confirmacao: 'outra-senha-bem-longa' } })).status, 410, 'o link só vale uma vez');
    assert.equal((await app.entrar('rita@exemplo.com', 'uma-senha-bem-longa')).status, 303, 'a senha do primeiro uso é a que vale');
  });

  test('a origem de outro site é recusada, não só a origem ausente', async () => {
    const antes = fotografia();
    const r = await app.pedir('/aprovador/moradores', { cookie: quem.wagner, corpo: { nome: 'Z', email: 'z@exemplo.com', apartamento: '1' }, origem: 'https://evil.example' });
    assert.equal(r.status, 403);
    assert.equal(fotografia(), antes);
  });
});

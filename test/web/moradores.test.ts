import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SENHA, URL_BASE, iniciar } from './ajuda.ts';

type App = Awaited<ReturnType<typeof iniciar>>;
const instante = (texto: string) => new Date(`${texto}:00-03:00`);
const NOVA_SENHA = 'uma-senha-bem-longa';
const linkDo = (app: App, indice = app.emails.length - 1) => {
  const m = new RegExp(`${URL_BASE}(/convite/[A-Za-z0-9_-]+)`).exec(app.emails[indice]?.texto ?? '');
  assert.ok(m, 'o e-mail tem o link do convite');
  return m[1] as string;
};
const cadastrar = (app: App, cookie: string, dados: Record<string, string>) => app.pedir('/aprovador/moradores', { cookie, corpo: dados });
const CARLA = { nome: 'Carla Menezes', email: 'Carla@Exemplo.com ', apartamento: ' 405 ' };

let app: App;
let helena: string;
let marina: string;
before(async () => {
  app = await iniciar({ condominio: 'Condomínio Jardim das Palmeiras' });
  helena = (await app.entrar('helena@exemplo.com')).cookie;
  marina = (await app.entrar('marina@exemplo.com')).cookie;
});
after(() => { app.fechar(); });

describe('roteiro cadastrar-morador: o Aprovador cadastra, o Morador recebe o convite e entra', () => {
  test('a lista de Moradores mostra Aprovadores e Moradores, todos já com acesso', async () => {
    const { status, texto } = await app.pedir('/aprovador/moradores', { cookie: helena });
    assert.equal(status, 200);
    assert.match(texto, /Marina Duarte/);
    assert.match(texto, /Helena Cardoso/);
    assert.match(texto, /Aprovadores/);
    assert.ok(!texto.includes('Convite pendente'));
    assert.match(texto, /Cadastrar Morador/);
    assert.match(texto, /<a href="\/aprovador\/moradores" class="ativo" aria-current="page">[^]*?<span>Moradores<\/span>/);
  });

  test('a folha de cadastro abre com nome, e-mail e Apartamento', async () => {
    const { texto } = await app.pedir('/aprovador/moradores?cadastrar=1', { cookie: helena });
    assert.match(texto, /<form method="post" action="\/aprovador\/moradores">/);
    assert.match(texto, /name="nome"/);
    assert.match(texto, /name="email"/);
    assert.match(texto, /name="apartamento"/);
    assert.match(texto, /Só quem mora no Condomínio entra no app\./);
  });

  test('cadastrar envia o convite por e-mail e a lista mostra o convite pendente', async () => {
    const r = await cadastrar(app, helena, CARLA);
    assert.equal(r.status, 303);
    assert.equal(r.local, '/aprovador/moradores?feito=cadastrado');
    assert.equal(app.emails.length, 1);
    const email = app.emails[0];
    assert.equal(email?.para, 'carla@exemplo.com');
    assert.equal(email?.assunto, 'Seu convite para agendar a Quadra do Condomínio Jardim das Palmeiras');
    assert.match(email?.texto ?? '', /Helena Cardoso cadastrou você \(Apto 405\)/);
    assert.ok(email?.chaveDeIdempotencia);

    const lista = await app.pedir(r.local as string, { cookie: helena });
    assert.match(lista.texto, /Morador cadastrado\. O convite foi enviado por e-mail\./);
    assert.match(lista.texto, /Carla Menezes/);
    assert.match(lista.texto, /Apto 405/);
    assert.match(lista.texto, /Convite pendente/);
  });

  test('o token é aleatório e só o hash fica guardado, sem aparecer na listagem', async () => {
    const token = linkDo(app).replace('/convite/', '');
    assert.ok(token.length >= 40);
    const guardado = app.db.prepare('SELECT token_hash FROM convites').all() as { token_hash: string }[];
    assert.deepEqual(guardado.map((c) => c.token_hash), [createHash('sha256').update(token).digest('hex')]);
    const tudo = JSON.stringify([app.db.prepare('SELECT * FROM convites').all(), app.db.prepare('SELECT * FROM pessoas').all(), app.db.prepare('SELECT * FROM auditoria').all()]);
    assert.ok(!tudo.includes(token), 'o token não está em nenhuma tabela');
    for (const caminho of ['/aprovador/moradores', '/aprovador/moradores?pessoa=x', '/aprovador/decisoes']) {
      assert.ok(!(await app.pedir(caminho, { cookie: helena })).texto.includes(token), caminho);
    }
  });

  test('antes de aceitar, Carla não entra com nenhuma senha', async () => {
    for (const senha of ['', '!', SENHA, NOVA_SENHA]) {
      const r = await app.pedir('/entrar', { corpo: { email: 'carla@exemplo.com', senha } });
      assert.equal(r.status, 200);
      assert.match(r.texto, /E-mail ou senha incorretos/);
    }
  });

  test('o link abre a página de criar senha com o primeiro nome', async () => {
    const r = await app.pedir(linkDo(app));
    assert.equal(r.status, 200);
    assert.match(r.texto, /Crie sua senha/);
    assert.match(r.texto, /Carla/);
    assert.match(r.texto, /autocomplete="new-password"/);
  });

  test('senha curta ou diferente da confirmação é recusada, e o link continua valendo', async () => {
    const link = linkDo(app);
    const curta = await app.pedir(link, { corpo: { senha: 'curta', confirmacao: 'curta' } });
    assert.equal(curta.status, 422);
    assert.match(curta.texto, /A senha precisa ter pelo menos 10 caracteres\./);
    const diferente = await app.pedir(link, { corpo: { senha: NOVA_SENHA, confirmacao: 'outra-senha-longa' } });
    assert.equal(diferente.status, 422);
    assert.match(diferente.texto, /As senhas não conferem\./);
    assert.equal((await app.pedir(link)).status, 200);
  });

  test('criar a senha entra no app, e depois Carla entra com o próprio e-mail e senha', async () => {
    const link = linkDo(app);
    const r = await app.pedir(link, { corpo: { senha: NOVA_SENHA, confirmacao: NOVA_SENHA } });
    assert.equal(r.status, 303);
    assert.equal(r.local, '/morador/agenda');
    const cookie = r.cookies.map((c) => c.split(';')[0]).join('; ');
    assert.ok(/sid=/.test(cookie));
    assert.equal((await app.pedir('/morador/agenda', { cookie })).status, 200);

    const login = await app.entrar('carla@exemplo.com', NOVA_SENHA);
    assert.equal(login.status, 303);
    assert.equal(login.local, '/morador/agenda');
    const lista = await app.pedir('/aprovador/moradores', { cookie: helena });
    assert.ok(!lista.texto.includes('Convite pendente'));
    assert.match(lista.texto, /Apto 405 · Já entrou no app/);
  });

  test('o link usado uma vez não vale de novo, nem para ver, nem para trocar a senha', async () => {
    const link = linkDo(app);
    for (const r of [await app.pedir(link), await app.pedir(link, { corpo: { senha: 'outra-senha-longa', confirmacao: 'outra-senha-longa' } })]) {
      assert.equal(r.status, 410);
      assert.match(r.texto, /Este convite venceu ou já foi usado\. Peça a um Aprovador para reenviar o convite\./);
    }
    assert.equal((await app.entrar('carla@exemplo.com', 'outra-senha-longa')).status, 200, 'a senha não mudou');
  });

  test('um link inventado recebe a mesma resposta de um convite usado', async () => {
    const inventado = await app.pedir('/convite/' + 'a'.repeat(43));
    const usado = await app.pedir(linkDo(app));
    assert.equal(inventado.status, 410);
    assert.equal(inventado.texto, usado.texto);
    assert.equal((await app.pedir('/convite/%E0%A4%A')).status, 410, 'um % malformado não derruba nada');
  });
});

describe('o cadastro valida e recusa duplicados', () => {
  test('nome, e-mail e Apartamento são obrigatórios, e o que foi digitado volta no formulário', async () => {
    const antes = (app.db.prepare('SELECT COUNT(*) AS n FROM pessoas').get() as { n: number }).n;
    for (const [dados, mensagem] of [
      [{ nome: '', email: 'x@exemplo.com', apartamento: '1' }, 'Informe o nome do Morador.'],
      [{ nome: 'Ana', email: 'sem-arroba', apartamento: '1' }, 'Informe um e-mail válido, como nome@exemplo.com.'],
      [{ nome: 'Ana', email: 'ana@exemplo.com', apartamento: '  ' }, 'Informe o Apartamento. Só quem mora no Condomínio entra no app.']
    ] as const) {
      const r = await cadastrar(app, helena, dados);
      assert.equal(r.status, 422);
      assert.ok(r.texto.includes(mensagem), mensagem);
      assert.match(r.texto, /<form method="post" action="\/aprovador\/moradores">/, 'a folha continua aberta');
      assert.ok(r.texto.includes(`value="${dados.email}"`));
    }
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM pessoas').get() as { n: number }).n, antes);
    assert.equal(app.emails.length, 1, 'nenhum e-mail a mais');
  });

  test('e-mail já cadastrado é recusado, com maiúsculas e espaços também', async () => {
    for (const email of ['marina@exemplo.com', ' MARINA@Exemplo.com ', 'carla@exemplo.com']) {
      const r = await cadastrar(app, helena, { nome: 'Outra Pessoa', email, apartamento: '9' });
      assert.equal(r.status, 422, email);
      assert.match(r.texto, /Já existe uma pessoa cadastrada com esse e-mail\./);
    }
    assert.equal(app.emails.length, 1);
  });

  test('o HTML digitado no nome não vira HTML na lista', async () => {
    const r = await cadastrar(app, helena, { nome: '<script>alert(1)</script>', email: 'xss@exemplo.com', apartamento: '7' });
    assert.equal(r.status, 303);
    const lista = await app.pedir('/aprovador/moradores', { cookie: helena });
    assert.ok(!lista.texto.includes('<script>alert(1)</script>'));
    assert.match(lista.texto, /&lt;script&gt;/);
  });
});

describe('validade e reenvio do convite', () => {
  test('com 7 dias exatos o link aceita; um milissegundo depois recusa', async () => {
    app.relogio.agora = instante('2027-02-01T09:00');
    helena = (await app.entrar('helena@exemplo.com')).cookie;
    await cadastrar(app, helena, { nome: 'Dora Alves', email: 'dora@exemplo.com', apartamento: '501' });
    await cadastrar(app, helena, { nome: 'Edu Lima', email: 'edu@exemplo.com', apartamento: '502' });
    const linkDora = linkDo(app, app.emails.length - 2);
    const linkEdu = linkDo(app, app.emails.length - 1);

    app.relogio.agora = new Date(instante('2027-02-08T09:00').getTime() + 1);
    const tarde = await app.pedir(linkEdu, { corpo: { senha: NOVA_SENHA, confirmacao: NOVA_SENHA } });
    assert.equal(tarde.status, 410);
    assert.equal((await app.pedir(linkEdu)).status, 410);

    app.relogio.agora = instante('2027-02-08T09:00');
    assert.equal((await app.pedir(linkDora)).status, 200);
    const exato = await app.pedir(linkDora, { corpo: { senha: NOVA_SENHA, confirmacao: NOVA_SENHA } });
    assert.equal(exato.status, 303);
  });

  test('o convite vencido aparece na lista e o Aprovador reenvia; o link anterior deixa de valer', async () => {
    app.relogio.agora = new Date(instante('2027-02-08T09:00').getTime() + 1);
    helena = (await app.entrar('helena@exemplo.com')).cookie;
    const lista = await app.pedir('/aprovador/moradores', { cookie: helena });
    assert.match(lista.texto, /Edu Lima/);
    assert.match(lista.texto, /Convite vencido/);

    const edu = (app.db.prepare("SELECT id FROM pessoas WHERE email = 'edu@exemplo.com'").get() as { id: string }).id;
    const folha = await app.pedir(`/aprovador/moradores?pessoa=${edu}`, { cookie: helena });
    assert.match(folha.texto, new RegExp(`action="/aprovador/moradores/${edu}/convite"`));
    assert.match(folha.texto, /Reenviar convite/);

    const antigo = linkDo(app, app.emails.length - 1);
    const antesDoReenvio = app.emails.length;
    const r = await app.pedir(`/aprovador/moradores/${edu}/convite`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 303);
    assert.equal(r.local, '/aprovador/moradores?feito=reenviado');
    assert.equal(app.emails.length, antesDoReenvio + 1, 'um e-mail novo saiu');
    const novo = linkDo(app);
    assert.notEqual(novo, antigo);
    assert.equal(app.emails.at(-1)?.para, 'edu@exemplo.com');
    assert.equal((await app.pedir(antigo)).status, 410, 'o reenvio invalida o link anterior');
    assert.equal((await app.pedir(novo)).status, 200);
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM convites WHERE usado_em IS NULL AND pessoa_id = ?').get(edu) as { n: number }).n, 1);
    const depois = await app.pedir(`/aprovador/moradores?feito=reenviado`, { cookie: helena });
    assert.match(depois.texto, /Convite reenviado por e-mail\./);
  });

  test('quem já aceitou não recebe novo convite, e uma pessoa que não existe dá 404', async () => {
    const carla = (app.db.prepare("SELECT id FROM pessoas WHERE email = 'carla@exemplo.com'").get() as { id: string }).id;
    const antes = app.emails.length;
    const r = await app.pedir(`/aprovador/moradores/${carla}/convite`, { cookie: helena, corpo: {} });
    assert.equal(r.status, 422);
    assert.match(r.texto, /Esta pessoa já entrou no app\./);
    assert.equal((await app.pedir('/aprovador/moradores/nao-existe/convite', { cookie: helena, corpo: {} })).status, 404);
    assert.equal(app.emails.length, antes);
  });
});

describe('o e-mail do convite não saiu', () => {
  test('o Morador fica cadastrado, o Aprovador é avisado e reenvia depois', async () => {
    app.relogio.agora = instante('2027-03-01T09:00');
    helena = (await app.entrar('helena@exemplo.com')).cookie;
    app.emailFalha.ativo = true;
    const antes = app.emails.length;
    const r = await cadastrar(app, helena, { nome: 'Fábio Reis', email: 'fabio@exemplo.com', apartamento: '601' });
    assert.equal(r.status, 303);
    assert.equal(r.local, '/aprovador/moradores?feito=sem-email');
    assert.equal(app.emails.length, antes);
    const lista = await app.pedir(r.local as string, { cookie: helena });
    assert.match(lista.texto, /Morador cadastrado, mas o e-mail do convite não saiu\. Abra o Morador e use Reenviar convite\./);
    assert.match(lista.texto, /Fábio Reis/);

    app.emailFalha.ativo = false;
    const id = (app.db.prepare("SELECT id FROM pessoas WHERE email = 'fabio@exemplo.com'").get() as { id: string }).id;
    assert.equal((await app.pedir(`/aprovador/moradores/${id}/convite`, { cookie: helena, corpo: {} })).local, '/aprovador/moradores?feito=reenviado');
    assert.equal(app.emails.at(-1)?.para, 'fabio@exemplo.com');
    assert.equal((await app.pedir(linkDo(app))).status, 200);
  });
});

describe('só o Aprovador cadastra e reenvia, e o servidor recusa o resto', () => {
  test('o Morador não cadastra nem reenvia, e nada muda', async () => {
    app.relogio.agora = instante('2026-12-28T09:00');
    marina = (await app.entrar('marina@exemplo.com')).cookie;
    const pessoas = (app.db.prepare('SELECT COUNT(*) AS n FROM pessoas').get() as { n: number }).n;
    const emails = app.emails.length;
    const r = await cadastrar(app, marina, { nome: 'Intruso', email: 'intruso@exemplo.com', apartamento: '1' });
    assert.equal(r.status, 403);
    assert.match(r.texto, /Só um Aprovador pode cadastrar Moradores\./);
    const id = (app.db.prepare("SELECT id FROM pessoas WHERE email = 'fabio@exemplo.com'").get() as { id: string }).id;
    const reenvio = await app.pedir(`/aprovador/moradores/${id}/convite`, { cookie: marina, corpo: {} });
    assert.equal(reenvio.status, 403);
    assert.match(reenvio.texto, /Só um Aprovador pode reenviar convites\./);
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM pessoas').get() as { n: number }).n, pessoas);
    assert.equal(app.emails.length, emails);
  });

  test('o Morador não vê a lista, e sem sessão vai para /entrar', async () => {
    assert.equal((await app.pedir('/aprovador/moradores', { cookie: marina })).local, '/morador/agenda');
    assert.equal((await app.pedir('/aprovador/moradores')).local, '/entrar');
    assert.equal((await app.pedir('/aprovador/moradores', { corpo: { nome: 'x' } })).local, '/entrar');
  });

  test('sem a origem do app o POST é recusado', async () => {
    helena = (await app.entrar('helena@exemplo.com')).cookie;
    const r = await app.pedir('/aprovador/moradores', { cookie: helena, corpo: { nome: 'Gabi', email: 'gabi@exemplo.com', apartamento: '2' }, origem: null });
    assert.equal(r.status, 403);
    assert.equal(app.db.prepare("SELECT 1 FROM pessoas WHERE email = 'gabi@exemplo.com'").get(), undefined);
  });

  test('o Aprovador sem Apartamento (Wagner) também cadastra', async () => {
    const wagner = (await app.entrar('wagner@exemplo.com')).cookie;
    const r = await cadastrar(app, wagner, { nome: 'Hugo Sá', email: 'hugo@exemplo.com', apartamento: '33' });
    assert.equal(r.status, 303);
    assert.match(app.emails.at(-1)?.texto ?? '', /Wagner Teixeira cadastrou você/);
  });

  test('o estado do convite e a pessoa não vêm do formulário: um campo "aprovador" ou "senha" é ignorado', async () => {
    const r = await app.pedir('/aprovador/moradores', { cookie: helena, corpo: { nome: 'Iara Dias', email: 'iara@exemplo.com', apartamento: '44', aprovador: '1', senha: 'definida-pelo-form', senha_hash: 'x' } });
    assert.equal(r.status, 303);
    const p = app.db.prepare("SELECT aprovador, senha_hash FROM pessoas WHERE email = 'iara@exemplo.com'").get() as { aprovador: number; senha_hash: string };
    assert.equal(p.aprovador, 0);
    assert.equal((await app.entrar('iara@exemplo.com', 'definida-pelo-form')).status, 200);
  });
});

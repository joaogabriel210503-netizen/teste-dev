// Limites de abuso no servidor: rate limit, tipo e tamanho do que chega, e o que acontece depois do tempo.
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import type { Limites } from '../../src/limitador.ts';
import { iniciar, SENHA } from './ajuda.ts';

type App = Awaited<ReturnType<typeof iniciar>>;
let app: App;
afterEach(() => { app.fechar(); });

const errar = (a: App, email: string, cabecalhos?: Record<string, string>) => a.pedir('/entrar', { corpo: { email, senha: 'senha-errada-qualquer' }, cabecalhos });
const adiante = (a: App, ms: number) => { a.relogio.agora = new Date(a.relogio.agora.getTime() + ms); };
const MINUTO = 60_000;

describe('login: falhas demais travam a conta e o IP', () => {
  test('5 senhas erradas travam o e-mail naquele IP, até com a senha certa, e o tempo libera', async () => {
    app = await iniciar();
    for (let i = 0; i < 5; i++) assert.equal((await errar(app, 'marina@exemplo.com')).status, 200);
    const travada = await app.pedir('/entrar', { corpo: { email: 'marina@exemplo.com', senha: SENHA } });
    assert.equal(travada.status, 429);
    assert.equal(travada.cookies.length, 0, 'travada não abre sessão nem com a senha certa');
    assert.ok(Number(travada.cabecalhos.get('retry-after')) > 0, 'diz quanto esperar');
    assert.doesNotMatch(travada.texto, /senha-errada|marina@exemplo/, 'a resposta não repete o que foi digitado');

    adiante(app, 15 * MINUTO + 1000);
    assert.equal((await app.pedir('/entrar', { corpo: { email: 'marina@exemplo.com', senha: SENHA } })).status, 303);
  });

  test('entrar certo zera a contagem: 4 erros, 1 acerto e mais 4 erros não travam', async () => {
    app = await iniciar();
    for (let i = 0; i < 4; i++) await errar(app, 'marina@exemplo.com');
    assert.equal((await app.pedir('/entrar', { corpo: { email: 'marina@exemplo.com', senha: SENHA } })).status, 303);
    for (let i = 0; i < 4; i++) assert.equal((await errar(app, 'marina@exemplo.com')).status, 200);
    assert.equal((await app.pedir('/entrar', { corpo: { email: 'marina@exemplo.com', senha: SENHA } })).status, 303);
  });

  test('e-mail que não existe trava igual: o travamento não revela quem tem conta', async () => {
    app = await iniciar();
    for (let i = 0; i < 5; i++) await errar(app, 'ninguem@exemplo.com');
    const inexistente = await errar(app, 'ninguem@exemplo.com');
    for (let i = 0; i < 5; i++) await errar(app, 'teodoro@exemplo.com');
    const existente = await errar(app, 'teodoro@exemplo.com');
    assert.equal(inexistente.status, 429);
    assert.equal(existente.status, 429);
    assert.equal(inexistente.texto, existente.texto);
  });

  test('e-mail com outra caixa ou espaços cai na mesma conta travada', async () => {
    app = await iniciar();
    for (let i = 0; i < 5; i++) await errar(app, 'marina@exemplo.com');
    assert.equal((await errar(app, '  MARINA@Exemplo.com ')).status, 429);
  });

  test('um IP que erra com muitos e-mails diferentes é travado, e outro e-mail já nasce travado', async () => {
    app = await iniciar();
    for (let i = 0; i < 30; i++) await errar(app, `pessoa${i}@exemplo.com`);
    const r = await app.pedir('/entrar', { corpo: { email: 'helena@exemplo.com', senha: SENHA } });
    assert.equal(r.status, 429);
    adiante(app, 15 * MINUTO + 1000);
    assert.equal((await app.pedir('/entrar', { corpo: { email: 'helena@exemplo.com', senha: SENHA } })).status, 303);
  });

  test('sem proxy confiável, X-Forwarded-For é ignorado: trocar o cabeçalho não escapa do travamento', async () => {
    app = await iniciar();
    for (let i = 0; i < 5; i++) await errar(app, 'marina@exemplo.com', { 'x-forwarded-for': `10.0.0.${i}` });
    assert.equal((await errar(app, 'marina@exemplo.com', { 'x-forwarded-for': '10.9.9.9' })).status, 429);
  });

  test('com proxy confiável, o IP é o último de X-Forwarded-For: outro IP não herda o travamento', async () => {
    app = await iniciar({}, { confiarProxy: true });
    for (let i = 0; i < 5; i++) await errar(app, 'marina@exemplo.com', { 'x-forwarded-for': '203.0.113.7' });
    assert.equal((await errar(app, 'marina@exemplo.com', { 'x-forwarded-for': '203.0.113.7' })).status, 429);
    assert.equal((await errar(app, 'marina@exemplo.com', { 'x-forwarded-for': '203.0.113.8' })).status, 200);
    // quem forja a ponta esquerda da lista não muda o IP que vale: o último é o do proxy
    assert.equal((await errar(app, 'marina@exemplo.com', { 'x-forwarded-for': '198.51.100.1, 203.0.113.7' })).status, 429);
  });
});

describe('POSTs por IP', () => {
  test('além do limite o servidor responde 429 com Retry-After, GET segue livre, e passa o tempo volta', async () => {
    app = await iniciar({}, { limites: { postPorIp: { max: 5, janelaMs: MINUTO } } as Partial<Limites> });
    for (let i = 0; i < 5; i++) assert.equal((await app.pedir('/sair', { corpo: {} })).status, 303);
    const r = await app.pedir('/sair', { corpo: {} });
    assert.equal(r.status, 429);
    assert.ok(Number(r.cabecalhos.get('retry-after')) >= 1);
    assert.equal((await app.pedir('/entrar')).status, 200, 'GET não conta');
    adiante(app, MINUTO + 1000);
    assert.equal((await app.pedir('/sair', { corpo: {} })).status, 303);
  });

  test('o limite vale antes de qualquer outra checagem: uma rajada de POSTs sem origem também é cortada', async () => {
    app = await iniciar({}, { limites: { postPorIp: { max: 3, janelaMs: MINUTO } } as Partial<Limites> });
    for (let i = 0; i < 3; i++) assert.equal((await app.pedir('/sair', { corpo: {}, origem: null })).status, 403);
    assert.equal((await app.pedir('/sair', { corpo: {}, origem: null })).status, 429);
  });
});

describe('convites por e-mail: o envio é limitado', () => {
  test('cada Aprovador cadastra no máximo N pessoas por hora, e o excesso nem é cadastrado', async () => {
    app = await iniciar({}, { limites: { conviteEmailPorAprovador: { max: 3, janelaMs: 60 * MINUTO } } as Partial<Limites> });
    const wagner = (await app.entrar('wagner@exemplo.com')).cookie;
    for (let i = 0; i < 3; i++) assert.equal((await app.pedir('/aprovador/moradores', { cookie: wagner, corpo: { nome: `Pessoa ${i}`, email: `p${i}@exemplo.com`, apartamento: `${i + 1}` } })).status, 303);
    const enviados = app.emails.length;
    const r = await app.pedir('/aprovador/moradores', { cookie: wagner, corpo: { nome: 'Excesso', email: 'excesso@exemplo.com', apartamento: '9' } });
    assert.equal(r.status, 429);
    assert.equal(app.emails.length, enviados, 'nenhum e-mail a mais saiu');
    assert.equal(app.db.prepare("SELECT 1 FROM pessoas WHERE email = 'excesso@exemplo.com'").get(), undefined);
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    assert.equal((await app.pedir('/aprovador/moradores', { cookie: helena, corpo: { nome: 'Outro', email: 'outro@exemplo.com', apartamento: '8' } })).status, 303, 'o limite é de cada Aprovador');
    adiante(app, 60 * MINUTO + 1000);
    assert.equal((await app.pedir('/aprovador/moradores', { cookie: wagner, corpo: { nome: 'Excesso', email: 'excesso@exemplo.com', apartamento: '9' } })).status, 303);
  });

  test('a mesma pessoa recebe no máximo 3 reenvios por hora, para ninguém ser enchido de e-mail', async () => {
    app = await iniciar();
    const wagner = (await app.entrar('wagner@exemplo.com')).cookie;
    await app.pedir('/aprovador/moradores', { cookie: wagner, corpo: { nome: 'Pedro Lima', email: 'pedro@exemplo.com', apartamento: '909' } });
    const id = (app.db.prepare("SELECT id FROM pessoas WHERE email = 'pedro@exemplo.com'").get() as { id: string }).id;
    const reenviar = (cookie: string | undefined) => app.pedir(`/aprovador/moradores/${id}/convite`, { cookie, corpo: {} });
    for (let i = 0; i < 3; i++) assert.equal((await reenviar(wagner)).status, 303);
    const enviados = app.emails.length;
    const convites = (app.db.prepare('SELECT COUNT(*) AS n FROM convites').get() as { n: number }).n;
    assert.equal((await reenviar(wagner)).status, 429);
    const helena = (await app.entrar('helena@exemplo.com')).cookie;
    assert.equal((await reenviar(helena)).status, 429, 'trocar de Aprovador não contorna o limite da pessoa');
    assert.equal(app.emails.length, enviados);
    assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM convites').get() as { n: number }).n, convites, 'o link vigente não foi trocado');
    adiante(app, 60 * MINUTO + 1000);
    assert.equal((await reenviar(wagner)).status, 303);
  });

  test('um Morador recusado por permissão continua levando 403, não 429', async () => {
    app = await iniciar({}, { limites: { conviteEmailPorAprovador: { max: 1, janelaMs: 60 * MINUTO } } as Partial<Limites> });
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    for (let i = 0; i < 3; i++) assert.equal((await app.pedir('/aprovador/moradores', { cookie: marina, corpo: { nome: 'X', email: `x${i}@exemplo.com`, apartamento: '1' } })).status, 403);
  });
});

describe('links de convite: adivinhar é travado', () => {
  test('depois de N tentativas por IP, o link, certo ou errado, recebe 429', async () => {
    app = await iniciar({}, { limites: { conviteTentativasPorIp: { max: 3, janelaMs: 15 * MINUTO } } as Partial<Limites> });
    for (let i = 0; i < 3; i++) assert.equal((await app.pedir(`/convite/chute-${i}`)).status, 410);
    assert.equal((await app.pedir('/convite/chute-novo')).status, 429);
    assert.equal((await app.pedir('/convite/chute-novo', { corpo: { senha: 'uma-senha-bem-longa', confirmacao: 'uma-senha-bem-longa' } })).status, 429);
    adiante(app, 15 * MINUTO + 1000);
    assert.equal((await app.pedir('/convite/chute-novo')).status, 410);
  });
});

describe('o que chega no POST: tipo e tamanho', () => {
  test('só formulário comum: JSON, multipart, texto e sem tipo levam 415 e não mudam nada', async () => {
    app = await iniciar();
    const wagner = (await app.entrar('wagner@exemplo.com')).cookie;
    const antes = JSON.stringify(app.db.prepare('SELECT * FROM pessoas ORDER BY rowid').all());
    for (const tipo of ['application/json', 'multipart/form-data; boundary=x', 'text/plain', null]) {
      const r = await app.pedir('/aprovador/moradores', { cookie: wagner, corpoBruto: 'nome=Z&email=z@exemplo.com&apartamento=1', tipo });
      assert.equal(r.status, 415, String(tipo));
    }
    const json = await app.pedir('/aprovador/moradores', { cookie: wagner, corpoBruto: '{"nome":"Z","email":"z@exemplo.com","apartamento":"1"}', tipo: 'application/json' });
    assert.equal(json.status, 415);
    assert.equal(JSON.stringify(app.db.prepare('SELECT * FROM pessoas ORDER BY rowid').all()), antes);
  });

  test('o tipo de formulário vale com charset e em qualquer caixa', async () => {
    app = await iniciar();
    for (const tipo of ['application/x-www-form-urlencoded; charset=UTF-8', 'Application/X-WWW-Form-Urlencoded']) {
      assert.equal((await app.pedir('/sair', { corpoBruto: '', tipo })).status, 303, tipo);
    }
  });

  test('a origem errada continua dando 403, antes do tipo', async () => {
    app = await iniciar();
    assert.equal((await app.pedir('/sair', { corpoBruto: '', tipo: 'application/json', origem: null })).status, 403);
  });

  test('corpo grande demais: 413, tanto pelo tamanho declarado quanto pelo que de fato chega', async () => {
    app = await iniciar();
    const wagner = (await app.entrar('wagner@exemplo.com')).cookie;
    const grande = `nome=${'a'.repeat(20_000)}`;
    assert.equal((await app.pedir('/aprovador/moradores', { cookie: wagner, corpoBruto: grande })).status, 413);
    assert.equal(app.db.prepare("SELECT 1 FROM pessoas WHERE nome LIKE 'aaaa%'").get(), undefined);
  });

  test('campos demais ou um valor enorme: 413', async () => {
    app = await iniciar();
    const muitos = Array.from({ length: 41 }, (_, i) => `c${i}=1`).join('&');
    assert.equal((await app.pedir('/entrar', { corpoBruto: muitos })).status, 413);
    assert.equal((await app.pedir('/entrar', { corpoBruto: `email=a@b.co&senha=${'x'.repeat(8193)}` })).status, 413);
    assert.equal((await app.pedir('/entrar', { corpoBruto: `email=a@b.co&senha=${'x'.repeat(8192)}` })).status, 200, 'no limite ainda vale');
  });

  test('o limite de campos vale também para quem tem sessão e papel certo', async () => {
    app = await iniciar();
    const marina = (await app.entrar('marina@exemplo.com')).cookie;
    const muitos = Array.from({ length: 41 }, (_, i) => `c${i}=1`).join('&');
    assert.equal((await app.pedir('/morador/agendar', { cookie: marina, corpoBruto: muitos })).status, 413);
  });
});

describe('login: ataque espalhado por muitos IPs contra uma conta só', () => {
  const doIp = (n: number) => ({ 'x-forwarded-for': `10.1.${Math.floor(n / 200)}.${n % 200}` });

  test('falhas de IPs diferentes somam por e-mail: depois de 30, até um IP novo com a senha certa é travado', async () => {
    app = await iniciar({}, { confiarProxy: true });
    for (let i = 0; i < 30; i++) assert.equal((await errar(app, 'marina@exemplo.com', doIp(i))).status, 200);
    const travada = await app.pedir('/entrar', { corpo: { email: 'marina@exemplo.com', senha: SENHA }, cabecalhos: doIp(99) });
    assert.equal(travada.status, 429);
    assert.equal(travada.cookies.length, 0);
    // Outra conta, do mesmo IP novo, segue livre.
    assert.equal((await app.pedir('/entrar', { corpo: { email: 'teodoro@exemplo.com', senha: SENHA }, cabecalhos: doIp(99) })).status, 303);

    adiante(app, 60 * MINUTO + 1000);
    assert.equal((await app.pedir('/entrar', { corpo: { email: 'marina@exemplo.com', senha: SENHA }, cabecalhos: doIp(99) })).status, 303);
  });
});

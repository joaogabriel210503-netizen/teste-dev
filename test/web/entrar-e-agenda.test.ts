import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar } from './ajuda.ts';

let app: Awaited<ReturnType<typeof iniciar>>;
before(async () => { app = await iniciar(); });
after(() => { app.fechar(); });

describe('entrar', () => {
  test('Morador com e-mail e senha corretos cai na agenda, com cookie de sessão protegido', async () => {
    const r = await app.entrar('marina@exemplo.com');
    assert.equal(r.status, 303);
    assert.equal(r.local, '/morador/agenda');
    const cookie = r.cookies[0] ?? '';
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
  });

  test('o e-mail não diferencia maiúsculas nem espaços nas pontas', async () => {
    const r = await app.entrar('  Marina@Exemplo.com ');
    assert.equal(r.local, '/morador/agenda');
  });

  test('Aprovador autentica e vai para a tela inicial do Aprovador', async () => {
    const r = await app.entrar('helena@exemplo.com');
    assert.equal(r.status, 303);
    assert.equal(r.local, '/aprovador/pendentes');
  });

  test('senha errada mostra erro claro e não abre sessão', async () => {
    const r = await app.entrar('marina@exemplo.com', 'errada');
    assert.equal(r.status, 200);
    assert.match(r.texto, /E-mail ou senha incorretos/);
    assert.equal(r.cookies.length, 0);
  });

  test('e-mail desconhecido mostra a mesma mensagem da senha errada', async () => {
    const desconhecido = await app.entrar('ninguem@exemplo.com');
    const errada = await app.entrar('marina@exemplo.com', 'errada');
    assert.match(desconhecido.texto, /E-mail ou senha incorretos/);
    assert.equal(desconhecido.cookies.length, 0);
    const mensagem = (t: string) => /<p class="erro-geral"[^>]*>(.*?)<\/p>/s.exec(t)?.[1];
    assert.equal(mensagem(desconhecido.texto), mensagem(errada.texto));
  });

  test('quem não tem Apartamento nem papel de Aprovador não tem acesso, mesmo com a senha certa', async () => {
    const r = await app.entrar('visitante@exemplo.com');
    assert.equal(r.status, 200);
    assert.match(r.texto, /não tem acesso ao app/);
    assert.equal(r.cookies.length, 0);
  });

  test('o e-mail digitado volta no formulário sem virar HTML', async () => {
    const r = await app.entrar('"><script>alert(1)</script>', 'x');
    assert.ok(!r.texto.includes('<script>alert(1)</script>'));
  });

  test('um POST sem a origem do próprio app é recusado', async () => {
    const r = await app.pedir('/entrar', { corpo: { email: 'marina@exemplo.com', senha: 'senha-de-teste-123' }, origem: null });
    assert.equal(r.status, 403);
    const de_fora = await app.pedir('/entrar', { corpo: { email: 'marina@exemplo.com', senha: 'senha-de-teste-123' }, origem: 'https://outro-site.com' });
    assert.equal(de_fora.status, 403);
  });

  test('sair encerra a sessão no servidor', async () => {
    const { cookie } = await app.entrar('marina@exemplo.com');
    assert.equal((await app.pedir('/morador/agenda', { cookie })).status, 200);
    const saiu = await app.pedir('/sair', { cookie, corpo: {} });
    assert.equal(saiu.local, '/entrar');
    assert.equal((await app.pedir('/morador/agenda', { cookie })).status, 303);
  });
});

describe('agenda do Morador', () => {
  test('sem sessão, a agenda leva a /entrar', async () => {
    const r = await app.pedir('/morador/agenda');
    assert.equal(r.status, 303);
    assert.equal(r.local, '/entrar');
  });

  test('um cookie inventado não vale como sessão', async () => {
    const r = await app.pedir('/morador/agenda', { cookie: 'sid=inventado' });
    assert.equal(r.local, '/entrar');
  });

  test('lista os Blocos de 08:00 a 21:30 e as faixas "Fechada até 8h" e "Fechada a partir das 22h"', async () => {
    const { cookie } = await app.entrar('marina@exemplo.com');
    const { texto } = await app.pedir('/morador/agenda', { cookie });
    assert.match(texto, /Fechada até 8h/);
    assert.match(texto, /Fechada a partir das 22h/);
    assert.match(texto, /class="mo-hora num">08:00</);
    assert.match(texto, /class="mo-hora num">21:30</);
    assert.ok(!texto.includes('>22:00<'));
    assert.ok(!texto.includes('>07:30<'));
  });

  test('hoje, às 09:00, os Blocos das 08:00 e 08:30 estão encerrados e os demais livres', async () => {
    const { cookie } = await app.entrar('marina@exemplo.com');
    const { texto } = await app.pedir('/morador/agenda', { cookie });
    assert.equal(texto.match(/Encerrado/g)?.length, 2);
    assert.equal(texto.match(/mo-txt">Livre</g)?.length, 26);
    assert.match(texto, /segunda-feira, 28 de dez/);
  });

  test('só oferece os dias da Janela: de hoje até 30 dias à frente', async () => {
    const { cookie } = await app.entrar('marina@exemplo.com');
    const ultimo = await app.pedir('/morador/agenda?dia=2027-01-27', { cookie });
    assert.match(ultimo.texto, /quarta-feira, 27 de jan/);
    const alem = await app.pedir('/morador/agenda?dia=2027-01-28', { cookie });
    assert.match(alem.texto, /segunda-feira, 28 de dez/, 'um dia fora da Janela cai em hoje');
    const passado = await app.pedir('/morador/agenda?dia=2026-12-27', { cookie });
    assert.match(passado.texto, /segunda-feira, 28 de dez/);
    const lixo = await app.pedir('/morador/agenda?dia=banana', { cookie });
    assert.equal(lixo.status, 200);
  });

  test('a faixa mostra uma semana por vez e a navegação respeita as pontas da Janela', async () => {
    const { cookie } = await app.entrar('marina@exemplo.com');
    const primeira = await app.pedir('/morador/agenda', { cookie });
    assert.match(primeira.texto, /28\/12 a 03\/01/);
    assert.match(primeira.texto, /aria-label="Semana anterior" aria-disabled="true"/);
    const ultima = await app.pedir('/morador/agenda?dia=2027-01-27', { cookie });
    assert.match(ultima.texto, /25\/01 a 27\/01/);
    assert.match(ultima.texto, /aria-label="Próxima semana" aria-disabled="true"/);
  });

  test('o Aprovador não abre a agenda do Morador (não há papel de Morador ativo)', async () => {
    const { cookie } = await app.entrar('helena@exemplo.com');
    const r = await app.pedir('/morador/agenda', { cookie });
    assert.equal(r.status, 303);
    assert.equal(r.local, '/aprovador/pendentes');
  });

  test('o Morador não abre a tela do Aprovador', async () => {
    const { cookie } = await app.entrar('marina@exemplo.com');
    const r = await app.pedir('/aprovador/pendentes', { cookie });
    assert.equal(r.status, 303);
    assert.equal(r.local, '/morador/agenda');
  });
});

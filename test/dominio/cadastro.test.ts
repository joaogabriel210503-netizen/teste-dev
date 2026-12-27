import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { conviteVenceu, emailDoConvite, validarCadastro, validarMudancaDePapel, validarSenhaNova, vencimentoDoConvite } from '../../src/dominio/cadastro.ts';

describe('cadastro de Morador', () => {
  test('nome, e-mail e Apartamento válidos passam, sem espaços sobrando e com o e-mail em minúsculas', () => {
    assert.deepEqual(validarCadastro({ nome: '  Carla   Menezes ', email: ' Carla@Exemplo.COM ', apartamento: ' 405 ' }),
      { ok: true, nome: 'Carla Menezes', email: 'carla@exemplo.com', apartamento: '405' });
  });

  test('cada campo é obrigatório, com a mensagem do protótipo, na ordem nome, e-mail, Apartamento', () => {
    const erro = (d: Parameters<typeof validarCadastro>[0]) => { const r = validarCadastro(d); return r.ok ? null : [r.erro, r.mensagem]; };
    assert.deepEqual(erro({ nome: '', email: '', apartamento: '' }), ['nome', 'Informe o nome do Morador.']);
    assert.deepEqual(erro({ nome: '   ', email: 'a@b.co', apartamento: '1' }), ['nome', 'Informe o nome do Morador.']);
    assert.deepEqual(erro({ nome: 'Ana', email: '', apartamento: '' }), ['email', 'Informe um e-mail válido, como nome@exemplo.com.']);
    assert.deepEqual(erro({ nome: 'Ana', email: 'ana@semponto', apartamento: '1' }), ['email', 'Informe um e-mail válido, como nome@exemplo.com.']);
    assert.deepEqual(erro({ nome: 'Ana', email: 'a na@b.co', apartamento: '1' }), ['email', 'Informe um e-mail válido, como nome@exemplo.com.']);
    assert.deepEqual(erro({ nome: 'Ana', email: 'ana@b.co', apartamento: '  ' }), ['apartamento', 'Informe o Apartamento. Só quem mora no Condomínio entra no app.']);
  });

  test('o e-mail é um endereço só: lista, "Nome <endereço>" e aspas não passam', () => {
    for (const email of ['a@b.co,c@d.co', 'a@b.co;c@d.co', 'Ana <a@b.co>', '"ana"@b.co', 'a@b.co>']) {
      assert.equal(validarCadastro({ nome: 'Ana', email, apartamento: '1' }).ok, false, email);
    }
    assert.equal(validarCadastro({ nome: 'Ana', email: 'ana.souza+quadra@sub.exemplo.com.br', apartamento: '1' }).ok, true);
  });

  test('quebra de linha no nome não passa para o e-mail: vira espaço', () => {
    const r = validarCadastro({ nome: 'Ana\r\nBcc: x@y.z', email: 'ana@b.co', apartamento: '1' });
    assert.ok(r.ok);
    assert.equal(r.nome, 'Ana Bcc: x@y.z');
  });

  test('tamanhos máximos', () => {
    assert.equal(validarCadastro({ nome: 'a'.repeat(100), email: 'ana@b.co', apartamento: '1' }).ok, true);
    assert.equal(validarCadastro({ nome: 'a'.repeat(101), email: 'ana@b.co', apartamento: '1' }).ok, false);
    assert.equal(validarCadastro({ nome: 'Ana', email: `${'a'.repeat(250)}@b.co`, apartamento: '1' }).ok, false);
    assert.equal(validarCadastro({ nome: 'Ana', email: 'ana@b.co', apartamento: '1'.repeat(21) }).ok, false);
  });
});

describe('validade do convite: 7 dias', () => {
  const criado = new Date('2026-12-28T09:00:00-03:00');
  const vence = vencimentoDoConvite(criado);

  test('vence 7 dias depois de criado', () => {
    assert.equal(vence.toISOString(), new Date('2027-01-04T09:00:00-03:00').toISOString());
  });

  test('com 7 dias exatos ainda vale; um milissegundo depois, venceu', () => {
    assert.equal(conviteVenceu(vence, vence), false);
    assert.equal(conviteVenceu(vence, new Date(vence.getTime() + 1)), true);
    assert.equal(conviteVenceu(vence, new Date(vence.getTime() - 1)), false);
  });
});

describe('senha nova', () => {
  test('10 caracteres ou mais e igual à confirmação', () => {
    assert.deepEqual(validarSenhaNova('uma-senha-boa', 'uma-senha-boa'), { ok: true });
  });
  test('curta, diferente da confirmação ou longa demais', () => {
    assert.deepEqual(validarSenhaNova('curta', 'curta'), { ok: false, mensagem: 'A senha precisa ter pelo menos 10 caracteres.' });
    assert.deepEqual(validarSenhaNova('uma-senha-boa', 'outra-senha-boa'), { ok: false, mensagem: 'As senhas não conferem.' });
    assert.equal(validarSenhaNova('a'.repeat(128), 'a'.repeat(128)).ok, true);
    assert.deepEqual(validarSenhaNova('a'.repeat(129), 'a'.repeat(129)), { ok: false, mensagem: 'A senha pode ter até 128 caracteres.' });
    assert.equal(validarSenhaNova('', '').ok, false);
  });
});

describe('e-mail do convite', () => {
  const email = emailDoConvite({ nome: 'Carla Menezes', apartamento: '405', convidadoPor: 'Helena Cardoso', condominio: 'Condomínio Jardim das Palmeiras', link: 'https://quadra.exemplo.com.br/convite/abc123' });

  test('traz o nome do Condomínio, quem convidou, o Apartamento, a validade e o link, uma vez só', () => {
    assert.equal(email.assunto, 'Seu convite para agendar a Quadra do Condomínio Jardim das Palmeiras');
    assert.match(email.texto, /^Olá, Carla\./);
    assert.match(email.texto, /Helena Cardoso cadastrou você \(Apto 405\) para agendar a Quadra do Condomínio Jardim das Palmeiras/);
    assert.match(email.texto, /vale por 7 dias e só pode ser usado uma vez/);
    assert.equal(email.texto.split('https://quadra.exemplo.com.br/convite/abc123').length - 1, 1);
    assert.match(email.texto, /Se você não esperava este convite, ignore este e-mail\./);
  });
});

describe('dar e tirar o papel de Aprovador', () => {
  test('dar o papel a outra pessoa vale; tirar o papel de outra pessoa vale', () => {
    assert.deepEqual(validarMudancaDePapel({ atorId: 'a', alvoId: 'b', dar: true }), { pode: true });
    assert.deepEqual(validarMudancaDePapel({ atorId: 'a', alvoId: 'b', dar: false }), { pode: true });
  });

  test('ninguém tira o próprio papel: outro Aprovador precisa fazer isso', () => {
    assert.deepEqual(validarMudancaDePapel({ atorId: 'a', alvoId: 'a', dar: false }),
      { pode: false, motivo: 'Você não pode tirar o próprio papel. Peça a outro Aprovador.' });
  });

  test('dar o papel a si mesmo, quem já o tem, não muda nada e não é um erro', () => {
    assert.deepEqual(validarMudancaDePapel({ atorId: 'a', alvoId: 'a', dar: true }), { pode: true });
  });
});

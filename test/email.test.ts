import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { emailPorResend } from '../src/email.ts';

type Chamada = { url: string; init: RequestInit };
const falso = (resposta: Response | Error) => {
  const chamadas: Chamada[] = [];
  const fetchFalso = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    if (resposta instanceof Error) throw resposta;
    return resposta;
  }) as unknown as typeof fetch;
  return { chamadas, fetchFalso };
};
const mensagem = { para: 'carla@exemplo.com', assunto: 'Assunto', texto: 'Corpo com link https://x/convite/SEGREDO', chaveDeIdempotencia: 'convite-1' };

describe('envio de e-mail pelo Resend', () => {
  test('faz um POST com a chave, o remetente, o destinatário e a chave de idempotência', async () => {
    const { chamadas, fetchFalso } = falso(new Response(JSON.stringify({ id: 'x' }), { status: 200 }));
    await emailPorResend({ chave: 're_chave_secreta', de: 'Jogo Marcado <quadra@exemplo.com.br>' }, fetchFalso)(mensagem);
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0]?.url, 'https://api.resend.com/emails');
    assert.equal(chamadas[0]?.init.method, 'POST');
    assert.deepEqual(chamadas[0]?.init.headers, { authorization: 'Bearer re_chave_secreta', 'content-type': 'application/json', 'idempotency-key': 'convite-1' });
    assert.deepEqual(JSON.parse(chamadas[0]?.init.body as string), { from: 'Jogo Marcado <quadra@exemplo.com.br>', to: ['carla@exemplo.com'], subject: 'Assunto', text: mensagem.texto });
  });

  test('uma resposta de erro vira uma falha que não leva o corpo, o destinatário nem a chave', async () => {
    const { fetchFalso } = falso(new Response('{"message":"carla@exemplo.com re_chave_secreta"}', { status: 422 }));
    await assert.rejects(emailPorResend({ chave: 're_chave_secreta', de: 'a@b.co' }, fetchFalso)(mensagem), (erro: Error) => {
      assert.match(erro.message, /422/);
      assert.ok(!/carla|re_chave|SEGREDO/.test(erro.message));
      return true;
    });
  });

  test('uma falha de rede vira falha sem vazar o link', async () => {
    const { fetchFalso } = falso(new Error('ECONNRESET https://x/convite/SEGREDO'));
    await assert.rejects(emailPorResend({ chave: 'k', de: 'a@b.co' }, fetchFalso)(mensagem), (erro: Error) => {
      assert.ok(!/SEGREDO/.test(erro.message));
      return true;
    });
  });

  test('a chave de idempotência é opcional', async () => {
    const { chamadas, fetchFalso } = falso(new Response('{}', { status: 200 }));
    await emailPorResend({ chave: 'k', de: 'a@b.co' }, fetchFalso)({ para: 'a@b.co', assunto: 's', texto: 't' });
    assert.ok(!('idempotency-key' in (chamadas[0]?.init.headers as Record<string, string>)));
  });
});

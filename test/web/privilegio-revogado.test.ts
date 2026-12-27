// Quem perde o papel enquanto o corpo do pedido ainda está chegando não o usa: o papel vale no momento da ação.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { iniciar, semear } from './ajuda.ts';

type App = Awaited<ReturnType<typeof iniciar>>;
let app: App;
afterEach(() => { app.fechar(); });

/** Abre o POST e manda só os cabeçalhos; o corpo sai quando `terminar` é chamado. */
function pedidoLento(a: App, caminho: string, cookie: string, corpo: string) {
  const req = http.request(a.base + caminho, {
    method: 'POST',
    headers: { cookie, origin: a.base, 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(Buffer.byteLength(corpo)) }
  });
  const resposta = new Promise<number>((ok, falha) => { req.on('response', (r) => { r.resume(); ok(r.statusCode ?? 0); }); req.on('error', falha); });
  req.flushHeaders();
  const esperar = new Promise((ok) => setTimeout(ok, 100));
  return { esperar, resposta, terminar: () => { req.end(corpo); return resposta; } };
}

test('Aprovador rebaixado no meio do pedido não consegue recusar', async () => {
  app = await iniciar();
  const id = semear(app.db, { email: 'marina@exemplo.com', inicio: '2026-12-30T14:00:00-03:00', fim: '2026-12-30T18:00:00-03:00', estado: 'pendente', justificativa: 'Festa', prazo: '2026-12-29T14:00:00-03:00' });
  const { cookie } = await app.entrar('wagner@exemplo.com');
  const lento = pedidoLento(app, `/aprovador/pedidos/${id}/recusar`, cookie, 'obs=Nao');
  await lento.esperar;
  app.db.prepare("UPDATE pessoas SET aprovador = 0 WHERE email = 'wagner@exemplo.com'").run();
  await lento.terminar();

  const l = app.db.prepare('SELECT estado FROM agendamentos WHERE id = ?').get(id) as { estado: string };
  assert.equal(l.estado, 'pendente', 'o pedido segue pendente');
  assert.equal((app.db.prepare('SELECT COUNT(*) AS n FROM auditoria').get() as { n: number }).n, 0, 'nada foi auditado como decisão');
});

test('Aprovador rebaixado no meio do pedido não cadastra Morador nem dispara e-mail', async () => {
  app = await iniciar();
  const { cookie } = await app.entrar('wagner@exemplo.com');
  const lento = pedidoLento(app, '/aprovador/moradores', cookie, new URLSearchParams({ nome: 'Novo Morador', email: 'novo@exemplo.com', apartamento: '909' }).toString());
  await lento.esperar;
  app.db.prepare("UPDATE pessoas SET aprovador = 0 WHERE email = 'wagner@exemplo.com'").run();
  await lento.terminar();

  assert.equal(app.db.prepare("SELECT 1 FROM pessoas WHERE email = 'novo@exemplo.com'").get(), undefined, 'ninguém foi cadastrado');
  assert.equal(app.emails.length, 0, 'nenhum e-mail saiu');
});

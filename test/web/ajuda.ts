import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { configPadrao, type Config } from '../../src/config.ts';
import { abrirBanco } from '../../src/banco.ts';
import { randomUUID } from 'node:crypto';
import type { Banco } from '../../src/banco.ts';
import { criarPessoa } from '../../src/pessoas.ts';
import { criarApp } from '../../src/web/app.ts';
import type { Email } from '../../src/email.ts';
import type { Limites } from '../../src/limitador.ts';

export const URL_BASE = 'https://quadra.exemplo.com.br';

// Segunda-feira, 28/12/2026, 09:00 no fuso do Condomínio.
export const AGORA = new Date('2026-12-28T09:00:00-03:00');
export const SENHA = 'senha-de-teste-123';

/** Nos testes, o limite de POSTs por IP é alto: um arquivo faz centenas de chamadas com o relógio parado. Os testes de limite o baixam. */
const LIMITES_DE_TESTE: Partial<Limites> = { postPorIp: { max: 1_000_000, janelaMs: 60_000 } };

export async function iniciar(ajustes: Partial<Config> = {}, extras: { limites?: Partial<Limites>; confiarProxy?: boolean } = {}) {
  const config = { ...configPadrao, ...ajustes };
  const db = abrirBanco(':memory:');
  criarPessoa(db, { nome: 'Marina Duarte', email: 'marina@exemplo.com', apartamento: '304', aprovador: false, senha: SENHA });
  criarPessoa(db, { nome: 'Rafael Duarte', email: 'rafael@exemplo.com', apartamento: '304', aprovador: false, senha: SENHA });
  criarPessoa(db, { nome: 'Teodoro Salles', email: 'teodoro@exemplo.com', apartamento: '103', aprovador: false, senha: SENHA });
  criarPessoa(db, { nome: 'Beatriz Nogueira', email: 'beatriz@exemplo.com', apartamento: '202', aprovador: false, senha: SENHA });
  criarPessoa(db, { nome: 'Helena Cardoso', email: 'helena@exemplo.com', apartamento: '601', aprovador: true, senha: SENHA });
  criarPessoa(db, { nome: 'Wagner Teixeira', email: 'wagner@exemplo.com', apartamento: null, aprovador: true, senha: SENHA });
  criarPessoa(db, { nome: 'Visitante', email: 'visitante@exemplo.com', apartamento: null, aprovador: false, senha: SENHA });
  const relogio = { agora: AGORA };
  // Os e-mails não saem: ficam capturados aqui. `emailFalha.ativo` simula o provedor fora do ar.
  const emails: Email[] = [];
  const emailFalha = { ativo: false };
  const enviarEmail = async (e: Email) => { if (emailFalha.ativo) throw new Error('provedor fora do ar'); emails.push(e); };
  const servidor = http.createServer(criarApp({ db, config, agora: () => relogio.agora, cookieSeguro: false, enviarEmail, urlBase: URL_BASE, limites: { ...LIMITES_DE_TESTE, ...extras.limites }, confiarProxy: extras.confiarProxy ?? false }));
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;

  async function pedir(caminho: string, opcoes: { cookie?: string; corpo?: Record<string, string>; origem?: string | null; tipo?: string | null; corpoBruto?: string; cabecalhos?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...opcoes.cabecalhos };
    if (opcoes.cookie) headers.cookie = opcoes.cookie;
    let body: string | undefined;
    const ehPost = opcoes.corpo !== undefined || opcoes.corpoBruto !== undefined;
    if (ehPost) {
      body = opcoes.corpoBruto ?? new URLSearchParams(opcoes.corpo).toString();
      if (opcoes.tipo !== null) headers['content-type'] = opcoes.tipo ?? 'application/x-www-form-urlencoded';
      if (opcoes.origem !== null) headers.origin = opcoes.origem ?? base;
    }
    const res = await fetch(base + caminho, { method: ehPost ? 'POST' : 'GET', headers, body, redirect: 'manual' });
    return { status: res.status, local: res.headers.get('location'), cookies: res.headers.getSetCookie(), cabecalhos: res.headers, texto: await res.text() };
  }

  /** Entra e devolve o cookie de sessão pronto para as próximas chamadas. */
  async function entrar(email: string, senha = SENHA) {
    const r = await pedir('/entrar', { corpo: { email, senha } });
    const cookie = r.cookies.map((c) => c.split(';')[0]).join('; ');
    return { ...r, cookie };
  }

  return { pedir, entrar, base, relogio, config, emails, emailFalha, fechar: () => servidor.close(), db };
}

/** Grava um Agendamento direto no banco, para preparar cenários que as telas ainda não criam. */
export function semear(db: Banco, o: { email: string; inicio: string; fim: string; estado?: string; justificativa?: string; prazo?: string; decisaoPor?: string; decisaoEm?: string; observacao?: string }): string {
  const pessoa = db.prepare('SELECT id, apartamento FROM pessoas WHERE email = ?').get(o.email) as { id: string; apartamento: string };
  const id = randomUUID();
  const decisor = o.decisaoPor ? (db.prepare('SELECT id FROM pessoas WHERE email = ?').get(o.decisaoPor) as { id: string }).id : null;
  db.prepare(`INSERT INTO agendamentos (id, morador_id, apartamento, inicio, fim, estado, criado_em, justificativa, prazo, decisao_por, decisao_em, decisao_obs)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, pessoa.id, pessoa.apartamento, new Date(o.inicio).getTime(), new Date(o.fim).getTime(), o.estado ?? 'confirmado', AGORA.getTime(),
      o.justificativa ?? null, o.prazo ? new Date(o.prazo).getTime() : null, decisor, o.decisaoEm ? new Date(o.decisaoEm).getTime() : null, o.observacao ?? null);
  return id;
}

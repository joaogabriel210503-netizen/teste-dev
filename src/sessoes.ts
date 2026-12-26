// Sessão no servidor: o cookie leva um token aleatório; o banco guarda só o hash dele.
import { createHash, randomBytes } from 'node:crypto';
import type { Banco } from './banco.ts';
import { buscarPorId, ehPapelDoApp, papeisDe, papelInicial, type PapelDoApp, type Pessoa } from './pessoas.ts';

export const DURACAO_SESSAO_MS = 7 * 24 * 3600_000;

const hashDe = (token: string) => createHash('sha256').update(token).digest('hex');

export function criarSessao(db: Banco, pessoaId: string, agora: Date): string {
  const token = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessoes WHERE expira_em <= ?').run(agora.getTime());
  db.prepare('INSERT INTO sessoes (token_hash, pessoa_id, expira_em) VALUES (?, ?, ?)')
    .run(hashDe(token), pessoaId, agora.getTime() + DURACAO_SESSAO_MS);
  return token;
}

export function pessoaDaSessao(db: Banco, token: string, agora: Date): Pessoa | null {
  const l = db.prepare('SELECT pessoa_id, expira_em FROM sessoes WHERE token_hash = ?').get(hashDe(token)) as { pessoa_id: string; expira_em: number } | undefined;
  if (!l || l.expira_em <= agora.getTime()) return null;
  return buscarPorId(db, l.pessoa_id);
}

export function encerrarSessao(db: Banco, token: string): void {
  db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(hashDe(token));
}

/**
 * O papel que vale agora: o que a pessoa escolheu no seletor, se ela ainda o tem; senão o inicial.
 * É conferido a cada requisição contra a pessoa no banco, então perder o papel ou o Apartamento vale na hora.
 */
export function papelDaSessao(db: Banco, token: string, pessoa: Pessoa): PapelDoApp | null {
  const l = db.prepare('SELECT papel_ativo FROM sessoes WHERE token_hash = ?').get(hashDe(token)) as { papel_ativo: string | null } | undefined;
  const escolhido = l?.papel_ativo;
  return escolhido && ehPapelDoApp(escolhido) && papeisDe(pessoa).includes(escolhido) ? escolhido : papelInicial(pessoa);
}

/** Troca o papel desta sessão, só para um papel que a pessoa tem. Devolve o papel novo, ou null se ela não o tem. */
export function trocarPapelDaSessao(db: Banco, token: string, pessoa: Pessoa, desejado: string): PapelDoApp | null {
  if (!ehPapelDoApp(desejado) || !papeisDe(pessoa).includes(desejado)) return null;
  db.prepare('UPDATE sessoes SET papel_ativo = ? WHERE token_hash = ?').run(desejado, hashDe(token));
  return desejado;
}

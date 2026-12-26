// Sessão no servidor: o cookie leva um token aleatório; o banco guarda só o hash dele.
import { createHash, randomBytes } from 'node:crypto';
import type { Banco } from './banco.ts';
import { buscarPorId, type Pessoa } from './pessoas.ts';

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

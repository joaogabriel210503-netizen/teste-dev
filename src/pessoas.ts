import { randomUUID } from 'node:crypto';
import type { Banco } from './banco.ts';
import { gerarHash, SEM_SENHA } from './senha.ts';

export type Pessoa = {
  id: string;
  nome: string;
  email: string;
  apartamento: string | null;
  aprovador: boolean;
};

export type PessoaComSenha = Pessoa & { senhaHash: string };

export const normalizarEmail = (email: string) => email.trim().toLowerCase();

type Linha = { id: string; nome: string; email: string; apartamento: string | null; aprovador: number; senha_hash: string };

function daLinha(l: Linha): PessoaComSenha {
  return { id: l.id, nome: l.nome, email: l.email, apartamento: l.apartamento, aprovador: l.aprovador === 1, senhaHash: l.senha_hash };
}

export function criarPessoa(db: Banco, dados: { nome: string; email: string; apartamento: string | null; aprovador: boolean; senha: string }): Pessoa {
  const id = randomUUID();
  db.prepare('INSERT INTO pessoas (id, nome, email, apartamento, aprovador, senha_hash) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, dados.nome, normalizarEmail(dados.email), dados.apartamento, dados.aprovador ? 1 : 0, gerarHash(dados.senha));
  return { id, nome: dados.nome, email: normalizarEmail(dados.email), apartamento: dados.apartamento, aprovador: dados.aprovador };
}

/** Cadastra quem foi convidado: sem senha ainda, que a própria pessoa cria pelo link do convite. */
export function criarPessoaConvidada(db: Banco, dados: { nome: string; email: string; apartamento: string }): Pessoa {
  const id = randomUUID();
  db.prepare('INSERT INTO pessoas (id, nome, email, apartamento, aprovador, senha_hash) VALUES (?, ?, ?, ?, 0, ?)')
    .run(id, dados.nome, dados.email, dados.apartamento, SEM_SENHA);
  return { id, nome: dados.nome, email: dados.email, apartamento: dados.apartamento, aprovador: false };
}

export function buscarPorEmail(db: Banco, email: string): PessoaComSenha | null {
  const l = db.prepare('SELECT * FROM pessoas WHERE email = ?').get(normalizarEmail(email)) as Linha | undefined;
  return l ? daLinha(l) : null;
}

export function buscarPorId(db: Banco, id: string): Pessoa | null {
  const l = db.prepare('SELECT * FROM pessoas WHERE id = ?').get(id) as Linha | undefined;
  if (!l) return null;
  const { senhaHash: _, ...pessoa } = daLinha(l);
  return pessoa;
}

export type PapelDoApp = 'aprovador' | 'morador';

export const ehPapelDoApp = (v: string): v is PapelDoApp => v === 'aprovador' || v === 'morador';

/** Os papéis que a pessoa pode assumir: Aprovador pelo papel, Morador pelo Apartamento. Quem tem os dois troca por um seletor. */
export function papeisDe(p: Pessoa): PapelDoApp[] {
  const papeis: PapelDoApp[] = [];
  if (p.aprovador) papeis.push('aprovador');
  if (p.apartamento) papeis.push('morador');
  return papeis;
}

export const temPapel = (p: Pessoa, papel: string): papel is PapelDoApp => ehPapelDoApp(papel) && papeisDe(p).includes(papel);

/** Quem tem acesso ao app: Aprovador entra como Aprovador; quem só tem Apartamento entra como Morador. */
export function papelInicial(p: Pessoa): PapelDoApp | null {
  return papeisDe(p)[0] ?? null;
}

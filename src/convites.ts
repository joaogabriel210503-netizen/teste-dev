// Cadastro de Moradores e convite por e-mail. O token do convite é aleatório e o banco guarda só o hash dele.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Papel } from './agendamentos.ts';
import type { Banco } from './banco.ts';
import type { Config } from './config.ts';
import type { Pagina } from './dominio/paginacao.ts';
import { paginar } from './paginacao.ts';
import { conviteVenceu, emailDoConvite, validarCadastro, validarSenhaNova, vencimentoDoConvite } from './dominio/cadastro.ts';
import type { EnviarEmail } from './email.ts';
import { buscarPorId, criarPessoaConvidada, type Pessoa } from './pessoas.ts';
import { gerarHash, SEM_SENHA } from './senha.ts';

const hashDe = (token: string) => createHash('sha256').update(token).digest('hex');

export type ConviteEmitido = { id: string; token: string };

/** Um convite novo invalida o anterior da mesma pessoa. O token só existe aqui e no e-mail; no banco fica o hash. */
function emitirConvite(db: Banco, pessoaId: string, criadoPor: string, agora: Date): ConviteEmitido {
  const token = randomBytes(32).toString('base64url');
  const id = randomUUID();
  db.prepare('DELETE FROM convites WHERE pessoa_id = ? AND usado_em IS NULL').run(pessoaId);
  db.prepare('INSERT INTO convites (id, pessoa_id, token_hash, criado_por, criado_em, expira_em) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, pessoaId, hashDe(token), criadoPor, agora.getTime(), vencimentoDoConvite(agora).getTime());
  return { id, token };
}

export type ResultadoDoConvite =
  | { ok: true; pessoa: Pessoa; convite: ConviteEmitido }
  | { ok: false; status: 403 | 404 | 422; mensagem: string };

export function cadastrarMorador(db: Banco, aprovador: Pessoa, papelAtivo: Papel, dados: { nome?: string; email?: string; apartamento?: string }, agora: Date): ResultadoDoConvite {
  if (papelAtivo !== 'aprovador') return { ok: false, status: 403, mensagem: 'Só um Aprovador pode cadastrar Moradores.' };
  const v = validarCadastro(dados);
  if (!v.ok) return { ok: false, status: 422, mensagem: v.mensagem };

  db.exec('BEGIN IMMEDIATE');
  try {
    if (db.prepare('SELECT 1 FROM pessoas WHERE email = ?').get(v.email)) {
      db.exec('ROLLBACK');
      return { ok: false, status: 422, mensagem: 'Já existe uma pessoa cadastrada com esse e-mail.' };
    }
    const pessoa = criarPessoaConvidada(db, v);
    const convite = emitirConvite(db, pessoa.id, aprovador.id, agora);
    db.exec('COMMIT');
    return { ok: true, pessoa, convite };
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
}

export function reenviarConvite(db: Banco, aprovador: Pessoa, papelAtivo: Papel, pessoaId: string, agora: Date): ResultadoDoConvite {
  if (papelAtivo !== 'aprovador') return { ok: false, status: 403, mensagem: 'Só um Aprovador pode reenviar convites.' };
  db.exec('BEGIN IMMEDIATE');
  try {
    const l = db.prepare('SELECT senha_hash FROM pessoas WHERE id = ?').get(pessoaId) as { senha_hash: string } | undefined;
    const pessoa = l ? buscarPorId(db, pessoaId) : null;
    if (!l || !pessoa) { db.exec('ROLLBACK'); return { ok: false, status: 404, mensagem: 'Não encontramos essa pessoa.' }; }
    if (l.senha_hash !== SEM_SENHA) { db.exec('ROLLBACK'); return { ok: false, status: 422, mensagem: 'Esta pessoa já entrou no app.' }; }
    const convite = emitirConvite(db, pessoa.id, aprovador.id, agora);
    db.exec('COMMIT');
    return { ok: true, pessoa, convite };
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
}

/** Manda o e-mail do convite. Se o provedor falhar, devolve false: a pessoa já está cadastrada e o Aprovador pode reenviar. */
export async function enviarConvite(
  enviar: EnviarEmail, o: { pessoa: Pessoa; convite: ConviteEmitido; convidadoPor: string; cfg: Config; urlBase: string }
): Promise<boolean> {
  const { assunto, texto } = emailDoConvite({
    nome: o.pessoa.nome, apartamento: o.pessoa.apartamento ?? '', convidadoPor: o.convidadoPor, condominio: o.cfg.condominio,
    link: `${o.urlBase}/convite/${o.convite.token}`
  });
  try {
    await enviar({ para: o.pessoa.email, assunto, texto, chaveDeIdempotencia: `convite-${o.convite.id}` });
    return true;
  } catch (erro) {
    // Só a mensagem do erro, que o adaptador mantém sem destinatário, link nem corpo da resposta.
    console.error('Falha ao enviar o e-mail do convite:', erro instanceof Error ? erro.message : 'erro desconhecido');
    return false;
  }
}

type LinhaDoConvite = { id: string; pessoa_id: string; expira_em: number };

/** O convite do link, se ainda vale: não foi usado nem venceu. Link inventado, usado ou vencido dão o mesmo resultado. */
function conviteValido(db: Banco, token: string, agora: Date): LinhaDoConvite | null {
  const l = db.prepare('SELECT id, pessoa_id, expira_em FROM convites WHERE token_hash = ? AND usado_em IS NULL').get(hashDe(token)) as LinhaDoConvite | undefined;
  return l && !conviteVenceu(new Date(l.expira_em), agora) ? l : null;
}

export function pessoaDoConvite(db: Banco, token: string, agora: Date): Pessoa | null {
  const l = conviteValido(db, token, agora);
  return l ? buscarPorId(db, l.pessoa_id) : null;
}

export type ResultadoDoAceite = { ok: true; pessoa: Pessoa } | { ok: false; status: 410 | 422; mensagem: string };

export const CONVITE_INVALIDO = 'Este convite venceu ou já foi usado. Peça a um Aprovador para reenviar o convite.';

/** Cria a senha de quem foi convidado. O link vale uma vez só: o convite e a senha são gravados juntos. */
export function aceitarConvite(db: Banco, token: string, senha: string, confirmacao: string, agora: Date): ResultadoDoAceite {
  if (!conviteValido(db, token, agora)) return { ok: false, status: 410, mensagem: CONVITE_INVALIDO };
  const v = validarSenhaNova(senha, confirmacao);
  if (!v.ok) return { ok: false, status: 422, mensagem: v.mensagem };
  const hash = gerarHash(senha);

  db.exec('BEGIN IMMEDIATE');
  try {
    const convite = conviteValido(db, token, agora);
    if (!convite) { db.exec('ROLLBACK'); return { ok: false, status: 410, mensagem: CONVITE_INVALIDO }; }
    const usado = db.prepare('UPDATE convites SET usado_em = ? WHERE id = ? AND usado_em IS NULL').run(agora.getTime(), convite.id);
    if (usado.changes !== 1) { db.exec('ROLLBACK'); return { ok: false, status: 410, mensagem: CONVITE_INVALIDO }; }
    db.prepare('UPDATE pessoas SET senha_hash = ? WHERE id = ?').run(hash, convite.pessoa_id);
    db.exec('COMMIT');
    const pessoa = buscarPorId(db, convite.pessoa_id);
    return pessoa ? { ok: true, pessoa } : { ok: false, status: 410, mensagem: CONVITE_INVALIDO };
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
}

export type PessoaDaLista = Pessoa & { entrou: boolean; convite: 'pendente' | 'vencido' | null };

type LinhaDaPessoa = { id: string; nome: string; email: string; apartamento: string | null; aprovador: number; senha_hash: string; expira_em: number | null };

const COLUNAS_DA_PESSOA = 'p.id, p.nome, p.email, p.apartamento, p.aprovador, p.senha_hash, c.expira_em';
const PESSOAS_COM_CONVITE = 'pessoas p LEFT JOIN convites c ON c.pessoa_id = p.id AND c.usado_em IS NULL';

const dePessoaDaLista = (agora: Date) => (l: LinhaDaPessoa): PessoaDaLista => {
  const entrou = l.senha_hash !== SEM_SENHA;
  const convite = entrou ? null : l.expira_em !== null && !conviteVenceu(new Date(l.expira_em), agora) ? 'pendente' : 'vencido';
  return { id: l.id, nome: l.nome, email: l.email, apartamento: l.apartamento, aprovador: l.aprovador === 1, entrou, convite };
};

/** Quem está cadastrado, com o estado do convite: Aprovadores primeiro, depois por Apartamento. Uma página por vez. Nunca devolve o token nem o hash dele. */
export function listarPessoas(db: Banco, agora: Date, pedida: number): Pagina<PessoaDaLista> {
  return paginar<LinhaDaPessoa, PessoaDaLista>(db, {
    colunas: COLUNAS_DA_PESSOA, de: PESSOAS_COM_CONVITE,
    ordem: 'p.aprovador DESC, CAST(p.apartamento AS INTEGER), p.apartamento, p.nome, p.id', parametros: [], pedida, mapear: dePessoaDaLista(agora)
  });
}

/** Uma pessoa pelo identificador, em qualquer página da lista. */
export function buscarPessoaDaLista(db: Banco, id: string, agora: Date): PessoaDaLista | null {
  const l = db.prepare(`SELECT ${COLUNAS_DA_PESSOA} FROM ${PESSOAS_COM_CONVITE} WHERE p.id = ?`).get(id) as LinhaDaPessoa | undefined;
  return l ? dePessoaDaLista(agora)(l) : null;
}

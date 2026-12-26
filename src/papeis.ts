// Dar e tirar o papel de Aprovador. A mudança vale na hora: o papel é lido do banco a cada requisição.
import { randomUUID } from 'node:crypto';
import type { Papel } from './agendamentos.ts';
import type { Banco } from './banco.ts';
import { validarMudancaDePapel } from './dominio/cadastro.ts';
import { buscarPorId, papelInicial, type Pessoa } from './pessoas.ts';

export type ResultadoDoPapel = { ok: true; pessoa: Pessoa } | { ok: false; status: 403 | 404 | 422; mensagem: string };

/**
 * Só o Aprovador mexe nos papéis, e a recusa vem daqui, não da tela. Quem fica sem papel e sem Apartamento deixa de ter
 * acesso ao app, então as sessões dele acabam junto. Mudar para o papel que a pessoa já tem não muda nada nem duplica a auditoria.
 */
export function definirAprovador(db: Banco, ator: Pessoa, papelAtivo: Papel, alvoId: string, dar: boolean, agora: Date): ResultadoDoPapel {
  if (papelAtivo !== 'aprovador') return { ok: false, status: 403, mensagem: 'Só um Aprovador pode dar ou tirar o papel de Aprovador.' };

  db.exec('BEGIN IMMEDIATE');
  try {
    const alvo = buscarPorId(db, alvoId);
    if (!alvo) { db.exec('ROLLBACK'); return { ok: false, status: 404, mensagem: 'Não encontramos essa pessoa.' }; }
    const veredito = validarMudancaDePapel({ atorId: ator.id, alvoId: alvo.id, dar });
    if (!veredito.pode) { db.exec('ROLLBACK'); return { ok: false, status: 422, mensagem: veredito.motivo }; }
    if (alvo.aprovador === dar) { db.exec('ROLLBACK'); return { ok: true, pessoa: alvo }; }

    db.prepare('UPDATE pessoas SET aprovador = ? WHERE id = ?').run(dar ? 1 : 0, alvo.id);
    db.prepare('INSERT INTO auditoria_papeis (id, pessoa_id, por_id, concedido, em) VALUES (?, ?, ?, ?, ?)')
      .run(randomUUID(), alvo.id, ator.id, dar ? 1 : 0, agora.getTime());
    const depois = { ...alvo, aprovador: dar };
    if (!papelInicial(depois)) db.prepare('DELETE FROM sessoes WHERE pessoa_id = ?').run(alvo.id);
    db.exec('COMMIT');
    return { ok: true, pessoa: depois };
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
}

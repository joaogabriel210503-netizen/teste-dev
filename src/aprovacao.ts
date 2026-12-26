// A decisão dos pedidos pendentes: a fila do Aprovador e a Aprovação, com auditoria e aviso ao Morador.
import { randomUUID } from 'node:crypto';
import type { Banco } from './banco.ts';
import { detalheDoAgendamento, type DetalheDeAgendamento, type Papel } from './agendamentos.ts';
import { podeDecidir } from './dominio/agenda.ts';
import { dataHoraCurta } from './dominio/tempo.ts';
import type { Pessoa } from './pessoas.ts';

export type PedidoNaFila = { id: string; inicio: Date; fim: Date; prazo: Date; moradorNome: string; apartamento: string; justificativa: string };

/** Os pedidos pendentes, do prazo mais curto para o mais longo. */
export function pedidosPendentes(db: Banco): PedidoNaFila[] {
  const linhas = db.prepare(`SELECT a.id, a.inicio, a.fim, a.prazo, a.apartamento, a.justificativa, p.nome
    FROM agendamentos a JOIN pessoas p ON p.id = a.morador_id
    WHERE a.estado = 'pendente' AND a.justificativa IS NOT NULL ORDER BY a.prazo, a.inicio`).all() as
    { id: string; inicio: number; fim: number; prazo: number; apartamento: string; justificativa: string; nome: string }[];
  return linhas.map((l) => ({ id: l.id, inicio: new Date(l.inicio), fim: new Date(l.fim), prazo: new Date(l.prazo), moradorNome: l.nome, apartamento: l.apartamento, justificativa: l.justificativa }));
}

/** Só Agendamentos acima do Limite de três horas passam por Aprovação, e são eles que têm Justificativa. */
export function pedidoParaDecidir(db: Banco, id: string): DetalheDeAgendamento | null {
  const a = detalheDoAgendamento(db, id);
  return a && a.justificativa !== null ? a : null;
}

export type ResultadoDaDecisao =
  | { ok: true }
  | { ok: false; status: 403 | 404 | 422; mensagem: string };

/**
 * A Aprovação. Quem decide é o Aprovador da sessão, nunca um campo do formulário. Estado, prazo e a conferência de que o
 * pedido ainda está pendente são relidos dentro da transação, então decidir duas vezes não duplica auditoria nem aviso.
 */
export function aprovar(db: Banco, pessoa: Pessoa, papelAtivo: Papel, id: string, agora: Date): ResultadoDaDecisao {
  if (papelAtivo !== 'aprovador') return { ok: false, status: 403, mensagem: 'Só um Aprovador pode decidir pedidos.' };

  db.exec('BEGIN IMMEDIATE');
  try {
    const pedido = pedidoParaDecidir(db, id);
    if (!pedido) { db.exec('ROLLBACK'); return { ok: false, status: 404, mensagem: 'Não encontramos esse pedido.' }; }
    const veredito = podeDecidir(pedido, agora);
    if (!veredito.pode) { db.exec('ROLLBACK'); return { ok: false, status: 422, mensagem: veredito.motivo }; }

    db.prepare("UPDATE agendamentos SET estado = 'aprovado', decisao_por = ?, decisao_em = ?, decisao_obs = NULL WHERE id = ?").run(pessoa.id, agora.getTime(), id);
    // A autoaprovação (o Aprovador decidindo o pedido que ele mesmo fez) é permitida, mas fica marcada na auditoria.
    db.prepare("INSERT INTO auditoria (id, tipo, agendamento_id, pessoa_id, em, observacao, autoaprovacao) VALUES (?, 'aprovacao', ?, ?, ?, '', ?)")
      .run(randomUUID(), id, pessoa.id, agora.getTime(), pedido.moradorId === pessoa.id ? 1 : 0);
    db.prepare('INSERT INTO avisos (id, pessoa_id, agendamento_id, tipo, titulo, texto, lido, criado_em) VALUES (?, ?, ?, ?, ?, ?, 0, ?)')
      .run(randomUUID(), pedido.moradorId, id, 'aprovado', 'Pedido aprovado', `Seu pedido de ${dataHoraCurta(pedido.inicio)} foi aprovado por ${pessoa.nome}.`, agora.getTime());
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return { ok: true };
}

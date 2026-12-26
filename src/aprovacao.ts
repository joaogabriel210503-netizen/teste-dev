// A decisão dos pedidos pendentes: a fila do Aprovador e a Aprovação, com auditoria e aviso ao Morador.
import { randomUUID } from 'node:crypto';
import type { Banco } from './banco.ts';
import { detalheDoAgendamento, type DetalheDeAgendamento, type Papel } from './agendamentos.ts';
import { observacaoDaRecusa, podeDecidir } from './dominio/agenda.ts';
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

export type ErroDaDecisao = 'sem-permissao' | 'nao-encontrado' | 'ja-decidido' | 'prazo-vencido' | 'sem-observacao' | 'observacao-longa';

export type ResultadoDaDecisao =
  | { ok: true }
  | { ok: false; status: 403 | 404 | 422; erro: ErroDaDecisao; mensagem: string };

const recusado = (status: 403 | 404 | 422, erro: ErroDaDecisao, mensagem: string): ResultadoDaDecisao => ({ ok: false, status, erro, mensagem });

type Decisao = { tipo: 'aprovacao' } | { tipo: 'recusa'; observacao: string | undefined };

/**
 * Aprovar e recusar são a mesma decisão com desfechos diferentes. Quem decide é o Aprovador da sessão, nunca um campo do
 * formulário. Estado, prazo e a conferência de que o pedido ainda está pendente são relidos dentro da transação, então
 * decidir duas vezes não duplica auditoria nem aviso. A autoaprovação (o Aprovador decidindo o pedido que ele mesmo fez)
 * é permitida, mas fica marcada na auditoria.
 */
function decidir(db: Banco, pessoa: Pessoa, papelAtivo: Papel, id: string, agora: Date, decisao: Decisao): ResultadoDaDecisao {
  if (papelAtivo !== 'aprovador') return recusado(403, 'sem-permissao', 'Só um Aprovador pode decidir pedidos.');

  db.exec('BEGIN IMMEDIATE');
  try {
    const pedido = pedidoParaDecidir(db, id);
    if (!pedido) { db.exec('ROLLBACK'); return recusado(404, 'nao-encontrado', 'Não encontramos esse pedido.'); }
    const veredito = podeDecidir(pedido, agora);
    if (!veredito.pode) { db.exec('ROLLBACK'); return recusado(422, veredito.erro, veredito.motivo); }

    let observacao = '';
    if (decisao.tipo === 'recusa') {
      const o = observacaoDaRecusa(decisao.observacao);
      if (!o.ok) { db.exec('ROLLBACK'); return recusado(422, o.erro, o.motivo); }
      observacao = o.observacao;
    }
    const aprovou = decisao.tipo === 'aprovacao';
    db.prepare('UPDATE agendamentos SET estado = ?, decisao_por = ?, decisao_em = ?, decisao_obs = ? WHERE id = ?')
      .run(aprovou ? 'aprovado' : 'recusado', pessoa.id, agora.getTime(), observacao || null, id);
    db.prepare('INSERT INTO auditoria (id, tipo, agendamento_id, pessoa_id, em, observacao, autoaprovacao) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), decisao.tipo, id, pessoa.id, agora.getTime(), observacao, pedido.moradorId === pessoa.id ? 1 : 0);
    const quando = dataHoraCurta(pedido.inicio);
    const aviso = aprovou
      ? { tipo: 'aprovado', titulo: 'Pedido aprovado', texto: `Seu pedido de ${quando} foi aprovado por ${pessoa.nome}.` }
      : { tipo: 'recusado', titulo: 'Pedido recusado', texto: `Seu pedido de ${quando} foi recusado por ${pessoa.nome}. Veja a observação.` };
    db.prepare('INSERT INTO avisos (id, pessoa_id, agendamento_id, tipo, titulo, texto, lido, criado_em) VALUES (?, ?, ?, ?, ?, ?, 0, ?)')
      .run(randomUUID(), pedido.moradorId, id, aviso.tipo, aviso.titulo, aviso.texto, agora.getTime());
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return { ok: true };
}

export const aprovar = (db: Banco, pessoa: Pessoa, papelAtivo: Papel, id: string, agora: Date): ResultadoDaDecisao =>
  decidir(db, pessoa, papelAtivo, id, agora, { tipo: 'aprovacao' });

export const recusar = (db: Banco, pessoa: Pessoa, papelAtivo: Papel, id: string, observacao: string | undefined, agora: Date): ResultadoDaDecisao =>
  decidir(db, pessoa, papelAtivo, id, agora, { tipo: 'recusa', observacao });

// A decisão dos pedidos pendentes: a fila do Aprovador e a Aprovação, com auditoria e aviso ao Morador.
import { randomUUID } from 'node:crypto';
import type { Banco } from './banco.ts';
import { detalheDoAgendamento, type DetalheDeAgendamento, type Papel } from './agendamentos.ts';
import { observacaoDaRecusa, podeDecidir } from './dominio/agenda.ts';
import type { Pagina } from './dominio/paginacao.ts';
import { dataHoraCurta } from './dominio/tempo.ts';
import { paginar } from './paginacao.ts';
import type { Pessoa } from './pessoas.ts';

export type PedidoNaFila = { id: string; inicio: Date; fim: Date; prazo: Date; moradorNome: string; apartamento: string; justificativa: string };

const SO_PENDENTES = "agendamentos a JOIN pessoas p ON p.id = a.morador_id WHERE a.estado = 'pendente' AND a.justificativa IS NOT NULL";

/** Os pedidos pendentes, do prazo mais curto para o mais longo, uma página por vez. */
export function pedidosPendentes(db: Banco, pedida: number): Pagina<PedidoNaFila> {
  return paginar<{ id: string; inicio: number; fim: number; prazo: number; apartamento: string; justificativa: string; nome: string }, PedidoNaFila>(db, {
    colunas: 'a.id, a.inicio, a.fim, a.prazo, a.apartamento, a.justificativa, p.nome', de: SO_PENDENTES,
    ordem: 'a.prazo, a.inicio, a.id', parametros: [], pedida,
    mapear: (l) => ({ id: l.id, inicio: new Date(l.inicio), fim: new Date(l.fim), prazo: new Date(l.prazo), moradorNome: l.nome, apartamento: l.apartamento, justificativa: l.justificativa })
  });
}

/** Quantos pedidos esperam decisão, no total: é o número do selo da aba, e não depende da página. */
export function contarPendentes(db: Banco): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${SO_PENDENTES}`).get() as { n: number }).n;
}

/** Só Agendamentos acima do Limite de três horas passam por Aprovação, e são eles que têm Justificativa. */
export function pedidoParaDecidir(db: Banco, id: string): DetalheDeAgendamento | null {
  const a = detalheDoAgendamento(db, id);
  return a && a.justificativa !== null ? a : null;
}

export type RegistroDeDecisao = {
  tipo: 'aprovacao' | 'recusa' | 'cancelamento'; agendamentoId: string; em: Date; observacao: string; autoaprovacao: boolean;
  porNome: string; inicio: Date; fim: Date; moradorNome: string; apartamento: string;
};

/** O rastro de quem aprovou, recusou e cancelou, do mais recente para o mais antigo, uma página por vez. */
export function registroDeDecisoes(db: Banco, pedida: number): Pagina<RegistroDeDecisao> {
  return paginar<{ tipo: RegistroDeDecisao['tipo']; agendamento_id: string; em: number; observacao: string; autoaprovacao: number; por_nome: string; inicio: number; fim: number; apartamento: string; morador_nome: string }, RegistroDeDecisao>(db, {
    colunas: 'u.tipo, u.agendamento_id, u.em, u.observacao, u.autoaprovacao, por.nome AS por_nome, a.inicio, a.fim, a.apartamento, mor.nome AS morador_nome',
    de: 'auditoria u JOIN agendamentos a ON a.id = u.agendamento_id JOIN pessoas por ON por.id = u.pessoa_id JOIN pessoas mor ON mor.id = a.morador_id',
    ordem: 'u.em DESC, u.rowid DESC', parametros: [], pedida,
    mapear: (l) => ({
      tipo: l.tipo, agendamentoId: l.agendamento_id, em: new Date(l.em), observacao: l.observacao, autoaprovacao: l.autoaprovacao === 1,
      porNome: l.por_nome, inicio: new Date(l.inicio), fim: new Date(l.fim), moradorNome: l.morador_nome, apartamento: l.apartamento
    })
  });
}

export type ErroDaDecisao = 'sem-permissao' | 'nao-encontrado' | 'ja-decidido' | 'prazo-vencido' | 'sem-observacao';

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

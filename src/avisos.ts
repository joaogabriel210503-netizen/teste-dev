// Avisos dentro do app: a lista do Morador, ler, e o aviso de 1h antes do prazo. Não há WhatsApp, e-mail nem push.
import { randomUUID } from 'node:crypto';
import type { Banco } from './banco.ts';
import type { Config } from './config.ts';
import type { Pagina } from './dominio/paginacao.ts';
import { paginar } from './paginacao.ts';
import { avisoDePrazoDevido, referenciaDoPedido, textoDoAvisoDePrazo } from './dominio/avisos.ts';
import type { Pessoa } from './pessoas.ts';

export type Aviso = {
  id: string; tipo: string; titulo: string; texto: string; lido: boolean; em: Date;
  agendamentoId: string | null; agendamentoPendente: boolean;
};

/** Os avisos de um Morador, do mais recente para o mais antigo, uma página por vez. Só os dele. */
export function avisosDoMorador(db: Banco, pessoaId: string, pedida: number): Pagina<Aviso> {
  return paginar<{ id: string; tipo: string; titulo: string; texto: string; lido: number; criado_em: number; agendamento_id: string | null; estado: string | null }, Aviso>(db, {
    colunas: 'v.id, v.tipo, v.titulo, v.texto, v.lido, v.criado_em, v.agendamento_id, a.estado',
    de: 'avisos v LEFT JOIN agendamentos a ON a.id = v.agendamento_id WHERE v.pessoa_id = ?',
    ordem: 'v.criado_em DESC, v.rowid DESC', parametros: [pessoaId], pedida,
    mapear: (l) => ({
      id: l.id, tipo: l.tipo, titulo: l.titulo, texto: l.texto, lido: l.lido === 1, em: new Date(l.criado_em),
      agendamentoId: l.agendamento_id, agendamentoPendente: l.estado === 'pendente'
    })
  });
}

export function naoLidos(db: Banco, pessoaId: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM avisos WHERE pessoa_id = ? AND lido = 0').get(pessoaId) as { n: number }).n;
}

/** Marca como lido o aviso de quem pergunta. Aviso de outra pessoa e aviso que não existe dão o mesmo resultado. */
export function abrirAviso(db: Banco, pessoaId: string, avisoId: string): { ok: true; agendamentoId: string | null } | { ok: false } {
  const aviso = db.prepare('SELECT agendamento_id FROM avisos WHERE id = ? AND pessoa_id = ?').get(avisoId, pessoaId) as { agendamento_id: string | null } | undefined;
  if (!aviso) return { ok: false };
  db.prepare('UPDATE avisos SET lido = 1 WHERE id = ? AND pessoa_id = ?').run(avisoId, pessoaId);
  return { ok: true, agendamentoId: aviso.agendamento_id };
}

export function lerTodos(db: Banco, pessoaId: string): void {
  db.prepare('UPDATE avisos SET lido = 1 WHERE pessoa_id = ? AND lido = 0').run(pessoaId);
}

/** Os dados do pedido para falar com a Portaria. Só o Morador responsável, e só enquanto o pedido está pendente. */
export function pedidoParaPortaria(db: Banco, pessoa: Pessoa, id: string): { nome: string; apartamento: string; referencia: string; inicio: Date } | null {
  const l = db.prepare("SELECT inicio, apartamento FROM agendamentos WHERE id = ? AND morador_id = ? AND estado = 'pendente'").get(id, pessoa.id) as { inicio: number; apartamento: string } | undefined;
  return l ? { nome: pessoa.nome, apartamento: l.apartamento, referencia: referenciaDoPedido(id), inicio: new Date(l.inicio) } : null;
}

/**
 * Cria o aviso de 1h antes do prazo, uma vez só, para pedido que continua pendente. Quem já passou do prazo não ganha aviso
 * atrasado: a expiração cuida dele. O aviso leva a hora em que passou a valer: prazo − 1h, ou a do envio, se o pedido nasceu
 * com menos de 1h para o prazo. Com `soEste`, olha só um pedido (o que acabou de nascer). Devolve quantos avisos criou.
 */
export function avisarPrazos(db: Banco, agora: Date, cfg: Config, soEste?: string): number {
  db.exec('BEGIN IMMEDIATE');
  try {
    const candidatos = db.prepare(`SELECT a.id, a.morador_id, a.inicio, a.prazo, a.criado_em FROM agendamentos a
      WHERE a.estado = 'pendente' AND a.prazo IS NOT NULL AND a.prazo > ? ${soEste ? 'AND a.id = ?' : ''}
        AND NOT EXISTS (SELECT 1 FROM avisos v WHERE v.agendamento_id = a.id AND v.tipo = 'prazo-1h')`)
      .all(...(soEste ? [agora.getTime(), soEste] : [agora.getTime()])) as { id: string; morador_id: string; inicio: number; prazo: number; criado_em: number }[];
    let avisados = 0;
    for (const c of candidatos) {
      const prazo = new Date(c.prazo);
      if (!avisoDePrazoDevido(prazo, agora, cfg)) continue;
      const { titulo, texto } = textoDoAvisoDePrazo({ inicio: new Date(c.inicio), prazo });
      const valeDesde = Math.max(c.prazo - cfg.avisoPrazoMin * 60_000, c.criado_em);
      db.prepare('INSERT INTO avisos (id, pessoa_id, agendamento_id, tipo, titulo, texto, lido, criado_em) VALUES (?, ?, ?, ?, ?, ?, 0, ?)')
        .run(randomUUID(), c.morador_id, c.id, 'prazo-1h', titulo, texto, valeDesde);
      avisados++;
    }
    db.exec('COMMIT');
    return avisados;
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
}

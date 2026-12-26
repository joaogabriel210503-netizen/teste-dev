// A expiração dos pedidos sem decisão: o pedido pendente cujo Prazo de Aprovação venceu é tratado como negado.
import { randomUUID } from 'node:crypto';
import type { Banco } from './banco.ts';
import { prazoVenceu } from './dominio/agenda.ts';
import { dataHoraCurta } from './dominio/tempo.ts';

/**
 * Marca como expirado todo pedido pendente cujo prazo venceu e deixa o aviso para o Morador. Expirado não ocupa Blocos
 * nem conta no Limite diário. Idempotente: só toca em quem ainda está pendente, então rodar de novo não repete nada.
 * Devolve quantos pedidos expiraram.
 */
export function expirarPedidos(db: Banco, agora: Date): number {
  db.exec('BEGIN IMMEDIATE');
  try {
    const candidatos = db.prepare("SELECT id, morador_id, inicio, prazo FROM agendamentos WHERE estado = 'pendente' AND prazo IS NOT NULL AND prazo <= ?")
      .all(agora.getTime()) as { id: string; morador_id: string; inicio: number; prazo: number }[];
    let expirados = 0;
    for (const c of candidatos) {
      const prazo = new Date(c.prazo);
      if (!prazoVenceu(prazo, agora)) continue;
      const mudou = db.prepare("UPDATE agendamentos SET estado = 'expirado' WHERE id = ? AND estado = 'pendente'").run(c.id);
      if (mudou.changes !== 1) continue;
      // O aviso leva a hora em que o prazo venceu, não a hora em que a rotina rodou.
      db.prepare('INSERT INTO avisos (id, pessoa_id, agendamento_id, tipo, titulo, texto, lido, criado_em) VALUES (?, ?, ?, ?, ?, ?, 0, ?)')
        .run(randomUUID(), c.morador_id, c.id, 'expirado', 'Pedido expirou sem decisão',
          `O pedido de ${dataHoraCurta(new Date(c.inicio))} não foi decidido a tempo e foi negado. Os Blocos e o Limite diário do dia voltaram.`, c.prazo);
      expirados++;
    }
    db.exec('COMMIT');
    return expirados;
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
}

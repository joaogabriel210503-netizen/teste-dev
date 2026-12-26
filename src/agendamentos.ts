// Casos de uso de Agendamento: checam a permissão, aplicam as regras do domínio e gravam.
import { randomUUID } from 'node:crypto';
import type { Banco } from './banco.ts';
import type { Config } from './config.ts';
import { validarPedido, type ErroDePedido, type Ocupacao, type Pedido } from './dominio/agenda.ts';
import { instanteDe, somaDias } from './dominio/tempo.ts';
import type { Pessoa } from './pessoas.ts';

export type Papel = 'morador' | 'aprovador' | null;

export type Agendamento = { id: string; moradorId: string; apartamento: string; inicio: Date; fim: Date; estado: string };

export type Resultado =
  | { ok: true; agendamento: Agendamento }
  | { ok: false; status: 403 | 422; erro: ErroDePedido | 'sem-permissao'; mensagem: string };

/** Estados que ocupam Blocos: confirmado, pendente e aprovado. */
const OCUPAM = "('confirmado', 'pendente', 'aprovado')";

export function agendar(db: Banco, pessoa: Pessoa, papelAtivo: Papel, pedido: Pedido, agora: Date, cfg: Config): Resultado {
  // A permissão vem do papel ativo da sessão e da pessoa gravada, nunca do que o formulário diz.
  if (papelAtivo !== 'morador' || !pessoa.apartamento) {
    return { ok: false, status: 403, erro: 'sem-permissao', mensagem: 'Só um Morador pode agendar a Quadra.' };
  }
  const v = validarPedido(pedido, agora, cfg);
  if (!v.ok) return { ok: false, status: 422, erro: v.erro, mensagem: v.mensagem };

  const agendamento: Agendamento = { id: randomUUID(), moradorId: pessoa.id, apartamento: pessoa.apartamento, inicio: v.inicio, fim: v.fim, estado: 'confirmado' };
  db.prepare('INSERT INTO agendamentos (id, morador_id, apartamento, inicio, fim, estado, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(agendamento.id, agendamento.moradorId, agendamento.apartamento, v.inicio.getTime(), v.fim.getTime(), agendamento.estado, agora.getTime());
  return { ok: true, agendamento };
}

/** Os Agendamentos que ocupam Blocos num dia do Condomínio. */
export function ocupacoesDoDia(db: Banco, dia: string): Ocupacao[] {
  const linhas = db.prepare(`SELECT id, morador_id, inicio, fim FROM agendamentos WHERE estado IN ${OCUPAM} AND inicio >= ? AND inicio < ? ORDER BY inicio`)
    .all(instanteDe(dia, 0).getTime(), instanteDe(somaDias(dia, 1), 0).getTime()) as { id: string; morador_id: string; inicio: number; fim: number }[];
  return linhas.map((l) => ({ id: l.id, moradorId: l.morador_id, inicio: new Date(l.inicio), fim: new Date(l.fim) }));
}

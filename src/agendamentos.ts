// Casos de uso de Agendamento: checam a permissão, aplicam as regras do domínio e gravam.
import { randomUUID } from 'node:crypto';
import type { Banco } from './banco.ts';
import type { Config } from './config.ts';
import { validarPedido, type ErroDePedido, type Ocupacao, type Pedido, type Periodo } from './dominio/agenda.ts';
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
  const v = validarPedido(pedido, agora, cfg, ocupacoesDoDia(db, pedido.dia));
  if (!v.ok) return { ok: false, status: 422, erro: v.erro, mensagem: v.mensagem };

  const agendamento: Agendamento = { id: randomUUID(), moradorId: pessoa.id, apartamento: pessoa.apartamento, inicio: v.inicio, fim: v.fim, estado: 'confirmado' };
  db.prepare('INSERT INTO agendamentos (id, morador_id, apartamento, inicio, fim, estado, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(agendamento.id, agendamento.moradorId, agendamento.apartamento, v.inicio.getTime(), v.fim.getTime(), agendamento.estado, agora.getTime());
  return { ok: true, agendamento };
}

type Linha = { id: string; morador_id: string; apartamento: string; nome: string; inicio: number; fim: number; estado: Ocupacao['estado'] };

function linhasDoDia(db: Banco, dia: string): Linha[] {
  return db.prepare(`SELECT a.id, a.morador_id, a.apartamento, p.nome, a.inicio, a.fim, a.estado
    FROM agendamentos a JOIN pessoas p ON p.id = a.morador_id
    WHERE a.estado IN ${OCUPAM} AND a.inicio >= ? AND a.inicio < ? ORDER BY a.inicio`)
    .all(instanteDe(dia, 0).getTime(), instanteDe(somaDias(dia, 1), 0).getTime()) as Linha[];
}

/** Os Agendamentos que ocupam Blocos num dia do Condomínio, para as regras do domínio. */
export function ocupacoesDoDia(db: Banco, dia: string): Ocupacao[] {
  return linhasDoDia(db, dia).map((l) => ({ inicio: new Date(l.inicio), fim: new Date(l.fim), estado: l.estado }));
}

/**
 * O que um Morador pode ver de cada Agendamento da agenda. A privacidade se resolve aqui, antes da tela:
 * de outro Apartamento só saem o horário e se está pendente. Nome, Apartamento e identificador não saem do servidor.
 */
export type OcupacaoVisivel =
  | (Periodo & { pendente: boolean; de: 'voce' | 'apartamento'; id: string; quem: string })
  | (Periodo & { pendente: boolean; de: 'outro' });

export function ocupacoesVisiveis(db: Banco, dia: string, pessoa: Pessoa): OcupacaoVisivel[] {
  return linhasDoDia(db, dia).map((l): OcupacaoVisivel => {
    const base = { inicio: new Date(l.inicio), fim: new Date(l.fim), pendente: l.estado === 'pendente' };
    if (l.morador_id === pessoa.id) return { ...base, de: 'voce', id: l.id, quem: l.nome.split(' ')[0] ?? l.nome };
    if (l.apartamento === pessoa.apartamento) return { ...base, de: 'apartamento', id: l.id, quem: l.nome.split(' ')[0] ?? l.nome };
    return { ...base, de: 'outro' };
  });
}

export type DetalheDeAgendamento = Agendamento & { moradorNome: string };

/** Um Agendamento só abre para quem mora no mesmo Apartamento. Para o resto, é como se não existisse. */
export function agendamentoDoApartamento(db: Banco, id: string, pessoa: Pessoa): DetalheDeAgendamento | null {
  const l = db.prepare(`SELECT a.id, a.morador_id, a.apartamento, a.inicio, a.fim, a.estado, p.nome
    FROM agendamentos a JOIN pessoas p ON p.id = a.morador_id WHERE a.id = ?`).get(id) as
    { id: string; morador_id: string; apartamento: string; inicio: number; fim: number; estado: string; nome: string } | undefined;
  if (!l || !pessoa.apartamento || l.apartamento !== pessoa.apartamento) return null;
  return { id: l.id, moradorId: l.morador_id, apartamento: l.apartamento, inicio: new Date(l.inicio), fim: new Date(l.fim), estado: l.estado, moradorNome: l.nome };
}

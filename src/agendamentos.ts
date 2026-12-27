// Casos de uso de Agendamento: checam a permissão, aplicam as regras do domínio e gravam.
import { randomUUID } from 'node:crypto';
import { avisarPrazos } from './avisos.ts';
import type { Banco } from './banco.ts';
import type { Config } from './config.ts';
import { ESTADOS_QUE_OCUPAM, podeCancelar, validarPedido, type Agendado, type ErroDePedido, type Pedido, type Periodo } from './dominio/agenda.ts';
import { instanteDe, somaDias } from './dominio/tempo.ts';
import type { Pagina } from './dominio/paginacao.ts';
import { paginar } from './paginacao.ts';
import type { Pessoa } from './pessoas.ts';

export type Papel = 'morador' | 'aprovador' | null;

export type Agendamento = { id: string; moradorId: string; apartamento: string; inicio: Date; fim: Date; estado: string };

export type ItemDeLista = { id: string; inicio: Date; fim: Date; estado: string; prazo: Date | null; responsavel: string; meu: boolean };

export type Resultado =
  | { ok: true; agendamento: Agendamento }
  | { ok: false; status: 403 | 422; erro: ErroDePedido | 'sem-permissao'; mensagem: string };

/** Os estados que ocupam Blocos, em SQL: a lista vem do domínio (constantes, nunca texto de fora). */
const OCUPAM = `(${ESTADOS_QUE_OCUPAM.map((e) => `'${e}'`).join(', ')})`;

export function agendar(db: Banco, pessoa: Pessoa, papelAtivo: Papel, pedido: Pedido, agora: Date, cfg: Config): Resultado {
  // A permissão vem do papel ativo da sessão e da pessoa gravada, nunca do que o formulário diz.
  if (papelAtivo !== 'morador' || !pessoa.apartamento) {
    return { ok: false, status: 403, erro: 'sem-permissao', mensagem: 'Só um Morador pode agendar a Quadra.' };
  }
  const v = validarPedido(pedido, agora, cfg, { apartamento: pessoa.apartamento, agendamentos: agendadosDoDia(db, pedido.dia) });
  if (!v.ok) return { ok: false, status: 422, erro: v.erro, mensagem: v.mensagem };

  // O estado vem da regra, nunca do formulário: até o Limite de três horas confirma na hora; acima disso fica pendente.
  const agendamento: Agendamento = { id: randomUUID(), moradorId: pessoa.id, apartamento: pessoa.apartamento, inicio: v.inicio, fim: v.fim, estado: v.longo ? 'pendente' : 'confirmado' };
  db.prepare('INSERT INTO agendamentos (id, morador_id, apartamento, inicio, fim, estado, criado_em, justificativa, prazo, prazo_ajuste) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(agendamento.id, agendamento.moradorId, agendamento.apartamento, v.inicio.getTime(), v.fim.getTime(), agendamento.estado, agora.getTime(), v.justificativa, v.prazo ? v.prazo.getTime() : null, v.prazoAjuste || null);
  // Se o pedido já nasce com menos de 1h para o prazo, o aviso de prazo sai na hora do envio.
  if (v.longo) avisarPrazos(db, agora, cfg, agendamento.id);
  return { ok: true, agendamento };
}

type Linha = { id: string; morador_id: string; apartamento: string; nome: string; inicio: number; fim: number; estado: string };

function linhasDoDia(db: Banco, dia: string, soOcupam: boolean): Linha[] {
  return db.prepare(`SELECT a.id, a.morador_id, a.apartamento, p.nome, a.inicio, a.fim, a.estado
    FROM agendamentos a JOIN pessoas p ON p.id = a.morador_id
    WHERE ${soOcupam ? `a.estado IN ${OCUPAM} AND ` : ''}a.inicio >= ? AND a.inicio < ? ORDER BY a.inicio`)
    .all(instanteDe(dia, 0).getTime(), instanteDe(somaDias(dia, 1), 0).getTime()) as Linha[];
}

/** Os Agendamentos de um dia do Condomínio em qualquer estado, para as regras do domínio. */
export function agendadosDoDia(db: Banco, dia: string): Agendado[] {
  return linhasDoDia(db, dia, false).map((l) => ({ inicio: new Date(l.inicio), fim: new Date(l.fim), estado: l.estado, apartamento: l.apartamento }));
}

/**
 * O que um Morador pode ver de cada Agendamento da agenda. A privacidade se resolve aqui, antes da tela:
 * de outro Apartamento só saem o horário e se está pendente. Nome, Apartamento e identificador não saem do servidor.
 */
export type OcupacaoVisivel =
  | (Periodo & { pendente: boolean; de: 'voce' | 'apartamento'; id: string; quem: string })
  | (Periodo & { pendente: boolean; de: 'outro' });

export function ocupacoesVisiveis(db: Banco, dia: string, pessoa: Pessoa): OcupacaoVisivel[] {
  return linhasDoDia(db, dia, true).map((l): OcupacaoVisivel => {
    const base = { inicio: new Date(l.inicio), fim: new Date(l.fim), pendente: l.estado === 'pendente' };
    if (l.morador_id === pessoa.id) return { ...base, de: 'voce', id: l.id, quem: l.nome.split(' ')[0] ?? l.nome };
    if (l.apartamento === pessoa.apartamento) return { ...base, de: 'apartamento', id: l.id, quem: l.nome.split(' ')[0] ?? l.nome };
    return { ...base, de: 'outro' };
  });
}

const primeiroNome = (nome: string) => nome.split(' ')[0] ?? nome;

/** Os Agendamentos do Morador ("meus") ou de todo o Apartamento ("apto"). Nunca traz os de outro Apartamento. */
/** Os Agendamentos de quem pergunta (ou do Apartamento dele), do mais recente para o mais antigo, uma página por vez. */
export function listarAgendamentos(db: Banco, pessoa: Pessoa, visao: 'meus' | 'apto', pedida: number): Pagina<ItemDeLista> {
  const filtro = visao === 'apto' ? 'a.apartamento = ?' : 'a.morador_id = ?';
  const valor = visao === 'apto' ? pessoa.apartamento : pessoa.id;
  return paginar<{ id: string; morador_id: string; inicio: number; fim: number; estado: string; prazo: number | null; nome: string }, ItemDeLista>(db, {
    colunas: 'a.id, a.morador_id, a.inicio, a.fim, a.estado, a.prazo, p.nome',
    de: `agendamentos a JOIN pessoas p ON p.id = a.morador_id WHERE ${filtro}`,
    ordem: 'a.inicio DESC, a.id', parametros: [valor ?? ''], pedida,
    mapear: (l) => ({
      id: l.id, inicio: new Date(l.inicio), fim: new Date(l.fim), estado: l.estado,
      prazo: l.prazo === null ? null : new Date(l.prazo), responsavel: primeiroNome(l.nome), meu: l.morador_id === pessoa.id
    })
  });
}

export type DetalheDeAgendamento = Agendamento & {
  cancelamento: { porNome: string; em: Date } | null;
  moradorNome: string;
  justificativa: string | null;
  prazo: Date | null;
  prazoAjuste: string | null;
  decisao: { porNome: string; em: Date; observacao: string | null } | null;
};

/** Lê o Agendamento inteiro, sem checar quem pergunta: quem chama decide quem pode ver (Apartamento ou Aprovador). */
export function detalheDoAgendamento(db: Banco, id: string): DetalheDeAgendamento | null {
  const l = db.prepare(`SELECT a.id, a.morador_id, a.apartamento, a.inicio, a.fim, a.estado, a.justificativa, a.prazo, a.prazo_ajuste,
      a.decisao_em, a.decisao_obs, p.nome, d.nome AS decisor
    FROM agendamentos a JOIN pessoas p ON p.id = a.morador_id LEFT JOIN pessoas d ON d.id = a.decisao_por WHERE a.id = ?`).get(id) as
    { id: string; morador_id: string; apartamento: string; inicio: number; fim: number; estado: string; justificativa: string | null;
      prazo: number | null; prazo_ajuste: string | null; decisao_em: number | null; decisao_obs: string | null; nome: string; decisor: string | null } | undefined;
  if (!l) return null;
  const c = db.prepare(`SELECT p.nome, a.em FROM auditoria a JOIN pessoas p ON p.id = a.pessoa_id
    WHERE a.agendamento_id = ? AND a.tipo = 'cancelamento' ORDER BY a.em DESC LIMIT 1`).get(id) as { nome: string; em: number } | undefined;
  return {
    cancelamento: c ? { porNome: c.nome, em: new Date(c.em) } : null,
    id: l.id, moradorId: l.morador_id, apartamento: l.apartamento, inicio: new Date(l.inicio), fim: new Date(l.fim), estado: l.estado,
    moradorNome: l.nome, justificativa: l.justificativa, prazo: l.prazo === null ? null : new Date(l.prazo), prazoAjuste: l.prazo_ajuste,
    decisao: l.decisor && l.decisao_em !== null ? { porNome: l.decisor, em: new Date(l.decisao_em), observacao: l.decisao_obs } : null
  };
}

/** Um Agendamento só abre para quem mora no mesmo Apartamento. Para o resto, é como se não existisse. */
export function agendamentoDoApartamento(db: Banco, id: string, pessoa: Pessoa): DetalheDeAgendamento | null {
  const a = detalheDoAgendamento(db, id);
  return a && pessoa.apartamento && a.apartamento === pessoa.apartamento ? a : null;
}

export type ResultadoDoCancelamento = { ok: true } | { ok: false; status: 403 | 422; mensagem: string };

const SO_O_RESPONSAVEL = 'Só o Morador responsável pode cancelar este Agendamento.';

/**
 * Só o Morador responsável cancela, no papel de Morador. Quem não é o responsável, e um Agendamento que não existe,
 * recebem a mesma recusa, para não revelar quais Agendamentos existem.
 */
export function cancelar(db: Banco, pessoa: Pessoa, papelAtivo: Papel, id: string, agora: Date, cfg: Config): ResultadoDoCancelamento {
  if (papelAtivo !== 'morador') return { ok: false, status: 403, mensagem: SO_O_RESPONSAVEL };

  // O estado é lido dentro da transação e o UPDATE confere que ele não mudou: uma decisão ou expiração no meio não é sobrescrita.
  db.exec('BEGIN IMMEDIATE');
  try {
    const l = db.prepare('SELECT morador_id, inicio, fim, estado FROM agendamentos WHERE id = ?').get(id) as
      { morador_id: string; inicio: number; fim: number; estado: string } | undefined;
    if (!l || l.morador_id !== pessoa.id) { db.exec('ROLLBACK'); return { ok: false, status: 403, mensagem: SO_O_RESPONSAVEL }; }

    const pode = podeCancelar({ estado: l.estado, inicio: new Date(l.inicio), fim: new Date(l.fim) }, agora, cfg);
    if (!pode.pode) { db.exec('ROLLBACK'); return { ok: false, status: 422, mensagem: pode.motivo }; }

    const mudou = db.prepare("UPDATE agendamentos SET estado = 'cancelado' WHERE id = ? AND estado = ?").run(id, l.estado);
    if (mudou.changes !== 1) { db.exec('ROLLBACK'); return { ok: false, status: 422, mensagem: 'Este Agendamento já não está ativo.' }; }
    db.prepare("INSERT INTO auditoria (id, tipo, agendamento_id, pessoa_id, em, observacao) VALUES (?, 'cancelamento', ?, ?, ?, '')")
      .run(randomUUID(), id, pessoa.id, agora.getTime());
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return { ok: true };
}

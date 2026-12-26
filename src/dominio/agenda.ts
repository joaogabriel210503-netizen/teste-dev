// Módulo de domínio da agenda da Quadra. Roda sem banco, sem rede e sem tela:
// o relógio entra sempre por parâmetro. Cresce a cada ticket.
import type { Config } from '../config.ts';
import { diaMes, diaValido, duracaoTexto, hhmm, instanteDe, localDe, minutosDe, somaDias } from './tempo.ts';

// ---------- Blocos ----------

/** O intervalo que um Agendamento ocupa. */
export type Periodo = { inicio: Date; fim: Date };

/** Um Agendamento já feito, em qualquer estado. */
export type Agendado = Periodo & { apartamento: string; estado: string };

export const ESTADOS_QUE_OCUPAM = ['confirmado', 'pendente', 'aprovado'];

/** Só confirmado, pendente e aprovado ocupam Blocos e contam no Limite diário. */
export function ocupa(estado: string): boolean {
  return ESTADOS_QUE_OCUPAM.includes(estado);
}

export type Bloco<T extends Periodo = Periodo> = {
  inicioMin: number;
  rotulo: string;
  inicio: Date;
  situacao: 'livre' | 'passou' | 'ocupado';
  /** Quem ocupa o Bloco, quando situacao é 'ocupado'. */
  ocupacao?: T;
  /** O primeiro Bloco de um Agendamento é o que leva o nome e o horário na tela. */
  primeiro?: boolean;
};

/** Blocos do Horário de funcionamento de um dia. Um Bloco que já começou não está mais disponível. */
export function blocosDoDia<T extends Periodo = Periodo>(dia: string, agora: Date, cfg: Config, ocupacoes: T[] = []): Bloco<T>[] {
  const blocos: Bloco<T>[] = [];
  for (let m = cfg.abre; m < cfg.fecha; m += cfg.bloco) {
    const inicio = instanteDe(dia, m);
    const fim = instanteDe(dia, m + cfg.bloco);
    const ocupacao = ocupacoes.find((o) => o.inicio < fim && o.fim > inicio);
    if (ocupacao) {
      blocos.push({ inicioMin: m, rotulo: hhmm(m), inicio, situacao: 'ocupado', ocupacao, primeiro: ocupacao.inicio.getTime() === inicio.getTime() });
    } else {
      blocos.push({ inicioMin: m, rotulo: hhmm(m), inicio, situacao: inicio < agora ? 'passou' : 'livre' });
    }
  }
  return blocos;
}

// ---------- Janela de agendamento ----------

/** Os dias que a agenda mostra: de hoje até hoje + a Janela, no dia do Condomínio. */
export function diasDaJanela(agora: Date, cfg: Config): string[] {
  const hoje = localDe(agora).dia;
  return Array.from({ length: cfg.janelaDias + 1 }, (_, i) => somaDias(hoje, i));
}

/** A Janela vale de agora até agora + 30 dias, contada pelo instante, e inclui as duas pontas. */
export function dentroDaJanela(instante: Date, agora: Date, cfg: Config): boolean {
  const limite = agora.getTime() + cfg.janelaDias * 86_400_000;
  return instante.getTime() >= agora.getTime() && instante.getTime() <= limite;
}

// ---------- Pedido de Agendamento ----------

export type Pedido = { dia: string; ini: string; fim: string; justificativa?: string };

const MAX_JUSTIFICATIVA = 1000;

export type ErroDePedido = 'campos' | 'sobreposicao' | 'limite-diario' | 'fora-bloco' | 'ordem' | 'antes-abertura' | 'depois-fechamento' | 'janela' | 'antecedencia' | 'sem-justificativa' | 'justificativa-longa';

/** `longo` é o pedido acima do Limite de três horas: vira pendente e traz Justificativa e Prazo de Aprovação. */
export type PedidoValido = { ok: true; inicio: Date; fim: Date; duracaoMin: number; longo: boolean; prazo: Date | null; justificativa: string | null };

/** O momento limite para decidir um pedido pendente: 24h antes do início (o ajuste ao Expediente é de outro ticket). */
export function prazoDeAprovacao(inicio: Date, cfg: Config): Date {
  return new Date(inicio.getTime() - cfg.antecedenciaLongoH * 3600_000);
}
export type PedidoRecusado = { ok: false; erro: ErroDePedido; mensagem: string };

/** O que o domínio precisa saber de fora para julgar um pedido: de quem é e o que já foi agendado. */
export type ContextoDoPedido = { apartamento: string; agendamentos: Agendado[] };

/**
 * Confere um pedido contra as regras da agenda. `agendamentos` podem vir em qualquer estado e de qualquer dia:
 * o domínio decide sozinho quais ocupam Blocos e contam no Limite diário.
 */
export function validarPedido(pedido: Pedido, agora: Date, cfg: Config, contexto: ContextoDoPedido): PedidoValido | PedidoRecusado {
  const no = (erro: ErroDePedido, mensagem: string): PedidoRecusado => ({ ok: false, erro, mensagem });

  if (!pedido.dia || !pedido.ini.trim() || !pedido.fim.trim() || !diaValido(pedido.dia)) {
    return no('campos', 'Preencha o dia, o início e o fim do Agendamento.');
  }
  const ini = minutosDe(pedido.ini);
  const fim = minutosDe(pedido.fim);
  if (ini === null || fim === null) return no('campos', 'Preencha o início e o fim no formato 18:00.');

  if (ini % cfg.bloco || fim % cfg.bloco) {
    const [torto, texto] = ini % cfg.bloco ? [ini, pedido.ini] : [fim, pedido.fim];
    const sugestao = Math.min(Math.round(torto / cfg.bloco) * cfg.bloco, cfg.fecha);
    return no('fora-bloco', `Os horários seguem Blocos de ${cfg.bloco} minutos. Use ${hhmm(sugestao)} no lugar de ${texto}.`);
  }
  if (fim <= ini) return no('ordem', 'O fim precisa ser depois do início.');
  if (ini < cfg.abre) return no('antes-abertura', `A Quadra abre às ${hhmm(cfg.abre)}. Escolha um início a partir desse horário.`);
  if (fim > cfg.fecha) return no('depois-fechamento', `A Quadra fecha às ${hhmm(cfg.fecha)}. O Agendamento precisa terminar até lá.`);

  const inicio = instanteDe(pedido.dia, ini);
  if (inicio < agora) {
    return no('janela', `Esse horário já passou. A agenda aceita do momento atual até ${cfg.janelaDias} dias à frente.`);
  }
  if (!dentroDaJanela(inicio, agora, cfg)) {
    const limite = localDe(new Date(agora.getTime() + cfg.janelaDias * 86_400_000)).dia;
    return no('janela', `Esse dia está fora da Janela de agendamento. A agenda abre até ${diaMes(limite)} (${cfg.janelaDias} dias à frente).`);
  }
  const fimInstante = instanteDe(pedido.dia, fim);
  const doDia = contexto.agendamentos.filter((a) => ocupa(a.estado) && localDe(a.inicio).dia === pedido.dia);
  const choque = doDia.filter((o) => o.inicio < fimInstante && o.fim > inicio).sort((a, b) => a.inicio.getTime() - b.inicio.getTime())[0];
  if (choque) {
    const faixa = `das ${hhmm(localDe(choque.inicio).minutos)} às ${hhmm(localDe(choque.fim).minutos)}`;
    return no('sobreposicao', `Esse horário se sobrepõe a outro Agendamento, ${faixa}${choque.estado === 'pendente' ? ' (pedido pendente de Aprovação)' : ''}. Escolha Blocos livres.`);
  }
  const doApartamento = doDia.filter((a) => a.apartamento === contexto.apartamento);
  if (doApartamento.length >= cfg.limiteDiario) {
    const pendente = doApartamento.some((a) => a.estado === 'pendente') ? ' (um pedido pendente já conta)' : '';
    return no('limite-diario', `O Apto ${contexto.apartamento} já tem um Agendamento em ${diaMes(pedido.dia)}. O Limite diário é de ${cfg.limiteDiario} por Apartamento, somando todos os Moradores${pendente}.`);
  }
  const duracaoMin = fim - ini;
  if (duracaoMin <= cfg.limiteMin) return { ok: true, inicio, fim: fimInstante, duracaoMin, longo: false, prazo: null, justificativa: null };

  // Acima do Limite de três horas: precisa de antecedência e de Justificativa, e fica pendente.
  const limite = duracaoTexto(cfg.limiteMin);
  if (inicio.getTime() - agora.getTime() < cfg.antecedenciaLongoH * 3600_000) {
    return no('antecedencia', `Pedidos acima de ${limite} precisam de pelo menos ${cfg.antecedenciaLongoH}h de antecedência. Com menos tempo, a Quadra aceita Agendamentos de até ${limite}.`);
  }
  const justificativa = (pedido.justificativa ?? '').trim();
  if (!justificativa) return no('sem-justificativa', `Agendamentos acima de ${limite} pedem uma Justificativa. Explique por que precisa de mais tempo.`);
  if (justificativa.length > MAX_JUSTIFICATIVA) return no('justificativa-longa', `A Justificativa pode ter até ${MAX_JUSTIFICATIVA} caracteres.`);
  return { ok: true, inicio, fim: fimInstante, duracaoMin, longo: true, prazo: prazoDeAprovacao(inicio, cfg), justificativa };
}

// ---------- Estados ----------

export type Tom = 'verde' | 'alerta' | 'perigo' | 'cinza';

const ROTULOS: Record<string, { texto: string; tom: Tom }> = {
  confirmado: { texto: 'Confirmado', tom: 'verde' },
  aprovado: { texto: 'Aprovado', tom: 'verde' },
  pendente: { texto: 'Pendente', tom: 'alerta' },
  recusado: { texto: 'Recusado', tom: 'perigo' },
  expirado: { texto: 'Expirado', tom: 'cinza' },
  cancelado: { texto: 'Cancelado', tom: 'cinza' }
};

/** O rótulo que a pessoa vê. "Realizado" é só de exibição: o estado guardado continua confirmado ou aprovado. */
export function rotuloDoEstado(estado: string, fim: Date, agora: Date): { texto: string; tom: Tom } {
  if ((estado === 'confirmado' || estado === 'aprovado') && fim <= agora) return { texto: 'Realizado', tom: 'cinza' };
  return ROTULOS[estado] ?? { texto: estado, tom: 'cinza' };
}

/** Um Agendamento é "próximo" enquanto ocupa Blocos e ainda não terminou. */
export function ehProximo(estado: string, fim: Date, agora: Date): boolean {
  return (estado === 'confirmado' || estado === 'pendente' || estado === 'aprovado') && fim > agora;
}

// ---------- Cancelamento ----------

export type PodeCancelar = { pode: true } | { pode: false; motivo: string };

/** O Cancelamento vale até `cancelaH` horas antes do início. Depois disso o Agendamento segue valendo. */
export function podeCancelar(a: { estado: string; inicio: Date; fim: Date }, agora: Date, cfg: Config): PodeCancelar {
  if (a.estado !== 'confirmado') return { pode: false, motivo: 'Este Agendamento já não está ativo.' };
  if (a.fim <= agora) return { pode: false, motivo: 'Este Agendamento já aconteceu.' };
  if (a.inicio.getTime() - agora.getTime() < cfg.cancelaH * 3600_000) {
    return { pode: false, motivo: `Faltam menos de ${cfg.cancelaH}h para o início, então o Agendamento segue valendo.` };
  }
  return { pode: true };
}

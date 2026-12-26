// Módulo de domínio da agenda da Quadra. Roda sem banco, sem rede e sem tela:
// o relógio entra sempre por parâmetro. Cresce a cada ticket.
import type { Config } from '../config.ts';
import { diaMes, diaValido, duracaoTexto, hhmm, instanteDe, localDe, minutosDe, somaDias } from './tempo.ts';

// ---------- Blocos ----------

/** Um Agendamento que ocupa Blocos da agenda. */
export type Ocupacao = { id: string; moradorId: string; inicio: Date; fim: Date };

export type Bloco = {
  inicioMin: number;
  rotulo: string;
  inicio: Date;
  situacao: 'livre' | 'passou' | 'ocupado';
  /** Quem ocupa o Bloco, quando situacao é 'ocupado'. */
  ocupacao?: Ocupacao;
  /** O primeiro Bloco de um Agendamento é o que leva o nome e o horário na tela. */
  primeiro?: boolean;
};

/** Blocos do Horário de funcionamento de um dia. Um Bloco que já começou não está mais disponível. */
export function blocosDoDia(dia: string, agora: Date, cfg: Config, ocupacoes: Ocupacao[] = []): Bloco[] {
  const blocos: Bloco[] = [];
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

export type Pedido = { dia: string; ini: string; fim: string };

export type ErroDePedido = 'campos' | 'fora-bloco' | 'ordem' | 'antes-abertura' | 'depois-fechamento' | 'janela' | 'acima-do-limite';

export type PedidoValido = { ok: true; inicio: Date; fim: Date; duracaoMin: number };
export type PedidoRecusado = { ok: false; erro: ErroDePedido; mensagem: string };

/**
 * Confere um pedido contra as regras de horário. Só valida o que não depende de outros Agendamentos;
 * sobreposição, Limite diário e pedido acima do Limite de três horas chegam nos tickets deles.
 */
export function validarPedido(pedido: Pedido, agora: Date, cfg: Config): PedidoValido | PedidoRecusado {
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
  if (fim - ini > cfg.limiteMin) {
    return no('acima-do-limite', `Por enquanto a Quadra só aceita Agendamentos de até ${duracaoTexto(cfg.limiteMin)}.`);
  }
  return { ok: true, inicio, fim: instanteDe(pedido.dia, fim), duracaoMin: fim - ini };
}

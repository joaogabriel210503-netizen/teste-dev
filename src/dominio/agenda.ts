// Módulo de domínio da agenda da Quadra. Roda sem banco, sem rede e sem tela:
// o relógio entra sempre por parâmetro. Cresce a cada ticket; aqui só Blocos e Janela de agendamento.
import type { Config } from '../config.ts';
import { hhmm, instanteDe, localDe, somaDias } from './tempo.ts';

export type Bloco = {
  inicioMin: number;
  rotulo: string;
  inicio: Date;
  situacao: 'livre' | 'passou';
};

/** Blocos do Horário de funcionamento de um dia. Um Bloco que já começou não está mais disponível. */
export function blocosDoDia(dia: string, agora: Date, cfg: Config): Bloco[] {
  const blocos: Bloco[] = [];
  for (let m = cfg.abre; m < cfg.fecha; m += cfg.bloco) {
    const inicio = instanteDe(dia, m);
    blocos.push({ inicioMin: m, rotulo: hhmm(m), inicio, situacao: inicio < agora ? 'passou' : 'livre' });
  }
  return blocos;
}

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

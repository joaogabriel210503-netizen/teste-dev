// O processo agendado: expira o que venceu e avisa 1h antes do prazo. Roda com o relógio que quem chama injeta.
import type { Banco } from './banco.ts';
import type { Config } from './config.ts';
import { avisarPrazos } from './avisos.ts';
import { expirarPedidos } from './expiracao.ts';

/** Expira primeiro, para quem já passou do prazo não ganhar um aviso de 1h atrasado. */
export function rodarRotinas(db: Banco, agora: Date, cfg: Config): { expirados: number; avisados: number } {
  const expirados = expirarPedidos(db, agora);
  const avisados = avisarPrazos(db, agora, cfg);
  return { expirados, avisados };
}

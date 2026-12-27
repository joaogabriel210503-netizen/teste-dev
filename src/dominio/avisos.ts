// Regras dos Avisos: quando avisar do prazo, o texto do aviso e o link de WhatsApp da Portaria. Sem banco nem rede.
import type { Config } from '../config.ts';
import { dataHoraCurta, diaMes, hhmm, localDe } from './tempo.ts';

/** O aviso de prazo é devido a partir de prazo − AVISO_PRAZO_MIN (no instante exato já vale). */
export const avisoDePrazoDevido = (prazo: Date, agora: Date, cfg: Config): boolean =>
  prazo.getTime() - cfg.avisoPrazoMin * 60_000 <= agora.getTime();

export function textoDoAvisoDePrazo(p: { inicio: Date; prazo: Date }): { titulo: string; texto: string } {
  const l = localDe(p.prazo);
  return {
    titulo: 'Seu pedido vence em 1 hora',
    texto: `O pedido de ${dataHoraCurta(p.inicio)} ainda está sem decisão e vence às ${hhmm(l.minutos)} de ${diaMes(l.dia)}. Sem decisão até lá, ele é negado. Fale com a Portaria para cobrar.`
  };
}

/** A referência curta do pedido: a que vai na mensagem da Portaria e aparece nas telas, para cruzar as duas. */
export const referenciaDoPedido = (id: string): string => id.slice(0, 8).toUpperCase();

export type LinkDaPortaria = { url: string; texto: string };

/** A mensagem pronta e o link de WhatsApp. O texto vai codificado na URL. Sem número da Portaria configurado, não há link. */
export function linkDaPortaria(p: { nome: string; apartamento: string; referencia: string; inicio: Date }, portaria: string): LinkDaPortaria | null {
  if (!portaria) return null;
  const texto = `Olá, sou ${p.nome} (Apto ${p.apartamento}). Meu pedido ${p.referencia} para ${dataHoraCurta(p.inicio)} ainda está sem decisão. Podem me ajudar?`;
  return { url: `https://wa.me/${portaria}?text=${encodeURIComponent(texto)}`, texto };
}

/** 5511987654321 vira +55 (11) 98765-4321. Fora desse formato, só o + na frente. */
export function telefoneDaPortaria(numero: string): string {
  return numero.length === 13 ? `+${numero.slice(0, 2)} (${numero.slice(2, 4)}) ${numero.slice(4, 9)}-${numero.slice(9)}` : `+${numero}`;
}

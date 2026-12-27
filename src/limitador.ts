// Rate limit em memória, com janela deslizante e relógio injetado. Vale por processo: o app roda num processo só.
export type Regra = { max: number; janelaMs: number };

export type Limites = {
  postPorIp: Regra;
  loginFalhasPorEmailEIp: Regra;
  loginFalhasPorIp: Regra;
  loginFalhasPorEmail: Regra;
  conviteTentativasPorIp: Regra;
  conviteEmailPorAprovador: Regra;
  conviteEmailPorPessoa: Regra;
};

const MINUTO = 60_000;
const HORA = 60 * MINUTO;

export const LIMITES_PADRAO: Limites = {
  postPorIp: { max: 120, janelaMs: MINUTO },
  loginFalhasPorEmailEIp: { max: 5, janelaMs: 15 * MINUTO },
  loginFalhasPorIp: { max: 30, janelaMs: 15 * MINUTO },
  loginFalhasPorEmail: { max: 30, janelaMs: HORA },
  conviteTentativasPorIp: { max: 20, janelaMs: 15 * MINUTO },
  conviteEmailPorAprovador: { max: 20, janelaMs: HORA },
  conviteEmailPorPessoa: { max: 3, janelaMs: HORA }
};

export type Veredito = { ok: true } | { ok: false; esperaS: number };

const MAX_CHAVES = 20_000;
const MAX_TAMANHO_DA_CHAVE = 300;

export function criarLimitador(agora: () => Date) {
  const usos = new Map<string, number[]>();

  const recentes = (chave: string, regra: Regra, t: number): number[] =>
    (usos.get(chave) ?? []).filter((momento) => t - momento < regra.janelaMs);

  const veredito = (lista: number[], regra: Regra, t: number): Veredito =>
    lista.length < regra.max ? { ok: true } : { ok: false, esperaS: Math.max(1, Math.ceil(((lista[0] as number) + regra.janelaMs - t) / 1000)) };

  /** Quando há chaves demais, joga fora as que já saíram da janela mais longa. Chave nova nunca fica sem registro. */
  function limpar(t: number) {
    if (usos.size < MAX_CHAVES) return;
    for (const [chave, lista] of usos) if (t - (lista[lista.length - 1] as number) >= HORA) usos.delete(chave);
  }

  return {
    /** Só consulta: diz se a regra já estourou, sem contar um uso. */
    bloqueado(chave: string, regra: Regra): Veredito {
      const k = chave.slice(0, MAX_TAMANHO_DA_CHAVE);
      return veredito(recentes(k, regra, agora().getTime()), regra, agora().getTime());
    },
    /** Conta um uso. Se a regra já estava estourada, não conta e diz quanto falta. */
    gastar(chave: string, regra: Regra): Veredito {
      const t = agora().getTime();
      const k = chave.slice(0, MAX_TAMANHO_DA_CHAVE);
      const lista = recentes(k, regra, t);
      const v = veredito(lista, regra, t);
      if (v.ok) { limpar(t); lista.push(t); usos.set(k, lista); }
      return v;
    },
    zerar(chave: string): void { usos.delete(chave.slice(0, MAX_TAMANHO_DA_CHAVE)); }
  };
}

export type Limitador = ReturnType<typeof criarLimitador>;

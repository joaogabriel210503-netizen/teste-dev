// Paginação das listas. O tamanho da página é do servidor; do pedido vem só o número da página, e ele é conferido.
export const TAMANHO_DA_PAGINA = 20;

export type Pagina<TItem> = { itens: TItem[]; pagina: number; totalPaginas: number; total: number };

/** Só dígitos de 1 a 999999, sem sinal, espaço nem zero à esquerda. Qualquer outra coisa é a página 1. */
export const paginaPedida = (bruto: string | null): number => (/^[1-9]\d{0,5}$/.test(bruto ?? '') ? Number(bruto) : 1);

/** Uma página além do fim cai na última, nunca numa página vazia. Sem itens, há uma página só. */
export function intervaloDaPagina(total: number, pedida: number): { pagina: number; totalPaginas: number; desvio: number } {
  const totalPaginas = Math.max(1, Math.ceil(total / TAMANHO_DA_PAGINA));
  const pagina = Math.min(Math.max(1, pedida), totalPaginas);
  return { pagina, totalPaginas, desvio: (pagina - 1) * TAMANHO_DA_PAGINA };
}

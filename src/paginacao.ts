// Lê uma página de uma lista no banco: conta o total e traz só as linhas da página, com LIMIT e OFFSET.
// Os trechos de SQL são sempre texto fixo do código; tudo que vem de fora entra por parâmetro.
import type { SQLInputValue } from 'node:sqlite';
import type { Banco } from './banco.ts';
import { intervaloDaPagina, TAMANHO_DA_PAGINA, type Pagina } from './dominio/paginacao.ts';

export function paginar<TLinha, TItem>(db: Banco, o: {
  colunas: string; de: string; ordem: string; parametros: SQLInputValue[]; pedida: number; mapear: (linha: TLinha) => TItem;
}): Pagina<TItem> {
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM ${o.de}`).get(...o.parametros) as { n: number }).n;
  const { pagina, totalPaginas, desvio } = intervaloDaPagina(total, o.pedida);
  const linhas = db.prepare(`SELECT ${o.colunas} FROM ${o.de} ORDER BY ${o.ordem} LIMIT ? OFFSET ?`).all(...o.parametros, TAMANHO_DA_PAGINA, desvio) as TLinha[];
  return { itens: linhas.map(o.mapear), pagina, totalPaginas, total };
}

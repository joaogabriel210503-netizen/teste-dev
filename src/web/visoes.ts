// Telas, em HTML renderizado no servidor. Classes e textos seguem o protótipo; as cores vêm dos tokens do tema em public/css/app.css.
import type { Config } from '../config.ts';
import type { Pessoa } from '../pessoas.ts';
import type { DetalheDeAgendamento, ItemDeLista, OcupacaoVisivel } from '../agendamentos.ts';
import type { PedidoNaFila, RegistroDeDecisao } from '../aprovacao.ts';
import type { Aviso } from '../avisos.ts';
import type { PessoaDaLista } from '../convites.ts';
import type { Pagina } from '../dominio/paginacao.ts';
import type { PapelDoApp } from '../pessoas.ts';
import { referenciaDoPedido, type LinkDaPortaria } from '../dominio/avisos.ts';
import { blocosDoDia, diasDaJanela, ehProximo, ocupa, podeCancelar, prazoDeAprovacao, rotuloDoEstado } from '../dominio/agenda.ts';
import { dataHoraCurta, diaCurto, diaExtenso, diaMes, diaValido, duracaoTexto, faltaTexto, hhmm, horaCurta, instanteDe, localDe, minutosDe } from '../dominio/tempo.ts';
import { esc, icone, plural } from './html.ts';

type Aba = { rotulo: string; icone: Parameters<typeof icone>[0]; href: string; ativo: boolean; contagem?: number };

function pagina(titulo: string, corpo: string): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#1D2B53">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Jogo Marcado">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/css/app.css">
<title>${esc(titulo)} · Jogo Marcado</title>
</head>
<body>
${corpo}
</body>
</html>`;
}

function appCelular(o: { titulo: string; subtitulo?: string; conteudo: string; abas: Aba[]; voltar?: string; rodape?: string }): string {
  const nav = o.abas.length
    ? `<nav class="cel-nav" aria-label="Abas">${o.abas.map((a) => `<a href="${esc(a.href)}"${a.ativo ? ' class="ativo" aria-current="page"' : ''}>${icone(a.icone, 24)}<span>${esc(a.rotulo)}</span>${a.contagem ? `<b class="num">${a.contagem}</b>` : ''}</a>`).join('')}</nav>`
    : '';
  const esquerda = o.voltar ? `<a href="${esc(o.voltar)}" class="cel-voltar" aria-label="Voltar">${icone('voltar', 24)}</a>` : '';
  return `<div class="cel${o.abas.length ? ' com-abas' : ''}${o.rodape ? ' com-rodape' : ''}">
<header class="cel-topo"><div class="cel-topo-lado">${esquerda}</div><span class="cel-titulo" aria-hidden="true">${esc(o.titulo)}</span>
<div class="cel-topo-lado cel-topo-acoes"><a class="btn-icone" href="/conta" aria-label="Minha conta">${icone('usuario', 22)}</a></div></header>
<main class="cel-conteudo"><div class="cel-titulo-grande"><h1>${esc(o.titulo)}</h1>${o.subtitulo ? `<p>${esc(o.subtitulo)}</p>` : ''}</div>
${o.conteudo}</main>
${o.rodape ? `<div class="cel-rodape">${o.rodape}</div>` : ''}
${nav}
</div>`;
}

/** Quem tem os dois papéis troca de um para o outro aqui, no topo de cada tela do app. */
export function comSeletorDePapel(html: string, ativo: PapelDoApp): string {
  const botao = (valor: PapelDoApp, rotulo: string) =>
    `<button type="submit" name="papel" value="${valor}" aria-pressed="${ativo === valor}"${ativo === valor ? ' class="ativo"' : ''}>${rotulo}</button>`;
  const seletor = `<form class="seletor-papel" method="post" action="/papel" aria-label="Papel no app">${botao('aprovador', 'Aprovador')}${botao('morador', 'Morador')}</form>`;
  // Só as telas com a casca do app (topo e abas) levam o seletor; erro e entrada não.
  const marca = '<main class="cel-conteudo">';
  return html.includes('<header class="cel-topo">') && html.includes(marca) ? html.replace(marca, `${seletor}\n${marca}`) : html;
}

/** Anterior e próxima, com a página atual. Some quando a lista cabe numa página só. O endereço leva só o que a tela já filtra, mais o número da página. */
function navegacaoDePaginas(p: { pagina: number; totalPaginas: number }, caminho: string, extra: Record<string, string> = {}): string {
  if (p.totalPaginas <= 1) return '';
  const href = (n: number) => `${caminho}?${new URLSearchParams({ ...extra, pagina: String(n) }).toString()}`;
  const anterior = p.pagina > 1 ? `<a class="btn btn-pequeno" rel="prev" href="${esc(href(p.pagina - 1))}">Anterior</a>` : '<span></span>';
  const proxima = p.pagina < p.totalPaginas ? `<a class="btn btn-pequeno" rel="next" href="${esc(href(p.pagina + 1))}">Próxima</a>` : '<span></span>';
  return `<nav class="paginas" aria-label="Páginas">${anterior}<span class="num">Página ${p.pagina} de ${p.totalPaginas}</span>${proxima}</nav>`;
}

export function telaEntrar(o: { erro?: string; email?: string } = {}): string {
  return pagina('Entrar', `<div class="cel cel-acesso"><main class="cel-conteudo">
<img src="/assets/logo.svg" alt="Jogo Marcado" class="cel-acesso-logo">
<h1 class="cel-acesso-titulo">Reserve a Quadra sem disputa</h1>
<p class="cel-acesso-sub">Veja quando ela está livre, agende em Blocos de 30 minutos e peça mais tempo para eventos.</p>
<form class="entrar-form" method="post" action="/entrar" novalidate>
${o.erro ? `<p class="erro-geral" role="alert">${esc(o.erro)}</p>` : ''}
<div class="campo"><label for="en-email">E-mail</label><input id="en-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="nome@exemplo.com" value="${esc(o.email ?? '')}"></div>
<div class="campo"><label for="en-senha">Senha</label><input id="en-senha" name="senha" type="password" autocomplete="current-password"></div>
<button class="btn btn-primario btn-grande btn-bloco" type="submit">Entrar</button>
<p class="entrar-nota">Só Moradores cadastrados por um Aprovador entram no app.</p>
</form></main></div>`);
}

export function abasDoMorador(ativo: 'agenda' | 'meus' | 'avisos' | null, naoLidos = 0): Aba[] {
  return [
    { rotulo: 'Agenda', icone: 'calendario', href: '/morador/agenda', ativo: ativo === 'agenda' },
    { rotulo: 'Agendamentos', icone: 'tarefas', href: '/morador/meus', ativo: ativo === 'meus' },
    { rotulo: 'Avisos', icone: 'sino', href: '/morador/avisos', ativo: ativo === 'avisos', contagem: naoLidos }
  ];
}

export function telaAgenda(o: { diaEscolhido: string | null; agora: Date; cfg: Config; ocupacoes: (dia: string) => OcupacaoVisivel[]; feito?: boolean; naoLidos?: number }): string {
  const { agora, cfg } = o;
  const dias = diasDaJanela(agora, cfg);
  const hoje = dias[0] as string;
  const dia = o.diaEscolhido && dias.includes(o.diaEscolhido) ? o.diaEscolhido : hoje;
  const paginaAtual = Math.floor(dias.indexOf(dia) / 7);
  const ultimaPagina = Math.floor((dias.length - 1) / 7);
  const semana = dias.slice(paginaAtual * 7, paginaAtual * 7 + 7);
  const link = (i: number) => `/morador/agenda?dia=${dias[i * 7]}`;

  const chips = semana.map((d) => {
    const [, , numero] = d.split('-');
    const [nome] = diaCurto(d).split(' ');
    const qtd = o.ocupacoes(d).length;
    return `<a class="mo-dia${d === dia ? ' ativo' : ''}" href="/morador/agenda?dia=${d}"${d === dia ? ' aria-current="date"' : ''} aria-label="${esc(diaExtenso(d))}${qtd ? `, ${plural(qtd, 'Agendamento', 'Agendamentos')}` : ', livre'}"><small>${esc(nome)}</small><b class="num">${Number(numero)}</b><i${qtd ? ' class="tem"' : ''} aria-hidden="true"></i></a>`;
  }).join('');

  const anterior = paginaAtual === 0
    ? `<span class="btn-icone" aria-label="Semana anterior" aria-disabled="true">${icone('voltar')}</span>`
    : `<a class="btn-icone" href="${link(paginaAtual - 1)}" aria-label="Semana anterior">${icone('voltar')}</a>`;
  const proxima = paginaAtual === ultimaPagina
    ? `<span class="btn-icone" aria-label="Próxima semana" aria-disabled="true">${icone('avancar')}</span>`
    : `<a class="btn-icone" href="${link(paginaAtual + 1)}" aria-label="Próxima semana">${icone('avancar')}</a>`;

  const blocos = blocosDoDia(dia, agora, cfg, o.ocupacoes(dia));
  const livres = blocos.filter((b) => b.situacao === 'livre').length;
  const linhas = blocos.map((b) => {
    const hora = `<span class="mo-hora num">${b.rotulo}</span>`;
    if (b.situacao === 'livre') {
      return `<li><a class="mo-bloco mo-livre" href="/morador/agendar?dia=${dia}&amp;ini=${b.rotulo}">${hora}<span class="mo-txt">Livre</span>${icone('mais', 18)}</a></li>`;
    }
    if (b.situacao === 'passou') return `<li><div class="mo-bloco mo-passou">${hora}<span class="mo-txt">Encerrado</span></div></li>`;
    const oc = b.ocupacao as OcupacaoVisivel;
    const faixa = `${hhmm(localDe(oc.inicio).minutos)}–${hhmm(localDe(oc.fim).minutos)}`;
    const nome = oc.de === 'voce' ? 'Seu Agendamento' : oc.de === 'apartamento' ? `Seu Apartamento · ${oc.quem}` : oc.pendente ? 'Pendente de Aprovação' : 'Ocupado';
    const txt = b.primeiro ? `<strong>${esc(nome)}</strong> <small>${faixa}</small>` : `<small>${esc(nome)} · continua</small>`;
    const marca = b.primeiro ? icone(oc.pendente ? 'relogio' : 'cadeado', 17) : '';
    const classes = `mo-bloco mo-oc ${oc.pendente ? 'mo-pend' : 'mo-conf'}${oc.de === 'voce' ? ' mo-meu' : ''}`;
    const conteudo = `${hora}<span class="mo-txt">${txt}</span>${marca}`;
    return oc.de === 'outro'
      ? `<li><div class="${classes}">${conteudo}</div></li>`
      : `<li><a class="${classes}" href="/morador/agendamentos/${oc.id}">${conteudo}</a></li>`;
  }).join('');

  const lotado = livres === 0 && blocos.some((b) => b.situacao === 'ocupado')
    ? '<p class="alerta-info">Este dia está <strong>lotado</strong>. Tente outro dia da semana acima.</p>' : '';
  const legenda = '<ul class="mo-legenda" aria-label="Legenda"><li><i class="mo-l mo-l-livre"></i>Livre</li><li><i class="mo-l mo-l-conf"></i>Confirmado</li><li><i class="mo-l mo-l-pend"></i>Pendente de Aprovação</li></ul>';
  const cabecalho = `<div class="mo-dia-cab"><h2>${esc(diaExtenso(dia))}${dia === hoje ? ' <span class="selo selo-apoio">Hoje</span>' : ''}</h2><p>${livres ? `${plural(livres, 'Bloco livre', 'Blocos livres')} de 30 minutos` : 'Nenhum Bloco livre neste dia'}</p></div>`;
  const conteudo = `${o.feito ? '<p class="alerta-ok" role="status">Agendamento confirmado.</p>' : ''}<section class="mo-semana-bloco"><div class="mo-semana">${anterior}<span>${diaMes(semana[0] as string)} a ${diaMes(semana[semana.length - 1] as string)}</span>${proxima}</div><div class="mo-dias">${chips}</div></section>
${cabecalho}${lotado}${legenda}
<p class="mo-fechada">Fechada até ${horaCurta(cfg.abre)}</p><ul class="mo-blocos">${linhas}</ul><p class="mo-fechada">Fechada a partir das ${horaCurta(cfg.fecha)}</p>`;

  return pagina('Agenda', appCelular({
    titulo: 'Agenda',
    subtitulo: `Quadra de futsal · aberta das ${horaCurta(cfg.abre)} às ${horaCurta(cfg.fecha)}`,
    conteudo,
    rodape: `<a class="btn btn-primario btn-grande" href="/morador/agendar?dia=${dia}">${icone('mais', 18)}Agendar a Quadra</a>`,
    abas: abasDoMorador('agenda', o.naoLidos)
  }));
}

export type Rascunho = { dia: string; ini: string; fim: string; justificativa?: string };

export function telaAgendar(o: { rascunho: Rascunho; erro?: string; apartamento: string; cfg: Config }): string {
  const { rascunho: f, cfg } = o;
  const mi = minutosDe(f.ini);
  const mf = minutosDe(f.fim);
  const duracao = mi !== null && mf !== null && mf > mi ? mf - mi : 0;
  const longo = duracao > cfg.limiteMin;
  let resumo = '';
  if (duracao && !longo) {
    resumo = `<div class="mo-resumo">${icone('check', 20)}<div><strong>${duracaoTexto(duracao)}: confirma na hora</strong><p>Até ${duracaoTexto(cfg.limiteMin)} não precisa de Aprovação.</p></div></div>`;
  } else if (longo) {
    const prazo = diaValido(f.dia) && mi !== null ? prazoDeAprovacao(instanteDe(f.dia, mi), cfg) : null;
    const textoDoPrazo = prazo ? ` Prazo de Aprovação: <b>${dataHoraCurta(prazo.prazo)}</b>${prazo.ajustado ? ` (ajustado ao Expediente da administração: ${esc(prazo.motivo)})` : ''}.` : '';
    resumo = `<div class="mo-resumo mo-resumo-longo">${icone('relogio', 20)}<div><strong>${duracaoTexto(duracao)}: acima do Limite de ${duracaoTexto(cfg.limiteMin)}</strong><p>Vira um pedido pendente: os Blocos ficam reservados para você desde o envio e um Aprovador decide.${textoDoPrazo}</p></div></div>`;
  }
  const justificativa = `<div class="campo"><label for="mo-just">Justificativa</label><textarea id="mo-just" name="justificativa" rows="4" maxlength="1000" placeholder="Ex.: aniversário de 10 anos, com 18 crianças">${esc(f.justificativa ?? '')}</textarea><span class="ajuda">Obrigatória acima de ${duracaoTexto(cfg.limiteMin)}. O Aprovador lê antes de decidir.</span></div>`;
  const form = `${o.erro ? `<p class="erro-geral" role="alert">${esc(o.erro)}</p>` : ''}
<div class="campo"><label for="mo-dia">Dia</label><input id="mo-dia" name="dia" type="date" value="${esc(f.dia)}"></div>
<div class="mo-par"><div class="campo"><label for="mo-ini">Início</label><input id="mo-ini" name="ini" type="time" step="${cfg.bloco * 60}" value="${esc(f.ini)}"></div>
<div class="campo"><label for="mo-fim">Fim</label><input id="mo-fim" name="fim" type="time" step="${cfg.bloco * 60}" value="${esc(f.fim)}"></div></div>
<p class="mo-dica">Blocos de ${cfg.bloco} minutos (18:00, 18:30…), das ${hhmm(cfg.abre)} às ${hhmm(cfg.fecha)}, até ${cfg.janelaDias} dias à frente.</p>
${resumo}${justificativa}`;
  const tela = appCelular({
    titulo: 'Agendar a Quadra',
    subtitulo: `Apto ${o.apartamento} · um Agendamento por dia, somando todos os Moradores do Apartamento.`,
    conteudo: form,
    voltar: '/morador/agenda',
    rodape: `<button type="submit" class="btn btn-primario btn-grande">${icone(longo ? 'relogio' : 'check', 18)}${longo ? 'Enviar pedido para Aprovação' : 'Confirmar Agendamento'}</button>`,
    abas: []
  });
  return pagina('Agendar a Quadra', `<form class="mo-envolve" method="post" action="/morador/agendar" novalidate>${tela}</form>`);
}


const seloDoEstado = (estado: string, fim: Date, agora: Date) => {
  const r = rotuloDoEstado(estado, fim, agora);
  return `<span class="selo selo-${r.tom}">${esc(r.texto)}</span>`;
};

export function telaMeus(o: { itens: Pagina<ItemDeLista>; visao: 'meus' | 'apto'; apartamento: string; agora: Date; naoLidos?: number }): string {
  const { visao, agora } = o;
  const itens = o.itens.itens;
  const proximos = itens.filter((i) => ehProximo(i.estado, i.fim, agora)).sort((x, y) => x.inicio.getTime() - y.inicio.getTime());
  const anteriores = itens.filter((i) => !ehProximo(i.estado, i.fim, agora)).sort((x, y) => y.inicio.getTime() - x.inicio.getTime());
  const linha = (i: ItemDeLista) => {
    const l = localDe(i.inicio);
    const texto = duracaoTexto(Math.round((i.fim.getTime() - i.inicio.getTime()) / 60000))
      + (visao === 'apto' && !i.meu ? ` · ${i.responsavel}` : '')
      + (i.estado === 'pendente' && i.prazo ? ` · decisão até ${dataHoraCurta(i.prazo)}` : '');
    return `<li><a href="/morador/agendamentos/${i.id}" class="cel-lista-linha"><span class="cel-lista-meio"><strong>${esc(diaCurto(l.dia))} · ${hhmm(l.minutos)}–${hhmm(localDe(i.fim).minutos)}</strong><small>${esc(texto)}</small></span><span class="cel-lista-dir">${seloDoEstado(i.estado, i.fim, agora)}</span>${icone('avancar', 18)}</a></li>`;
  };
  const grupo = (titulo: string, lista: ItemDeLista[]) => lista.length ? `<h2 class="cel-lista-titulo">${titulo}</h2><ul class="cel-lista">${lista.map(linha).join('')}</ul>` : '';
  const vazio = (titulo: string, texto: string) => `<div class="vazio"><h3>${esc(titulo)}</h3><p>${esc(texto)}</p><a class="btn btn-primario" href="/morador/agenda">Ver a agenda</a></div>`;

  let corpo = grupo('Próximos', proximos) + grupo('Anteriores', anteriores);
  if (!itens.length) {
    corpo = vazio(visao === 'apto' ? 'Nenhum Agendamento no seu Apartamento' : 'Você ainda não agendou a Quadra', 'Escolha um Bloco livre na agenda e confirme em poucos toques.');
  } else if (!proximos.length) {
    corpo = vazio('Nada marcado por enquanto', 'Seus próximos Agendamentos aparecem aqui.') + corpo;
  }
  const seg = `<div class="segmentado" role="tablist"><a href="/morador/meus"${visao === 'meus' ? ' class="ativo" aria-current="page"' : ''}>Meus</a><a href="/morador/meus?visao=apto"${visao === 'apto' ? ' class="ativo" aria-current="page"' : ''}>Apto ${esc(o.apartamento)}</a></div>`;
  return pagina('Agendamentos', appCelular({
    titulo: 'Agendamentos',
    conteudo: `${seg}<div class="mo-espaco"></div>${corpo}${navegacaoDePaginas(o.itens, '/morador/meus', visao === 'apto' ? { visao } : {})}`,
    rodape: `<a class="btn btn-primario btn-grande" href="/morador/agendar">${icone('mais', 18)}Agendar a Quadra</a>`,
    abas: abasDoMorador('meus', o.naoLidos)
  }));
}

export type OpcoesDoDetalhe = { agora: Date; pessoaId: string; cfg: Config; abrirCancelamento?: boolean; erro?: string; feito?: 'cancelado' | 'pendente'; naoLidos?: number };

export function telaAgendamento(a: DetalheDeAgendamento, o: OpcoesDoDetalhe): string {
  const { agora } = o;
  const l = localDe(a.inicio);
  const minutos = Math.round((a.fim.getTime() - a.inicio.getTime()) / 60000);
  const referencia = a.justificativa !== null ? `<small>${referenciaDoPedido(a.id)}</small>` : '';
  const ficha = `<section class="mo-ficha"><div class="mo-ficha-topo">${seloDoEstado(a.estado, a.fim, agora)}${referencia}</div>
<h2 class="mo-quando">${esc(diaExtenso(l.dia))}</h2><p class="mo-horas num">${hhmm(l.minutos)} – ${hhmm(localDe(a.fim).minutos)} <span>${duracaoTexto(minutos)}</span></p>
<dl class="mo-dl"><div><dt>Responsável</dt><dd>${esc(a.moradorNome)}${a.moradorId === o.pessoaId ? ' (você)' : ''}</dd></div><div><dt>Apartamento</dt><dd>${esc(a.apartamento)}</dd></div></dl></section>`;

  let cartoes = '';
  if (a.estado === 'pendente' && a.prazo) {
    cartoes += `<section class="cartao mo-card mo-prazo"><h3>${icone('relogio', 18)}Prazo de Aprovação</h3><p class="mo-prazo-data num">${dataHoraCurta(a.prazo)} <span>${faltaTexto(agora, a.prazo)}</span></p>
<p>Os Blocos já estão reservados para você. Sem decisão até esse momento, o pedido é tratado como negado e os Blocos voltam a ficar livres.${a.prazoAjuste ? ` O prazo foi ajustado ao Expediente da administração (${esc(a.prazoAjuste)}).` : ''}</p>${a.moradorId === o.pessoaId && o.cfg.portaria !== '' ? `<a class="btn btn-pequeno btn-primario" href="/morador/avisos?portaria=${esc(a.id)}">${icone('whatsapp', 16)}Falar com a Portaria</a>` : ''}</section>`;
  }
  if (a.justificativa) cartoes += `<section class="cartao mo-card"><h3>Justificativa</h3><p>${esc(a.justificativa)}</p></section>`;
  if (a.decisao) {
    cartoes += `<section class="cartao mo-card"><h3>${a.estado === 'recusado' ? 'Recusado' : 'Aprovado'} por ${esc(a.decisao.porNome)}</h3><p class="mo-pequeno">${dataHoraCurta(a.decisao.em)}</p>${a.decisao.observacao ? `<blockquote class="mo-citacao">${esc(a.decisao.observacao)}</blockquote>` : ''}</section>`;
  }
  if (a.estado === 'expirado' && a.prazo) {
    cartoes += `<section class="cartao mo-card"><h3>Sem decisão a tempo</h3><p>O Prazo de Aprovação (${dataHoraCurta(a.prazo)}) passou sem decisão. O pedido foi tratado como negado; os Blocos e o Limite diário do dia voltaram.</p></section>`;
  }
  if (a.estado === 'cancelado' && a.cancelamento) {
    cartoes += `<section class="cartao mo-card"><h3>Cancelado</h3><p>Por ${esc(a.cancelamento.porNome)} em ${dataHoraCurta(a.cancelamento.em)}. Os Blocos e o Limite diário foram liberados.</p></section>`;
  }

  const dono = a.moradorId === o.pessoaId;
  const pedido = a.estado === 'pendente';
  // O pedido pendente cancela até ser decidido ou expirar; os demais, enquanto não terminaram.
  const ativo = pedido || (ocupa(a.estado) && a.fim > agora);
  const veredito = podeCancelar(a, agora, o.cfg);
  const enderecoDoDetalhe = `/morador/agendamentos/${a.id}`;
  let rodape = '';
  if (dono && ativo) {
    rodape = veredito.pode
      ? `<a class="btn btn-perigo btn-grande" href="${enderecoDoDetalhe}?cancelar=1">${icone('fechar', 18)}${pedido ? 'Cancelar pedido' : 'Cancelar Agendamento'}</a>`
      : `<p class="mo-motivo">${esc(veredito.motivo)}</p><button type="button" class="btn btn-perigo btn-grande" disabled>${icone('fechar', 18)}Cancelar Agendamento</button>`;
  } else if (!dono && ocupa(a.estado) && a.fim > agora) {
    rodape = `<p class="mo-motivo">Só ${esc(a.moradorNome.split(' ')[0])}, responsável, pode cancelar.</p>`;
  }
  const folha = o.abrirCancelamento && dono && ativo && veredito.pode
    ? `<div class="folha-fundo" role="dialog" aria-modal="true" aria-label="${pedido ? 'Cancelar este pedido?' : 'Cancelar este Agendamento?'}"><a class="folha-fora" href="${enderecoDoDetalhe}" aria-label="Manter"></a>
<div class="folha"><span class="folha-alca" aria-hidden="true"></span><h2>${pedido ? 'Cancelar este pedido?' : 'Cancelar este Agendamento?'}</h2><p>Os Blocos e o Limite diário do dia são liberados na hora e outro Morador pode usar a Quadra.</p>
<form method="post" action="${enderecoDoDetalhe}/cancelar"><button class="btn btn-perigo btn-grande btn-bloco" type="submit">Cancelar Agendamento</button></form><a class="btn btn-grande btn-bloco" href="${enderecoDoDetalhe}">Manter</a></div></div>`
    : '';
  const avisos = (o.feito === 'pendente' ? '<p class="alerta-ok" role="status">Pedido enviado. Os Blocos já estão reservados para você.</p>' : '')
    + (o.feito === 'cancelado' ? '<p class="alerta-ok" role="status">Agendamento cancelado. A Quadra está livre de novo nesse horário.</p>' : '')
    + (o.erro ? `<p class="erro-geral" role="alert">${esc(o.erro)}</p>` : '');
  return pagina('Agendamento', appCelular({
    titulo: 'Agendamento',
    conteudo: avisos + ficha + cartoes + folha,
    rodape: rodape || undefined,
    abas: abasDoMorador(null, o.naoLidos),
    voltar: '/morador/meus'
  }));
}

const ICONE_DO_AVISO: Record<string, string> = { 'prazo-1h': 'alerta', aprovado: 'check', recusado: 'perdido', expirado: 'relogio' };

export type FolhaDaPortaria = LinkDaPortaria & { telefone: string };

export function telaAvisos(o: { avisos: Pagina<Aviso>; naoLidos: number; portariaConfigurada: boolean; folha?: FolhaDaPortaria }): string {
  const cartoes = o.avisos.itens.map((v) => {
    let acoes = '';
    if (v.agendamentoId) acoes += `<form method="post" action="/morador/avisos/${esc(v.id)}/abrir"><button class="btn btn-pequeno" type="submit">Ver Agendamento</button></form>`;
    if (v.tipo === 'prazo-1h' && v.agendamentoPendente && v.agendamentoId && o.portariaConfigurada) {
      acoes += `<a class="btn btn-pequeno btn-primario" href="/morador/avisos?portaria=${esc(v.agendamentoId)}">${icone('whatsapp', 16)}Falar com a Portaria</a>`;
    }
    return `<article class="mo-aviso${v.lido ? '' : ' novo'} tipo-${esc(v.tipo)}"><div class="mo-aviso-ic">${icone((ICONE_DO_AVISO[v.tipo] ?? 'info') as Parameters<typeof icone>[0], 20)}</div>
<div class="mo-aviso-corpo"><header><strong>${esc(v.titulo)}</strong>${v.lido ? '' : '<span class="selo selo-destaque">Novo</span>'}</header><p>${esc(v.texto)}</p><small>${dataHoraCurta(v.em)}</small><div class="mo-aviso-acoes">${acoes}</div></div></article>`;
  }).join('');
  const vazio = '<section class="cartao mo-card"><h3>Nenhum aviso por enquanto</h3><p>Decisões, prazos e expirações dos seus pedidos aparecem aqui, dentro do app.</p><a class="btn" href="/morador/agenda">Ver a agenda</a></section>';
  const lerTodos = o.naoLidos ? '<form method="post" action="/morador/avisos/ler-todos"><button type="submit" class="btn btn-sutil btn-pequeno mo-ler-todos">Marcar todos como lidos</button></form>' : '';
  const folha = o.folha
    ? `<div class="folha-fundo" role="dialog" aria-modal="true" aria-label="Falar com a Portaria"><a class="folha-fora" href="/morador/avisos" aria-label="Fechar"></a>
<div class="folha"><span class="folha-alca" aria-hidden="true"></span><h2>Falar com a Portaria</h2><p>Portaria: <strong class="num">${esc(o.folha.telefone)}</strong>. A mensagem já vai pronta no WhatsApp:</p>
<blockquote class="mo-citacao">${esc(o.folha.texto)}</blockquote>
<a class="btn btn-primario btn-grande btn-bloco" href="${esc(o.folha.url)}" target="_blank" rel="noopener noreferrer">${icone('whatsapp', 18)}Abrir WhatsApp</a>
<a class="btn btn-grande btn-bloco" href="/morador/avisos">Fechar</a></div></div>`
    : '';
  return pagina('Avisos', appCelular({
    titulo: 'Avisos', subtitulo: o.naoLidos ? plural(o.naoLidos, 'aviso novo', 'avisos novos') : 'Tudo em dia',
    conteudo: `${lerTodos}<div class="mo-avisos">${o.avisos.total ? cartoes : vazio}</div>${navegacaoDePaginas(o.avisos, '/morador/avisos')}${folha}`,
    abas: abasDoMorador('avisos', o.naoLidos)
  }));
}

export function abasDoAprovador(ativo: 'pendentes' | 'moradores' | 'decisoes' | null, pendentes: number): Aba[] {
  return [
    { rotulo: 'Pendentes', icone: 'relogio', href: '/aprovador/pendentes', ativo: ativo === 'pendentes', contagem: pendentes },
    { rotulo: 'Moradores', icone: 'usuario', href: '/aprovador/moradores', ativo: ativo === 'moradores' },
    { rotulo: 'Decisões', icone: 'tarefas', href: '/aprovador/decisoes', ativo: ativo === 'decisoes' }
  ];
}

const AVISO_DA_LISTA = {
  cadastrado: ['alerta-ok', 'Morador cadastrado. O convite foi enviado por e-mail.'],
  reenviado: ['alerta-ok', 'Convite reenviado por e-mail.'],
  'sem-email': ['erro-geral', 'Morador cadastrado, mas o e-mail do convite não saiu. Abra o Morador e use Reenviar convite.'],
  'falha-reenvio': ['erro-geral', 'O e-mail do convite não saiu. Tente reenviar de novo em instantes.'],
  'papel-dado': ['alerta-ok', 'Papel de Aprovador concedido.'],
  'papel-tirado': ['alerta-ok', 'Papel de Aprovador retirado.']
} as const;

export type FeitoDeMoradores = keyof typeof AVISO_DA_LISTA;
export const ehFeitoDeMoradores = (v: string | null): v is FeitoDeMoradores => v !== null && Object.hasOwn(AVISO_DA_LISTA, v);

export type FolhaDeMoradores =
  | { tipo: 'cadastro'; rascunho: { nome: string; email: string; apartamento: string }; erro?: string }
  | { tipo: 'pessoa'; pessoa: PessoaDaLista; erro?: string };

export function telaMoradores(o: { pessoas: Pagina<PessoaDaLista>; pendentes: number; euId?: string; feito?: FeitoDeMoradores; folha?: FolhaDeMoradores }): string {
  // Ao abrir e fechar a folha de uma pessoa, a lista volta para a mesma página.
  const naPagina = o.pessoas.pagina > 1 ? `&pagina=${o.pessoas.pagina}` : '';
  const voltar = o.pessoas.pagina > 1 ? `/aprovador/moradores?pagina=${o.pessoas.pagina}` : '/aprovador/moradores';
  const linha = (p: PessoaDaLista) => {
    const situacao = p.entrou ? 'Já entrou no app' : '';
    const texto = [p.aprovador ? 'Aprovador' : '', p.apartamento ? `Apto ${p.apartamento}` : '', situacao].filter(Boolean).join(' · ');
    const selo = p.convite === 'pendente' ? '<span class="selo selo-alerta">Convite pendente</span>' : p.convite === 'vencido' ? '<span class="selo selo-perigo">Convite vencido</span>' : '';
    return `<li><a href="/aprovador/moradores?pessoa=${esc(p.id)}${esc(naPagina)}" class="cel-lista-linha"><span class="cel-lista-meio"><strong>${esc(p.nome)}</strong><small>${esc(texto)}</small></span><span class="cel-lista-dir">${selo}</span>${icone('avancar', 18)}</a></li>`;
  };
  // A consulta já entrega a página ordenada: Aprovadores primeiro, depois por Apartamento.
  const aprovadores = o.pessoas.itens.filter((p) => p.aprovador);
  const moradores = o.pessoas.itens.filter((p) => !p.aprovador);
  const grupo = (titulo: string, lista: PessoaDaLista[]) => lista.length ? `<h2 class="cel-lista-titulo">${titulo}</h2><ul class="cel-lista">${lista.map(linha).join('')}</ul>` : '';
  const aviso = o.feito ? `<p class="${AVISO_DA_LISTA[o.feito][0]}" role="${AVISO_DA_LISTA[o.feito][0] === 'alerta-ok' ? 'status' : 'alert'}">${AVISO_DA_LISTA[o.feito][1]}</p>` : '';

  let folha = '';
  if (o.folha?.tipo === 'cadastro') {
    const r = o.folha.rascunho;
    folha = `<div class="folha-fundo" role="dialog" aria-modal="true" aria-label="Cadastrar Morador"><a class="folha-fora" href="${voltar}" aria-label="Fechar"></a>
<div class="folha"><span class="folha-alca" aria-hidden="true"></span><h2>Cadastrar Morador</h2>
<form method="post" action="/aprovador/moradores">${o.folha.erro ? `<p class="erro-geral" role="alert">${esc(o.folha.erro)}</p>` : ''}
<div class="campo"><label for="ap-nome">Nome completo</label><input id="ap-nome" name="nome" type="text" autocomplete="off" value="${esc(r.nome)}"></div>
<div class="campo"><label for="ap-email">E-mail</label><input id="ap-email" name="email" type="email" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(r.email)}"><span class="ajuda">A pessoa recebe um convite por e-mail para criar a própria senha.</span></div>
<div class="campo"><label for="ap-apto">Apartamento</label><input id="ap-apto" name="apartamento" type="text" inputmode="numeric" placeholder="Ex.: 304" value="${esc(r.apartamento)}"><span class="ajuda">Só quem mora no Condomínio entra no app.</span></div>
<button type="submit" class="btn btn-primario btn-grande btn-bloco">${icone('mais', 18)}Cadastrar Morador</button></form></div></div>`;
  } else if (o.folha?.tipo === 'pessoa') {
    const p = o.folha.pessoa;
    const reenviar = p.convite
      ? `<p class="ap-nota">${p.convite === 'vencido' ? 'O convite venceu.' : 'O convite ainda vale.'} Reenviar gera um link novo e o anterior deixa de funcionar.</p>
<form method="post" action="/aprovador/moradores/${esc(p.id)}/convite"><button type="submit" class="btn btn-primario btn-grande btn-bloco">Reenviar convite</button></form>`
      : '';
    const eleMesmo = p.id === o.euId;
    const papel = p.aprovador
      ? `<p class="ap-nota">Aprovador decide pedidos acima de três horas, cadastra Moradores e dá ou tira o papel de outras pessoas.</p>
<form method="post" action="/aprovador/moradores/${esc(p.id)}/papel/tirar"><button type="submit" class="btn btn-perigo btn-grande btn-bloco"${eleMesmo ? ' disabled' : ''}>Tirar o papel de Aprovador</button></form>${eleMesmo ? '<p class="ap-nota">Você não pode tirar o próprio papel. Peça a outro Aprovador.</p>' : ''}`
      : `<p class="ap-nota">Dar o papel de Aprovador passa esta pessoa a decidir pedidos. Aprovadores não agendam a Quadra.</p>
<form method="post" action="/aprovador/moradores/${esc(p.id)}/papel/dar"><button type="submit" class="btn btn-primario btn-grande btn-bloco">${icone('check', 18)}Dar o papel de Aprovador</button></form>`;
    folha = `<div class="folha-fundo" role="dialog" aria-modal="true" aria-label="${esc(p.nome)}"><a class="folha-fora" href="${voltar}" aria-label="Fechar"></a>
<div class="folha"><span class="folha-alca" aria-hidden="true"></span><h2>${esc(p.nome)}</h2>
<p><strong>${p.aprovador ? 'Aprovador' : 'Morador'}</strong> · ${p.apartamento ? `Apto ${esc(p.apartamento)}` : 'Não mora no Condomínio'}</p><p>${esc(p.email)}</p>
<p>${p.entrou ? 'Já entrou no app.' : 'Ainda não criou a senha.'}</p>${o.folha.erro ? `<p class="erro-geral" role="alert">${esc(o.folha.erro)}</p>` : ''}${papel}${reenviar}<a class="btn btn-grande btn-bloco" href="${voltar}">Fechar</a></div></div>`;
  }
  const subtitulo = plural(o.pessoas.total, 'pessoa cadastrada', 'pessoas cadastradas');
  return pagina('Moradores', appCelular({
    titulo: 'Moradores', subtitulo,
    conteudo: aviso + grupo('Aprovadores', aprovadores) + grupo('Moradores', moradores) + navegacaoDePaginas(o.pessoas, '/aprovador/moradores') + folha,
    rodape: `<a class="btn btn-primario btn-grande" href="/aprovador/moradores?cadastrar=1">${icone('mais', 18)}Cadastrar Morador</a>`,
    abas: abasDoAprovador('moradores', o.pendentes)
  }));
}

export function telaConvite(o: { nome: string; acao: string; erro?: string }): string {
  return pagina('Criar senha', `<div class="cel cel-acesso"><main class="cel-conteudo">
<img src="/assets/logo.svg" alt="Jogo Marcado" class="cel-acesso-logo">
<h1 class="cel-acesso-titulo">Crie sua senha</h1>
<p class="cel-acesso-sub">Olá${o.nome ? `, ${esc(o.nome.split(' ')[0])}` : ''}. Escolha uma senha para entrar no app e agendar a Quadra.</p>
<form class="entrar-form" method="post" action="${esc(o.acao)}" novalidate>
${o.erro ? `<p class="erro-geral" role="alert">${esc(o.erro)}</p>` : ''}
<div class="campo"><label for="cv-senha">Senha</label><input id="cv-senha" name="senha" type="password" autocomplete="new-password"><span class="ajuda">Pelo menos 10 caracteres.</span></div>
<div class="campo"><label for="cv-confirma">Repita a senha</label><input id="cv-confirma" name="confirmacao" type="password" autocomplete="new-password"></div>
<button class="btn btn-primario btn-grande btn-bloco" type="submit">Criar senha e entrar</button>
</form></main></div>`);
}

export function telaConviteInvalido(mensagem: string): string {
  return pagina('Convite', `<div class="cel cel-acesso"><main class="cel-conteudo">
<h1 class="cel-acesso-titulo">Convite indisponível</h1><p class="cel-acesso-sub">${esc(mensagem)}</p><p><a href="/entrar">Ir para a entrada</a></p></main></div>`);
}

const TRECHO_DO_PEDIDO = (i: Date, f: Date) => `${diaCurto(localDe(i).dia)} · ${hhmm(localDe(i).minutos)}–${hhmm(localDe(f).minutos)}`;

export function telaPendentes(o: { fila: Pagina<PedidoNaFila>; agora: Date }): string {
  const cartoes = o.fila.itens.map((p) => {
    const urgente = p.prazo.getTime() - o.agora.getTime() < 24 * 3600_000;
    const minutos = Math.round((p.fim.getTime() - p.inicio.getTime()) / 60000);
    return `<a class="ap-pedido${urgente ? ' urgente' : ''}" href="/aprovador/pedidos/${esc(p.id)}"><header><strong>${esc(TRECHO_DO_PEDIDO(p.inicio, p.fim))}</strong><span class="ap-dur num">${duracaoTexto(minutos)}</span></header>
<p class="ap-quem">${esc(p.moradorNome)} · Apto ${esc(p.apartamento)}</p><p class="ap-just">${esc(p.justificativa)}</p>
<footer><span class="selo selo-${urgente ? 'alerta' : 'cinza'}">Decidir até ${dataHoraCurta(p.prazo)}</span><small>${esc(faltaTexto(o.agora, p.prazo))}</small></footer></a>`;
  }).join('');
  const vazio = '<section class="cartao mo-card"><h3>Nenhum pedido pendente</h3><p>Quando um Morador pedir a Quadra por mais de três horas, o pedido aparece aqui, do prazo mais curto para o mais longo.</p></section>';
  return pagina('Pendentes', appCelular({
    titulo: 'Pendentes',
    subtitulo: o.fila.total ? `${plural(o.fila.total, 'pedido espera', 'pedidos esperam')} decisão, ordenados pelo prazo` : 'Nada esperando decisão',
    conteudo: o.fila.total ? `<div class="ap-lista">${cartoes}</div>${navegacaoDePaginas(o.fila, '/aprovador/pendentes')}` : vazio,
    abas: abasDoAprovador('pendentes', o.fila.total)
  }));
}

const VERBO_DO_REGISTRO = { aprovacao: 'aprovou', recusa: 'recusou', cancelamento: 'cancelou' } as const;
const SELO_DO_REGISTRO = { aprovacao: ['verde', 'Aprovado'], recusa: ['perigo', 'Recusado'], cancelamento: ['cinza', 'Cancelado'] } as const;

export function telaDecisoes(o: { registros: Pagina<RegistroDeDecisao>; pendentes: number }): string {
  const itens = o.registros.itens.map((r) => {
    const [tom, rotulo] = SELO_DO_REGISTRO[r.tipo];
    const conteudo = `<header><span class="selo selo-${tom}">${rotulo}</span>${r.autoaprovacao ? '<span class="selo selo-alerta">Autoaprovação</span>' : ''}<small>${dataHoraCurta(r.em)}</small></header>
<p><strong>${esc(r.porNome)}</strong> ${VERBO_DO_REGISTRO[r.tipo]} ${esc(TRECHO_DO_PEDIDO(r.inicio, r.fim))} · ${esc(r.moradorNome.split(' ')[0])}, Apto ${esc(r.apartamento)}</p>${r.observacao ? `<blockquote class="mo-citacao">${esc(r.observacao)}</blockquote>` : ''}`;
    return r.tipo === 'cancelamento'
      ? `<article class="ap-registro">${conteudo}</article>`
      : `<a class="ap-registro" href="/aprovador/pedidos/${esc(r.agendamentoId)}">${conteudo}</a>`;
  }).join('');
  const vazio = '<section class="cartao mo-card"><h3>Nenhuma decisão ainda</h3><p>Aprovações, recusas e Cancelamentos ficam registrados aqui.</p></section>';
  return pagina('Decisões', appCelular({
    titulo: 'Decisões', subtitulo: 'Quem decidiu ou cancelou, quando e com qual observação.',
    conteudo: itens ? `<div class="ap-registros">${itens}</div>${navegacaoDePaginas(o.registros, '/aprovador/decisoes')}` : vazio,
    abas: abasDoAprovador('decisoes', o.pendentes)
  }));
}

export function telaPedido(a: DetalheDeAgendamento, o: { agora: Date; pendentes: number; erro?: string; feito?: 'aprovado' | 'recusado'; recusa?: { observacao: string; erro?: string } }): string {
  const l = localDe(a.inicio);
  const minutos = Math.round((a.fim.getTime() - a.inicio.getTime()) / 60000);
  const pendente = a.estado === 'pendente';
  const ficha = `<section class="mo-ficha"><div class="mo-ficha-topo">${seloDoEstado(a.estado, a.fim, o.agora)}<small>${referenciaDoPedido(a.id)}</small></div>
<h2 class="mo-quando">${esc(diaExtenso(l.dia))}</h2><p class="mo-horas num">${hhmm(l.minutos)} – ${hhmm(localDe(a.fim).minutos)} <span>${duracaoTexto(minutos)}</span></p>
<dl class="mo-dl"><div><dt>Morador</dt><dd>${esc(a.moradorNome)}</dd></div><div><dt>Apartamento</dt><dd>${esc(a.apartamento)}</dd></div></dl></section>`;
  let cartoes = `<section class="cartao mo-card"><h3>Justificativa</h3><p>${esc(a.justificativa)}</p></section>`;
  if (pendente && a.prazo) {
    cartoes += `<section class="cartao mo-card mo-prazo"><h3>${icone('relogio', 18)}Prazo de Aprovação</h3><p class="mo-prazo-data num">${dataHoraCurta(a.prazo)} <span>${faltaTexto(o.agora, a.prazo)}</span></p>
<p>Sem decisão até esse momento, o pedido é negado e os Blocos voltam a ficar livres.${a.prazoAjuste ? ` Prazo ajustado ao Expediente (${esc(a.prazoAjuste)}).` : ''}</p></section>`;
  }
  if (a.decisao) {
    cartoes += `<section class="cartao mo-card"><h3>${a.estado === 'recusado' ? 'Recusado' : 'Aprovado'} por ${esc(a.decisao.porNome)}</h3><p class="mo-pequeno">${dataHoraCurta(a.decisao.em)}</p>${a.decisao.observacao ? `<blockquote class="mo-citacao">${esc(a.decisao.observacao)}</blockquote>` : ''}</section>`;
  }
  const endereco = `/aprovador/pedidos/${esc(a.id)}`;
  const avisos = (o.feito === 'aprovado' ? '<p class="alerta-ok" role="status">Pedido aprovado. O Morador recebe o aviso no app.</p>' : '')
    + (o.feito === 'recusado' ? '<p class="alerta-ok" role="status">Pedido recusado. O Morador vê a sua observação.</p>' : '')
    + (o.erro ? `<p class="erro-geral" role="alert">${esc(o.erro)}</p>` : '');
  const rodape = pendente
    ? `<form method="post" action="${endereco}/aprovar"><button type="submit" class="btn btn-primario btn-grande btn-bloco">${icone('check', 18)}Aprovar pedido</button></form><a class="btn btn-grande btn-bloco" href="${endereco}?recusar=1">Recusar com observação</a>`
    : undefined;
  const folha = o.recusa && pendente
    ? `<div class="folha-fundo" role="dialog" aria-modal="true" aria-label="Recusar pedido"><a class="folha-fora" href="${endereco}" aria-label="Fechar"></a>
<div class="folha"><span class="folha-alca" aria-hidden="true"></span><h2>Recusar pedido</h2>
<form method="post" action="${endereco}/recusar"><p>${esc(a.moradorNome.split(' ')[0])} vai ver esta observação. Explique o motivo.</p>${o.recusa.erro ? `<p class="erro-geral" role="alert">${esc(o.recusa.erro)}</p>` : ''}
<div class="campo"><label for="ap-obs">Observação para o Morador</label><textarea id="ap-obs" name="obs" rows="5" placeholder="Ex.: Nesse dia a Quadra estará em manutenção.">${esc(o.recusa.observacao)}</textarea></div>
<button class="btn btn-perigo btn-grande btn-bloco" type="submit">Recusar pedido</button></form></div></div>`
    : '';
  return pagina('Pedido', appCelular({ titulo: 'Pedido', conteudo: avisos + ficha + cartoes + folha, rodape, abas: abasDoAprovador(null, o.pendentes), voltar: '/aprovador/pendentes' }));
}

export function telaConta(pessoa: Pessoa, abas: Aba[]): string {
  const papel = pessoa.aprovador ? 'Aprovador' : `Morador · Apto ${pessoa.apartamento}`;
  return pagina('Minha conta', appCelular({
    titulo: 'Minha conta',
    conteudo: `<div class="conta-cab"><div><strong>${esc(pessoa.nome)}</strong><small>${esc(papel)}</small><small>${esc(pessoa.email)}</small></div></div>
<form method="post" action="/sair"><button class="btn btn-grande btn-bloco" type="submit">${icone('sair', 18)}Sair do app</button></form>`,
    abas,
    voltar: pessoa.aprovador ? '/aprovador/pendentes' : '/morador/agenda'
  }));
}

export function telaErro(status: number, mensagem: string): string {
  return pagina('Erro', `<div class="cel cel-acesso"><main class="cel-conteudo"><h1 class="cel-acesso-titulo">${status}</h1><p class="cel-acesso-sub">${esc(mensagem)}</p><p><a href="/">Voltar ao início</a></p></main></div>`);
}

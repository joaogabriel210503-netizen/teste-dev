// Telas, em HTML renderizado no servidor. Classes e textos seguem o protótipo; as cores vêm dos tokens do tema em public/css/app.css.
import type { Config } from '../config.ts';
import type { Pessoa } from '../pessoas.ts';
import { blocosDoDia, diasDaJanela } from '../dominio/agenda.ts';
import { diaCurto, diaExtenso, diaMes, horaCurta } from '../dominio/tempo.ts';
import { esc, icone, plural } from './html.ts';

type Aba = { rotulo: string; icone: Parameters<typeof icone>[0]; href: string; ativo: boolean };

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

function appCelular(o: { titulo: string; subtitulo?: string; conteudo: string; abas: Aba[]; voltar?: string }): string {
  const nav = o.abas.length
    ? `<nav class="cel-nav" aria-label="Abas">${o.abas.map((a) => `<a href="${esc(a.href)}"${a.ativo ? ' class="ativo" aria-current="page"' : ''}>${icone(a.icone, 24)}<span>${esc(a.rotulo)}</span></a>`).join('')}</nav>`
    : '';
  const esquerda = o.voltar ? `<a href="${esc(o.voltar)}" class="cel-voltar" aria-label="Voltar">${icone('voltar', 24)}</a>` : '';
  return `<div class="cel${o.abas.length ? ' com-abas' : ''}">
<header class="cel-topo"><div class="cel-topo-lado">${esquerda}</div><span class="cel-titulo" aria-hidden="true">${esc(o.titulo)}</span>
<div class="cel-topo-lado cel-topo-acoes"><a class="btn-icone" href="/conta" aria-label="Minha conta">${icone('usuario', 22)}</a></div></header>
<main class="cel-conteudo"><div class="cel-titulo-grande"><h1>${esc(o.titulo)}</h1>${o.subtitulo ? `<p>${esc(o.subtitulo)}</p>` : ''}</div>
${o.conteudo}</main>
${nav}
</div>`;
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

export function abasDoMorador(ativo: 'agenda'): Aba[] {
  return [{ rotulo: 'Agenda', icone: 'calendario', href: '/morador/agenda', ativo: ativo === 'agenda' }];
}

export function telaAgenda(o: { diaEscolhido: string | null; agora: Date; cfg: Config }): string {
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
    return `<a class="mo-dia${d === dia ? ' ativo' : ''}" href="/morador/agenda?dia=${d}"${d === dia ? ' aria-current="date"' : ''} aria-label="${esc(diaExtenso(d))}"><small>${esc(nome)}</small><b class="num">${Number(numero)}</b><i aria-hidden="true"></i></a>`;
  }).join('');

  const anterior = paginaAtual === 0
    ? `<span class="btn-icone" aria-label="Semana anterior" aria-disabled="true">${icone('voltar')}</span>`
    : `<a class="btn-icone" href="${link(paginaAtual - 1)}" aria-label="Semana anterior">${icone('voltar')}</a>`;
  const proxima = paginaAtual === ultimaPagina
    ? `<span class="btn-icone" aria-label="Próxima semana" aria-disabled="true">${icone('avancar')}</span>`
    : `<a class="btn-icone" href="${link(paginaAtual + 1)}" aria-label="Próxima semana">${icone('avancar')}</a>`;

  const blocos = blocosDoDia(dia, agora, cfg);
  const livres = blocos.filter((b) => b.situacao === 'livre').length;
  const linhas = blocos.map((b) => b.situacao === 'livre'
    ? `<li><div class="mo-bloco mo-livre"><span class="mo-hora num">${b.rotulo}</span><span class="mo-txt">Livre</span></div></li>`
    : `<li><div class="mo-bloco mo-passou"><span class="mo-hora num">${b.rotulo}</span><span class="mo-txt">Encerrado</span></div></li>`).join('');

  const cabecalho = `<div class="mo-dia-cab"><h2>${esc(diaExtenso(dia))}${dia === hoje ? ' <span class="selo selo-apoio">Hoje</span>' : ''}</h2><p>${livres ? `${plural(livres, 'Bloco livre', 'Blocos livres')} de 30 minutos` : 'Nenhum Bloco livre neste dia'}</p></div>`;
  const conteudo = `<section class="mo-semana-bloco"><div class="mo-semana">${anterior}<span>${diaMes(semana[0] as string)} a ${diaMes(semana[semana.length - 1] as string)}</span>${proxima}</div><div class="mo-dias">${chips}</div></section>
${cabecalho}
<p class="mo-fechada">Fechada até ${horaCurta(cfg.abre)}</p><ul class="mo-blocos">${linhas}</ul><p class="mo-fechada">Fechada a partir das ${horaCurta(cfg.fecha)}</p>`;

  return pagina('Agenda', appCelular({
    titulo: 'Agenda',
    subtitulo: `Quadra de futsal · aberta das ${horaCurta(cfg.abre)} às ${horaCurta(cfg.fecha)}`,
    conteudo,
    abas: abasDoMorador('agenda')
  }));
}

export function telaPendentes(): string {
  return pagina('Pendentes', appCelular({
    titulo: 'Pedidos pendentes',
    conteudo: '<p class="mo-fechada">A fila de pedidos para decidir chega em breve.</p>',
    abas: [{ rotulo: 'Pendentes', icone: 'relogio', href: '/aprovador/pendentes', ativo: true }]
  }));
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

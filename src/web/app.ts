// Servidor HTTP: rotas, sessão e permissões. Toda regra é checada aqui, nunca só na tela.
import type { IncomingMessage, ServerResponse, RequestListener } from 'node:http';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Banco } from '../banco.ts';
import type { Config } from '../config.ts';
import { agendamentoDoApartamento, agendar, cancelar, listarAgendamentos, ocupacoesVisiveis } from '../agendamentos.ts';
import { abrirAviso, avisosDoMorador, lerTodos, naoLidos, pedidoParaPortaria } from '../avisos.ts';
import { linkDaPortaria, telefoneDaPortaria } from '../dominio/avisos.ts';
import { aceitarConvite, buscarPessoaDaLista, cadastrarMorador, CONVITE_INVALIDO, enviarConvite, listarPessoas, pessoaDoConvite, reenviarConvite } from '../convites.ts';
import type { EnviarEmail } from '../email.ts';
import { criarLimitador, LIMITES_PADRAO, type Limites, type Veredito } from '../limitador.ts';
import { definirAprovador } from '../papeis.ts';
import { aprovar, contarPendentes, pedidoParaDecidir, pedidosPendentes, recusar, registroDeDecisoes } from '../aprovacao.ts';
import { paginaPedida } from '../dominio/paginacao.ts';
import { diaValido, hhmm, localDe, minutosDe } from '../dominio/tempo.ts';
import { buscarPorEmail, normalizarEmail, papeisDe, papelInicial, type PapelDoApp, type Pessoa } from '../pessoas.ts';
import { conferirSenha, HASH_FALSO, SEM_SENHA } from '../senha.ts';
import { criarSessao, DURACAO_SESSAO_MS, encerrarSessao, papelDaSessao, pessoaDaSessao, trocarPapelDaSessao } from '../sessoes.ts';
import { abasDoAprovador, abasDoMorador, comSeletorDePapel, telaAvisos, ehFeitoDeMoradores, telaConvite, telaConviteInvalido, telaMoradores, telaAgenda, telaAgendamento, telaAgendar, telaMeus, telaConta, telaEntrar, telaDecisoes, telaErro, telaPedido, telaPendentes } from './visoes.ts';

export type Opcoes = {
  db: Banco; config: Config; agora: () => Date; cookieSeguro: boolean; enviarEmail: EnviarEmail; urlBase: string;
  limites?: Partial<Limites>;
  /** Atrás de um proxy reverso, o IP de quem pede é o último endereço de X-Forwarded-For. Sem proxy, esse cabeçalho é ignorado. */
  confiarProxy?: boolean;
};

const PUBLICO = fileURLToPath(new URL('../../public', import.meta.url));
const TIPOS: Record<string, string> = {
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png'
};
const MAX_CORPO = 16 * 1024;
const MAX_CAMPOS = 40;
const MAX_VALOR = 8192;
const TIPO_DO_FORMULARIO = 'application/x-www-form-urlencoded';

// Arquivos estáticos carregados na subida: só o que está nesta tabela é servido, então não há caminho a atravessar.
const estaticos = new Map<string, { tipo: string; dados: Buffer }>();
(function carregar(pasta: string) {
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) { carregar(caminho); continue; }
    estaticos.set('/' + relative(PUBLICO, caminho).split('\\').join('/'), { tipo: TIPOS[extname(nome)] ?? 'application/octet-stream', dados: readFileSync(caminho) });
  }
})(PUBLICO);

const CABECALHOS_SEGURANCA = {
  'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'cache-control': 'no-store'
};

/** Respostas de quem tem os dois papéis levam o seletor no topo. Cada requisição registra o papel ativo aqui. */
const SELETOR_DE_PAPEL = new WeakMap<ServerResponse, PapelDoApp>();

function responder(res: ServerResponse, status: number, corpo: string | Buffer, tipo = 'text/html; charset=utf-8', extra: Record<string, string | string[]> = {}) {
  const ativo = SELETOR_DE_PAPEL.get(res);
  if (ativo && typeof corpo === 'string' && tipo.startsWith('text/html') && status < 500) corpo = comSeletorDePapel(corpo, ativo);
  res.writeHead(status, { 'content-type': tipo, ...CABECALHOS_SEGURANCA, ...extra });
  res.end(corpo);
}

const redirecionar = (res: ServerResponse, para: string, extra: Record<string, string | string[]> = {}) =>
  responder(res, 303, '', 'text/plain', { location: para, ...extra });

function lerCookie(req: IncomingMessage, nome: string): string | null {
  for (const parte of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return v.join('=');
  }
  return null;
}

async function lerCorpo(req: IncomingMessage): Promise<URLSearchParams | null> {
  let total = 0;
  const partes: Buffer[] = [];
  for await (const parte of req) {
    total += (parte as Buffer).length;
    if (total > MAX_CORPO) return null;
    partes.push(parte as Buffer);
  }
  const campos = new URLSearchParams(Buffer.concat(partes).toString('utf8'));
  let quantos = 0;
  for (const [, valor] of campos) {
    if (++quantos > MAX_CAMPOS || valor.length > MAX_VALOR) return null;
  }
  return campos;
}

/** O IP de quem pede: o do socket, ou o último de X-Forwarded-For quando há proxy confiável. Só serve de chave de rate limit. */
function ipDe(req: IncomingMessage, confiarProxy: boolean): string {
  if (confiarProxy) {
    const encaminhado = req.headers['x-forwarded-for'];
    const ultimo = (Array.isArray(encaminhado) ? encaminhado.join(',') : encaminhado)?.split(',').at(-1)?.trim();
    if (ultimo) return ultimo;
  }
  return req.socket.remoteAddress ?? 'desconhecido';
}

/** Só aceita POST feito pelas páginas do próprio app: a origem precisa ser o mesmo host. */
function origemConfere(req: IncomingMessage): boolean {
  const origem = req.headers.origin;
  if (!origem) return false;
  try { return new URL(origem).host === req.headers.host; } catch { return false; }
}

/** Um % malformado na URL não derruba nada: vira um identificador que não existe. */
function identificador(bruto: string): string {
  try { return decodeURIComponent(bruto); } catch { return ''; }
}

export function criarApp(op: Opcoes): RequestListener {
  const { db, config } = op;
  const limites: Limites = { ...LIMITES_PADRAO, ...op.limites };
  const limitador = criarLimitador(op.agora);

  const muitasTentativas = (res: ServerResponse, v: Extract<Veredito, { ok: false }>) =>
    responder(res, 429, telaErro(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.'), 'text/html; charset=utf-8', { 'retry-after': String(v.esperaS) });

  function cookieDeSessao(token: string, maxAge: number) {
    return `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${op.cookieSeguro ? '; Secure' : ''}`;
  }

  function quemEsta(req: IncomingMessage): Pessoa | null {
    const token = lerCookie(req, 'sid');
    return token ? pessoaDaSessao(db, token, op.agora()) : null;
  }

  const inicioDe = (p: Pessoa, papel: PapelDoApp | null = papelInicial(p)) => (papel === 'aprovador' ? '/aprovador/pendentes' : '/morador/agenda');

  async function tratar(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const caminho = url.pathname;
    const metodo = req.method ?? 'GET';
    // Das listas, o pedido só diz a página. O tamanho dela é do servidor.
    const pedida = paginaPedida(url.searchParams.get('pagina'));

    if (metodo === 'GET' || metodo === 'HEAD') {
      const arquivo = estaticos.get(caminho);
      if (arquivo) return responder(res, 200, arquivo.dados, arquivo.tipo, { 'cache-control': 'public, max-age=300' });
    }

    const ip = ipDe(req, op.confiarProxy ?? false);
    if (metodo === 'POST') {
      const v = limitador.gastar(`post:${ip}`, limites.postPorIp);
      if (!v.ok) return muitasTentativas(res, v);
      if (!origemConfere(req)) return responder(res, 403, telaErro(403, 'Pedido recusado: a origem não confere.'));
      // Só formulário comum: nada de JSON, multipart nem arquivo. O app não recebe upload.
      const tipo = (req.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase();
      if (tipo !== TIPO_DO_FORMULARIO) return responder(res, 415, telaErro(415, 'Tipo de conteúdo não aceito.'));
      if (Number(req.headers['content-length'] ?? 0) > MAX_CORPO) return responder(res, 413, telaErro(413, 'Pedido grande demais.'));
    }

    const pessoa = quemEsta(req);
    const sid = lerCookie(req, 'sid');
    const papel = pessoa && sid ? papelDaSessao(db, sid, pessoa) : null;

    if (caminho === '/' && metodo === 'GET') return redirecionar(res, pessoa ? inicioDe(pessoa, papel) : '/entrar');

    if (caminho === '/entrar') {
      if (metodo === 'GET') return pessoa ? redirecionar(res, inicioDe(pessoa, papel)) : responder(res, 200, telaEntrar());
      if (metodo === 'POST') {
        const corpo = await lerCorpo(req);
        if (!corpo) return responder(res, 413, telaErro(413, 'Pedido grande demais.'));
        const email = corpo.get('email') ?? '';
        const senha = corpo.get('senha') ?? '';
        // Falhas demais travam antes de gastar tempo de CPU com a senha. Vale igual para e-mail que não existe.
        const chaveDaConta = `login:${normalizarEmail(email)}|${ip}`;
        const chaveDoIp = `login-ip:${ip}`;
        const travado = [limitador.bloqueado(chaveDaConta, limites.loginFalhasPorEmailEIp), limitador.bloqueado(chaveDoIp, limites.loginFalhasPorIp)].find((v) => !v.ok);
        if (travado && !travado.ok) return muitasTentativas(res, travado);
        const achada = buscarPorEmail(db, email);
        const confere = conferirSenha(senha, achada && achada.senhaHash !== SEM_SENHA ? achada.senhaHash : HASH_FALSO);
        if (!achada || !confere) {
          limitador.gastar(chaveDaConta, limites.loginFalhasPorEmailEIp);
          limitador.gastar(chaveDoIp, limites.loginFalhasPorIp);
          return responder(res, 200, telaEntrar({ email, erro: 'E-mail ou senha incorretos. Só Moradores cadastrados por um Aprovador entram no app.' }));
        }
        limitador.zerar(chaveDaConta);
        if (!papelInicial(achada)) {
          return responder(res, 200, telaEntrar({ email, erro: 'Esta pessoa não tem acesso ao app no momento.' }));
        }
        const token = criarSessao(db, achada.id, op.agora());
        return redirecionar(res, inicioDe(achada), { 'set-cookie': cookieDeSessao(token, DURACAO_SESSAO_MS / 1000) });
      }
    }

    if (caminho === '/sair' && metodo === 'POST') {
      const token = lerCookie(req, 'sid');
      if (token) encerrarSessao(db, token);
      return redirecionar(res, '/entrar', { 'set-cookie': cookieDeSessao('', 0) });
    }

    // O link do convite é público: quem o tem ainda não tem senha nem sessão.
    const convite = /^\/convite\/([^/]+)$/.exec(caminho);
    if (convite) {
      // Quem tenta adivinhar links de convite é travado: cada tentativa, certa ou errada, conta.
      const v = limitador.gastar(`convite:${ip}`, limites.conviteTentativasPorIp);
      if (!v.ok) return muitasTentativas(res, v);
      const token = identificador(convite[1] as string);
      if (metodo === 'GET') {
        const quem = pessoaDoConvite(db, token, op.agora());
        return quem ? responder(res, 200, telaConvite({ nome: quem.nome, acao: `/convite/${encodeURIComponent(token)}` })) : responder(res, 410, telaConviteInvalido(CONVITE_INVALIDO));
      }
      if (metodo === 'POST') {
        const corpo = await lerCorpo(req);
        if (!corpo) return responder(res, 413, telaErro(413, 'Pedido grande demais.'));
        const r = aceitarConvite(db, token, corpo.get('senha') ?? '', corpo.get('confirmacao') ?? '', op.agora());
        if (r.ok) return redirecionar(res, inicioDe(r.pessoa), { 'set-cookie': cookieDeSessao(criarSessao(db, r.pessoa.id, op.agora()), DURACAO_SESSAO_MS / 1000) });
        if (r.status === 410) return responder(res, 410, telaConviteInvalido(r.mensagem));
        const quem = pessoaDoConvite(db, token, op.agora());
        return responder(res, 422, telaConvite({ nome: quem?.nome ?? '', acao: `/convite/${encodeURIComponent(token)}`, erro: r.mensagem }));
      }
    }

    // Daqui para baixo, só com sessão.
    if (!pessoa) return redirecionar(res, '/entrar');
    // Quem ficou sem nenhum papel (perdeu o de Aprovador e não mora no Condomínio) não tem mais o que fazer no app.
    if (!papel || !sid) {
      if (sid) encerrarSessao(db, sid);
      return redirecionar(res, '/entrar', { 'set-cookie': cookieDeSessao('', 0) });
    }
    if (papeisDe(pessoa).length > 1) SELETOR_DE_PAPEL.set(res, papel);
    const novos = () => naoLidos(db, pessoa.id);

    // Troca o papel desta sessão. O servidor só aceita um papel que a pessoa tem, e confere de novo a cada requisição.
    if (caminho === '/papel' && metodo === 'POST') {
      const corpo = await lerCorpo(req);
      if (!corpo) return responder(res, 413, telaErro(413, 'Pedido grande demais.'));
      const novo = trocarPapelDaSessao(db, sid, pessoa, corpo.get('papel') ?? '');
      if (!novo) return responder(res, 403, telaErro(403, 'Você não tem esse papel.'));
      return redirecionar(res, inicioDe(pessoa, novo));
    }

    if (caminho === '/conta' && metodo === 'GET') {
      return responder(res, 200, telaConta(pessoa, papel === 'morador' ? abasDoMorador(null, novos()) : abasDoAprovador(null, contarPendentes(db))));
    }

    if (caminho === '/morador/agenda' && metodo === 'GET') {
      if (papel !== 'morador') return redirecionar(res, inicioDe(pessoa, papel));
      const dia = url.searchParams.get('dia');
      return responder(res, 200, telaAgenda({
        diaEscolhido: dia && diaValido(dia) ? dia : null, agora: op.agora(), cfg: config, naoLidos: novos(),
        ocupacoes: (d) => ocupacoesVisiveis(db, d, pessoa), feito: url.searchParams.get('feito') === 'confirmado'
      }));
    }

    if (caminho === '/morador/meus' && metodo === 'GET') {
      if (papel !== 'morador' || !pessoa.apartamento) return redirecionar(res, inicioDe(pessoa, papel));
      const visao = url.searchParams.get('visao') === 'apto' ? 'apto' : 'meus';
      return responder(res, 200, telaMeus({ itens: listarAgendamentos(db, pessoa, visao, pedida), visao, apartamento: pessoa.apartamento, agora: op.agora(), naoLidos: novos() }));
    }

    const detalhe = /^\/morador\/agendamentos\/([^/]+)$/.exec(caminho);
    if (detalhe && metodo === 'GET') {
      if (papel !== 'morador') return redirecionar(res, inicioDe(pessoa, papel));
      const a = agendamentoDoApartamento(db, identificador(detalhe[1] as string), pessoa);
      // Outro Apartamento e identificador inexistente recebem a mesma resposta.
      if (!a) return responder(res, 403, telaErro(403, 'Você não tem acesso a este Agendamento.'));
      const parametro = url.searchParams.get('feito');
      const feito = parametro === 'cancelado' || parametro === 'pendente' ? parametro : undefined;
      return responder(res, 200, telaAgendamento(a, { agora: op.agora(), pessoaId: pessoa.id, cfg: config, naoLidos: novos(), abrirCancelamento: url.searchParams.get('cancelar') === '1', feito }));
    }

    if (caminho === '/morador/avisos' && metodo === 'GET') {
      if (papel !== 'morador') return redirecionar(res, inicioDe(pessoa, papel));
      // A folha da Portaria só abre para o responsável pelo pedido, e enquanto ele está pendente.
      const pedidoDaFolha = pedidoParaPortaria(db, pessoa, url.searchParams.get('portaria') ?? '');
      const link = pedidoDaFolha ? linkDaPortaria(pedidoDaFolha, config.portaria) : null;
      return responder(res, 200, telaAvisos({
        avisos: avisosDoMorador(db, pessoa.id, pedida), naoLidos: novos(), portariaConfigurada: config.portaria !== '',
        folha: link ? { ...link, telefone: telefoneDaPortaria(config.portaria) } : undefined
      }));
    }

    if (caminho === '/morador/avisos/ler-todos' && metodo === 'POST') {
      if (papel !== 'morador') return responder(res, 403, telaErro(403, 'Só um Morador tem avisos.'));
      lerTodos(db, pessoa.id);
      return redirecionar(res, '/morador/avisos');
    }

    const abrir = /^\/morador\/avisos\/([^/]+)\/abrir$/.exec(caminho);
    if (abrir && metodo === 'POST') {
      // Aviso de outra pessoa e aviso que não existe recebem a mesma resposta.
      const r = papel === 'morador' ? abrirAviso(db, pessoa.id, identificador(abrir[1] as string)) : { ok: false as const };
      if (!r.ok) return responder(res, 403, telaErro(403, 'Você não tem acesso a este aviso.'));
      return redirecionar(res, r.agendamentoId ? `/morador/agendamentos/${encodeURIComponent(r.agendamentoId)}` : '/morador/avisos');
    }

    const cancelamento = /^\/morador\/agendamentos\/([^/]+)\/cancelar$/.exec(caminho);
    if (cancelamento && metodo === 'POST') {
      const idDoAgendamento = identificador(cancelamento[1] as string);
      const r = cancelar(db, pessoa, papel, idDoAgendamento, op.agora(), config);
      if (r.ok) return redirecionar(res, `/morador/agendamentos/${encodeURIComponent(idDoAgendamento)}?feito=cancelado`);
      const a = r.status === 422 ? agendamentoDoApartamento(db, idDoAgendamento, pessoa) : null;
      if (!a) return responder(res, r.status, telaErro(r.status, r.mensagem));
      return responder(res, 422, telaAgendamento(a, { agora: op.agora(), pessoaId: pessoa.id, cfg: config, naoLidos: novos(), erro: r.mensagem }));
    }

    if (caminho === '/morador/agendar') {
      if (papel !== 'morador' || !pessoa.apartamento) {
        if (metodo === 'GET') return redirecionar(res, inicioDe(pessoa, papel));
        return responder(res, 403, telaErro(403, 'Só um Morador pode agendar a Quadra.'));
      }
      if (metodo === 'GET') {
        const dia = url.searchParams.get('dia');
        const ini = url.searchParams.get('ini') ?? '';
        const mi = minutosDe(ini);
        const fimSugerido = url.searchParams.get('fim') ?? (mi !== null ? hhmm(Math.min(mi + 60, config.fecha)) : '');
        return responder(res, 200, telaAgendar({
          rascunho: { dia: dia && diaValido(dia) ? dia : localDe(op.agora()).dia, ini, fim: fimSugerido, justificativa: url.searchParams.get('just') ?? '' },
          apartamento: pessoa.apartamento, cfg: config
        }));
      }
      if (metodo === 'POST') {
        const corpo = await lerCorpo(req);
        if (!corpo) return responder(res, 413, telaErro(413, 'Pedido grande demais.'));
        // Só dia, início e fim vêm do formulário. Quem agenda e de qual Apartamento vem da sessão.
        const pedido = { dia: corpo.get('dia') ?? '', ini: corpo.get('ini') ?? '', fim: corpo.get('fim') ?? '', justificativa: corpo.get('justificativa') ?? '' };
        const r = agendar(db, pessoa, papel, pedido, op.agora(), config);
        if (!r.ok) return responder(res, r.status, telaAgendar({ rascunho: pedido, erro: r.mensagem, apartamento: pessoa.apartamento, cfg: config }));
        if (r.agendamento.estado === 'pendente') return redirecionar(res, `/morador/agendamentos/${r.agendamento.id}?feito=pendente`);
        return redirecionar(res, `/morador/agenda?dia=${pedido.dia}&feito=confirmado`);
      }
    }

    if (caminho === '/aprovador/pendentes' && metodo === 'GET') {
      if (papel !== 'aprovador') return redirecionar(res, inicioDe(pessoa, papel));
      return responder(res, 200, telaPendentes({ fila: pedidosPendentes(db, pedida), agora: op.agora() }));
    }

    if (caminho === '/aprovador/decisoes' && metodo === 'GET') {
      if (papel !== 'aprovador') return redirecionar(res, inicioDe(pessoa, papel));
      return responder(res, 200, telaDecisoes({ registros: registroDeDecisoes(db, pedida), pendentes: contarPendentes(db) }));
    }

    const moradores = (extra: { feito?: Parameters<typeof telaMoradores>[0]['feito']; folha?: Parameters<typeof telaMoradores>[0]['folha'] }) =>
      telaMoradores({ pessoas: listarPessoas(db, op.agora(), pedida), pendentes: contarPendentes(db), euId: pessoa.id, ...extra });

    if (caminho === '/aprovador/moradores' && metodo === 'GET') {
      if (papel !== 'aprovador') return redirecionar(res, inicioDe(pessoa, papel));
      const escolhida = buscarPessoaDaLista(db, url.searchParams.get('pessoa') ?? '', op.agora());
      const parametro = url.searchParams.get('feito');
      return responder(res, 200, moradores({
        feito: ehFeitoDeMoradores(parametro) ? parametro : undefined,
        folha: url.searchParams.get('cadastrar') === '1' ? { tipo: 'cadastro', rascunho: { nome: '', email: '', apartamento: '' } } : escolhida ? { tipo: 'pessoa', pessoa: escolhida } : undefined
      }));
    }

    if (caminho === '/aprovador/moradores' && metodo === 'POST') {
      const corpo = await lerCorpo(req);
      if (!corpo) return responder(res, 413, telaErro(413, 'Pedido grande demais.'));
      // Só nome, e-mail e Apartamento vêm do formulário. Papel, senha e estado do convite são do servidor.
      const dados = { nome: corpo.get('nome') ?? '', email: corpo.get('email') ?? '', apartamento: corpo.get('apartamento') ?? '' };
      if (papel === 'aprovador') {
        const v = limitador.gastar(`convite-aprovador:${pessoa.id}`, limites.conviteEmailPorAprovador);
        if (!v.ok) return muitasTentativas(res, v);
      }
      const r = cadastrarMorador(db, pessoa, papel, dados, op.agora());
      if (!r.ok) {
        if (r.status === 403) return responder(res, 403, telaErro(403, r.mensagem));
        return responder(res, 422, moradores({ folha: { tipo: 'cadastro', rascunho: dados, erro: r.mensagem } }));
      }
      const saiu = await enviarConvite(op.enviarEmail, { pessoa: r.pessoa, convite: r.convite, convidadoPor: pessoa.nome, cfg: config, urlBase: op.urlBase });
      return redirecionar(res, `/aprovador/moradores?feito=${saiu ? 'cadastrado' : 'sem-email'}`);
    }

    const mudancaDePapel = /^\/aprovador\/moradores\/([^/]+)\/papel\/(dar|tirar)$/.exec(caminho);
    if (mudancaDePapel && metodo === 'POST') {
      const alvoId = identificador(mudancaDePapel[1] as string);
      const r = definirAprovador(db, pessoa, papel, alvoId, mudancaDePapel[2] === 'dar', op.agora());
      if (r.ok) return redirecionar(res, `/aprovador/moradores?feito=${mudancaDePapel[2] === 'dar' ? 'papel-dado' : 'papel-tirado'}`);
      const alvo = r.status === 422 ? buscarPessoaDaLista(db, alvoId, op.agora()) : null;
      if (!alvo) return responder(res, r.status, telaErro(r.status, r.mensagem));
      return responder(res, 422, moradores({ folha: { tipo: 'pessoa', pessoa: alvo, erro: r.mensagem } }));
    }

    const reenvio = /^\/aprovador\/moradores\/([^/]+)\/convite$/.exec(caminho);
    if (reenvio && metodo === 'POST') {
      const alvoDoConvite = identificador(reenvio[1] as string);
      if (papel === 'aprovador') {
        const doAprovador = limitador.gastar(`convite-aprovador:${pessoa.id}`, limites.conviteEmailPorAprovador);
        if (!doAprovador.ok) return muitasTentativas(res, doAprovador);
        const dapessoa = limitador.gastar(`convite-pessoa:${alvoDoConvite}`, limites.conviteEmailPorPessoa);
        if (!dapessoa.ok) return muitasTentativas(res, dapessoa);
      }
      const r = reenviarConvite(db, pessoa, papel, alvoDoConvite, op.agora());
      if (!r.ok) return responder(res, r.status, telaErro(r.status, r.mensagem));
      const saiu = await enviarConvite(op.enviarEmail, { pessoa: r.pessoa, convite: r.convite, convidadoPor: pessoa.nome, cfg: config, urlBase: op.urlBase });
      return redirecionar(res, `/aprovador/moradores?feito=${saiu ? 'reenviado' : 'falha-reenvio'}`);
    }

    const pedido = /^\/aprovador\/pedidos\/([^/]+)$/.exec(caminho);
    if (pedido && metodo === 'GET') {
      if (papel !== 'aprovador') return redirecionar(res, inicioDe(pessoa, papel));
      const a = pedidoParaDecidir(db, identificador(pedido[1] as string));
      if (!a) return responder(res, 404, telaErro(404, 'Não encontramos esse pedido.'));
      return responder(res, 200, telaPedido(a, { agora: op.agora(), pendentes: contarPendentes(db), feito: ['aprovado', 'recusado'].includes(url.searchParams.get('feito') ?? '') ? (url.searchParams.get('feito') as 'aprovado' | 'recusado') : undefined,
        recusa: url.searchParams.get('recusar') === '1' && a.estado === 'pendente' ? { observacao: '' } : undefined }));
    }

    const aprovacao = /^\/aprovador\/pedidos\/([^/]+)\/aprovar$/.exec(caminho);
    if (aprovacao && metodo === 'POST') {
      const idDoPedido = identificador(aprovacao[1] as string);
      const r = aprovar(db, pessoa, papel, idDoPedido, op.agora());
      if (r.ok) return redirecionar(res, `/aprovador/pedidos/${encodeURIComponent(idDoPedido)}?feito=aprovado`);
      const a = r.status === 422 ? pedidoParaDecidir(db, idDoPedido) : null;
      if (!a) return responder(res, r.status, telaErro(r.status, r.mensagem));
      return responder(res, 422, telaPedido(a, { agora: op.agora(), pendentes: contarPendentes(db), erro: r.mensagem }));
    }

    const recusa = /^\/aprovador\/pedidos\/([^/]+)\/recusar$/.exec(caminho);
    if (recusa && metodo === 'POST') {
      const corpo = await lerCorpo(req);
      if (!corpo) return responder(res, 413, telaErro(413, 'Pedido grande demais.'));
      const idDoPedido = identificador(recusa[1] as string);
      const observacao = corpo.get('obs') ?? '';
      const r = recusar(db, pessoa, papel, idDoPedido, observacao, op.agora());
      if (r.ok) return redirecionar(res, `/aprovador/pedidos/${encodeURIComponent(idDoPedido)}?feito=recusado`);
      const a = r.status === 422 ? pedidoParaDecidir(db, idDoPedido) : null;
      if (!a) return responder(res, r.status, telaErro(r.status, r.mensagem));
      // Faltou observação: a folha continua aberta com o que foi digitado.
      const reabrir = r.erro === 'sem-observacao';
      return responder(res, 422, telaPedido(a, { agora: op.agora(), pendentes: contarPendentes(db), erro: reabrir ? undefined : r.mensagem, recusa: reabrir ? { observacao, erro: r.mensagem } : undefined }));
    }

    return responder(res, 404, telaErro(404, 'Não encontramos esta página.'));
  }

  return (req, res) => {
    tratar(req, res).catch((erro) => {
      console.error(erro);
      if (!res.headersSent) responder(res, 500, telaErro(500, 'Algo deu errado. Tente de novo.'));
      else res.end();
    });
  };
}

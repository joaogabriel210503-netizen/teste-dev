import http from 'node:http';
import { abrirBanco } from './banco.ts';
import { carregarConfig } from './config.ts';
import { emailNaoConfigurado, emailPorResend } from './email.ts';
import { rodarRotinas } from './rotinas.ts';
import { criarApp } from './web/app.ts';

const config = carregarConfig();
const db = abrirBanco(process.env.QUADRA_DB ?? 'dados/quadra.db');
const porta = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
// Seguro por padrão (atrás de HTTPS). Para testar em http local: QUADRA_COOKIE_SEGURO=0.
const cookieSeguro = process.env.QUADRA_COOKIE_SEGURO !== "0";

// O convite sai por e-mail pelo Resend (ver docs/adr/0002). Sem RESEND_API_KEY e QUADRA_EMAIL_DE, o envio falha de forma clara.
const enviarEmail = process.env.RESEND_API_KEY && process.env.QUADRA_EMAIL_DE
  ? emailPorResend({ chave: process.env.RESEND_API_KEY, de: process.env.QUADRA_EMAIL_DE })
  : emailNaoConfigurado;
// O endereço público do app, para o link do convite: sem barra no fim.
const urlBase = (process.env.QUADRA_URL_BASE ?? `http://${host}:${porta}`).replace(/\/+$/, '');

if (cookieSeguro && !urlBase.startsWith('https://')) {
  console.warn('Atenção: QUADRA_URL_BASE não é https. O link do convite, que leva o token, sairia por http. Defina QUADRA_URL_BASE com o endereço https do app.');
}

// Atrás de um proxy reverso (nginx, Caddy, a plataforma de hospedagem), o IP de quem pede vem de X-Forwarded-For.
// Ligue só se o proxy sobrescreve esse cabeçalho: senão qualquer um forja o próprio IP e escapa do rate limit.
const confiarProxy = process.env.QUADRA_CONFIAR_PROXY === '1';

const servidor = http.createServer(criarApp({ db, config, agora: () => new Date(), cookieSeguro, enviarEmail, urlBase, confiarProxy }));
// Conexões lentas não seguram o processo: cabeçalho em 15s, pedido inteiro em 30s, ociosa em 5s.
servidor.headersTimeout = 15_000;
servidor.requestTimeout = 30_000;
servidor.keepAliveTimeout = 5_000;
servidor.listen(porta, host, () => {
  console.log(`Jogo Marcado em http://${host}:${porta}`);
});

// Processo agendado: o prazo se mede em minutos, então roda ao subir e a cada minuto.
const A_CADA_MINUTO = 60_000;
function rodarRotinasAgendadas() {
  try {
    const { expirados, avisados } = rodarRotinas(db, new Date(), config);
    if (expirados) console.log(`${expirados} pedido(s) expirou(aram) sem decisão.`);
    if (avisados) console.log(`${avisados} aviso(s) de prazo criado(s).`);
  } catch (erro) {
    console.error('Falha nas rotinas agendadas:', erro);
  }
}
rodarRotinasAgendadas();
setInterval(rodarRotinasAgendadas, A_CADA_MINUTO);

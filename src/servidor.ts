import http from 'node:http';
import { abrirBanco } from './banco.ts';
import { carregarConfig } from './config.ts';
import { criarApp } from './web/app.ts';

const config = carregarConfig();
const db = abrirBanco(process.env.QUADRA_DB ?? 'dados/quadra.db');
const porta = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
// Seguro por padrão (atrás de HTTPS). Para testar em http local: QUADRA_COOKIE_SEGURO=0.
const cookieSeguro = process.env.QUADRA_COOKIE_SEGURO !== "0";

http.createServer(criarApp({ db, config, agora: () => new Date(), cookieSeguro })).listen(porta, host, () => {
  console.log(`Jogo Marcado em http://${host}:${porta}`);
});

// Carga inicial: um Morador e um Aprovador para o primeiro login. Rode uma vez após a instalação.
// Variáveis: SEMENTE_MORADOR_NOME, _EMAIL, _APARTAMENTO, _SENHA e SEMENTE_APROVADOR_NOME, _EMAIL, _SENHA.
// Sem _SENHA, gera uma senha aleatória e mostra uma única vez.
import { randomBytes } from 'node:crypto';
import { abrirBanco } from './banco.ts';
import { buscarPorEmail, criarPessoa } from './pessoas.ts';

const db = abrirBanco(process.env.QUADRA_DB ?? 'dados/quadra.db');

function exigir(nome: string): string {
  const v = process.env[nome];
  if (!v) { console.error(`Faltou a variável ${nome}.`); process.exit(1); }
  return v;
}

function criar(prefixo: 'MORADOR' | 'APROVADOR', apartamento: string | null) {
  const nome = exigir(`SEMENTE_${prefixo}_NOME`);
  const email = exigir(`SEMENTE_${prefixo}_EMAIL`);
  if (buscarPorEmail(db, email)) { console.log(`${email} já existe, nada a fazer.`); return; }
  const senha = process.env[`SEMENTE_${prefixo}_SENHA`] || randomBytes(9).toString('base64url');
  criarPessoa(db, { nome, email, apartamento, aprovador: prefixo === 'APROVADOR', senha });
  console.log(`${prefixo.toLowerCase()} criado: ${email}${process.env[`SEMENTE_${prefixo}_SENHA`] ? '' : `  senha: ${senha}`}`);
}

criar('MORADOR', exigir('SEMENTE_MORADOR_APARTAMENTO'));
criar('APROVADOR', process.env.SEMENTE_APROVADOR_APARTAMENTO || null);

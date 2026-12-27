# 0001 · Stack: Node, TypeScript, SQLite e HTML no servidor

Status: aceita (ticket #5).

## Contexto

A spec deixa a stack em aberto e pede um app web feito para celular, usável como atalho na Tela de Início. Um Condomínio só, poucas dezenas de usuários, toda regra e permissão checada no servidor.

## Decisão

- **Node 24 com TypeScript rodado direto** (remoção de tipos nativa do Node, sem etapa de build). `tsc --noEmit` confere os tipos. Só sintaxe apagável (`erasableSyntaxOnly`).
- **SQLite** pelo módulo nativo `node:sqlite`: um arquivo, sem servidor de banco, backup por cópia.
- **HTML renderizado no servidor**, CSS próprio com os tokens do tema do protótipo, sem JavaScript no navegador por ora. Cada tela é uma rota; a interface funciona como atalho na Tela de Início (`manifest.webmanifest`).
- **`node:http`** com um roteador pequeno, `node:test` para testes, `node:crypto` (scrypt) para senhas. As únicas dependências do projeto são `typescript` e `@types/node`, em desenvolvimento.
- **Sessão no servidor**: cookie `HttpOnly` com token aleatório; o banco guarda só o hash do token.
- **Configuração** por variáveis de ambiente (`src/config.ts`), sem tela de edição.

## Costuras de teste

1. O módulo de domínio (`src/dominio/`), sem banco, rede nem tela, com o relógio injetado.
2. As rotas HTTP, chamadas direto contra um banco em memória (`test/web/`).

## Consequências

- Poucas peças para entender e nenhuma dependência de produção para manter.
- `node:sqlite` ainda é marcado como experimental pelo Node: se mudar de forma incompatível, troca-se a camada de `src/banco.ts`, que é o único ponto que a usa.
- Sem JavaScript no navegador, ações que pedem folha ou confirmação viram páginas ou formulários. Se uma tela precisar de interação rica, decide-se por ticket.

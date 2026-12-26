# Jogo Marcado

App web para celular que agenda a Quadra do condomínio. Spec na issue #2; vocabulário em `CONTEXT.md`; decisões em `docs/adr/`. O protótipo navegável de referência está em `prototipos/quadra-condominio/`.

## Rodar

Precisa de Node 24 ou mais novo.

```sh
npm install
SEMENTE_MORADOR_NOME="Marina Duarte" SEMENTE_MORADOR_EMAIL=marina@exemplo.com SEMENTE_MORADOR_APARTAMENTO=304 \
SEMENTE_APROVADOR_NOME="Helena Cardoso" SEMENTE_APROVADOR_EMAIL=helena@exemplo.com \
  npm run semente        # cria as duas pessoas e mostra as senhas geradas, uma única vez
QUADRA_COOKIE_SEGURO=0 npm start   # http://127.0.0.1:3000 (o 0 só vale para http local)
```

## Comandos

- `npm test`: testes (domínio e rotas HTTP).
- `npm run typecheck`: checagem de tipos.

## Configuração

Variáveis de ambiente, todas opcionais (padrões da spec em `src/config.ts`): `QUADRA_ABRE`, `QUADRA_FECHA` (HH:MM), `QUADRA_BLOCO_MIN`, `QUADRA_LIMITE_MIN`, `QUADRA_LIMITE_DIARIO`, `QUADRA_JANELA_DIAS`, `QUADRA_ANTECEDENCIA_LONGO_H`, `QUADRA_CANCELA_H`, `QUADRA_AVISO_PRAZO_MIN`, `QUADRA_EXPEDIENTE` (JSON por dia da semana, 0 = domingo, em minutos), `QUADRA_PORTARIA` (WhatsApp, só dígitos), `QUADRA_CONDOMINIO` (nome que vai no e-mail do convite). Do convite por e-mail (ver `docs/adr/0002`): `RESEND_API_KEY`, `QUADRA_EMAIL_DE` (remetente, num domínio verificado no Resend) e `QUADRA_URL_BASE` (endereço público do app, para o link). Sem as duas primeiras, o cadastro funciona mas o convite não sai. Do servidor: `PORT`, `HOST`, `QUADRA_DB` (arquivo SQLite), `QUADRA_COOKIE_SEGURO` (padrão ligado, para HTTPS; use `0` só para testar em http local).

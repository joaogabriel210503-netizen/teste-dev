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

Variáveis de ambiente, todas opcionais (padrões da spec em `src/config.ts`): `QUADRA_ABRE`, `QUADRA_FECHA` (HH:MM), `QUADRA_BLOCO_MIN`, `QUADRA_LIMITE_MIN`, `QUADRA_LIMITE_DIARIO`, `QUADRA_JANELA_DIAS`, `QUADRA_ANTECEDENCIA_LONGO_H`, `QUADRA_CANCELA_H`, `QUADRA_AVISO_PRAZO_MIN`, `QUADRA_EXPEDIENTE` (JSON por dia da semana, 0 = domingo, em minutos), `QUADRA_PORTARIA` (WhatsApp, só dígitos), `QUADRA_CONDOMINIO` (nome que vai no e-mail do convite). Do convite por e-mail (ver `docs/adr/0002`): `RESEND_API_KEY`, `QUADRA_EMAIL_DE` (remetente, num domínio verificado no Resend) e `QUADRA_URL_BASE` (endereço público do app, para o link). Sem as duas primeiras, o cadastro funciona mas o convite não sai. Contra abuso: `QUADRA_CONFIAR_PROXY=1` quando o app roda atrás de um proxy reverso que sobrescreve `X-Forwarded-For` (sem isso, o IP do rate limit é o do socket). Os limites (login 5 falhas por e-mail e IP em 15 min, 30 por IP, 30 por e-mail em 1 h somando todos os IPs; 120 POSTs por IP por minuto; 20 convites por Aprovador por hora, 3 reenvios por pessoa por hora) estão em `src/limitador.ts`. Só formulário comum chega nos POSTs (`application/x-www-form-urlencoded`, até 16 KB, 40 campos): o app não recebe upload. As listas (Agendamentos, Pendentes, Decisões, Avisos, Moradores) têm 20 itens por página, com a paginação feita na consulta. Decisões em `docs/adr/0003`. Do servidor: `PORT`, `HOST`, `QUADRA_DB` (arquivo SQLite), `QUADRA_COOKIE_SEGURO` (padrão ligado, para HTTPS; use `0` só para testar em http local).

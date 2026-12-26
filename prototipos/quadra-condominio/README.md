# Jogo Marcado: protótipo navegável da Quadra do condomínio

Protótipo da spec "Agendamento da Quadra do condomínio" (issue #2). App de celular: abre num quadro de celular no computador e ocupa a tela toda no aparelho. Dados fictícios, HTML, CSS e JS puros, sem servidor.

## Como abrir

`open prototipos/quadra-condominio/index.html` (duplo clique também serve). No celular de verdade: `python3 -m http.server 8765 --bind 0.0.0.0` dentro da pasta, abra `http://<ip-do-computador>:8765/index.html` na mesma rede Wi-Fi e use "Adicionar à Tela de Início".

## Entrada e perfis

- Login de verdade: e-mail cadastrado + senha `quadra123` (ex.: `marina.duarte@gmail.com`, `helena.cardoso@residencialaurora.com.br`).
- Atalhos "Entrar como": **Marina Duarte** (Moradora, Apto 304) e **Helena Cardoso** (Aprovadora, síndica).
- Chip "Protótipo · dados fictícios" no topo do quadro: troca de pessoa, anda o relógio (30 min, 1h, 1 dia, 1 semana), abre Bastidores e Mapa, reinicia os dados. O botão "Simulação" abre as simulações de permissão.
- O relógio começa em segunda-feira, 28/12/2026, 09:00 (UTC-3).

## Roteiros (Mapa > Assistir)

1. Morador agenda duas horas e confirma na hora.
2. Pedido de 5 horas: Marina pede, Helena aprova, Marina é avisada.
3. Recusa sem observação é bloqueada; com observação, Marina lê o motivo.
4. Pedido sem decisão expira quando o relógio passa do prazo.
5. Cancelar libera o horário.
6. Aprovador cadastra um Morador, que depois faz login.

## Cenários

Dia lotado, horários que o app recusa, Limite diário, pedido acima de 3h com menos de 24h, prazo ajustado (última hora do Expediente), prazo com domingo, pedido que vence em 1h (aviso + Portaria), cancelar tarde demais, sem pendentes, pedido recusado, pedido expirado, Morador tenta decidir.

## Cobertura

45 histórias: 44 cobertas, 1 parcial, 0 fora.
- **Parcial #44** (autorização no servidor): as regras e permissões estão no `Servico`, o único caminho que muda o estado, e as simulações provam o bloqueio. Não existe servidor de verdade no protótipo.

## Lacunas

Estão no Mapa (`Proto.lacuna`), as de impacto alto no topo. As principais: prazo que passa do início do evento, pedido sem Expediente a tempo, "última hora do Expediente", Aprovador que também agenda, primeiro acesso do Morador cadastrado, Aprovador tirando o próprio papel.

## Suposições

- Interface em português, como a spec. Fuso fixo UTC-3, sem feriados.
- Primeira versão do nome do app e da logo ("Jogo Marcado") são provisórios, feitos em SVG.
- Simulado: login por senha única, avisos só dentro do app (espelhados nos Bastidores), WhatsApp da Portaria (o toque registra a mensagem nos Bastidores), expiração rodando com o relógio.

## Visual

Azul-quadra (`#1D2B53`) com areia e laranja-bola como acento, fonte Avenir Next do sistema (sem arquivos de fonte locais), logo e símbolo em SVG (`assets/`).

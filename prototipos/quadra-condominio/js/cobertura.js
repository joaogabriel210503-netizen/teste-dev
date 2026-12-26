// Cobertura: uma linha por história de usuário da spec, com o mesmo número e o mesmo texto.
// Cada parte escreve as suas em js/cobertura/<parte>.js com COBERTURA.push([...]); este arquivo, carregado
// depois de todas, registra tudo. status: 'coberta' (padrão), 'parcial' (com motivo) ou 'fora' (com motivo).
// COBERTURA.push([1, 'Como gestora, quero ver os pedidos do dia...', { tela: '/gestor/pedidos', como: 'Entre como Gestora: a lista abre já filtrada no dia.' }]);
(window.COBERTURA || []).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (h) { Proto.historia(h[0], h[1], h[2] || {}); });

// Lacunas: perguntas que a spec não responde e que o protótipo precisou decidir.
// Escreva como pergunta + decisão. impacto 'alto' quando muda regra, permissão ou fluxo.
// Proto.lacuna('Troca de responsável sem ninguém livre bloqueia? O protótipo bloqueia a troca.', { onde: '/gestor/pedidos/:id', impacto: 'alto' });

// ---- Lacunas ----
Proto.lacuna('O prazo "24h antes, passa para 1h antes do fim do próximo Expediente" pode cair depois do início do evento (ex.: início segunda 08:00, 24h antes é domingo). O que vale? O protótipo nunca deixa o prazo passar do início: usa o último Expediente antes do evento (sábado 11:00).', { onde: '/morador/agendar', impacto: 'alto' });
Proto.lacuna('E se o prazo ajustado já passou na hora do pedido (pedido de sábado à tarde para segunda de manhã)? O protótipo recusa o pedido: "A administração não tem Expediente a tempo de decidir".', { onde: '/morador/agendar', impacto: 'alto' });
Proto.lacuna('"Última hora do Expediente" e "próximo Expediente": o protótipo usa 16:30–17:30 de segunda a sexta e 11:00–12:00 no sábado; o próximo Expediente é o primeiro que começa depois do momento calculado. Feriados não existem (1º de janeiro conta como dia útil).', { onde: '/morador/agendar', impacto: 'alto' });
Proto.lacuna('O Aprovador também agenda a Quadra (síndica que mora no prédio)? O protótipo diz que não: Aprovador não agenda. Quem tem os dois papéis entra como Aprovador.', { onde: '/entrar', impacto: 'alto' });
Proto.lacuna('Como o Morador recebe o primeiro acesso depois do cadastro pelo Aprovador? A spec só diz "login próprio". O protótipo usa uma senha de demonstração e não define convite nem redefinição de senha.', { onde: '/aprovador/moradores', impacto: 'alto' });
Proto.lacuna('O Aprovador pode tirar o próprio papel? O protótipo bloqueia (evita ficar sem Aprovador); outro Aprovador precisa tirar. Quem não mora no Condomínio (fiscal) e perde o papel fica sem acesso.', { onde: '/aprovador/moradores', impacto: 'alto' });
Proto.lacuna('O Limite diário vale pelo dia do uso, não pelo dia em que o pedido foi feito. Um pedido pendente, aprovado ou confirmado conta; recusado, expirado e cancelado não.', { onde: '/morador/agendar', impacto: 'alto' });
Proto.lacuna('Quem pode ver o quê de outros Apartamentos? O Morador vê o nome de quem agendou só dentro do próprio Apartamento; nos outros, apenas "Ocupado" ou "Pendente de Aprovação", sem abrir detalhe.', { onde: '/morador/agenda' });
Proto.lacuna('Um pedido pendente cujo horário coincide com a Aprovação em dia de decisão: o Aprovador que tenta decidir depois do prazo recebe "prazo vencido", mesmo antes de a rotina marcar o pedido como expirado.', { onde: '/aprovador/pedidos/:id' });
Proto.lacuna('Aprovador recebe aviso de novo pedido? A spec fala só do aviso ao Morador. O protótipo mostra a contagem nas abas e registra nos Bastidores, sem aviso dentro do app.', { onde: '/aprovador/pendentes' });
Proto.lacuna('O aviso de 1h antes do prazo é gerado também quando o pedido nasce com menos de 1h para o prazo? O protótipo gera o aviso na hora do envio.', { onde: '/morador/avisos' });
Proto.lacuna('Cancelar um Agendamento aprovado ou pendente avisa a administração? A spec não diz; o protótipo registra só na auditoria e nos Bastidores.', { onde: '/aprovador/decisoes' });

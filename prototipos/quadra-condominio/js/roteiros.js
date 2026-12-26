// Roteiros de ponta a ponta.
Proto.roteiro('agendar-duas-horas', {
  nome: 'Morador agenda duas horas e confirma na hora',
  descricao: 'Marina pega a Quadra em 30/12, das 20:00 às 22:00, sem esperar ninguém.',
  passos: [
    { persona: 'morador', diga: 'Marina abre a agenda da Quadra' },
    { clicar: 'Agendar a Quadra' },
    { preencher: { dia: '2026-12-30', ini: '20:00', fim: '22:00' }, diga: 'Escolhe o dia e os Blocos' },
    { ver: 'confirma na hora' },
    { clicar: 'Confirmar Agendamento' },
    { ver: 'Confirmado', diga: 'Duas horas: confirmado direto, sem Aprovação' },
    { ir: '/morador/agenda' },
    { clicar: '[data-dia="2026-12-30"]' },
    { ver: 'Seu Agendamento', diga: 'O horário aparece como dela na agenda' }
  ]
});
Proto.roteiro('pedido-longo-aprovado', {
  nome: 'Pedido de 5 horas, aprovado pela síndica',
  descricao: 'Cruza personas: Marina pede, Helena aprova, Marina vê o resultado.',
  passos: [
    { persona: 'morador' },
    { ir: '/morador/agendar?dia=2027-01-06&ini=09:00&fim=14:00' },
    { ver: 'acima do Limite de 3h' },
    { preencher: { justificativa: 'Torneio de futsal do prédio, com 6 times e árbitro.' }, diga: 'Acima de três horas pede Justificativa' },
    { clicar: 'Enviar pedido para Aprovação' },
    { ver: 'Prazo de Aprovação', diga: 'O pedido fica pendente e mostra o prazo' },
    { persona: 'aprovador' },
    { ver: 'Torneio de futsal do prédio', diga: 'Helena vê o pedido com a Justificativa' },
    { clicar: 'Torneio de futsal do prédio' },
    { clicar: 'Aprovar pedido' },
    { ver: 'Aprovado' },
    { persona: 'morador' },
    { ir: '/morador/avisos' },
    { ver: 'Pedido aprovado', diga: 'Marina é avisada no app' }
  ]
});
Proto.roteiro('recusa-exige-observacao', {
  nome: 'Recusa sem observação é bloqueada',
  descricao: 'Cruza personas: Helena recusa o pedido da Marina com uma observação e Marina a lê.',
  cenario: 'pedido-vence-em-1h',
  passos: [
    { persona: 'aprovador' },
    { ir: '/aprovador/pedidos/AG-131' },
    { clicar: 'Recusar com observação' },
    { clicar: '.folha button[type=submit]', diga: 'Tenta recusar sem escrever nada' },
    { ver: 'Escreva uma observação' },
    { preencher: { obs: 'Nesse dia a Quadra fica reservada para a manutenção do piso.' } },
    { clicar: '.folha button[type=submit]' },
    { ver: 'Recusado' },
    { persona: 'morador' },
    { ir: '/morador/avisos' },
    { ver: 'Pedido recusado' },
    { ir: '/morador/agendamentos/AG-131' },
    { ver: 'manutenção do piso', diga: 'Marina lê o motivo' }
  ]
});
Proto.roteiro('pedido-expira', {
  nome: 'Pedido sem decisão expira e libera os Blocos',
  descricao: 'O relógio anda além do Prazo de Aprovação: o pedido é negado sozinho.',
  cenario: 'pedido-vence-em-1h',
  passos: [
    { persona: 'morador' },
    { ir: '/morador/avisos' },
    { ver: 'Seu pedido vence em 1 hora', diga: '1h antes do prazo, o aviso chega com o contato da Portaria' },
    { ver: 'Falar com a Portaria' },
    { relogio: 90, diga: 'O relógio passa do prazo (10:00)' },
    { ir: '/morador/meus' },
    { ver: 'Expirado', diga: 'O pedido foi tratado como negado' },
    { ir: '/morador/avisos' },
    { ver: 'Pedido expirou sem decisão' }
  ]
});
Proto.roteiro('cancelar-e-liberar', {
  nome: 'Cancelar libera o horário',
  descricao: 'Marina cancela o Agendamento de 29/12 às 20:00 e o Bloco volta a ficar livre.',
  passos: [
    { persona: 'morador' },
    { ir: '/morador/agendamentos/AG-117' },
    { clicar: '[data-acao="mo:cancelar-abrir"]' },
    { clicar: '[data-acao="mo:cancelar"]' },
    { ver: 'Cancelado', diga: 'O Agendamento cancelado deixa de ocupar a Quadra' },
    { ir: '/morador/agenda' },
    { clicar: '[data-dia="2026-12-29"]' },
    { ver: 'Livre' }
  ]
});
Proto.roteiro('cadastrar-morador', {
  nome: 'Aprovador cadastra um Morador e ele entra',
  descricao: 'Helena cadastra Renata, do Apto 204, que depois faz login.',
  passos: [
    { persona: 'aprovador' },
    { ir: '/aprovador/moradores' },
    { clicar: 'Cadastrar Morador' },
    { preencher: { nome: 'Renata Figueiredo', email: 'renata.figueiredo@gmail.com', apartamento: '204' } },
    { clicar: '.folha button[type=submit]' },
    { ver: 'Renata Figueiredo', diga: 'Ela aparece na lista de Moradores' },
    { ir: '/entrar' },
    { preencher: { email: 'renata.figueiredo@gmail.com', senha: 'quadra123' } },
    { clicar: '.entrar-form button[type=submit]' },
    { ver: 'Quadra de futsal', diga: 'Renata entra no app e vê a agenda' }
  ]
});

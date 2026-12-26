// Cenários: cada estado especial da spec a um clique.
Proto.cenario('dia-lotado', {
  nome: 'Dia lotado',
  descricao: 'Terça, 29/12, sem nenhum Bloco livre: confirmados e um pedido pendente cobrem das 8h às 22h.',
  inicio: function (e) { e.ui.mo = { morador: { dia: '2026-12-29' } }; return '/morador/agenda'; },
  aplicar: function (e) {
    e.agendamentos = e.agendamentos.filter(function (a) { return Regras.loc(a.inicio).dia !== '2026-12-29'; });
    [['AG-201', 'P-LUANA', '502', '08:00', '12:00', 'confirmado'], ['AG-202', 'P-BEATRIZ', '202', '12:00', '15:00', 'confirmado'], ['AG-203', 'P-TEODORO', '103', '15:00', '18:00', 'confirmado'],
     ['AG-204', 'P-CARLOS', '101', '18:00', '20:00', 'confirmado'], ['AG-205', 'P-PATRICIA', '301', '20:00', '22:00', 'confirmado']].forEach(function (x) {
      e.agendamentos.push({ id: x[0], moradorId: x[1], apartamento: x[2], inicio: _t('2026-12-29', x[3]), fim: _t('2026-12-29', x[4]), estado: x[5], criadoEm: _t('2026-12-26', '10:00') });
    });
  }
});
Proto.cenario('erros-de-horario', {
  nome: 'Horários que o app recusa',
  descricao: 'Abre o formulário já com um horário fora das regras: troque para ver 07:30, 22:30, 18:17, sobreposição, dia fora da Janela.',
  inicio: '/morador/agendar?dia=2026-12-30&ini=21:00&fim=22:30'
});
Proto.cenario('limite-diario', {
  nome: 'Limite diário do Apartamento',
  descricao: 'O Apto 304 já tem Agendamento hoje (Marina, 10:30). Tentar outro no mesmo dia é barrado.',
  inicio: '/morador/agendar?dia=2026-12-28&ini=15:00&fim=16:00'
});
Proto.cenario('pedido-longo-curto', {
  nome: 'Pedido acima de 3 horas com menos de 24h',
  descricao: 'Amanhã às 08:00, quatro horas, com o relógio em segunda 09:00: o app recusa por falta de antecedência.',
  inicio: '/morador/agendar?dia=2026-12-29&ini=08:00&fim=12:00&just=Treino%20do%20time%20do%20pr%C3%A9dio'
});
Proto.cenario('prazo-ajustado', {
  nome: 'Prazo de Aprovação ajustado (última hora do Expediente)',
  descricao: 'Pedido de quatro horas na quinta, 31/12 às 17:00: o prazo de 24h cairia às 17:00 de quarta e passa para quinta, 16:30.',
  inicio: '/morador/agendar?dia=2026-12-31&ini=17:00&fim=21:00&just=Amistoso%20de%20fim%20de%20ano'
});
Proto.cenario('prazo-fim-de-semana', {
  nome: 'Prazo de Aprovação com domingo sem Expediente',
  descricao: 'Pedido para segunda, 04/01, das 09:00 às 14:00: o prazo cairia no domingo e vai para sábado, 11:00 (o último Expediente antes do evento).',
  inicio: '/morador/agendar?dia=2027-01-04&ini=09:00&fim=14:00&just=Torneio%20interno%20entre%20os%20blocos'
});
Proto.cenario('pedido-vence-em-1h', {
  nome: 'Pedido da Marina vence em 1 hora',
  descricao: 'Terça, 29/12, 09:00. O pedido AG-131 (Marina, 30/12 das 10:00 às 14:00) tem prazo às 10:00 e o aviso com o WhatsApp da Portaria já chegou.',
  inicio: '/morador/avisos',
  aplicar: function (e) {
    var r = Servico.agendar(e, 'P-MARINA', { dia: '2026-12-30', ini: '10:00', fim: '14:00', justificativa: 'Treino aberto das crianças do prédio, com lanche no final.' });
    e._agora = '2026-12-29T09:00:00-03:00';
    Servico.rodarRotinas(e, '2026-12-28T09:00:00-03:00', '2026-12-29T09:00:00-03:00');
  }
});
Proto.cenario('cancelamento-tarde', {
  nome: 'Cancelar tarde demais',
  descricao: 'O Agendamento de hoje às 10:30 começa em 1h30: o Cancelamento é recusado e ele segue valendo.',
  inicio: '/morador/agendamentos/AG-103'
});
Proto.cenario('sem-pendentes', {
  nome: 'Sem pedidos pendentes',
  descricao: 'A fila do Aprovador está vazia.',
  inicio: '/aprovador/pendentes',
  aplicar: function (e) { e.agendamentos = e.agendamentos.filter(function (a) { return a.estado !== 'pendente'; }); }
});
Proto.cenario('pedido-recusado', {
  nome: 'Pedido recusado com observação',
  descricao: 'A síndica recusou o pedido de 05/01; Marina vê a observação.',
  inicio: '/morador/agendamentos/AG-110'
});
Proto.cenario('pedido-expirado', {
  nome: 'Pedido expirado',
  descricao: 'O pedido de 14/12 não foi decidido e foi tratado como negado.',
  inicio: '/morador/agendamentos/AG-112'
});
Proto.cenario('morador-sem-permissao', {
  nome: 'Morador tenta decidir um pedido',
  descricao: 'No detalhe do pedido, a simulação tenta aprovar como Morador e o Servico bloqueia.',
  inicio: '/morador/agendamentos/AG-131',
  aplicar: function (e) { Servico.agendar(e, 'P-MARINA', { dia: '2026-12-30', ini: '10:00', fim: '14:00', justificativa: 'Treino aberto das crianças do prédio, com lanche no final.' }); }
});

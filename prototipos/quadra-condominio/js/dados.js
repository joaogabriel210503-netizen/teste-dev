// O mundo inicial. Segunda-feira, 28/12/2026, 09:00 (UTC-3). Datas em ISO com o fuso do Condomínio.
function _t(dia, hm) { return dia + 'T' + hm + ':00-03:00'; }
var DADOS = {
  config: {
    abre: 480,            // 8h, em minutos do dia
    fecha: 1320,          // 22h
    bloco: 30,
    limiteMin: 180,       // Limite de três horas
    limiteDiario: 1,      // por Apartamento
    janelaDias: 30,
    antecedenciaLongoH: 24,
    cancelaH: 2,
    avisoPrazoMin: 60,    // aviso 1h antes do Prazo de Aprovação
    // Expediente administrativo, em minutos do dia, por dia da semana (0 = domingo)
    expediente: { 0: null, 1: [480, 1050], 2: [480, 1050], 3: [480, 1050], 4: [480, 1050], 5: [480, 1050], 6: [480, 720] },
    portaria: '5511987654321',
    senhaDemo: 'quadra123'
  },
  sessao: { morador: 'P-MARINA', aprovador: 'P-HELENA' },
  pessoas: [
    { id: 'P-HELENA', nome: 'Helena Cardoso', email: 'helena.cardoso@residencialaurora.com.br', apartamento: '601', aprovador: true, cargo: 'Síndica' },
    { id: 'P-WAGNER', nome: 'Wagner Teixeira', email: 'wagner.teixeira@residencialaurora.com.br', apartamento: null, aprovador: true, cargo: 'Fiscal (administrativo)' },
    { id: 'P-SONIA', nome: 'Sônia Barros', email: 'sonia.barros@gmail.com', apartamento: '201', aprovador: true, cargo: 'Subsíndica' },
    { id: 'P-MARINA', nome: 'Marina Duarte', email: 'marina.duarte@gmail.com', apartamento: '304', aprovador: false },
    { id: 'P-RAFAEL', nome: 'Rafael Duarte', email: 'rafael.duarte@gmail.com', apartamento: '304', aprovador: false },
    { id: 'P-CARLOS', nome: 'Carlos Menezes', email: 'carlos.menezes@outlook.com', apartamento: '101', aprovador: false },
    { id: 'P-BEATRIZ', nome: 'Beatriz Nogueira', email: 'bia.nogueira@gmail.com', apartamento: '202', aprovador: false },
    { id: 'P-JOAQUIM', nome: 'Joaquim Albuquerque Pinheiro de Vasconcelos Neto', email: 'joaquim.vasconcelos@gmail.com', apartamento: '405', aprovador: false },
    { id: 'P-LUANA', nome: 'Luana Prado', email: 'luana.prado@gmail.com', apartamento: '502', aprovador: false },
    { id: 'P-TEODORO', nome: 'Teodoro Salles', email: 'teodoro.salles@gmail.com', apartamento: '103', aprovador: false },
    { id: 'P-PATRICIA', nome: 'Patrícia Lima', email: 'patricia.lima@gmail.com', apartamento: '301', aprovador: false }
  ],
  agendamentos: [
    { id: 'AG-109', moradorId: 'P-MARINA', apartamento: '304', inicio: _t('2026-12-20', '18:00'), fim: _t('2026-12-20', '19:30'), estado: 'confirmado', criadoEm: _t('2026-12-18', '21:10') },
    { id: 'AG-112', moradorId: 'P-MARINA', apartamento: '304', inicio: _t('2026-12-14', '09:00'), fim: _t('2026-12-14', '14:00'), estado: 'expirado', criadoEm: _t('2026-12-10', '20:05'), justificativa: 'Treino aberto das crianças do prédio, com lanche no final.', prazo: _t('2026-12-12', '11:00'), expiradoEm: _t('2026-12-12', '11:00') },
    { id: 'AG-108', moradorId: 'P-LUANA', apartamento: '502', inicio: _t('2026-12-22', '10:00'), fim: _t('2026-12-22', '15:00'), estado: 'aprovado', criadoEm: _t('2026-12-17', '19:40'), justificativa: 'Confraternização de fim de ano do bloco 5, cerca de 30 pessoas.', prazo: _t('2026-12-21', '10:00'), decisao: { por: 'P-WAGNER', em: _t('2026-12-18', '14:12'), obs: '' } },
    { id: 'AG-110', moradorId: 'P-MARINA', apartamento: '304', inicio: _t('2027-01-05', '10:00'), fim: _t('2027-01-05', '15:00'), estado: 'recusado', criadoEm: _t('2026-12-22', '20:30'), justificativa: 'Aniversário de 10 anos do meu filho, com 18 crianças e música baixa.', prazo: _t('2027-01-04', '10:00'), decisao: { por: 'P-HELENA', em: _t('2026-12-23', '15:20'), obs: 'Nesse dia a empresa vai refazer a pintura do piso da Quadra. Podemos aprovar o mesmo evento na semana seguinte, se fizer sentido para você.' } },
    { id: 'AG-121', moradorId: 'P-BEATRIZ', apartamento: '202', inicio: _t('2026-12-29', '12:00'), fim: _t('2026-12-29', '13:30'), estado: 'cancelado', criadoEm: _t('2026-12-24', '10:00'), cancelamento: { por: 'P-BEATRIZ', em: _t('2026-12-27', '16:45') } },
    { id: 'AG-102', moradorId: 'P-BEATRIZ', apartamento: '202', inicio: _t('2026-12-28', '09:30'), fim: _t('2026-12-28', '10:30'), estado: 'confirmado', criadoEm: _t('2026-12-26', '08:15') },
    { id: 'AG-103', moradorId: 'P-MARINA', apartamento: '304', inicio: _t('2026-12-28', '10:30'), fim: _t('2026-12-28', '11:30'), estado: 'confirmado', criadoEm: _t('2026-12-27', '09:02') },
    { id: 'AG-101', moradorId: 'P-CARLOS', apartamento: '101', inicio: _t('2026-12-28', '18:00'), fim: _t('2026-12-28', '20:00'), estado: 'confirmado', criadoEm: _t('2026-12-26', '12:30') },
    { id: 'AG-115', moradorId: 'P-LUANA', apartamento: '502', inicio: _t('2026-12-29', '08:00'), fim: _t('2026-12-29', '09:30'), estado: 'confirmado', criadoEm: _t('2026-12-27', '07:50') },
    { id: 'AG-104', moradorId: 'P-TEODORO', apartamento: '103', inicio: _t('2026-12-29', '18:00'), fim: _t('2026-12-29', '19:30'), estado: 'confirmado', criadoEm: _t('2026-12-26', '18:20') },
    { id: 'AG-117', moradorId: 'P-MARINA', apartamento: '304', inicio: _t('2026-12-29', '20:00'), fim: _t('2026-12-29', '21:30'), estado: 'confirmado', criadoEm: _t('2026-12-27', '09:05') },
    { id: 'AG-116', moradorId: 'P-CARLOS', apartamento: '101', inicio: _t('2026-12-30', '08:00'), fim: _t('2026-12-30', '10:00'), estado: 'confirmado', criadoEm: _t('2026-12-27', '11:00') },
    { id: 'AG-105', moradorId: 'P-LUANA', apartamento: '502', inicio: _t('2026-12-30', '15:00'), fim: _t('2026-12-30', '19:00'), estado: 'pendente', criadoEm: _t('2026-12-26', '20:10'), justificativa: 'Aniversário de 8 anos da minha filha, com cerca de 20 crianças e um monitor de futsal.', prazo: _t('2026-12-29', '15:00') },
    { id: 'AG-107', moradorId: 'P-PATRICIA', apartamento: '301', inicio: _t('2026-12-31', '17:00'), fim: _t('2026-12-31', '21:00'), estado: 'pendente', criadoEm: _t('2026-12-27', '15:40'), justificativa: 'Amistoso de despedida do ano entre os blocos 3 e 4, com churrasqueira ao lado.', prazo: _t('2026-12-31', '16:30') },
    { id: 'AG-106', moradorId: 'P-JOAQUIM', apartamento: '405', inicio: _t('2027-01-02', '09:00'), fim: _t('2027-01-02', '14:00'), estado: 'pendente', criadoEm: _t('2026-12-27', '19:25'), justificativa: 'Torneio de futsal entre os blocos, com oito times, árbitro contratado e intervalo de almoço.', prazo: _t('2027-01-01', '09:00') },
    { id: 'AG-118', moradorId: 'P-TEODORO', apartamento: '103', inicio: _t('2027-01-03', '09:00'), fim: _t('2027-01-03', '10:30'), estado: 'confirmado', criadoEm: _t('2026-12-27', '21:00') },
    { id: 'AG-111', moradorId: 'P-RAFAEL', apartamento: '304', inicio: _t('2027-01-03', '15:00'), fim: _t('2027-01-03', '17:00'), estado: 'confirmado', criadoEm: _t('2026-12-27', '13:10') }
  ],
  avisos: [
    { id: 'AV-1', moradorId: 'P-MARINA', agendamentoId: 'AG-110', tipo: 'recusado', titulo: 'Pedido recusado', texto: 'Seu pedido de 05/01 foi recusado por Helena Cardoso. Veja a observação.', em: _t('2026-12-23', '15:20'), lido: false },
    { id: 'AV-2', moradorId: 'P-MARINA', agendamentoId: 'AG-112', tipo: 'expirado', titulo: 'Pedido expirou sem decisão', texto: 'O pedido de 14/12 não foi decidido a tempo e foi negado. Os Blocos voltaram a ficar livres.', em: _t('2026-12-12', '11:00'), lido: true }
  ],
  auditoria: [
    { id: 'AU-1', tipo: 'aprovacao', agendamentoId: 'AG-108', por: 'P-WAGNER', em: _t('2026-12-18', '14:12'), obs: '' },
    { id: 'AU-2', tipo: 'recusa', agendamentoId: 'AG-110', por: 'P-HELENA', em: _t('2026-12-23', '15:20'), obs: 'Nesse dia a empresa vai refazer a pintura do piso da Quadra. Podemos aprovar o mesmo evento na semana seguinte, se fizer sentido para você.' },
    { id: 'AU-3', tipo: 'cancelamento', agendamentoId: 'AG-121', por: 'P-BEATRIZ', em: _t('2026-12-27', '16:45'), obs: '' }
  ],
  contadores: { ag: 130, av: 10, au: 10, pe: 20 },
  ui: { layout: {} }
};

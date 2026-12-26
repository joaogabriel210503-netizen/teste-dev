// Jogo Marcado: app de celular para agendar a Quadra do condomínio.
Proto.config({
  nome: 'Jogo Marcado',
  descricao: 'Protótipo navegável da spec "Agendamento da Quadra do condomínio" (issue #2). Dá para agendar, pedir mais de três horas, aprovar, cancelar e ver o prazo vencer com o relógio simulado.',
  inicio: '/entrar',
  celular: true,
  simulado: [
    'Login: aceita os e-mails cadastrados (senha de demonstração: quadra123) e os cartões "Entrar como" entram sem senha.',
    'Avisos: só dentro do app, como a spec define. Cada aviso também aparece nos Bastidores.',
    'WhatsApp da Portaria: o link wa.me não abre; o toque registra nos Bastidores a mensagem que seria enviada.',
    'Expiração dos pedidos pendentes: roda quando o relógio simulado anda (processo agendado da spec).',
    'Relógio: começa numa segunda-feira, 28/12/2026, 09:00 (fuso do Condomínio, UTC-3).'
  ],
  agora: '2026-12-28T09:00:00-03:00',
  passosRelogio: [30, 60, 1440, 10080],
  aoAvancarRelogio: function (estado, de, ate) { Servico.rodarRotinas(estado, de, ate); },
  estadoInicial: function () { return DADOS; }
});

Proto.persona('entrada', { nome: 'Sem sessão (entrada)', inicio: '/entrar', descricao: 'A porta do app: login e perfis de demonstração.' });
Proto.persona('morador', { nome: 'Morador (Marina, Apto 304)', inicio: '/morador/agenda', descricao: 'Vê a agenda, agenda a Quadra, pede mais de três horas e cancela.' });
Proto.persona('aprovador', { nome: 'Aprovador (Helena, síndica)', inicio: '/aprovador/pendentes', descricao: 'Decide pedidos pendentes, cadastra Moradores e dá o papel de Aprovador.' });

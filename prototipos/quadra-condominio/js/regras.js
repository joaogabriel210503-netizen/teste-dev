// Regras da spec: funções puras. Tudo em horário do Condomínio (UTC-3, sem horário de verão).
var Regras = (function () {
  var R = {};
  var OFF = 3 * 3600000;
  var DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var DIAS_LONGOS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function p2(n) { return (n < 10 ? '0' : '') + n; }

  // ---------- tempo ----------
  R.loc = function (iso) {
    var d = new Date(new Date(iso).getTime() - OFF);
    var h = d.getUTCHours(), mi = d.getUTCMinutes();
    return { a: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: h, mi: mi, dow: d.getUTCDay(), min: h * 60 + mi,
      dia: d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) };
  };
  R.mk = function (dia, min) { var p = dia.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 0, min, 0) + OFF).toISOString(); };
  R.somaDias = function (dia, n) {
    var p = dia.split('-'), t = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 86400000);
    return t.getUTCFullYear() + '-' + p2(t.getUTCMonth() + 1) + '-' + p2(t.getUTCDate());
  };
  R.diaDaSemana = function (dia) { var p = dia.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); };
  R.hhmm = function (min) { return p2(Math.floor(min / 60)) + ':' + p2(min % 60); };
  R.horaDe = function (iso) { return R.hhmm(R.loc(iso).min); };
  R.minDe = function (hm) { var m = /^(\d{1,2}):(\d{2})/.exec(hm || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  R.diaCurto = function (dia) { var p = dia.split('-'); return DIAS[R.diaDaSemana(dia)] + ' ' + p[2] + '/' + p[1]; };
  R.diaExtenso = function (dia) { var p = dia.split('-'); return DIAS_LONGOS[R.diaDaSemana(dia)] + ', ' + (+p[2]) + ' de ' + MESES[+p[1] - 1]; };
  R.diaMes = function (dia) { var p = dia.split('-'); return p[2] + '/' + p[1]; };
  R.dataHoraCurta = function (iso) { var l = R.loc(iso); return p2(l.d) + '/' + p2(l.m) + ' às ' + R.hhmm(l.min); };
  R.duracaoMin = function (ag) { return Math.round((new Date(ag.fim) - new Date(ag.inicio)) / 60000); };
  R.duracaoTexto = function (min) { var h = Math.floor(min / 60), m = min % 60; return h && m ? h + 'h' + p2(m) : h ? h + 'h' : m + ' min'; };
  R.faltaTexto = function (de, ate) {
    var min = Math.round((new Date(ate) - new Date(de)) / 60000);
    if (min <= 0) return 'agora';
    if (min < 60) return 'em ' + min + ' min';
    if (min < 1440) return 'em ' + Math.floor(min / 60) + 'h' + (min % 60 ? p2(min % 60) : '');
    var d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60);
    return 'em ' + d + (d === 1 ? ' dia' : ' dias') + (h ? ' e ' + h + 'h' : '');
  };
  R.diasDaJanela = function (agoraIso, cfg) {
    var hoje = R.loc(agoraIso).dia, lista = [];
    for (var i = 0; i <= cfg.janelaDias; i++) lista.push(R.somaDias(hoje, i));
    return lista;
  };

  // ---------- estados ----------
  R.ocupa = function (ag) { return ag.estado === 'confirmado' || ag.estado === 'pendente' || ag.estado === 'aprovado'; };
  R.pessoa = function (e, id) { return e.pessoas.filter(function (p) { return p.id === id; })[0] || null; };
  R.agendamento = function (e, id) { return e.agendamentos.filter(function (a) { return a.id === id; })[0] || null; };
  R.ehAprovador = function (e, id) { var p = R.pessoa(e, id); return !!(p && p.aprovador); };
  R.ehMorador = function (e, id) { var p = R.pessoa(e, id); return !!(p && p.apartamento && !p.aprovador); };
  R.rotuloEstado = function (ag, agora) {
    var fim = new Date(ag.fim) <= new Date(agora);
    if ((ag.estado === 'confirmado' || ag.estado === 'aprovado') && fim) return { texto: 'Realizado', tom: 'cinza', icone: 'check' };
    return {
      confirmado: { texto: 'Confirmado', tom: 'verde', icone: 'check' },
      aprovado: { texto: 'Aprovado', tom: 'verde', icone: 'check' },
      pendente: { texto: 'Pendente', tom: 'alerta', icone: 'relogio' },
      recusado: { texto: 'Recusado', tom: 'perigo', icone: 'perdido' },
      expirado: { texto: 'Expirado', tom: 'cinza', icone: 'relogio' },
      cancelado: { texto: 'Cancelado', tom: 'cinza', icone: 'fechar' }
    }[ag.estado];
  };
  R.pendentes = function (e) {
    return e.agendamentos.filter(function (a) { return a.estado === 'pendente'; }).sort(function (a, b) { return new Date(a.prazo) - new Date(b.prazo); });
  };
  R.avisosNaoLidos = function (e, moradorId) { return e.avisos.filter(function (v) { return v.moradorId === moradorId && !v.lido; }).length; };

  // ---------- Prazo de Aprovação (24h antes, ajustado ao Expediente administrativo) ----------
  function janelaExp(cfg, dia) {
    var j = cfg.expediente[R.diaDaSemana(dia)];
    return j ? { ini: new Date(R.mk(dia, j[0])).getTime(), fim: new Date(R.mk(dia, j[1])).getTime() } : null;
  }
  R.prazoAprovacao = function (cfg, inicioIso) {
    var inicio = new Date(inicioIso).getTime(), HORA = 3600000;
    var t = inicio - cfg.antecedenciaLongoH * HORA, lt = R.loc(new Date(t).toISOString());
    var j = janelaExp(cfg, lt.dia), prazo = null, motivo = '';
    if (j && t >= j.ini && t < j.fim - HORA) return { prazo: new Date(t).toISOString(), ajustado: false, motivo: '' };
    motivo = !j ? (lt.dow === 0 ? 'domingo, sem Expediente' : 'sem Expediente nesse dia') : (t < j.ini || t >= j.fim ? 'fora do Expediente' : 'na última hora do Expediente');
    for (var i = 0; i <= 14 && prazo === null; i++) {
      var w = janelaExp(cfg, R.somaDias(lt.dia, i));
      if (w && w.ini > t) prazo = w.fim - HORA;
    }
    if (prazo !== null && prazo >= inicio) {
      var li = R.loc(inicioIso).dia; prazo = null;
      for (var k = 0; k <= 14 && prazo === null; k++) {
        var w2 = janelaExp(cfg, R.somaDias(li, -k));
        if (w2 && w2.fim - HORA < inicio) prazo = w2.fim - HORA;
      }
      motivo += '; o próximo Expediente já passaria do início, então vale o último antes dele';
    }
    return { prazo: new Date(prazo).toISOString(), ajustado: true, motivo: motivo };
  };

  // ---------- agenda ----------
  R.blocosDoDia = function (e, dia, agora, moradorId) {
    var cfg = e.config, apto = (R.pessoa(e, moradorId) || {}).apartamento, blocos = [];
    var ocupados = e.agendamentos.filter(function (a) { return R.ocupa(a) && R.loc(a.inicio).dia === dia; });
    for (var m = cfg.abre; m < cfg.fecha; m += cfg.bloco) {
      var ini = R.mk(dia, m), fim = R.mk(dia, m + cfg.bloco);
      var ag = ocupados.filter(function (a) { return new Date(a.inicio) < new Date(fim) && new Date(a.fim) > new Date(ini); })[0] || null;
      var b = { min: m, ini: ini, ag: ag, situacao: 'livre', primeiro: false };
      if (ag) {
        b.situacao = ag.estado === 'pendente' ? 'pendente' : 'confirmado';
        b.primeiro = new Date(ag.inicio).getTime() === new Date(ini).getTime() || m === cfg.abre;
        b.meu = ag.moradorId === moradorId; b.doApto = ag.apartamento === apto;
      } else if (new Date(fim) <= new Date(agora)) b.situacao = 'passou';
      else if (new Date(ini) < new Date(agora)) b.situacao = 'passou';
      blocos.push(b);
    }
    return blocos;
  };

  // ---------- validação de um pedido de Agendamento ----------
  // req: { dia, ini ('HH:MM'), fim, justificativa }. Devolve { ok: true, ... } ou { ok: false, erro, mensagem }.
  R.validar = function (e, moradorId, req, agora) {
    var cfg = e.config, pes = R.pessoa(e, moradorId), HORA = 3600000;
    function no(erro, mensagem) { return { ok: false, erro: erro, mensagem: mensagem }; }
    if (!req.dia || !req.ini || !req.fim) return no('campos', 'Preencha o dia, o início e o fim do Agendamento.');
    var mi = R.minDe(req.ini), mf = R.minDe(req.fim);
    if (mi === null || mf === null) return no('campos', 'Preencha o início e o fim no formato 18:00.');
    if (mi % cfg.bloco || mf % cfg.bloco) {
      var sug = R.hhmm(Math.round((mi % cfg.bloco ? mi : mf) / cfg.bloco) * cfg.bloco);
      return no('fora-bloco', 'Os horários seguem Blocos de 30 minutos. Use ' + sug + ' no lugar de ' + (mi % cfg.bloco ? req.ini : req.fim) + '.');
    }
    if (mf <= mi) return no('ordem', 'O fim precisa ser depois do início.');
    if (mi < cfg.abre) return no('antes-abertura', 'A Quadra abre às ' + R.hhmm(cfg.abre) + '. Escolha um início a partir desse horário.');
    if (mf > cfg.fecha) return no('depois-fechamento', 'A Quadra fecha às ' + R.hhmm(cfg.fecha) + '. O Agendamento precisa terminar até lá.');
    var inicio = R.mk(req.dia, mi), fim = R.mk(req.dia, mf);
    var limite = new Date(new Date(agora).getTime() + cfg.janelaDias * 86400000);
    if (new Date(inicio) < new Date(agora)) return no('janela', 'Esse horário já passou. A agenda aceita do momento atual até ' + cfg.janelaDias + ' dias à frente.');
    if (new Date(inicio) > limite) return no('janela', 'Esse dia está fora da Janela de agendamento. A agenda abre até ' + R.diaMes(R.loc(limite.toISOString()).dia) + ' (' + cfg.janelaDias + ' dias à frente).');
    var choque = e.agendamentos.filter(function (a) { return R.ocupa(a) && new Date(a.inicio) < new Date(fim) && new Date(a.fim) > new Date(inicio); })[0];
    if (choque) return no('sobreposicao', 'Esse horário se sobrepõe a outro Agendamento, das ' + R.horaDe(choque.inicio) + ' às ' + R.horaDe(choque.fim) + (choque.estado === 'pendente' ? ' (pedido pendente de Aprovação)' : '') + '. Escolha Blocos livres.');
    var doDia = e.agendamentos.filter(function (a) { return R.ocupa(a) && a.apartamento === pes.apartamento && R.loc(a.inicio).dia === req.dia; });
    if (doDia.length >= cfg.limiteDiario) return no('limite-diario', 'O Apto ' + pes.apartamento + ' já tem um Agendamento em ' + R.diaMes(req.dia) + '. O Limite diário é de ' + cfg.limiteDiario + ' por Apartamento, somando todos os Moradores' + (doDia[0].estado === 'pendente' ? ' (um pedido pendente já conta)' : '') + '.');
    var dur = mf - mi, longo = dur > cfg.limiteMin, prazo = null;
    if (longo) {
      if (new Date(inicio) - new Date(agora) < cfg.antecedenciaLongoH * HORA) return no('antecedencia', 'Pedidos acima de ' + R.duracaoTexto(cfg.limiteMin) + ' precisam de pelo menos ' + cfg.antecedenciaLongoH + 'h de antecedência. Com menos tempo, a Quadra aceita Agendamentos de até ' + R.duracaoTexto(cfg.limiteMin) + '.');
      if (!String(req.justificativa || '').trim()) return no('sem-justificativa', 'Agendamentos acima de ' + R.duracaoTexto(cfg.limiteMin) + ' pedem uma Justificativa. Explique por que precisa de mais tempo.');
      prazo = R.prazoAprovacao(cfg, inicio);
      if (new Date(prazo.prazo) <= new Date(agora)) return no('sem-expediente', 'A administração não tem Expediente a tempo de decidir esse pedido antes do evento. Escolha uma data um pouco mais à frente.');
    }
    return { ok: true, inicio: inicio, fim: fim, duracao: dur, longo: longo, prazo: prazo };
  };

  // ---------- Cancelamento ----------
  R.podeCancelar = function (e, ag, agora) {
    var cfg = e.config;
    if (ag.estado === 'pendente') return { pode: true };
    if (ag.estado !== 'confirmado' && ag.estado !== 'aprovado') return { pode: false, motivo: 'Este Agendamento já não está ativo.' };
    if (new Date(ag.fim) <= new Date(agora)) return { pode: false, motivo: 'Este Agendamento já aconteceu.' };
    if (new Date(ag.inicio) - new Date(agora) < cfg.cancelaH * 3600000) return { pode: false, motivo: 'Faltam menos de ' + cfg.cancelaH + 'h para o início, então o Agendamento segue valendo.' };
    return { pode: true };
  };

  // ---------- Portaria ----------
  R.linkPortaria = function (e, ag) {
    var p = R.pessoa(e, ag.moradorId);
    var texto = 'Olá, sou ' + p.nome + ' (Apto ' + p.apartamento + '). Meu pedido ' + ag.id + ' para ' + R.dataHoraCurta(ag.inicio) + ' ainda está sem decisão. Podem me ajudar?';
    return { url: 'https://wa.me/' + e.config.portaria + '?text=' + encodeURIComponent(texto), texto: texto };
  };
  R.telPortaria = function (n) { var s = String(n); return '+' + s.slice(0, 2) + ' (' + s.slice(2, 4) + ') ' + s.slice(4, 9) + '-' + s.slice(9); };

  return R;
})();

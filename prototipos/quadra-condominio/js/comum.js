// Biblioteca de tela do kit: a casca do produto (menu lateral de vidro, barra do topo, cabeçalho e faixa),
// a casca de app de celular (barra de status, navegação, abas, folhas, câmera, janela do sistema, push, sem rede),
// a entrada com perfis de demonstração, as ferramentas discretas do protótipo
// (chip "Protótipo", gaveta de simulação) e os pedaços pequenos (selos, abas, modal, vazio, ícones, formatação).
//
// Não escreva o produto aqui. O que é do produto (logo, menu, usuário de cada persona) fica em js/casca.js,
// com UI.configurar({...}). As telas ficam em js/telas/<parte>.js e usam UI.app(ctx, {...}).
//
// Rotas por persona: as telas de cada persona começam com o id dela (/gestor/painel, /vendedor/fila).
// UI.prefixo(ctx) diz em que persona a tela está; UI.rota(ctx, '/painel') monta um link dentro da mesma persona;
// UI.registrar('/painel', { titulo, render }, ['gestor', 'admin']) cria a mesma tela em várias personas.
var UI = (function () {
  'use strict';
  var U = {};
  function esc(s) { return Proto.esc(s); }
  U.esc = esc;

  // ---------- configuração da casca (preenchida em js/casca.js) ----------
  var C = {
    produto: 'Produto',
    tag: '',                 // selo curto ao lado da logo no menu (ex.: 'CRM', 'Admin'); vazio esconde
    logo: '',                // logo para fundo claro (menu); vazio usa a palavra-marca com o nome do produto
    logoClaro: '',           // logo para fundo escuro (painel da entrada); vazio usa a palavra-marca
    marcaMini: '',           // ícone para o menu recolhido (img); vazio usa a inicial do produto
    frase: '',               // frase do painel da entrada (pode ter <strong>)
    menu: null,              // function (ctx) -> [{ nome, itens: [{ id, rotulo, icone, href, n, tom, selo, bloqueado }] }]
    usuario: null,           // function (ctx) -> { nome, papel } | null
    inicio: null,            // function (ctx) -> rota para onde a logo leva (padrão: início da persona)
    notificacoes: null,      // function (ctx) -> [{ id, titulo, texto, em, lida, link }] | null (sem isso, sem sino)
    abrirNotificacao: null,  // function (ctx, id): marca como lida pelo Servico; o kit navega para o link
    lerTodas: null,          // function (ctx): marca todas como lidas pelo Servico
    sair: '/entrar',
    relogio: [],             // os mesmos minutos de passosRelogio, para o menu do protótipo
    perfis: {},              // { personaId: { nome, papel, descricao } } para os cartões da entrada
    semPerfil: ['entrada'],  // personas que não viram cartão na entrada
    coresAvatar: null,       // [[fundo, letra], ...] nas cores da marca
    fuso: 'America/Sao_Paulo',
    moeda: 'BRL',
    // app de celular (MOBILE.md)
    rede: false,             // true: o menu do protótipo ganha "Tirar a internet do celular" e a tela mostra o aviso de sem rede
    textoSemRede: '',        // o que o aviso de sem rede diz (padrão: o que precisa de conexão volta quando o sinal voltar)
    aoMudarRede: null        // function (ctx, online): roda quando a internet volta ou cai (ex.: sincronizar a fila pelo Servico)
  };
  U.config = C;
  U.configurar = function (o) { Object.assign(C, o || {}); };

  // ---------- personas, rotas e estado de interface ----------
  function personas() { try { return Proto._relatorio().personas; } catch (e) { return []; } }
  U.personas = personas;
  U.prefixo = function (ctx) {
    var p = String(ctx.caminho || '').split('?')[0].split('/')[1] || '';
    return personas().some(function (x) { return x.id === p; }) ? p : '';
  };
  U.rota = function (ctx, resto) { var p = U.prefixo(ctx); return (p ? '/' + p : '') + resto; };
  U.inicioDe = function (ctx) {
    if (C.inicio) return C.inicio(ctx);
    var p = U.prefixo(ctx), pe = personas().filter(function (x) { return x.id === p; })[0];
    return pe ? pe.inicio : '/';
  };
  U.registrar = function (resto, opc, lista) {
    lista.forEach(function (p) { Proto.tela('/' + p + resto, Object.assign({}, opc, { persona: p })); });
  };
  // Estado de interface de uma parte, separado por persona: UI.ui(ctx, 'pedido') -> estado.ui.pedido.<persona>
  U.ui = function (ctx, parte) {
    var e = ctx.estado;
    e.ui = e.ui || {};
    e.ui[parte] = e.ui[parte] || {};
    var p = U.prefixo(ctx) || 'geral';
    e.ui[parte][p] = e.ui[parte][p] || {};
    return e.ui[parte][p];
  };
  function layout(estado) { estado.ui = estado.ui || {}; estado.ui.layout = estado.ui.layout || {}; return estado.ui.layout; }
  function lerLayout(estado) { return (estado.ui && estado.ui.layout) || {}; }
  U.agora = function () { return Proto.agora().toISOString(); };

  // ---------- formatação ----------
  function d(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T12:00:00') : new Date(iso); }
  U.dinheiro = function (centavos) { return centavos == null ? '—' : (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: C.moeda }); };
  U.dinheiroCurto = function (centavos) {
    if (centavos == null) return '—';
    var r = centavos / 100;
    if (r >= 1000000) return 'R$ ' + (r / 1000000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
    if (r >= 10000) return 'R$ ' + Math.round(r / 1000).toLocaleString('pt-BR') + ' mil';
    return U.dinheiro(centavos);
  };
  U.numero = function (n) { return n == null ? '—' : Number(n).toLocaleString('pt-BR'); };
  U.data = function (iso) { return iso ? d(iso).toLocaleDateString('pt-BR', { timeZone: C.fuso, day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'; };
  U.dataCurta = function (iso) { return iso ? d(iso).toLocaleDateString('pt-BR', { timeZone: C.fuso, day: '2-digit', month: '2-digit' }) : '—'; };
  U.dataLonga = function (iso) { return iso ? d(iso).toLocaleDateString('pt-BR', { timeZone: C.fuso, weekday: 'short', day: '2-digit', month: 'short' }) : '—'; };
  U.hora = function (iso) { return iso ? new Date(iso).toLocaleTimeString('pt-BR', { timeZone: C.fuso, hour: '2-digit', minute: '2-digit' }) : '—'; };
  U.dataHora = function (iso) { return iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: C.fuso, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'; };
  U.dataHoraCompleta = function (iso) { return iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: C.fuso, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'; };
  // Duração em minutos: 4 min, 2 h 10 min, 3 dias
  U.duracao = function (min) {
    min = Math.max(0, Math.round(min || 0));
    if (min < 60) return min + ' min';
    if (min < 1440) { var h = Math.floor(min / 60), m = min % 60; return h + ' h' + (m ? ' ' + m + ' min' : ''); }
    var dias = Math.floor(min / 1440);
    return dias + (dias === 1 ? ' dia' : ' dias');
  };
  U.relativo = function (iso) {
    if (!iso) return '—';
    var diff = Math.round((Date.parse(U.agora()) - Date.parse(iso)) / 60000);
    if (Math.abs(diff) < 1) return 'agora';
    return diff > 0 ? 'há ' + U.duracao(diff) : 'em ' + U.duracao(-diff);
  };
  U.telefone = function (t) {
    if (!t) return '—';
    var x = String(t).replace(/\D/g, '').replace(/^55/, '');
    if (x.length === 11) return '(' + x.slice(0, 2) + ') ' + x.slice(2, 7) + '-' + x.slice(7);
    if (x.length === 10) return '(' + x.slice(0, 2) + ') ' + x.slice(2, 6) + '-' + x.slice(6);
    return t;
  };
  U.plural = function (n, um, varios) { return n + ' ' + (n === 1 ? um : varios); };
  U.primeiroNome = function (nome) { return String(nome || '').replace(/^(Dra?\.|Sr\.|Sra\.)\s+/, '').split(' ')[0]; };

  // ---------- ícones (SVG inline, traço 1.8) ----------
  var I = {
    inicio: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.5z"/>',
    busca: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    grafico: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
    kanban: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="10" rx="1.5"/><rect x="17" y="4" width="4" height="13" rx="1.5"/>',
    raio: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>',
    tarefas: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m8 12 2.5 2.5L16 9"/>',
    pessoas: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.6c2.4.2 4.2 1.9 4.9 4.9"/>',
    painel: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    distribuicao: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
    importar: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    exportar: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
    config: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    sino: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    voltar: '<path d="m15 18-6-6 6-6"/>',
    avancar: '<path d="m9 18 6-6-6-6"/>',
    cima: '<path d="m18 15-6-6-6 6"/>',
    baixo: '<path d="m6 9 6 6 6-6"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
    fechar: '<path d="M18 6 6 18M6 6l12 12"/>',
    filtro: '<path d="M22 3H2l8 9.5V19l4 2v-8.5L22 3z"/>',
    estrela: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1L12 2z"/>',
    relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    alerta: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    whatsapp: '<path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z"/><path d="M9 9.5c.3 1.6 1.9 3.6 3.6 4.3l1.2-1 2 .9c-.2 1.2-1.3 1.8-2.4 1.6-2.9-.6-5.4-3.1-6-6-.2-1.1.4-2.2 1.6-2.4l.9 2-.9.6z"/>',
    telefone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    email: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/>',
    reuniao: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m22 8-6 4 6 4V8z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    lixo: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    arquivo: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
    editar: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    copiar: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    olho: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
    cadeado: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    chave: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    conexao: '<path d="M12 22v-5M9 8V2M15 8V2M18 8v4a6 6 0 0 1-12 0V8h12z"/>',
    webhook: '<path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2"/><path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06"/><path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"/>',
    celular: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
    trofeu: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    perdido: '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>',
    usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.4 4.2-6.5 8-6.5s7 2.1 8 6.5"/>',
    escudo: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    historico: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
    nota: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    campos: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    robo: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4M9 13h.01M15 13h.01M9 17h6"/><circle cx="12" cy="3" r="1"/>',
    megafone: '<path d="m3 11 18-5v12L3 14v-3zM11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    calendario: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
    externo: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3"/>',
    recolher: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M16 15l-3-3 3-3"/>',
    expandir: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M14 9l3 3-3 3"/>',
    etiqueta: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><path d="M7 7h.01"/>',
    juntar: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
    refazer: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    desfazer: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    pausa: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    play: '<path d="m6 4 14 8-14 8V4z"/>',
    planilha: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
    mapa: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6zM9 3v15M15 6v15"/>',
    marca: '<path d="M2 12.6h7.4l3.2 5.8L21.6 3.6"/>',
    arrastar: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
    menos: '<path d="M5 12h14"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    codigo: '<path d="M3 5v14M6.5 5v14M10 5v14M12.5 5v14M16 5v14M18.5 5v14M21 5v14"/>',
    escanear: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/>',
    wifi: '<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><path d="M12 20h.01"/>',
    semWifi: '<path d="m2 2 20 20M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 5.2-2.8M19 12.5a10 10 0 0 0-2.4-1.7M2 9a15 15 0 0 1 4.2-2.7M22 9a15 15 0 0 0-11-3.9"/><path d="M12 20h.01"/>',
    sacola: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
    troca: '<path d="m17 3 4 4-4 4M21 7H8M7 21l-4-4 4-4M3 17h13"/>',
    compartilhar: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/>',
    foto: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>'
  };  U.icone = function (nome, tamanho, classe) {
    var t = tamanho || 18;
    return '<svg class="ic ' + (classe || '') + '" width="' + t + '" height="' + t + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (I[nome] || I.info) + '</svg>';
  };
  U.ICONES = Object.keys(I);

  // ---------- pedaços pequenos ----------
  // tom: verde (ok), apoio (escolhido), cinza, alerta, perigo, azul (informação), destaque, fase (algo que chega depois)
  U.selo = function (texto, tom, icone) { return '<span class="selo selo-' + (tom || 'cinza') + '">' + (icone ? U.icone(icone, 13) : '') + esc(texto) + '</span>'; };
  U.seloFase = function (texto, dica) { return '<span class="selo selo-fase2"' + (dica ? ' title="' + esc(dica) + '"' : '') + '>' + esc(texto) + '</span>'; };
  var AV_PADRAO = [['#14232E', '#F6F3EC'], ['#E8E0D0', '#14232E'], ['#4DB39B', '#0E1B17'], ['#2D4B5F', '#F6F3EC'], ['#D6EDE5', '#14232E'], ['#8C7A55', '#FFFFFF']];
  function hash(t) { var h = 0; t = String(t || ''); for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0; return h; }
  // Avatar com as iniciais nas cores da marca (configure coresAvatar em js/casca.js)
  U.avatar = function (nome, tamanho) {
    var t = tamanho || 28, cores = C.coresAvatar || AV_PADRAO;
    var partes = String(nome || '?').replace(/^(Dra?\.|Sr\.|Sra\.)\s+/, '').trim().split(/\s+/);
    var ini = ((partes[0] || '?').charAt(0) + (partes.length > 1 ? partes[partes.length - 1].charAt(0) : '')).toUpperCase();
    var c = cores[hash(nome) % cores.length];
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="' + c[0] + '"/>' +
      '<text x="32" y="33" dominant-baseline="central" text-anchor="middle" font-family="system-ui, sans-serif" font-size="25" font-weight="600" fill="' + c[1] + '">' + esc(ini) + '</text></svg>';
    return '<img class="avatar" src="data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '" width="' + t + '" height="' + t + '" alt="">';
  };
  U.vazio = function (titulo, texto, acao) {
    return '<div class="vazio"><svg class="vazio-marca" viewBox="0 0 120 64" fill="none" aria-hidden="true"><circle cx="34" cy="32" r="22" stroke="currentColor" stroke-width="6" opacity=".35"/><circle cx="72" cy="32" r="22" stroke="currentColor" stroke-width="6"/></svg>' +
      '<h3>' + esc(titulo) + '</h3>' + (texto ? '<p>' + esc(texto) + '</p>' : '') + (acao || '') + '</div>';
  };
  // tipo: info, ok, alerta, perigo
  U.alerta = function (tipo, html, icone) {
    return '<div class="aviso aviso-' + (tipo || 'info') + '">' + U.icone(icone || (tipo === 'perigo' || tipo === 'alerta' ? 'alerta' : tipo === 'ok' ? 'check' : 'info'), 18) + '<div>' + html + '</div></div>';
  };
  U.erro = function (msg) { return msg ? '<p class="erro-campo" role="alert">' + esc(msg) + '</p>' : ''; };
  U.erroGeral = function (msg) { return msg ? U.alerta('perigo', esc(msg)) : ''; };
  // itens: [{ rotulo, href, ativo, contagem, icone }]
  U.abas = function (itens) {
    return '<nav class="abas" role="tablist">' + itens.map(function (i) {
      return '<a href="#' + esc(i.href) + '" class="aba' + (i.ativo ? ' ativa' : '') + '" role="tab" aria-selected="' + (i.ativo ? 'true' : 'false') + '">' + (i.icone ? U.icone(i.icone, 16) : '') + esc(i.rotulo) + (i.contagem != null ? ' <b>' + i.contagem + '</b>' : '') + '</a>';
    }).join('') + '</nav>';
  };
  // Modal desenhado na tela (nada de alert/confirm). Guarde UI.ui(ctx, parte).modal numa ação e acrescente
  // UI.modal({ titulo, corpo, rodape, fechar: 'ui:fechar', fecharDados: { parte } }) no fim do render.
  U.modal = function (o) {
    var dados = Object.keys(o.fecharDados || {}).map(function (k) { return ' data-' + k + '="' + esc(o.fecharDados[k]) + '"'; }).join('');
    return '<div class="modal-fundo" role="dialog" aria-modal="true" aria-label="' + esc(o.titulo) + '">' +
      '<div class="modal ' + (o.largura === 'larga' ? 'modal-larga' : '') + '">' +
      '<header class="modal-cab"><h2>' + esc(o.titulo) + '</h2><button type="button" class="btn-icone" data-acao="' + esc(o.fechar || 'ui:fechar') + '"' + dados + ' aria-label="Fechar">' + U.icone('fechar') + '</button></header>' +
      '<div class="modal-corpo">' + (o.corpo || '') + '</div>' +
      (o.rodape ? '<footer class="modal-pe">' + o.rodape + '</footer>' : '') + '</div></div>';
  };

  // ---------- menu lateral ----------
  // Itens: { id, rotulo, icone, href, n (contagem), tom ('vivo' | 'alerta'), selo (texto curto, ex.: 'fase 2'), bloqueado (motivo) }.
  // Mostre o produto inteiro: o que o Papel da persona não alcança vem com bloqueado: 'Pede a Permissão X...'.
  function marca(claro) {
    var src = claro ? (C.logoClaro || C.logo) : C.logo;
    return src ? '<img src="' + esc(src) + '" alt="' + esc(C.produto) + '" class="' + (claro ? 'acesso-marca-logo' : 'rail-logo') + '">' : '<span class="marca-palavra">' + esc(C.produto) + '</span>';
  }
  function itemMenu(i, ativo) {
    var dentro = U.icone(i.icone || 'info', 18) + '<span class="nav-texto">' + esc(i.rotulo) + '</span>' + (i.selo ? '<em>' + esc(i.selo) + '</em>' : '');
    if (i.bloqueado) {
      return '<button type="button" class="nav-item bloqueado" data-acao="ui:sem-acesso" data-rotulo="' + esc(i.rotulo) + '" data-motivo="' + esc(i.bloqueado) + '" data-dica="' + esc(i.rotulo) + ' · sem acesso" aria-label="' + esc(i.rotulo) + ', sem acesso">' +
        dentro + '<span class="nav-cadeado">' + U.icone('cadeado', 13) + '</span></button>';
    }
    var sel = ativo === i.id;
    return '<a href="#' + esc(i.href) + '" class="nav-item' + (sel ? ' ativo' : '') + '" data-dica="' + esc(i.rotulo) + '"' + (sel ? ' aria-current="page"' : '') + '>' + dentro +
      (i.n != null && i.n > 0 ? '<b class="nav-n num' + (i.tom ? ' nav-n-' + i.tom : '') + '">' + i.n + '</b>' : '') + '</a>';
  }
  function sino(ctx) {
    if (!C.notificacoes) return '';
    var lista = (C.notificacoes(ctx) || []).slice().sort(function (a, b) { return Date.parse(b.em) - Date.parse(a.em); });
    var naoLidas = lista.filter(function (n) { return !n.lida; }).length;
    var p = U.prefixo(ctx) || 'geral';
    var aberto = lerLayout(ctx.estado).sino === p;
    var h = '<div class="sino"><button type="button" class="btn-icone sino-botao' + (aberto ? ' aberto' : '') + '" data-acao="ui:sino" aria-expanded="' + (aberto ? 'true' : 'false') + '" aria-label="Notificações' + (naoLidas ? ', ' + naoLidas + ' novas' : '') + '">' + U.icone('sino', 19) + (naoLidas ? '<b class="num">' + naoLidas + '</b>' : '') + '</button>';
    if (aberto) {
      h += '<div class="sino-lista pop" role="menu"><header><strong>Notificações</strong>' + (naoLidas && C.lerTodas ? '<button type="button" class="btn-link" data-acao="ui:ler-notificacoes">Marcar todas como lidas</button>' : '') + '</header>' +
        (lista.length ? lista.slice(0, 12).map(function (n) {
          return '<button type="button" class="notif' + (n.lida ? '' : ' nova') + '" data-acao="ui:abrir-notificacao" data-id="' + esc(n.id) + '" data-link="' + esc(n.link || '') + '"><strong>' + esc(n.titulo) + '</strong>' + (n.texto ? '<span>' + esc(n.texto) + '</span>' : '') + '<small>' + esc(U.relativo(n.em)) + '</small></button>';
        }).join('') : '<p class="suave vazio-sino">Nada por aqui.</p>') + '</div>';
    }
    return h + '</div>';
  }

  // ---------- ferramentas do protótipo, discretas ----------
  // Um chip no topo abre: trocar de persona, relógio, Bastidores, simulações da tela, Mapa e reiniciar.
  // cel: versão do app de celular (no recorte da câmera do aparelho; no celular de verdade, flutuando no canto)
  function menuPrototipo(ctx, cel) {
    var e = ctx.estado, p = U.prefixo(ctx) || 'geral';
    var aberto = lerLayout(e).proto === p;
    var nB = (e._bastidores || []).length;
    var on = U.online(ctx);
    var h = '<div class="proto-dock' + (cel ? ' proto-dock-cel' : '') + '"><button type="button" class="proto-chip' + (aberto ? ' aberto' : '') + '" data-acao="ui:proto-menu" aria-expanded="' + (aberto ? 'true' : 'false') + '" aria-label="Ferramentas do protótipo">' +
      '<i aria-hidden="true"></i><span>' + (cel ? 'Protótipo' : 'Protótipo · dados fictícios') + '</span>' + U.icone('baixo', 14) + '</button>' + (cel ? gatilhoSimulacao(e) : '');
    if (aberto) {
      h += '<div class="proto-menu pop" role="menu">' +
        '<section><h4>Ver como</h4><div class="proto-pessoas">' + personas().map(function (pe) {
          var atual = pe.id === U.prefixo(ctx);
          return '<button type="button" class="proto-pessoa' + (atual ? ' atual' : '') + '" data-acao="ui:proto-persona" data-inicio="' + esc(pe.inicio) + '">' + U.avatar(pe.nome.replace(/^.*\(|\)$/g, ''), 26) + '<span>' + esc(pe.nome) + '</span>' + (atual ? U.icone('check', 15) : '') + '</button>';
        }).join('') + '</div></section>' +
        (C.relogio && C.relogio.length ? '<section><h4>Relógio do protótipo</h4><p class="proto-hora num">' + esc(U.dataHoraCompleta(U.agora())) + '</p><div class="proto-passos">' +
          C.relogio.map(function (m) { return '<button type="button" class="btn btn-pequeno" data-acao="ui:proto-relogio" data-min="' + m + '">+' + esc(U.duracao(m)) + '</button>'; }).join('') +
          '</div><p class="ajuda">O tempo anda e as rotinas da spec rodam.</p></section>' : '') +
        (C.rede ? '<section><h4>Celular</h4><button type="button" class="proto-pessoa" data-acao="ui:rede">' + U.icone(on ? 'semWifi' : 'wifi', 16) + '<span>' + (on ? 'Tirar a internet do celular' : 'Devolver a internet') + '</span></button>' +
          '<p class="ajuda">Mostra o que o app faz sem sinal.</p></section>' : '') +
        '<section class="proto-links"><a href="#/_bastidores">' + U.icone('webhook', 16) + '<span>Bastidores</span><b class="num">' + nB + '</b></a>' +
        '<button type="button" data-acao="ui:simulacao">' + U.icone('raio', 16) + '<span>Simulações desta tela</span></button>' +
        '<a href="#/_mapa">' + U.icone('mapa', 16) + '<span>Roteiros, cenários e cobertura</span></a>' +
        '<button type="button" data-acao="ui:proto-reiniciar">' + U.icone('desfazer', 16) + '<span>Reiniciar os dados</span></button></section></div>';
    }
    return h + '</div>';
  }
  // Gaveta de simulação: as telas escrevem blocos <div class="proto-controles"> onde quiserem;
  // um observador (fora do render) os muda para cá, e o botão "Simulação" no topo mostra quantos são.
  function gavetaSimulacao(estado) {
    var aberta = lerLayout(estado).simAberta;
    return '<aside class="sim-gaveta vazia' + (aberta ? ' aberta' : '') + '" aria-label="Simulação do protótipo">' +
      '<div class="sim-painel" role="dialog" aria-label="Simulação do protótipo"><header class="sim-cab"><div><h2>Simulação do protótipo</h2><p>O que acontece fora do produto nesta tela: integrações, colegas, o relógio, falhas.</p></div>' +
      '<button type="button" class="btn-icone" data-acao="ui:simulacao" aria-label="Fechar a simulação">' + U.icone('fechar', 18) + '</button></header>' +
      '<div class="sim-gaveta-corpo"></div></div></aside>';
  }
  function gatilhoSimulacao(estado) {
    var aberta = lerLayout(estado).simAberta;
    return '<button type="button" class="sim-gatilho vazio" data-acao="ui:simulacao" aria-expanded="' + (aberta ? 'true' : 'false') + '" title="Simulações desta tela">' + U.icone('raio', 14) + '<span>Simulação</span></button>';
  }

  // ---------- casca do app ----------
  // o: { ativo (id do item do menu), titulo, subtitulo (html), migalhas: [{ rotulo, href }], acoes (html), conteudo (html),
  //      larga, semTitulo, seloTitulo (html), faixa (cabeçalho em painel da marca), faixaExtra (html abaixo do título), cabecalhoFixo }
  U.app = function (ctx, o) {
    var e = ctx.estado, lay = lerLayout(e), u = C.usuario ? C.usuario(ctx) : null;
    var recolhida = lay.barraRecolhida;
    var nav = (C.menu ? C.menu(ctx) : []).map(function (g) {
      return '<div class="rail-grupo">' + (g.nome ? '<span class="rail-grupo-nome">' + esc(g.nome) + '</span>' : '') + g.itens.map(function (i) { return itemMenu(i, o.ativo); }).join('') + '</div>';
    }).join('');
    var mig = (o.migalhas || []).map(function (m) { return m.href ? '<a href="#' + esc(m.href) + '">' + esc(m.rotulo) + '</a>' : '<span>' + esc(m.rotulo) + '</span>'; });
    if (o.titulo) mig.push('<span aria-current="page">' + esc(o.titulo) + '</span>');
    var cab = '';
    if (!o.semTitulo) {
      cab = '<header class="topo pagina-cab' + (o.faixa ? ' faixa' : '') + (o.cabecalhoFixo ? ' fixo' : '') + '"><div class="pagina-linha"><div class="topo-titulo"><h1>' + esc(o.titulo || '') + (o.seloTitulo ? '<span class="titulo-selos">' + o.seloTitulo + '</span>' : '') + '</h1>' +
        (o.subtitulo ? '<p class="sub">' + o.subtitulo + '</p>' : '') + '</div>' + (o.acoes ? '<div class="topo-acoes">' + o.acoes + '</div>' : '') + '</div>' +
        (o.faixaExtra ? '<div class="faixa-extra">' + o.faixaExtra + '</div>' : '') + '</header>';
    }
    var mini = C.marcaMini ? '<img src="' + esc(C.marcaMini) + '" alt="" width="26" height="26">' : '<b>' + esc(String(C.produto).charAt(0)) + '</b>';
    return '<div class="shell' + (recolhida ? ' recolhida' : '') + '">' +
      '<aside class="rail" aria-label="Menu principal">' +
      '<div class="rail-topo"><a href="#' + esc(U.inicioDe(ctx)) + '" class="rail-marca" title="' + esc(C.produto) + '">' + marca(false) + '<span class="rail-mini" aria-hidden="true">' + mini + '</span>' + (C.tag ? '<span class="rail-tag">' + esc(C.tag) + '</span>' : '') + '</a>' +
      '<button type="button" class="btn-icone rail-recolher" data-acao="ui:barra" aria-label="' + (recolhida ? 'Abrir o menu' : 'Recolher o menu') + '" data-dica="' + (recolhida ? 'Abrir o menu' : 'Recolher o menu') + '">' + U.icone(recolhida ? 'expandir' : 'recolher', 18) + '</button></div>' +
      '<nav class="rail-nav">' + nav + '</nav>' +
      '<div class="rail-pe">' + (u ? '<div class="eu">' + U.avatar(u.nome, 34) + '<div class="eu-texto"><strong>' + esc(u.nome) + '</strong><small>' + esc(u.papel || '') + '</small></div>' +
        '<button type="button" class="btn-icone" data-acao="ui:sair" data-dica="Sair" aria-label="Sair">' + U.icone('sair', 17) + '</button></div>' : '') + '</div>' +
      '</aside>' +
      '<div class="principal">' +
      '<div class="topbar"><nav class="migalhas" aria-label="Você está em">' + mig.join('<span class="sep" aria-hidden="true">/</span>') + '</nav>' +
      '<div class="topbar-acoes">' + gatilhoSimulacao(e) + menuPrototipo(ctx) + sino(ctx) + '</div></div>' +
      cab +
      '<main class="conteudo' + (o.larga ? ' larga' : '') + '">' + (o.conteudo || '') + '</main>' +
      gavetaSimulacao(e) + '</div></div>';
  };

  // ---------- celular: app nativo (iOS e Android) ----------
  // App de celular: Proto.config({ celular: true }) põe o produto inteiro no quadro de celular (390 x 844).
  // As telas usam UI.appCelular(ctx, {...}) e a entrada usa UI.acessoCelular(ctx, {...}).
  // As regras de UX com evidência (tamanho do alvo, zona do polegar, abas, folhas, permissões) estão no MOBILE.md da skill.
  function dadosHtml(obj) {
    return Object.keys(obj || {}).map(function (k) { return ' data-' + k + '="' + esc(obj[k]) + '"'; }).join('');
  }
  // UI.online(ctx ou estado): false quando o protótipo tirou a internet do celular (C.rede)
  U.online = function (x) {
    var e = x && x.estado ? x.estado : (x || Proto.estado || {});
    return !lerLayout(e).semRede;
  };
  function sinais(online) {
    var barras = '<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">' + [0, 1, 2, 3].map(function (i) {
      return '<rect x="' + (i * 4.7) + '" y="' + (8 - i * 2.6) + '" width="3.3" height="' + (4 + i * 2.6) + '" rx="1" fill="currentColor" opacity="' + (online || i === 0 ? 1 : 0.28) + '"/>';
    }).join('') + '</svg>';
    var wifi = online ? '<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><path d="M8 11.4 5.5 8.7a3.6 3.6 0 0 1 5 0L8 11.4zM3.2 6.3a6.8 6.8 0 0 1 9.6 0l-1.3 1.4a4.9 4.9 0 0 0-7 0L3.2 6.3zM.9 3.9a10 10 0 0 1 14.2 0l-1.3 1.4a8.1 8.1 0 0 0-11.6 0L.9 3.9z" fill="currentColor"/></svg>' : '';
    var bateria = '<svg width="27" height="13" viewBox="0 0 27 13" aria-hidden="true"><rect x=".5" y=".5" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="16" height="9" rx="2" fill="currentColor"/><path d="M25 4.5v4a2 2 0 0 0 0-4z" fill="currentColor" opacity=".45"/></svg>';
    return '<span class="cel-status-icones" aria-hidden="true">' + barras + wifi + bateria + '</span>';
  }
  // Barra de status do aparelho (simulada no quadro) com as ferramentas do protótipo no recorte da câmera
  function barraStatus(ctx) {
    return '<div class="cel-status"><span class="cel-status-hora num" aria-hidden="true">' + esc(U.hora(U.agora())) + '</span>' +
      '<span class="cel-status-ilha">' + menuPrototipo(ctx, true) + '</span>' + sinais(U.online(ctx)) + '</div>';
  }
  // Notificação push simulada, no topo do aparelho. Chame UI.push(estado, { titulo, texto, link }) numa ação, numa rotina
  // do relógio ou num cenário (e registre o mesmo envio com Proto.bastidor('push', ...) no Servico).
  U.push = function (estado, o) { layout(estado).push = Object.assign({ em: U.agora() }, o || {}); };
  function bannerPush(ctx) {
    var p = lerLayout(ctx.estado).push;
    if (!p) return '';
    var icone = C.marcaMini ? '<img src="' + esc(C.marcaMini) + '" alt="" width="24" height="24">' : '<b>' + esc(String(C.produto).charAt(0)) + '</b>';
    return '<div class="cel-push" role="status"><button type="button" class="cel-push-abrir" data-acao="ui:push-abrir" data-link="' + esc(p.link || '') + '">' +
      '<span class="cel-push-icone">' + icone + '</span><span class="cel-push-texto"><small>' + esc(C.produto) + ' · agora</small><strong>' + esc(p.titulo || '') + '</strong>' +
      (p.texto ? '<span>' + esc(p.texto) + '</span>' : '') + '</span></button>' +
      '<button type="button" class="btn-icone cel-push-fechar" data-acao="ui:push-fechar" aria-label="Dispensar a notificação">' + U.icone('fechar', 16) + '</button></div>';
  }
  function avisoRede(ctx) {
    if (!C.rede || U.online(ctx)) return '';
    return '<div class="cel-sem-rede" role="status">' + U.icone('semWifi', 16) + '<span>Sem internet. ' + esc(C.textoSemRede || 'Mostrando o que está salvo no aparelho.') + '</span></div>';
  }

  // Casca de uma tela de app de celular.
  // o: { titulo, tituloGrande (título grande no topo do conteúdo, para as telas das abas), subtitulo (html),
  //      voltar (rota), voltarRotulo (nome da tela anterior), esquerda (html no lugar do voltar), acoes (html à direita),
  //      conteudo, rodape (html: a ação principal presa embaixo, na zona do polegar), abas: [{ rotulo, icone, href, ativo, n }] (até 5),
  //      marca (topo na cor da marca), semTopo (tela cheia: câmera, boas-vindas), escura (fundo escuro: câmera, foto) }
  U.appCelular = function (ctx, o) {
    var abas = o.abas || [];
    var classes = 'cel' + (o.semTopo ? ' cel-cheia' : '') + (o.escura ? ' cel-escura' : '') + (o.marca ? ' cel-marca-topo' : '') + (abas.length ? ' com-abas' : '') + (o.rodape ? ' com-rodape' : '');
    var esquerda = o.voltar ? '<a href="#' + esc(o.voltar) + '" class="cel-voltar" aria-label="Voltar' + (o.voltarRotulo ? ' para ' + esc(o.voltarRotulo) : '') + '">' + U.icone('voltar', 24) + (o.voltarRotulo ? '<span>' + esc(o.voltarRotulo) + '</span>' : '') + '</a>' : (o.esquerda || '');
    var titulo = o.tituloGrande ? '<span class="cel-titulo" aria-hidden="true">' + esc(o.titulo || '') + '</span>' : '<h1 class="cel-titulo">' + esc(o.titulo || '') + '</h1>';
    var topo = o.semTopo ? '' : '<header class="cel-topo' + (o.tituloGrande ? ' cel-topo-grande' : '') + '"><div class="cel-topo-lado">' + esquerda + '</div>' + titulo +
      '<div class="cel-topo-lado cel-topo-acoes">' + (o.acoes || '') + '</div></header>';
    var grande = o.tituloGrande ? '<div class="cel-titulo-grande"><h1>' + esc(o.titulo || '') + '</h1>' + (o.subtitulo ? '<p>' + o.subtitulo + '</p>' : '') + '</div>'
      : (o.subtitulo ? '<p class="cel-subtitulo">' + o.subtitulo + '</p>' : '');
    var nav = abas.length ? '<nav class="cel-nav" aria-label="Abas" style="grid-template-columns:repeat(' + abas.length + ',minmax(0,1fr))">' + abas.map(function (a) {
      return '<a href="#' + esc(a.href) + '"' + (a.ativo ? ' class="ativo" aria-current="page"' : '') + '>' + U.icone(a.icone || 'info', 24) + '<span>' + esc(a.rotulo) + '</span>' +
        (a.n ? '<b class="num" aria-label="' + a.n + ' novos">' + a.n + '</b>' : '') + '</a>';
    }).join('') + '</nav>' : '';
    return '<div class="' + classes + '">' + barraStatus(ctx) + bannerPush(ctx) + topo + avisoRede(ctx) +
      '<main class="cel-conteudo">' + grande + (o.conteudo || '') + '</main>' +
      (o.rodape ? '<div class="cel-rodape">' + o.rodape + '</div>' : '') + nav + gavetaSimulacao(ctx.estado) + '</div>';
  };

  // Entrada de um app de celular: a abertura do app no aparelho, com a marca, o login da spec (se houver) e os perfis de demonstração.
  // o: { titulo, subtitulo (html), conteudo, depois, imagem (src de uma ilustração) }
  U.acessoCelular = function (ctx, o) {
    var logo = C.logo ? '<img src="' + esc(C.logo) + '" alt="' + esc(C.produto) + '" class="cel-acesso-logo">' : '<p class="cel-acesso-logo marca-palavra">' + esc(C.produto) + '</p>';
    return '<div class="cel cel-acesso">' + barraStatus(ctx) + '<main class="cel-conteudo">' +
      (o.imagem ? '<img src="' + esc(o.imagem) + '" alt="" class="cel-acesso-imagem">' : '') + logo +
      (o.titulo ? '<h1 class="cel-acesso-titulo">' + esc(o.titulo) + '</h1>' : '') + (o.subtitulo ? '<p class="cel-acesso-sub">' + o.subtitulo + '</p>' : '') +
      (o.conteudo || '') + (o.depois || '') + '<p class="cel-acesso-rodape"><a href="#/_mapa">Protótipo navegável</a> · todos os dados são fictícios</p></main>' + gavetaSimulacao(ctx.estado) + '</div>';
  };

  // Folha que sobe de baixo (bottom sheet): o modal do celular, com a ação embaixo. Guarde UI.ui(ctx, parte).folha numa ação
  // e acrescente UI.folha({...}) no fim do conteúdo. o: { titulo, corpo, rodape, fechar, fecharDados, alta }
  U.folha = function (o) {
    var fechar = esc(o.fechar || 'ui:fechar'), d = dadosHtml(o.fecharDados);
    return '<div class="folha-fundo" role="dialog" aria-modal="true" aria-label="' + esc(o.titulo || 'Folha') + '">' +
      '<button type="button" class="folha-fora" data-acao="' + fechar + '"' + d + ' aria-label="Fechar" tabindex="-1"></button>' +
      '<div class="folha' + (o.alta ? ' folha-alta' : '') + '"><span class="folha-alca" aria-hidden="true"></span>' +
      (o.titulo ? '<header class="folha-cab"><h2>' + esc(o.titulo) + '</h2><button type="button" class="btn-icone" data-acao="' + fechar + '"' + d + ' aria-label="Fechar">' + U.icone('fechar', 20) + '</button></header>' : '') +
      '<div class="folha-corpo">' + (o.corpo || '') + '</div>' + (o.rodape ? '<footer class="folha-pe">' + o.rodape + '</footer>' : '') + '</div></div>';
  };
  // Folha de ações (action sheet), no lugar de confirm(). Para apagar, prefira apagar já e oferecer UI.toastDesfazer.
  // o: { titulo, mensagem, acoes: [{ rotulo, acao, dados, perigo }], cancelar, fechar, fecharDados }
  U.folhaAcoes = function (o) {
    var fechar = esc(o.fechar || 'ui:fechar'), d = dadosHtml(o.fecharDados);
    return '<div class="folha-fundo folha-fundo-acoes" role="dialog" aria-modal="true" aria-label="' + esc(o.titulo || 'Ações') + '">' +
      '<button type="button" class="folha-fora" data-acao="' + fechar + '"' + d + ' aria-label="Cancelar" tabindex="-1"></button>' +
      '<div class="folha-acoes"><div class="folha-acoes-grupo">' +
      (o.titulo || o.mensagem ? '<header>' + (o.titulo ? '<strong>' + esc(o.titulo) + '</strong>' : '') + (o.mensagem ? '<p>' + esc(o.mensagem) + '</p>' : '') + '</header>' : '') +
      (o.acoes || []).map(function (a) { return '<button type="button" class="folha-acao' + (a.perigo ? ' perigo' : '') + '" data-acao="' + esc(a.acao) + '"' + dadosHtml(a.dados) + '>' + esc(a.rotulo) + '</button>'; }).join('') +
      '</div><button type="button" class="folha-acao folha-cancelar" data-acao="' + fechar + '"' + d + '>' + esc(o.cancelar || 'Cancelar') + '</button></div></div>';
  };
  // Janela do sistema operacional, simulada: pedido de permissão (câmera, notificações, localização), compra na loja.
  // Antes dela, mostre uma explicação do próprio app dizendo por que pede (MOBILE.md). o: { titulo, texto, botoes: [{ rotulo, acao, dados, destaque }] }
  U.dialogoSistema = function (o) {
    var b = o.botoes || [];
    return '<div class="folha-fundo sis-fundo" role="alertdialog" aria-modal="true" aria-label="' + esc(o.titulo) + '"><div class="sis-dialogo">' +
      '<div class="sis-texto"><strong>' + esc(o.titulo) + '</strong>' + (o.texto ? '<p>' + esc(o.texto) + '</p>' : '') + '</div>' +
      '<div class="sis-botoes' + (b.length > 2 ? ' empilhados' : '') + '">' + b.map(function (x) {
        return '<button type="button"' + (x.destaque ? ' class="destaque"' : '') + ' data-acao="' + esc(x.acao) + '"' + dadosHtml(x.dados) + '>' + esc(x.rotulo) + '</button>';
      }).join('') + '</div></div><p class="sis-selo">Janela do sistema, simulada</p></div>';
  };
  // Visor da câmera, simulado. Use numa tela { semTopo: true, escura: true }; a leitura simulada vai num bloco proto-controles.
  // o: { modo: 'codigo' | 'rotulo' | 'livre', dica (o que fazer agora), lido (moldura verde com check: a leitura deu certo),
  //      fechar (rota), disparo: { rotulo, acao, dados }, extra (html: "Digitar código", "Buscar pelo nome", lanterna) }
  U.camera = function (o) {
    var modo = o.modo || 'codigo';
    return '<div class="camera camera-' + esc(modo) + (o.lido ? ' camera-lida' : '') + '">' +
      (o.fechar ? '<a href="#' + esc(o.fechar) + '" class="camera-fechar" aria-label="Fechar a câmera">' + U.icone('fechar', 22) + '</a>' : '') +
      '<div class="camera-visor" aria-hidden="true"><span class="camera-guia"><i></i><i></i><i></i><i></i>' + (o.lido ? U.icone('check', 44, 'camera-check') : '') + '</span></div>' +
      (o.dica ? '<p class="camera-dica" role="status">' + esc(o.dica) + '</p>' : '') + (o.extra || '') +
      (o.disparo ? '<button type="button" class="camera-disparo" data-acao="' + esc(o.disparo.acao) + '"' + dadosHtml(o.disparo.dados) + ' aria-label="' + esc(o.disparo.rotulo || 'Tirar a foto') + '"><i></i></button>' : '') + '</div>';
  };
  // Controle segmentado: 2 a 4 visões da mesma tela. itens: [{ rotulo, href | acao, dados, ativo }]
  U.segmentado = function (itens) {
    return '<div class="segmentado" role="tablist" style="grid-template-columns:repeat(' + itens.length + ',minmax(0,1fr))">' + itens.map(function (i) {
      var at = ' role="tab" aria-selected="' + (i.ativo ? 'true' : 'false') + '" class="seg' + (i.ativo ? ' ativo' : '') + '"';
      return i.href ? '<a href="#' + esc(i.href) + '"' + at + '>' + esc(i.rotulo) + '</a>' : '<button type="button" data-acao="' + esc(i.acao) + '"' + dadosHtml(i.dados) + at + '>' + esc(i.rotulo) + '</button>';
    }).join('') + '</div>';
  };
  // Lista do celular: a linha inteira é o alvo do toque (no mínimo 56px). titulo: nome do grupo, opcional.
  // linhas: [{ titulo, texto, href | acao, dados, esquerda (html), direita (html), perigo }]
  U.listaCel = function (linhas, titulo) {
    return (titulo ? '<h2 class="cel-lista-titulo">' + esc(titulo) + '</h2>' : '') + '<ul class="cel-lista">' + linhas.map(function (l) {
      var dentro = (l.esquerda ? '<span class="cel-lista-esq">' + l.esquerda + '</span>' : '') +
        '<span class="cel-lista-meio"><strong>' + esc(l.titulo) + '</strong>' + (l.texto ? '<small>' + esc(l.texto) + '</small>' : '') + '</span>' +
        (l.direita ? '<span class="cel-lista-dir">' + l.direita + '</span>' : '') + (l.href ? U.icone('avancar', 18, 'cel-lista-seta') : '');
      var cls = 'cel-lista-linha' + (l.perigo ? ' perigo' : '');
      if (l.href) return '<li><a href="#' + esc(l.href) + '" class="' + cls + '">' + dentro + '</a></li>';
      if (l.acao) return '<li><button type="button" class="' + cls + '" data-acao="' + esc(l.acao) + '"' + dadosHtml(l.dados) + '>' + dentro + '</button></li>';
      return '<li><div class="' + cls + '">' + dentro + '</div></li>';
    }).join('') + '</ul>';
  };
  // Quantidade com botões de 44px. Os botões chamam a ação com data-delta="-1" ou "1"; a tela guarda o valor no estado.
  // o: { valor, min, max, acao, dados, rotulo }
  U.quantidade = function (o) {
    var v = Number(o.valor) || 0, min = o.min != null ? o.min : 0, max = o.max != null ? o.max : 99, d = dadosHtml(o.dados);
    return '<div class="quantidade" role="group" aria-label="' + esc(o.rotulo || 'Quantidade') + '">' +
      '<button type="button" class="btn-icone" data-acao="' + esc(o.acao) + '" data-delta="-1"' + d + (v <= min ? ' disabled' : '') + ' aria-label="Menos um">' + U.icone('menos', 20) + '</button>' +
      '<output class="num" aria-live="polite">' + v + '</output>' +
      '<button type="button" class="btn-icone" data-acao="' + esc(o.acao) + '" data-delta="1"' + d + (v >= max ? ' disabled' : '') + ' aria-label="Mais um">' + U.icone('mais', 20) + '</button></div>';
  };
  // Esqueleto de carregamento, no formato do que vai aparecer: para esperas de 1 a 10 segundos (acima disso, progresso com texto).
  U.esqueleto = function (linhas) {
    var n = linhas || 3, h = '';
    for (var i = 0; i < n; i++) h += '<div class="esq-linha"><span class="esq esq-bola"></span><span class="esq-txt"><span class="esq" style="width:' + (72 - (i % 3) * 12) + '%"></span><span class="esq" style="width:' + (46 - (i % 2) * 12) + '%"></span></span></div>';
    return '<div class="esqueleto" aria-busy="true" aria-label="Carregando">' + h + '</div>';
  };
  // Progresso de um fluxo em etapas (cadastro, boas-vindas): a barra e "Passo 2 de 4".
  U.passos = function (atual, total) {
    return '<div class="passos" role="progressbar" aria-valuemin="1" aria-valuemax="' + total + '" aria-valuenow="' + atual + '" aria-label="Passo ' + atual + ' de ' + total + '"><span style="width:' + Math.round(atual / total * 100) + '%"></span></div>' +
      '<p class="passos-texto">Passo ' + atual + ' de ' + total + '</p>';
  };
  // Aviso com "Desfazer": melhor que uma confirmação antes de remover algo que se recupera (MOBILE.md).
  U.toastDesfazer = function (texto, acao, dados) {
    Proto.toast(esc(texto) + ' <button type="button" class="toast-desfazer" data-acao="' + esc(acao) + '"' + dadosHtml(dados) + '>Desfazer</button>', 'ok', 10000);
  };

  // ---------- entrada (sem sessão) ----------
  // Página dividida: painel da marca à esquerda, painel de vidro à direita.
  // o: { titulo, subtitulo, conteudo, depois, lado (html no painel da marca) }
  U.acessoPagina = function (o) {
    var estado = Proto.estado || {};
    return '<div class="acesso-pagina">' +
      '<section class="acesso-marca" aria-hidden="true">' + marca(true) +
      '<div class="acesso-marca-meio">' + (o.lado || '<svg class="acesso-geo" viewBox="0 0 400 300" fill="none"><circle cx="150" cy="150" r="96" stroke="currentColor" stroke-width="20" opacity=".35"/><circle cx="250" cy="150" r="96" stroke="currentColor" stroke-width="20"/></svg>') + '</div>' +
      (C.frase ? '<p class="acesso-marca-frase">' + C.frase + '</p>' : '') +
      '</section>' +
      '<section class="acesso-lado"><div class="acesso-cartao">' +
      (C.logo ? '<img src="' + esc(C.logo) + '" alt="' + esc(C.produto) + '" class="acesso-logo">' : '<p class="acesso-logo marca-palavra">' + esc(C.produto) + '</p>') +
      (o.titulo ? '<h1>' + esc(o.titulo) + '</h1>' : '') + (o.subtitulo ? '<p class="sub">' + o.subtitulo + '</p>' : '') + (o.conteudo || '') + '</div>' +
      (o.depois || '') + '<p class="acesso-rodape"><a href="#/_mapa">Protótipo navegável</a> · todos os dados são fictícios' + gatilhoSimulacao(estado) + '</p></section>' +
      gavetaSimulacao(estado) + '</div>';
  };
  // Cartões "Entrar como": um por persona (menos as de C.semPerfil). Clicar abre o início da persona.
  U.perfisDemo = function (titulo, texto) {
    var lista = personas().filter(function (p) { return C.semPerfil.indexOf(p.id) < 0; });
    return '<section class="perfis-demo"><h2>' + esc(titulo || 'Acesso de demonstração') + '</h2><p>' + esc(texto || 'Entre com um perfil para ver o produto pelos olhos de cada pessoa.') + '</p><div class="perfis">' +
      lista.map(function (p) {
        var x = C.perfis[p.id] || {};
        var nome = x.nome || p.nome;
        return '<button type="button" class="perfil" data-acao="ui:entrar-como" data-inicio="' + esc(p.inicio) + '">' + U.avatar(nome, 34) +
          '<span><strong>' + esc(nome) + '</strong>' + (x.papel ? '<em>' + esc(x.papel) + '</em>' : '') + (x.descricao ? '<small>' + esc(x.descricao) + '</small>' : '') + '</span></button>';
      }).join('') + '</div></section>';
  };

  U.naoEncontrado = function (ctx, texto) {
    return U.app(ctx, { titulo: 'Não encontrado', conteudo: U.vazio('Não encontramos o que você procurou', texto || 'O endereço pode estar errado, ou isto não está ao seu alcance.', '<a class="btn" href="#' + esc(U.inicioDe(ctx)) + '">Voltar ao início</a>') });
  };
  U.semPermissao = function (ctx, texto) {
    return U.app(ctx, { titulo: 'Sem permissão', conteudo: U.vazio('Seu Papel não permite abrir esta tela', texto || 'Peça ao responsável para revisar as suas permissões.') });
  };

  // ---------- ações comuns ----------
  Proto.acao('ui:barra', function (ctx) { var l = layout(ctx.estado); l.barraRecolhida = !l.barraRecolhida; });
  Proto.acao('ui:sino', function (ctx) { var l = layout(ctx.estado), p = U.prefixo(ctx) || 'geral'; l.sino = l.sino === p ? '' : p; l.proto = ''; });
  Proto.acao('ui:ler-notificacoes', function (ctx) { if (C.lerTodas) C.lerTodas(ctx); });
  Proto.acao('ui:abrir-notificacao', function (ctx) {
    layout(ctx.estado).sino = '';
    if (C.abrirNotificacao) C.abrirNotificacao(ctx, ctx.dados.id);
    if (ctx.dados.link && Proto._existe(ctx.dados.link)) Proto.ir(ctx.dados.link);
  });
  // Fecha um modal guardado em UI.ui(ctx, parte): data-parte="pedido" data-chave="modal"
  Proto.acao('ui:fechar', function (ctx) {
    var parte = ctx.dados.parte, chave = ctx.dados.chave || 'modal';
    if (parte) { var u = U.ui(ctx, parte); u[chave] = null; u.erro = null; u.erros = null; }
  });
  Proto.acao('ui:sair', function (ctx) { var l = layout(ctx.estado); l.sino = ''; l.proto = ''; Proto.ir(C.sair); });
  Proto.acao('ui:entrar-como', function (ctx) { Proto.ir(ctx.dados.inicio); });
  Proto.acao('ui:sem-acesso', function (ctx) { Proto.toast('<b>' + esc(ctx.dados.rotulo || '') + '</b> · ' + esc(ctx.dados.motivo || 'Sem acesso.'), 'info'); });
  Proto.acao('ui:simulacao', function (ctx) { var l = layout(ctx.estado); l.simAberta = !l.simAberta; l.proto = ''; });
  Proto.acao('ui:proto-menu', function (ctx) { var l = layout(ctx.estado), p = U.prefixo(ctx) || 'geral'; l.proto = l.proto === p ? '' : p; l.sino = ''; });
  Proto.acao('ui:proto-persona', function (ctx) { layout(ctx.estado).proto = ''; Proto.ir(ctx.dados.inicio); });
  Proto.acao('ui:proto-relogio', function (ctx) {
    Proto.avancarRelogio(Number(ctx.dados.min) || 60);
    Proto.toast('Relógio: <b>' + esc(U.dataHoraCompleta(U.agora())) + '</b>', 'info');
  });
  Proto.acao('ui:proto-reiniciar', function (ctx) {
    var volta = ctx.caminho;
    Proto._reiniciar('');
    Proto.toast('Dados reiniciados.', 'info');
    Proto.ir(volta);
  });
  // celular: tirar e devolver a internet, abrir e dispensar a notificação push simulada
  Proto.acao('ui:rede', function (ctx) {
    var l = layout(ctx.estado);
    l.semRede = !l.semRede;
    l.proto = '';
    if (C.aoMudarRede) C.aoMudarRede(ctx, !l.semRede);
    Proto.toast(l.semRede ? 'O celular ficou sem internet.' : 'A internet voltou.', 'info');
  });
  Proto.acao('ui:push-abrir', function (ctx) {
    layout(ctx.estado).push = null;
    if (ctx.dados.link && Proto._existe(ctx.dados.link)) Proto.ir(ctx.dados.link);
  });
  Proto.acao('ui:push-fechar', function (ctx) { layout(ctx.estado).push = null; });

  // ---------- comportamentos fora do render ----------
  // Depois de cada desenho: leva os .proto-controles para a gaveta, mostra o botão "Simulação" com a contagem
  // e rola o menu até o item ativo.
  (function observarTela() {
    var app = typeof document !== 'undefined' && document.getElementById('app');
    if (!app || typeof MutationObserver === 'undefined') return;
    var jaVistos = {};
    function arrumar() {
      var corpo = app.querySelector('.sim-gaveta-corpo');
      if (corpo) {
        Array.prototype.slice.call(app.querySelectorAll('.proto-controles')).forEach(function (b) { if (!b.closest('.sim-gaveta')) corpo.appendChild(b); });
        var n = corpo.querySelectorAll('.proto-controles').length;
        corpo.closest('.sim-gaveta').classList.toggle('vazia', !n);
        Array.prototype.slice.call(app.querySelectorAll('.sim-gatilho')).forEach(function (b) { b.classList.toggle('vazio', !n); b.setAttribute('data-n', n); });
      }
      // folha e push só animam quando aparecem: o redesenho troca o HTML inteiro e a animação tocaria de novo a cada toque dentro deles
      var agora = {};
      Array.prototype.slice.call(app.querySelectorAll('.folha-fundo, .cel-push')).forEach(function (el) {
        var k = el.className.split(' ')[0] + '|' + (el.getAttribute('aria-label') || el.textContent.slice(0, 60));
        agora[k] = true;
        if (jaVistos[k]) el.classList.add('ja-entrou');
      });
      jaVistos = agora;
      // folha, folha de ações ou janela do sistema aberta: o foco entra nela (leitor de tela e teclado)
      var dialogo = app.querySelector('.folha-fundo[aria-modal="true"]');
      if (dialogo && !dialogo.contains(document.activeElement)) {
        var alvoFoco = dialogo.querySelector('.folha button:not(.folha-fora), .folha-acoes button, .sis-botoes button');
        if (alvoFoco) try { alvoFoco.focus({ preventScroll: true }); } catch (e) { /* navegador antigo */ }
      }
      var nav = app.querySelector('.rail-nav'), at = nav && nav.querySelector('.nav-item.ativo');
      if (nav && at && nav.scrollWidth > nav.clientWidth + 4) nav.scrollLeft = Math.max(0, at.offsetLeft - 16);
      if (nav && at && nav.scrollHeight > nav.clientHeight + 4) {
        var topo = at.offsetTop - nav.offsetTop;
        if (topo + at.offsetHeight > nav.clientHeight - 12) nav.scrollTop = Math.max(0, topo - nav.clientHeight / 2);
      }
    }
    new MutationObserver(arrumar).observe(app, { childList: true });
  })();
  // No menu recolhido, o nome de cada item aparece numa dica ao lado, fora da caixa de rolagem
  (function dicaFlutuante() {
    if (typeof document === 'undefined') return;
    var dica = null;
    function esconder() { if (dica) dica.classList.remove('visivel'); }
    document.addEventListener('mouseover', function (ev) {
      var alvo = ev.target.closest && ev.target.closest('.shell.recolhida .rail [data-dica]');
      if (!alvo) { esconder(); return; }
      if (!dica) { dica = document.createElement('div'); dica.className = 'dica-flutuante'; document.body.appendChild(dica); }
      var r = alvo.getBoundingClientRect();
      dica.textContent = alvo.getAttribute('data-dica');
      dica.style.top = Math.round(r.top + r.height / 2) + 'px';
      dica.style.left = Math.round(r.right + 14) + 'px';
      dica.classList.add('visivel');
    });
    document.addEventListener('click', esconder, true);
  })();

  return U;
})();

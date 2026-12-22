// Servidor do modelo (apps-script/Code.gs) rodando no navegador, só na demonstração. Gerado por fonte/demo/montar_site.py.
/**
 * Studio Freguesia — API de agendamento
 * ------------------------------------------------------------------
 * Este script fica DENTRO da Planilha "Config do Consultório" (Extensões > Apps Script).
 * Arquivos do projeto: Code (este), Setup e MotorAgenda (cópia de site/js/motor-agenda.js).
 *
 * Primeira vez: rode a função `configurarPlanilha` (▶ Executar) e autorize.
 * Depois: Implantar > Nova implantação > App da Web
 *         (Executar como: Eu | Quem pode acessar: Qualquer pessoa).
 * Copie a URL /exec e cole em site/js/config.js (API_URL).
 */

const TZ = 'America/Sao_Paulo'; // fuso do negócio
const ABAS = {
  servicos: 'Serviços',
  profissionais: 'Profissionais',
  escala: 'Escala',
  horarios: 'Horários',
  config: 'Configurações',
  agendamentos: 'Agendamentos',
  leiame: 'LEIA-ME',
};
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const CATEGORIAS = ['Avaliação', 'Prevenção', 'Tratamentos', 'Outros'];
const CACHE_KEY = 'config_v3';
// Colunas da aba Agendamentos (base 0)
const AG = {
  criado: 0, data: 1, hora: 2, cliente: 3, prof: 4, fone: 5, email: 6, servicos: 7, valor: 8, obs: 9, status: 10, token: 11, eventos: 12,
  pagamento: 13, forma: 14, valorPago: 15, origem: 16, roteiro: 17,
};
const ATIVOS = ['Confirmado', 'Em atendimento'];

/* =================================================================
 * ENTRADA HTTP
 * ================================================================= */

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    const prefs = p.prefs ? JSON.parse(p.prefs) : {};
    switch (p.action) {
      case 'config':
        return json_({ ok: true, data: publicConfig_() });
      case 'days':
        return json_({ ok: true, data: availableDays_(splitList_(p.servicos), prefs, p.excluir) });
      case 'slots':
        return json_({ ok: true, data: availableSlots_(p.date, splitList_(p.servicos), prefs, p.excluir) });
      case 'booking':
        return json_({ ok: true, data: bookingByToken_(p.token) });
      case 'atualizar': // o painel chama depois de mudar preços ou equipe (só limpa o cache)
        CacheService.getScriptCache().remove(CACHE_KEY);
        return json_({ ok: true, data: 'ok' });
      default:
        return json_({ ok: true, data: 'API do Studio Freguesia funcionando.' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function doPost(e) {
  let body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'Requisição inválida.' });
  }
  try {
    switch (body.action) {
      case 'book':
        return json_({ ok: true, data: book_(body) });
      case 'reschedule':
        return json_({ ok: true, data: reschedule_(body) });
      case 'cancel':
        return json_({ ok: true, data: cancel_(body.token) });
      default:
        return json_({ ok: false, error: 'Ação desconhecida.' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err), code: err.code || null });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* =================================================================
 * LEITURA DA PLANILHA
 * ================================================================= */

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function rows_(nomeAba) {
  const sh = ss_().getSheetByName(nomeAba);
  if (!sh || sh.getLastRow() < 2) return { values: [], display: [] };
  const range = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn());
  return { values: range.getValues(), display: range.getDisplayValues() };
}

/** Lê tudo da planilha e devolve um objeto de configuração (com cache). */
function loadConfig_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(CACHE_KEY);
  if (hit) return JSON.parse(hit);

  const cfg = {};
  rows_(ABAS.config).values.forEach(function (r) {
    if (r[0]) cfg[String(r[0]).trim()] = r[1];
  });

  const servicos = [];
  rows_(ABAS.servicos).values.forEach(function (r) {
    const [ativo, categoria, nome, descricao, duracao, preco, aPartirDe] = r;
    if (ativo !== true || !nome) return;
    servicos.push({
      id: slug_(nome),
      categoria: String(categoria || 'Outros'),
      nome: String(nome).trim(),
      descricao: String(descricao || ''),
      duracao: Number(duracao) || 30,
      preco: preco === '' ? null : Number(preco),
      aPartirDe: aPartirDe === true,
    });
  });

  // Ordem das categorias escolhida no painel (Preços > Categorias): o site mostra as abas nessa ordem
  const ordem = String(cfg.categorias || '').split(',').map(function (s) { return s.trim(); }).filter(String);
  if (ordem.length) {
    const pos = function (c) { const i = ordem.indexOf(c); return i < 0 ? ordem.length : i; };
    servicos.forEach(function (s, i) { s._i = i; });
    servicos.sort(function (x, y) { return pos(x.categoria) - pos(y.categoria) || x._i - y._i; });
    servicos.forEach(function (s) { delete s._i; });
  }

  const profissionais = [];
  rows_(ABAS.profissionais).values.forEach(function (r) {
    const [ativo, nome, categorias, agendaId, foto] = r;
    if (ativo !== true || !nome || !agendaId) return;
    const cats = String(categorias || 'Todas').split(',').map(function (s) { return s.trim(); }).filter(String);
    profissionais.push({
      id: slug_(nome),
      nome: String(nome).trim(),
      categorias: cats.some(function (c) { return /^todas?$/i.test(c); }) ? ['*'] : cats,
      agendaId: String(agendaId).trim(),
      foto: String(foto || ''),
    });
  });

  // Escala: [Ativo, Profissional, Dia, Início, Fim, Válido de, Válido até]
  const escala = [];
  const esc = rows_(ABAS.escala);
  esc.values.forEach(function (r, i) {
    const d = esc.display[i];
    if (r[0] !== true || !r[1]) return;
    escala.push({
      prof: slug_(r[1]),
      dia: DIAS.indexOf(String(r[2]).trim()),
      ini: d[3],
      fim: d[4],
      de: r[5] instanceof Date ? fmt_(r[5], 'yyyy-MM-dd') : '',
      ate: r[6] instanceof Date ? fmt_(r[6], 'yyyy-MM-dd') : '',
    });
  });

  const horarios = {};
  const h = rows_(ABAS.horarios);
  h.values.forEach(function (r, i) {
    const d = h.display[i];
    const idx = DIAS.indexOf(String(r[0]).trim());
    if (idx < 0) return;
    horarios[idx] = r[1] === true ? { abre: d[2], fecha: d[3], pausaIni: d[4], pausaFim: d[5] } : null;
  });

  const out = {
    cfg: {
      nome: cfg.nome_do_salao || 'Studio Freguesia',
      whatsapp: onlyDigits_(cfg.whatsapp),
      endereco: String(cfg.endereco || ''),
      instagram: String(cfg.instagram || ''),
      linkAvaliacao: String(cfg.link_avaliacao_google || ''),
      linkMapa: String(cfg.link_google_maps || ''),
      siteUrl: String(cfg.endereco_do_site || '').replace(/\/+$/, ''),
      emailAvisos: String(cfg.email_para_avisos || ''),
      antecedenciaHoras: Number(cfg.antecedencia_minima_horas) || 2,
      diasAFrente: Number(cfg.dias_para_frente) || 90,
      passoMin: Number(cfg.intervalo_entre_horarios_min) || 30,
      limitePorCliente: Number(cfg.agendamentos_futuros_por_cliente) || 3,
      prazoAlteracaoHoras: cfg.prazo_cancelamento_horas === '' || cfg.prazo_cancelamento_horas === undefined ? 5 : Number(cfg.prazo_cancelamento_horas),
    },
    servicos: servicos,
    profissionais: profissionais,
    escala: escala,
    horarios: horarios,
  };
  cache.put(CACHE_KEY, JSON.stringify(out), 600);
  return out;
}

/** Versão sem dados internos (IDs de agenda, e-mail e escala ficam escondidos). */
function publicConfig_() {
  const c = loadConfig_();
  const cfg = Object.assign({}, c.cfg);
  delete cfg.emailAvisos;
  return {
    cfg: cfg,
    servicos: c.servicos,
    profissionais: c.profissionais.map(function (p) {
      return { id: p.id, nome: p.nome, categorias: p.categorias, foto: p.foto };
    }),
    horarios: c.horarios,
  };
}

/** Qualquer edição na planilha limpa o cache: o site reflete na hora. */
function onEdit() {
  CacheService.getScriptCache().remove(CACHE_KEY);
}

/* =================================================================
 * HORÁRIOS LIVRES (a regra fica em MotorAgenda)
 * ================================================================= */

function pickServicos_(c, ids) {
  const lista = ids.map(function (id) {
    return c.servicos.filter(function (s) { return s.id === id; })[0];
  }).filter(Boolean);
  if (!lista.length) throw new Error('Escolha pelo menos um serviço.');
  return lista;
}

function toDate_(dateStr, hhmm) {
  return Utilities.parseDate(dateStr + ' ' + hhmm, TZ, 'yyyy-MM-dd HH:mm');
}

function fmt_(d, pattern) {
  return Utilities.formatDate(d, TZ, pattern);
}

function weekday_(dateStr) {
  return Number(fmt_(Utilities.parseDate(dateStr, TZ, 'yyyy-MM-dd'), 'u')) % 7; // 'u': 1=seg ... 7=dom
}

/** Escalas válidas numa data: { profId: [[ini, fim]] } — só para quem tem escala cadastrada. */
function escalasDoDia_(c, dateStr) {
  const wd = weekday_(dateStr);
  const out = {};
  c.escala.forEach(function (e) {
    if (!out[e.prof]) out[e.prof] = []; // tem escala: começa sem horário e só ganha o que valer hoje
    if (e.dia !== wd) return;
    if (e.de && dateStr < e.de) return;
    if (e.ate && dateStr > e.ate) return;
    const ini = MotorAgenda.toMin(e.ini), fim = MotorAgenda.toMin(e.fim);
    if (ini !== null && fim !== null && fim > ini) out[e.prof].push([ini, fim]);
  });
  return out;
}

/**
 * Busca os eventos de todas as profissionais num período e devolve, por dia, os minutos ocupados.
 * `ignorar` = IDs de eventos que não contam (os da própria cliente, quando ela está reagendando).
 */
function ocupadosPorDia_(c, datas, ignorar) {
  const inicio = Utilities.parseDate(datas[0], TZ, 'yyyy-MM-dd');
  const fim = new Date(Utilities.parseDate(datas[datas.length - 1], TZ, 'yyyy-MM-dd').getTime() + 86400000);
  const porDia = {};
  datas.forEach(function (d) { porDia[d] = {}; });
  c.profissionais.forEach(function (p) {
    const cal = CalendarApp.getCalendarById(p.agendaId);
    if (!cal) throw new Error('Agenda da profissional ' + p.nome + ' não encontrada.');
    const evs = cal.getEvents(inicio, fim)
      .filter(function (ev) { return !ignorar || !ignorar[ev.getId()]; })
      .map(function (ev) { return [ev.getStartTime().getTime(), ev.getEndTime().getTime()]; });
    datas.forEach(function (dStr) {
      const ini = Utilities.parseDate(dStr, TZ, 'yyyy-MM-dd').getTime();
      porDia[dStr][p.id] = evs
        .filter(function (o) { return o[0] < ini + 86400000 && o[1] > ini; })
        .map(function (o) { return [Math.round((o[0] - ini) / 60000), Math.round((o[1] - ini) / 60000)]; });
    });
  });
  return porDia;
}

function planejar_(c, dateStr, servicos, prefs, ocupados) {
  const diaIni = Utilities.parseDate(dateStr, TZ, 'yyyy-MM-dd').getTime();
  const minimoMs = Date.now() + c.cfg.antecedenciaHoras * 3600000;
  return MotorAgenda.planejarDia({
    servicos: servicos,
    prefs: prefs || {},
    profissionais: c.profissionais,
    horarioSalao: c.horarios[weekday_(dateStr)],
    escalas: escalasDoDia_(c, dateStr),
    ocupados: ocupados,
    passo: c.cfg.passoMin,
    minimo: Math.ceil((minimoMs - diaIni) / 60000),
  });
}

function datasAFrente_(c) {
  const hoje = Utilities.parseDate(fmt_(new Date(), 'yyyy-MM-dd'), TZ, 'yyyy-MM-dd');
  const datas = [];
  for (let i = 0; i <= c.cfg.diasAFrente; i++) {
    datas.push(fmt_(new Date(hoje.getTime() + i * 86400000 + 12 * 3600000), 'yyyy-MM-dd'));
  }
  return datas;
}

/** IDs dos eventos de um agendamento (para ignorar ao reagendar). */
function idsEventos_(texto) {
  const ids = {};
  String(texto || '').split('|').forEach(function (par) {
    const id = par.split('::')[1];
    if (id) ids[id] = true;
  });
  return ids;
}

function ignorarDoToken_(token) {
  if (!token) return null;
  return idsEventos_(findRowByToken_(token).r[AG.eventos]);
}

/** IDs dos eventos que são atendimentos de clientes (os outros eventos da agenda são bloqueios, folgas, compromissos). */
function idsAtendimentos_() {
  const ids = {};
  rows_(ABAS.agendamentos).values.forEach(function (r) { Object.assign(ids, idsEventos_(r[AG.eventos])); });
  return ids;
}

/**
 * Horários livres do dia. Na marcação nova vêm também os "cheios": horários de trabalho em que já tem
 * cliente marcada. O site mostra esses também, mas manda a cliente pedir pelo WhatsApp (o salão decide
 * se dá para atender junto). Bloqueios, folgas e férias continuam fechando o horário.
 */
function availableSlots_(dateStr, servicoIds, prefs, excluirToken) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) throw new Error('Data inválida.');
  const c = loadConfig_();
  const servicos = pickServicos_(c, servicoIds);
  const ocupados = ocupadosPorDia_(c, [dateStr], ignorarDoToken_(excluirToken))[dateStr];
  const planos = planejar_(c, dateStr, servicos, prefs, ocupados);
  let cheios = [];
  if (!excluirToken) {
    const soBloqueios = ocupadosPorDia_(c, [dateStr], idsAtendimentos_())[dateStr];
    cheios = Object.keys(planejar_(c, dateStr, servicos, prefs, soBloqueios)).filter(function (h) { return !planos[h]; }).sort();
  }
  return { date: dateStr, horarios: Object.keys(planos).sort(), planos: planos, cheios: cheios };
}

/** Próximos dias com horário para o calendário (na marcação nova, conta também os "cheios", que vão pelo WhatsApp). */
function availableDays_(servicoIds, prefs, excluirToken) {
  const c = loadConfig_();
  const servicos = pickServicos_(c, servicoIds);
  const datas = datasAFrente_(c);
  // Marcação nova: só bloqueios, folgas e férias fecham o dia. Troca de horário: tudo conta, como antes.
  const ocup = ocupadosPorDia_(c, datas, excluirToken ? ignorarDoToken_(excluirToken) : idsAtendimentos_());
  const dias = datas.filter(function (d) {
    return Object.keys(planejar_(c, d, servicos, prefs, ocup[d])).length > 0;
  });
  return { dias: dias };
}

/* =================================================================
 * AGENDAR / ALTERAR / CANCELAR
 * ================================================================= */

function slotTomado_() {
  const err = new Error('Esse horário acabou de ser reservado por outra pessoa. Escolha outro horário, por favor.');
  err.code = 'SLOT_TAKEN';
  return err;
}

/** Cria os eventos na agenda de cada profissional (serviços seguidos da mesma pessoa viram um evento só). */
function criarEventos_(c, dados, plano, dateStr, token) {
  const blocos = [];
  plano.forEach(function (p) {
    const ult = blocos[blocos.length - 1];
    if (ult && ult.profId === p.profId && ult.fim === p.ini) {
      ult.fim = p.fim;
      ult.servicos.push(p.servico);
    } else {
      blocos.push({ profId: p.profId, prof: p.prof, ini: p.ini, fim: p.fim, servicos: [p.servico] });
    }
  });
  const roteiro = plano.map(function (p) { return p.ini + '–' + p.fim + '  ' + p.servico + ' (com ' + p.prof + ')'; }).join('\n');
  const descricao = [
    '📱 WhatsApp: ' + formatFone_(dados.fone) + '  →  https://wa.me/' + waNumber_(dados.fone),
    dados.email ? '✉️ E-mail: ' + dados.email : null,
    '💰 Valor estimado: ' + (dados.aPartirDe ? 'a partir de ' : '') + brl_(dados.total),
    dados.obs ? '📝 Observação: ' + dados.obs : null,
    '',
    '🗓️ Roteiro completo da cliente:',
    roteiro,
    '',
    'Agendado pelo site. Para cancelar, é só apagar este evento.',
    'Código: ' + token,
  ].filter(function (l) { return l !== null; }).join('\n');

  const eventos = [];
  blocos.forEach(function (bl) {
    const prof = c.profissionais.filter(function (p) { return p.id === bl.profId; })[0];
    const cal = CalendarApp.getCalendarById(prof.agendaId);
    const ev = cal.createEvent(dados.nome + ' • ' + bl.servicos.join(' + '), toDate_(dateStr, bl.ini), toDate_(dateStr, bl.fim), { description: descricao });
    ev.addPopupReminder(60);
    eventos.push(prof.agendaId + '::' + ev.getId());
  });
  const profsNomes = blocos.map(function (bl) { return bl.prof; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ');
  return { eventos: eventos.join('|'), profsNomes: profsNomes };
}

function book_(b) {
  if (b.site) throw new Error('Não foi possível concluir.'); // campo-armadilha anti-robô
  const nome = texto_(b.nome).slice(0, 80);
  const fone = onlyDigits_(b.whatsapp);
  const email = texto_(b.email).slice(0, 120);
  const obs = texto_(b.obs).slice(0, 300);
  if (nome.length < 2) throw new Error('Informe seu nome.');
  if (fone.length < 10 || fone.length > 13) throw new Error('Informe um WhatsApp válido com DDD.');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || !/^\d{2}:\d{2}$/.test(b.hora || '')) throw new Error('Data ou horário inválido.');

  const c = loadConfig_();
  const servicos = pickServicos_(c, b.servicos || []);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // Limite de agendamentos futuros por telefone (evita abuso).
    const futuros = rows_(ABAS.agendamentos).values.filter(function (r) {
      return onlyDigits_(r[AG.fone]) === fone && ATIVOS.indexOf(r[AG.status]) >= 0 && new Date(r[AG.data]) >= new Date();
    }).length;
    if (futuros >= c.cfg.limitePorCliente) {
      throw new Error('Você já tem ' + futuros + ' horários marcados. Para marcar mais, chame a gente no WhatsApp.');
    }

    // Recalcula com a agenda atualizada (alguém pode ter marcado nesse meio-tempo).
    const ocupados = ocupadosPorDia_(c, [b.date])[b.date];
    const plano = planejar_(c, b.date, servicos, b.prefs, ocupados)[b.hora];
    if (!plano) throw slotTomado_();

    const token = Utilities.getUuid().replace(/-/g, '');
    const total = servicos.reduce(function (a, s) { return a + (s.preco || 0); }, 0);
    const aPartir = servicos.some(function (s) { return s.aPartirDe || s.preco === null; });
    const nomesServ = plano.map(function (p) { return p.servico; }).join(' + ');
    const ev = criarEventos_(c, { nome: nome, fone: fone, email: email, obs: obs, total: total, aPartirDe: aPartir }, plano, b.date, token);

    const inicio = toDate_(b.date, b.hora);
    ss_().getSheetByName(ABAS.agendamentos).appendRow([
      new Date(), inicio, b.hora, nome, ev.profsNomes, formatFone_(fone), email,
      nomesServ, total, obs, 'Confirmado', token, ev.eventos,
      'Pendente', '', '', 'Site', JSON.stringify(plano),
    ]);

    const info = {
      token: token,
      nome: nome,
      profissional: ev.profsNomes,
      servicos: nomesServ,
      servicoIds: servicos.map(function (s) { return s.id; }),
      plano: plano,
      data: b.date,
      hora: b.hora,
      fim: plano[plano.length - 1].fim,
      dataExtenso: dataExtenso_(inicio),
      total: total,
      aPartirDe: aPartir,
      prazoHoras: c.cfg.prazoAlteracaoHoras,
    };
    notificar_(c, info, email, 'novo');
    return info;
  } finally {
    lock.releaseLock();
  }
}

/** Apaga os eventos de um agendamento (guardados como "agendaId::eventoId|..."). */
function apagarEventos_(texto) {
  String(texto || '').split('|').filter(String).forEach(function (par) {
    const partes = par.split('::');
    try {
      const cal = CalendarApp.getCalendarById(partes[0]);
      const ev = cal && cal.getEventById(partes[1]);
      if (ev) ev.deleteEvent();
    } catch (e) { /* evento já apagado manualmente */ }
  });
}

function eventosExistem_(texto) {
  const pares = String(texto || '').split('|').filter(String);
  return pares.length > 0 && pares.some(function (par) {
    const partes = par.split('::');
    const cal = CalendarApp.getCalendarById(partes[0]);
    return !!(cal && cal.getEventById(partes[1]));
  });
}

/** Hora do atendimento (HH:mm). Vem da coluna Data, que guarda o início completo — a coluna Hora
 *  pode virar um valor de horário do Planilhas (1899-12-30...) e não é confiável para ler. */
function horaDe_(r) {
  return r[AG.data] instanceof Date ? fmt_(r[AG.data], 'HH:mm') : String(r[AG.hora] || '');
}

function findRowByToken_(token) {
  if (!token || !/^[a-f0-9]{32}$/.test(token)) throw new Error('Link de agendamento inválido.');
  const sh = ss_().getSheetByName(ABAS.agendamentos);
  const data = rows_(ABAS.agendamentos).values;
  for (let i = 0; i < data.length; i++) {
    if (data[i][AG.token] === token) return { sh: sh, row: i + 2, r: data[i] };
  }
  throw new Error('Não encontramos esse agendamento. Ele pode ter sido removido.');
}

function roteiroDaLinha_(r) {
  try { return JSON.parse(r[AG.roteiro] || '[]'); } catch (e) { return []; }
}

/** Ainda dá para cancelar/alterar? (regra: até X horas antes, configurável na planilha) */
function dentroDoPrazo_(c, r) {
  return new Date(r[AG.data]).getTime() - Date.now() >= c.cfg.prazoAlteracaoHoras * 3600000;
}

function erroPrazo_(c) {
  const err = new Error('Alterações e cancelamentos só podem ser feitos até ' + c.cfg.prazoAlteracaoHoras +
    ' horas antes do horário. Fale com a gente pelo WhatsApp.');
  err.code = 'PRAZO';
  return err;
}

function bookingByToken_(token) {
  const c = loadConfig_();
  const f = findRowByToken_(token);
  const inicio = new Date(f.r[AG.data]);
  const roteiro = roteiroDaLinha_(f.r);
  return {
    nome: f.r[AG.cliente],
    profissional: f.r[AG.prof],
    servicos: f.r[AG.servicos],
    servicoIds: roteiro.map(function (p) { return p.servicoId; }).filter(Boolean),
    plano: roteiro,
    data: fmt_(inicio, 'yyyy-MM-dd'),
    dataExtenso: dataExtenso_(inicio),
    hora: horaDe_(f.r),
    status: f.r[AG.status],
    passou: inicio < new Date(),
    podeAlterar: ATIVOS.indexOf(f.r[AG.status]) >= 0 && dentroDoPrazo_(c, f.r),
    prazoHoras: c.cfg.prazoAlteracaoHoras,
  };
}

/** A cliente troca o dia/horário do mesmo agendamento (mesmos serviços, mesmo link). */
function reschedule_(b) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || !/^\d{2}:\d{2}$/.test(b.hora || '')) throw new Error('Data ou horário inválido.');
  const c = loadConfig_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = findRowByToken_(b.token);
    if (ATIVOS.indexOf(f.r[AG.status]) < 0) throw new Error('Esse agendamento não está mais ativo. Faça um novo agendamento.');
    if (!dentroDoPrazo_(c, f.r)) throw erroPrazo_(c);

    const antigo = roteiroDaLinha_(f.r);
    const servicos = pickServicos_(c, antigo.map(function (p) { return p.servicoId; }).filter(Boolean));
    const ocupados = ocupadosPorDia_(c, [b.date], idsEventos_(f.r[AG.eventos]))[b.date];
    const plano = planejar_(c, b.date, servicos, b.prefs, ocupados)[b.hora];
    if (!plano) throw slotTomado_();

    const total = servicos.reduce(function (a, s) { return a + (s.preco || 0); }, 0);
    const aPartir = servicos.some(function (s) { return s.aPartirDe || s.preco === null; });
    const dados = { nome: f.r[AG.cliente], fone: onlyDigits_(f.r[AG.fone]), email: f.r[AG.email], obs: f.r[AG.obs], total: total, aPartirDe: aPartir };
    // Cria os novos primeiro; só depois apaga os antigos (se algo falhar, ela não fica sem horário)
    const ev = criarEventos_(c, dados, plano, b.date, b.token);
    apagarEventos_(f.r[AG.eventos]);

    const inicio = toDate_(b.date, b.hora);
    const set = function (col, v) { f.sh.getRange(f.row, col + 1).setValue(v); };
    set(AG.data, inicio);
    set(AG.hora, b.hora);
    set(AG.prof, ev.profsNomes);
    set(AG.servicos, plano.map(function (p) { return p.servico; }).join(' + '));
    set(AG.eventos, ev.eventos);
    set(AG.roteiro, JSON.stringify(plano));

    const info = {
      token: b.token,
      nome: dados.nome,
      profissional: ev.profsNomes,
      servicos: plano.map(function (p) { return p.servico; }).join(' + '),
      servicoIds: servicos.map(function (s) { return s.id; }),
      plano: plano,
      data: b.date,
      hora: b.hora,
      fim: plano[plano.length - 1].fim,
      dataExtenso: dataExtenso_(inicio),
      total: total,
      aPartirDe: aPartir,
      prazoHoras: c.cfg.prazoAlteracaoHoras,
      alterado: true,
    };
    notificar_(c, info, dados.email, 'alterado');
    return info;
  } finally {
    lock.releaseLock();
  }
}

function cancel_(token) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const c = loadConfig_();
    const f = findRowByToken_(token);
    if (f.r[AG.status] === 'Cancelado') return { jaCancelado: true };
    if (new Date(f.r[AG.data]) < new Date()) throw new Error('Esse horário já passou e não pode mais ser cancelado.');
    if (!dentroDoPrazo_(c, f.r)) throw erroPrazo_(c);
    apagarEventos_(f.r[AG.eventos]);
    f.sh.getRange(f.row, AG.status + 1).setValue('Cancelado');
    notificar_(c, {
      nome: f.r[AG.cliente], profissional: f.r[AG.prof], servicos: f.r[AG.servicos],
      dataExtenso: dataExtenso_(new Date(f.r[AG.data])), hora: horaDe_(f.r),
    }, f.r[AG.email], 'cancelado');
    return { cancelado: true };
  } finally {
    lock.releaseLock();
  }
}

/* =================================================================
 * E-MAILS
 * ================================================================= */

function notificar_(c, info, emailCliente, tipo) {
  const nomeSalao = c.cfg.nome;
  const quando = info.dataExtenso + ', às ' + info.hora;
  const linhas = [['Quando', quando]];
  if (info.plano && info.plano.length) {
    linhas.push(['Roteiro', info.plano.map(function (p) { return p.ini + ' ' + p.servico + ' · ' + p.prof; }).join('<br>')]);
  } else {
    linhas.push(['Serviço', esc_(info.servicos)], ['Com', esc_(info.profissional)]);
  }
  if (info.total !== undefined) linhas.push(['Valor estimado', (info.aPartirDe ? 'a partir de ' : '') + brl_(info.total)]);
  if (c.cfg.endereco) linhas.push(['Onde', esc_(c.cfg.endereco)]);

  const tabela = linhas.map(function (l) {
    return '<tr><td style="padding:6px 14px 6px 0;color:#6f6556;vertical-align:top">' + l[0] + '</td><td style="padding:6px 0"><b>' + l[1] + '</b></td></tr>';
  }).join('');
  const zap = c.cfg.whatsapp ? '<a href="https://wa.me/' + waNumber_(c.cfg.whatsapp) + '">' + formatFone_(c.cfg.whatsapp) + '</a>' : '';

  try {
    // O Gmail grátis manda ~100 e-mails por dia. A cliente vem primeiro; o aviso ao salão só se sobrar cota.
    if (emailCliente && cotaEmail_() > 0) {
      const nome1 = esc_(primeiroNome_(info.nome));
      const assunto = { novo: 'Horário confirmado: ' + quando, alterado: 'Horário alterado: ' + quando, cancelado: 'Seu horário foi cancelado' }[tipo];
      const intro = {
        novo: 'Oi, ' + nome1 + '! Seu horário está confirmado. Te esperamos ✨',
        alterado: 'Oi, ' + nome1 + '! Seu horário foi alterado. Confira o novo dia e horário:',
        cancelado: 'Oi, ' + nome1 + '. Seu horário foi cancelado. Quando quiser, é só marcar de novo.',
      }[tipo];
      const linkGerenciar = c.cfg.siteUrl && info.token ? c.cfg.siteUrl + '/agendar.html?gerenciar=' + info.token : '';
      const extra = tipo !== 'cancelado'
        ? (linkGerenciar ? '<p><a href="' + linkGerenciar + '" style="display:inline-block;padding:10px 18px;border:1px solid #8a6420;border-radius:999px;color:#8a6420;text-decoration:none">Ver ou alterar meu horário</a></p>' : '') +
          '<p style="color:#6f6556;font-size:14px">Precisa mudar algo? Use o link "Alterar horário" (até ' +
          c.cfg.prazoAlteracaoHoras + 'h antes)' + (zap ? ' ou fale com a gente no WhatsApp: ' + zap : '') + '.</p>'
        : '';
      MailApp.sendEmail({
        to: emailCliente,
        subject: assunto + ' — ' + nomeSalao,
        name: nomeSalao,
        htmlBody: emailLayout_(nomeSalao, '<p>' + intro + '</p><table>' + tabela + '</table>' + extra),
      });
    }
    if (c.cfg.emailAvisos && cotaEmail_() > RESERVA_EMAIL) {
      MailApp.sendEmail({
        to: c.cfg.emailAvisos,
        subject: { novo: '🗓️ Novo agendamento: ', alterado: '🔁 Horário alterado: ', cancelado: '❌ Cancelado: ' }[tipo] + info.nome + ' — ' + quando,
        name: 'Site do Consultório',
        htmlBody: emailLayout_(nomeSalao, '<p><b>' + esc_(info.nome) + '</b> ' +
          { novo: 'agendou pelo site.', alterado: 'mudou o horário pelo site. Novo horário:', cancelado: 'cancelou pelo site.' }[tipo] + '</p><table>' + tabela + '</table>'),
      });
    }
  } catch (e) {
    console.warn('Falha ao enviar e-mail: ' + e);
  }
}

const RESERVA_EMAIL = 15; // e-mails guardados para as clientes (confirmações e lembretes)

/** Quantos e-mails ainda dá para mandar hoje (se o Google não responder, tenta mandar). */
function cotaEmail_() {
  try { return MailApp.getRemainingDailyQuota(); } catch (e) { return 100; }
}

function emailLayout_(titulo, corpo) {
  return '<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f1a12">' +
    '<h2 style="font-weight:normal;letter-spacing:2px;text-transform:uppercase;color:#8a6420;border-bottom:1px solid #ece3d0;padding-bottom:12px">' + esc_(titulo) + '</h2>' +
    corpo + '</div>';
}

/** Gatilho diário: lembrete por e-mail para quem tem horário amanhã. */
function enviarLembretes() {
  garantirManutencao_();
  const c = loadConfig_();
  const amanha = fmt_(new Date(Date.now() + 86400000), 'yyyy-MM-dd');
  const sh = ss_().getSheetByName(ABAS.agendamentos);
  rows_(ABAS.agendamentos).values.forEach(function (r, i) {
    if (r[AG.status] !== 'Confirmado' || !r[AG.email]) return;
    if (fmt_(new Date(r[AG.data]), 'yyyy-MM-dd') !== amanha) return;
    // Se os eventos foram apagados na Agenda, considera cancelado e não manda lembrete.
    if (!eventosExistem_(r[AG.eventos])) {
      sh.getRange(i + 2, AG.status + 1).setValue('Cancelado');
      return;
    }
    if (cotaEmail_() <= 0) return; // acabou a cota do dia: não quebra, só não manda
    try {
      MailApp.sendEmail({
        to: r[AG.email],
        subject: 'Lembrete: amanhã às ' + horaDe_(r) + ' — ' + c.cfg.nome,
        name: c.cfg.nome,
        htmlBody: emailLayout_(c.cfg.nome,
          '<p>Oi, ' + esc_(primeiroNome_(r[AG.cliente])) + '! Passando para lembrar do seu horário <b>amanhã, às ' + horaDe_(r) + '</b> (' + esc_(r[AG.servicos]) + ').</p>' +
          (c.cfg.endereco ? '<p>📍 ' + esc_(c.cfg.endereco) + '</p>' : '') +
          '<p style="color:#6f6556;font-size:14px">Não vai conseguir vir? Avise a gente pelo WhatsApp' +
          (c.cfg.whatsapp ? ' <a href="https://wa.me/' + waNumber_(c.cfg.whatsapp) + '">' + formatFone_(c.cfg.whatsapp) + '</a>' : '') + ' para liberar o horário.</p>'),
      });
    } catch (e) {
      console.warn(e);
    }
  });
}

/* =================================================================
 * MANUTENÇÃO AUTOMÁTICA (todo dia 1º, de madrugada) — para a planilha não ficar lenta com os anos
 * ================================================================= */

const ABA_ARQUIVO = 'Arquivo';
const MESES_NO_ATIVO = 18; // atendimentos mais antigos que isso (e já encerrados) vão para a aba Arquivo

/** O lembrete diário confere se a manutenção mensal está agendada (assim ninguém precisa instalar nada). */
function garantirManutencao_() {
  try {
    const tem = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'manutencaoMensal'; });
    if (!tem) ScriptApp.newTrigger('manutencaoMensal').timeBased().onMonthDay(1).atHour(3).inTimezone(TZ).create();
  } catch (e) {
    console.warn('Não consegui agendar a manutenção: ' + e);
  }
}

/**
 * Move para a aba "Arquivo" os atendimentos com mais de 18 meses que já terminaram.
 * O painel continua contando o Arquivo no histórico e na lista de clientes.
 * Usa a mesma trava dos agendamentos do site, então ninguém marca no meio da mudança.
 */
function manutencaoMensal() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) return; // tenta de novo no mês que vem
  try {
    const ss = ss_();
    const sh = ss.getSheetByName(ABAS.agendamentos);
    const total = sh.getLastRow() - 1;
    if (total < 1) return;
    const largura = Math.max(sh.getLastColumn(), 22);
    const valores = sh.getRange(2, 1, total, largura).getValues();
    const limite = new Date(Date.now() - MESES_NO_ATIVO * 30.44 * 86400000);
    const mover = [], ficar = [];
    valores.forEach(function (r) {
      const antigo = r[AG.data] instanceof Date && r[AG.data] < limite && ATIVOS.indexOf(r[AG.status]) < 0;
      (antigo ? mover : ficar).push(r);
    });
    if (!mover.length) return;
    let arq = ss.getSheetByName(ABA_ARQUIVO);
    if (!arq) {
      arq = ss.insertSheet(ABA_ARQUIVO);
      arq.getRange(1, 1, 1, largura).setValues(sh.getRange(1, 1, 1, largura).getValues()).setFontWeight('bold');
      arq.setFrozenRows(1);
    }
    arq.getRange(arq.getLastRow() + 1, 1, mover.length, largura).setValues(mover);
    sh.getRange(2, 1, total, largura).clearContent();
    if (ficar.length) sh.getRange(2, 1, ficar.length, largura).setValues(ficar);
    console.log('Manutenção: ' + mover.length + ' atendimentos antigos foram para a aba Arquivo.');
  } finally {
    lock.releaseLock();
  }
}

/* =================================================================
 * UTILITÁRIOS
 * ================================================================= */

function splitList_(s) {
  return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(String);
}
function slug_(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
/**
 * Texto que vai para a planilha: tira =, +, - e @ do começo, para o Planilhas não tratar como fórmula
 * (alguém poderia agendar com o "nome" =IMPORTDATA(...) e a fórmula rodaria dentro da planilha do salão).
 */
function texto_(s) {
  return String(s == null ? '' : s).replace(/^[\s=+\-@]+/, '').trim();
}

function onlyDigits_(s) {
  return String(s || '').replace(/\D/g, '');
}
function waNumber_(fone) {
  const d = onlyDigits_(fone);
  return d.length <= 11 ? '55' + d : d;
}
function formatFone_(fone) {
  let d = onlyDigits_(fone);
  if (d.length > 11 && d.indexOf('55') === 0) d = d.slice(2);
  if (d.length === 11) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
  if (d.length === 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
  return d;
}
function brl_(n) {
  return 'R$ ' + Number(n || 0).toFixed(2).replace('.', ',');
}
function esc_(s) {
  return String(s).replace(/[&<>"]/g, function (ch) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
  });
}
function primeiroNome_(n) {
  return String(n || '').trim().split(/\s+/)[0];
}
function dataExtenso_(d) {
  const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const wd = Number(fmt_(d, 'u')) % 7;
  return DIAS[wd].toLowerCase() + (wd > 0 && wd < 6 ? '-feira' : '') + ', ' + Number(fmt_(d, 'd')) + ' de ' + meses[Number(fmt_(d, 'M')) - 1];
}

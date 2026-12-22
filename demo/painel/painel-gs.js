/**
 * PAINEL DO CONSULTÓRIO — uso interno (recepção / computador do estúdio)
 * ------------------------------------------------------------------
 * Projeto SEPARADO do site, criado em script.google.com com a conta do estúdio (Gmail do negócio).
 * Implantar como App da Web:  Executar como: Eu  |  Quem pode acessar: Qualquer pessoa
 * A tela fica no GitHub Pages (site/painel/) e conversa com este script por doPost (API JSON).
 * A proteção é o LOGIN: cada pessoa tem usuário e senha (aba "Acessos" da planilha).
 * Sem login, nenhuma função devolve dados.
 *
 * Cole abaixo o ID da planilha "Config do Estúdio"
 * (é o trecho do link entre /d/ e /edit).
 */
const PLANILHA_ID = 'COLE_AQUI_O_ID_DA_PLANILHA_DO_CONSULTORIO'; // ⚠️ preencher na fase do backend
const SITE_URL = 'https://freguesiaweb.com.br/demo'; // trocar pelo domínio próprio quando existir
const PAINEL_URL = SITE_URL + '/painel/'; // a tela do painel (GitHub Pages)
const PREFIXO_AGENDA = 'Agenda Studio Freguesia — '; // igual ao Setup.gs
// Categorias padrão (só valem enquanto a aba Configurações não tiver o item "categorias"; depois, quem manda é a planilha)
const CATEGORIAS = ['Avaliação', 'Prevenção', 'Tratamentos', 'Outros'];

const TZ = 'America/Sao_Paulo'; // fuso do negócio
// Mesmas colunas da aba Agendamentos usadas pelo site (Code.gs). Base 0.
const AG = {
  criado: 0, data: 1, hora: 2, cliente: 3, prof: 4, fone: 5, email: 6, servicos: 7, valor: 8, obs: 9, status: 10, token: 11, eventos: 12,
  pagamento: 13, forma: 14, valorPago: 15, origem: 16, roteiro: 17, pagoEm: 18, nota: 19, docNota: 20, obsInterna: 21,
};
const NCOLS = 22;
const ABA_ARQUIVO = 'Arquivo'; // atendimentos antigos (o gatilho mensal move para cá); mesmas colunas
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const STATUS = ['Confirmado', 'Em atendimento', 'Concluído', 'Não compareceu', 'Cancelado'];
const FORMAS = ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito'];
const NOTA = ['Não precisa', 'Solicitada', 'Emitida'];
const CORES = ['#4f3bd9', '#f06a4b', '#8b46c9', '#1f8a5b', '#b8432a', '#2f5a8b'];
// Perfis com acesso total (preços, equipe e senhas). O Administrador é o login "adm" do computador do estúdio.
const TOTAL = ['Dona', 'Administrador'];
const PERFIS_ACESSO = ['Administrador', 'Recepção']; // os que a Dona/ADM criam pelo painel (Profissional é pela Equipe)
const MAX_DIAS_BLOQUEIO = 120;
const ACESSOS_OCULTOS = ['freguesia']; // login de suporte do desenvolvedor: funciona, mas não aparece em Equipe

/** Link antigo do painel (script.google.com): leva para a tela nova, no site. */
function doGet() {
  return HtmlService.createHtmlOutput(
    '<base target="_top"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<div style="font:16px/1.5 system-ui,sans-serif;text-align:center;padding:40px 16px;color:#4d4436">' +
    '<p>O painel do estúdio mudou de endereço.</p>' +
    '<p><a href="' + PAINEL_URL + '" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#0f2a5c;color:#fff;text-decoration:none">Abrir o painel</a></p>' +
    '<p style="font-size:14px;color:#6f6556">Salve o novo endereço: ' + PAINEL_URL + '</p></div>' +
    '<script>try { window.top.location.href = ' + JSON.stringify(PAINEL_URL) + '; } catch (e) {}</script>')
    .setTitle('Painel · Bia Souza');
}

/* =================================================================
 * API (a tela chama por POST: { fn, args }). Só as funções desta lista podem ser chamadas,
 * e todas (menos "entrar") conferem o login.
 * ================================================================= */
function api_() {
  return {
    entrar: entrar, sair: sair, painelDia: painelDia, painelDias: painelDias, contagemMes: contagemMes, clientes: clientes,
    atualizarAtendimento: atualizarAtendimento, salvarDetalhes: salvarDetalhes, criarEncaixe: criarEncaixe,
    criarBloqueio: criarBloqueio, removerBloqueio: removerBloqueio, horariosLivres: horariosLivres,
    trocarProfissional: trocarProfissional, configSalao: configSalao, salvarServico: salvarServico,
    salvarProfissional: salvarProfissional, trocarMinhaSenha: trocarMinhaSenha, excluirProfissional: excluirProfissional,
    criarAcesso: criarAcesso, excluirAcesso: excluirAcesso, trocarSenhaAcesso: trocarSenhaAcesso, salvarCategorias: salvarCategorias,
    salvarHorarioSalao: salvarHorarioSalao,
  };
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e && e.postData && e.postData.contents || '{}');
    const fns = api_();
    if (typeof req.fn !== 'string' || !Object.prototype.hasOwnProperty.call(fns, req.fn)) throw new Error('Função desconhecida.');
    const r = fns[req.fn].apply(null, Array.isArray(req.args) ? req.args : []);
    out = { ok: true, r: r === undefined ? null : r };
  } catch (err) {
    out = { ok: false, erro: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* =================================================================
 * LEITURA
 * ================================================================= */

// Cada chamada da tela é uma execução nova no Google. Dentro dela, a planilha é aberta uma vez
// e cada aba é lida uma vez só (antes, a aba Agendamentos era lida várias vezes por ação).
let SS_ = null;
let MEMO_ = {};
function ss_() {
  return SS_ || (SS_ = SpreadsheetApp.openById(PLANILHA_ID));
}
/** Esquece as leituras guardadas (começo de cada chamada e depois de gravar). */
function esquecer_() {
  MEMO_ = {};
}

function linhas_(aba) {
  if (MEMO_[aba]) return MEMO_[aba];
  const sh = ss_().getSheetByName(aba);
  if (!sh || sh.getLastRow() < 2) return (MEMO_[aba] = { sh: sh, values: [], display: [] });
  const r = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(sh.getLastColumn(), NCOLS));
  let display = null; // getDisplayValues é caro: só lê quando alguém usa (Horários e Escala)
  return (MEMO_[aba] = {
    sh: sh, values: r.getValues(),
    get display() { return display || (display = r.getDisplayValues()); },
  });
}

function profissionais_() {
  return linhas_('Profissionais').values
    .filter(function (r) { return r[0] === true && r[1] && r[3]; })
    .map(function (r, i) {
      const cats = String(r[2] || 'Todas').split(',').map(function (s) { return s.trim(); }).filter(String);
      return {
        id: slug_(r[1]), nome: String(r[1]).trim(), agendaId: String(r[3]).trim(), cor: CORES[i % CORES.length],
        categorias: cats.some(function (c) { return /^todas?$/i.test(c); }) ? ['*'] : cats,
      };
    });
}

function servicos_() {
  return linhas_('Serviços').values
    .filter(function (r) { return r[0] === true && r[2]; })
    .map(function (r) {
      return { id: slug_(r[2]), categoria: String(r[1] || ''), nome: String(r[2]).trim(), duracao: Number(r[4]) || 30, preco: r[5] === '' ? null : Number(r[5]) };
    });
}

const toMin_ = function (t) {
  if (!t) return null;
  const p = String(t).split(':');
  return Number(p[0]) * 60 + Number(p[1] || 0);
};

/** Janelas em que a profissional trabalha no dia (horário do salão − pausa, ∩ escala dela). */
function janelas_(prof, dateStr) {
  const wd = Number(fmt_(Utilities.parseDate(dateStr, TZ, 'yyyy-MM-dd'), 'u')) % 7;
  const h = linhas_('Horários');
  let salao = null;
  h.values.forEach(function (r, i) {
    if (DIAS.indexOf(String(r[0]).trim()) === wd && r[1] === true) {
      const d = h.display[i];
      salao = { abre: toMin_(d[2]), fecha: toMin_(d[3]), pi: toMin_(d[4]), pf: toMin_(d[5]) };
    }
  });
  if (!salao || salao.abre === null || salao.fecha === null) return [];
  let base = [[salao.abre, salao.fecha]];
  if (salao.pi !== null && salao.pf !== null && salao.pf > salao.pi) base = [[salao.abre, salao.pi], [salao.pf, salao.fecha]];

  const esc = linhas_('Escala');
  const linhasProf = esc.values.map(function (r, i) { return { r: r, d: esc.display[i] }; })
    .filter(function (x) { return x.r[0] === true && slug_(x.r[1]) === prof.id; });
  if (!linhasProf.length) return base; // sem escala = horário do salão
  const out = [];
  linhasProf.forEach(function (x) {
    if (DIAS.indexOf(String(x.r[2]).trim()) !== wd) return;
    if (x.r[5] instanceof Date && dateStr < fmt_(x.r[5], 'yyyy-MM-dd')) return;
    if (x.r[6] instanceof Date && dateStr > fmt_(x.r[6], 'yyyy-MM-dd')) return;
    const ini = toMin_(x.d[3]), fim = toMin_(x.d[4]);
    base.forEach(function (b) {
      const a = Math.max(ini, b[0]), z = Math.min(fim, b[1]);
      if (z > a) out.push([a, z]);
    });
  });
  return out;
}

/** Histórico de cada cliente (por WhatsApp; sem WhatsApp, pelo nome). */
function historico_(valores) {
  const mapa = {};
  valores.forEach(function (r) {
    const chave = String(r[AG.fone] || '').replace(/\D/g, '').slice(-9) || 'nome:' + String(r[AG.cliente]).trim().toLowerCase();
    const h = mapa[chave] || (mapa[chave] = { visitas: 0, faltas: 0, cancelados: 0, gasto: 0, datas: [] });
    if (r[AG.status] === 'Concluído') {
      h.visitas++;
      h.gasto += r[AG.pagamento] === 'Pago' ? Number(r[AG.valorPago] !== '' ? r[AG.valorPago] : r[AG.valor]) || 0 : 0;
      if (r[AG.data] instanceof Date) h.datas.push(fmt_(r[AG.data], 'yyyy-MM-dd'));
    }
    if (r[AG.status] === 'Não compareceu') h.faltas++;
    if (r[AG.status] === 'Cancelado') h.cancelados++;
  });
  return function (r, antesDe) {
    const chave = String(r[AG.fone] || '').replace(/\D/g, '').slice(-9) || 'nome:' + String(r[AG.cliente]).trim().toLowerCase();
    const h = mapa[chave] || { visitas: 0, faltas: 0, cancelados: 0, gasto: 0, datas: [] };
    const anteriores = h.datas.filter(function (d) { return d < antesDe; }).sort();
    return { visitas: h.visitas, faltas: h.faltas, cancelados: h.cancelados, gasto: h.gasto, ultimaVisita: anteriores.length ? anteriores[anteriores.length - 1] : '' };
  };
}

/** Tudo que a tela precisa para montar o painel de um dia. */
function painelDia_(dateStr, user) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) dateStr = fmt_(new Date(), 'yyyy-MM-dd');
  const profs = profissionais_();
  const porNome = {};
  profs.forEach(function (p) { porNome[p.nome] = p; });

  const todas = linhas_('Agendamentos').values;
  const hist = historico_(linhas_(ABA_ARQUIVO).values.concat(todas));
  const atendimentos = [];
  const eventosDoSistema = {};
  todas.forEach(function (r) {
    String(r[AG.eventos] || '').split('|').forEach(function (par) {
      const id = par.split('::')[1];
      if (id) eventosDoSistema[id] = true;
    });
    if (!(r[AG.data] instanceof Date) || fmt_(r[AG.data], 'yyyy-MM-dd') !== dateStr) return;
    let roteiro = [];
    try { roteiro = JSON.parse(r[AG.roteiro] || '[]'); } catch (e) { roteiro = []; }
    if (!roteiro.length) {
      // Linhas antigas sem roteiro: um bloco só
      const p = porNome[String(r[AG.prof]).split(',')[0].trim()];
      roteiro = [{ servico: r[AG.servicos], prof: r[AG.prof], profId: p ? p.id : '', ini: horaDe_(r), fim: horaDe_(r) }];
    }
    atendimentos.push({
      token: r[AG.token],
      cliente: r[AG.cliente],
      fone: r[AG.fone],
      email: r[AG.email],
      servicos: r[AG.servicos],
      obs: r[AG.obs],
      hora: horaDe_(r),
      fim: roteiro[roteiro.length - 1].fim,
      roteiro: roteiro,
      profs: r[AG.prof],
      valor: Number(r[AG.valor]) || 0,
      status: r[AG.status] || 'Confirmado',
      pagamento: r[AG.pagamento] || 'Pendente',
      forma: r[AG.forma] || '',
      valorPago: r[AG.valorPago] === '' ? null : Number(r[AG.valorPago]),
      pagoEm: r[AG.pagoEm] instanceof Date ? fmt_(r[AG.pagoEm], "dd/MM/yyyy 'às' HH:mm") : '',
      origem: r[AG.origem] || 'Site',
      criadoEm: r[AG.criado] instanceof Date ? fmt_(r[AG.criado], "dd/MM/yyyy 'às' HH:mm") : '',
      nota: r[AG.nota] || 'Não precisa',
      docNota: r[AG.docNota] || '',
      obsInterna: r[AG.obsInterna] || '',
      historico: hist(r, dateStr),
    });
  });
  atendimentos.sort(function (a, b) { return a.hora < b.hora ? -1 : 1; });

  // Eventos que estão na agenda mas não vieram do site/painel (bloqueios, compromissos)
  const ini = Utilities.parseDate(dateStr, TZ, 'yyyy-MM-dd').getTime();
  const fim = ini + 86400000;
  const bloqueios = [];
  profs.forEach(function (p) {
    bloqueiosMes_(p, dateStr.slice(0, 7)).forEach(function (ev) {
      if (eventosDoSistema[ev.id] || !(ev.s < fim && ev.e > ini)) return;
      // Férias (vários dias): mostra até quando vai. O fim do evento de dia inteiro é o dia seguinte ao último.
      const varios = ev.a && ev.e - ev.s > 86400000 + 3600000;
      bloqueios.push({
        profId: p.id, prof: p.nome, agendaId: p.agendaId, eventoId: ev.id,
        titulo: ev.t, diaInteiro: ev.a,
        ini: ev.a ? '' : fmt_(new Date(ev.s), 'HH:mm'),
        fim: ev.a ? '' : fmt_(new Date(ev.e), 'HH:mm'),
        de: varios ? fmt_(new Date(ev.s), 'yyyy-MM-dd') : '',
        ate: varios ? fmt_(new Date(ev.e - 86400000), 'yyyy-MM-dd') : '',
      });
    });
  });

  const cores = {};
  profs.forEach(function (p) { cores[p.id] = p.cor; });
  if (user && user.perfil === 'Profissional') {
    const meus = function (a) { return a.roteiro.some(function (s) { return s.profId === user.profId; }); };
    for (let i = atendimentos.length - 1; i >= 0; i--) if (!meus(atendimentos[i])) atendimentos.splice(i, 1);
    for (let i = bloqueios.length - 1; i >= 0; i--) if (bloqueios[i].profId !== user.profId) bloqueios.splice(i, 1);
    for (let i = profs.length - 1; i >= 0; i--) if (profs[i].id !== user.profId) profs.splice(i, 1);
  }

  const validos = atendimentos.filter(function (a) { return a.status !== 'Cancelado'; });
  const resumo = {
    total: validos.length,
    aFazer: validos.filter(function (a) { return a.status === 'Confirmado' || a.status === 'Em atendimento'; }).length,
    concluidos: validos.filter(function (a) { return a.status === 'Concluído'; }).length,
    faltas: validos.filter(function (a) { return a.status === 'Não compareceu'; }).length,
    recebido: validos.filter(function (a) { return a.pagamento === 'Pago'; })
      .reduce(function (s, a) { return s + (a.valorPago !== null ? a.valorPago : a.valor); }, 0),
    aReceber: validos.filter(function (a) { return a.pagamento !== 'Pago' && a.status !== 'Não compareceu'; })
      .reduce(function (s, a) { return s + a.valor; }, 0),
  };

  return {
    data: dateStr,
    hoje: fmt_(new Date(), 'yyyy-MM-dd'),
    agora: fmt_(new Date(), 'HH:mm'),
    profissionais: profs.map(function (p) { return { id: p.id, nome: p.nome, cor: p.cor, categorias: p.categorias }; }),
    servicos: servicos_(),
    atendimentos: atendimentos,
    bloqueios: bloqueios,
    resumo: resumo,
    formas: FORMAS,
    notas: NOTA,
    cores: cores,
    usuario: user ? { nome: user.nome, perfil: user.perfil, usuario: user.usuario } : null,
    mes: contagemMes_(dateStr.slice(0, 7), user), // o calendário do mês já chega junto (uma chamada só)
  };
}

/** O atendimento (linha da aba Agendamentos) tem algum serviço com essa profissional? */
function daProfissional_(r, profId) {
  let rot = [];
  try { rot = JSON.parse(r[AG.roteiro] || '[]'); } catch (e) { rot = []; }
  return rot.some(function (p) { return p.profId === profId; }) ||
    String(r[AG.prof]).split(',').map(function (n) { return slug_(n.trim()); }).indexOf(profId) >= 0;
}

/**
 * Calendário do mês: quantas clientes em cada dia (sem os cancelados) e os dias com bloqueio de dia inteiro.
 * A profissional vê só os números dela.
 */
function contagemMes_(mes, user) {
  if (!/^\d{4}-\d{2}$/.test(mes || '')) mes = fmt_(new Date(), 'yyyy-MM');
  const minha = user && user.perfil === 'Profissional' ? user.profId : '';
  const dias = {};
  linhas_('Agendamentos').values.forEach(function (r) {
    if (!(r[AG.data] instanceof Date) || r[AG.status] === 'Cancelado') return;
    const d = fmt_(r[AG.data], 'yyyy-MM-dd');
    if (d.slice(0, 7) !== mes || (minha && !daProfissional_(r, minha))) return;
    dias[d] = (dias[d] || 0) + 1;
  });
  return { mes: mes, dias: dias, bloqueados: diasBloqueados_(mes, minha) };
}

/**
 * Compromissos da agenda de uma profissional no mês que NÃO são atendimentos (bloqueios, folgas, férias).
 * Consultar o Google Agenda é a parte mais lenta do painel: o mês inteiro fica guardado por 10 minutos
 * e é limpo na hora quando alguém bloqueia ou desbloqueia pelo painel. Assim, trocar de dia é rápido.
 */
function bloqueiosMes_(p, mes) {
  const cache = CacheService.getScriptCache();
  const chave = 'bm_' + mes + '_' + p.id;
  const hit = cache.get(chave);
  if (hit) return JSON.parse(hit);
  const ini = Utilities.parseDate(mes + '-01', TZ, 'yyyy-MM-dd');
  const fim = Utilities.parseDate(fmt_(new Date(ini.getTime() + 32 * 86400000), 'yyyy-MM') + '-01', TZ, 'yyyy-MM-dd');
  const sistema = eventosDoSistema_();
  const cal = CalendarApp.getCalendarById(p.agendaId);
  const lista = !cal ? [] : cal.getEvents(ini, fim).filter(function (ev) { return !sistema[ev.getId()]; }).map(function (ev) {
    return { id: ev.getId(), t: ev.getTitle(), s: ev.getStartTime().getTime(), e: ev.getEndTime().getTime(), a: ev.isAllDayEvent() };
  });
  try { cache.put(chave, JSON.stringify(lista), 600); } catch (e) { /* cache é só atalho */ }
  return lista;
}

/** IDs dos eventos que são atendimentos (vieram do site ou do painel). */
function eventosDoSistema_() {
  if (MEMO_.sistema) return MEMO_.sistema;
  const ids = {};
  linhas_(ABA_ARQUIVO).values.concat(linhas_('Agendamentos').values).forEach(function (r) {
    String(r[AG.eventos] || '').split('|').forEach(function (par) {
      const id = par.split('::')[1];
      if (id) ids[id] = true;
    });
  });
  return (MEMO_.sistema = ids);
}

/** Dias do mês com bloqueio de dia inteiro (folga, férias), a partir dos bloqueios guardados do mês. */
function diasBloqueados_(mes, soProf) {
  const ini = Utilities.parseDate(mes + '-01', TZ, 'yyyy-MM-dd').getTime();
  const fim = Utilities.parseDate(fmt_(new Date(ini + 32 * 86400000), 'yyyy-MM') + '-01', TZ, 'yyyy-MM-dd').getTime();
  const out = {};
  profissionais_().forEach(function (p) {
    if (soProf && p.id !== soProf) return;
    bloqueiosMes_(p, mes).forEach(function (ev) {
      if (!ev.a) return;
      for (let t = Math.max(ev.s, ini); t < Math.min(ev.e, fim); t += 86400000) {
        const d = fmt_(new Date(t + 3600000), 'yyyy-MM-dd');
        (out[d] = out[d] || []).indexOf(p.nome) < 0 && out[d].push(p.nome);
      }
    });
  });
  return out;
}
function limparCacheBloqueios_(datas) {
  const cache = CacheService.getScriptCache();
  const meses = {};
  const validas = (datas || []).filter(Boolean).map(String).sort();
  if (validas.length) {
    for (let t = Utilities.parseDate(validas[0].slice(0, 7) + '-01', TZ, 'yyyy-MM-dd'); fmt_(t, 'yyyy-MM') <= validas[validas.length - 1].slice(0, 7); t = new Date(t.getTime() + 31 * 86400000)) {
      meses[fmt_(t, 'yyyy-MM')] = true;
      t = Utilities.parseDate(fmt_(t, 'yyyy-MM') + '-01', TZ, 'yyyy-MM-dd');
    }
  }
  const profs = profissionais_().map(function (p) { return p.id; }).concat(['todas']);
  Object.keys(meses).forEach(function (m) {
    cache.removeAll(profs.map(function (id) { return 'bm_' + m + '_' + id; }));
  });
}

/**
 * Clientes que já vieram ou marcaram (site ou painel), uma por WhatsApp, para a busca do "Novo atendimento".
 * Fica guardada por 10 minutos; o painel limpa ao marcar alguém.
 */
function clientes_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('clientes');
  if (hit) return JSON.parse(hit);
  const mapa = {};
  const somar = function (r) {
    const nome = String(r[AG.cliente] || '').trim().replace(/\s+/g, ' ');
    let fone = String(r[AG.fone] || '').replace(/\D/g, '');
    if (fone.length > 11 && fone.indexOf('55') === 0) fone = fone.slice(2);
    if (nome.length < 2 || fone.length < 10) return;
    const chave = fone.slice(-9);
    const quando = r[AG.criado] instanceof Date ? r[AG.criado].getTime() : 0;
    const c = mapa[chave] || (mapa[chave] = { n: nome, f: fone, e: '', v: 0, u: '', t: -1 });
    if (quando >= c.t) { c.n = nome; c.f = fone; c.t = quando; }
    if (r[AG.email] && (quando >= c.t || !c.e)) c.e = String(r[AG.email]).trim();
    if (r[AG.status] === 'Concluído' && r[AG.data] instanceof Date) {
      c.v++;
      const d = fmt_(r[AG.data], 'yyyy-MM-dd');
      if (d > c.u) c.u = d;
    }
  };
  linhas_(ABA_ARQUIVO).values.forEach(somar);
  linhas_('Agendamentos').values.forEach(somar);
  const lista = Object.keys(mapa).map(function (k) { const c = mapa[k]; return { n: c.n, f: c.f, e: c.e, v: c.v, u: c.u }; })
    .sort(function (a, b) { return a.n.localeCompare(b.n, 'pt-BR'); });
  try { cache.put('clientes', JSON.stringify(lista), 600); } catch (e) { /* lista grande demais para o cache: lê de novo na próxima */ }
  return lista;
}

/* =================================================================
 * AÇÕES
 * ================================================================= */

/** Hora do atendimento (HH:mm). Vem da coluna Data, que guarda o início completo — a coluna Hora
 *  pode virar um valor de horário do Planilhas (1899-12-30...) e não é confiável para ler. */
function horaDe_(r) {
  return r[AG.data] instanceof Date ? fmt_(r[AG.data], 'HH:mm') : String(r[AG.hora] || '');
}

function acharLinha_(token) {
  if (!token) throw new Error('Atendimento não encontrado.');
  const l = linhas_('Agendamentos');
  for (let i = 0; i < l.values.length; i++) {
    if (l.values[i][AG.token] === token) return { sh: l.sh, row: i + 2, r: l.values[i] };
  }
  throw new Error('Atendimento não encontrado. Atualize a tela.');
}

function apagarEventos_(texto) {
  String(texto || '').split('|').filter(String).forEach(function (par) {
    const p = par.split('::');
    try {
      const cal = CalendarApp.getCalendarById(p[0]);
      const ev = cal && cal.getEventById(p[1]);
      if (ev) ev.deleteEvent();
    } catch (e) { /* já apagado */ }
  });
}

/**
 * Eventos que realmente ocupam o período. Quem "não veio" não ocupa mais
 * (o horário vago pode receber um encaixe).
 */
function conflitos_(cal, ini, fim) {
  const liberados = {};
  linhas_('Agendamentos').values.forEach(function (r) {
    if (r[AG.status] !== 'Não compareceu' && r[AG.status] !== 'Cancelado') return;
    String(r[AG.eventos] || '').split('|').forEach(function (par) {
      const id = par.split('::')[1];
      if (id) liberados[id] = true;
    });
  });
  return cal.getEvents(ini, fim).filter(function (ev) { return !liberados[ev.getId()]; });
}

/** IDs dos eventos que são atendimentos de clientes (o resto da agenda são bloqueios, folgas e compromissos). */
function idsAtendimentos_() {
  const ids = {};
  linhas_('Agendamentos').values.forEach(function (r) {
    String(r[AG.eventos] || '').split('|').forEach(function (par) {
      const id = par.split('::')[1];
      if (id) ids[id] = true;
    });
  });
  return ids;
}

/** Descreve os eventos que batem com o período, para avisar a recepção. */
function descreverConflitos_(prof, eventos, comData) {
  return eventos.slice(0, 3).map(function (ev) {
    const dia = comData ? ' em ' + fmt_(ev.getStartTime(), 'dd/MM') : '';
    return '"' + ev.getTitle() + '"' + dia + ' ' + (ev.isAllDayEvent() ? '(dia inteiro)' : 'das ' + fmt_(ev.getStartTime(), 'HH:mm') + ' às ' + fmt_(ev.getEndTime(), 'HH:mm'));
  }).join(', ') + (eventos.length > 3 ? ' e mais ' + (eventos.length - 3) : '');
}

/** Atualiza status e/ou pagamento de um atendimento. */
function atualizarAtendimento_(token, campos) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const f = acharLinha_(token);
    const set = function (col, v) { f.sh.getRange(f.row, col + 1).setValue(v); };
    const dia = f.r[AG.data] instanceof Date ? fmt_(f.r[AG.data], 'yyyy-MM-dd') : '';
    const hoje = fmt_(new Date(), 'yyyy-MM-dd');
    if (f.r[AG.status] === 'Cancelado' && campos.status !== undefined) throw new Error('Esse atendimento foi cancelado e não pode mais ser alterado.');
    if (campos.status !== undefined) {
      if (STATUS.indexOf(campos.status) < 0) throw new Error('Status inválido.');
      if (['Em atendimento', 'Concluído', 'Não compareceu'].indexOf(campos.status) >= 0 && dia > hoje) {
        throw new Error('Esse atendimento é só em ' + fmt_(f.r[AG.data], 'dd/MM') + '. Dá para marcar o andamento a partir do dia dele.');
      }
      if (campos.status === 'Cancelado' && f.r[AG.status] !== 'Cancelado') apagarEventos_(f.r[AG.eventos]);
      set(AG.status, campos.status);
    }
    if (campos.pagamento !== undefined) {
      const pago = campos.pagamento === 'Pago';
      if (pago && FORMAS.indexOf(campos.forma) < 0) throw new Error('Escolha a forma de pagamento.');
      const valor = pago && campos.valorPago !== '' && campos.valorPago !== null && campos.valorPago !== undefined ? Number(campos.valorPago) : '';
      if (valor !== '' && (isNaN(valor) || valor < 0)) throw new Error('Valor recebido inválido.');
      set(AG.pagamento, pago ? 'Pago' : 'Pendente');
      set(AG.forma, pago ? campos.forma : '');
      set(AG.valorPago, valor);
      set(AG.pagoEm, pago ? new Date() : '');
      // Pagou = atendimento concluído (se ainda estava aguardando/em atendimento)
      if (pago && ['Confirmado', 'Em atendimento'].indexOf(f.r[AG.status]) >= 0 && campos.status === undefined && dia <= hoje) {
        set(AG.status, 'Concluído');
      }
    }
    return true;
  } finally {
    lock.releaseLock();
  }
}

/** Nota fiscal e observação interna (só a equipe vê). */
function salvarDetalhes_(token, d) {
  const f = acharLinha_(token);
  const set = function (col, v) { f.sh.getRange(f.row, col + 1).setValue(v); };
  if (d.nota !== undefined) {
    if (NOTA.indexOf(d.nota) < 0) throw new Error('Opção de nota fiscal inválida.');
    set(AG.nota, d.nota);
  }
  if (d.docNota !== undefined) set(AG.docNota, String(d.docNota).replace(/[^\d./-]/g, '').slice(0, 20));
  if (d.obsInterna !== undefined) set(AG.obsInterna, texto_(d.obsInterna).slice(0, 500));
  return true;
}

/** Cliente que chegou sem marcar ou marcou por telefone/WhatsApp. */
function criarEncaixe_(d) {
  const nome = texto_(d.nome).replace(/\s+/g, ' ').slice(0, 80);
  if (nome.length < 2) throw new Error('Informe o nome do cliente.');
  // Obrigatórios: nome e telefone. O resto é opcional.
  let fone = String(d.fone || '').replace(/\D/g, '');
  if (fone.length > 11 && fone.indexOf('55') === 0) fone = fone.slice(2);
  if (!fone) throw new Error('Informe o telefone do cliente.');
  if (fone.length < 10 || fone.length > 11) throw new Error('Confira o telefone: DDD + número, por exemplo (11) 99999-0000.');
  const email = texto_(d.email).slice(0, 120);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Confira o e-mail (ou deixe em branco).');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data || '') || !/^\d{2}:\d{2}$/.test(d.hora || '')) throw new Error('Informe dia e horário.');
  const prof = profissionais_().filter(function (p) { return p.id === d.prof; })[0];
  if (!prof) throw new Error('Escolha o profissional.');
  const todos = servicos_();
  const servs = (d.servicos || []).map(function (id) { return todos.filter(function (s) { return s.id === id; })[0]; }).filter(Boolean);
  if (!servs.length) throw new Error('Escolha pelo menos um serviço.');
  const naoFaz = servs.filter(function (s) { return prof.categorias.indexOf('*') < 0 && prof.categorias.indexOf(s.categoria) < 0; });
  if (naoFaz.length) throw new Error(prof.nome + ' não faz ' + naoFaz.map(function (s) { return s.nome; }).join(', ') + '. Escolha outra profissional.');

  const duracao = servs.reduce(function (a, s) { return a + s.duracao; }, 0);
  const inicio = Utilities.parseDate(d.data + ' ' + d.hora, TZ, 'yyyy-MM-dd HH:mm');
  const fim = new Date(inicio.getTime() + duracao * 60000);
  const cal = CalendarApp.getCalendarById(prof.agendaId);

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    // Bloqueio, folga ou compromisso: nunca por cima.
    // Outra cliente no mesmo horário: pode (o salão atende duas juntas quando o serviço deixa), mas só com confirmação.
    const conflitos = conflitos_(cal, inicio, fim);
    const deClientes = idsAtendimentos_();
    const outros = conflitos.filter(function (ev) { return !deClientes[ev.getId()]; });
    const clientes = conflitos.filter(function (ev) { return deClientes[ev.getId()]; });
    if (outros.length) {
      throw new Error(prof.nome + ' não está disponível nesse período: ' + descreverConflitos_(prof, outros) +
        '. Escolha outro horário ou outra profissional.');
    }
    if (clientes.length && !d.confirmarJuntos) {
      return {
        juntos: clientes.length + 1,
        mensagem: prof.nome + ' já tem ' + (clientes.length > 1 ? clientes.length + ' clientes' : 'cliente') + ' nesse horário: ' +
          descreverConflitos_(prof, clientes) + '. Se marcar, ficam ' + (clientes.length + 1) + ' clientes ao mesmo tempo com ela.',
      };
    }
    // Fora do expediente / escala: só com confirmação.
    const a = toMin_(d.hora), z = a + duracao;
    const dentro = janelas_(prof, d.data).some(function (j) { return a >= j[0] && z <= j[1]; });
    const agendar = d.tipo === 'agendar';
    if (!dentro && agendar) throw new Error('Esse horário fica fora do horário de trabalho de ' + prof.nome + '. Escolha um dos horários livres ou use a aba Encaixe.');
    if (!dentro && !d.confirmarForaHorario) {
      return { foraDoHorario: true, mensagem: 'Das ' + d.hora + ' às ' + fmt_(fim, 'HH:mm') + ' fica fora do horário de trabalho de ' + prof.nome + ' (expediente do estúdio ou escala).' };
    }

    const nomes = servs.map(function (s) { return s.nome; }).join(' + ');
    const ev = cal.createEvent(nome + ' • ' + nomes, inicio, fim, {
      description: '📱 Telefone: ' + fone + '\n' + (agendar ? 'Agendado pelo painel.' : 'Encaixe feito pelo painel.') + (d.obs ? '\n📝 ' + d.obs : ''),
    });
    const total = servs.reduce(function (acc, s) { return acc + (s.preco || 0); }, 0);
    const roteiro = [];
    let cursor = inicio.getTime();
    servs.forEach(function (s) {
      const fimS = cursor + s.duracao * 60000;
      roteiro.push({ servicoId: s.id, servico: s.nome, profId: prof.id, prof: prof.nome, ini: fmt_(new Date(cursor), 'HH:mm'), fim: fmt_(new Date(fimS), 'HH:mm') });
      cursor = fimS;
    });
    const token = Utilities.getUuid().replace(/-/g, '');
    ss_().getSheetByName('Agendamentos').appendRow([
      new Date(), inicio, d.hora, nome, prof.nome, fone, email, nomes, total, texto_(d.obs).slice(0, 300), 'Confirmado', token,
      prof.agendaId + '::' + ev.getId(), 'Pendente', '', '', agendar ? 'Recepção' : 'Painel', JSON.stringify(roteiro), '', 'Não precisa', '', '',
    ]);
    CacheService.getScriptCache().remove('clientes'); // a cliente nova já aparece na busca
    esquecer_();
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Bloqueia um horário, o dia todo ou vários dias seguidos (férias) — nunca por cima de um atendimento.
 * d.tipo: 'horas' | 'dia' | 'periodo' (d.diaInteiro, do formato antigo, vale como 'dia').
 */
function criarBloqueio_(d) {
  const prof = profissionais_().filter(function (p) { return p.id === d.prof; })[0];
  if (!prof) throw new Error('Escolha o profissional.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data || '')) throw new Error('Informe o dia.');
  const tipo = d.tipo || (d.diaInteiro ? 'dia' : 'horas');
  const cal = CalendarApp.getCalendarById(prof.agendaId);
  const titulo = '🔒 ' + (String(d.motivo || '').trim().slice(0, 60) || (tipo === 'periodo' ? 'Férias' : 'Bloqueado'));
  let ini, fim, ultimo = d.data;
  if (tipo === 'periodo') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.ate || '')) throw new Error('Informe até que dia.');
    if (d.ate < d.data) throw new Error('O último dia precisa ser depois do primeiro.');
    ini = Utilities.parseDate(d.data, TZ, 'yyyy-MM-dd');
    fim = new Date(Utilities.parseDate(d.ate, TZ, 'yyyy-MM-dd').getTime() + 86400000);
    if (Math.round((fim - ini) / 86400000) > MAX_DIAS_BLOQUEIO) throw new Error('Dá para bloquear no máximo ' + MAX_DIAS_BLOQUEIO + ' dias de uma vez.');
    ultimo = d.ate;
  } else if (tipo === 'dia') {
    ini = Utilities.parseDate(d.data, TZ, 'yyyy-MM-dd');
    fim = new Date(ini.getTime() + 86400000);
  } else {
    if (!/^\d{2}:\d{2}$/.test(d.ini || '') || !/^\d{2}:\d{2}$/.test(d.fim || '') || d.fim <= d.ini) throw new Error('Confira o horário de início e fim.');
    ini = Utilities.parseDate(d.data + ' ' + d.ini, TZ, 'yyyy-MM-dd HH:mm');
    fim = Utilities.parseDate(d.data + ' ' + d.fim, TZ, 'yyyy-MM-dd HH:mm');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const conflitos = conflitos_(cal, ini, fim);
    if (conflitos.length) {
      const varios = conflitos.length > 1;
      throw new Error('Não dá para bloquear: ' + prof.nome + ' tem ' +
        (tipo === 'periodo' ? conflitos.length + (varios ? ' compromissos' : ' compromisso') + ' nesse período: ' + descreverConflitos_(prof, conflitos, true)
          : descreverConflitos_(prof, conflitos) + ' nesse período') +
        '. Remarque ou cancele ' + (varios ? 'esses atendimentos' : 'esse atendimento') + ' antes de bloquear.');
    }
    if (tipo === 'periodo') cal.createAllDayEvent(titulo, ini, fim); // o fim é o dia seguinte ao último (exclusivo)
    else if (tipo === 'dia') cal.createAllDayEvent(titulo, ini);
    else cal.createEvent(titulo, ini, fim);
    limparCacheBloqueios_([d.data, ultimo]);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function removerBloqueio_(agendaId, eventoId) {
  const prof = profissionais_().filter(function (p) { return p.agendaId === agendaId; })[0];
  if (!prof) throw new Error('Agenda não encontrada.');
  // Segurança: não deixa apagar por aqui um evento que é atendimento de cliente
  const doSistema = linhas_('Agendamentos').values.some(function (r) { return String(r[AG.eventos] || '').indexOf(eventoId) >= 0; });
  if (doSistema) throw new Error('Esse horário é um atendimento. Para liberar, cancele o atendimento.');
  const ev = CalendarApp.getCalendarById(agendaId).getEventById(eventoId);
  if (ev) {
    const datas = [fmt_(ev.getStartTime(), 'yyyy-MM-dd'), fmt_(new Date(ev.getEndTime().getTime() - 1), 'yyyy-MM-dd')];
    ev.deleteEvent();
    limparCacheBloqueios_(datas);
  }
  return { ok: true };
}

/** Valor da aba Configurações (ex.: intervalo_entre_horarios_min). */
function cfg_(chave) {
  const r = linhas_('Configurações').values.filter(function (x) { return String(x[0]).trim() === chave; })[0];
  return r ? r[1] : '';
}

/* =================================================================
 * CATEGORIAS DE SERVIÇO (a Dona/ADM cria, renomeia, ordena e exclui pelo painel, em Preços)
 * Ficam na aba Configurações, item "categorias", separadas por vírgula, na ordem do site.
 * ================================================================= */

function categorias_() {
  const lista = String(cfg_('categorias') || '').split(',').map(function (s) { return s.trim(); }).filter(String);
  return lista.length ? lista : CATEGORIAS.slice();
}

/** Grava a lista na aba Configurações (cria o item se ainda não existir) e atualiza a lista de opções da aba Serviços. */
function gravarCategorias_(lista) {
  const sh = ss_().getSheetByName('Configurações');
  const valores = linhas_('Configurações').values;
  const i = valores.findIndex(function (x) { return String(x[0]).trim() === 'categorias'; });
  if (i >= 0) sh.getRange(i + 2, 2).setValue(lista.join(', '));
  else sh.getRange(sh.getLastRow() + 1, 1, 1, 3).setValues([['categorias', lista.join(', '), 'Categorias dos serviços, na ordem do site. Mude pelo painel (Preços > Categorias).']]);
  validacaoServicos_(lista);
  esquecer_();
}

/**
 * Lista de opções da coluna Categoria (aba Serviços). Precisa vir ANTES de gravar um nome novo:
 * a planilha foi criada com uma lista fixa que RECUSA (até para o script) qualquer outro valor.
 */
function validacaoServicos_(lista) {
  try {
    const sv = ss_().getSheetByName('Serviços');
    sv.getRange(2, 2, Math.max(sv.getMaxRows() - 1, 1), 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(lista, true).setAllowInvalid(true).build());
  } catch (e) { /* planilha de teste sem validação */ }
}

/** Troca a categoria "de" por "para" nos serviços e no "o que faz" das profissionais. */
function trocarCategoriaNaPlanilha_(de, para) {
  validacaoServicos_(categorias_().concat(para ? [para] : []).concat(['Depilação', 'Manicure e pedicure']));
  const sv = linhas_('Serviços');
  sv.values.forEach(function (r, i) {
    if (String(r[1]).trim() === de) sv.sh.getRange(i + 2, 2).setValue(para);
  });
  const pf = linhas_('Profissionais');
  pf.values.forEach(function (r, i) {
    const cats = String(r[2] || '').split(',').map(function (s) { return s.trim(); }).filter(String);
    if (cats.indexOf(de) < 0) return;
    const novas = [];
    cats.forEach(function (c) { const n = c === de ? para : c; if (n && novas.indexOf(n) < 0) novas.push(n); });
    pf.sh.getRange(i + 2, 3).setValue(novas.join(', '));
  });
  esquecer_();
}

function nomeCategoria_(s) {
  const nome = texto_(s).replace(/\s+/g, ' ').slice(0, 30);
  if (nome.length < 2) throw new Error('Escreva o nome da categoria.');
  if (/,/.test(nome)) throw new Error('O nome da categoria não pode ter vírgula.');
  if (/^todas?$/i.test(nome)) throw new Error('Esse nome é reservado. Escolha outro.');
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

/**
 * d.acao: 'criar' {nome} | 'renomear' {de, para} | 'excluir' {nome, moverPara} | 'ordem' {lista}
 * Nada se perde: ao excluir uma categoria com serviços, eles vão para outra (moverPara).
 */
function salvarCategorias_(d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const lista = categorias_();
    const existe = function (n) { return lista.some(function (c) { return c.toLowerCase() === n.toLowerCase(); }); };
    if (d.acao === 'criar') {
      const nome = nomeCategoria_(d.nome);
      if (existe(nome)) throw new Error('Já existe a categoria "' + nome + '".');
      lista.push(nome);
      gravarCategorias_(lista);
      return { ok: true, mensagem: 'Categoria "' + nome + '" criada. Agora é só colocar serviços nela.' };
    }
    if (d.acao === 'renomear') {
      if (lista.indexOf(d.de) < 0) throw new Error('Categoria não encontrada. Feche e abra de novo.');
      const para = nomeCategoria_(d.para);
      if (para === d.de) return { ok: true };
      if (para.toLowerCase() !== d.de.toLowerCase() && existe(para)) throw new Error('Já existe a categoria "' + para + '". Para juntar as duas, exclua uma e mova os serviços para a outra.');
      lista[lista.indexOf(d.de)] = para;
      trocarCategoriaNaPlanilha_(d.de, para);
      gravarCategorias_(lista);
      return { ok: true, mensagem: '"' + d.de + '" agora se chama "' + para + '".' };
    }
    if (d.acao === 'excluir') {
      if (lista.indexOf(d.nome) < 0) throw new Error('Categoria não encontrada. Feche e abra de novo.');
      if (lista.length <= 1) throw new Error('Precisa ficar pelo menos uma categoria.');
      const usados = linhas_('Serviços').values.filter(function (r) { return String(r[2]).trim() && String(r[1]).trim() === d.nome; }).length;
      const soEla = linhas_('Profissionais').values.filter(function (r) {
        const cats = String(r[2] || '').split(',').map(function (s) { return s.trim(); }).filter(String);
        return String(r[1]).trim() && cats.length === 1 && cats[0] === d.nome;
      }).map(function (r) { return String(r[1]).trim(); });
      if (usados || soEla.length) {
        if (!d.moverPara || d.moverPara === d.nome || lista.indexOf(d.moverPara) < 0) {
          throw new Error('Escolha para qual categoria vão ' + (usados ? 'os ' + usados + (usados === 1 ? ' serviço' : ' serviços') : 'as profissionais') + ' de "' + d.nome + '".');
        }
        trocarCategoriaNaPlanilha_(d.nome, d.moverPara);
      } else {
        trocarCategoriaNaPlanilha_(d.nome, ''); // tira do "o que faz" de quem também faz outras coisas
      }
      lista.splice(lista.indexOf(d.nome), 1);
      gravarCategorias_(lista);
      return { ok: true, mensagem: 'Categoria "' + d.nome + '" excluída' + (usados ? '. Os serviços foram para "' + d.moverPara + '".' : '.') };
    }
    if (d.acao === 'ordem') {
      const nova = (d.lista || []).filter(function (c) { return lista.indexOf(c) >= 0; });
      if (nova.length !== lista.length) throw new Error('A lista mudou enquanto você editava. Feche e abra de novo.');
      gravarCategorias_(nova);
      return { ok: true };
    }
    throw new Error('Ação inválida.');
  } finally {
    lock.releaseLock();
  }
}

/**
 * Atualização de 30/10/2026 (roda uma vez, pelo editor do Apps Script ou sozinha no teste):
 * passa para as categorias que a Modelo pediu, sem perder nenhum serviço.
 *  - "Unhas" vira "Manicure e pedicure" (serviços e profissionais junto);
 *  - serviços de depilação que estavam em "Outros" vão para "Depilação";
 *  - categorias que ainda têm serviço (ex.: Sobrancelha) continuam, no fim da lista.
 */
function migrarCategorias() {
  esquecer_(); // lê a planilha de agora
  if (String(cfg_('categorias') || '').trim()) return 'As categorias já estavam configuradas. Nada mudou.';
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    trocarCategoriaNaPlanilha_('Unhas', 'Manicure e pedicure');
    const sv = linhas_('Serviços');
    sv.values.forEach(function (r, i) {
      if (String(r[1]).trim() === 'Outros' && /depila|virilha|axila|bu[çc]o|perna/i.test(String(r[2]))) sv.sh.getRange(i + 2, 2).setValue('Depilação');
    });
    esquecer_();
    const lista = ['Cabelo', 'Terapia capilar', 'Maquiagem', 'Manicure e pedicure', 'Depilação'];
    linhas_('Serviços').values.forEach(function (r) {
      const c = String(r[1]).trim();
      if (String(r[2]).trim() && c && lista.indexOf(c) < 0) lista.push(c); // nunca deixa um serviço sem categoria
    });
    // quem fazia "Outros" (depilação) passa a fazer "Depilação" também
    const pf = linhas_('Profissionais');
    pf.values.forEach(function (r, i) {
      const cats = String(r[2] || '').split(',').map(function (s) { return s.trim(); }).filter(String);
      if (cats.indexOf('Outros') >= 0 && cats.indexOf('Depilação') < 0) pf.sh.getRange(i + 2, 3).setValue(cats.concat(['Depilação']).join(', '));
    });
    gravarCategorias_(lista);
    return 'Pronto. Categorias: ' + lista.join(', ');
  } finally {
    lock.releaseLock();
  }
}

const hhmm_ = function (min) { return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0'); };

/** Horários livres de uma profissional num dia, para os serviços escolhidos (aba "Agendar"). Com d.comJuntos, vêm também os que já têm cliente. */
function horariosLivres_(d) {
  const prof = profissionais_().filter(function (p) { return p.id === d.prof; })[0];
  if (!prof) throw new Error('Escolha o profissional.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data || '')) throw new Error('Informe o dia.');
  const todos = servicos_();
  const servs = (d.servicos || []).map(function (id) { return todos.filter(function (s) { return s.id === id; })[0]; }).filter(Boolean);
  if (!servs.length) return [];
  const hoje = fmt_(new Date(), 'yyyy-MM-dd');
  if (d.data < hoje) return [];
  const duracao = servs.reduce(function (a, s) { return a + s.duracao; }, 0);
  const passo = Number(cfg_('intervalo_entre_horarios_min')) || 30;
  const ini = Utilities.parseDate(d.data, TZ, 'yyyy-MM-dd');
  const fim = new Date(ini.getTime() + 86400000);
  const deClientes = idsAtendimentos_();
  const ocupados = [], bloqueios = [];
  conflitos_(CalendarApp.getCalendarById(prof.agendaId), ini, fim).forEach(function (ev) {
    const faixa = ev.isAllDayEvent() ? [0, 1440]
      : [ev.getStartTime() <= ini ? 0 : toMin_(fmt_(ev.getStartTime(), 'HH:mm')), ev.getEndTime() >= fim ? 1440 : toMin_(fmt_(ev.getEndTime(), 'HH:mm'))];
    ocupados.push(faixa);
    if (!deClientes[ev.getId()]) bloqueios.push(faixa);
  });
  const agora = d.data === hoje ? toMin_(fmt_(new Date(), 'HH:mm')) : -1;
  const bate = function (lista, t) { return lista.some(function (o) { return t < o[1] && t + duracao > o[0]; }); };
  const livres = [], juntos = [];
  janelas_(prof, d.data).forEach(function (j) {
    for (let t = j[0]; t + duracao <= j[1]; t += passo) {
      if (t <= agora || bate(bloqueios, t)) continue;
      if (bate(ocupados, t)) juntos.push(hhmm_(t)); // já tem cliente: dá para marcar junto, com confirmação
      else livres.push(hhmm_(t));
    }
  });
  return d.comJuntos ? { livres: livres, juntos: juntos } : livres;
}

/** Agenda de qualquer profissional (mesmo desativada), pelo id. */
function agendaDe_(profId) {
  const r = linhas_('Profissionais').values.filter(function (x) { return String(x[1]).trim() && slug_(x[1]) === profId; })[0];
  return r ? CalendarApp.getCalendarById(String(r[3]).trim()) : null;
}

/** Passa um serviço do atendimento para outra profissional (refaz os eventos na agenda). */
function trocarProfissional_(atendToken, indice, profId, confirmar) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const f = acharLinha_(atendToken);
    if (['Confirmado', 'Em atendimento'].indexOf(f.r[AG.status]) < 0) throw new Error('Só dá para trocar o profissional de um atendimento que ainda não terminou.');
    let rot = [];
    try { rot = JSON.parse(f.r[AG.roteiro] || '[]'); } catch (e) { rot = []; }
    const passo = rot[indice];
    if (!passo || !(f.r[AG.data] instanceof Date)) throw new Error('Esse atendimento é antigo: troque direto no Google Agenda.');
    const novo = profissionais_().filter(function (p) { return p.id === profId; })[0];
    if (!novo) throw new Error('Escolha o profissional.');
    if (passo.profId === novo.id) return { ok: true };
    const serv = servicos_().filter(function (s) { return s.id === passo.servicoId || s.nome === passo.servico; })[0];
    if (serv && novo.categorias.indexOf('*') < 0 && novo.categorias.indexOf(serv.categoria) < 0) {
      throw new Error(novo.nome + ' não faz ' + serv.nome + '. Escolha outra profissional.');
    }

    const dia = fmt_(f.r[AG.data], 'yyyy-MM-dd');
    const quando = function (h) { return Utilities.parseDate(dia + ' ' + h, TZ, 'yyyy-MM-dd HH:mm'); };
    const proprios = String(f.r[AG.eventos] || '').split('|').map(function (par) { return par.split('::')[1]; });
    const conflitos = conflitos_(CalendarApp.getCalendarById(novo.agendaId), quando(passo.ini), quando(passo.fim))
      .filter(function (ev) { return proprios.indexOf(ev.getId()) < 0; });
    if (conflitos.length) {
      throw new Error(novo.nome + ' já está ocupada nesse horário: ' + descreverConflitos_(novo, conflitos) + '. Escolha outra profissional.');
    }
    const dentro = janelas_(novo, dia).some(function (j) { return toMin_(passo.ini) >= j[0] && toMin_(passo.fim) <= j[1]; });
    if (!dentro && !confirmar) {
      return { foraDoHorario: true, mensagem: 'Das ' + passo.ini + ' às ' + passo.fim + ' fica fora do horário de trabalho de ' + novo.nome + ' (expediente do estúdio ou escala).' };
    }

    // Aproveita a descrição do evento antigo (WhatsApp, valor, observação)
    let descricao = '';
    try {
      const par = String(f.r[AG.eventos] || '').split('|')[0].split('::');
      descricao = CalendarApp.getCalendarById(par[0]).getEventById(par[1]).getDescription() || '';
    } catch (e) { descricao = f.r[AG.fone] ? '📱 WhatsApp: ' + f.r[AG.fone] : ''; }
    descricao += '\n🔁 ' + passo.servico + ': passou de ' + passo.prof + ' para ' + novo.nome + ' (pelo painel).';
    const antiga = passo.prof;
    passo.profId = novo.id;
    passo.prof = novo.nome;

    // Refaz os eventos: serviços seguidos da mesma pessoa viram um evento só (igual ao site)
    apagarEventos_(f.r[AG.eventos]);
    const blocos = [];
    rot.forEach(function (p) {
      const ult = blocos[blocos.length - 1];
      if (ult && ult.profId === p.profId && ult.fim === p.ini) { ult.fim = p.fim; ult.servicos.push(p.servico); }
      else blocos.push({ profId: p.profId, prof: p.prof, ini: p.ini, fim: p.fim, servicos: [p.servico] });
    });
    const eventos = [];
    blocos.forEach(function (b) {
      const cal = agendaDe_(b.profId);
      if (!cal) return;
      const ev = cal.createEvent(f.r[AG.cliente] + ' • ' + b.servicos.join(' + '), quando(b.ini), quando(b.fim), { description: descricao });
      eventos.push(cal.getId() + '::' + ev.getId());
    });
    const nomes = blocos.map(function (b) { return b.prof; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ');
    const set = function (col, v) { f.sh.getRange(f.row, col + 1).setValue(v); };
    set(AG.prof, nomes);
    set(AG.eventos, eventos.join('|'));
    set(AG.roteiro, JSON.stringify(rot));
    return { ok: true, mensagem: passo.servico + ': ' + antiga + ' → ' + novo.nome };
  } finally {
    lock.releaseLock();
  }
}

/* =================================================================
 * PREÇOS E EQUIPE (só o perfil Dona) — o mesmo que a planilha faz, sem abrir a planilha
 * ================================================================= */

/** Primeira linha sem nome (as abas já vêm com caixas de seleção vazias) ou uma nova no fim. */
function linhaLivre_(sh, colNome) {
  const total = sh.getLastRow();
  if (total >= 2) {
    const nomes = sh.getRange(2, colNome + 1, total - 1, 1).getValues();
    for (let i = 0; i < nomes.length; i++) if (String(nomes[i][0]).trim() === '') return i + 2;
  }
  return total + 1;
}

function configSalao_(user) {
  const servicos = [];
  linhas_('Serviços').values.forEach(function (r, i) {
    if (!String(r[2]).trim()) return;
    servicos.push({
      linha: i + 2, ativo: r[0] === true, categoria: String(r[1] || 'Outros'), nome: String(r[2]).trim(), descricao: String(r[3] || ''),
      duracao: Number(r[4]) || 30, preco: r[5] === '' ? null : Number(r[5]), aPartirDe: r[6] === true,
    });
  });
  const acessos = acessos_();
  const esc = linhas_('Escala');
  const profissionais = [];
  linhas_('Profissionais').values.forEach(function (r, i) {
    if (!String(r[1]).trim()) return;
    const nome = String(r[1]).trim(), id = slug_(nome);
    const cats = String(r[2] || 'Todas').split(',').map(function (s) { return s.trim(); }).filter(String);
    const escala = [];
    let comDatas = false;
    esc.values.forEach(function (e, j) {
      if (e[0] !== true || !String(e[1]).trim() || slug_(e[1]) !== id) return;
      if (e[5] instanceof Date || e[6] instanceof Date) { comDatas = true; return; }
      escala.push({ dia: DIAS.indexOf(String(e[2]).trim()), ini: esc.display[j][3], fim: esc.display[j][4] });
    });
    // A Dona (Modelo) aparece com o login dela
    const acesso = acessos.filter(function (a) { return a.perfil === 'Profissional' && a.prof && slug_(a.prof) === id; })[0] ||
      acessos.filter(function (a) { return a.perfil === 'Dona' && a.ativo && slug_(a.prof || a.nome) === id; })[0];
    profissionais.push({
      linha: i + 2, ativo: r[0] === true, id: id, nome: nome,
      categorias: cats.some(function (c) { return /^todas?$/i.test(c); }) ? ['Todas'] : cats,
      escala: escala, escalaComDatas: comDatas, usuario: acesso ? acesso.usuario : '', dona: !!acesso && acesso.perfil === 'Dona',
      gmail: String(r[5] || '').trim(),
    });
  });
  return {
    servicos: servicos, profissionais: profissionais, categorias: categorias_(), dias: DIAS, painelUrl: PAINEL_URL,
    horario: horarioSalao_(),
    // Logins que não são de profissional (Dona, Administrador, Recepção). O de suporte do desenvolvedor não aparece na lista.
    acessos: acessos.filter(function (a) { return a.usuario && a.perfil !== 'Profissional' && (ACESSOS_OCULTOS.indexOf(a.usuario) < 0 || (!!user && a.usuario === user.usuario)); })
      .map(function (a) { return { usuario: a.usuario, nome: a.nome, perfil: a.perfil, ativo: a.ativo, eu: !!user && a.usuario === user.usuario }; }),
  };
}

/** "8:30" → "08:30"; vazio ou inválido → "". */
function hhmm2_(t) {
  const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? (m[1].length < 2 ? '0' : '') + m[1] + ':' + m[2] : '';
}

/** Horário de funcionamento do salão (aba Horários), de segunda a domingo. */
function horarioSalao_() {
  const h = linhas_('Horários');
  const porDia = {};
  h.values.forEach(function (r, i) {
    const idx = DIAS.indexOf(String(r[0]).trim());
    if (idx < 0 || porDia[idx]) return;
    const d = h.display[i];
    porDia[idx] = { dia: idx, nome: DIAS[idx], aberto: r[1] === true, abre: hhmm2_(d[2]), fecha: hhmm2_(d[3]), pausaIni: hhmm2_(d[4]), pausaFim: hhmm2_(d[5]) };
  });
  return [1, 2, 3, 4, 5, 6, 0].map(function (i) {
    return porDia[i] || { dia: i, nome: DIAS[i], aberto: false, abre: '', fecha: '', pausaIni: '', pausaFim: '' };
  });
}

/**
 * Salva o horário de funcionamento (a Dona ou o Administrador mudam pelo painel, em "Horário").
 * O site e os horários livres passam a seguir o novo horário. Atendimentos já marcados continuam valendo:
 * devolve os que ficaram fora do horário novo, para a recepção remarcar se precisar.
 */
function salvarHorarioSalao_(lista) {
  if (!Array.isArray(lista) || !lista.length) throw new Error('Nada para salvar.');
  const ok = /^([01]\d|2[0-3]):[0-5]\d$/;
  const limpos = lista.map(function (x) {
    const dia = Number(x.dia);
    if (!(dia >= 0 && dia <= 6)) throw new Error('Dia inválido.');
    const nome = DIAS[dia];
    if (!x.aberto) return { dia: dia, aberto: false, abre: '', fecha: '', pausaIni: '', pausaFim: '' };
    const abre = hhmm2_(x.abre), fecha = hhmm2_(x.fecha), pi = hhmm2_(x.pausaIni), pf = hhmm2_(x.pausaFim);
    if (!ok.test(abre) || !ok.test(fecha)) throw new Error(nome + ': informe a hora que abre e a que fecha.');
    if (fecha <= abre) throw new Error(nome + ': a hora de fechar precisa ser depois da hora de abrir.');
    if (!!pi !== !!pf) throw new Error(nome + ': para o intervalo, informe o começo e o fim (ou deixe os dois em branco).');
    if (pi && !(abre < pi && pi < pf && pf < fecha)) throw new Error(nome + ': o intervalo precisa ficar dentro do horário (depois de abrir e antes de fechar).');
    return { dia: dia, aberto: true, abre: abre, fecha: fecha, pausaIni: pi, pausaFim: pf };
  });

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const antes = {};
    horarioSalao_().forEach(function (x) { antes[x.dia] = [x.aberto, x.abre, x.fecha, x.pausaIni, x.pausaFim].join('|'); });
    const h = linhas_('Horários');
    limpos.forEach(function (x) {
      const i = h.values.findIndex(function (r) { return DIAS.indexOf(String(r[0]).trim()) === x.dia; });
      const linha = i >= 0 ? i + 2 : linhaLivre_(h.sh, 0);
      h.sh.getRange(linha, 1, 1, 6).setValues([[DIAS[x.dia], x.aberto, x.abre, x.fecha, x.pausaIni, x.pausaFim]]);
    });
    esquecer_();

    // Atendimentos marcados daqui para frente que ficaram fora do horário novo (só aviso; nada é desmarcado).
    // Só olha os dias que mudaram.
    const novo = {};
    limpos.forEach(function (x) { if (antes[x.dia] !== [x.aberto, x.abre, x.fecha, x.pausaIni, x.pausaFim].join('|')) novo[x.dia] = x; });
    const agora = new Date();
    const fora = [];
    linhas_('Agendamentos').values.forEach(function (r) {
      if (r[AG.status] !== 'Confirmado' || !(r[AG.data] instanceof Date) || r[AG.data] < agora) return;
      const wd = Number(fmt_(r[AG.data], 'u')) % 7;
      const x = novo[wd];
      if (!x) return;
      let rot = [];
      try { rot = JSON.parse(r[AG.roteiro] || '[]'); } catch (e) { rot = []; }
      const ini = fmt_(r[AG.data], 'HH:mm'), fim = rot.length ? rot[rot.length - 1].fim : ini;
      const dentro = x.aberto && ini >= x.abre && fim <= x.fecha && !(x.pausaIni && ini < x.pausaFim && fim > x.pausaIni);
      if (!dentro) fora.push(fmt_(r[AG.data], 'dd/MM') + ' às ' + ini + ' (' + String(r[AG.cliente]) + ')');
    });
    return { ok: true, fora: fora };
  } finally {
    lock.releaseLock();
  }
}

/** Qualquer pessoa troca a própria senha (pede a atual). A sessão dela continua aberta; as outras caem. */
function trocarMinhaSenha_(user, token, atual, nova) {
  nova = String(nova || '');
  if (nova.length < 6) throw new Error('A senha nova precisa ter pelo menos 6 caracteres.');
  const a = acessos_().filter(function (x) { return x.usuario === user.usuario; })[0];
  if (!a || a.senha.indexOf('$') < 0 || hashSenha_(String(atual || ''), a.senha.split('$')[0]) !== a.senha) throw new Error('A senha atual não confere.');
  const hash = hashSenha_(nova, Utilities.getUuid().slice(0, 8));
  linhas_('Acessos').sh.getRange(a.linha, 6).setValue(hash);
  const props = PropertiesService.getScriptProperties();
  const s = JSON.parse(props.getProperty('s_' + token));
  s.fp = hash.slice(-16);
  props.setProperty('s_' + token, JSON.stringify(s));
  return { ok: true };
}

/**
 * Exclui alguém da equipe: some do site, do painel e da escala, e o login dela para de funcionar.
 * O histórico de atendimentos (aba Agendamentos) e a agenda dela no Google ficam guardados
 * (o compartilhamento com o Gmail dela é desfeito).
 * Não exclui a Dona nem quem ainda tem cliente marcada.
 */
function excluirProfissional_(profId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const prof = linhas_('Profissionais');
    const i = prof.values.findIndex(function (r) { return String(r[1]).trim() && slug_(r[1]) === profId; });
    if (i < 0) throw new Error('Profissional não encontrado. Feche e abra de novo.');
    const nome = String(prof.values[i][1]).trim();
    const acessos = acessos_();
    if (acessos.some(function (a) { return a.perfil === 'Dona' && slug_(a.prof || a.nome) === profId; })) {
      throw new Error('O cadastro do titular não pode ser excluído.');
    }
    const futuros = atendimentosFuturos_(profId);
    if (futuros) throw new Error(nome + ' tem ' + futuros + (futuros === 1 ? ' atendimento marcado' : ' atendimentos marcados') + ' de hoje em diante. Troque a profissional (ou cancele) antes de excluir.');

    compartilharAgenda_(String(prof.values[i][3]).trim(), '', String(prof.values[i][5] || '').trim());
    prof.sh.getRange(i + 2, 1, 1, 6).setValues([[false, '', '', '', '', '']]);
    const esc = linhas_('Escala');
    esc.values.forEach(function (r, j) {
      if (String(r[1]).trim() && slug_(r[1]) === profId) esc.sh.getRange(j + 2, 1, 1, 7).setValues([[false, '', '', '', '', '', '']]);
    });
    acessos.forEach(function (a) {
      if (a.perfil === 'Profissional' && a.prof && slug_(a.prof) === profId) {
        linhas_('Acessos').sh.getRange(a.linha, 1, 1, 7).setValues([[false, '', '', '', '', '', '']]);
      }
    });
    esquecer_();
    return { ok: true, nome: nome };
  } finally {
    lock.releaseLock();
  }
}

/** Usuário sem acento, espaço ou símbolo ("Maria Clara" → "mariaclara"). */
function limparUsuario_(u) {
  return String(u || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9._]/g, '');
}

/** Cria um login de Administrador ou Recepção (os das profissionais são criados no cadastro delas). */
function criarAcesso_(d) {
  const nome = texto_(d.nome).replace(/\s+/g, ' ').slice(0, 40);
  if (nome.length < 2) throw new Error('Informe o nome.');
  if (PERFIS_ACESSO.indexOf(d.perfil) < 0) throw new Error('Escolha o tipo de acesso.');
  const usuario = limparUsuario_(d.usuario);
  if (usuario.length < 2) throw new Error('Informe o usuário (só letras e números, sem espaço).');
  const senha = String(d.senha || '');
  if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (acessos_().some(function (a) { return a.usuario === usuario; })) throw new Error('O usuário "' + usuario + '" já existe. Escolha outro.');
    const sh = ss_().getSheetByName('Acessos');
    sh.getRange(linhaLivre_(sh, 2), 1, 1, 7).setValues([[true, nome, usuario, d.perfil, '', hashSenha_(senha, Utilities.getUuid().slice(0, 8)), '']]);
    // A lista de perfis da planilha (criada antes do Administrador existir) passa a aceitar o perfil novo
    try {
      sh.getRange(2, 4, Math.max(sh.getMaxRows() - 1, 1), 1).setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInList(['Dona', 'Recepção', 'Profissional', 'Administrador'], true).setAllowInvalid(false).build());
    } catch (e) { /* só a aparência da planilha */ }
    esquecer_();
    return { ok: true, nome: nome, usuario: usuario };
  } finally {
    lock.releaseLock();
  }
}

/** Exclui um login de Administrador ou Recepção (nunca o da Dona, nem o próprio). */
function excluirAcesso_(user, usuario) {
  usuario = String(usuario || '').toLowerCase();
  if (usuario === user.usuario) throw new Error('Você não pode excluir o seu próprio acesso.');
  const a = acessos_().filter(function (x) { return x.usuario === usuario && PERFIS_ACESSO.indexOf(x.perfil) >= 0; })[0];
  if (!a) throw new Error('Usuário não encontrado.');
  linhas_('Acessos').sh.getRange(a.linha, 1, 1, 7).setValues([[false, '', '', '', '', '', '']]);
  esquecer_();
  return { ok: true, nome: a.nome };
}

/**
 * Troca a senha de outra pessoa (Recepção, Administrador ou Dona) — a das profissionais é pelo "Editar" da Equipe.
 * A senha da Dona só o Administrador redefine (é o socorro se a Modelo esquecer). A própria é em "Trocar minha senha".
 */
function trocarSenhaAcesso_(user, usuario, nova) {
  nova = String(nova || '');
  if (nova.length < 6) throw new Error('A senha nova precisa ter pelo menos 6 caracteres.');
  usuario = String(usuario || '').toLowerCase();
  if (usuario === user.usuario) throw new Error('Para a sua senha, use "Trocar minha senha".');
  const a = acessos_().filter(function (x) { return x.usuario === usuario && x.perfil !== 'Profissional'; })[0];
  if (!a) throw new Error('Usuário não encontrado.');
  if (a.perfil === 'Dona' && user.perfil !== 'Administrador') throw new Error('Usuário não encontrado.');
  linhas_('Acessos').sh.getRange(a.linha, 6).setValue(hashSenha_(nova, Utilities.getUuid().slice(0, 8)));
  esquecer_();
  return { ok: true };
}

/**
 * Compartilha a agenda da profissional com o Gmail dela (só para ver), para os horários aparecerem
 * no app Google Agenda do celular dela. Usa o serviço avançado "Calendar" (appsscript.json).
 * Devolve '' quando deu certo ou um aviso (nunca impede o cadastro).
 */
function compartilharAgenda_(agendaId, novo, antigo) {
  novo = String(novo || '').trim().toLowerCase();
  antigo = String(antigo || '').trim().toLowerCase();
  if (!agendaId || novo === antigo) return '';
  if (typeof Calendar === 'undefined' || !Calendar.Acl) return 'O compartilhamento da agenda não está ativado no painel.';
  try {
    if (antigo) {
      try { Calendar.Acl.remove(agendaId, 'user:' + antigo); } catch (e) { /* já não estava compartilhada */ }
    }
    if (novo) Calendar.Acl.insert({ role: 'reader', scope: { type: 'user', value: novo } }, agendaId, { sendNotifications: true });
    return '';
  } catch (e) {
    return 'Não consegui compartilhar a agenda com ' + novo + ' (' + String(e && e.message || e).slice(0, 120) + '). Confira o Gmail e tente de novo.';
  }
}

function salvarServico_(d) {
  const categoria = String(d.categoria || '');
  if (categorias_().indexOf(categoria) < 0) throw new Error('Escolha a categoria.');
  const duracao = Math.round(Number(d.duracao));
  if (!(duracao >= 5 && duracao <= 600)) throw new Error('A duração precisa ficar entre 5 e 600 minutos.');
  let preco = d.preco === '' || d.preco === null || d.preco === undefined ? '' : Number(String(d.preco).replace(',', '.'));
  if (preco !== '' && (isNaN(preco) || preco < 0)) throw new Error('Confira o preço.');
  if (preco !== '') preco = Math.round(preco * 100) / 100;

  const sh = ss_().getSheetByName('Serviços');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (d.linha) {
      const atual = sh.getRange(d.linha, 1, 1, 7).getValues()[0];
      if (String(atual[2]).trim() !== d.nome) throw new Error('A planilha mudou enquanto você editava. Feche e abra de novo.');
      const descricao = d.descricao === undefined ? atual[3] : texto_(d.descricao).slice(0, 140);
      sh.getRange(d.linha, 1, 1, 7).setValues([[d.ativo !== false, categoria, atual[2], descricao, duracao, preco, d.aPartirDe === true]]);
    } else {
      const nome = texto_(d.nome).replace(/\s+/g, ' ').slice(0, 60);
      if (nome.length < 2) throw new Error('Informe o nome do serviço.');
      const existe = linhas_('Serviços').values.some(function (r) { return String(r[2]).trim() && slug_(r[2]) === slug_(nome); });
      if (existe) throw new Error('Já existe um serviço chamado "' + nome + '".');
      sh.getRange(linhaLivre_(sh, 2), 1, 1, 7).setValues([[true, categoria, nome, texto_(d.descricao).slice(0, 140), duracao, preco, d.aPartirDe === true]]);
    }
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function obterOuCriarAgenda_(nomeProf) {
  const nome = PREFIXO_AGENDA + nomeProf;
  const existentes = CalendarApp.getCalendarsByName(nome);
  return existentes.length ? existentes[0] : CalendarApp.createCalendar(nome, { timeZone: TZ });
}

/** Atendimentos de hoje em diante que ainda têm essa profissional. */
function atendimentosFuturos_(profId) {
  const hoje = fmt_(new Date(), 'yyyy-MM-dd');
  return linhas_('Agendamentos').values.filter(function (r) {
    if (['Confirmado', 'Em atendimento'].indexOf(r[AG.status]) < 0 || !(r[AG.data] instanceof Date) || fmt_(r[AG.data], 'yyyy-MM-dd') < hoje) return false;
    let rot = [];
    try { rot = JSON.parse(r[AG.roteiro] || '[]'); } catch (e) { rot = []; }
    return rot.some(function (p) { return p.profId === profId; }) ||
      String(r[AG.prof]).split(',').map(function (n) { return slug_(n.trim()); }).indexOf(profId) >= 0;
  }).length;
}

/** Confere usuário e senha antes de criar qualquer coisa. */
function validarAcesso_(nomeProf, usuario, senha) {
  const existente = acessos_().filter(function (a) { return a.perfil === 'Profissional' && a.prof && slug_(a.prof) === slug_(nomeProf); })[0];
  senha = String(senha || '');
  if (senha && senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
  if (existente) return senha ? { linha: existente.linha, senha: senha } : null;
  usuario = limparUsuario_(usuario);
  if (!usuario && !senha) return null;
  if (!usuario) throw new Error('Informe o usuário para o acesso ao painel.');
  if (!senha) throw new Error('Informe a senha para o acesso ao painel.');
  if (acessos_().some(function (a) { return a.usuario === usuario; })) throw new Error('O usuário "' + usuario + '" já existe. Escolha outro.');
  return { usuario: usuario, senha: senha };
}

function salvarProfissional_(d) {
  const gmail = d.gmail === undefined ? undefined : String(d.gmail || '').trim().toLowerCase().slice(0, 120);
  if (gmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(gmail)) throw new Error('Confira o Gmail (ou deixe em branco).');
  const todasCats = categorias_();
  const cats = (d.categorias || []).filter(function (c) { return todasCats.indexOf(c) >= 0; });
  if (!d.todas && !cats.length) throw new Error('Marque o que ela faz.');
  const catsTxt = d.todas ? 'Todas' : cats.join(', ');
  let escala = null; // null = trabalha em todo o horário do salão
  if (d.escala) {
    escala = d.escala.filter(function (e) { return e && e.dia >= 0 && e.dia <= 6; });
    if (!escala.length) throw new Error('Marque pelo menos um dia de trabalho.');
    escala.forEach(function (e) {
      if (!/^\d{2}:\d{2}$/.test(e.ini || '') || !/^\d{2}:\d{2}$/.test(e.fim || '') || e.fim <= e.ini) {
        throw new Error('Confira o horário de ' + DIAS[e.dia] + ': o fim precisa ser depois do início.');
      }
    });
  }

  const sh = ss_().getSheetByName('Profissionais');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let nome, agendaId, gmailAntigo = '';
    if (d.linha) {
      const atual = sh.getRange(d.linha, 1, 1, 6).getValues()[0];
      agendaId = String(atual[3]).trim();
      gmailAntigo = String(atual[5] || '').trim();
      nome = String(atual[1]).trim();
      if (slug_(nome) !== d.id) throw new Error('A planilha mudou enquanto você editava. Feche e abra de novo.');
      if (d.ativo === false && atual[0] === true) {
        const futuros = atendimentosFuturos_(d.id);
        if (futuros) throw new Error(nome + ' tem ' + futuros + (futuros === 1 ? ' atendimento marcado' : ' atendimentos marcados') + ' de hoje em diante. Abra cada um e troque a profissional (ou cancele) antes de desativar.');
      }
    } else {
      nome = texto_(d.nome).replace(/\s+/g, ' ').slice(0, 40);
      if (nome.length < 2) throw new Error('Informe o nome do profissional.');
      if (linhas_('Profissionais').values.some(function (r) { return String(r[1]).trim() && slug_(r[1]) === slug_(nome); })) {
        throw new Error('Já existe um profissional chamado "' + nome + '".');
      }
    }
    const acesso = validarAcesso_(nome, d.usuario, d.senha);
    if (!d.linha && !acesso) throw new Error('Crie o usuário e a senha para entrar no painel.');

    let linha = d.linha;
    if (d.linha) {
      sh.getRange(d.linha, 1).setValue(d.ativo !== false);
      sh.getRange(d.linha, 3).setValue(catsTxt);
    } else {
      const cal = obterOuCriarAgenda_(nome);
      agendaId = cal.getId();
      linha = linhaLivre_(sh, 1);
      sh.getRange(linha, 1, 1, 5).setValues([[true, nome, catsTxt, agendaId, '']]);
    }
    // Gmail dela: a agenda aparece no Google Agenda do celular (coluna F)
    let aviso = '';
    if (gmail !== undefined && gmail !== gmailAntigo.toLowerCase()) {
      if (!String(sh.getRange(1, 6).getValues()[0][0]).trim()) sh.getRange(1, 6).setValue('Gmail da profissional (agenda no celular)');
      aviso = compartilharAgenda_(agendaId, gmail, gmailAntigo);
      if (!aviso) sh.getRange(linha, 6).setValue(gmail);
    }

    // Escala: troca só as linhas SEM data dela (as com "Válido de/até" ficam como estão)
    const esc = ss_().getSheetByName('Escala');
    linhas_('Escala').values.forEach(function (r, i) {
      if (String(r[1]).trim() && slug_(r[1]) === slug_(nome) && !(r[5] instanceof Date) && !(r[6] instanceof Date)) {
        esc.getRange(i + 2, 1, 1, 7).setValues([[false, '', '', '', '', '', '']]);
      }
    });
    (escala || []).forEach(function (e) {
      esc.getRange(linhaLivre_(esc, 1), 1, 1, 7).setValues([[true, nome, DIAS[e.dia], e.ini, e.fim, '', '']]);
    });

    if (acesso) {
      const ac = ss_().getSheetByName('Acessos');
      const hash = hashSenha_(acesso.senha, Utilities.getUuid().slice(0, 8));
      if (acesso.linha) ac.getRange(acesso.linha, 6).setValue(hash);
      else ac.getRange(linhaLivre_(ac, 2), 1, 1, 7).setValues([[true, nome, acesso.usuario, 'Profissional', nome, hash, '']]);
    }
    esquecer_();
    return { ok: true, nome: nome, usuario: acesso && acesso.usuario ? acesso.usuario : '', aviso: aviso, gmail: aviso ? gmailAntigo : (gmail === undefined ? gmailAntigo : gmail) };
  } finally {
    lock.releaseLock();
  }
}

/* =================================================================
 * LOGIN (usuário e senha da aba "Acessos")
 * ================================================================= */

const SESSAO_HORAS = 12;          // sem "manter conectado"
const SESSAO_LEMBRAR_DIAS = 30;   // com "manter conectado neste aparelho"
const MAX_TENTATIVAS = 5;
const BLOQUEIO_MIN = 15;

/**
 * Embaralha a senha (a planilha nunca guarda a senha de verdade).
 * ⚠️ Esta função é IDÊNTICA à do Setup.gs da planilha — se mudar uma, mude a outra.
 */
function hashSenha_(senha, salt) {
  let h = salt + '|' + senha;
  for (let i = 0; i < 300; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8));
  }
  return salt + '$' + h;
}

function acessos_() {
  const l = linhas_('Acessos');
  return l.values.map(function (r, i) {
    return { linha: i + 2, ativo: r[0] === true, nome: String(r[1] || ''), usuario: String(r[2] || '').toLowerCase(), perfil: String(r[3] || ''), prof: String(r[4] || ''), senha: String(r[5] || '') };
  });
}

function erroSessao_() {
  return new Error('SESSAO: Sua sessão terminou. Entre de novo.');
}

/** Entrar: devolve um token de sessão. */
function entrar(usuario, senha, lembrar) {
  usuario = String(usuario || '').trim().toLowerCase();
  senha = String(senha || '');
  if (!usuario || !senha) throw new Error('Informe usuário e senha.');
  esquecer_();
  const cache = CacheService.getScriptCache();
  const chave = 'falhas_' + usuario;
  const falhas = Number(cache.get(chave) || 0);
  if (falhas >= MAX_TENTATIVAS) throw new Error('Muitas tentativas erradas. Aguarde ' + BLOQUEIO_MIN + ' minutos e tente de novo.');

  const a = acessos_().filter(function (x) { return x.usuario === usuario && x.ativo; })[0];
  const ok = a && a.senha.indexOf('$') > 0 && hashSenha_(senha, a.senha.split('$')[0]) === a.senha;
  if (!ok) {
    cache.put(chave, String(falhas + 1), BLOQUEIO_MIN * 60);
    const resta = MAX_TENTATIVAS - falhas - 1;
    throw new Error('Usuário ou senha incorretos.' + (resta > 0 && resta <= 2 ? ' Restam ' + resta + ' tentativa(s).' : ''));
  }
  cache.remove(chave);

  const props = PropertiesService.getScriptProperties();
  const agora = Date.now();
  // limpa sessões vencidas
  const todas = props.getProperties();
  Object.keys(todas).forEach(function (k) {
    if (k.indexOf('s_') !== 0) return;
    try { if (JSON.parse(todas[k]).exp < agora) props.deleteProperty(k); } catch (e) { props.deleteProperty(k); }
  });
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const exp = agora + (lembrar ? SESSAO_LEMBRAR_DIAS * 86400000 : SESSAO_HORAS * 3600000);
  props.setProperty('s_' + token, JSON.stringify({ u: usuario, fp: a.senha.slice(-16), exp: exp }));
  try { linhas_('Acessos').sh.getRange(a.linha, 7).setValue(new Date()); } catch (e) { /* não é essencial */ }
  return { token: token, nome: a.nome, perfil: a.perfil };
}

function sair(token) {
  if (token) PropertiesService.getScriptProperties().deleteProperty('s_' + token);
  return true;
}

/** Confere a sessão; se a senha foi trocada ou o acesso desativado, a sessão cai na hora. */
function sessao_(token) {
  esquecer_(); // toda chamada começa lendo a planilha de novo
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw erroSessao_();
  const props = PropertiesService.getScriptProperties();
  const bruto = props.getProperty('s_' + token);
  if (!bruto) throw erroSessao_();
  const s = JSON.parse(bruto);
  const a = acessos_().filter(function (x) { return x.usuario === s.u; })[0];
  if (s.exp < Date.now() || !a || !a.ativo || a.senha.slice(-16) !== s.fp) {
    props.deleteProperty('s_' + token);
    throw erroSessao_();
  }
  return { usuario: a.usuario, nome: a.nome, perfil: a.perfil, profId: a.prof ? slug_(a.prof) : '' };
}

/** Profissional só mexe no que é dela. */
function exigirDono_(user, profId) {
  if (user.perfil === 'Profissional' && profId !== user.profId) throw new Error('Você só pode mexer na sua própria agenda.');
}

function atendimentoDaUsuaria_(user, atendToken) {
  if (user.perfil !== 'Profissional') return;
  if (!daProfissional_(acharLinha_(atendToken).r, user.profId)) throw new Error('Esse atendimento não é seu.');
}

/* ---------- Funções que a tela chama (todas exigem login) ---------- */

function painelDia(token, dateStr) {
  const user = sessao_(token);
  // Primeira vez depois da atualização de 30/10/2026: passa para as categorias novas (só uma vez)
  if (!String(cfg_('categorias') || '').trim()) {
    try { migrarCategorias(); } catch (e) { console.warn('Migração das categorias: ' + e); } // nunca impede o painel de abrir
    esquecer_();
  }
  return painelDia_(dateStr, user);
}
/** Vários dias de uma vez (até 7), lendo a planilha uma vez só. A tela usa para deixar os dias vizinhos prontos. */
function painelDias(token, datas) {
  const user = sessao_(token);
  return (Array.isArray(datas) ? datas : []).slice(0, 7).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); })
    .map(function (d) { return painelDia_(d, user); });
}
function contagemMes(token, mes) {
  return contagemMes_(mes, sessao_(token));
}
function clientes(token) {
  sessao_(token);
  return clientes_();
}
function atualizarAtendimento(token, atendToken, campos) {
  atendimentoDaUsuaria_(sessao_(token), atendToken);
  return atualizarAtendimento_(atendToken, campos);
}
function salvarDetalhes(token, atendToken, d) {
  atendimentoDaUsuaria_(sessao_(token), atendToken);
  return salvarDetalhes_(atendToken, d);
}
function criarEncaixe(token, d) {
  exigirDono_(sessao_(token), d.prof);
  return criarEncaixe_(d);
}
function criarBloqueio(token, d) {
  exigirDono_(sessao_(token), d.prof);
  return criarBloqueio_(d);
}
function removerBloqueio(token, agendaId, eventoId) {
  const user = sessao_(token);
  const p = profissionais_().filter(function (x) { return x.agendaId === agendaId; })[0];
  exigirDono_(user, p ? p.id : '');
  return removerBloqueio_(agendaId, eventoId);
}
function horariosLivres(token, d) {
  exigirDono_(sessao_(token), d.prof);
  return horariosLivres_(d);
}
function trocarProfissional(token, atendToken, indice, profId, confirmar) {
  if (sessao_(token).perfil === 'Profissional') throw new Error('Só o titular, o administrador ou a recepção podem trocar o profissional.');
  return trocarProfissional_(atendToken, indice, profId, confirmar);
}

/** Preços, equipe e acessos: só quem tem acesso total (Dona ou Administrador). */
function exigirDona_(user) {
  if (TOTAL.indexOf(user.perfil) < 0) throw new Error('Só o titular ou o administrador podem mudar serviços, equipe e acessos.');
}
function configSalao(token) {
  const user = sessao_(token);
  exigirDona_(user);
  return configSalao_(user);
}
function salvarServico(token, d) {
  exigirDona_(sessao_(token));
  return salvarServico_(d);
}
function salvarCategorias(token, d) {
  exigirDona_(sessao_(token));
  return salvarCategorias_(d);
}
function salvarHorarioSalao(token, lista) {
  exigirDona_(sessao_(token));
  return salvarHorarioSalao_(lista);
}
function salvarProfissional(token, d) {
  exigirDona_(sessao_(token));
  return salvarProfissional_(d);
}
function excluirProfissional(token, profId) {
  exigirDona_(sessao_(token));
  return excluirProfissional_(profId);
}
function criarAcesso(token, d) {
  exigirDona_(sessao_(token));
  return criarAcesso_(d);
}
function excluirAcesso(token, usuario) {
  const user = sessao_(token);
  exigirDona_(user);
  return excluirAcesso_(user, usuario);
}
function trocarSenhaAcesso(token, usuario, nova) {
  const user = sessao_(token);
  exigirDona_(user);
  return trocarSenhaAcesso_(user, usuario, nova);
}
/** Qualquer pessoa logada troca a própria senha. */
function trocarMinhaSenha(token, atual, nova) {
  return trocarMinhaSenha_(sessao_(token), token, atual, nova);
}

/* =================================================================
 * UTILITÁRIOS
 * ================================================================= */

function fmt_(d, p) {
  return Utilities.formatDate(d, TZ, p);
}
/**
 * Texto que vai para a planilha: tira =, +, - e @ do começo, para o Planilhas não tratar como fórmula
 * (alguém poderia agendar com o "nome" =IMPORTDATA(...) e a fórmula rodaria dentro da planilha do salão).
 */
function texto_(s) {
  return String(s == null ? '' : s).replace(/^[\s=+\-@]+/, '').trim();
}

function slug_(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

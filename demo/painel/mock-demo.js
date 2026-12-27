// Painel de DEMONSTRAÇÃO da Freguesia: o painel de verdade (Painel.gs) rodando no navegador, sem o Google.
// Negócio fictício "Urucum Beauty" (cabelo, unhas, barbearia e maquiagem), com clientes fictícios.
// O que a pessoa muda fica SALVO NESTE NAVEGADOR (localStorage): F5, fechar e abrir de novo, e continua lá.
// "Restaurar exemplo" apaga o que foi salvo e volta aos dados iniciais.
(function () {
  const CHAVE = 'freguesia-demo-painel-v3'; // v3: Urucum Beauty, com fotos da equipe e descrição dos serviços
  const OFF = -3 * 3600e3;
  const pad = (n) => String(n).padStart(2, '0');
  window.Utilities = {
    parseDate(s) {
      const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?$/);
      return new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) - OFF);
    },
    formatDate(d, tz, p) {
      const x = new Date(d.getTime() + OFF);
      const map = { yyyy: x.getUTCFullYear(), MM: pad(x.getUTCMonth() + 1), dd: pad(x.getUTCDate()), HH: pad(x.getUTCHours()), mm: pad(x.getUTCMinutes()), u: x.getUTCDay() || 7, d: x.getUTCDate(), M: x.getUTCMonth() + 1 };
      return p.split(/('[^']*')/).map((part) => (part.startsWith("'") ? part.slice(1, -1) : part.replace(/yyyy|MM|dd|HH|mm|u|d|M/g, (k) => map[k]))).join('');
    },
    getUuid: () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)),
  };
  const U = window.Utilities;
  const uuid = () => U.getUuid().replace(/-/g, '');
  const hoje = U.formatDate(new Date(), '', 'yyyy-MM-dd');
  const at = (h) => U.parseDate(hoje + ' ' + h);

  // ---------- estado: agendas, planilha, propriedades e cache (tudo isso é salvo) ----------
  const estado = { n: 0, cals: {}, sheets: {}, props: {}, cache: {} };
  window.__DEMO_PROPS = estado.props;
  window.__DEMO_CACHE = estado.cache;

  function wrap(ev, lista) {
    return {
      getId: () => ev.id, getTitle: () => ev.t, getDescription: () => ev.d || '', isAllDayEvent: () => !!ev.allDay,
      getStartTime: () => new Date(ev.s), getEndTime: () => new Date(ev.e),
      deleteEvent: () => lista.splice(lista.indexOf(ev), 1),
    };
  }
  function cal(id) {
    const l = estado.cals[id];
    return {
      getId: () => id,
      getEvents: (a, b) => l.filter((e) => e.s < b.getTime() && e.e > a.getTime()).sort((x, y) => x.s - y.s).map((e) => wrap(e, l)),
      createEvent: (t, s, e, o) => { const ev = { id: 'ev' + ++estado.n + '@demo', t, s: s.getTime(), e: e.getTime(), d: (o && o.description) || '' }; l.push(ev); return wrap(ev, l); },
      createAllDayEvent: (t, d, fim) => { const ev = { id: 'ev' + ++estado.n + '@demo', t, s: d.getTime(), e: fim ? fim.getTime() : d.getTime() + 864e5, allDay: true }; l.push(ev); return wrap(ev, l); },
      getEventById: (id) => { const e = l.find((x) => x.id === id); return e ? wrap(e, l) : null; },
    };
  }
  window.CalendarApp = {
    getCalendarById: (id) => (estado.cals[id] ? cal(id) : null),
    getCalendarsByName: () => [],
    createCalendar: () => { const id = 'cal' + ++estado.n; estado.cals[id] = []; return cal(id); },
  };
  window.Calendar = { Acl: { insert() {}, remove() {} } };

  // ---------- dados iniciais da Urucum Beauty ----------
  const PROFS = [['Bia Souza', 'calB', 'Cabelo, Maquiagem'], ['Carla Nunes', 'calC', 'Unhas'], ['Rafael Lima', 'calR', 'Barbearia']];
  const SERV = [ // [categoria, nome, minutos, preço, profissional, descrição]
    ['Cabelo', 'Corte feminino', 60, 90, 'Bia Souza', 'Conversa no espelho, lavagem e finalização'], ['Cabelo', 'Escova', 45, 60, 'Bia Souza', 'Lisa ou com movimento'], ['Cabelo', 'Coloração', 120, 220, 'Bia Souza', 'Raiz, mechas ou cor inteira'],
    ['Maquiagem', 'Maquiagem social', 60, 150, 'Bia Souza', 'Pele leve, feita para durar a festa'],
    ['Unhas', 'Manicure', 40, 40, 'Carla Nunes', 'Cutícula, lixa e esmalte'], ['Unhas', 'Pedicure', 50, 45, 'Carla Nunes', 'Com escalda-pés'], ['Unhas', 'Mão e pé', 90, 80, 'Carla Nunes', 'Os dois na mesma cadeira'],
    ['Barbearia', 'Corte masculino', 30, 50, 'Rafael Lima', 'Máquina, tesoura e acabamento na navalha'], ['Barbearia', 'Barba', 30, 40, 'Rafael Lima', 'Toalha quente e desenho pelo rosto'], ['Barbearia', 'Corte e barba', 60, 85, 'Rafael Lima', 'O combo do Rafael'],
  ];
  // nomes e telefones FICTÍCIOS (DDD 11, números que não existem: 9 0000-xxxx)
  const POOL = ['Ana Martins', 'Juliana Rocha', 'Fernanda Lima', 'Patrícia Alves', 'Camila Ribeiro', 'Luana Prado', 'Marina Costa', 'Gabriela Dias',
    'Lucas Wagner', 'Tiago Reis', 'Marcos Vieira', 'Pedro Becker', 'Renata Moura', 'Sofia Teixeira', 'Bruno Farias', 'Helena Duarte']
    .map((nome, i) => [nome, '1190000' + String(1000 + i * 37).slice(-4), i % 3 ? '' : nome.split(' ')[0].toLowerCase() + '@exemplo.com']);
  const hh = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  const calDe = (prof) => PROFS.find((p) => p[0] === prof)[1];

  function semear() {
    estado.n = 0; estado.cals = { calB: [], calC: [], calR: [] };
    Object.keys(estado.props).forEach((k) => delete estado.props[k]);
    Object.keys(estado.cache).forEach((k) => delete estado.cache[k]);
    const linhas = [['h']];
    for (let off = -30; off <= 21; off++) {
      const dia = new Date(Date.now() + off * 864e5);
      const wd = Number(U.formatDate(dia, '', 'u')) % 7;
      if (wd === 0) continue; // domingo: fechado
      const iso = U.formatDate(dia, '', 'yyyy-MM-dd');
      PROFS.forEach(([prof], pi) => {
        let ini = off > 0 ? 9 * 60 + (Math.abs(off * 3 + pi * 5) % 14) * 30 : 9 * 60 + pi * 30; // daqui para frente, os horários marcados se espalham pelo dia
        const qtd = off <= 0 ? 3 + (Math.abs(off * 7 + pi * 3) % 4) : (Math.abs(off * 5 + pi * 2) % 4 === 0 ? 2 : Math.abs(off + pi) % 2); // passado e hoje cheios; daqui para frente, quase sempre 0 ou 1 por profissional (sobra horário para quem testa)
        for (let k = 0; k < qtd; k++) {
          const servs = SERV.filter((s) => s[4] === prof), sv = servs[(Math.abs(off) + k + pi) % servs.length];
          const c = POOL[(Math.abs(off) * 5 + k * 3 + pi * 7) % POOL.length];
          if (ini + sv[2] > 19 * 60) break;
          if (ini < 13 * 60 && ini + sv[2] > 12 * 60) ini = 13 * 60; // almoço
          const quando = U.parseDate(iso + ' ' + hh(ini));
          const agora = off === 0 ? Number(U.formatDate(new Date(), '', 'HH')) * 60 + Number(U.formatDate(new Date(), '', 'mm')) : 0;
          const passado = off < 0 || (off === 0 && ini + sv[2] <= agora);
          const emCurso = off === 0 && ini <= agora && agora < ini + sv[2];
          const status = passado ? ((off + k + pi) % 9 === 0 ? 'Não compareceu' : 'Concluído') : (emCurso ? 'Em atendimento' : 'Confirmado');
          const pago = status === 'Concluído', forma = ['Pix', 'Cartão de crédito', 'Dinheiro', 'Cartão de débito'][(k + pi) % 4];
          let eventos = '';
          if (!passado && status !== 'Cancelado') { const e = cal(calDe(prof)).createEvent(c[0] + ' • ' + sv[1], quando, new Date(quando.getTime() + sv[2] * 6e4)); eventos = calDe(prof) + '::' + e.getId(); }
          linhas.push([new Date(quando.getTime() - (2 + k) * 864e5), quando, hh(ini), c[0], prof, c[1], c[2], sv[1], sv[3], '', status, uuid(), eventos,
            pago ? 'Pago' : 'Pendente', pago ? forma : '', pago ? sv[3] : '', ['Site', 'Site', 'Recepção', 'Painel'][(k + pi) % 4],
            JSON.stringify([{ servico: sv[1], profId: prof.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-'), prof, ini: hh(ini), fim: hh(ini + sv[2]) }]),
            pago ? quando : '', 'Não precisa', '', '']);
          ini += sv[2] + 15;
        }
      });
    }
    cal('calB').createEvent('🔒 Curso de coloração', at('18:00'), at('19:00'));
    estado.sheets = {
      'Profissionais': [['h'], ...PROFS.map(([nome, calId, cats]) => [true, nome, cats, calId, '/demo/img/rosto-' + nome.split(' ')[0].toLowerCase() + '.webp', ''])],
      'Serviços': [['h'], ...SERV.map(([cat, nome, min, preco, , desc]) => [true, cat, nome, desc, min, preco, false])],
      'Horários': [['h'], ['Segunda', true, '09:00', '19:00', '12:00', '13:00'], ['Terça', true, '09:00', '19:00', '12:00', '13:00'], ['Quarta', true, '09:00', '19:00', '12:00', '13:00'],
        ['Quinta', true, '09:00', '19:00', '12:00', '13:00'], ['Sexta', true, '09:00', '19:00', '12:00', '13:00'], ['Sábado', true, '09:00', '15:00', '', ''], ['Domingo', false, '', '', '', '']],
      'Configurações': [['h'], ['intervalo_entre_horarios_min', 15, ''], ['categorias', 'Cabelo, Maquiagem, Unhas, Barbearia', '']],
      'Escala': [['h']],
      'Agendamentos': linhas,
    };
  }

  // ---------- salvar e carregar (datas voltam a ser datas) ----------
  // Local (localStorage): tudo, inclusive as sessões de login deste aparelho.
  // Compartilhado (aba "Demo" da planilha da Freguesia, pela API): só a planilha simulada e as agendas.
  // Assim, o que se muda no computador aparece no celular e vice-versa; o login continua sendo de cada aparelho.
  const API = 'https://script.google.com/macros/s/AKfycbw800gnGubEaoGGhembjeyU76nSlBbsd6So9NzEfmICq-170cr5oRHeLHid3vGuSfJ8/exec';
  const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  const reviver = (k, v) => (typeof v === 'string' && ISO.test(v) ? new Date(v) : v);
  let restaurando = false, versao = 0, enviado = '';
  const SEMENTE = 3; // muda quando os dados iniciais mudam: a demonstração compartilhada antiga é trocada pela nova
  const compartilhado = () => JSON.stringify({ v: 1, semente: SEMENTE, n: estado.n, cals: estado.cals, sheets: estado.sheets });
  function salvar() {
    if (restaurando) return;
    try { localStorage.setItem(CHAVE, JSON.stringify({ v: 1, salvoEm: Date.now(), versao, n: estado.n, cals: estado.cals, sheets: estado.sheets, props: estado.props, cache: estado.cache })); } catch (e) { console.warn('[demo] não deu para salvar:', e); }
  }
  function carregar() {
    try {
      const txt = localStorage.getItem(CHAVE); if (!txt) return false;
      const d = JSON.parse(txt, reviver);
      if (!d || d.v !== 1 || !d.sheets || !d.sheets.Agendamentos) return false;
      estado.n = d.n || 0; estado.cals = d.cals || {}; estado.sheets = d.sheets; versao = d.versao || 0;
      Object.assign(estado.props, d.props || {}); Object.assign(estado.cache, d.cache || {});
      return true;
    } catch (e) { return false; }
  }
  window.__DEMO_RESTAURADO = carregar();
  if (!window.__DEMO_RESTAURADO) semear();
  enviado = window.__DEMO_RESTAURADO ? compartilhado() : '';

  // ---- sincronização com a planilha ----
  function api(dados) {
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(dados) }).then((r) => r.json());
  }
  let enviando = null, deNovo = false, timerEnvio = 0;
  function enviar() {
    if (!API || restaurando) return Promise.resolve();
    const atual = compartilhado();
    if (atual === enviado) return Promise.resolve();
    if (enviando) { deNovo = true; return enviando; }
    enviando = api({ acao: 'demoSalvar', estado: atual })
      .then((r) => { if (r && r.ok) { enviado = atual; versao = r.versao; salvar(); } })
      .catch(() => {})
      .then(() => { enviando = null; if (deNovo) { deNovo = false; return enviar(); } });
    return enviando;
  }
  function agendarEnvio() { clearTimeout(timerEnvio); timerEnvio = setTimeout(enviar, 600); }
  function aplicarRemoto(txt, v) {
    const d = JSON.parse(txt, reviver);
    if (!d || !d.sheets || !d.sheets.Agendamentos) return;
    if ((d.semente || 1) < SEMENTE) { enviado = ''; enviar(); return; } // a compartilhada é de antes: esta (nova) passa a valer
    estado.n = d.n || 0; estado.cals = d.cals || {}; estado.sheets = d.sheets; versao = v;
    Object.keys(estado.cache).forEach((k) => delete estado.cache[k]); // cache do painel pode ter dado velho
    enviado = compartilhado(); salvar();
    if (window.__demoRecarregar) window.__demoRecarregar();
  }
  let buscando = null;
  function buscar() {
    if (!API || restaurando || enviando || compartilhado() !== enviado) return Promise.resolve(); // mudança daqui ainda não enviada: ela vence
    if (buscando) return buscando;
    buscando = api({ acao: 'demoLer', desde: versao })
      .then((r) => {
        if (!r || !r.ok) return;
        if (r.estado && r.versao > versao) aplicarRemoto(r.estado, r.versao);
        else if (!r.versao) { enviado = ''; enviar(); } // planilha ainda vazia: esta demonstração vira a compartilhada
      })
      .catch(() => {})
      .then(() => { buscando = null; });
    return buscando;
  }
  window.__demoSincronizar = buscar;
  // Site de demonstração (/demo/): depois de agendar, salva aqui e manda para os outros aparelhos (o painel vê na hora)
  window.__demoDepois = function () { salvar(); agendarEnvio(); };
  if (API) {
    buscar();
    setInterval(() => { if (!document.hidden) buscar(); }, 8000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) buscar(); });
    addEventListener('focus', buscar);
  }
  // "Restaurar exemplo": dados iniciais aqui e na planilha (os outros aparelhos recebem em segundos)
  window.__demoRestaurar = function () {
    semear(); versao = 0; enviado = '';
    const fim = () => { restaurando = true; try { localStorage.removeItem(CHAVE); } catch (e) {} location.reload(); };
    if (!API) return fim();
    const atual = compartilhado();
    api({ acao: 'demoSalvar', estado: atual }).then((r) => {
      restaurando = false; enviado = atual; versao = (r && r.versao) || 0; salvar(); restaurando = true; location.reload();
    }).catch(fim);
  };

  // ---------- planilha simulada ----------
  function sheet(name) {
    const data = estado.sheets[name];
    return {
      getLastRow: () => data.length,
      getLastColumn: () => Math.max(...data.map((x) => x.length)),
      getRange: (row, c, nr, nc) => ({
        getValues: () => data.slice(row - 1, row - 1 + (nr || 1)).map((x) => Array.from({ length: nc || 1 }, (_, i) => (x[c - 1 + i] === undefined ? '' : x[c - 1 + i]))),
        getDisplayValues() { return this.getValues().map((x) => x.map(String)); },
        setValue: (v) => { data[row - 1][c - 1] = v; },
        setValues: (vs) => vs.forEach((l, i) => { data[row - 1 + i] = data[row - 1 + i] || []; l.forEach((v, j) => { data[row - 1 + i][c - 1 + j] = v; }); }),
      }),
      appendRow: (x) => data.push(x),
    };
  }
  window.SpreadsheetApp = {
    openById: () => ({
      getSheetByName: (nm) => (estado.sheets[nm] ? sheet(nm) : null),
      insertSheet: (nm) => { estado.sheets[nm] = estado.sheets[nm] || []; return sheet(nm); },
    }),
  };
  window.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {}, tryLock: () => true }) };
  Object.defineProperty(window, '__sheets', { get: () => estado.sheets });

  // ---------- "POST para o Google": roda o Painel.gs aqui e salva depois de cada ação ----------
  window.ContentService = { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType() { return this; }, getContent: () => t }) };
  window.__PAINEL_MOCK = (fn, args) => new Promise((ok) => setTimeout(() => {
    const resp = JSON.parse(doPost({ postData: { contents: JSON.stringify({ fn, args }) } }).getContent());
    salvar();
    agendarEnvio();
    ok(resp);
  }, 220));
  addEventListener('pagehide', salvar);
})();

// Peças do Google que só o site usa (o resto vem de painel/mock-demo.js, compartilhado com o painel).
(function () {
  const plan = SpreadsheetApp.openById();
  SpreadsheetApp.getActiveSpreadsheet = () => plan;
  const cache = window.__DEMO_CACHE || {};
  window.CacheService = window.CacheService || { getScriptCache: () => ({
    get: (k) => (cache[k] && cache[k].ate > Date.now() ? cache[k].v : null),
    put: (k, v, s) => { cache[k] = { v: v, ate: Date.now() + (s || 600) * 1000 }; },
    remove: (k) => { delete cache[k]; },
  }) };
  // eventos da agenda: o servidor pede lembrete no celular; na demonstração não há celular, então só aceita
  const pegaCal = CalendarApp.getCalendarById;
  CalendarApp.getCalendarById = (id) => {
    const c = pegaCal(id); if (!c) return c;
    const enfeita = (ev) => { if (ev) { ev.addPopupReminder = () => ev; ev.addEmailReminder = () => ev; ev.setColor = () => ev; } return ev; };
    const criar = c.createEvent, porId = c.getEventById, lista = c.getEvents;
    c.createEvent = (...a) => enfeita(criar(...a));
    c.getEventById = (i) => enfeita(porId(i));
    c.getEvents = (...a) => lista(...a).map(enfeita);
    return c;
  };
  // e-mails e gatilhos não existem na demonstração
  window.MailApp = { sendEmail() {}, getRemainingDailyQuota: () => 100 };
  window.ScriptApp = { getProjectTriggers: () => [], newTrigger: () => { const t = { timeBased: () => t, onMonthDay: () => t, atHour: () => t, inTimezone: () => t, everyDays: () => t, create: () => t }; return t; } };
  window.PropertiesService = window.PropertiesService || { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) };
  // o site sempre lê os preços e a equipe de agora (o painel pode ter mudado)
  const p = window.__DEMO_CACHE; if (p) Object.keys(p).filter((k) => /^config/.test(k)).forEach((k) => delete p[k]);
})();

(function () {
  const { api, fmt, waLink, esc } = window.Salao;
  const $ = (s) => document.querySelector(s);
  const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0]; // segunda primeiro

  /* ---------- Interações de página ---------- */
  const header = $('.header');
  const bar = $('#mobile-bar');
  const heroLogo = $('.topo-u h1');
  const hero = $('.topo-u');
  const onScroll = () => {
    header.classList.toggle('is-scrolled', window.scrollY > 8);
    // A logo pequena do topo aparece quando a logo grande sai de vista
    header.classList.toggle('show-brand', heroLogo.getBoundingClientRect().bottom < 70);
    bar.classList.toggle('is-visible', hero.getBoundingClientRect().bottom < 140);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      });
    }, { rootMargin: '0px 0px -6% 0px' });
    document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
  } else {
    document.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-in'));
  }
  $('#ano').textContent = new Date().getFullYear();

  /* ---------- Trabalhos: pontinhos do carrossel (só aparecem no celular) ---------- */
  const galeria = $('#gallery');
  const pontos = $('#gallery-dots');
  if (galeria && pontos) {
    const itens = [...galeria.children];
    pontos.innerHTML = itens.map(() => '<span></span>').join('');
    const marcar = () => {
      // A foto ativa é a mais perto do centro da tela
      const g = galeria.getBoundingClientRect();
      const meio = g.left + g.width / 2;
      let atual = 0, menor = Infinity;
      itens.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        const d = Math.abs(r.left + r.width / 2 - meio);
        if (d < menor) { menor = d; atual = i; }
      });
      [...pontos.children].forEach((p, i) => p.classList.toggle('is-on', i === atual));
    };
    galeria.addEventListener('scroll', marcar, { passive: true });
    marcar();
  }

  /* ---------- Trabalhos: clicar na foto amplia (o card do Instagram continua sendo link) ---------- */
  const fotos = galeria ? [...galeria.querySelectorAll('.gallery__item:not(.gallery__item--ig):not(.gallery__item--ph)')] : [];
  if (fotos.length) {
    const icone = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    const lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', 'Foto ampliada');
    lb.innerHTML = `
      <figure class="lightbox__fig"><img class="lightbox__img" alt=""><figcaption class="lightbox__legenda"></figcaption></figure>
      <button class="lightbox__btn lightbox__fechar" type="button" aria-label="Fechar">${icone('M6 6l12 12M18 6L6 18')}</button>
      <button class="lightbox__btn lightbox__ant" type="button" aria-label="Foto anterior">${icone('M15 5l-7 7 7 7')}</button>
      <button class="lightbox__btn lightbox__prox" type="button" aria-label="Próxima foto">${icone('M9 5l7 7-7 7')}</button>`;
    document.body.appendChild(lb);
    const img = lb.querySelector('.lightbox__img');
    const legenda = lb.querySelector('.lightbox__legenda');
    let atual = 0, voltarFoco = null;

    const mostrar = (i) => {
      atual = (i + fotos.length) % fotos.length;
      const orig = fotos[atual].querySelector('img');
      img.classList.add('is-trocando');
      const nova = new Image();
      nova.onload = nova.onerror = () => {
        img.src = nova.src;
        img.alt = orig.alt;
        img.classList.remove('is-trocando');
      };
      nova.src = orig.currentSrc || orig.src;
      const leg = fotos[atual].querySelector('.gallery__legenda');
      const nota = leg.querySelector('small');
      legenda.innerHTML = `${esc(leg.firstChild.textContent)}<small>${nota ? esc(nota.textContent) + ' · ' : ''}${atual + 1} de ${fotos.length}</small>`;
    };
    const abrir = (i) => {
      voltarFoco = document.activeElement;
      mostrar(i);
      lb.classList.add('is-open');
      document.body.classList.add('sem-rolagem');
      lb.querySelector('.lightbox__fechar').focus();
    };
    const fechar = () => {
      lb.classList.remove('is-open');
      document.body.classList.remove('sem-rolagem');
      if (voltarFoco) voltarFoco.focus({ preventScroll: true });
    };

    fotos.forEach((a, i) => a.addEventListener('click', (e) => { e.preventDefault(); abrir(i); }));
    lb.querySelector('.lightbox__fechar').addEventListener('click', fechar);
    lb.querySelector('.lightbox__ant').addEventListener('click', () => mostrar(atual - 1));
    lb.querySelector('.lightbox__prox').addEventListener('click', () => mostrar(atual + 1));
    lb.addEventListener('click', (e) => { if (e.target === lb || e.target === lb.querySelector('.lightbox__fig')) fechar(); });
    document.addEventListener('keydown', (e) => {
      if (!lb.classList.contains('is-open')) return;
      if (e.key === 'Escape') fechar();
      else if (e.key === 'ArrowLeft') mostrar(atual - 1);
      else if (e.key === 'ArrowRight') mostrar(atual + 1);
      else if (e.key === 'Tab') {
        // mantém o foco dentro da foto ampliada
        const bts = [...lb.querySelectorAll('button')];
        const pos = bts.indexOf(document.activeElement);
        e.preventDefault();
        bts[(pos + (e.shiftKey ? -1 : 1) + bts.length) % bts.length].focus();
      }
    });
    // Arrastar com o dedo para o lado troca de foto
    let x0 = null, y0 = null;
    lb.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    lb.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) mostrar(atual + (dx < 0 ? 1 : -1));
      x0 = null;
    }, { passive: true });
  }

  /* ---------- Serviços: abas por categoria + lista de preços ---------- */
  let servicos = [];
  let categoriaAtiva = null;

  const temLista = !!$('#tabs'); // modelo de saúde: sem lista de preços (ética das profissões de saúde)
  function renderTabs() {
    if (!temLista) return;
    const cats = [...new Set(servicos.map((s) => s.categoria))];
    if (!categoriaAtiva) categoriaAtiva = cats[0];
    $('#tabs').innerHTML = cats.length < 2 ? '' : cats
      .map((c) => `<button type="button" class="tab" role="tab" aria-selected="${c === categoriaAtiva}" data-cat="${esc(c)}">${esc(c)}</button>`)
      .join('');
  }

  function renderLista() {
    if (!temLista) return;
    const lista = servicos.filter((s) => s.categoria === categoriaAtiva);
    $('#price-list').innerHTML = lista.map((s) => `
      <li class="price-item">
        <div class="price-item__info">
          <span class="price-item__name">${esc(s.nome)}</span>
          <span class="price-item__meta">${fmt.duracao(s.duracao)}${s.descricao ? ' · ' + esc(s.descricao) : ''}</span>
        </div>
        <div class="price-item__price">${s.aPartirDe ? '<small>a partir de</small>' : ''}${s.preco == null ? 'Sob consulta' : fmt.brl(s.preco)}</div>
        <a class="btn btn--sm price-item__btn" href="agendar.html?servico=${encodeURIComponent(s.id)}" aria-label="Agendar ${esc(s.nome)}">Agendar</a>
      </li>`).join('');
  }

  if (temLista) $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (!b) return;
    categoriaAtiva = b.dataset.cat;
    // Só troca a marcação (sem redesenhar) para a faixa não voltar ao começo no celular
    $('#tabs').querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === b)));
    // No celular a faixa rola de lado: traz a categoria tocada inteira para a tela
    const faixa = $('#tabs');
    const fb = faixa.getBoundingClientRect(), bb = b.getBoundingClientRect();
    if (bb.left < fb.left || bb.right > fb.right) faixa.scrollBy({ left: bb.left - fb.left - (fb.width - bb.width) / 2, behavior: 'smooth' });
    renderLista();
  });

  /* ---------- Horários ---------- */
  const hhmm = (t) => {
    const [h, m] = t.split(':').map(Number);
    return h + 'h' + (m ? String(m).padStart(2, '0') : '');
  };

  /** Agrupa dias seguidos com o mesmo horário: "Ter a Sex 8h–18h · Sáb 8h–14h". */
  function resumoHorarios(horarios) {
    const grupos = [];
    ORDEM_DIAS.forEach((d) => {
      const h = horarios[d];
      if (!h) return;
      const faixa = `${hhmm(h.abre)}–${hhmm(h.fecha)}`;
      const ult = grupos[grupos.length - 1];
      if (ult && ult.faixa === faixa && ORDEM_DIAS.indexOf(ult.fim) === ORDEM_DIAS.indexOf(d) - 1) ult.fim = d;
      else grupos.push({ ini: d, fim: d, faixa });
    });
    return grupos.map((g) => {
      const dias = g.ini === g.fim ? CURTO[g.ini]
        : ORDEM_DIAS.indexOf(g.fim) - ORDEM_DIAS.indexOf(g.ini) === 1 ? `${CURTO[g.ini]} e ${CURTO[g.fim]}`
        : `${CURTO[g.ini]} a ${CURTO[g.fim]}`;
      return `<b>${dias}</b> ${g.faixa}`;
    }).join('<span class="sep" aria-hidden="true">·</span>');
  }

  function abertoAgora(horarios) {
    const h = horarios[new Date().getDay()];
    const agora = new Date();
    const min = agora.getHours() * 60 + agora.getMinutes();
    const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
    const naPausa = h && h.pausaIni && h.pausaFim && min >= toMin(h.pausaIni) && min < toMin(h.pausaFim);
    return !!(h && min >= toMin(h.abre) && min < toMin(h.fecha) && !naPausa);
  }

  function renderHorarios(horarios) {
    const hoje = new Date().getDay();
    $('#hours').innerHTML = ORDEM_DIAS.map((d) => {
      const h = horarios[d];
      const txt = h ? `${h.abre} – ${h.fecha}` : '<span class="closed">Fechado</span>';
      return `<li class="${d === hoje ? 'is-today' : ''}"><span>${DIAS[d]}${d === hoje ? ' (hoje)' : ''}</span><span>${txt}</span></li>`;
    }).join('');

    const badge = abertoAgora(horarios)
      ? '<span class="badge badge--open">Aberto agora</span>'
      : '<span class="badge badge--closed">Fechado agora</span>';
    $('#open-badge').innerHTML = badge;
    $('#hero-hours-text').innerHTML = resumoHorarios(horarios);
    $('#hero-open').innerHTML = badge;
  }

  /* ---------- Dados de contato vindos da planilha ---------- */
  function renderContato(cfg) {
    if (cfg.endereco) $('#endereco').textContent = cfg.endereco;
    if (cfg.linkAvaliacao) $('#btn-avaliar').href = cfg.linkAvaliacao;
    if (cfg.linkMapa) $('#btn-rota').href = cfg.linkMapa;
    const wa = waLink(cfg.whatsapp, 'Olá! Vim pelo site e gostaria de uma informação.');
    // Links "Tirar dúvida" dos tratamentos: cada um abre o WhatsApp com a mensagem pronta
    document.querySelectorAll('.js-wa').forEach((a) => {
      const l = waLink(cfg.whatsapp, a.dataset.msg || 'Olá! Vim pelo site e gostaria de uma informação.');
      if (l) a.href = l;
    });
    if (wa) {
      $('#btn-wa').href = wa;
      $('#fab-wa').href = wa;
      $('#bar-wa').href = wa;
      if ($('#hero-wa')) $('#hero-wa').href = wa;
      $('#btn-wa').lastChild.textContent = ' ' + fmt.fone(cfg.whatsapp);
    }
  }

  /* ---------- Inicialização ---------- */
  api.config().then((data) => {
    servicos = data.servicos;
    renderTabs();
    renderLista();
    renderHorarios(data.horarios);
    renderContato(data.cfg);
    if (api.demo) {
      $('#demo-banner').innerHTML = '<div class="demo-banner"><b>Modo demonstração:</b> os agendamentos não são gravados.</div>';
    }
  });
})();

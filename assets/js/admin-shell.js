/* =====================================================================
   العربية للعطور — Admin shell (login, layout, router, helpers)
   Owner: foundation. View modules register themselves:

   Admin.register({
     id: 'orders', title: 'الطلبات', icon: 'orders', order: 20,
     render(container, ctx) { ... },      // ctx: {params, on, go, refresh, setTitle}
     badge() { return number|null },      // optional nav badge
     onLeave() { ... }                    // optional cleanup
   })

   Helpers: Admin.go(id, params), Admin.refresh(), Admin.confirm({...}) → Promise<bool>,
            Admin.panel({title, side:'drawer'|'modal', size}) → {el, body, foot, setTitle, close},
            Admin.download(filename, text, mime)
   ctx.on(storeEvent, fn) subscribes to Store events and auto-unsubscribes when leaving the view.
   ===================================================================== */
(function () {
  'use strict';
  const SESSION_KEY = 'arabia:admin:session';
  const views = [];
  let booted = false, currentView = null, currentCtx = null;
  const $ = (s, r) => (r || document).querySelector(s);
  const I = (n, o) => Brand.icon(n, o);
  const esc = Store.escape;

  /* ---------------- auth (demo only — not real security) ---------------- */
  function authed() { try { return sessionStorage.getItem(SESSION_KEY) === '1'; } catch (e) { return window.__arabiaAdmin === true; } }
  function setAuthed(v) { try { if (v) sessionStorage.setItem(SESSION_KEY, '1'); else sessionStorage.removeItem(SESSION_KEY); } catch (e) { window.__arabiaAdmin = !!v; } }

  function renderLogin() {
    const root = $('#admin-root');
    root.innerHTML =
      '<div class="login">' +
      '  <div class="login-card glass">' +
      '    <div class="login-logo">' + Brand.logo({ variant: 'full', tagline: 'لوحة التحكم' }) + '</div>' +
      '    <form id="login-form" class="stack" autocomplete="off" novalidate>' +
      '      <label class="label" for="pin">اكتب الرقم السري</label>' +
      '      <div class="pin-dots" id="pin-dots" aria-hidden="true"></div>' +
      '      <input id="pin" class="input pin-input ltr" type="password" inputmode="numeric" maxlength="8" autocomplete="off" aria-describedby="pin-hint pin-err" autofocus>' +
      '      <p id="pin-hint" class="muted pin-hint">للتجربة: <b>1234</b> — تقدر تغيّره من الإعدادات</p>' +
      '      <p class="field-error" id="pin-err" role="alert"></p>' +
      '      <button class="btn btn-gold btn-block btn-lg" type="submit">دخول</button>' +
      '      <a class="btn btn-ghost btn-block" href="index.html">' + I('store') + ' رجوع للمتجر</a>' +
      '    </form>' +
      '  </div>' +
      '</div>';
    const pin = $('#pin'), dots = $('#pin-dots');
    const drawDots = () => {
      const n = Math.max(4, pin.value.length);
      let h = '';
      for (let i = 0; i < n; i++) h += '<span class="pin-dot' + (i < pin.value.length ? ' on' : '') + '">' + (i < pin.value.length ? Brand.gem({ size: 22 }) : '') + '</span>';
      dots.innerHTML = h;
    };
    drawDots();
    pin.addEventListener('input', () => { pin.value = Store.toLatinDigits(pin.value).replace(/\D/g, ''); $('#pin-err').textContent = ''; drawDots(); });
    $('#login-form').addEventListener('submit', e => {
      e.preventDefault();
      if (Store.toLatinDigits(pin.value) === String(Store.getSettings().adminPin || '1234')) {
        setAuthed(true);
        Brand.confetti({ count: 60 });
        boot();
      } else {
        $('#pin-err').textContent = 'الرقم السري غلط، جرّب تاني';
        const card = $('.login-card'); card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
        pin.select();
      }
    });
    setTimeout(() => pin.focus(), 50);
  }

  /* ---------------- layout ---------------- */
  function renderLayout() {
    $('#admin-root').innerHTML =
      '<div class="admin">' +
      '  <aside class="sidebar" aria-label="القائمة">' +
      '    <a class="side-logo" href="#/' + (views[0] ? views[0].id : '') + '" aria-label="الرئيسية">' + Brand.logo({ variant: 'compact' }) + '</a>' +
      '    <nav class="side-nav" id="side-nav"></nav>' +
      '    <div class="side-foot">' +
      '      <a class="side-link" href="index.html" target="_blank" rel="noopener">' + I('external') + '<span>عرض المتجر</span></a>' +
      '      <button class="side-link" type="button" data-logout>' + I('logout') + '<span>خروج</span></button>' +
      '    </div>' +
      '  </aside>' +
      '  <div class="admin-main">' +
      '    <header class="topbar">' +
      '      <div class="topbar-brand">' + Brand.logo({ variant: 'mark' }) + '</div>' +
      '      <h1 class="page-title" id="page-title"></h1>' +
      '      <div class="topbar-actions">' +
      '        <button class="icon-btn" type="button" id="bell" aria-label="الطلبات الجديدة">' + I('bell') + '<span class="bubble" id="bell-count"></span></button>' +
      '        <a class="btn btn-outline btn-sm hide-sm" href="index.html" target="_blank" rel="noopener">' + I('store') + 'عرض المتجر</a>' +
      '        <button class="icon-btn hide-lg" type="button" data-logout aria-label="خروج">' + I('logout') + '</button>' +
      '      </div>' +
      '    </header>' +
      '    <main class="view" id="view" tabindex="-1"></main>' +
      '  </div>' +
      '  <nav class="bottom-nav" id="bottom-nav" aria-label="القائمة"></nav>' +
      '</div>';
    document.querySelectorAll('[data-logout]').forEach(b => b.addEventListener('click', async () => {
      if (await confirmDialog({ title: 'خروج', message: 'عايز تخرج من لوحة التحكم؟', confirmText: 'خروج' })) { setAuthed(false); location.hash = ''; renderLogin(); }
    }));
    $('#bell').addEventListener('click', () => go('orders', { status: 'new' }));
    renderNav();
  }

  function renderNav() {
    const side = $('#side-nav'), bottom = $('#bottom-nav');
    if (!side) return;
    const active = currentView ? currentView.id : null;
    const item = (v, cls) => {
      let b = null; try { b = v.badge ? v.badge() : null; } catch (e) { b = null; }
      return '<a class="' + cls + (v.id === active ? ' active' : '') + '" href="#/' + v.id + '"' + (v.id === active ? ' aria-current="page"' : '') + '>' +
        I(v.icon || 'grid') + '<span>' + esc(v.title) + '</span>' + (b ? '<em class="nav-badge">' + Store.fmtNum(b) + '</em>' : '') + '</a>';
    };
    side.innerHTML = views.map(v => item(v, 'side-link')).join('');
    bottom.innerHTML = views.map(v => item(v, 'bottom-link')).join('');
    const nNew = Store.getOrders().filter(o => o.status === 'new').length;
    const bell = $('#bell-count');
    if (bell) { bell.textContent = nNew ? Store.fmtNum(nNew) : ''; bell.classList.toggle('show', nNew > 0); }
  }

  /* ---------------- router ---------------- */
  function parseHash() {
    const h = (location.hash || '').replace(/^#\/?/, '');
    const [id, q] = h.split('?');
    const params = {};
    (q || '').split('&').filter(Boolean).forEach(kv => { const [k, v] = kv.split('='); params[decodeURIComponent(k)] = decodeURIComponent(v || ''); });
    return { id: id || '', params };
  }
  function go(id, params) {
    const q = params ? Object.keys(params).filter(k => params[k] != null && params[k] !== '').map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&') : '';
    const next = '#/' + id + (q ? '?' + q : '');
    if (location.hash === next) route(); else location.hash = next;
  }
  function route() {
    if (!authed()) { renderLogin(); return; }
    if (!$('#view')) renderLayout();
    const { id, params } = parseHash();
    const view = views.find(v => v.id === id) || views[0];
    if (!view) { $('#view').innerHTML = '<p class="empty">مفيش صفحات متسجلة</p>'; return; }
    if (currentView && currentView.onLeave) { try { currentView.onLeave(); } catch (e) { console.error(e); } }
    if (currentCtx) currentCtx._offs.forEach(off => off());
    const sameView = currentView === view;
    currentView = view;
    const ctx = {
      params, _offs: [],
      on(evt, fn) { const off = Store.on(evt, fn); ctx._offs.push(off); return off; },
      go, refresh: () => route(),
      setTitle(t) { $('#page-title').textContent = t; document.title = t + ' | لوحة التحكم'; }
    };
    currentCtx = ctx;
    ctx.setTitle(view.title);
    renderNav();
    const el = $('#view');
    el.innerHTML = '';
    el.className = 'view view-' + view.id;
    try { view.render(el, ctx); }
    catch (e) { console.error(e); el.innerHTML = '<div class="empty">' + I('alert') + '<p>حصلت مشكلة في عرض الصفحة دي</p></div>'; }
    if (!sameView) { window.scrollTo(0, 0); try { el.focus({ preventScroll: true }); } catch (e) { /* noop */ } }
  }

  /* ---------------- new-order notifications (from the customer tab) ---------------- */
  let knownOrders = null;
  function watchOrders() {
    knownOrders = new Set(Store.getOrders().map(o => o.id));
    Store.on('orders', d => {
      const orders = Store.getOrders();
      const fresh = orders.filter(o => !knownOrders.has(o.id));
      orders.forEach(o => knownOrders.add(o.id));
      if (d && d.remote && fresh.length && authed()) {
        fresh.forEach(o => {
          Brand.toast('طلب جديد ' + o.id + ' — ' + o.customer.name + ' — ' + Store.fmt(o.totals.total), {
            type: 'success', duration: 7000, action: { label: 'افتح', onClick: () => go('orders', { id: o.id }) }
          });
        });
        chime();
        const bell = $('#bell'); if (bell) { Brand.bump(bell); bell.classList.add('ring'); setTimeout(() => bell.classList.remove('ring'), 1600); }
      }
    });
    let t = null;
    Store.on('*', () => { clearTimeout(t); t = setTimeout(renderNav, 60); });
  }
  function chime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ac = chime.ac || (chime.ac = new AC());
      [880, 1318.5].forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ac.destination);
        const t0 = ac.currentTime + i * .12;
        g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.12, t0 + .02); g.gain.exponentialRampToValueAtTime(.001, t0 + .5);
        o.start(t0); o.stop(t0 + .55);
      });
    } catch (e) { /* audio not allowed yet */ }
  }

  /* ---------------- dialogs + panels ---------------- */
  function confirmDialog(o) {
    o = o || {};
    return new Promise(resolve => {
      const m = document.createElement('div');
      const tid = 'cf-title-' + Math.random().toString(36).slice(2, 8);
      m.className = 'modal modal-sm';
      m.setAttribute('aria-labelledby', tid);
      m.innerHTML = '<div class="modal-body confirm">' +
        '<div class="confirm-icon' + (o.danger ? ' danger' : '') + '">' + I(o.danger ? 'alert' : 'info', { size: 26 }) + '</div>' +
        '<h3 id="' + tid + '">' + esc(o.title || 'متأكد؟') + '</h3>' +
        (o.message ? '<p class="muted">' + esc(o.message) + '</p>' : '') +
        '<div class="confirm-actions"><button type="button" class="btn ' + (o.danger ? 'btn-danger' : 'btn-gold') + '" data-yes>' + esc(o.confirmText || 'تأكيد') + '</button>' +
        '<button type="button" class="btn btn-ghost" data-no>' + esc(o.cancelText || 'إلغاء') + '</button></div></div>';
      document.body.appendChild(m);
      let answered = false;
      const finish = v => { if (answered) return; answered = true; Brand.closeLayer(m); setTimeout(() => m.remove(), 500); resolve(v); };
      m.querySelector('[data-yes]').addEventListener('click', () => finish(true));
      m.querySelector('[data-no]').addEventListener('click', () => finish(false));
      Brand.openLayer(m, { onClose: () => finish(false) });
    });
  }
  /** Admin.panel({title, side:'drawer'|'modal', size:'sm'|'md'|'lg'}) */
  function panel(o) {
    o = o || {};
    const el = document.createElement('div');
    const isModal = o.side === 'modal';
    el.className = (isModal ? 'modal admin-modal' : 'drawer admin-drawer') + (o.size ? ' size-' + o.size : '');
    el.innerHTML = '<div class="panel-head"><h2 class="panel-title"></h2><button type="button" class="close-btn" aria-label="إغلاق">' + I('close') + '</button></div>' +
      '<div class="panel-body"></div><div class="panel-foot hidden"></div>';
    document.body.appendChild(el);
    const api = {
      el, body: el.querySelector('.panel-body'), foot: el.querySelector('.panel-foot'),
      setTitle(t) { el.querySelector('.panel-title').textContent = t; el.setAttribute('aria-label', t); },
      showFoot(html) { api.foot.innerHTML = html; api.foot.classList.remove('hidden'); return api.foot; },
      close() { Brand.closeLayer(el); },
      onClose: null
    };
    api.setTitle(o.title || '');
    el.querySelector('.close-btn').addEventListener('click', () => api.close());
    Brand.openLayer(el, { onClose: () => { try { api.onClose && api.onClose(); } finally { setTimeout(() => el.remove(), 600); } } });
    return api;
  }
  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------------- boot ---------------- */
  function register(view) {
    if (!view || !view.id || typeof view.render !== 'function') { console.error('Admin.register: bad view', view); return; }
    const i = views.findIndex(v => v.id === view.id);
    if (i >= 0) views[i] = view; else views.push(view);
    views.sort((a, b) => (a.order || 99) - (b.order || 99));
    if (booted) renderNav();
  }
  function boot() {
    if (!authed()) { renderLogin(); return; }
    renderLayout();
    booted = true;
    route();
  }
  window.addEventListener('hashchange', () => { if (booted || authed()) { if (!booted && authed()) boot(); else route(); } });
  document.addEventListener('DOMContentLoaded', () => { watchOrders(); boot(); });

  window.Admin = { register, go, refresh: () => route(), confirm: confirmDialog, panel, download, renderNav, chime };
})();

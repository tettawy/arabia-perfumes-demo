/* =====================================================================
   العربية للعطور — Admin ops: الرئيسية · الطلبات · العملا
   Owner: admin-ops  (this file + assets/css/admin-ops.css, CSS prefix "ops-")
   Views (Admin.register): dashboard (10, chart) · orders (20, orders) · customers (30, users)

   Rules followed here:
   - every number comes from Store; every dynamic string goes through esc()
   - live: views re-render on Store events (ctx.on) without re-routing
   - motion is gated on Brand.reducedMotion()
   ===================================================================== */
(function () {
  'use strict';
  if (!window.Admin || !window.Store || !window.Brand) return;

  const S = window.Store, B = window.Brand, A = window.Admin;
  const esc = S.escape;
  const I = (name, o) => B.icon(name, o);
  const DAY = 86400000;
  const PAGE = 30;
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const nf = n => S.fmtNum(n);
  const moneyT = n => S.fmt(n);                 // plain text: textContent, WhatsApp, clipboard
  const money = n => esc(S.fmt(n));             // HTML: the currency suffix comes from settings, so escape it
  const cssEsc = s => (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\\]]/g, '\\$&');
  const isLive = el => !!(el && el.isConnected);
  const reduced = () => B.reducedMotion();
  let uidN = 0;
  const nid = p => 'ops-' + p + '-' + (++uidN);
  const f1 = v => String(Math.round(v * 10) / 10);
  /** separator that can't be mistaken for the Arabic-Indic zero (٠ is a dot); screen readers hear a comma */
  const SEP = '<span class="ops-sep"><span class="sr-only">، </span></span>';
  const plainClick = e => !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (e.button && e.button !== 0));
  function focusEl(el) { if (el && el.focus) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } } }

  /* ------------------------------------------------------------------ */
  /* numbers, Arabic plurals, dates                                       */
  /* ------------------------------------------------------------------ */
  const NF_COMPACT = (() => { try { return new Intl.NumberFormat('ar-EG', { notation: 'compact', maximumFractionDigits: 1 }); } catch (e) { return null; } })();
  const compact = n => (NF_COMPACT ? NF_COMPACT.format(n) : nf(n));
  const PR = (() => { try { return new Intl.PluralRules('ar-EG'); } catch (e) { return null; } })();
  /** forms: {zero, one, two, few, many} — "{n}" becomes the Arabic-digit number */
  function plural(n, forms) {
    n = Math.round(Number(n) || 0);
    const cat = n === 0 ? 'zero' : n === 1 ? 'one' : n === 2 ? 'two' : (PR ? PR.select(n) : 'many');
    return String(forms[cat] != null ? forms[cat] : forms.many).replace('{n}', nf(n));
  }
  const W = {
    orders: { zero: 'مفيش طلبات', one: 'طلب واحد', two: 'طلبين', few: '{n} طلبات', many: '{n} طلب' },
    customers: { zero: 'مفيش عملا', one: 'عميل واحد', two: 'عميلين', few: '{n} عملا', many: '{n} عميل' },
    orderNoun: { zero: 'طلب', one: 'طلب', two: 'طلب', few: 'طلبات', many: 'طلب' },
    pieceNoun: { zero: 'قطعة', one: 'قطعة', two: 'قطعة', few: 'قطع', many: 'قطعة' }
  };
  function dayStart(ts) { const d = new Date(ts == null ? Date.now() : ts); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function dtf(o) {
    try { const f = new Intl.DateTimeFormat('ar-EG', o); return ts => f.format(new Date(ts)); }
    catch (e) { return ts => new Date(ts).toLocaleDateString(); }
  }
  const fDayLong = dtf({ weekday: 'long', day: 'numeric', month: 'long' });
  const fDayShort = dtf({ day: 'numeric', month: 'short' });
  const fDayNum = dtf({ day: 'numeric' });
  const fTime = dtf({ hour: 'numeric', minute: '2-digit' });

  /* Arabic-aware search: digits → Latin, drop tashkeel/tatweel, fold أ/إ/آ→ا, ة→ه, ى→ي, ؤ→و, ئ→ي
     (character classes built from code points so the source has no raw combining marks) */
  const ch = (...cps) => String.fromCharCode.apply(null, cps);
  const RE_MARKS = new RegExp('[' + ch(0x064B) + '-' + ch(0x065F) + ch(0x0670, 0x0640) + ']', 'g');
  const RE_ALEF = new RegExp('[' + ch(0x0622, 0x0623, 0x0625, 0x0671) + ']', 'g');
  const FOLD = [[ch(0x0649), ch(0x064A)], [ch(0x0629), ch(0x0647)], [ch(0x0624), ch(0x0648)], [ch(0x0626), ch(0x064A)]];
  function norm(s) {
    let t = S.toLatinDigits(s).toLowerCase().replace(RE_MARKS, '').replace(RE_ALEF, ch(0x0627));
    FOLD.forEach(p => { t = t.split(p[0]).join(p[1]); });
    return t.replace(/\s+/g, ' ').trim();
  }
  /** phone digits without the country code / leading zeros: "+20 10…" and "010…" both → "10…" */
  function phoneCore(s) {
    let d = S.normalizePhone(s);
    if (d.indexOf('0020') === 0) d = d.slice(4);
    else if (d.indexOf('20') === 0 && d.length >= 12) d = d.slice(2);
    return d.replace(/^0+/, '');
  }

  /* ------------------------------------------------------------------ */
  /* statuses + orders (normalised so imported/odd data never breaks UI)  */
  /* ------------------------------------------------------------------ */
  const STATUS = Object.create(null);
  S.STATUSES.forEach(s => { STATUS[s.id] = s; });
  const statusOf = id => STATUS[id] || { id: String(id || ''), name: String(id || 'غير معروف'), color: '#93a399' };
  const FLOW = ['new', 'confirmed', 'shipped', 'delivered'];
  const NEXT = {
    new: { to: 'confirmed', label: 'تأكيد الطلب', icon: 'check', done: 'الطلب اتأكد' },
    confirmed: { to: 'shipped', label: 'شحن الطلب', icon: 'truck', done: 'الطلب اتشحن' },
    shipped: { to: 'delivered', label: 'تم التسليم', icon: 'gift', done: 'الطلب اتسلم' }
  };
  const hex = c => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? String(c) : '#93a399');
  const pill = id => { const s = statusOf(id); return '<span class="status-pill" style="--c:' + hex(s.color) + '">' + esc(s.name) + '</span>'; };

  function norder(o) {
    o = o || {};
    const c = o.customer || {}, t = o.totals || {}, g = o.gift || {};
    return {
      id: String(o.id || ''), createdAt: Number(o.createdAt) || 0, status: String(o.status || 'new'),
      history: Array.isArray(o.history) ? o.history.filter(h => h && h.status) : [],
      customer: { name: String(c.name || '').trim() || 'عميل', phone: String(c.phone || ''), gov: String(c.gov || ''), address: String(c.address || ''), notes: String(c.notes || '') },
      lines: Array.isArray(o.lines) ? o.lines.filter(Boolean) : [],
      gift: { wrap: !!g.wrap, to: String(g.to || ''), message: String(g.message || '') },
      coupon: o.coupon ? String(o.coupon) : null,
      totals: { subtotal: +t.subtotal || 0, discount: +t.discount || 0, shipping: +t.shipping || 0, wrap: +t.wrap || 0, total: +t.total || 0, giftUnlocked: !!t.giftUnlocked }
    };
  }
  function getOrdersSafe() { try { return S.getOrders().filter(Boolean).map(norder); } catch (e) { console.error(e); return []; } }
  function findOrder(id) { const o = id ? S.getOrder(id) : null; return o ? norder(o) : null; }
  function productMap() { const m = Object.create(null); S.getProducts({ includeInactive: true }).forEach(p => { if (p && p.id) m[p.id] = p; }); return m; }
  const thumb = (p, cls) => '<span class="thumb ops-thumb' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + (p ? B.bottle(p, { label: false }) : B.gem({ size: 22 })) + '</span>';
  const lineTitle = l => String(l.title || (l.kind === 'discovery' ? 'طقم التجربة' : l.kind === 'giftbox' ? 'علبة هدية' : 'منتج'));
  function firstItem(o) {
    if (!o.lines.length) return { text: 'من غير منتجات', more: 0 };
    const l = o.lines[0];
    return { text: lineTitle(l) + (l.kind === 'product' && l.size ? ' ' + l.size : ''), more: o.lines.length - 1 };
  }
  const isGiftOrder = o => o.gift.wrap || o.lines.some(l => l.kind === 'giftbox');
  const firstName = n => String(n || '').trim().split(/\s+/)[0] || '';
  function initial(n) { let s = String(n || '').trim(); if (s.indexOf('ال') === 0 && s.length > 3) s = s.slice(2); return s ? s.charAt(0) : '؟'; }
  const AV = ['#c9a13b', '#1fd17a', '#3aa6b9', '#d16b86', '#c07a2c', '#d9a05b', '#8fbf9f'];
  function avatar(name, cls) {
    let h = 0; String(name || '').split('').forEach(ch => { h = (h * 31 + ch.charCodeAt(0)) >>> 0; });
    return '<span class="ops-avatar' + (cls ? ' ' + cls : '') + '" style="--av:' + AV[h % AV.length] + '" aria-hidden="true">' + esc(initial(name)) + '</span>';
  }
  const storeName = () => S.getSettings().storeName || 'العربية للعطور';
  const emptyHTML = (icon, title, sub, extra) => '<div class="ops-empty"><span class="ops-empty-ic" aria-hidden="true">' + I(icon, { size: 26 }) + '</span>' +
    '<p class="ops-empty-t">' + esc(title) + '</p>' + (sub ? '<p class="ops-empty-s">' + esc(sub) + '</p>' : '') + (extra || '') + '</div>';
  function pulse(el) { if (!el || reduced()) return; el.classList.remove('ops-pulse'); void el.offsetWidth; el.classList.add('ops-pulse'); }
  function coalesce(fn, ms) {
    let t = 0;
    const q = function () { if (!t) t = setTimeout(() => { t = 0; fn(); }, ms == null ? 40 : ms); };
    q.cancel = () => { clearTimeout(t); t = 0; };
    return q;
  }

  /* clipboard with a fallback (clipboard API can reject when the page isn't focused) */
  function copyText(text, within) {
    const fallback = () => {
      const prev = document.activeElement;
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.setAttribute('aria-hidden', 'true'); ta.tabIndex = -1;
      ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
      (within || document.body).appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      focusEl(prev);
      return ok;
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
        return navigator.clipboard.writeText(text).then(() => true, () => fallback());
      }
    } catch (e) { /* use the fallback */ }
    return Promise.resolve(fallback());
  }

  /* ------------------------------------------------------------------ */
  /* orders that arrive from the shop tab: "unseen" marker until opened,  */
  /* and a slide-in highlight played the first time they're on screen    */
  /* ------------------------------------------------------------------ */
  const unseen = new Set();
  let arrivals = [];
  let knownIds = new Set(getOrdersSafe().map(o => o.id));
  S.on('orders', d => {
    const ids = getOrdersSafe().map(o => o.id);
    const fresh = ids.filter(id => !knownIds.has(id));
    knownIds = new Set(ids);
    if (d && d.remote) fresh.forEach(id => unseen.add(id));
    Array.from(unseen).forEach(id => { if (!knownIds.has(id)) unseen.delete(id); });
    if (fresh.length) arrivals = arrivals.concat(fresh).slice(-20);
  });
  function playArrivals(root) {
    if (!root || !arrivals.length || document.visibilityState === 'hidden') return;
    const played = [];
    arrivals.forEach(id => {
      $$('[data-arrive="' + cssEsc(id) + '"]', root).forEach(el => {
        el.classList.remove('ops-arrive'); void el.offsetWidth; el.classList.add('ops-arrive');
        if (played.indexOf(id) < 0) played.push(id);
      });
    });
    if (played.length) arrivals = arrivals.filter(id => played.indexOf(id) < 0);
  }
  // back from the background (e.g. the dashboard was left open overnight): refresh "النهارده", the greeting and
  // relative times, then play any arrival highlights that came in while the tab was hidden
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (isLive(dash.root)) paintDash(DASH_ALL);
    if (isLive(ord.root)) { paintOrders(); renderPanel(false); }
    if (isLive(cus.root)) paintCustomers();
    const v = document.getElementById('view');
    if (v) playArrivals(v);
  });

  /* waitlist removals are committed after the undo window (or when the page goes away) */
  const pendingWait = new Map();
  function commitWait(id) {
    clearTimeout(pendingWait.get(id)); pendingWait.delete(id);
    try { S.waitlist.remove(id); } catch (e) { console.error(e); }
  }
  window.addEventListener('pagehide', () => { Array.from(pendingWait.keys()).forEach(commitWait); });

  /* ================================================================== */
  /* الرئيسية — DASHBOARD                                                 */
  /* ================================================================== */
  const DASH_ALL = ['hero', 'kpis', 'chart', 'latest', 'top', 'status', 'low', 'wait'];
  const dash = { root: null, mode: 'revenue', prev: {}, dirty: new Set(), timer: 0, ro: null, roW: 0, roT: 0, chart: null, series: null, tipHide: null, docDown: null, first: true, animChart: false, waitAll: false };
  const PANELS = {};

  function renderDashboard(el, ctx) {
    teardownDashboard();
    el.innerHTML =
      '<div class="ops-wrap"><div class="ops-dash">' +
        '<section class="ops-card ops-hero" data-p="hero" aria-labelledby="ops-hero-h"></section>' +
        '<section class="kpi-grid ops-kpis" data-p="kpis" aria-label="أهم الأرقام"></section>' +
        '<div class="ops-col ops-col-a">' +
          '<section class="ops-card ops-chart-card" data-p="chart" aria-labelledby="ops-chart-h"></section>' +
          '<section class="ops-card" data-p="latest" aria-labelledby="ops-latest-h"></section>' +
          '<section class="ops-card" data-p="top" aria-labelledby="ops-top-h"></section>' +
        '</div>' +
        '<div class="ops-col ops-col-b">' +
          '<section class="ops-card" data-p="status" aria-labelledby="ops-status-h"></section>' +
          '<section class="ops-card ops-jump" data-p="low" id="ops-low" tabindex="-1" aria-labelledby="ops-low-h"></section>' +
          '<section class="ops-card ops-jump" data-p="wait" id="ops-wait" tabindex="-1" aria-labelledby="ops-wait-h"></section>' +
        '</div>' +
      '</div></div>';
    dash.root = el.querySelector('.ops-dash');
    dash.prev = {}; dash.first = true; dash.waitAll = false;
    dash.root.addEventListener('click', onDashClick);
    paintDash(DASH_ALL);
    dash.first = false;
    ctx.on('orders', () => queueDash(['hero', 'kpis', 'chart', 'latest', 'top', 'status']));
    ctx.on('products', () => queueDash(['hero', 'low', 'top', 'wait', 'latest']));
    ctx.on('waitlist', () => queueDash(['hero', 'wait']));
    ctx.on('settings', () => queueDash(DASH_ALL));
    const chartSec = dash.root.querySelector('[data-p="chart"]');
    if ('ResizeObserver' in window && chartSec) {
      dash.roW = chartSec.clientWidth;
      dash.ro = new ResizeObserver(() => {
        const w = chartSec.clientWidth;
        if (Math.abs(w - dash.roW) < 2) return;
        dash.roW = w; clearTimeout(dash.roT);
        dash.roT = setTimeout(() => { if (dash.tipHide) dash.tipHide(); drawChart(chartSec, false); }, 90);
      });
      dash.ro.observe(chartSec);
    }
    dash.docDown = e => { if (dash.tipHide && !(e.target && e.target.closest && e.target.closest('.ops-chart'))) dash.tipHide(); };
    document.addEventListener('pointerdown', dash.docDown, true);
  }
  function teardownDashboard() {
    clearTimeout(dash.timer); dash.timer = 0; dash.dirty.clear();
    clearTimeout(dash.roT);
    if (dash.ro) { dash.ro.disconnect(); dash.ro = null; }
    if (dash.docDown) { document.removeEventListener('pointerdown', dash.docDown, true); dash.docDown = null; }
    dash.root = null; dash.chart = null; dash.tipHide = null;
  }
  function queueDash(names) {
    names.forEach(n => dash.dirty.add(n));
    if (!dash.timer) dash.timer = setTimeout(() => { dash.timer = 0; const list = Array.from(dash.dirty); dash.dirty.clear(); paintDash(list); }, 50);
  }
  function paintDash(names) {
    const root = dash.root;
    if (!isLive(root)) return;
    let d;
    try {
      d = { stats: S.stats(14), settings: S.getSettings(), pmap: productMap(), orders: getOrdersSafe(), wait: S.waitlist.get().filter(w => w && !pendingWait.has(w.id)) };
    } catch (e) { console.error(e); return; }
    names.forEach(n => {
      const sec = root.querySelector('[data-p="' + n + '"]');
      if (!sec || !PANELS[n]) return;
      const key = focusKey(document.activeElement, sec);     // keep keyboard focus across live re-renders
      try { PANELS[n](sec, d); }
      catch (e) { console.error(e); sec.innerHTML = emptyHTML('alert', 'حصلت مشكلة في عرض الجزء ده', ''); }
      if (key) focusEl(sec.querySelector(key));
    });
    playArrivals(root);
  }
  const FOCUS_ATTRS = ['data-mode', 'data-go-status', 'data-go-order', 'data-go-product', 'data-wait-remove', 'data-jump', 'data-wait-all'];
  function focusKey(el, sec) {
    if (!el || el === sec || !sec.contains(el)) return null;
    if (el.classList.contains('ops-chart')) return '.ops-chart';
    for (let i = 0; i < FOCUS_ATTRS.length; i++) {
      const a = FOCUS_ATTRS[i];
      if (el.hasAttribute(a)) { const v = el.getAttribute(a); return '[' + a + (v ? '="' + cssEsc(v) + '"' : '') + ']'; }
    }
    return el.getAttribute('href') ? 'a[href="' + cssEsc(el.getAttribute('href')) + '"]' : null;
  }
  function head(id, icon, title, sub, side) {
    return '<div class="ops-head"><div class="ops-head-text"><h2 class="ops-title" id="' + id + '">' + icon + '<span>' + title + '</span></h2>' +
      (sub ? '<p class="ops-sub">' + sub + '</p>' : '') + '</div>' + (side || '') + '</div>';
  }
  const gemIc = () => B.gem({ size: 16 });

  /* ---------- greeting + "what needs you today" ---------- */
  const NEW_F = { one: 'طلب جديد مستني تأكيدك', two: 'طلبين جداد مستنيين تأكيدك', few: '{n} طلبات جديدة مستنية تأكيدك', many: '{n} طلب جديد مستنيين تأكيدك' };
  const LOW_F = { one: 'منتج محتاج تزوّد مخزونه', two: 'منتجين محتاجين تزوّد مخزونهم', few: '{n} منتجات محتاجة تزوّد مخزونها', many: '{n} منتج محتاجين تزوّد مخزونهم' };
  const READY_F = { one: 'عميل مستني تبلّغه إن العطر رجع', two: 'عميلين مستنيين تبلّغهم إن العطر رجع', few: '{n} عملا مستنيين تبلّغهم إن العطر رجع', many: '{n} عميل مستنيين تبلّغهم إن العطر رجع' };
  const WAIT_F = { one: 'عميل مستني منتج يرجع', two: 'عميلين مستنيين منتجات ترجع', few: '{n} عملا مستنيين منتجات ترجع', many: '{n} عميل مستنيين منتجات ترجع' };
  PANELS.hero = (sec, d) => {
    const hr = new Date().getHours();
    const morning = hr >= 4 && hr < 12;
    const greet = morning ? 'صباح الفل' : (hr >= 12 && hr < 17 ? 'نهارك سعيد' : 'مساء الفل');
    const t = d.stats.today;
    const sub = t.orders ? 'النهارده لحد دلوقتي: ' + plural(t.orders, W.orders) + ' بـ ' + moneyT(t.revenue)
      : (morning ? 'اليوم لسه في أوله — أول طلب هيظهر هنا على طول' : 'لسه مفيش طلبات النهارده');
    const low = groupLow(d.stats.low);
    const ready = d.wait.filter(w => d.pmap[w.productId] && S.inStock(d.pmap[w.productId]));
    const chev = I('chevron-left', { size: 16 });
    const todos = [];
    if (d.stats.newCount) todos.push('<a class="ops-todo ops-is-emerald" href="#/orders?status=new" data-go-status="new">' + I('bell', { size: 18 }) + '<span>' + esc(plural(d.stats.newCount, NEW_F)) + '</span>' + chev + '</a>');
    if (low.length) todos.push('<button type="button" class="ops-todo ops-is-gold" data-jump="ops-low">' + I('alert', { size: 18 }) + '<span>' + esc(plural(low.length, LOW_F)) + '</span>' + chev + '</button>');
    if (ready.length) todos.push('<button type="button" class="ops-todo ops-is-emerald" data-jump="ops-wait">' + I('whatsapp', { size: 18 }) + '<span>' + esc(plural(ready.length, READY_F)) + '</span>' + chev + '</button>');
    else if (d.wait.length) todos.push('<button type="button" class="ops-todo" data-jump="ops-wait">' + I('clock', { size: 18 }) + '<span>' + esc(plural(d.wait.length, WAIT_F)) + '</span>' + chev + '</button>');
    sec.innerHTML =
      '<div class="ops-hero-in">' +
        '<div class="ops-hero-gem" aria-hidden="true">' + B.gem({ size: 58, sparkle: true }) + '</div>' +
        '<div class="ops-hero-text">' +
          '<p class="ops-hero-date">' + esc(fDayLong(Date.now())) + '</p>' +
          '<h2 class="ops-hero-title" id="ops-hero-h"><span class="gold-text">' + esc(greet) + '</span></h2>' +
          '<p class="ops-hero-sub">' + esc(sub) + '</p>' +
        '</div>' +
      '</div>' +
      (todos.length
        ? '<ul class="ops-todos" aria-label="محتاج منك النهارده">' + todos.map(x => '<li>' + x + '</li>').join('') + '</ul>'
        : '<p class="ops-allgood">' + I('check', { size: 18 }) + 'كله تمام — مفيش حاجة مستعجلة دلوقتي</p>');
  };

  /* ---------- KPI tiles ---------- */
  function sparkSVG(vals) {
    const n = vals.length;
    if (n < 2) return '';
    const w = 120, h = 34, max = Math.max.apply(null, vals);
    const X = i => w - i * (w / (n - 1));           // oldest on the right, newest on the left (RTL)
    const Y = v => (max > 0 ? (h - 3) - (v / max) * (h - 9) : h - 3);
    const pts = vals.map((v, i) => ({ x: X(i), y: Y(v) })).reverse();
    const line = smoothPath(pts);
    const id = nid('sp');
    return '<svg class="ops-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs>' +
      '<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + h + '"><stop offset="0" stop-color="#f3dc8b" stop-opacity=".32"/><stop offset="1" stop-color="#f3dc8b" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + line + 'L' + f1(pts[n - 1].x) + ',' + h + 'L' + f1(pts[0].x) + ',' + h + 'Z" fill="url(#' + id + ')"/>' +
      '<path d="' + line + '" fill="none" stroke="#e9c65f" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  PANELS.kpis = (sec, d) => {
    const s = d.stats;
    const activeN = d.orders.filter(o => o.status !== 'cancelled').length;
    const delta = s.prevWeekRevenue > 0 ? (s.weekRevenue - s.prevWeekRevenue) / s.prevWeekRevenue : null;
    let deltaHTML;
    if (delta == null) {
      deltaHTML = '<span class="ops-delta">' + (s.weekRevenue > 0 ? 'مفيش مبيعات في الأسبوع اللي قبله نقارن بيها' : 'مفيش مبيعات الأسبوعين دول') + '</span>';
    } else {
      const pct = Math.round(Math.abs(delta) * 100);
      deltaHTML = pct === 0 ? '<span class="ops-delta">زي الأسبوع اللي فات بالظبط</span>'
        : '<span class="ops-delta kpi-delta ' + (delta > 0 ? 'up' : 'down') + '"><span aria-hidden="true">' + (delta > 0 ? '▲' : '▼') + '</span>' +
          '<span class="sr-only">' + (delta > 0 ? 'زيادة' : 'نقص') + '</span>' + nf(pct) + '٪ <span class="ops-delta-vs">عن الأسبوع اللي فات</span></span>';
    }
    const tiles = [
      { k: 'today', label: 'مبيعات النهارده', icon: 'cash', v: s.today.revenue, money: true, foot: '<span class="ops-kpi-foot">' + esc(plural(s.today.orders, W.orders)) + ' النهارده</span>' },
      { k: 'week', label: 'مبيعات آخر ٧ أيام', icon: 'chart', v: s.weekRevenue, money: true, foot: deltaHTML, spark: s.series.slice(-7).map(x => x.revenue) },
      { k: 'new', label: 'طلبات جديدة', icon: 'bell', v: s.newCount, href: '#/orders?status=new', foot: '<span class="ops-kpi-foot">' + (s.newCount ? 'مستنية تأكيدك — افتحها' : 'مفيش حاجة مستنياك') + '</span>' },
      { k: 'avg', label: 'متوسط قيمة الطلب', icon: 'bag', v: s.avgOrder, money: true, foot: '<span class="ops-kpi-foot">' + (activeN ? 'من ' + esc(plural(activeN, W.orders)) + ' (من غير الملغي)' : 'لسه مفيش طلبات') + '</span>' }
    ];
    sec.innerHTML = tiles.map(t => {
      const tag = t.href ? 'a' : 'div';
      const val = t.money ? money(t.v) : nf(t.v);
      return '<' + tag + ' class="kpi ops-kpi ops-kpi-' + t.k + (t.href ? ' ops-is-link' : '') + (t.k === 'new' && t.v > 0 ? ' ops-has-new' : '') + '" data-k="' + t.k + '"' +
        (t.href ? ' href="' + t.href + '" data-go-status="new"' : '') + '>' +
        '<span class="ops-kpi-top"><span class="ops-kpi-icon" aria-hidden="true">' + I(t.icon, { size: 18 }) + '</span><span class="kpi-label">' + esc(t.label) + '</span>' +
        (t.href ? '<span class="ops-kpi-go" aria-hidden="true">' + I('chevron-left', { size: 16 }) + '</span>' : '') + '</span>' +
        '<span class="kpi-value"><span class="ops-num" aria-hidden="true">' + val + '</span><span class="sr-only">' + val + '</span></span>' +
        (t.spark ? sparkSVG(t.spark) : '') + t.foot + '</' + tag + '>';
    }).join('');
    tiles.forEach(t => {
      const el = sec.querySelector('[data-k="' + t.k + '"] .ops-num');
      const fmtF = t.money ? moneyT : nf;
      const from = dash.prev[t.k];
      if (from == null) B.countUp(el, t.v, { format: fmtF, duration: 1100 });
      else if (Math.round(from) !== Math.round(t.v)) { B.countUp(el, t.v, { from, format: fmtF, duration: 800 }); pulse(el.closest('.ops-kpi')); }
      dash.prev[t.k] = t.v;
    });
  };

  /* ---------- 14-day sales chart (hand-drawn SVG) ---------- */
  /** monotone cubic through points sorted by x (no overshoot below zero) */
  function smoothPath(pts) {
    const n = pts.length;
    if (!n) return '';
    if (n === 1) return 'M' + f1(pts[0].x) + ',' + f1(pts[0].y);
    const dx = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1].x - pts[i].x; m[i] = dx[i] ? (pts[i + 1].y - pts[i].y) / dx[i] : 0; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
      const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
      if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
    }
    let d = 'M' + f1(pts[0].x) + ',' + f1(pts[0].y);
    for (let i = 0; i < n - 1; i++) {
      const h3 = dx[i] / 3;
      d += 'C' + f1(pts[i].x + h3) + ',' + f1(pts[i].y + t[i] * h3) + ' ' + f1(pts[i + 1].x - h3) + ',' + f1(pts[i + 1].y - t[i + 1] * h3) + ' ' + f1(pts[i + 1].x) + ',' + f1(pts[i + 1].y);
    }
    return d;
  }
  function niceScale(max, integer) {
    if (integer) max = Math.max(max, 4);
    if (!(max > 0)) return { max: 1000, step: 250, ticks: 4 };
    const raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag;
    let step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
    if (integer) step = Math.max(1, Math.ceil(step));
    const top = Math.ceil(max / step - 1e-9) * step;
    return { max: top, step, ticks: Math.max(1, Math.round(top / step)) };
  }
  PANELS.chart = (sec, d) => {
    const series = d.stats.series || [];
    dash.series = series;
    if (!series.length) { sec.innerHTML = emptyHTML('chart', 'مفيش بيانات للرسم', ''); return; }
    const sumRev = series.reduce((a, x) => a + (x.revenue || 0), 0);
    const sumOrd = series.reduce((a, x) => a + (x.orders || 0), 0);
    let best = null;
    series.forEach(x => { if (x.revenue > 0 && (!best || x.revenue > best.revenue)) best = x; });
    const liveId = nid('live');
    const seg = '<div class="seg ops-seg" role="group" aria-label="اعرض الرسم بـ">' +
      [['revenue', 'إيرادات'], ['orders', 'عدد الطلبات']].map(m => '<button type="button" data-mode="' + m[0] + '" aria-pressed="' + (dash.mode === m[0]) + '">' + m[1] + '</button>').join('') + '</div>';
    sec.innerHTML =
      head('ops-chart-h', gemIc(), 'المبيعات', 'آخر ١٤ يوم' + SEP + esc(fDayShort(series[0].date)) + ' – ' + esc(fDayShort(series[series.length - 1].date)), seg) +
      '<dl class="ops-chart-sum">' +
        '<div><dt>إيرادات الفترة</dt><dd>' + money(sumRev) + '</dd></div>' +
        '<div><dt>عدد الطلبات</dt><dd>' + nf(sumOrd) + '</dd></div>' +
        '<div><dt>أحسن يوم</dt><dd>' + (best ? esc(fDayShort(best.date)) + ' <small>' + money(best.revenue) + '</small>' : '—') + '</dd></div>' +
      '</dl>' +
      '<div class="ops-chart" tabindex="0" role="group" aria-roledescription="رسم بياني" aria-label="' + esc('رسم ' + (dash.mode === 'orders' ? 'عدد الطلبات' : 'الإيرادات') + ' لآخر ١٤ يوم — اتنقل بين الأيام بالأسهم، وEnter يفتح طلبات اليوم') + '">' +
        '<div class="ops-chart-svg"></div><div class="ops-tip" aria-hidden="true"></div></div>' +
      '<p class="sr-only" aria-live="polite" id="' + liveId + '"></p>' +
      '<table class="sr-only"><caption>مبيعات آخر ١٤ يوم</caption><thead><tr><th scope="col">اليوم</th><th scope="col">الإيرادات</th><th scope="col">الطلبات</th></tr></thead><tbody>' +
        series.map(x => '<tr><th scope="row">' + esc(fDayLong(x.date)) + '</th><td>' + money(x.revenue) + '</td><td>' + nf(x.orders) + '</td></tr>').join('') +
      '</tbody></table>';
    drawChart(sec, dash.first || dash.animChart);
    dash.animChart = false;
    wireChart(sec, liveId);
  };
  function drawChart(sec, animate) {
    const host = sec.querySelector('.ops-chart');
    const box = host && host.querySelector('.ops-chart-svg');
    const series = dash.series;
    if (!box || !series || !series.length) return;
    const n = series.length, isOrd = dash.mode === 'orders';
    const w = Math.max(240, Math.floor(host.clientWidth || 600));
    const narrow = w < 520;
    const h = narrow ? 214 : 262;
    const yw = narrow ? 44 : 54;
    const x0 = 2, x1 = w - yw - 4, yT = 18, yB = h - 32;
    const slot = (x1 - x0) / n;
    const X = i => x1 - slot * (i + 0.5);           // oldest on the right → today on the left (RTL)
    const vals = series.map(s => Math.max(0, Number(isOrd ? s.orders : s.revenue) || 0));
    const sc = niceScale(Math.max.apply(null, vals), isOrd);
    const Y = v => yB - (v / sc.max) * (yB - yT);
    const id = nid('ch');
    let defs = '', g = '';
    for (let k = 0; k <= sc.ticks; k++) {
      const v = k * sc.step, y = f1(Y(v));
      g += '<line class="ops-grid' + (k ? '' : ' ops-is-base') + '" x1="' + f1(x0) + '" x2="' + f1(x1) + '" y1="' + y + '" y2="' + y + '"/>';
      g += '<text class="ops-ylab" x="' + f1(x1 + 8) + '" y="' + f1(Y(v) + 4) + '">' + esc(isOrd ? nf(v) : compact(v)) + '</text>';
    }
    const every = narrow ? 2 : 1;
    for (let i = 0; i < n; i++) {
      if ((n - 1 - i) % every) continue;
      const today = i === n - 1;
      g += '<text class="ops-xlab' + (today ? ' ops-is-today' : '') + '" x="' + f1(today ? Math.max(X(i), x0 + 23) : X(i)) + '" y="' + f1(yB + 21) + '" text-anchor="middle">' +
        esc(today ? 'النهارده' : fDayNum(series[i].date)) + '</text>';
    }
    if (!isOrd) {
      const pts = vals.map((v, i) => ({ x: X(i), y: Y(v) })).reverse();
      const line = smoothPath(pts);
      const area = line + 'L' + f1(pts[n - 1].x) + ',' + f1(yB) + 'L' + f1(pts[0].x) + ',' + f1(yB) + 'Z';
      defs += '<linearGradient id="' + id + 'a" gradientUnits="userSpaceOnUse" x1="0" y1="' + f1(yT) + '" x2="0" y2="' + f1(yB) + '">' +
        '<stop offset="0" stop-color="#f3dc8b" stop-opacity=".42"/><stop offset=".55" stop-color="#c9a13b" stop-opacity=".13"/><stop offset="1" stop-color="#c9a13b" stop-opacity="0"/></linearGradient>' +
        '<linearGradient id="' + id + 'l" gradientUnits="userSpaceOnUse" x1="' + f1(x0) + '" y1="0" x2="' + f1(x1) + '" y2="0">' +
        '<stop offset="0" stop-color="#fff4c2"/><stop offset=".3" stop-color="#f3d777"/><stop offset=".7" stop-color="#c9a13b"/><stop offset="1" stop-color="#9a7420"/></linearGradient>' +
        '<filter id="' + id + 'g" filterUnits="userSpaceOnUse" x="0" y="0" width="' + w + '" height="' + h + '"><feGaussianBlur stdDeviation="4"/></filter>';
      g += '<path class="ops-area" d="' + area + '" fill="url(#' + id + 'a)"/>';
      g += '<path class="ops-line-glow" d="' + line + '" stroke="#f3dc8b" filter="url(#' + id + 'g)"/>';
      g += '<path class="ops-line" d="' + line + '" stroke="url(#' + id + 'l)" pathLength="1"/>';
      vals.forEach((v, i) => {
        if (v > 0 || i === n - 1) g += '<circle class="ops-pt' + (i === n - 1 ? ' ops-is-today' : '') + '" cx="' + f1(X(i)) + '" cy="' + f1(Y(v)) + '" r="' + (i === n - 1 ? 4.5 : 3) + '"/>';
      });
    } else {
      defs += '<linearGradient id="' + id + 'b" gradientUnits="userSpaceOnUse" x1="0" y1="' + f1(yT) + '" x2="0" y2="' + f1(yB) + '">' +
        '<stop offset="0" stop-color="#a6ffd0"/><stop offset=".4" stop-color="#1fd17a"/><stop offset="1" stop-color="#07894a" stop-opacity=".6"/></linearGradient>';
      const bw = Math.max(6, Math.min(26, slot * 0.56));
      vals.forEach((v, i) => {
        const x = X(i) - bw / 2, top = v > 0 ? Y(v) : yB - 2, hh = yB - top, r = Math.min(6, bw / 2, hh);
        g += '<path class="ops-bar' + (i === n - 1 ? ' ops-is-today' : '') + (v ? '' : ' ops-is-zero') + '" data-i="' + i + '" style="--i:' + (n - 1 - i) + '" ' +
          'd="M' + f1(x) + ',' + f1(yB) + 'V' + f1(top + r) + 'Q' + f1(x) + ',' + f1(top) + ' ' + f1(x + r) + ',' + f1(top) + 'H' + f1(x + bw - r) +
          'Q' + f1(x + bw) + ',' + f1(top) + ' ' + f1(x + bw) + ',' + f1(top + r) + 'V' + f1(yB) + 'Z" fill="url(#' + id + 'b)"/>';
        if (v > 0 && slot >= 28) g += '<text class="ops-barval" x="' + f1(X(i)) + '" y="' + f1(top - 7) + '" text-anchor="middle">' + nf(v) + '</text>';
      });
    }
    g += '<line class="ops-cross" x1="0" x2="0" y1="' + f1(yT - 8) + '" y2="' + f1(yB) + '"/>';
    g += '<circle class="ops-adot" cx="0" cy="0" r="6"/>';
    box.innerHTML = '<svg class="ops-chart-el is-' + (isOrd ? 'orders' : 'revenue') + (animate && !reduced() ? ' ops-anim' : '') + '" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true" focusable="false">' +
      '<defs>' + defs + '</defs>' + g + '</svg>';
    dash.chart = { X, Y, slot, x0, x1, yT, yB, w, h, n, vals, series, mode: dash.mode };
  }
  function wireChart(sec, liveId) {
    const host = sec.querySelector('.ops-chart');
    if (!host) return;
    const tip = host.querySelector('.ops-tip');
    let active = -1;
    const idxAt = cx => {
      const c = dash.chart; if (!c) return -1;
      const r = host.getBoundingClientRect();
      return Math.max(0, Math.min(c.n - 1, Math.floor((c.x1 - (cx - r.left)) / c.slot)));
    };
    const hide = () => {
      active = -1; tip.classList.remove('ops-show');
      const svg = host.querySelector('svg');
      if (svg) { svg.classList.remove('ops-is-active'); $$('.ops-bar.ops-on', svg).forEach(b => b.classList.remove('ops-on')); }
    };
    const show = (i, say) => {
      const c = dash.chart, svg = host.querySelector('svg');
      if (!c || !svg || i < 0 || i >= c.n) return;
      active = i;
      const x = c.X(i), v = c.vals[i], y = c.Y(v), s = c.series[i];
      const cross = svg.querySelector('.ops-cross'), dot = svg.querySelector('.ops-adot');
      cross.setAttribute('x1', f1(x)); cross.setAttribute('x2', f1(x));
      dot.setAttribute('cx', f1(x)); dot.setAttribute('cy', f1(y));
      svg.classList.add('ops-is-active');
      $$('.ops-bar.ops-on', svg).forEach(b => b.classList.remove('ops-on'));
      const bar = svg.querySelector('.ops-bar[data-i="' + i + '"]'); if (bar) bar.classList.add('ops-on');
      const day = i === c.n - 1 ? 'النهارده — ' + fDayShort(s.date) : fDayLong(s.date);
      tip.innerHTML = '<b class="ops-tip-date">' + esc(day) + '</b>' +
        '<span class="ops-tip-row"><i class="ops-key ops-is-gold"></i>الإيرادات<b>' + money(s.revenue) + '</b></span>' +
        '<span class="ops-tip-row"><i class="ops-key ops-is-emerald"></i>الطلبات<b>' + nf(s.orders) + '</b></span>' +
        (s.orders ? '<span class="ops-tip-hint">' + I('chevron-left', { size: 12 }) + 'دوس تشوف طلبات اليوم ده</span>' : '');
      tip.classList.add('ops-show');
      host.classList.toggle('ops-can-open', s.orders > 0);
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      const left = Math.max(2, Math.min(c.w - tw - 2, x - tw / 2));
      let top = y - th - 14;
      if (top < 0) top = Math.min(c.h - th, y + 16);
      tip.style.left = left + 'px'; tip.style.top = top + 'px';
      if (say) { const L = document.getElementById(liveId); if (L) L.textContent = day + '، الإيرادات ' + moneyT(s.revenue) + '، ' + plural(s.orders, W.orders); }
    };
    // drill-down: a day with orders opens the orders list filtered to that day
    // (mouse: click · touch: first tap shows the tooltip, second tap opens · keyboard: Enter)
    const openDay = i => {
      const c = dash.chart, s = c && c.series[i];
      if (s && s.orders > 0) A.go('orders', { day: s.date });
    };
    let downType = 'mouse', downWasActive = false;
    host.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) show(idxAt(e.clientX)); });
    host.addEventListener('pointerdown', e => {
      const i = idxAt(e.clientX);
      downType = e.pointerType || 'mouse'; downWasActive = active === i && tip.classList.contains('ops-show');
      show(i);
    });
    host.addEventListener('click', () => { if (active >= 0 && (downType === 'mouse' || downWasActive)) openDay(active); });
    host.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });
    host.addEventListener('focus', () => { if (active < 0 && dash.chart) show(dash.chart.n - 1, true); });
    host.addEventListener('blur', hide);
    host.addEventListener('keydown', e => {
      const c = dash.chart; if (!c) return;
      let i = active < 0 ? c.n - 1 : active;
      if (e.key === 'ArrowLeft') i = Math.min(c.n - 1, i + 1);        // newer days are to the left
      else if (e.key === 'ArrowRight') i = Math.max(0, i - 1);
      else if (e.key === 'Home') i = 0;
      else if (e.key === 'End') i = c.n - 1;
      else if (e.key === 'Escape') { hide(); return; }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDay(i); return; }
      else return;
      e.preventDefault(); show(i, true);
    });
    dash.tipHide = hide;
  }

  /* ---------- status donut ---------- */
  PANELS.status = (sec, d) => {
    const list = d.stats.byStatus || [];
    const total = list.reduce((a, s) => a + (s.count || 0), 0);
    const nz = list.filter(s => s.count > 0).length, gap = nz > 1 ? 1.1 : 0;
    const anim = dash.first && !reduced();
    let off = 0, arcs = '';
    list.forEach(s => {
      if (!(s.count > 0)) return;
      const len = s.count / total * 100, vis = Math.max(0.4, len - gap);
      const dashv = f1(vis) + ' ' + f1(100 - vis);
      arcs += '<circle class="ops-arc" data-st="' + esc(s.id) + '" cx="64" cy="64" r="52" pathLength="100" stroke="' + hex(s.color) + '" ' +
        'stroke-dasharray="' + (anim ? '0 100' : dashv) + '" data-dash="' + dashv + '" stroke-dashoffset="' + f1(-off) + '"/>';
      off += len;
    });
    const legend = list.map(s => {
      const pct = total ? Math.round(s.count / total * 100) : 0;
      return '<li><a class="ops-leg" href="#/orders?status=' + encodeURIComponent(s.id) + '" data-go-status="' + esc(s.id) + '" data-st="' + esc(s.id) + '" style="--c:' + hex(s.color) + '">' +
        '<i aria-hidden="true"></i><span class="ops-leg-name">' + esc(s.name) + '</span><b>' + nf(s.count) + '</b><small>' + nf(pct) + '٪</small></a></li>';
    }).join('');
    sec.innerHTML = head('ops-status-h', gemIc(), 'حالة الطلبات', 'كل الطلبات' + SEP + 'دوس على أي حالة تفتحها') +
      '<div class="ops-donut-wrap"><div class="ops-donut">' +
        '<svg viewBox="0 0 128 128" aria-hidden="true" focusable="false"><circle class="ops-arc-track" cx="64" cy="64" r="52"/>' + arcs + '</svg>' +
        '<div class="ops-donut-center" aria-hidden="true"><strong>' + nf(total) + '</strong><span>' + (total ? esc(plural(total, W.orderNoun)) : 'مفيش طلبات لسه') + '</span></div>' +
      '</div><ul class="ops-legend">' + legend + '</ul></div>';
    if (anim) setTimeout(() => $$('.ops-arc', sec).forEach(a => { a.style.strokeDasharray = a.getAttribute('data-dash'); }), 80);
    const donut = sec.querySelector('.ops-donut'), center = sec.querySelector('.ops-donut-center');
    const setAct = id => {
      const s = id && list.find(x => x.id === id);
      donut.classList.toggle('ops-has-act', !!s);
      $$('.ops-arc', sec).forEach(a => a.classList.toggle('ops-is-act', !!s && a.getAttribute('data-st') === id));
      $$('.ops-leg', sec).forEach(a => a.classList.toggle('ops-is-act', !!s && a.getAttribute('data-st') === id));
      if (s) center.innerHTML = '<strong style="color:' + hex(s.color) + '">' + nf(s.count) + '</strong><span>' + esc(s.name) + SEP + nf(total ? Math.round(s.count / total * 100) : 0) + '٪</span>';
      else center.innerHTML = '<strong>' + nf(total) + '</strong><span>' + (total ? esc(plural(total, W.orderNoun)) : 'مفيش طلبات لسه') + '</span>';
    };
    $$('.ops-leg, .ops-arc', sec).forEach(a => {
      const id = a.getAttribute('data-st');
      a.addEventListener('mouseenter', () => setAct(id));
      a.addEventListener('mouseleave', () => setAct(null));
      a.addEventListener('focus', () => setAct(id));
      a.addEventListener('blur', () => setAct(null));
    });
    $$('.ops-arc', sec).forEach(a => a.addEventListener('click', () => A.go('orders', { status: a.getAttribute('data-st') })));
  };

  /* ---------- latest orders ---------- */
  PANELS.latest = (sec, d) => {
    const list = d.orders.slice(0, 5);
    sec.innerHTML = head('ops-latest-h', gemIc(), 'آخر الطلبات', esc(plural(d.orders.length, W.orders)) + ' في المتجر',
      '<a class="ops-link" href="#/orders">كل الطلبات' + I('chevron-left', { size: 16 }) + '</a>') +
      (list.length ? '<ul class="ops-latest">' + list.map(o => {
        const st = statusOf(o.status), isNew = unseen.has(o.id);
        return '<li><a class="ops-lrow' + (isNew ? ' ops-is-unseen' : '') + '" href="#/orders?id=' + encodeURIComponent(o.id) + '" data-go-order="' + esc(o.id) + '" data-arrive="' + esc(o.id) + '" style="--c:' + hex(st.color) + '">' +
          avatar(o.customer.name) +
          '<span class="ops-lrow-main"><b class="ops-ellip">' + (isNew ? '<i class="ops-unseen" aria-hidden="true"></i><span class="sr-only">وصل دلوقتي: </span>' : '') + esc(o.customer.name) + '</b>' +
          '<small class="ops-ellip"><span dir="ltr">' + esc(o.id) + '</span>' + SEP + esc(S.timeAgo(o.createdAt)) + '</small></span>' +
          '<span class="ops-lrow-side"><b>' + money(o.totals.total) + '</b>' + pill(o.status) + '</span></a></li>';
      }).join('') + '</ul>'
      : emptyHTML('orders', 'لسه مفيش طلبات', 'أول ما زبون يطلب من المتجر هيظهر هنا على طول — مع تنبيه وصوت'));
  };

  /* ---------- top products ---------- */
  PANELS.top = (sec, d) => {
    const top = (d.stats.top || []).filter(x => x && x.product);
    const max = top.reduce((m, x) => Math.max(m, x.qty || 0), 0) || 1;
    const anim = dash.first && !reduced();
    sec.innerHTML = head('ops-top-h', gemIc(), 'الأكثر طلبًا', 'بعدد القطع في كل الطلبات (من غير الملغي)') +
      (top.length ? '<ol class="ops-top' + (anim ? ' ops-anim' : '') + '">' + top.map((x, i) => {
        const p = x.product, pct = Math.max(5, Math.round((x.qty || 0) / max * 100));
        const cat = S.CATEGORIES.find(c => c.id === p.category);
        return '<li><a class="ops-trow" href="#/products?edit=' + encodeURIComponent(p.id) + '" data-go-product="' + esc(p.id) + '">' +
          '<span class="ops-rank' + (i === 0 ? ' ops-is-first' : '') + '">' + nf(i + 1) + '</span>' + thumb(p) +
          '<span class="ops-trow-main"><span class="ops-trow-name"><b class="ops-ellip">' + esc(p.name) + '</b>' + (cat ? '<small>' + esc(cat.name) + '</small>' : '') + '</span>' +
          '<span class="ops-track"><i style="--w:' + pct + '%;--d:' + (i * 90) + 'ms"></i></span></span>' +
          '<span class="ops-trow-val"><b>' + nf(x.qty) + '</b><small>' + esc(plural(x.qty, W.pieceNoun)) + '</small></span></a></li>';
      }).join('') + '</ol>'
      : emptyHTML('box', 'لسه مفيش مبيعات تتحسب', 'أول ما الطلبات تيجي هتعرف أكتر عطر بيتباع'));
  };

  /* ---------- low stock (grouped per product) ---------- */
  function groupLow(low) {
    const m = new Map();
    (low || []).forEach(x => {
      if (!x || !x.product || !x.variant) return;
      const id = x.product.id;
      if (!m.has(id)) m.set(id, { product: x.product, variants: [] });
      m.get(id).variants.push(x.variant);
    });
    return Array.from(m.values()).map(g => {
      g.min = Math.min.apply(null, g.variants.map(v => v.stock || 0));
      g.out = g.variants.filter(v => !(v.stock > 0)).length;
      return g;
    }).sort((a, b) => a.min - b.min || b.out - a.out);
  }
  PANELS.low = (sec, d) => {
    const groups = groupLow(d.stats.low);
    const thr = Number(d.settings.lowStockThreshold) || 0;
    sec.innerHTML = head('ops-low-h', '<span class="ops-title-ic ops-is-gold">' + I('alert', { size: 16 }) + '</span>',
      'محتاج يتزوّد' + (groups.length ? ' <span class="ops-count-badge">' + nf(groups.length) + '</span>' : ''),
      'أي حجم فاضل منه ' + esc(nf(thr)) + ' أو أقل') +
      (groups.length ? '<ul class="ops-lowlist">' + groups.map(g => {
        const p = g.product;
        const chips = g.variants.slice().sort((a, b) => (a.stock || 0) - (b.stock || 0)).map(v =>
          '<span class="ops-vchip ' + (v.stock > 0 ? 'ops-is-low' : 'ops-is-out') + '">' + esc(v.size || '—') + SEP + (v.stock > 0 ? 'فاضل ' + nf(v.stock) : 'نفد') + '</span>').join('');
        return '<li><a class="ops-lowrow" href="#/products?edit=' + encodeURIComponent(p.id) + '" data-go-product="' + esc(p.id) + '">' + thumb(p) +
          '<span class="ops-lowmain"><span class="ops-lowname"><b class="ops-ellip">' + esc(p.name) + '</b>' +
          (S.inStock(p) ? '' : '<span class="badge badge-danger">خلصان كله</span>') + (p.active === false ? '<span class="badge badge-muted">مخفي</span>' : '') + '</span>' +
          '<span class="ops-vchips">' + chips + '</span></span>' +
          '<span class="ops-lowcta">زوّد' + I('chevron-left', { size: 16 }) + '</span></a></li>';
      }).join('') + '</ul>'
      : emptyHTML('check', 'كل المنتجات متوفرة بكميات كويسة', ''));
  };

  /* ---------- "بلّغني لما يرجع" waitlist ---------- */
  function waitMsg(w, p, s) {
    return 'أهلاً يا ' + (firstName(w.name) || 'فندم') + ' 👋\n' +
      'عطر «' + (p ? p.name : 'اللي طلبته') + '» رجع متوفر تاني في ' + (s.storeName || 'العربية للعطور') + ' ✨\n' +
      'تحب نجهزلك واحدة؟ الدفع عند الاستلام.';
  }
  PANELS.wait = (sec, d) => {
    const isBack = w => !!(d.pmap[w.productId] && S.inStock(d.pmap[w.productId]));
    const list = d.wait.slice().sort((a, b) => (isBack(b) - isBack(a)) || ((b.at || 0) - (a.at || 0)));   // back-in-stock first
    const ready = list.filter(isBack).length;
    const shown = dash.waitAll ? list : list.slice(0, 6);
    sec.innerHTML = head('ops-wait-h', '<span class="ops-title-ic">' + I('bell', { size: 16 }) + '</span>',
      'بلّغني لما يرجع' + (list.length ? ' <span class="ops-count-badge' + (ready ? ' ops-is-emerald' : '') + '">' + nf(list.length) + '</span>' : ''),
      ready ? esc(plural(ready, READY_F)) : 'زباين طلبوا نبلّغهم أول ما المنتج يرجع') +
      (list.length ? '<ul class="ops-waitlist">' + shown.map(w => {
        const p = d.pmap[w.productId];
        const back = !!(p && S.inStock(p));
        const name = String(w.name || '').trim() || 'عميل';
        const wa = S.waLink(w.phone, waitMsg(w, p, d.settings));
        return '<li class="ops-witem' + (back ? ' ops-is-back' : '') + '" data-wid="' + esc(w.id) + '">' + thumb(p) +
          '<div class="ops-wmain">' +
            '<div class="ops-wtop"><b class="ops-ellip">' + esc(p ? p.name : 'منتج اتمسح') + '</b>' +
              (back ? '<span class="badge badge-emerald">رجع متوفر</span>' : '<span class="badge badge-muted">لسه ناقص</span>') + '</div>' +
            '<p class="ops-wmeta"><span class="ops-ellip">' + esc(name) + '</span><span dir="ltr">' + esc(w.phone) + '</span><span>' + esc(S.timeAgo(w.at)) + '</span></p>' +
            '<div class="ops-wact">' +
              (!p ? '<span class="ops-sub">المنتج ده اتمسح من المتجر</span>'
                : back ? '<a class="btn btn-wa btn-sm ops-btn-sm" href="' + esc(wa) + '" target="_blank" rel="noopener">' + I('whatsapp') + 'بلّغه إنه رجع</a>'
                : '<a class="btn btn-outline btn-sm ops-btn-sm" href="#/products?edit=' + encodeURIComponent(p.id) + '" data-go-product="' + esc(p.id) + '">' + I('box') + 'زوّد المخزون</a>' +
                  '<a class="icon-btn ops-wa-ic ops-wa-sm" href="' + esc(wa) + '" target="_blank" rel="noopener" aria-label="' + esc('بلّغ ' + name + ' على الواتساب إن العطر رجع') + '" title="الرسالة بتقول إنه رجع متوفر — ابعتها لما يرجع فعلًا">' + I('whatsapp', { size: 18 }) + '</a>') +
            '</div>' +
          '</div>' +
          '<button type="button" class="ops-icon-sm ops-wrm" data-wait-remove="' + esc(w.id) + '" aria-label="' + esc('شيل طلب ' + name) + '">' + I('trash', { size: 18 }) + '</button>' +
          '</li>';
      }).join('') + '</ul>' +
      (list.length > 6 ? '<button type="button" class="btn btn-ghost btn-sm ops-btn-sm ops-more-btn" data-wait-all>' + (dash.waitAll ? 'اعرض أقل' : 'اعرض الكل (' + nf(list.length) + ')') + '</button>' : '')
      : emptyHTML('bell', 'مفيش حد مستني منتج دلوقتي', 'لما منتج يخلص، الزبون يقدر يطلب نبلّغه أول ما يرجع — وطلبه هيظهر هنا'));
  };
  function removeWait(id) {
    if (!id || pendingWait.has(id)) return;
    const root = dash.root;
    const row = root && root.querySelector('[data-wid="' + cssEsc(id) + '"]');
    const nextRow = row && (row.nextElementSibling || row.previousElementSibling);
    const nextId = nextRow && nextRow.getAttribute('data-wid');
    pendingWait.set(id, setTimeout(() => commitWait(id), 5600));
    const finish = () => {
      paintDash(['wait', 'hero']);
      const sec = document.getElementById('ops-wait');
      const btn = nextId && sec && sec.querySelector('[data-wait-remove="' + cssEsc(nextId) + '"]');
      focusEl(btn || sec);
    };
    if (row && !reduced()) { row.classList.add('ops-leaving'); setTimeout(finish, 260); } else finish();
    B.toast('اتشال طلب التنبيه', {
      duration: 5200,
      action: { label: 'تراجع', onClick: () => { clearTimeout(pendingWait.get(id)); pendingWait.delete(id); paintDash(['wait', 'hero']); } }
    });
  }

  function onDashClick(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    const mode = t.closest('[data-mode]');
    if (mode) {
      if (mode.getAttribute('data-mode') !== dash.mode) {
        dash.mode = mode.getAttribute('data-mode'); dash.animChart = true;
        paintDash(['chart']);
        focusEl(dash.root && dash.root.querySelector('[data-mode="' + dash.mode + '"]'));
      }
      return;
    }
    const rm = t.closest('[data-wait-remove]');
    if (rm) { removeWait(rm.getAttribute('data-wait-remove')); return; }
    if (t.closest('[data-wait-all]')) { dash.waitAll = !dash.waitAll; paintDash(['wait']); focusEl(dash.root && dash.root.querySelector('[data-wait-all]')); return; }
    const jump = t.closest('[data-jump]');
    if (jump) {
      const el = document.getElementById(jump.getAttribute('data-jump'));
      if (el) {
        el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
        focusEl(el);
        el.classList.remove('ops-glow'); void el.offsetWidth; el.classList.add('ops-glow');
      }
      return;
    }
    if (!plainClick(e)) return;      // let ctrl/cmd-click open links in a new tab
    const st = t.closest('[data-go-status]');
    if (st) { e.preventDefault(); A.go('orders', { status: st.getAttribute('data-go-status') }); return; }
    const od = t.closest('[data-go-order]');
    if (od) { e.preventDefault(); A.go('orders', { id: od.getAttribute('data-go-order') }); return; }
    const pr = t.closest('[data-go-product]');
    if (pr) { e.preventDefault(); A.go('products', { edit: pr.getAttribute('data-go-product') }); }
  }

  A.register({ id: 'dashboard', title: 'الرئيسية', icon: 'chart', order: 10, render: renderDashboard, onLeave: teardownDashboard });

  /* ================================================================== */
  /* الطلبات — ORDERS                                                     */
  /* ================================================================== */
  const RANGES = [{ id: 'today', name: 'النهارده' }, { id: '7d', name: 'آخر ٧ أيام' }, { id: 'all', name: 'الكل' }];
  const ARRIVED_F = { one: 'وصل طلب جديد من المتجر ومش ظاهر بالفلاتر دي', two: 'وصل طلبين جداد ومش ظاهرين بالفلاتر دي', few: 'وصل {n} طلبات جديدة ومش ظاهرة بالفلاتر دي', many: 'وصل {n} طلب جديد ومش ظاهرين بالفلاتر دي' };
  const PIECES = { zero: 'ولا قطعة', one: 'قطعة واحدة', two: 'قطعتين', few: '{n} قطع', many: '{n} قطعة' };
  const ord = { root: null, status: 'all', q: '', range: 'all', day: null, limit: PAGE, panel: null, panelId: null, tpl: null, inv: null, leaving: false, just: null, flash: null, qTimer: 0 };

  function renderOrders(el, ctx) {
    leaveOrders();
    ord.leaving = false;
    const p = ctx.params || {};
    ord.status = STATUS[p.status] ? p.status : 'all';
    ord.q = String(p.q || '');
    ord.day = null; ord.range = 'all';
    if (p.day && isFinite(Number(p.day))) { ord.day = dayStart(Number(p.day)); ord.range = 'day'; }
    else if (p.range === 'today' || p.range === '7d') ord.range = p.range;
    ord.limit = PAGE;
    el.innerHTML =
      '<div class="ops-wrap"><div class="ops-orders">' +
        '<div class="ops-otools">' +
          '<div class="ops-search">' + I('search', { size: 18 }) +
            '<label class="sr-only" for="ops-oq">دوّر في الطلبات</label>' +
            '<input id="ops-oq" class="input" type="search" placeholder="دوّر بالاسم أو الموبايل أو رقم الطلب" autocomplete="off" spellcheck="false" enterkeyhint="search">' +
            '<button type="button" class="ops-clear" data-clear aria-label="امسح البحث" hidden>' + I('close', { size: 16 }) + '</button>' +
          '</div>' +
          '<div class="seg ops-seg ops-range" role="group" aria-label="الفترة"></div>' +
        '</div>' +
        '<div class="ops-segscroll"><div class="seg ops-seg ops-sseg" role="group" aria-label="حالة الطلب"></div></div>' +
        '<div class="ops-newbar" hidden></div>' +
        '<div class="ops-ometa"><p class="ops-count-line" aria-live="polite"></p>' +
          '<button type="button" class="btn btn-ghost btn-sm ops-btn-sm" data-reset hidden>' + I('close', { size: 16 }) + 'امسح الفلاتر</button></div>' +
        '<div class="ops-olist"></div>' +
      '</div></div>';
    ord.root = el.querySelector('.ops-orders');
    const input = ord.root.querySelector('#ops-oq');
    input.value = ord.q;
    ord.root.addEventListener('click', onOrdersClick);
    input.addEventListener('input', () => {
      updateClear();
      clearTimeout(ord.qTimer);
      ord.qTimer = setTimeout(() => setQuery(input.value, true), 140);
    });
    input.addEventListener('keydown', e => { if (e.key === 'Escape' && input.value) { e.preventDefault(); setQuery('', false); } });
    updateClear();
    paintOrders();
    const repaint = coalesce(() => { paintOrders(); renderPanel(false); }, 40);
    ctx.on('orders', repaint);
    ctx.on('settings', repaint);
    ctx.on('products', coalesce(() => renderPanel(false), 60));
    if (p.id) openOrder(p.id, { fromParam: true });
  }
  function leaveOrders() {
    ord.leaving = true;
    clearTimeout(ord.qTimer);
    if (ord.inv) { const iv = ord.inv; ord.inv = null; iv.onClose = null; iv.close(); }
    if (ord.panel) { const pn = ord.panel; ord.panel = null; ord.panelId = null; pn.onClose = null; pn.close(); }
    ord.root = null;
  }

  function inRange(o) {
    if (ord.range === 'all') return true;
    const t0 = dayStart();                                   // same day boundaries as Store.stats()
    if (ord.range === 'today') return o.createdAt >= t0;
    if (ord.range === '7d') return o.createdAt >= t0 - 6 * DAY;
    if (ord.range === 'day' && ord.day != null) return o.createdAt >= ord.day && o.createdAt < ord.day + DAY;
    return true;
  }
  function matchOrder(o, q) {
    const raw = String(q || '').trim();
    if (!raw) return true;
    const nq = norm(raw);
    if (norm(o.id).indexOf(nq) >= 0) return true;
    const digits = S.normalizePhone(raw);
    if (digits.length >= 3) {
      if (o.id.replace(/\D/g, '').indexOf(digits) >= 0) return true;
      const pc = phoneCore(digits);
      if (pc && phoneCore(o.customer.phone).indexOf(pc) >= 0) return true;
    }
    if (norm(o.customer.name).indexOf(nq) >= 0) return true;
    if (norm(S.govName(o.customer.gov)).indexOf(nq) >= 0) return true;
    return o.lines.some(l => norm(lineTitle(l)).indexOf(nq) >= 0);
  }
  const filtersActive = () => ord.status !== 'all' || ord.range !== 'all' || !!ord.q.trim();
  function syncUrl() {
    const q = [];
    if (ord.status !== 'all') q.push('status=' + encodeURIComponent(ord.status));
    if (ord.q.trim()) q.push('q=' + encodeURIComponent(ord.q.trim()));
    if (ord.range === 'day' && ord.day != null) q.push('day=' + ord.day);
    else if (ord.range !== 'all') q.push('range=' + ord.range);
    const next = '#/orders' + (q.length ? '?' + q.join('&') : '');
    if (location.hash !== next) { try { history.replaceState(history.state, '', next); } catch (e) { /* sandboxed */ } }
  }
  function updateClear() {
    const root = ord.root; if (!root) return;
    const input = root.querySelector('#ops-oq'), b = root.querySelector('[data-clear]');
    if (b && input) b.hidden = !input.value;
  }
  function setStatus(id) { ord.status = (id === 'all' || STATUS[id]) ? id : 'all'; ord.limit = PAGE; syncUrl(); paintOrders(); }
  function setRange(id) { if (!RANGES.some(r => r.id === id)) return; ord.range = id; ord.day = null; ord.limit = PAGE; syncUrl(); paintOrders(); }
  function setQuery(v, fromInput) {
    ord.q = String(v || '');
    const input = ord.root && ord.root.querySelector('#ops-oq');
    if (input && !fromInput) input.value = ord.q;
    updateClear(); ord.limit = PAGE; syncUrl(); paintOrders();
  }
  function resetFilters() { ord.status = 'all'; ord.range = 'all'; ord.day = null; setQuery('', false); }

  function paintOrders() {
    const root = ord.root;
    if (!isLive(root)) return;
    const all = getOrdersSafe();
    const base = all.filter(o => inRange(o) && matchOrder(o, ord.q));
    const counts = { all: base.length };
    S.STATUSES.forEach(s => { counts[s.id] = 0; });
    base.forEach(o => { counts[o.status] = (counts[o.status] || 0) + 1; });
    const list = ord.status === 'all' ? base : base.filter(o => o.status === ord.status);

    // keep keyboard focus on the same control across the re-render
    const ae = document.activeElement;
    let keep = null;
    if (ae && root.contains(ae)) {
      ['data-status', 'data-range', 'data-open'].some(a => { const v = ae.getAttribute(a); if (v != null) { keep = '[' + a + '="' + cssEsc(v) + '"]'; return true; } return false; });
    }

    root.querySelector('.ops-range').innerHTML = RANGES.map(r => '<button type="button" data-range="' + r.id + '" aria-pressed="' + (ord.range === r.id) + '">' + r.name + '</button>').join('') +
      (ord.range === 'day' && ord.day != null
        ? '<button type="button" class="ops-daychip" data-range="all" aria-pressed="true" aria-label="' + esc('بيعرض يوم ' + fDayShort(ord.day) + ' بس — دوس تلغي فلتر اليوم') + '">' + esc(fDayShort(ord.day)) + I('close', { size: 14 }) + '</button>' : '');
    root.querySelector('.ops-sseg').innerHTML = [{ id: 'all', name: 'الكل' }].concat(S.STATUSES).map(s =>
      '<button type="button" data-status="' + esc(s.id) + '" aria-pressed="' + (ord.status === s.id) + '"' + (s.color ? ' style="--c:' + hex(s.color) + '"' : '') + '>' +
      (s.color ? '<i class="ops-sdot" aria-hidden="true"></i>' : '') + esc(s.name) + '<span class="ops-segcount">' + nf(counts[s.id] || 0) + '</span></button>').join('');

    const valued = list.filter(o => o.status !== 'cancelled');
    const sum = valued.reduce((a, o) => a + o.totals.total, 0);
    root.querySelector('.ops-count-line').innerHTML = '<b>' + esc(plural(list.length, W.orders)) + '</b>' + (valued.length ? SEP + 'بقيمة ' + money(sum) : '');
    root.querySelector('.ops-ometa [data-reset]').hidden = !filtersActive();

    const shown = new Set(list.map(o => o.id));
    const hiddenNew = all.filter(o => unseen.has(o.id) && !shown.has(o.id)).length;
    const bar = root.querySelector('.ops-newbar');
    bar.hidden = !hiddenNew;
    bar.innerHTML = hiddenNew ? '<i class="ops-unseen" aria-hidden="true"></i><span>' + esc(plural(hiddenNew, ARRIVED_F)) + '</span><button type="button" class="btn btn-emerald btn-sm ops-btn-sm" data-shownew>اعرضه</button>' : '';

    const box = root.querySelector('.ops-olist');
    if (!list.length) {
      box.innerHTML = all.length
        ? emptyHTML('search', 'مفيش طلبات بالفلاتر دي', 'جرّب كلمة تانية أو امسح الفلاتر', '<button type="button" class="btn btn-outline" data-reset>امسح الفلاتر</button>')
        : emptyHTML('orders', 'لسه مفيش طلبات', 'أول ما زبون يطلب من المتجر، الطلب هيظهر هنا على طول مع تنبيه وصوت', '<a class="btn btn-outline" href="index.html" target="_blank" rel="noopener">' + I('store') + 'افتح المتجر</a>');
    } else {
      const page = list.slice(0, ord.limit);
      const rest = list.length - page.length;
      box.innerHTML = '<div class="ops-tablewrap"><table class="ops-otable"><caption class="sr-only">الطلبات</caption><thead><tr>' +
        '<th scope="col">الطلب</th><th scope="col">العميل</th><th scope="col" class="ops-c-gov">المحافظة</th><th scope="col" class="ops-c-items">المنتجات</th>' +
        '<th scope="col" class="ops-c-total">الإجمالي</th><th scope="col">الحالة</th><th scope="col" class="ops-c-go"><span class="sr-only">تفاصيل</span></th>' +
        '</tr></thead><tbody>' + page.map(orderRow).join('') + '</tbody></table></div>' +
        (rest > 0 ? '<button type="button" class="btn btn-outline ops-more-btn" data-more>اعرض ' + esc(plural(Math.min(PAGE, rest), W.orders)) + ' كمان</button>' : '');
    }
    ord.flash = null;
    playArrivals(box);
    if (keep) focusEl(root.querySelector(keep));
  }
  function orderRow(o) {
    const st = statusOf(o.status), fi = firstItem(o), isNew = unseen.has(o.id);
    const gov = S.govName(o.customer.gov) || '—';
    const flags = (isGiftOrder(o) ? '<span class="ops-flag" title="هدية">' + I('gift', { size: 14 }) + '<span class="sr-only">هدية</span></span>' : '') +
      (o.coupon ? '<span class="ops-flag" title="كوبون">' + I('tag', { size: 14 }) + '<span class="sr-only">فيه كوبون</span></span>' : '') +
      (o.customer.notes ? '<span class="ops-flag" title="فيه ملاحظة من العميل">' + I('edit', { size: 14 }) + '<span class="sr-only">فيه ملاحظة</span></span>' : '');
    return '<tr class="ops-orow' + (isNew ? ' ops-is-unseen' : '') + (ord.flash === o.id ? ' ops-flash' : '') + '" data-id="' + esc(o.id) + '" data-arrive="' + esc(o.id) + '" style="--c:' + hex(st.color) + '">' +
      '<td class="ops-c-id"><button type="button" class="ops-oid" data-open="' + esc(o.id) + '">' + (isNew ? '<i class="ops-unseen" aria-hidden="true"></i>' : '') +
        '<span dir="ltr">' + esc(o.id) + '</span><span class="sr-only"> — ' + esc(o.customer.name) + (isNew ? ' — وصل دلوقتي' : '') + '، افتح التفاصيل</span></button>' +
        '<span class="ops-time">' + esc(S.timeAgo(o.createdAt)) + '</span></td>' +
      '<td class="ops-c-cust"><b class="ops-ellip">' + esc(o.customer.name) + '</b><span class="ops-cust-sub"><span class="ops-phone" dir="ltr">' + esc(o.customer.phone) + '</span>' +
        '<span class="ops-gov-inline">' + SEP + esc(gov) + '</span></span></td>' +
      '<td class="ops-c-gov">' + esc(gov) + '</td>' +
      '<td class="ops-c-items"><span class="ops-items"><span class="ops-ellip">' + esc(fi.text) + '</span>' + (fi.more ? '<span class="ops-more">+' + nf(fi.more) + '</span>' : '') + flags + '</span></td>' +
      '<td class="ops-c-total"><b>' + money(o.totals.total) + '</b></td>' +
      '<td class="ops-c-status">' + pill(o.status) + '</td>' +
      '<td class="ops-c-go" aria-hidden="true">' + I('chevron-left', { size: 18 }) + '</td></tr>';
  }
  function onOrdersClick(e) {
    const t = e.target;
    const root = ord.root;
    if (!t || !t.closest || !root) return;
    const st = t.closest('[data-status]'); if (st) { setStatus(st.getAttribute('data-status')); return; }
    const rg = t.closest('[data-range]'); if (rg) { setRange(rg.getAttribute('data-range')); return; }
    const op = t.closest('[data-open]'); if (op) { openOrder(op.getAttribute('data-open')); return; }
    if (t.closest('[data-more]')) {
      const from = ord.limit; ord.limit += PAGE; paintOrders();
      const rows = root.querySelectorAll('.ops-orow [data-open]');
      focusEl(rows[from] || rows[rows.length - 1]);
      return;
    }
    if (t.closest('[data-reset]')) { resetFilters(); focusEl(root.querySelector('#ops-oq')); return; }
    if (t.closest('[data-clear]')) { setQuery('', false); focusEl(root.querySelector('#ops-oq')); return; }
    if (t.closest('[data-shownew]')) {
      const first = getOrdersSafe().find(o => unseen.has(o.id));
      resetFilters();
      if (first) focusEl(root.querySelector('[data-open="' + cssEsc(first.id) + '"]'));
      return;
    }
    if (t.closest('a,button,input,select,textarea,label,summary')) return;
    const tr = t.closest('tr[data-id]');
    if (tr && root.contains(tr)) openOrder(tr.getAttribute('data-id'));
  }

  /* ---------- order detail panel ---------- */
  const WA_TPL = [{ id: 'new', label: 'نأكد الطلب' }, { id: 'confirmed', label: 'اتأكد' }, { id: 'shipped', label: 'اتشحن' }, { id: 'delivered', label: 'اتسلم' }, { id: 'cancelled', label: 'اتلغى' }];
  const currentTpl = o => ord.tpl || (STATUS[o.status] ? o.status : 'new');
  function waText(o, tpl) {
    const n = firstName(o.customer.name) || 'فندم';
    const st = storeName(), total = moneyT(o.totals.total), id = o.id;
    const where = [S.govName(o.customer.gov), o.customer.address].filter(Boolean).join(' — ');
    switch (tpl) {
      case 'confirmed': return 'أهلاً يا ' + n + ' ✨\nطلبك رقم ' + id + ' اتأكد، وبنجهزه دلوقتي بكل حب.\nهيوصلك خلال ٢–٤ أيام، والدفع عند الاستلام: ' + total + '.\n' + st;
      case 'shipped': return 'خبر حلو يا ' + n + ' 🚚\nطلبك رقم ' + id + ' اتشحن وفي الطريق ليك.\nالمندوب هيكلمك قبل ما يوصل — جهّز ' + total + ' عند الاستلام.\n' + st;
      case 'delivered': return 'يا رب يكون عجبك يا ' + n + ' 🤍\nطلبك رقم ' + id + ' اتسلم. لو عندك دقيقة قولّنا رأيك في الريحة — رأيك بيفرق معانا جدًا.\n' + st;
      case 'cancelled': return 'أهلاً يا ' + n + '،\nللأسف طلبك رقم ' + id + ' اتلغى. لو حابب تطلبه تاني أو عندك أي سؤال إحنا موجودين على الواتساب في أي وقت 🌿\n' + st;
      default: return 'أهلاً يا ' + n + ' 👋 معاك ' + st + '.\nوصلنا طلبك رقم ' + id + ' بإجمالي ' + total + '.\nممكن تأكدلنا العنوان: ' + (where || '—') + '؟ وأول ما تأكد هنجهزه على طول 🌿';
    }
  }
  function openWA(o, tpl) { try { window.open(S.waLink(o.customer.phone, waText(o, tpl)), '_blank', 'noopener'); } catch (e) { /* popup blocked */ } }

  function openOrder(id, opts) {
    opts = opts || {};
    const o = findOrder(id);
    if (opts.fromParam) syncUrl();                       // drop ?id= from the address bar, keep the filters
    if (!o) { B.toast('مش لاقي الطلب ' + id + ' — يمكن يكون اتمسح', { type: 'error' }); return; }
    const wasUnseen = unseen.delete(o.id);
    ord.tpl = null; ord.just = null;
    if (ord.panel) { ord.panelId = o.id; renderPanel(true); }
    else {
      const pn = A.panel({ title: 'طلب ' + o.id, side: 'drawer' });
      pn.el.classList.add('ops-odrawer');
      ord.panel = pn; ord.panelId = o.id;
      pn.el.addEventListener('click', onPanelClick);
      pn.onClose = () => {
        const was = ord.panelId;
        ord.panel = null; ord.panelId = null; ord.tpl = null;
        if (ord.inv) { const iv = ord.inv; ord.inv = null; iv.onClose = null; iv.close(); }
        if (!ord.leaving) setTimeout(() => {
          const ae = document.activeElement;
          if ((!ae || ae === document.body) && isLive(ord.root)) focusEl(ord.root.querySelector('[data-open="' + cssEsc(was) + '"]'));
        }, 40);
      };
      renderPanel(true);
    }
    if (wasUnseen) paintOrders();
  }
  function renderPanel(resetScroll) {
    const pn = ord.panel;
    if (!pn) return;
    const o = findOrder(ord.panelId);
    if (!o) { pn.close(); B.toast('الطلب ده اتمسح من مكان تاني', { type: 'error' }); return; }
    const ae = document.activeElement;
    const hadFocus = !!(ae && pn.el.contains(ae) && !ae.classList.contains('close-btn'));
    let key = null;
    if (hadFocus) ['data-act', 'data-tpl'].some(a => { const v = ae.getAttribute(a); if (v) { key = '[' + a + '="' + v + '"]'; return true; } return false; });
    const top = resetScroll ? 0 : pn.body.scrollTop;
    pn.setTitle('طلب ' + o.id);
    pn.body.innerHTML = panelBody(o);
    pn.showFoot(panelFoot(o));
    pn.body.scrollTop = top;
    ord.just = null;
    if (hadFocus) focusEl((key && pn.el.querySelector(key)) || pn.foot.querySelector('button,a') || pn.el.querySelector('.close-btn'));
  }
  const isoOf = ts => (isFinite(ts) && ts > 0 ? new Date(ts).toISOString() : '');
  function lastAt(o, id) { let at = null; o.history.forEach(h => { if (h.status === id && (at == null || h.at > at)) at = h.at; }); return at; }
  function panelBody(o) {
    const s = S.getSettings(), pmap = productMap(), st = statusOf(o.status);
    const cancelled = o.status === 'cancelled', done = o.status === 'delivered';
    const pieces = o.lines.reduce((a, l) => a + (Number(l.qty) || 0), 0);
    const tags = [];
    if (isGiftOrder(o)) tags.push('<span class="ops-tag ops-is-gift">' + I('gift', { size: 14 }) + 'هدية</span>');
    if (o.coupon) tags.push('<span class="ops-tag">' + I('tag', { size: 14 }) + '<span dir="ltr">' + esc(o.coupon) + '</span></span>');
    if (o.totals.giftUnlocked) tags.push('<span class="ops-tag ops-is-emerald">' + I('sparkle', { size: 14 }) + 'ليه هدية مجانية</span>');
    if (o.customer.notes) tags.push('<span class="ops-tag">' + I('edit', { size: 14 }) + 'فيه ملاحظة</span>');
    return '<section class="ops-osum" style="--c:' + hex(st.color) + '">' +
        '<div class="ops-osum-row">' + pill(o.status) + '<span class="ops-osum-when">' + esc(S.fmtDate(o.createdAt)) + SEP + esc(S.timeAgo(o.createdAt)) + '</span></div>' +
        '<div class="ops-osum-total"><span>' + (cancelled ? 'إجمالي الطلب (اتلغى)' : done ? 'اتحصّل من العميل' : 'المطلوب تحصيله') + '</span>' +
          '<strong>' + money(o.totals.total) + '</strong>' +
          '<small>' + I('cash', { size: 15 }) + 'الدفع عند الاستلام' + SEP + esc(plural(pieces, PIECES)) + '</small></div>' +
        (tags.length ? '<div class="ops-tags">' + tags.join('') + '</div>' : '') +
      '</section>' +
      timelineHTML(o) + customerHTML(o) + waHTML(o) + linesHTML(o, pmap, s) + totalsHTML(o, s) + actionsHTML(o);
  }
  function timelineHTML(o) {
    let steps;
    if (o.status === 'cancelled') {
      steps = FLOW.filter(f => o.history.some(h => h.status === f)).map(f => ({ id: f, state: 'done', at: lastAt(o, f) }))
        .concat([{ id: 'cancelled', state: 'cancelled', at: lastAt(o, 'cancelled') }]);
    } else {
      const cur = FLOW.indexOf(o.status);
      steps = FLOW.map((f, i) => ({
        id: f,
        state: cur < 0 ? 'todo' : i < cur ? 'done' : i === cur ? (f === 'delivered' ? 'final' : 'current') : (i === cur + 1 ? 'next' : 'todo'),
        at: cur >= 0 && i <= cur ? lastAt(o, f) : null
      }));
    }
    const items = steps.map(s => {
      const meta = statusOf(s.id);
      const icon = s.state === 'cancelled' ? I('close', { size: 15 }) : (s.state === 'done' || s.state === 'final') ? I('check', { size: 15 }) : s.state === 'current' ? '<i class="ops-step-core"></i>' : '';
      const when = s.at ? '<time datetime="' + isoOf(s.at) + '">' + esc(fDayShort(s.at)) + '<br>' + esc(fTime(s.at)) + '</time>'
        : (s.state === 'next' ? '<span class="ops-step-hint">الخطوة الجاية</span>' : '');
      return '<li class="ops-step is-' + s.state + (ord.just === s.id ? ' ops-just' : '') + '" style="--c:' + hex(meta.color) + '"' + (s.state === 'current' || s.state === 'final' || s.state === 'cancelled' ? ' aria-current="step"' : '') + '>' +
        '<span class="ops-step-dot" aria-hidden="true">' + icon + '</span><span class="ops-step-name">' + esc(meta.name) + '</span>' + when + '</li>';
    }).join('');
    const hist = o.history.slice().sort((a, b) => (a.at || 0) - (b.at || 0));
    const more = hist.length > steps.filter(s => s.at).length
      ? '<details class="ops-hist"><summary>السجل بالتفصيل</summary><ol>' + hist.map(h => '<li>' + pill(h.status) + '<span>' + esc(S.fmtDate(h.at)) + '</span></li>').join('') + '</ol></details>' : '';
    return '<section class="ops-sec"><h3 class="ops-sec-title">' + I('clock', { size: 16 }) + 'مراحل الطلب</h3><ol class="ops-steps">' + items + '</ol>' + more + '</section>';
  }
  function customerHTML(o) {
    const c = o.customer, zone = S.zoneForGov(c.gov), tel = S.normalizePhone(c.phone);
    return '<section class="ops-sec"><h3 class="ops-sec-title">' + I('user', { size: 16 }) + 'العميل</h3>' +
      '<div class="ops-cust">' + avatar(c.name) +
        '<div class="ops-cust-main"><b>' + esc(c.name) + '</b><span class="ops-phone" dir="ltr">' + esc(c.phone || '—') + '</span></div>' +
        (tel ? '<a class="btn btn-outline btn-sm ops-btn-sm ops-call" href="tel:' + esc(tel) + '">' + I('phone') + 'اتصل</a>' : '') +
      '</div>' +
      '<div class="ops-addr">' + I('pin', { size: 18 }) + '<div class="ops-addr-t"><p class="ops-addr-gov"><b>' + esc(S.govName(c.gov) || 'من غير محافظة') + '</b>' +
        (zone ? '<span class="ops-zone">' + esc(zone.name) + '</span>' : '') + '</p>' +
        '<p>' + esc(c.address || '—') + '</p><small>' + (o.totals.shipping ? 'اتحسب شحن ' + money(o.totals.shipping) : 'الشحن مجاني للطلب ده') + '</small></div></div>' +
      (c.notes ? '<div class="ops-note">' + I('edit', { size: 16 }) + '<p><b>ملاحظة العميل: </b>' + esc(c.notes) + '</p></div>' : '') +
      '</section>';
  }
  function waHTML(o) {
    const tpl = currentTpl(o), text = waText(o, tpl);
    return '<section class="ops-sec ops-wa"><h3 class="ops-sec-title">' + I('whatsapp', { size: 16 }) + 'رسالة جاهزة للعميل</h3>' +
      '<div class="chips ops-wa-chips" role="group" aria-label="اختار الرسالة">' +
        WA_TPL.map(t => '<button type="button" class="chip" data-tpl="' + t.id + '" aria-pressed="' + (t.id === tpl) + '">' + esc(t.label) + '</button>').join('') + '</div>' +
      '<div class="ops-bubble"><p data-bubble>' + esc(text).replace(/\n/g, '<br>') + '</p></div>' +
      '<div class="ops-wa-actions">' +
        '<a class="btn btn-wa ops-btn" data-wa href="' + esc(S.waLink(o.customer.phone, text)) + '" target="_blank" rel="noopener">' + I('whatsapp') + 'ابعتها على الواتساب</a>' +
        '<button type="button" class="btn btn-ghost ops-btn" data-act="copy-wa">' + I('copy') + 'انسخها</button>' +
      '</div></section>';
  }
  function setTpl(id) {
    const pn = ord.panel;
    if (!pn || !WA_TPL.some(t => t.id === id)) return;
    const o = findOrder(ord.panelId); if (!o) return;
    ord.tpl = id;
    const text = waText(o, id), href = S.waLink(o.customer.phone, text);
    $$('[data-tpl]', pn.el).forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-tpl') === id)));
    const bub = pn.el.querySelector('[data-bubble]');
    if (bub) { bub.innerHTML = esc(text).replace(/\n/g, '<br>'); pulseIn(bub.parentNode); }
    $$('[data-wa]', pn.el).forEach(a => a.setAttribute('href', href));
  }
  function pulseIn(el) { if (!el || reduced()) return; el.classList.remove('ops-pop'); void el.offsetWidth; el.classList.add('ops-pop'); }
  function giftCard(to, msg) {
    if (!to && !msg) return '';
    return '<figure class="ops-giftcard"><figcaption>' + (to ? 'إلى: ' + esc(to) : 'كارت الهدية') + '</figcaption>' + (msg ? '<blockquote>' + esc(msg) + '</blockquote>' : '') + '</figure>';
  }
  function linesHTML(o, pmap, s) {
    const colors = s.giftBox && Array.isArray(s.giftBox.colors) ? s.giftBox.colors : [];
    const rows = o.lines.map(l => {
      const qty = Math.max(0, Number(l.qty) || 0), unit = Number(l.unitPrice) || 0;
      const bundle = l.kind === 'discovery' || l.kind === 'giftbox';
      let sub = '';
      if (bundle) {
        const items = Array.isArray(l.items) ? l.items.filter(Boolean) : [];
        sub += '<ul class="ops-bitems">' + items.map(it => {
          const ip = pmap[it.productId];
          return '<li>' + thumb(ip, 'ops-is-mini') + '<span class="ops-ellip">' + esc(it.title || (ip && ip.name) || 'منتج') + '</span><small>' + esc(it.size || '') + '</small></li>';
        }).join('') + '</ul>';
        if (l.kind === 'giftbox') {
          const m = l.meta || {};
          const col = colors.find(c => c && c.name === m.color);
          const chips = (m.occasion && lineTitle(l).indexOf(m.occasion) < 0 ? '<span class="ops-tag">' + I('sparkle', { size: 14 }) + esc(m.occasion) + '</span>' : '') +
            (m.color ? '<span class="ops-tag"><i class="ops-swatch" style="background:' + hex(col && col.hex) + '"></i>علبة ' + esc(m.color) + '</span>' : '');
          if (chips) sub += '<div class="ops-tags">' + chips + '</div>';
          sub += giftCard(m.to, m.message);
        }
      }
      const art = l.kind === 'product' ? thumb(pmap[l.productId]) : '<span class="thumb ops-thumb ops-bundle-ic" aria-hidden="true">' + I(l.kind === 'giftbox' ? 'gift' : 'sparkle', { size: 22 }) + '</span>';
      return '<li class="ops-line">' + art + '<div class="ops-line-main"><b>' + esc(lineTitle(l)) + '</b>' +
        '<small>' + (l.kind === 'product' && l.size ? esc(l.size) + SEP : '') + nf(qty) + ' × ' + money(unit) + '</small>' + sub + '</div>' +
        '<b class="ops-line-total">' + money(unit * qty) + '</b></li>';
    });
    if (o.gift.wrap) {
      rows.push('<li class="ops-line ops-is-wrap"><span class="thumb ops-thumb ops-bundle-ic" aria-hidden="true">' + I('gift', { size: 22 }) + '</span>' +
        '<div class="ops-line-main"><b>تغليف هدية</b>' + (o.gift.to || o.gift.message ? giftCard(o.gift.to, o.gift.message) : '<small>من غير كارت</small>') + '</div>' +
        '<b class="ops-line-total">' + (o.totals.wrap ? money(o.totals.wrap) : '') + '</b></li>');
    }
    return '<section class="ops-sec"><h3 class="ops-sec-title">' + I('bag', { size: 16 }) + 'المنتجات <span class="ops-count-badge">' + nf(o.lines.length) + '</span></h3>' +
      (rows.length ? '<ul class="ops-lines">' + rows.join('') + '</ul>' : '<p class="ops-sub">الطلب ده مفيهوش منتجات</p>') + '</section>';
  }
  function totalsHTML(o, s) {
    const t = o.totals;
    const row = (k, v, cls) => '<div' + (cls ? ' class="' + cls + '"' : '') + '><dt>' + k + '</dt><dd>' + v + '</dd></div>';
    return '<section class="ops-sec"><h3 class="ops-sec-title">' + I('cash', { size: 16 }) + 'الحساب</h3><dl class="ops-totals">' +
      row('المنتجات', money(t.subtotal)) +
      (t.discount ? row('خصم' + (o.coupon ? ' <span class="ops-code" dir="ltr">' + esc(o.coupon) + '</span>' : ''), '<span class="ops-neg">−&nbsp;' + money(t.discount) + '</span>', 'ops-is-disc') : '') +
      row('الشحن', t.shipping ? money(t.shipping) : '<span class="ops-free">مجاني</span>') +
      (t.wrap ? row('تغليف هدية', money(t.wrap)) : '') +
      (t.giftUnlocked && s.gift && s.gift.label ? row(I('gift', { size: 14 }) + 'هدية مجانية', esc(s.gift.label), 'ops-is-gift') : '') +
      row('الإجمالي', money(t.total), 'ops-is-grand') + '</dl></section>';
  }
  function actionsHTML(o) {
    const canCancel = o.status !== 'cancelled' && o.status !== 'delivered';
    return '<section class="ops-actions" aria-label="إجراءات تانية">' +
      '<div class="ops-actgrid">' +
        '<button type="button" class="ops-act" data-act="print">' + I('print', { size: 20 }) + '<span>اطبع الفاتورة</span></button>' +
        '<button type="button" class="ops-act" data-act="copy">' + I('copy', { size: 20 }) + '<span>انسخ بيانات الشحن</span></button>' +
      '</div>' +
      '<div class="ops-danger">' +
        (canCancel ? '<button type="button" class="btn ops-btn ops-cancel" data-act="cancel">' + I('close') + 'إلغاء الطلب</button>' : '') +
        '<button type="button" class="btn btn-danger ops-btn" data-act="delete">' + I('trash') + 'مسح الطلب</button>' +
      '</div></section>';
  }
  function panelFoot(o) {
    const nx = NEXT[o.status];
    const wa = S.waLink(o.customer.phone, waText(o, currentTpl(o)));
    let main;
    if (nx) main = '<button type="button" class="btn btn-gold btn-lg ops-next" data-act="next">' + I(nx.icon) + esc(nx.label) + '</button>';
    else if (o.status === 'delivered') { const at = lastAt(o, 'delivered'); main = '<p class="ops-foot-done">' + I('check', { size: 18 }) + 'الطلب اتسلم' + (at ? ' — ' + esc(fDayShort(at)) : '') + '</p>'; }
    else if (o.status === 'cancelled') main = '<button type="button" class="btn btn-outline btn-lg ops-next" data-act="restore">' + I('exchange') + 'رجّع الطلب</button>';
    else main = '<button type="button" class="btn btn-outline btn-lg ops-next" data-act="restore">' + I('exchange') + 'رجّعه «جديد»</button>';
    return main + '<a class="icon-btn ops-foot-wa" data-wa href="' + esc(wa) + '" target="_blank" rel="noopener" aria-label="ابعت رسالة واتساب للعميل">' + I('whatsapp', { size: 22 }) + '</a>';
  }
  function onPanelClick(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    const tb = t.closest('[data-tpl]'); if (tb) { setTpl(tb.getAttribute('data-tpl')); return; }
    const a = t.closest('[data-act]'); if (!a) return;
    const o = findOrder(ord.panelId);
    if (!o) { renderPanel(false); return; }
    const act = a.getAttribute('data-act');
    const within = ord.panel && ord.panel.el;
    if (act === 'next') advance(o, a);
    else if (act === 'cancel') cancelOrder(o);
    else if (act === 'restore') restoreOrder(o);
    else if (act === 'delete') deleteOrderFlow(o);
    else if (act === 'print') openInvoice(o);
    else if (act === 'copy') copyText(shipText(o), within).then(ok => B.toast(ok ? 'اتنسخت بيانات الشحن — ابعتها للمندوب' : 'مقدرتش أنسخ — جرّب تاني', { type: ok ? 'success' : 'error' }));
    else if (act === 'copy-wa') copyText(waText(o, currentTpl(o)), within).then(ok => B.toast(ok ? 'اتنسخت الرسالة' : 'مقدرتش أنسخ — جرّب تاني', { type: ok ? 'success' : 'error' }));
  }
  function advance(o, btn) {
    const nx = NEXT[o.status];
    if (!nx) return;
    const upd = S.updateOrderStatus(o.id, nx.to);
    if (!upd) { B.toast('مقدرتش أغيّر حالة الطلب — يمكن اتغيّرت من مكان تاني', { type: 'error' }); renderPanel(false); return; }
    const fresh = norder(upd);
    ord.tpl = nx.to; ord.just = nx.to; ord.flash = o.id;
    B.toast(nx.done + ' ✓', { type: 'success', duration: 7000, action: { label: 'ابعت للعميل', onClick: () => openWA(fresh, nx.to) } });
    if (nx.to === 'delivered' && btn && !reduced()) { const r = btn.getBoundingClientRect(); B.confetti({ x: r.left + r.width / 2, y: r.top, count: 90 }); }
  }
  async function cancelOrder(o) {
    const ok = await A.confirm({ title: 'إلغاء الطلب ' + o.id + '؟', message: 'الكمية هترجع للمخزن تاني، وتقدر ترجّع الطلب بعدين لو غيّرت رأيك.', confirmText: 'أيوه، الغيه', cancelText: 'لا، سيبه', danger: true });
    if (!ok) return;
    const upd = S.updateOrderStatus(o.id, 'cancelled');
    if (!upd) { B.toast('مقدرتش ألغي الطلب — جرّب تاني', { type: 'error' }); return; }
    if (ord.panelId === o.id) { ord.tpl = 'cancelled'; ord.just = 'cancelled'; }
    ord.flash = o.id;
    const fresh = norder(upd);
    B.toast('الطلب اتلغى والكمية رجعت للمخزن', { duration: 7000, action: { label: 'بلّغ العميل', onClick: () => openWA(fresh, 'cancelled') } });
  }
  async function restoreOrder(o) {
    let message;
    if (o.status === 'cancelled') {
      const pmap = productMap(), short = [];
      o.lines.forEach(l => {
        const need = Number(l.qty) || 0;
        const check = (pid, size) => {
          const p = pmap[pid], v = p && (p.variants || []).find(x => x.size === size);
          if (!v || v.stock < need) short.push((p ? p.name : 'منتج اتمسح') + (size ? ' ' + size : ''));
        };
        if (l.kind === 'product') check(l.productId, l.size);
        else (l.items || []).forEach(it => { if (it) check(it.productId, it.size); });
      });
      message = 'الطلب هيرجع «جديد» والكمية هتتخصم من المخزن تاني.' + (short.length ? ' خلي بالك: الكمية مش كفاية في ' + short.join('، ') + '.' : '');
    } else message = 'حالة الطلب ده مش معروفة — هيرجع «جديد» عشان تكمل خطواته.';
    const ok = await A.confirm({ title: 'ترجّع الطلب ' + o.id + '؟', message, confirmText: 'رجّعه' });
    if (!ok) return;
    const upd = S.updateOrderStatus(o.id, 'new');
    if (!upd) { B.toast('مقدرتش أرجّع الطلب — جرّب تاني', { type: 'error' }); return; }
    if (ord.panelId === o.id) { ord.tpl = 'new'; ord.just = 'new'; }
    ord.flash = o.id;
    B.toast('الطلب رجع «جديد»', { type: 'success' });
  }
  async function deleteOrderFlow(o) {
    const active = o.status !== 'cancelled' && o.status !== 'delivered';
    const ok = await A.confirm({
      title: 'تمسح الطلب ' + o.id + ' نهائيًا؟',
      message: active ? 'المسح مش بيرجّع الكمية للمخزن، ومش هتقدر ترجّع الطلب تاني. لو عايز الكمية ترجع، الغي الطلب الأول.' : 'مش هتقدر ترجّع الطلب تاني بعد المسح.',
      confirmText: 'امسح نهائيًا', danger: true
    });
    if (!ok) return;
    if (ord.panel && ord.panelId === o.id) ord.panel.close();
    S.deleteOrder(o.id);
    B.toast('اتمسح الطلب ' + o.id, { type: 'success' });
  }
  function shipText(o) {
    const c = o.customer, L = [];
    L.push('طلب ' + o.id + ' — ' + statusOf(o.status).name);
    L.push('👤 ' + c.name);
    L.push('📞 ' + c.phone);
    L.push('📍 ' + [S.govName(c.gov), c.address].filter(Boolean).join(' — '));
    if (c.notes) L.push('📝 ' + c.notes);
    L.push('');
    o.lines.forEach(l => {
      L.push('• ' + lineTitle(l) + (l.kind === 'product' && l.size ? ' (' + l.size + ')' : '') + ' × ' + nf(Number(l.qty) || 0));
      (Array.isArray(l.items) ? l.items : []).forEach(it => { if (it) L.push('   ◦ ' + (it.title || '') + (it.size ? ' ' + it.size : '')); });
      if (l.kind === 'giftbox' && l.meta) {
        if (l.meta.color) L.push('   ◦ لون العلبة: ' + l.meta.color);
        if (l.meta.to) L.push('   ◦ إلى: ' + l.meta.to);
        if (l.meta.message) L.push('   ◦ الكارت: "' + l.meta.message + '"');
      }
    });
    if (o.gift.wrap) L.push('🎀 تغليف هدية' + (o.gift.to ? ' لـ ' + o.gift.to : '') + (o.gift.message ? ' — "' + o.gift.message + '"' : ''));
    L.push('');
    L.push('💵 المطلوب تحصيله: ' + moneyT(o.totals.total) + ' (الدفع عند الاستلام)');
    return L.join('\n');
  }

  /* ---------- invoice: preview modal + print (white paper with the logo) ---------- */
  function invoiceHTML(o, gift) {
    const s = S.getSettings(), c = o.customer, t = o.totals;
    const head = '<th>المنتج</th><th>الحجم</th><th class="ops-n">الكمية</th>' + (gift ? '' : '<th class="ops-n">السعر</th><th class="ops-n">الإجمالي</th>');
    const rows = o.lines.map(l => {
      const qty = Number(l.qty) || 0, unit = Number(l.unitPrice) || 0;
      const items = Array.isArray(l.items) && l.items.length ? '<ul>' + l.items.filter(Boolean).map(it => '<li>' + esc(it.title || '') + (it.size ? ' — ' + esc(it.size) : '') + '</li>').join('') + '</ul>' : '';
      const meta = l.kind === 'giftbox' && l.meta && l.meta.color ? '<div class="ops-inv-meta">لون العلبة: ' + esc(l.meta.color) + '</div>' : '';
      return '<tr><td><b>' + esc(lineTitle(l)) + '</b>' + items + meta + '</td><td>' + esc(l.kind === 'product' ? (l.size || '—') : '—') + '</td><td class="ops-n">' + nf(qty) + '</td>' +
        (gift ? '' : '<td class="ops-n">' + money(unit) + '</td><td class="ops-n">' + money(unit * qty) + '</td>') + '</tr>';
    });
    if (o.gift.wrap) rows.push('<tr><td><b>تغليف هدية</b></td><td>—</td><td class="ops-n">' + nf(1) + '</td>' + (gift ? '' : '<td class="ops-n">' + (t.wrap ? money(t.wrap) : '—') + '</td><td class="ops-n">' + (t.wrap ? money(t.wrap) : '—') + '</td>') + '</tr>');
    const cards = [];
    if (o.gift.to || o.gift.message) cards.push({ to: o.gift.to, message: o.gift.message });
    o.lines.forEach(l => { if (l.kind === 'giftbox' && l.meta && (l.meta.to || l.meta.message)) cards.push({ to: l.meta.to, message: l.meta.message }); });
    const totals = gift ? '' : '<dl class="ops-inv-totals">' +
      '<div><dt>المنتجات</dt><dd>' + money(t.subtotal) + '</dd></div>' +
      (t.discount ? '<div><dt>خصم' + (o.coupon ? ' (<span dir="ltr">' + esc(o.coupon) + '</span>)' : '') + '</dt><dd>−&nbsp;' + money(t.discount) + '</dd></div>' : '') +
      '<div><dt>الشحن</dt><dd>' + (t.shipping ? money(t.shipping) : 'مجاني') + '</dd></div>' +
      (t.wrap ? '<div><dt>تغليف هدية</dt><dd>' + money(t.wrap) + '</dd></div>' : '') +
      '<div class="ops-g"><dt>الإجمالي المطلوب</dt><dd>' + money(t.total) + '</dd></div></dl>';
    return '<article class="ops-invoice' + (gift ? ' ops-is-gift' : '') + '" dir="rtl" lang="ar">' +
      '<header class="ops-inv-head"><div class="ops-inv-logo">' + B.logo({ variant: 'compact', animate: false }) + '</div>' +
        '<div class="ops-inv-title"><h2>' + (gift ? 'إيصال هدية' : 'فاتورة') + '</h2><p>رقم الطلب <b dir="ltr">' + esc(o.id) + '</b></p><p>' + esc(S.fmtDate(o.createdAt, false)) + '</p></div></header>' +
      '<div class="ops-inv-body">' +
        '<section class="ops-inv-parties">' +
          '<div><h4>' + (gift ? 'التسليم لـ' : 'بيانات العميل') + '</h4><p><b>' + esc(c.name) + '</b></p><p class="ops-inv-ltr"><span dir="ltr">' + esc(c.phone) + '</span></p>' +
            '<p>' + esc([S.govName(c.gov), c.address].filter(Boolean).join(' — ')) + '</p></div>' +
          '<div><h4>من</h4><p><b>' + esc(s.storeName) + '</b></p>' + (s.tagline ? '<p>' + esc(s.tagline) + '</p>' : '') +
            '<p>واتساب: <span dir="ltr">+' + esc(S.toIntlPhone(s.whatsapp)) + '</span></p></div>' +
        '</section>' +
        '<table class="ops-inv-table"><thead><tr>' + head + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>' +
        totals +
        cards.map(m => '<figure class="ops-inv-card">' + (m.to ? '<figcaption>إلى: ' + esc(m.to) + '</figcaption>' : '') + (m.message ? '<blockquote>' + esc(m.message) + '</blockquote>' : '') + '</figure>').join('') +
      '</div>' +
      '<footer class="ops-inv-foot"><p>' + (gift ? 'اتجهزت بحب علشانك 🤍' : 'الدفع عند الاستلام — شكرًا إنك اخترت ' + esc(s.storeName) + ' 🤍') + '</p>' +
        '<p class="ops-inv-small">الاستبدال خلال ١٤ يوم من الاستلام' + SEP + 'لأي استفسار كلّمنا على الواتساب</p></footer>' +
    '</article>';
  }
  function openInvoice(o) {
    if (ord.inv) { const iv = ord.inv; ord.inv = null; iv.onClose = null; iv.close(); }
    const pn = A.panel({ title: 'فاتورة ' + o.id, side: 'modal', size: 'lg' });
    pn.el.classList.add('ops-invmodal');
    ord.inv = pn;
    const state = { gift: false };
    const draw = () => {
      const fresh = findOrder(o.id) || o;
      pn.body.innerHTML = '<div class="ops-invbar"><label class="ops-switchrow"><span class="switch"><input type="checkbox" data-gift' + (state.gift ? ' checked' : '') + '><span></span></span>' +
        '<span><b>فاتورة هدية</b><small>من غير أسعار — للطلبات اللي رايحة هدية</small></span></label>' +
        (isGiftOrder(fresh) ? '<span class="ops-tag ops-is-gift">' + I('gift', { size: 14 }) + 'الطلب ده هدية</span>' : '') + '</div>' +
        '<div class="ops-paper">' + invoiceHTML(fresh, state.gift) + '</div>';
    };
    draw();
    pn.showFoot('<button type="button" class="btn btn-gold" data-inv="print">' + I('print') + 'اطبع</button><button type="button" class="btn btn-ghost" data-inv="close">رجوع</button>');
    pn.el.addEventListener('change', e => {
      if (e.target && e.target.matches && e.target.matches('[data-gift]')) { state.gift = e.target.checked; draw(); focusEl(pn.body.querySelector('[data-gift]')); }
    });
    pn.el.addEventListener('click', e => {
      const b = e.target && e.target.closest && e.target.closest('[data-inv]');
      if (!b) return;
      if (b.getAttribute('data-inv') === 'print') printInvoice(findOrder(o.id) || o, state.gift);
      else pn.close();
    });
    pn.onClose = () => { if (ord.inv === pn) ord.inv = null; };
  }
  function printInvoice(o, gift) {
    $$('.ops-print-root').forEach(n => n.remove());
    const root = document.createElement('div');
    root.className = 'ops-print-root';
    root.innerHTML = invoiceHTML(o, gift);
    document.body.appendChild(root);
    document.body.classList.add('ops-printing');
    const done = () => { window.removeEventListener('afterprint', done); document.body.classList.remove('ops-printing'); root.remove(); };
    window.addEventListener('afterprint', done);
    try { window.print(); } catch (e) { done(); B.toast('الطباعة مش متاحة هنا', { type: 'error' }); }
  }

  A.register({
    id: 'orders', title: 'الطلبات', icon: 'orders', order: 20, render: renderOrders, onLeave: leaveOrders,
    badge: () => { try { return S.getOrders().filter(o => o && o.status === 'new').length || null; } catch (e) { return null; } }
  });

  /* ================================================================== */
  /* العملا — CUSTOMERS                                                   */
  /* ================================================================== */
  const SORTS = [{ id: 'last', name: 'آخر طلب' }, { id: 'spent', name: 'الأكتر صرفًا' }, { id: 'orders', name: 'الأكتر طلبات' }, { id: 'name', name: 'الاسم' }];
  const cus = { root: null, q: '', sort: 'last', limit: 40, qTimer: 0, prev: null };

  function renderCustomers(el, ctx) {
    leaveCustomers();
    const p = ctx.params || {};
    cus.q = String(p.q || '');
    cus.sort = SORTS.some(s => s.id === p.sort) ? p.sort : 'last';
    cus.limit = 40; cus.prev = null;
    el.innerHTML =
      '<div class="ops-wrap"><div class="ops-customers">' +
        '<section class="kpi-grid ops-kpis ops-cstats" aria-label="أرقام العملا"></section>' +
        '<div class="ops-otools">' +
          '<div class="ops-search">' + I('search', { size: 18 }) +
            '<label class="sr-only" for="ops-cq">دوّر في العملا</label>' +
            '<input id="ops-cq" class="input" type="search" placeholder="دوّر بالاسم أو الموبايل أو المحافظة" autocomplete="off" spellcheck="false" enterkeyhint="search">' +
            '<button type="button" class="ops-clear" data-clear aria-label="امسح البحث" hidden>' + I('close', { size: 16 }) + '</button>' +
          '</div>' +
          '<div class="ops-sort"><label for="ops-csort">' + I('sort', { size: 16 }) + '<span>رتّب حسب</span></label>' +
            '<select id="ops-csort" class="select">' + SORTS.map(s => '<option value="' + s.id + '"' + (s.id === cus.sort ? ' selected' : '') + '>' + s.name + '</option>').join('') + '</select></div>' +
        '</div>' +
        '<div class="ops-ometa"><p class="ops-count-line" aria-live="polite"></p></div>' +
        '<div class="ops-clist"></div>' +
      '</div></div>';
    cus.root = el.querySelector('.ops-customers');
    const input = cus.root.querySelector('#ops-cq');
    input.value = cus.q;
    const clearBtn = cus.root.querySelector('[data-clear]');
    clearBtn.hidden = !input.value;
    input.addEventListener('input', () => {
      clearBtn.hidden = !input.value;
      clearTimeout(cus.qTimer);
      cus.qTimer = setTimeout(() => { cus.q = input.value; cus.limit = 40; syncCustomersUrl(); paintCustomers(); }, 140);
    });
    input.addEventListener('keydown', e => { if (e.key === 'Escape' && input.value) { e.preventDefault(); input.value = ''; clearBtn.hidden = true; cus.q = ''; syncCustomersUrl(); paintCustomers(); } });
    cus.root.querySelector('#ops-csort').addEventListener('change', e => { cus.sort = e.target.value; syncCustomersUrl(); paintCustomers(); });
    cus.root.addEventListener('click', e => {
      const t = e.target;
      if (!t || !t.closest) return;
      const ob = t.closest('[data-orders]');
      if (ob) { A.go('orders', { q: ob.getAttribute('data-orders') }); return; }
      if (t.closest('[data-clear]')) { input.value = ''; clearBtn.hidden = true; cus.q = ''; syncCustomersUrl(); paintCustomers(); focusEl(input); return; }
      if (t.closest('[data-cmore]')) { cus.limit += 40; paintCustomers(); }
    });
    paintCustomers();
    const re = coalesce(paintCustomers, 60);
    ctx.on('orders', re);
    ctx.on('settings', re);
  }
  function leaveCustomers() { clearTimeout(cus.qTimer); cus.root = null; }
  function syncCustomersUrl() {
    const q = [];
    if (cus.q.trim()) q.push('q=' + encodeURIComponent(cus.q.trim()));
    if (cus.sort !== 'last') q.push('sort=' + cus.sort);
    const next = '#/customers' + (q.length ? '?' + q.join('&') : '');
    if (location.hash !== next) { try { history.replaceState(history.state, '', next); } catch (e) { /* sandboxed */ } }
  }
  function matchCustomer(c, q) {
    if (!q) return true;
    const nq = norm(q);
    if (norm(c.name).indexOf(nq) >= 0 || norm(S.govName(c.gov)).indexOf(nq) >= 0) return true;
    const d = S.normalizePhone(q);
    if (d.length >= 3) { const pc = phoneCore(d); if (pc && phoneCore(c.phone).indexOf(pc) >= 0) return true; }
    return false;
  }
  function paintCustomers() {
    const root = cus.root;
    if (!isLive(root)) return;
    let all = [];
    try { all = S.customers().filter(Boolean); } catch (e) { console.error(e); }
    const s = S.getSettings();
    const n = all.length;
    const returning = all.filter(c => c.orders > 1).length;
    const spent = all.reduce((a, c) => a + (Number(c.spent) || 0), 0);
    const govCount = {};
    all.forEach(c => { if (c.gov) govCount[c.gov] = (govCount[c.gov] || 0) + 1; });
    const topGov = Object.keys(govCount).sort((a, b) => govCount[b] - govCount[a])[0];
    const pct = n ? Math.round(returning / n * 100) : 0;
    const tiles = [
      { k: 'n', label: 'عدد العملا', icon: 'users', v: n, fmt: nf, foot: n ? 'كل اللي طلبوا من المتجر' : 'لسه مفيش عملا' },
      { k: 'ret', label: 'اللي رجعوا تاني', icon: 'exchange', v: pct, fmt: v => nf(v) + '٪', foot: !n ? '—' : returning ? nf(returning) + ' من ' + nf(n) + ' طلبوا أكتر من مرة' : 'لسه محدش طلب مرتين — أول ما حد يرجع هيبان هنا' },
      { k: 'avg', label: 'متوسط صرف العميل', icon: 'cash', v: n ? spent / n : 0, fmt: moneyT, foot: 'من غير الطلبات الملغية' },
      { k: 'gov', label: 'أكتر محافظة بتطلب', icon: 'pin', text: topGov ? S.govName(topGov) : '—', foot: topGov ? plural(govCount[topGov], W.customers) + ' من هناك' : 'لسه مفيش بيانات' }
    ];
    const statsEl = root.querySelector('.ops-cstats');
    statsEl.innerHTML = tiles.map(t => {
      const val = esc(t.text != null ? t.text : t.fmt(t.v));
      return '<div class="kpi ops-kpi" data-k="' + t.k + '"><span class="ops-kpi-top"><span class="ops-kpi-icon" aria-hidden="true">' + I(t.icon, { size: 18 }) + '</span><span class="kpi-label">' + esc(t.label) + '</span></span>' +
        '<span class="kpi-value' + (t.text != null ? ' ops-kpi-text' : '') + '"><span class="ops-num" aria-hidden="true">' + val + '</span><span class="sr-only">' + val + '</span></span>' +
        '<span class="ops-kpi-foot">' + esc(t.foot) + '</span></div>';
    }).join('');
    const prev = cus.prev || {};
    tiles.forEach(t => {
      if (t.text != null) return;
      const el = statsEl.querySelector('[data-k="' + t.k + '"] .ops-num');
      if (prev[t.k] == null) B.countUp(el, t.v, { format: t.fmt, duration: 1000 });
      else if (Math.round(prev[t.k]) !== Math.round(t.v)) { B.countUp(el, t.v, { from: prev[t.k], format: t.fmt, duration: 700 }); pulse(el.closest('.ops-kpi')); }
      prev[t.k] = t.v;
    });
    cus.prev = prev;

    const q = cus.q.trim();
    const by = {
      last: (a, b) => b.last - a.last,
      spent: (a, b) => b.spent - a.spent || b.last - a.last,
      orders: (a, b) => b.orders - a.orders || b.spent - a.spent,
      name: (a, b) => String(a.name).localeCompare(String(b.name), 'ar')
    }[cus.sort] || ((a, b) => b.last - a.last);
    const list = all.filter(c => matchCustomer(c, q)).sort(by);
    root.querySelector('.ops-count-line').innerHTML = '<b>' + esc(plural(list.length, W.customers)) + '</b>' + (q ? SEP + 'نتيجة البحث' : '');
    const box = root.querySelector('.ops-clist');
    if (!list.length) {
      box.innerHTML = n ? emptyHTML('search', 'مفيش عميل بالبحث ده', 'جرّب جزء من الاسم أو آخر أرقام الموبايل')
        : emptyHTML('users', 'لسه مفيش عملا', 'أول ما حد يطلب من المتجر هيظهر هنا ببياناته وطلباته');
      return;
    }
    const page = list.slice(0, cus.limit), rest = list.length - page.length;
    box.innerHTML = '<div class="ops-tablewrap"><table class="ops-otable ops-ctable"><caption class="sr-only">العملا</caption><thead><tr>' +
      '<th scope="col">العميل</th><th scope="col">الموبايل</th><th scope="col">المحافظة</th><th scope="col">الطلبات</th><th scope="col">دفع</th><th scope="col">آخر طلب</th><th scope="col"><span class="sr-only">تواصل</span></th>' +
      '</tr></thead><tbody>' + page.map(c => customerRow(c, s)).join('') + '</tbody></table></div>' +
      (rest > 0 ? '<button type="button" class="btn btn-outline ops-more-btn" data-cmore>اعرض ' + esc(plural(Math.min(40, rest), W.customers)) + ' كمان</button>' : '');
  }
  function customerRow(c, s) {
    const gov = S.govName(c.gov) || '—';
    const hello = 'أهلاً يا ' + (firstName(c.name) || 'فندم') + ' 👋 معاك ' + (s.storeName || 'العربية للعطور') + ' 🌿\n';
    return '<tr class="ops-crow">' +
      '<td class="ops-cc-name"><div class="ops-cname">' + avatar(c.name) + '<div class="ops-cname-t"><b class="ops-ellip">' + esc(c.name) + '</b>' +
        (c.orders > 1 ? '<span class="badge badge-gold ops-ret">رجع تاني</span>' : '') + '</div></div></td>' +
      '<td class="ops-cc-phone"><span dir="ltr">' + esc(c.phone) + '</span></td>' +
      '<td class="ops-cc-gov">' + esc(gov) + '</td>' +
      '<td class="ops-cc-orders"><b>' + nf(c.orders) + '</b> <span class="ops-cc-unit">' + esc(plural(c.orders, W.orderNoun)) + '</span></td>' +
      '<td class="ops-cc-spent"><b>' + money(c.spent) + '</b></td>' +
      '<td class="ops-cc-last">' + esc(S.timeAgo(c.last)) + '</td>' +
      '<td class="ops-cc-act"><a class="icon-btn ops-wa-ic" href="' + esc(S.waLink(c.phone, hello)) + '" target="_blank" rel="noopener" aria-label="' + esc('كلّم ' + c.name + ' على الواتساب') + '">' + I('whatsapp', { size: 20 }) + '</a>' +
        '<button type="button" class="btn btn-outline btn-sm ops-btn-sm" data-orders="' + esc(c.phone) + '" aria-label="' + esc('طلبات ' + c.name) + '">' + I('orders', { size: 16 }) + 'طلباته</button></td>' +
      '</tr>';
  }

  A.register({ id: 'customers', title: 'العملا', icon: 'users', order: 30, render: renderCustomers, onLeave: leaveCustomers });
})();

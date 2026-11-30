/* =====================================================================
   العربية للعطور — Customer core (storefront)
   Owner: customer-core · CSS prefix: c- · DOM hooks: data-c / data-c-* / data-k
   Mounts: #announcement #site-header #hero #trust #categories #catalog
           #site-footer + its own modals/drawers (appended to <body>)
   UI bus: handles product:open · cart:open · catalog:filter
           emits   finder:open · builder:open (and catalog:filter from tiles/search)
   ===================================================================== */
(function () {
  'use strict';

  const S = window.Store, B = window.Brand, App = window.App;
  if (!S || !B || !App) { console.error('[customer] Store / Brand not loaded'); return; }

  /* ------------------------------------------------------------------ */
  /* helpers                                                              */
  /* ------------------------------------------------------------------ */
  const esc = S.escape;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const icon = (name, o) => B.icon(name, o);
  const reduced = () => B.reducedMotion();
  const num = n => S.fmtNum(n);
  const money = n => S.fmt(n);
  const AR = '٠١٢٣٤٥٦٧٨٩';
  const arDigits = s => String(s == null ? '' : s).replace(/[0-9]/g, d => AR[+d]);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const arr = a => Array.isArray(a) ? a.filter(x => x != null && String(x).trim() !== '') : [];
  const str = s => (s == null ? '' : String(s));
  const mq = q => !!(window.matchMedia && window.matchMedia(q).matches);
  const cssEsc = s => (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\\]\[]/g, '\\$&');
  const fmt1 = (() => { let f; try { f = new Intl.NumberFormat('ar-EG', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); } catch (e) { f = null; } return n => f ? f.format(Number(n) || 0) : (Math.round((Number(n) || 0) * 10) / 10).toFixed(1); })();
  function debounce(fn, ms) { let t; return function () { const a = arguments; clearTimeout(t); t = setTimeout(() => fn.apply(null, a), ms); }; }
  function safeColor(c, fallback) { c = str(c).trim(); return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c) ? c : (fallback || '#c9a13b'); }
  function rgba(hex, a) {
    let h = safeColor(hex).slice(1);
    if (h.length === 3) h = h.split('').map(x => x + x).join('');
    const n = parseInt(h, 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  /** Arabic-aware normalisation for search (alef forms, ta marbuta, ya, tashkeel, digits) */
  function norm(s) {
    return S.toLatinDigits(str(s)).toLowerCase()
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/\s+/g, ' ').trim();
  }
  function safe(fn, label) { try { return fn(); } catch (e) { console.error('[customer] ' + (label || ''), e); return undefined; } }

  const KEY = 'arabia:core:';
  function mkStore(area) {
    return {
      get(k, d) { try { const v = window[area].getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
      set(k, v) { try { window[area].setItem(KEY + k, JSON.stringify(v)); } catch (e) { /* private mode / quota */ } }
    };
  }
  const sess = mkStore('sessionStorage');
  const local = mkStore('localStorage');

  /** replace el.innerHTML but keep focus + caret on the same [data-k] control */
  function patch(el, html) {
    if (!el) return;
    const a = document.activeElement;
    let key = null, s0 = null, s1 = null;
    if (a && a !== document.body && el.contains(a)) {
      key = a.getAttribute('data-k');
      try { s0 = a.selectionStart; s1 = a.selectionEnd; } catch (e) { /* not a text control */ }
    }
    el.innerHTML = html;
    if (key) {
      const n = el.querySelector('[data-k="' + cssEsc(key) + '"]');
      if (n) { try { n.focus({ preventScroll: true }); if (s0 != null && n.setSelectionRange) n.setSelectionRange(s0, s1); } catch (e) { /* noop */ } }
    }
  }
  function smoothScroll(el, block) {
    if (!el) return;
    try { el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: block || 'start' }); } catch (e) { el.scrollIntoView(); }
  }
  function copyText(t) {
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove(); return ok;
    };
    try {
      if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).then(() => true, () => fallback());
    } catch (e) { /* fall through */ }
    return Promise.resolve(fallback());
  }

  /* ------------------------------------------------------------------ */
  /* data helpers (defensive: imported data may be un-normalised)         */
  /* ------------------------------------------------------------------ */
  const famOf = id => S.FAMILIES.find(f => f.id === id) || null;
  const catOf = id => S.CATEGORIES.find(c => c.id === id) || null;
  const statusOf = id => S.STATUSES.find(s => s.id === id) || { id, name: str(id), color: '#93a399' };
  const variantsOf = p => (p && Array.isArray(p.variants)) ? p.variants.map(v => (v && typeof v === 'object') ? v : { size: '', price: 0, stock: 0 }) : [];
  const vStock = v => Math.max(0, Number(v && v.stock) || 0);
  const inStockP = p => variantsOf(p).some(v => vStock(v) > 0);
  function defaultIdx(p) {
    const vs = variantsOf(p);
    let i = vs.findIndex(v => !v.isSample && vStock(v) > 0);
    if (i < 0) i = vs.findIndex(v => vStock(v) > 0);
    if (i < 0) i = vs.findIndex(v => !v.isSample); // sold out: show a full size, not the sample
    return i < 0 ? 0 : i;
  }
  function priceList(p) {
    const vs = variantsOf(p), full = vs.filter(v => !v.isSample);
    return (full.length ? full : vs).map(v => Number(v.price) || 0);
  }
  const minPriceP = p => { const l = priceList(p); return l.length ? Math.min.apply(null, l) : 0; };
  const sampleOf = p => variantsOf(p).find(v => v.isSample) || null;
  function notesOf(p) { const n = (p && p.notes) || {}; return { top: arr(n.top), heart: arr(n.heart), base: arr(n.base) }; }
  function bottleColor(p) { const c = p && p.bottle && Array.isArray(p.bottle.colors) ? p.bottle.colors[0] : null; return safeColor(c, '#c9a13b'); }
  function sizeLabel(v) {
    if (!v) return '';
    const s = str(v.size).trim();
    return v.isSample ? 'عينة ' + arDigits(s.replace(/^عينة\s*/, '')) : arDigits(s);
  }
  function stockLeft(n) { return n === 1 ? 'آخر واحدة متاحة' : 'فاضل ' + num(n) + ' بس'; }
  /** Brand.bottle with a label only when the name fits on it (long names spill out of the SVG label) */
  function bottleArt(p, opts) {
    const wantLabel = !(opts && opts.label === false);
    return B.bottle(p, { label: wantLabel && str(p && p.name).trim().length <= 14 });
  }
  function perMl(v) {
    const m = /^\s*(\d+(?:\.\d+)?)\s*مل\s*$/.exec(S.toLatinDigits(str(v && v.size)));
    if (!m || !(Number(v.price) > 0)) return '';
    const ml = Number(m[1]); if (!(ml > 0)) return '';
    return '≈ ' + money(Math.round(v.price / ml)) + ' للملي';
  }
  function initial(name) { const t = str(name).trim(); return t ? t.charAt(0) : '؟'; }
  function storeName() { return str(S.getSettings().storeName) || 'العربية للعطور'; }
  function waNumberOk(st) { return S.normalizePhone(st.whatsapp).length >= 10; }
  function productLink(id) { try { return location.href.split('#')[0] + '#product=' + encodeURIComponent(id); } catch (e) { return ''; } }
  function wishIds() { const all = S.getProducts(); return S.wishlist.get().filter(id => all.some(p => p.id === id)); }

  const LONGEVITY = ['ضعيف', 'خفيف', 'متوسط', 'عالي', 'جبّار'];
  const SILLAGE = ['قريب من الجلد', 'هادي', 'متوسط', 'فوّاح', 'فوّاح جدًا'];
  const PRICE_BANDS = [
    { id: 'lt700', label: () => 'أقل من ' + money(700), test: n => n < 700 },
    { id: 'mid', label: () => num(700) + ' – ' + money(1200), test: n => n >= 700 && n <= 1200 },
    { id: 'gt1200', label: () => 'فوق ' + money(1200), test: n => n > 1200 }
  ];
  const SORTS = [
    { id: 'best', label: 'الأكثر مبيعًا' }, { id: 'rating', label: 'الأعلى تقييمًا' }, { id: 'new', label: 'الأحدث' },
    { id: 'price-asc', label: 'السعر: من الأقل للأعلى' }, { id: 'price-desc', label: 'السعر: من الأعلى للأقل' }
  ];
  const DEFAULT_FILTERS = { q: '', category: '', family: '', price: '', inStock: false, sort: 'best' };

  /* ------------------------------------------------------------------ */
  /* state                                                                */
  /* ------------------------------------------------------------------ */
  const draft = sess.get('checkout', null) || {};
  const state = {
    f: Object.assign({}, DEFAULT_FILTERS),
    cardSize: Object.create(null),
    pm: { id: null, size: null, qty: 1, allReviews: false, writeOpen: false, newReview: null },
    cart: {
      step: 'cart',
      coupon: str(draft.coupon), couponDraft: '', couponMsg: '', couponMsgType: '',
      wrap: !!draft.wrap, to: str(draft.to), message: str(draft.message),
      form: Object.assign({ name: '', phone: '', gov: '', address: '', notes: '' }, draft.form || {}),
      errors: {}, last: null
    },
    reached: null,
    lastProgress: 0,
    track: { id: '', phone: '', order: null, error: '' },
    search: { q: '', active: -1, results: [] },
    notifyId: null,
    sheetDirty: false
  };
  let placing = false;
  function saveDraft() {
    const c = state.cart;
    sess.set('checkout', { coupon: c.coupon, wrap: c.wrap, to: c.to, message: c.message, form: c.form });
  }

  /* ------------------------------------------------------------------ */
  /* layers (modals + drawers created lazily, appended to <body>)         */
  /* ------------------------------------------------------------------ */
  const LAYERS = {
    'c-nav': { tag: 'aside', cls: 'drawer c-navdr', label: 'القائمة' },
    'c-cart': { tag: 'aside', cls: 'drawer c-cart', labelledby: 'c-cart-title' },
    'c-wish': { tag: 'aside', cls: 'drawer c-wish', labelledby: 'c-wish-title' },
    'c-pm': { tag: 'div', cls: 'modal c-pm', labelledby: 'c-pm-title' },
    'c-search': { tag: 'div', cls: 'modal c-search', label: 'ابحث في المتجر' },
    'c-track': { tag: 'div', cls: 'modal modal-sm c-track', labelledby: 'c-track-title' },
    'c-filters': { tag: 'div', cls: 'modal c-sheet', labelledby: 'c-filters-title' },
    'c-notify': { tag: 'div', cls: 'modal modal-sm c-notify', labelledby: 'c-notify-title' }
  };
  function layer(id) {
    let el = document.getElementById(id);
    if (el) return el;
    const d = LAYERS[id];
    el = document.createElement(d.tag);
    el.id = id;
    el.className = d.cls;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('inert', '');
    if (d.label) el.setAttribute('aria-label', d.label);
    if (d.labelledby) el.setAttribute('aria-labelledby', d.labelledby);
    document.body.appendChild(el);
    return el;
  }
  const isOpenL = id => { const el = document.getElementById(id); return !!(el && B.isOpen(el)); };
  function closeL(id) { const el = document.getElementById(id); if (el && B.isOpen(el)) B.closeLayer(el); }
  function closeMine(except) {
    Object.keys(LAYERS).map(id => document.getElementById(id))
      .filter(el => el && B.isOpen(el) && el.id !== except)
      .sort((a, b) => (Number(b.style.zIndex) || 0) - (Number(a.style.zIndex) || 0))
      .forEach(el => B.closeLayer(el));
  }
  function bodyFlag(cls, on) { document.body.classList.toggle(cls, !!on); }
  function anyLayerOpen() { return document.body.classList.contains('no-scroll'); }

  /** emit to the features module; if nothing opens, fall back to its section */
  function emitOr(evt, data, sel) {
    App.emit(evt, data);
    setTimeout(() => {
      if (anyLayerOpen()) return;
      const sec = $(sel);
      if (sec && sec.children.length) smoothScroll(sec);
      else B.toast('الخاصية دي جاية قريب');
    }, 450);
  }
  function scrollToCatalog() { smoothScroll($('#catalog')); }

  /* Brand.logo draws the store name at a fixed font-size, so a long admin-entered name spills out of
     the SVG (and over the header icons). Shrink the name text to the logo's safe width after render. */
  function fitLogos(root) {
    $$('svg.brand-logo-compact, svg.brand-logo-full', root || document).forEach(svg => {
      const compact = svg.classList.contains('brand-logo-compact');
      const cx = compact ? 196 : 320, lo = compact ? 30 : 22, hi = compact ? 372 : 618;
      const maxW = 2 * Math.min(cx - lo, hi - cx);
      const name = storeName();
      $$('text', svg).forEach(t => {
        if (t.textContent !== name) return; // leave the latin tagline alone
        const base = Number(t.getAttribute('data-c-fs') || t.getAttribute('font-size')) || 0;
        if (!base) return;
        t.setAttribute('data-c-fs', String(base));
        t.setAttribute('font-size', String(base));
        let len = 0; try { len = t.getComputedTextLength(); } catch (e) { return; }
        if (len > maxW) {
          const fs = Math.max(base * .35, base * maxW / len);
          t.setAttribute('font-size', fs.toFixed(1));
          if (t.hasAttribute('stroke-width')) t.setAttribute('stroke-width', (fs / 90).toFixed(2));
        }
      });
    });
  }
  function fitLogosSoon() {
    safe(() => fitLogos(), 'fit');
    try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => safe(() => fitLogos(), 'fit')); } catch (e) { /* noop */ }
  }

  /* ================================================================== */
  /* 1. Announcement bar                                                  */
  /* ================================================================== */
  function annSig(a) { return str(a.text) + '|' + str(a.code); }
  function renderAnnouncement() {
    const host = $('#announcement'); if (!host) return;
    const a = S.getSettings().announcement || {};
    const text = str(a.text).trim(), code = str(a.code).trim();
    host.classList.remove('c-ann-out');
    if (!a.enabled || (!text && !code) || sess.get('ann-dismissed', null) === annSig(a)) {
      host.innerHTML = ''; host.hidden = true; host.classList.remove('c-ann'); return;
    }
    host.hidden = false;
    host.classList.add('c-ann');
    host.setAttribute('role', 'region');
    host.setAttribute('aria-label', 'عرض خاص');
    host.innerHTML = '<div class="container c-ann-in">' +
      '<span class="c-ann-gem" aria-hidden="true">' + B.gem({ size: 16, sparkle: true }) + '</span>' +
      (text ? '<p class="c-ann-text">' + esc(text) + '</p>' : '') +
      (code ? '<button type="button" class="c-ann-code" data-c="copy-code" data-code="' + esc(code) + '" aria-label="' + esc('انسخ كود الخصم ' + code) + '"><span dir="ltr">' + esc(code) + '</span>' + icon('copy', { size: 15 }) + '</button>' : '') +
      '<button type="button" class="c-ann-x" data-c="ann-close" aria-label="اقفل الإعلان">' + icon('close', { size: 16 }) + '</button>' +
      '</div>';
  }

  /* ================================================================== */
  /* 2. Header                                                            */
  /* ================================================================== */
  const NAV = [
    { c: 'shop', label: 'المتجر', icon: 'store', href: '#catalog' },
    { c: 'finder', label: 'اكتشف عطرك', icon: 'compass' },
    { c: 'builder', label: 'كوّن علبتك', icon: 'gift' },
    { c: 'track', label: 'تتبع طلبك', icon: 'truck' }
  ];
  function navHTML(cls, withIcons) {
    return NAV.map(n => {
      const inner = (withIcons ? '<span class="c-nav-ic">' + icon(n.icon) + '</span>' : '') + '<span>' + n.label + '</span>';
      return n.href
        ? '<a class="' + cls + '" href="' + n.href + '" data-c="' + n.c + '">' + inner + '</a>'
        : '<button type="button" class="' + cls + '" data-c="' + n.c + '"' + (n.c === 'builder' ? ' data-mode="giftbox"' : '') + '>' + inner + '</button>';
    }).join('');
  }
  function renderHeader() {
    const el = $('#site-header'); if (!el) return;
    el.classList.add('c-header');
    el.innerHTML =
      '<div class="container c-header-in">' +
        '<button type="button" class="icon-btn c-menu-btn" data-c="menu" aria-label="افتح القائمة" aria-controls="c-nav" aria-expanded="false">' + icon('menu') + '</button>' +
        '<a class="c-logo" href="#" data-c="top" aria-label="' + esc(storeName() + ' — الرئيسية') + '">' + B.logo({ variant: 'compact' }) + '</a>' +
        '<nav class="c-nav" aria-label="القائمة الرئيسية">' + navHTML('c-nav-link', false) + '</nav>' +
        '<div class="c-actions">' +
          '<button type="button" class="icon-btn c-hbtn" data-c="search" aria-label="ابحث عن عطر">' + icon('search') + '</button>' +
          '<button type="button" class="icon-btn c-hbtn" data-c="wishlist" data-wishlist-button aria-label="المفضلة">' + icon('heart') + '<span class="bubble" aria-hidden="true"></span></button>' +
          '<button type="button" class="icon-btn c-hbtn c-cartbtn" data-c="cart" data-cart-button aria-label="السلة">' + icon('bag') + '<span class="bubble" aria-hidden="true"></span></button>' +
        '</div>' +
      '</div>' +
      '<div class="c-scrollbar" aria-hidden="true"><i></i></div>';
    updateBubbles();
    fitLogosSoon();
  }
  let lastCart = null, lastWish = null;
  function updateBubbles() {
    const cc = S.cart.count(), wc = wishIds().length;
    const cb = $('[data-cart-button]'), wb = $('[data-wishlist-button]');
    if (cb) {
      const bub = $('.bubble', cb);
      if (bub) { bub.textContent = num(cc); bub.classList.toggle('show', cc > 0); if (lastCart != null && cc > lastCart) B.bump(bub); }
      cb.setAttribute('aria-label', cc ? 'السلة — فيها ' + num(cc) + (cc === 1 ? ' منتج' : ' منتجات') : 'السلة فاضية');
    }
    if (wb) {
      const bub = $('.bubble', wb);
      if (bub) { bub.textContent = num(wc); bub.classList.toggle('show', wc > 0); if (lastWish != null && wc > lastWish) B.bump(bub); }
      wb.setAttribute('aria-label', wc ? 'المفضلة — فيها ' + num(wc) : 'المفضلة');
    }
    $$('[data-part="nav-wish"]').forEach(n => { n.textContent = wc ? num(wc) : ''; });
    $$('[data-part="nav-cart"]').forEach(n => { n.textContent = cc ? num(cc) : ''; });
    lastCart = cc; lastWish = wc;
  }
  function openNav() {
    const el = layer('c-nav');
    const st = S.getSettings();
    el.innerHTML =
      '<div class="c-dr-head"><div class="c-navdr-logo">' + B.logo({ variant: 'compact' }) + '</div>' +
        '<button type="button" class="close-btn c-x" data-c="close" data-layer="c-nav" aria-label="اقفل القائمة">' + icon('close') + '</button></div>' +
      '<nav class="c-dr-body c-navdr-body" aria-label="القائمة">' +
        navHTML('c-navdr-link', true) +
        '<button type="button" class="c-navdr-link" data-c="wishlist"><span class="c-nav-ic">' + icon('heart') + '</span><span>المفضلة</span><em class="c-navdr-count" data-part="nav-wish"></em></button>' +
        '<button type="button" class="c-navdr-link" data-c="cart"><span class="c-nav-ic">' + icon('bag') + '</span><span>السلة</span><em class="c-navdr-count" data-part="nav-cart"></em></button>' +
        '<p class="c-navdr-h">الأقسام</p>' +
        '<div class="c-navdr-cats">' + S.CATEGORIES.map(c => '<button type="button" class="c-chip" data-c="cat" data-id="' + c.id + '">' + icon(c.icon, { size: 16 }) + esc(c.name) + '</button>').join('') + '</div>' +
      '</nav>' +
      (waNumberOk(st) ? '<div class="c-dr-foot"><a class="btn btn-wa btn-block" href="' + esc(S.waLink(st.whatsapp, 'السلام عليكم 👋 عندي سؤال عن العطور')) + '" target="_blank" rel="noopener">' + icon('whatsapp') + 'كلمنا على الواتساب</a></div>' : '');
    updateBubbles();
    const btn = $('.c-menu-btn');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    B.openLayer(el, { onClose: () => { const b = $('.c-menu-btn'); if (b) b.setAttribute('aria-expanded', 'false'); } });
    fitLogos(el);
  }

  /* ================================================================== */
  /* 3. Hero                                                              */
  /* ================================================================== */
  function heroPicks() {
    const best = p => arr(p.badges).indexOf('bestseller') >= 0 ? 1 : 0;
    return S.getProducts().slice().sort((a, b) =>
      (inStockP(b) - inStockP(a)) || (best(b) - best(a)) || ((Number(b.sold) || 0) - (Number(a.sold) || 0))).slice(0, 3);
  }
  let heroSig = '';
  function heroStageHTML() {
    const picks = heroPicks();
    const pos = ['c-fl-main', 'c-fl-r', 'c-fl-l'], depth = [1, .55, .7];
    heroSig = picks.map(p => p.id + ':' + str(p.name) + ':' + JSON.stringify(p.bottle || {}) + ':' + (p.image ? str(p.image).length : 0) + ':' + minPriceP(p)).join('|');
    return '<div class="c-arch" aria-hidden="true"><span class="c-arch-gem">' + B.gem({ size: 34, sparkle: true }) + '</span></div>' +
      '<div class="c-pedestal" aria-hidden="true"></div>' +
      (picks.length
        ? picks.map((p, i) => '<button type="button" class="c-fl ' + pos[i] + '" data-c="open" data-id="' + esc(p.id) + '" style="--depth:' + depth[i] + '" aria-label="' + esc('شوف ' + str(p.name)) + '">' +
            '<span class="c-fl-bob"><span class="c-fl-art' + (p.image ? ' c-has-img' : '') + '">' + B.bottle(p, { label: false }) + '</span></span>' +
            '<span class="c-fl-tag"><b>' + esc(p.name) + '</b><small>' + (inStockP(p) ? 'من ' + money(minPriceP(p)) : 'نفدت الكمية') + '</small></span>' +
          '</button>').join('')
        : '<div class="c-fl-empty" aria-hidden="true">' + B.logo({ variant: 'mark' }) + '</div>');
  }
  function heroProofHTML() {
    const ps = S.getProducts();
    const cnt = ps.reduce((a, p) => a + (Number(p.reviewsCount) || 0), 0);
    const avg = cnt ? ps.reduce((a, p) => a + (Number(p.rating) || 0) * (Number(p.reviewsCount) || 0), 0) / cnt : 0;
    return (cnt ? '<span class="c-proof c-proof-rate">' + B.stars(avg, { size: 14 }) + '<b>' + fmt1(avg) + '</b><span>من ' + num(cnt) + ' تقييم</span></span>' : '') +
      '<span class="c-proof">' + icon('cash', { size: 17 }) + 'الدفع عند الاستلام</span>' +
      '<span class="c-proof">' + icon('truck', { size: 17 }) + 'شحن لكل المحافظات</span>';
  }
  function renderHero() {
    const host = $('#hero'); if (!host) return;
    const st = S.getSettings();
    host.classList.add('c-hero');
    host.setAttribute('aria-label', 'الواجهة');
    host.innerHTML =
      '<canvas class="c-dust" aria-hidden="true"></canvas>' +
      '<div class="c-hero-bg" aria-hidden="true"></div>' +
      '<div class="container c-hero-grid">' +
        '<div class="c-hero-copy">' +
          '<h1 class="c-hero-logo" data-part="hero-logo">' + B.logo({ variant: 'full' }) + '</h1>' +
          '<p class="c-hero-eyebrow"><span class="c-hero-line" aria-hidden="true"></span><span data-part="hero-tag">' + esc(st.tagline || 'فخامة الريحة العربية') + '</span><span class="c-hero-line" aria-hidden="true"></span></p>' +
          '<p class="c-hero-title">ريحة فخمة <span class="c-gold">تفضل في البال</span></p>' +
          '<p class="c-hero-sub">عود وعنبر ومسك وتركيبات شرقية مختارة بعناية. جرّب الريحة بعينة ٥ مل قبل الإزازة، واطلب على الواتساب — والدفع عند الاستلام.</p>' +
          '<div class="c-hero-ctas">' +
            '<button type="button" class="btn btn-gold btn-lg" data-c="finder">' + icon('compass') + 'اكتشف عطرك في دقيقة</button>' +
            '<a class="btn btn-outline btn-lg" href="#catalog" data-c="shop">تسوّق الآن' + icon('arrow-left') + '</a>' +
          '</div>' +
          '<div class="c-hero-proof" data-part="hero-proof">' + heroProofHTML() + '</div>' +
        '</div>' +
        '<div class="c-hero-stage" data-part="hero-stage">' + heroStageHTML() + '</div>' +
      '</div>' +
      '<p class="c-hero-hint" aria-hidden="true">' + icon('sparkle', { size: 14 }) + 'اضغط على أي إزازة وشوف تفاصيلها</p>' +
      '<a class="c-hero-cue" href="#trust" aria-label="انزل للتفاصيل">' + icon('chevron-down') + '</a>';
    safe(() => initDust($('.c-dust', host), host), 'dust');
    bindHeroParallax(host);
    tiltHero();
    fitLogosSoon();
  }
  function tiltHero() {
    $$('#hero .c-fl-art').forEach(el => {
      // stand every bottle on the same floor line (Brand centres them by default)
      const svg = el.querySelector('svg.bottle-art'); if (svg) svg.setAttribute('preserveAspectRatio', 'xMidYMax meet');
      B.tilt(el, { max: 14 });
    });
  }
  function refreshHero() {
    const host = $('#hero'); if (!host || !host.classList.contains('c-hero')) return;
    const proof = $('[data-part="hero-proof"]', host); if (proof) proof.innerHTML = heroProofHTML();
    const prev = heroSig;
    const stage = $('[data-part="hero-stage"]', host);
    const picks = heroPicks();
    const sig = picks.map(p => p.id + ':' + str(p.name) + ':' + JSON.stringify(p.bottle || {}) + ':' + (p.image ? str(p.image).length : 0) + ':' + minPriceP(p)).join('|');
    if (stage && sig !== prev) { stage.innerHTML = heroStageHTML(); tiltHero(); }
  }
  function refreshHeroSettings() {
    const host = $('#hero'); if (!host || !host.classList.contains('c-hero')) return;
    const st = S.getSettings();
    const lg = $('[data-part="hero-logo"]', host); if (lg) { lg.innerHTML = B.logo({ variant: 'full' }); fitLogos(lg); }
    const tg = $('[data-part="hero-tag"]', host); if (tg) tg.textContent = st.tagline || 'فخامة الريحة العربية';
  }
  function bindHeroParallax(host) {
    const stage = () => $('[data-part="hero-stage"]', host);
    host.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || reduced()) return;
      const r = host.getBoundingClientRect(), s = stage(); if (!s) return;
      s.style.setProperty('--mx', ((e.clientX - r.left) / r.width - .5).toFixed(3));
      s.style.setProperty('--my', ((e.clientY - r.top) / r.height - .5).toFixed(3));
    }, { passive: true });
    host.addEventListener('pointerleave', () => { const s = stage(); if (s) { s.style.setProperty('--mx', '0'); s.style.setProperty('--my', '0'); } });
  }

  /* gold-dust particles: lightweight canvas, paused off-screen / hidden tab / reduced motion */
  function initDust(cv, host) {
    if (!cv || !cv.getContext) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const sprite = (c) => {
      const s = document.createElement('canvas'); s.width = s.height = 32;
      const g = s.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(.18, c); gr.addColorStop(.45, rgba(c, .35)); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return s;
    };
    const sprites = [sprite('#f6e27a'), sprite('#f3dc8b'), sprite('#c9a13b'), sprite('#3dfc9a')];
    let w = 0, h = 0, parts = [], raf = 0, onScreen = true, ptr = null;
    const spawn = any => ({
      x: Math.random() * w, y: any ? Math.random() * h : h + 10, r: .5 + Math.random() * 1.6,
      vy: .1 + Math.random() * .38, vx: (Math.random() - .5) * .14, ph: Math.random() * 6.28, sp: .008 + Math.random() * .024,
      s: sprites[Math.random() < .1 ? 3 : (Math.random() * 3) | 0], big: Math.random() < .07
    });
    function size() {
      const r = host.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(clamp(w * h / 8500, 28, 110));
      parts = Array.from({ length: n }, () => spawn(true));
    }
    function draw(step) {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (step) {
          p.ph += p.sp; p.y -= p.vy; p.x += p.vx + Math.sin(p.ph) * .16;
          if (ptr) {
            const dx = p.x - ptr.x, dy = p.y - ptr.y, d2 = dx * dx + dy * dy;
            if (d2 < 9000) { const d = Math.sqrt(d2) || 1, f = (1 - d2 / 9000) * 1.1; p.x += dx / d * f; p.y += dy / d * f; }
          }
          if (p.y < -14 || p.x < -14 || p.x > w + 14) parts[i] = spawn(false);
        }
        const a = .22 + .78 * (.5 + .5 * Math.sin(p.ph * 1.7));
        const sz = (p.big ? 7.5 : 4.2) * p.r;
        ctx.globalAlpha = a;
        ctx.drawImage(p.s, p.x - sz, p.y - sz, sz * 2, sz * 2);
      }
      ctx.globalAlpha = 1;
    }
    const loop = () => { draw(true); raf = requestAnimationFrame(loop); };
    const start = () => { if (!raf && onScreen && !document.hidden && !reduced()) raf = requestAnimationFrame(loop); };
    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
    size(); draw(false);
    let lastW = w, lastH = h;
    window.addEventListener('resize', debounce(() => {
      const r = host.getBoundingClientRect();
      if (Math.abs(r.width - lastW) < 2 && Math.abs(r.height - lastH) < 90) return;
      lastW = r.width; lastH = r.height; size(); draw(false);
    }, 200));
    if (reduced()) return;
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { onScreen = es[0].isIntersecting; if (onScreen) start(); else stop(); }).observe(host);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
    host.addEventListener('pointermove', e => { const r = host.getBoundingClientRect(); ptr = { x: e.clientX - r.left, y: e.clientY - r.top }; }, { passive: true });
    host.addEventListener('pointerleave', () => { ptr = null; });
    start();
  }

  /* ================================================================== */
  /* 4. Trust strip                                                       */
  /* ================================================================== */
  function trustItems(st) {
    return [
      { icon: 'cash', title: 'الدفع عند الاستلام', sub: 'ادفع لما طلبك يوصلك' },
      { icon: 'truck', title: 'شحن لكل المحافظات', sub: 'بيوصل خلال ٢–٤ أيام' },
      { icon: 'box', title: 'شحن مجاني فوق ' + money(st.freeShippingThreshold), sub: 'على إجمالي طلبك' },
      { icon: 'exchange', title: 'استبدال خلال ١٤ يوم', sub: 'بسهولة ومن غير تعقيد' },
      { icon: 'shield', title: 'أصلي ١٠٠٪', sub: 'تركيبات مضمونة ومختارة' }
    ];
  }
  function renderTrust() {
    const host = $('#trust'); if (!host) return;
    host.classList.add('c-trust');
    host.setAttribute('aria-label', 'ليه تشتري مننا');
    const items = trustItems(S.getSettings());
    const li = (it, dup) => '<li class="c-trust-item' + (dup ? ' c-dup' : '') + '"' + (dup ? ' aria-hidden="true"' : '') + '>' +
      '<span class="c-trust-ic">' + icon(it.icon, { size: 21 }) + '</span>' +
      '<span class="c-trust-txt"><b>' + esc(it.title) + '</b><small>' + esc(it.sub) + '</small></span></li>';
    host.innerHTML = '<div class="c-trust-wrap"><ul class="c-trust-track">' + items.map(x => li(x)).join('') + items.map(x => li(x, true)).join('') + '</ul></div>';
  }

  /* ================================================================== */
  /* section heading                                                      */
  /* ================================================================== */
  function headHTML(eyebrow, title, sub, id) {
    return '<div class="c-head">' +
      '<p class="eyebrow c-eyebrow">' + B.gem({ size: 14 }) + '<span>' + eyebrow + '</span></p>' +
      '<h2 class="section-title c-title"' + (id ? ' id="' + id + '"' : '') + '>' + title + '</h2>' +
      '<span class="c-orn" aria-hidden="true"><i></i></span>' +
      (sub ? '<p class="section-sub c-sub">' + sub + '</p>' : '') +
      '</div>';
  }

  /* ================================================================== */
  /* 5. Categories                                                        */
  /* ================================================================== */
  function renderCategories() {
    const host = $('#categories'); if (!host) return;
    host.classList.add('c-cats-sec', 'section');
    host.setAttribute('aria-labelledby', 'c-cats-title');
    host.innerHTML = '<div class="container">' + headHTML('تسوّق على مزاجك', 'الأقسام', '', 'c-cats-title') +
      '<div class="c-cats" data-part="cats">' + catTilesHTML() + '</div></div>';
  }
  function catTilesHTML() {
    const ps = S.getProducts();
    return S.CATEGORIES.map(c => {
      const n = ps.filter(p => p.category === c.id).length;
      return '<button type="button" class="c-cat' + (state.f.category === c.id ? ' c-active' : '') + '" data-c="cat" data-id="' + c.id + '" aria-label="' + esc(c.name + ' — ' + (n ? num(n) + ' منتج' : 'قريبًا')) + '">' +
        '<span class="c-cat-ic">' + icon(c.icon, { size: 26 }) + '</span>' +
        '<span class="c-cat-name">' + esc(c.name) + '</span>' +
        '<span class="c-cat-count">' + (n ? num(n) + ' منتج' : 'قريبًا') + '</span></button>';
    }).join('');
  }
  function refreshCategories() { const g = $('#categories [data-part="cats"]'); if (g) patch(g, catTilesHTML()); }

  /* ================================================================== */
  /* 6. Catalog                                                           */
  /* ================================================================== */
  const hayCache = new Map();
  function haystack(p) {
    const n = notesOf(p), fam = famOf(p.family), cat = catOf(p.category);
    const raw = [p.name, p.tagline, n.top.join(' '), n.heart.join(' '), n.base.join(' '), fam && fam.name, cat && cat.name].map(str).join(' | ');
    let h = hayCache.get(raw);
    if (h == null) { h = norm(raw); hayCache.set(raw, h); if (hayCache.size > 400) hayCache.clear(); }
    return h;
  }
  function matches(p, f) {
    if (f.category && p.category !== f.category) return false;
    if (f.family && p.family !== f.family) return false;
    if (f.price) { const band = PRICE_BANDS.find(b => b.id === f.price); if (band && !priceList(p).some(band.test)) return false; }
    if (f.inStock && !inStockP(p)) return false;
    if (f.q) { const terms = norm(f.q).split(' ').filter(Boolean); const h = haystack(p); if (!terms.every(t => h.indexOf(t) >= 0)) return false; }
    return true;
  }
  function sortList(list, sort) {
    const by = {
      best: (a, b) => (Number(b.sold) || 0) - (Number(a.sold) || 0),
      rating: (a, b) => ((Number(b.rating) || 0) - (Number(a.rating) || 0)) || ((Number(b.reviewsCount) || 0) - (Number(a.reviewsCount) || 0)),
      new: (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0),
      'price-asc': (a, b) => minPriceP(a) - minPriceP(b),
      'price-desc': (a, b) => minPriceP(b) - minPriceP(a)
    }[sort] || (() => 0);
    return list.slice().sort((a, b) => (inStockP(b) - inStockP(a)) || by(a, b));
  }
  function filtered() { return sortList(S.getProducts().filter(p => safe(() => matches(p, state.f), 'match') === true), state.f.sort); }
  function activeFilterCount() { const f = state.f; return (f.category ? 1 : 0) + (f.family ? 1 : 0) + (f.price ? 1 : 0) + (f.inStock ? 1 : 0); }

  function renderCatalogShell() {
    const host = $('#catalog'); if (!host) return;
    host.classList.add('c-catalog', 'section');
    host.setAttribute('aria-labelledby', 'c-catalog-title');
    host.innerHTML = '<div class="container">' +
      headHTML('المتجر', 'كل العطور', 'اختار الحجم اللي يناسبك — من عينة ٥ مل تجرّب بيها لحد الإزازة الكبيرة', 'c-catalog-title') +
      '<div class="c-toolbar">' +
        '<div class="c-qbox">' + icon('search') +
          '<label for="c-q" class="sr-only">ابحث في العطور</label>' +
          '<input id="c-q" type="search" class="input c-q" data-k="q" placeholder="ابحث بالاسم أو النوتة: عود، ورد، فانيليا…" autocomplete="off" enterkeyhint="search" maxlength="60">' +
          '<button type="button" class="c-q-x" data-c="q-clear" aria-label="امسح البحث" hidden>' + icon('close', { size: 16 }) + '</button>' +
        '</div>' +
        '<button type="button" class="btn btn-outline c-fbtn" data-c="filters" aria-haspopup="dialog" aria-controls="c-filters">' + icon('filter') + '<span>الفلاتر</span><span class="c-fbadge" data-part="fbadge" hidden></span></button>' +
        '<div class="c-sortbox">' + icon('sort') + '<label for="c-sort" class="sr-only">رتّب حسب</label>' +
          '<select id="c-sort" class="select" data-k="sort">' + SORTS.map(o => '<option value="' + o.id + '">' + o.label + '</option>').join('') + '</select></div>' +
      '</div>' +
      '<div class="chips c-catchips" role="group" aria-label="الأقسام" data-part="catchips"></div>' +
      '<div class="c-shop">' +
        '<aside class="c-side" aria-label="فلاتر المتجر" data-part="side"></aside>' +
        '<div class="c-results">' +
          '<div class="c-resbar"><p class="c-count" data-part="count" role="status" aria-live="polite"></p><div class="c-pills" data-part="pills"></div></div>' +
          '<div class="c-grid" data-part="grid"></div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }
  function catChipsHTML() {
    const f = state.f, all = S.getProducts();
    const chip = (id, label, n, ic) => '<button type="button" class="c-chip" data-c="f-cat" data-v="' + id + '" data-k="fc-' + (id || 'all') + '" aria-pressed="' + (f.category === id ? 'true' : 'false') + '">' + (ic ? icon(ic, { size: 16 }) : '') + '<span>' + esc(label) + '</span><span class="c-chip-n">' + num(n) + '</span></button>';
    return chip('', 'الكل', all.length) + S.CATEGORIES.map(c => chip(c.id, c.name, all.filter(p => p.category === c.id).length, c.icon)).join('');
  }
  function filtersHTML(ctx) {
    const f = state.f, all = S.getProducts();
    const facet = patchObj => all.filter(p => matches(p, Object.assign({}, f, patchObj))).length;
    const k = ctx || 'side';
    return '<div class="c-fgroup"><h3 class="c-fhead">العائلة العطرية</h3><div class="c-fchips">' +
        S.FAMILIES.map(fm => '<button type="button" class="c-chip" data-c="f-family" data-v="' + fm.id + '" data-k="' + k + '-fam-' + fm.id + '" aria-pressed="' + (f.family === fm.id ? 'true' : 'false') + '">' +
          '<i class="c-dot" style="--dot:' + safeColor(fm.color) + '" aria-hidden="true"></i><span>' + esc(fm.name) + '</span><span class="c-chip-n">' + num(facet({ family: fm.id })) + '</span></button>').join('') +
      '</div></div>' +
      '<div class="c-fgroup"><h3 class="c-fhead">السعر</h3><div class="c-fchips">' +
        PRICE_BANDS.map(b => '<button type="button" class="c-chip" data-c="f-price" data-v="' + b.id + '" data-k="' + k + '-price-' + b.id + '" aria-pressed="' + (f.price === b.id ? 'true' : 'false') + '"><span>' + esc(b.label()) + '</span><span class="c-chip-n">' + num(facet({ price: b.id })) + '</span></button>').join('') +
      '</div></div>' +
      '<label class="c-instock"><span><b>المتوفر بس</b><small>خبّي العطور اللي خلصت</small></span><span class="switch"><input type="checkbox" data-c-filter="instock" data-k="' + k + '-instock"' + (f.inStock ? ' checked' : '') + '><span></span></span></label>' +
      (activeFilterCount() || f.q ? '<button type="button" class="btn btn-ghost c-clear" data-c="clear" data-k="' + k + '-clear">' + icon('close', { size: 16 }) + 'امسح الفلاتر</button>' : '');
  }
  function pillsHTML() {
    const f = state.f, out = [];
    const pill = (key, label) => out.push('<button type="button" class="c-pill" data-c="rm-filter" data-v="' + key + '" aria-label="' + esc('شيل فلتر ' + label) + '"><span>' + esc(label) + '</span>' + icon('close', { size: 14 }) + '</button>');
    if (f.q) pill('q', '«' + f.q + '»');
    if (f.category) { const c = catOf(f.category); if (c) pill('category', c.name); }
    if (f.family) { const fm = famOf(f.family); if (fm) pill('family', fm.name); }
    if (f.price) { const b = PRICE_BANDS.find(x => x.id === f.price); if (b) pill('price', b.label()); }
    if (f.inStock) pill('inStock', 'المتوفر بس');
    if (out.length > 1) out.push('<button type="button" class="c-pill c-pill-clear" data-c="clear">امسح الكل</button>');
    return out.join('');
  }
  function updateCatalog(opts) {
    opts = opts || {};
    const host = $('#catalog'); if (!host || !host.classList.contains('c-catalog')) return;
    const list = filtered(), f = state.f;
    const q = $('#c-q'); if (q && document.activeElement !== q && q.value !== f.q) q.value = f.q;
    const qx = $('.c-q-x', host); if (qx) qx.hidden = !f.q;
    const so = $('#c-sort'); if (so && so.value !== f.sort) so.value = f.sort;
    patch($('[data-part="catchips"]', host), catChipsHTML());
    patch($('[data-part="side"]', host), filtersHTML('side'));
    const n = activeFilterCount();
    const fb = $('[data-part="fbadge"]', host); if (fb) { fb.hidden = !n; fb.textContent = num(n); }
    $('[data-part="count"]', host).innerHTML = list.length
      ? '<b>' + num(list.length) + '</b> ' + 'عطر' + (f.q ? ' لـ «' + esc(f.q) + '»' : '')
      : 'مفيش نتايج';
    patch($('[data-part="pills"]', host), pillsHTML());
    renderGrid(list, opts.animate, opts.flash);
    if (isOpenL('c-filters')) renderSheet();
    $$('#categories .c-cat').forEach(t => t.classList.toggle('c-active', t.getAttribute('data-id') === f.category));
  }
  function renderGrid(list, animate, flash) {
    const grid = $('#catalog [data-part="grid"]'); if (!grid) return;
    grid.classList.remove('c-anim');
    if (!list.length) {
      patch(grid, '<div class="c-empty-state c-grid-empty">' +
        '<div class="c-empty-art" aria-hidden="true">' + B.gem({ size: 46, sparkle: true }) + '</div>' +
        '<h3>مفيش عطور بالمواصفات دي</h3><p>جرّب تشيل فلتر أو تدوّر بكلمة تانية — أو خلّينا نساعدك تختار.</p>' +
        '<div class="c-empty-ctas"><button type="button" class="btn btn-outline" data-c="clear" data-k="empty-clear">امسح الفلاتر</button>' +
        '<button type="button" class="btn btn-gold" data-c="finder">' + icon('compass') + 'اكتشف عطرك</button></div></div>');
      return;
    }
    const wished = new Set(S.wishlist.get());
    patch(grid, list.map((p, i) => safe(() => cardHTML(p, i, wished), 'card') || '').join(''));
    if (animate && !reduced()) { void grid.offsetWidth; grid.classList.add('c-anim'); }
    if (flash && flash.length) flash.forEach(id => {
      const c = grid.querySelector('.c-card[data-id="' + cssEsc(id) + '"]');
      if (c) { c.classList.add('c-flash'); setTimeout(() => c.classList.remove('c-flash'), 1800); }
    });
    $$('.c-card-art', grid).forEach(el => B.tilt(el, { max: 10 }));
  }

  /* product card */
  function cardIdx(p) {
    const vs = variantsOf(p), want = state.cardSize[p.id];
    if (want != null) { const i = vs.findIndex(v => v.size === want); if (i >= 0 && (vStock(vs[i]) > 0 || !inStockP(p))) return i; }
    return defaultIdx(p);
  }
  function heartHTML(p, liked, scope) {
    return '<button type="button" class="c-heart" data-c="wish" data-id="' + esc(p.id) + '" data-k="w-' + (scope || 'g') + '-' + esc(p.id) + '" aria-pressed="' + (liked ? 'true' : 'false') + '" aria-label="' + esc('احفظ ' + str(p.name) + ' في المفضلة') + '">' + icon('heart') + '</button>';
  }
  function cardSizesHTML(p, idx) {
    const vs = variantsOf(p);
    if (vs.length <= 1) return vs.length ? '<div class="c-sizes"><span class="c-size-one">' + esc(sizeLabel(vs[0])) + '</span></div>' : '';
    const out = !inStockP(p);
    return '<div class="c-sizes" role="radiogroup" aria-label="' + esc('الحجم — ' + str(p.name)) + '">' + vs.map((v, i) =>
      '<label class="c-size"><input type="radio" class="sr-only" name="c-size-' + esc(p.id) + '" value="' + esc(v.size) + '" data-c-size data-id="' + esc(p.id) + '" data-k="s-' + esc(p.id) + '-' + i + '"' +
        (i === idx ? ' checked' : '') + (!out && !(vStock(v) > 0) ? ' disabled' : '') + '>' +
        '<span class="' + (v.isSample ? 'c-size-sample' : '') + '">' + esc(sizeLabel(v)) + '</span></label>').join('') + '</div>';
  }
  function cardFootHTML(p, v, out) {
    if (!v) return '<p class="c-low">مفيش أحجام متاحة دلوقتي</p>';
    return '<div class="c-card-price">' + B.priceHTML(v) + '</div>' +
      (!out && S.isLowStock(v) ? '<p class="c-low">' + icon('flame', { size: 14 }) + stockLeft(vStock(v)) + '</p>' : '') +
      (out
        ? '<button type="button" class="btn btn-outline c-card-btn" data-c="notify" data-id="' + esc(p.id) + '" data-k="a-' + esc(p.id) + '">' + icon('bell') + '<span>بلّغني لما يرجع</span></button>'
        : '<button type="button" class="btn btn-gold c-card-btn" data-c="add" data-id="' + esc(p.id) + '" data-size="' + esc(v.size) + '" data-k="a-' + esc(p.id) + '"' + (vStock(v) > 0 ? '' : ' disabled') + '>' + icon('bag') + '<span>ضيف للسلة</span></button>');
  }
  function cardHTML(p, i, wished) {
    const vs = variantsOf(p), out = !inStockP(p);
    const idx = cardIdx(p), v = vs[idx] || null;
    const off = v ? S.discountPct(v) : 0;
    const fam = famOf(p.family), badges = arr(p.badges);
    return '<article class="c-card' + (out ? ' c-soldout' : '') + '" data-id="' + esc(p.id) + '" style="--i:' + Math.min(i, 12) + ';--glow:' + rgba(bottleColor(p), .32) + '">' +
      '<div class="c-card-media" data-c="open" data-id="' + esc(p.id) + '">' +
        '<div class="c-card-art' + (p.image ? ' c-has-img' : '') + '">' + bottleArt(p) + '</div>' +
        (badges.length ? '<div class="c-card-badges">' + badges.slice(0, 2).map(b => B.badgeHTML(b)).join('') + '</div>' : '') +
        '<span class="c-off" data-part="off"' + (off && !out ? '' : ' hidden') + '>وفّر ' + num(off) + '٪</span>' +
        (out ? '<span class="c-soldtag">نفدت الكمية</span>' : '') +
      '</div>' +
      heartHTML(p, wished.has(p.id), 'g') +
      '<div class="c-card-body">' +
        (fam ? '<span class="c-fam"><i class="c-dot" style="--dot:' + safeColor(fam.color) + '" aria-hidden="true"></i>' + esc(fam.name) + '</span>' : '') +
        '<h3 class="c-card-name"><button type="button" data-c="open" data-id="' + esc(p.id) + '" data-k="n-' + esc(p.id) + '">' + esc(p.name) + '</button></h3>' +
        '<div class="c-card-rate">' + (Number(p.reviewsCount) > 0 ? B.stars(p.rating, { count: p.reviewsCount, size: 13 }) : '<span class="c-norate">لسه مفيش تقييمات</span>') + '</div>' +
        cardSizesHTML(p, idx) +
        '<div class="c-card-foot" data-part="foot">' + cardFootHTML(p, v, out) + '</div>' +
      '</div>' +
    '</article>';
  }
  function refreshCardFoot(pid) {
    const card = $('#catalog .c-card[data-id="' + cssEsc(pid) + '"]'); if (!card) return;
    const p = S.getProduct(pid); if (!p) return;
    const v = variantsOf(p)[cardIdx(p)] || null, out = !inStockP(p);
    patch($('[data-part="foot"]', card), cardFootHTML(p, v, out));
    const off = v ? S.discountPct(v) : 0, pill = $('[data-part="off"]', card);
    if (pill) { pill.hidden = !(off && !out); pill.textContent = 'وفّر ' + num(off) + '٪'; }
  }
  function syncHearts() {
    const w = new Set(S.wishlist.get());
    $$('.c-heart[data-id]').forEach(b => b.setAttribute('aria-pressed', w.has(b.getAttribute('data-id')) ? 'true' : 'false'));
  }

  /* filters: setters + mobile bottom-sheet */
  function setFilter(patchObj) {
    Object.assign(state.f, patchObj);
    state.sheetDirty = true;
    updateCatalog({ animate: true });
  }
  function renderSheet() {
    const el = layer('c-filters');
    if (!$('[data-part="sheet-body"]', el)) {
      el.innerHTML = '<div class="c-grab" aria-hidden="true"></div>' +
        '<div class="modal-head"><h2 id="c-filters-title">' + icon('filter') + 'الفلاتر</h2><button type="button" class="close-btn c-x" data-c="close" data-layer="c-filters" aria-label="اقفل الفلاتر">' + icon('close') + '</button></div>' +
        '<div class="modal-body c-sheet-body" data-part="sheet-body"></div>' +
        '<div class="c-sheet-foot"><button type="button" class="btn btn-ghost" data-c="clear" data-k="sheet-clear-foot">امسح الكل</button>' +
        '<button type="button" class="btn btn-gold c-sheet-go" data-c="close" data-layer="c-filters" data-k="sheet-go"></button></div>';
    }
    patch($('[data-part="sheet-body"]', el), '<div class="c-fgroup"><h3 class="c-fhead">القسم</h3><div class="c-fchips">' + catChipsHTML() + '</div></div>' + filtersHTML('sheet'));
    const n = filtered().length;
    const go = $('.c-sheet-go', el); if (go) go.textContent = n ? 'اعرض ' + num(n) + ' عطر' : 'مفيش نتايج — غيّر الفلاتر';
  }
  function openFilters() {
    const el = layer('c-filters');
    state.sheetDirty = false;
    renderSheet();
    B.openLayer(el, { onClose: () => { if (state.sheetDirty) setTimeout(() => smoothScroll($('#catalog .c-resbar'), 'center'), 80); } });
  }
  /** App bus: catalog:filter {category?, family?, query?, sort?} — a clean filter set (keeps sort) */
  function applyCatalogFilter(d) {
    d = d || {};
    const next = Object.assign({}, DEFAULT_FILTERS, { sort: state.f.sort });
    if (d.category && catOf(d.category)) next.category = d.category;
    if (d.family && famOf(d.family)) next.family = d.family;
    if (typeof d.query === 'string') next.q = d.query.trim().slice(0, 60);
    if (d.sort && SORTS.some(s => s.id === d.sort)) next.sort = d.sort;
    state.f = next;
    const q = $('#c-q'); if (q) q.value = next.q;
    closeMine();
    updateCatalog({ animate: true });
    scrollToCatalog();
  }

  /* cart actions shared by cards / modal / wishlist */
  function addToCart(pid, size, qty, fromEl, quiet) {
    const p = S.getProduct(pid);
    if (!p) { B.toast('العطر ده مش متاح دلوقتي', { type: 'error' }); return false; }
    let r;
    try { r = S.cart.add(pid, size, qty || 1); } catch (e) { r = { ok: false }; }
    if (!r || !r.ok) { B.toast('الحجم ده خلص — اختار حجم تاني', { type: 'error' }); return false; }
    const cb = $('[data-cart-button]');
    if (fromEl && cb) B.flyTo(fromEl, cb); else if (cb) B.bump(cb);
    const note = milestoneNote; milestoneNote = null;
    if (!quiet) {
      B.toast(r.capped ? 'ده أقصى المتاح من «' + str(p.name) + '» (' + num(r.max) + ')' : '«' + str(p.name) + '» اتضاف للسلة' + (note ? ' — ومبروك، فتحت ' + note : ''),
        { type: r.capped ? '' : 'success', duration: note ? 4200 : 2600, action: { label: 'افتح السلة', onClick: () => openCart() } });
    }
    return true;
  }
  function addedFeedback(btn) {
    if (!btn || !btn.isConnected) return;
    const html = btn.innerHTML;
    btn.classList.add('c-added');
    btn.innerHTML = icon('check') + '<span>اتضاف</span>';
    setTimeout(() => { if (btn.isConnected) { btn.classList.remove('c-added'); btn.innerHTML = html; } }, 1400);
  }
  function toggleWish(pid, btn) {
    const p = S.getProduct(pid); if (!p) return;
    const on = S.wishlist.toggle(pid);
    if (btn) { btn.classList.remove('c-pop'); void btn.offsetWidth; btn.classList.add('c-pop'); }
    const wb = $('[data-wishlist-button]');
    if (on && btn && wb && !isOpenL('c-wish')) B.flyTo(btn, wb);
    B.toast(on ? 'اتحفظ في المفضلة' : 'اتشال من المفضلة', {
      action: on ? { label: 'افتح المفضلة', onClick: () => openWishlist() } : { label: 'رجّعه', onClick: () => { if (!S.wishlist.has(pid)) S.wishlist.toggle(pid); } }
    });
  }

  /* ================================================================== */
  /* waitlist ("بلّغني لما يرجع")                                         */
  /* ================================================================== */
  function waitlistFormHTML(p, scope) {
    return '<form class="c-wl-form" data-c-form="waitlist" data-id="' + esc(p.id) + '" novalidate>' +
      '<p class="c-wl-lead">' + icon('bell', { size: 18 }) + '<span>سيب اسمك ورقمك، وأول ما «' + esc(p.name) + '» يرجع هنبعتلك على الواتساب.</span></p>' +
      '<div class="c-wl-fields">' +
        '<div class="field"><label for="c-' + scope + '-wl-name">اسمك</label><input id="c-' + scope + '-wl-name" class="input" data-k="' + scope + '-wl-name" maxlength="60" autocomplete="name" placeholder="اسمك"></div>' +
        '<div class="field"><label for="c-' + scope + '-wl-phone">رقم الموبايل</label><input id="c-' + scope + '-wl-phone" class="input" type="tel" inputmode="tel" dir="ltr" data-k="' + scope + '-wl-phone" maxlength="20" autocomplete="tel" placeholder="01xxxxxxxxx" aria-describedby="c-' + scope + '-wl-err"></div>' +
      '</div>' +
      '<p class="field-error" id="c-' + scope + '-wl-err" role="alert"></p>' +
      '<button type="submit" class="btn btn-emerald btn-block">' + icon('bell') + 'بلّغني لما يرجع</button>' +
    '</form>';
  }
  function submitWaitlist(form) {
    const pid = form.getAttribute('data-id');
    const name = ($('input[data-k$="-wl-name"]', form) || {}).value || '';
    const phoneEl = $('input[data-k$="-wl-phone"]', form);
    const phone = phoneEl ? phoneEl.value : '';
    const err = $('.field-error', form);
    const fail = m => { if (err) err.textContent = m; if (phoneEl) { phoneEl.classList.add('invalid'); phoneEl.setAttribute('aria-invalid', 'true'); phoneEl.focus(); } };
    if (!phone.trim()) return fail('اكتب رقم موبايلك عشان نبلّغك');
    if (!S.isValidEgPhone(phone)) return fail('الرقم مش مظبوط — لازم ١١ رقم ويبدأ بـ ٠١٠ / ٠١١ / ٠١٢ / ٠١٥');
    const r = S.waitlist.add(pid, name.trim(), phone);
    if (!r || !r.ok) return fail('الرقم مش مظبوط — راجعه تاني');
    if (err) err.textContent = '';
    if (phoneEl) { phoneEl.classList.remove('invalid'); phoneEl.removeAttribute('aria-invalid'); }
    form.reset();
    const p = S.getProduct(pid);
    B.toast(r.duplicate ? 'إنت مسجّل قبل كده — هنبلّغك أول ما يرجع' : 'تمام! هنبعتلك على الواتساب أول ما «' + str(p && p.name) + '» يرجع', { type: 'success', duration: 3600 });
    if (form.closest('#c-notify')) closeL('c-notify');
  }
  function openNotify(pid) {
    const p = S.getProduct(pid); if (!p) return;
    state.notifyId = pid;
    const el = layer('c-notify');
    el.innerHTML = '<div class="modal-head"><h2 id="c-notify-title">' + icon('bell') + 'بلّغني لما يرجع</h2><button type="button" class="close-btn c-x" data-c="close" data-layer="c-notify" aria-label="اقفل">' + icon('close') + '</button></div>' +
      '<div class="modal-body"><div class="c-notify-prod"><span class="c-notify-art">' + B.bottle(p, { label: false }) + '</span><div><b>' + esc(p.name) + '</b><small>' + esc(p.tagline || '') + '</small><span class="badge badge-danger">نفدت الكمية</span></div></div>' +
      waitlistFormHTML(p, 'nt') + '</div>';
    B.openLayer(el);
  }

  /* ================================================================== */
  /* 7. Product modal                                                     */
  /* ================================================================== */
  function openProduct(id, opts) {
    opts = opts || {};
    const p = id ? S.getProduct(id) : null;
    if (!p || p.active === false) { B.toast('العطر ده مش متاح دلوقتي', { type: 'error' }); return; }
    const el = layer('c-pm');
    const wasOpen = B.isOpen(el);
    state.pm = { id: p.id, size: opts.size != null ? opts.size : (state.cardSize[p.id] != null ? state.cardSize[p.id] : null), qty: 1, allReviews: false, writeOpen: false, newReview: null };
    safe(() => S.recent.push(p.id), 'recent');
    renderPM(true);
    if (!wasOpen) { bodyFlag('c-pm-open', true); B.openLayer(el, { onClose: onPMClose }); }
    el.scrollTop = 0;
  }
  function onPMClose() {
    bodyFlag('c-pm-open', false);
    if (/^#product=/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* noop */ } }
  }
  function pmVariant(p) {
    const vs = variantsOf(p);
    let idx = vs.findIndex(v => v.size === state.pm.size);
    if (idx < 0 || (vStock(vs[idx]) <= 0 && inStockP(p))) idx = defaultIdx(p);
    const v = vs[idx] || null;
    state.pm.size = v ? v.size : null;
    state.pm.qty = clamp(state.pm.qty, 1, Math.max(1, v ? vStock(v) : 1));
    return { v, idx };
  }
  function captureInputs(root) {
    const vals = {};
    $$('input[data-k], textarea[data-k]', root).forEach(n => {
      const k = n.getAttribute('data-k');
      if (!/^(rv-|pm-wl-)/.test(k)) return;
      vals[k] = (n.type === 'radio' || n.type === 'checkbox') ? n.checked : n.value;
    });
    return vals;
  }
  function restoreInputs(root, vals) {
    Object.keys(vals).forEach(k => {
      const n = root.querySelector('[data-k="' + cssEsc(k) + '"]'); if (!n) return;
      if (n.type === 'radio' || n.type === 'checkbox') n.checked = !!vals[k]; else n.value = vals[k];
    });
  }
  function renderPM(fresh) {
    const el = document.getElementById('c-pm'); if (!el) return;
    const p = S.getProduct(state.pm.id);
    if (!p || p.active === false) {
      if (B.isOpen(el)) { B.closeLayer(el); B.toast('العطر ده اتشال من المتجر', { type: 'error' }); }
      return;
    }
    const st = S.getSettings();
    const { v, idx } = pmVariant(p);
    const out = !inStockP(p);
    let keep = null, scroll = 0, focusK = null, s0 = null, s1 = null;
    if (!fresh) {
      keep = captureInputs(el); scroll = el.scrollTop;
      const det = $('details.c-rv-write', el); state.pm.writeOpen = !!(det && det.open);
      const a = document.activeElement;
      if (a && el.contains(a)) { focusK = a.getAttribute('data-k'); try { s0 = a.selectionStart; s1 = a.selectionEnd; } catch (e) { /* noop */ } }
    }
    el.classList.toggle('c-static', !fresh);
    el.innerHTML = pmHTML(p, v, idx, st, out);
    if (keep) restoreInputs(el, keep);
    if (!fresh) {
      el.scrollTop = scroll;
      if (focusK) { const n = el.querySelector('[data-k="' + cssEsc(focusK) + '"]'); if (n) { try { n.focus({ preventScroll: true }); if (s0 != null && n.setSelectionRange) n.setSelectionRange(s0, s1); } catch (e) { /* noop */ } } }
    }
    B.tilt($('.c-pm-art', el), { max: 12 });
    observePMBar();
  }
  function pmHTML(p, v, idx, st, out) {
    const fam = famOf(p.family), cat = catOf(p.category);
    const liked = S.wishlist.has(p.id);
    const praised = arr(p.praised);
    return '<div class="modal-head c-pm-head">' +
        '<p class="c-pm-crumb">' + (cat ? esc(cat.name) : '') + (fam ? '<span aria-hidden="true"> · </span>' + esc(fam.name) : '') + '</p>' +
        '<button type="button" class="close-btn c-x" data-c="close" data-layer="c-pm" aria-label="اقفل">' + icon('close') + '</button>' +
      '</div>' +
      '<div class="c-pm-grid">' +
        '<div class="c-pm-media" style="--glow:' + rgba(bottleColor(p), .38) + '">' +
          '<div class="c-pm-halo" aria-hidden="true"></div>' +
          '<div class="c-pm-art' + (p.image ? ' c-has-img' : '') + (out ? ' c-soldout-art' : '') + '">' + bottleArt(p) + '</div>' +
          '<div class="c-pm-badges">' + arr(p.badges).map(b => B.badgeHTML(b)).join('') + '</div>' +
          heartHTML(p, liked, 'pm') +
          (out ? '<span class="c-soldtag">نفدت الكمية</span>' : '') +
        '</div>' +
        '<div class="c-pm-info">' +
          (fam ? '<span class="c-fam c-pm-fam"><i class="c-dot" style="--dot:' + safeColor(fam.color) + '" aria-hidden="true"></i>' + esc(fam.name) + (fam.desc ? ' — ' + esc(fam.desc) : '') + '</span>' : '') +
          '<h2 class="c-pm-name" id="c-pm-title">' + esc(p.name) + '</h2>' +
          (p.tagline ? '<p class="c-pm-tagline">' + esc(p.tagline) + '</p>' : '') +
          '<div class="c-pm-rate">' +
            (Number(p.reviewsCount) > 0 ? '<button type="button" class="c-pm-ratebtn" data-c="pm-reviews">' + B.stars(p.rating, { count: p.reviewsCount, size: 15 }) + '</button>' : '<span class="c-norate">لسه مفيش تقييمات — كن أول واحد يقيّمه</span>') +
          '</div>' +
          (praised.length ? '<p class="c-praised"><span>العملاء بيمدحوه في:</span>' + praised.map(x => '<em>' + icon('check', { size: 13 }) + esc(x) + '</em>').join('') + '</p>' : '') +
          '<div class="c-pm-price" data-part="pm-price">' + pmPriceHTML(v, out) + '</div>' +
          (out ? '<div class="c-pm-soldout">' + waitlistFormHTML(p, 'pm') + '</div>' : pmSizesHTML(p, idx) + '<div data-part="pm-actions">' + pmActionsHTML(v) + '</div>') +
          pmMoreHTML(p, st, v) +
          '<ul class="c-pm-trust">' +
            '<li>' + icon('cash', { size: 16 }) + 'الدفع عند الاستلام</li>' +
            '<li>' + icon('truck', { size: 16 }) + 'شحن ٢–٤ أيام لكل المحافظات</li>' +
            '<li>' + icon('exchange', { size: 16 }) + 'استبدال خلال ١٤ يوم</li>' +
          '</ul>' +
          pyramidHTML(p) +
          metersHTML(p) +
          wearHTML(p) +
          (str(p.description).trim() ? '<section class="c-pm-sec"><h3 class="c-pm-h">عن العطر</h3><p class="c-pm-desc">' + esc(p.description) + '</p></section>' : '') +
          reviewsHTML(p) +
          similarHTML(p) +
        '</div>' +
      '</div>' +
      (!out ? '<div class="c-pm-bar" data-part="pm-bar" inert>' + pmBarHTML(v) + '</div>' : '');
  }
  function pmPriceHTML(v, out) {
    if (!v) return '';
    return B.priceHTML(v) +
      (perMl(v) ? '<small class="c-perml">' + perMl(v) + '</small>' : '') +
      (!out && S.isLowStock(v) ? '<span class="c-low">' + icon('flame', { size: 14 }) + stockLeft(vStock(v)) + '</span>' : '');
  }
  function pmSizesHTML(p, idx) {
    const vs = variantsOf(p);
    if (!vs.length) return '';
    if (vs.length === 1) return '<p class="c-pm-onesize">' + icon('box', { size: 16 }) + 'الحجم: <b>' + esc(sizeLabel(vs[0])) + '</b></p>';
    const sample = vs.find(v => v.isSample && vStock(v) > 0);
    const cur = vs[idx];
    return '<fieldset class="c-pm-sizes"><legend class="c-pm-h">اختار الحجم</legend><div class="c-sizecards">' + vs.map((v, i) => {
      const o = !(vStock(v) > 0), low = S.isLowStock(v);
      return '<label class="c-sizecard' + (o ? ' c-out' : '') + (v.isSample ? ' c-sample' : '') + '">' +
        '<input type="radio" class="sr-only" name="c-pm-size" value="' + esc(v.size) + '" data-c-pmsize data-k="pm-size-' + i + '"' + (i === idx ? ' checked' : '') + (o ? ' disabled' : '') + '>' +
        '<span class="c-sizecard-in"><b>' + esc(sizeLabel(v)) + '</b><span class="c-sizecard-price">' + money(v.price) + '</span>' +
        '<small class="' + (o ? 'c-st-out' : low ? 'c-st-low' : 'c-st-ok') + '">' + (o ? 'خلص' : low ? stockLeft(vStock(v)) : 'متوفر') + '</small></span></label>';
    }).join('') + '</div>' +
    (sample && cur && !cur.isSample ? '<button type="button" class="c-trysample" data-c="pm-pick-sample" data-size="' + esc(sample.size) + '">' + icon('drop', { size: 16 }) + 'مش متأكد؟ جرّب ' + esc(sizeLabel(sample)) + ' بـ ' + money(sample.price) + ' الأول</button>' : '') +
    '</fieldset>';
  }
  function pmActionsHTML(v) {
    if (!v) return '';
    const max = vStock(v), q = state.pm.qty;
    return '<div class="c-pm-actions">' +
      '<div class="c-qty" role="group" aria-label="الكمية">' +
        '<button type="button" class="c-qty-btn" data-c="pm-qty" data-d="-1" data-k="pm-dec" aria-label="قلّل الكمية"' + (q <= 1 ? ' disabled' : '') + '>' + icon('minus') + '</button>' +
        '<output class="c-qty-val" aria-live="polite">' + num(q) + '</output>' +
        '<button type="button" class="c-qty-btn" data-c="pm-qty" data-d="1" data-k="pm-inc" aria-label="زوّد الكمية"' + (q >= max ? ' disabled' : '') + '>' + icon('plus') + '</button>' +
      '</div>' +
      '<button type="button" class="btn btn-gold btn-lg c-pm-add" data-c="pm-add" data-k="pm-add"' + (max > 0 ? '' : ' disabled') + '>' + icon('bag') + '<span>ضيف للسلة</span><span class="c-pm-sum">' + money((Number(v.price) || 0) * q) + '</span></button>' +
      '<button type="button" class="btn btn-outline btn-lg c-pm-buy" data-c="pm-buy" data-k="pm-buy"' + (max > 0 ? '' : ' disabled') + '>اطلب على طول' + icon('arrow-left') + '</button>' +
      (max > 0 && q >= max ? '<p class="c-qty-max">' + icon('info', { size: 14 }) + 'ده كل المتاح من الحجم ده (' + num(max) + ')</p>' : '') +
    '</div>';
  }
  function pmBarHTML(v) {
    if (!v) return '';
    return '<div class="c-pm-bar-in"><div class="c-pm-bar-price"><small>' + esc(sizeLabel(v)) + (state.pm.qty > 1 ? ' × ' + num(state.pm.qty) : '') + '</small><b>' + money((Number(v.price) || 0) * state.pm.qty) + '</b></div>' +
      '<button type="button" class="btn btn-gold c-pm-bar-add" data-c="pm-add" data-k="pm-bar-add">' + icon('bag') + 'ضيف للسلة</button></div>';
  }
  function pmMoreHTML(p, st, v) {
    const s = sampleOf(p);
    const canSample = s && vStock(s) > 0 && st.discoverySet && st.discoverySet.enabled;
    const msg = 'السلام عليكم 👋\nعايز أسأل عن عطر «' + str(p.name) + '»' + (v ? ' (' + str(v.size) + ')' : '') + '\n' + productLink(p.id);
    return '<div class="c-pm-more">' +
      (waNumberOk(st) ? '<a class="btn btn-wa" href="' + esc(S.waLink(st.whatsapp, msg)) + '" target="_blank" rel="noopener" data-k="pm-ask">' + icon('whatsapp') + 'اسأل عن العطر ده</a>' : '') +
      (canSample ? '<button type="button" class="btn btn-ghost c-pm-sample" data-c="pm-sample" data-k="pm-sample">' + icon('sparkle') + 'جرّبه الأول في طقم العينات</button>' : '') +
    '</div>';
  }
  function pyramidHTML(p) {
    const n = notesOf(p);
    const tiers = [['top', 'الافتتاحية', 'أول ما تحطه', 'sparkle'], ['heart', 'القلب', 'بعد نص ساعة', 'flower'], ['base', 'القاعدة', 'اللي بيفضل معاك', 'leaf']];
    if (!n.top.length && !n.heart.length && !n.base.length) return '';
    return '<section class="c-pm-sec"><h3 class="c-pm-h">هرم النوتات</h3><div class="c-pyr">' +
      tiers.map((t, i) => n[t[0]].length ? '<div class="c-tier c-tier-' + t[0] + '" style="--d:' + i + '">' +
        '<div class="c-tier-head">' + icon(t[3], { size: 16 }) + '<b>' + t[1] + '</b><small>' + t[2] + '</small></div>' +
        '<div class="c-tier-notes">' + n[t[0]].map((x, j) => '<span style="--j:' + j + '">' + esc(x) + '</span>').join('') + '</div></div>' : '').join('') +
      '</div></section>';
  }
  function meterHTML(label, val, words, ic) {
    const v = clamp(Math.round(Number(val) || 0), 1, 5);
    return '<div class="c-meter" role="meter" aria-valuemin="1" aria-valuemax="5" aria-valuenow="' + v + '" aria-label="' + esc(label + ': ' + words[v - 1]) + '">' +
      '<div class="c-meter-top"><span>' + icon(ic, { size: 16 }) + label + '</span><b>' + words[v - 1] + '</b></div>' +
      '<div class="c-meter-segs" aria-hidden="true">' + [1, 2, 3, 4, 5].map(i => '<i class="' + (i <= v ? 'c-seg-on' : '') + '" style="--s:' + i + '"></i>').join('') + '</div></div>';
  }
  function metersHTML(p) {
    return '<section class="c-pm-sec"><h3 class="c-pm-h">الثبات والفوحان</h3><div class="c-meters">' +
      meterHTML('الثبات', p.longevity, LONGEVITY, 'clock') + meterHTML('الفوحان', p.sillage, SILLAGE, 'smoke') + '</div></section>';
  }
  function wearHTML(p) {
    const ss = S.SEASONS.filter(x => arr(p.seasons).indexOf(x.id) >= 0);
    const oc = S.OCCASIONS.filter(x => arr(p.occasions).indexOf(x.id) >= 0);
    if (!ss.length && !oc.length) return '';
    return '<section class="c-pm-sec"><h3 class="c-pm-h">يناسب إمتى؟</h3>' +
      (ss.length ? '<div class="c-wear"><span class="c-wear-l">المواسم</span>' + ss.map(x => '<span class="c-tag">' + icon(x.icon, { size: 15 }) + esc(x.name) + '</span>').join('') + '</div>' : '') +
      (oc.length ? '<div class="c-wear"><span class="c-wear-l">المناسبات</span>' + oc.map(x => '<span class="c-tag">' + esc(x.name) + '</span>').join('') + '</div>' : '') +
      '</section>';
  }
  function reviewsHTML(p) {
    const rs = (Array.isArray(p.reviews) ? p.reviews : []).filter(r => r && typeof r === 'object');
    const shown = state.pm.allReviews ? rs : rs.slice(0, 3);
    return '<section class="c-pm-sec c-rv" id="c-pm-reviews" aria-labelledby="c-rv-title">' +
      '<div class="c-rv-head"><h3 class="c-pm-h" id="c-rv-title">آراء العملاء</h3>' +
        (Number(p.reviewsCount) > 0 ? '<div class="c-rv-score"><b>' + fmt1(p.rating) + '</b>' + B.stars(p.rating, { size: 14 }) + '<small>' + num(p.reviewsCount) + ' تقييم</small></div>' : '') + '</div>' +
      (rs.length ? '<ul class="c-rv-list">' + shown.map(r =>
        '<li class="c-rv-item' + (state.pm.newReview && r.id === state.pm.newReview ? ' c-rv-new' : '') + '">' +
          '<div class="c-rv-top"><span class="c-rv-av" aria-hidden="true">' + esc(initial(r.name)) + '</span>' +
            '<div class="c-rv-who"><b>' + esc(r.name || 'عميل') + '</b>' + (r.verified ? '<span class="c-rv-ver">' + icon('check', { size: 12 }) + 'مشتري مؤكد</span>' : '') +
            '<div class="c-rv-meta">' + B.stars(r.stars, { size: 12 }) + (r.date ? '<time>' + esc(S.fmtDate(r.date, false)) + '</time>' : '') + '</div></div></div>' +
          (str(r.text).trim() ? '<p class="c-rv-text">' + esc(r.text) + '</p>' : '') +
        '</li>').join('') + '</ul>'
        : '<p class="c-rv-none">' + icon('star', { size: 16 }) + 'لسه محدش كتب رأيه في العطر ده — كن أول واحد!</p>') +
      (rs.length > 3 && !state.pm.allReviews ? '<button type="button" class="btn btn-ghost c-rv-all" data-c="pm-allrv">شوف كل الآراء (' + num(rs.length) + ')</button>' : '') +
      '<details class="c-rv-write"' + (state.pm.writeOpen ? ' open' : '') + '><summary class="btn btn-outline">' + icon('edit') + 'اكتب رأيك</summary>' +
        '<form class="c-rv-form" data-c-form="review" novalidate>' +
          '<fieldset class="c-starsin"><legend>تقييمك</legend><div class="c-starsin-row">' +
            [5, 4, 3, 2, 1].map(n => '<input type="radio" class="sr-only" name="c-rv-stars" id="c-rv-s' + n + '" value="' + n + '" data-k="rv-s' + n + '"><label for="c-rv-s' + n + '" title="' + num(n) + ' من ٥"><span class="sr-only">' + num(n) + ' من ٥</span>' + icon('star', { size: 28 }) + '</label>').join('') +
          '</div><p class="field-error" id="c-rv-stars-err" role="alert"></p></fieldset>' +
          '<div class="field"><label for="c-rv-name">اسمك</label><input id="c-rv-name" class="input" data-k="rv-name" maxlength="40" autocomplete="name" placeholder="مثلًا: أحمد م."></div>' +
          '<div class="field"><label for="c-rv-text">رأيك في العطر</label><textarea id="c-rv-text" class="textarea" data-k="rv-text" maxlength="600" rows="3" placeholder="الثبات، الفوحان، الريحة على جلدك…" aria-describedby="c-rv-text-err"></textarea><p class="field-error" id="c-rv-text-err" role="alert"></p></div>' +
          '<button type="submit" class="btn btn-gold">' + icon('check') + 'انشر رأيك</button>' +
        '</form></details>' +
    '</section>';
  }
  function similarHTML(p) {
    const all = S.getProducts().filter(x => x.id !== p.id);
    let list = all.filter(x => x.family === p.family);
    if (list.length < 3) list = list.concat(all.filter(x => x.category === p.category && list.indexOf(x) < 0));
    list = sortList(list, 'rating').slice(0, 6);
    if (!list.length) return '';
    return '<section class="c-pm-sec"><h3 class="c-pm-h">ممكن يعجبك كمان</h3><div class="c-sim">' +
      list.map(x => '<button type="button" class="c-sim-card" data-c="open" data-id="' + esc(x.id) + '">' +
        '<span class="c-sim-art' + (x.image ? ' c-has-img' : '') + '">' + B.bottle(x, { label: false }) + '</span>' +
        '<b>' + esc(x.name) + '</b><span class="c-sim-price">' + (inStockP(x) ? 'من ' + money(minPriceP(x)) : 'نفدت الكمية') + '</span></button>').join('') +
      '</div></section>';
  }
  function updatePMParts() {
    const el = document.getElementById('c-pm'); if (!el) return;
    const p = S.getProduct(state.pm.id); if (!p) return;
    const { v, idx } = pmVariant(p);
    const out = !inStockP(p);
    patch($('[data-part="pm-price"]', el), pmPriceHTML(v, out));
    const act = $('[data-part="pm-actions"]', el); if (act) patch(act, pmActionsHTML(v));
    const bar = $('[data-part="pm-bar"]', el); if (bar) patch(bar, pmBarHTML(v));
    const fs = $('.c-pm-sizes', el);
    if (fs) { const tmp = document.createElement('div'); tmp.innerHTML = pmSizesHTML(p, idx); const nf = tmp.firstElementChild; const old = $('.c-trysample', fs), neu = nf && $('.c-trysample', nf); if (old && !neu) old.remove(); else if (!old && neu) fs.appendChild(neu); }
    const ask = $('[data-k="pm-ask"]', el);
    if (ask) { const st = S.getSettings(); ask.setAttribute('href', S.waLink(st.whatsapp, 'السلام عليكم 👋\nعايز أسأل عن عطر «' + str(p.name) + '»' + (v ? ' (' + str(v.size) + ')' : '') + '\n' + productLink(p.id))); }
  }
  /* phone sticky "add to cart" bar: shown once the inline actions scroll up under the sheet's head.
     A scroll check (not IntersectionObserver): a fast fling can jump the actions from below to above
     the visible area without ever intersecting, which an observer would never report. */
  let pmBarTick = false;
  function syncPMBar() {
    const el = document.getElementById('c-pm'); if (!el) return;
    const bar = $('[data-part="pm-bar"]', el), act = $('[data-part="pm-actions"]', el);
    if (!bar || !act) return;
    const head = $('.c-pm-head', el);
    const limit = el.getBoundingClientRect().top + (head ? head.offsetHeight : 0);
    const show = act.getBoundingClientRect().bottom < limit;
    if (bar.classList.contains('c-show') === show) return;
    bar.classList.toggle('c-show', show);
    if (show) bar.removeAttribute('inert'); else bar.setAttribute('inert', '');
  }
  function observePMBar() {
    const el = document.getElementById('c-pm'); if (!el) return;
    if (!el.getAttribute('data-c-bar')) {
      el.setAttribute('data-c-bar', '1');
      el.addEventListener('scroll', () => {
        if (pmBarTick) return;
        pmBarTick = true;
        requestAnimationFrame(() => { pmBarTick = false; syncPMBar(); });
      }, { passive: true });
    }
    syncPMBar();
  }
  function submitReview(form) {
    const p = S.getProduct(state.pm.id); if (!p) return;
    const starEl = $('input[name="c-rv-stars"]:checked', form);
    const stars = Number(starEl ? starEl.value : 0);
    const nameEl = $('[data-k="rv-name"]', form), textEl = $('[data-k="rv-text"]', form);
    const name = str(nameEl && nameEl.value).trim(), text = str(textEl && textEl.value).trim();
    const sErr = $('#c-rv-stars-err', form), tErr = $('#c-rv-text-err', form);
    let ok = true;
    if (!stars) { sErr.textContent = 'اختار عدد النجوم'; ok = false; } else sErr.textContent = '';
    if (text.length < 3) { tErr.textContent = 'اكتب رأيك ولو في كلمتين'; textEl.classList.add('invalid'); textEl.setAttribute('aria-invalid', 'true'); ok = false; }
    else { tErr.textContent = ''; textEl.classList.remove('invalid'); textEl.removeAttribute('aria-invalid'); }
    if (!ok) { (stars ? textEl : $('input[name="c-rv-stars"]', form)).focus(); return; }
    // clear + collapse the form BEFORE addReview: it emits 'products' synchronously and the modal re-renders
    form.reset();
    const det = form.closest('details'); if (det) det.open = false;
    state.pm.writeOpen = false;
    state.pm.allReviews = true;
    const r = S.addReview(p.id, { stars, name: name || 'عميل', text });
    if (!r) { B.toast('حصلت مشكلة — جرّب تاني', { type: 'error' }); return; }
    state.pm.newReview = r.id;
    renderPM(false);
    B.toast('شكرًا! رأيك اتنشر', { type: 'success' });
    const first = $('#c-pm .c-rv-new');
    if (first) smoothScroll(first, 'center');
  }

  /* ================================================================== */
  /* 8. Cart drawer + checkout                                            */
  /* ================================================================== */
  function cartTotals(lines) {
    const st = S.getSettings(), c = state.cart;
    return S.computeTotals({ lines, govId: c.form.gov || undefined, couponCode: c.coupon, giftWrap: !!(c.wrap && st.giftWrap && st.giftWrap.enabled) });
  }
  function ensureCartShell() {
    const el = layer('c-cart');
    if (!$('[data-part="cart-body"]', el)) {
      el.innerHTML =
        '<div class="c-dr-head"><h2 id="c-cart-title" tabindex="-1">' + icon('bag') + '<span>سلتك</span><span class="c-dr-count" data-part="cart-count"></span></h2>' +
          '<button type="button" class="close-btn c-x" data-c="close" data-layer="c-cart" aria-label="اقفل السلة">' + icon('close') + '</button></div>' +
        '<ol class="c-steps" data-part="steps" aria-label="خطوات الطلب"></ol>' +
        '<div class="c-dr-body" data-part="cart-body"></div>' +
        '<div class="c-dr-foot" data-part="cart-foot"></div>';
    }
    return el;
  }
  function openCart(opts) {
    opts = opts || {};
    const el = ensureCartShell();
    const lines = S.cart.get();
    if (state.cart.step === 'success' && !opts.keepSuccess) state.cart.step = 'cart';
    if (opts.step === 'checkout' && lines.length) state.cart.step = 'checkout';
    renderCart(true);
    if (!B.isOpen(el)) {
      bodyFlag('c-cart-open', true);
      B.openLayer(el, { onClose: () => { bodyFlag('c-cart-open', false); if (state.cart.step === 'success') state.cart.step = 'cart'; } });
    }
    const b = $('[data-part="cart-body"]', el); if (b) b.scrollTop = 0;
  }
  function stepsHTML(step) {
    const steps = [['cart', 'السلة'], ['checkout', 'بياناتك'], ['success', 'تم الطلب']];
    const cur = steps.findIndex(s => s[0] === step);
    return steps.map((s, i) => '<li class="' + (i < cur ? 'c-done' : i === cur ? 'c-cur' : '') + '"' + (i === cur ? ' aria-current="step"' : '') + '><span>' + (i < cur ? icon('check', { size: 12 }) : num(i + 1)) + '</span>' + s[1] + '</li>').join('');
  }
  function renderCart(full) {
    const el = document.getElementById('c-cart'); if (!el || !$('[data-part="cart-body"]', el)) return;
    const st = S.getSettings(), c = state.cart;
    const lines = S.cart.get();
    if (c.step !== 'success' && !lines.length) c.step = 'cart';
    const t = cartTotals(lines);
    const cnt = $('[data-part="cart-count"]', el); if (cnt) cnt.textContent = lines.length ? '(' + num(S.cart.count()) + ')' : '';
    const stepsEl = $('[data-part="steps"]', el);
    stepsEl.innerHTML = stepsHTML(c.step); stepsEl.hidden = !lines.length && c.step !== 'success';
    const body = $('[data-part="cart-body"]', el), foot = $('[data-part="cart-foot"]', el);
    if (c.step === 'success') { patch(body, successHTML()); foot.innerHTML = ''; foot.hidden = true; return; }
    if (!lines.length) { patch(body, emptyCartHTML()); foot.innerHTML = ''; foot.hidden = true; return; }
    foot.hidden = false;
    if (c.step === 'checkout') {
      if (full || !$('#c-co-form', body)) {
        patch(body, checkoutHTML(st, t));
        Object.keys(c.errors).forEach(k => showFieldError(k, c.errors[k]));
      } else {
        patch($('[data-part="co-summary"]', body), summaryHTML(t, st, 'checkout'));
        updateGovOptions(st, t);
        const hint = $('#c-co-gov-hint', body); if (hint) hint.innerHTML = govHint(st, t);
      }
    } else {
      patch(body, cartStepHTML(lines, t, st));
    }
    updateMilestones(body, t);
    patch(foot, footHTML(lines, t));
  }
  function bundleArt(l, st) {
    if (l.kind === 'giftbox') {
      const colors = (st.giftBox && Array.isArray(st.giftBox.colors)) ? st.giftBox.colors : [];
      const c = colors.find(x => x && x.name === (l.meta && l.meta.color));
      return '<span class="c-bart c-bart-box" style="--box:' + safeColor(c && c.hex, '#0a6b3c') + '">' + icon('gift', { size: 28 }) + '</span>';
    }
    const items = (l.items || []).filter(it => it.product).slice(0, 3);
    return '<span class="c-bart c-bart-set">' + items.map((it, i) => '<span class="c-bart-b" style="--k:' + i + '">' + B.bottle(it.product, { label: false }) + '</span>').join('') + '</span>';
  }
  function lineWarnHTML(l) {
    const w = (msg, label, act) => '<p class="c-line-warn" role="alert">' + icon('alert', { size: 15 }) + '<span>' + msg + '</span><button type="button" class="c-line-fix" data-c="' + act + '" data-line="' + esc(l.id) + '">' + label + '</button></p>';
    if (l.kind === 'product') {
      if (!l.product || l.product.active === false || !l.variant) return w('المنتج ده مبقاش متاح', 'شيله', 'line-rm');
      if (vStock(l.variant) <= 0) return w('الحجم ده خلص', 'شيله', 'line-rm');
      if (vStock(l.variant) < l.qty) return w('المتاح ' + num(vStock(l.variant)) + ' بس', 'خلّيها ' + num(vStock(l.variant)), 'line-fix');
      return '';
    }
    const st = S.getSettings();
    if (l.kind === 'discovery' && (l.items || []).length !== Number(st.discoverySet && st.discoverySet.count)) return w('عدد عينات الطقم اتغير', 'شيله', 'line-rm');
    return w('فيه عطر في ' + (l.kind === 'discovery' ? 'الطقم' : 'العلبة') + ' خلص', 'شيله', 'line-rm');
  }
  function lineHTML(l, st) {
    const bad = !l.available;
    const max = Math.max(1, Number(l.maxQty) || 1);
    const id = esc(l.id);
    let art, sub;
    if (l.kind === 'product') {
      art = l.product
        ? '<button type="button" class="c-line-art' + (l.product.image ? ' c-has-img' : '') + '" data-c="open" data-id="' + esc(l.productId) + '" aria-label="' + esc('شوف ' + str(l.title)) + '">' + B.bottle(l.product, { label: false }) + '</button>'
        : '<span class="c-line-art c-line-art-x">' + icon('box', { size: 26 }) + '</span>';
      sub = '<p class="c-line-sub">' + esc(l.variant ? sizeLabel(l.variant) : str(l.size)) + (l.variant && l.qty > 1 ? ' · ' + money(l.unitPrice) + ' للواحدة' : '') + '</p>';
    } else {
      art = '<span class="c-line-art">' + bundleArt(l, st) + '</span>';
      sub = '<ul class="c-line-items">' + (l.items || []).map(it => '<li>' + (it.product ? esc(it.product.name) : 'منتج مش متاح') + ' <small>' + esc(it.variant ? sizeLabel(it.variant) : str(it.size)) + '</small></li>').join('') + '</ul>';
      if (l.kind === 'giftbox' && l.meta) {
        const m = l.meta;
        sub += '<div class="c-line-meta">' +
          (m.color ? '<span>' + icon('gift', { size: 13 }) + 'العلبة: ' + esc(m.color) + '</span>' : '') +
          (m.to ? '<span>إلى: ' + esc(m.to) + '</span>' : '') + '</div>' +
          (m.message ? '<p class="c-line-card">“' + esc(m.message) + '”</p>' : '');
      }
    }
    return '<li class="c-line' + (bad ? ' c-line-bad' : '') + '" data-line="' + id + '">' + art +
      '<div class="c-line-info">' +
        '<div class="c-line-top"><p class="c-line-title">' + esc(l.title) + '</p>' +
          '<button type="button" class="c-line-rm" data-c="line-rm" data-line="' + id + '" data-k="rm-' + id + '" aria-label="' + esc('شيل ' + str(l.title) + ' من السلة') + '">' + icon('trash', { size: 18 }) + '</button></div>' +
        sub +
        (bad ? lineWarnHTML(l) : '') +
        '<div class="c-line-bottom">' +
          '<div class="c-qty c-qty-sm" role="group" aria-label="' + esc('كمية ' + str(l.title)) + '">' +
            '<button type="button" class="c-qty-btn" data-c="line-qty" data-d="-1" data-line="' + id + '" data-k="dec-' + id + '" aria-label="قلّل الكمية"' + (l.qty <= 1 ? ' disabled' : '') + '>' + icon('minus', { size: 16 }) + '</button>' +
            '<output class="c-qty-val">' + num(l.qty) + '</output>' +
            '<button type="button" class="c-qty-btn" data-c="line-qty" data-d="1" data-line="' + id + '" data-k="inc-' + id + '" aria-label="زوّد الكمية"' + (l.qty >= max ? ' disabled' : '') + '>' + icon('plus', { size: 16 }) + '</button>' +
          '</div>' +
          '<div class="c-line-price">' + (l.compareAt && l.compareAt > l.unitPrice ? '<s>' + money(l.compareAt * l.qty) + '</s>' : '') + '<b>' + money((l.unitPrice || 0) * l.qty) + '</b></div>' +
        '</div>' +
      '</div></li>';
  }
  function msInner(t) {
    const ms = t.milestones || [];
    if (!ms.length) return '';
    const top = Math.max.apply(null, ms.map(m => m.at)) || 1;
    const next = t.next;
    const lab = m => m.type === 'shipping' ? 'شحن مجاني' : str(m.label);
    const msg = next
      ? 'فاضلك <b>' + money(next.remaining) + '</b> وتاخد ' + esc(lab(next))
      : '<b>مبروك!</b> طلبك عليه ' + ms.map(m => esc(lab(m))).join(' + ');
    return '<p class="c-ms-msg">' + icon(next ? (next.type === 'gift' ? 'gift' : 'truck') : 'sparkle', { size: 18 }) + '<span>' + msg + '</span></p>' +
      '<div class="c-ms-track" role="progressbar" aria-label="التقدم لهدايا الطلب" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round((t.progress || 0) * 100) + '">' +
        '<div class="c-ms-fill" style="--p:' + state.lastProgress + '" data-p="' + (t.progress || 0) + '"></div>' +
        ms.map(m => '<span class="c-ms-mark' + (m.reached ? ' c-reached' : '') + '" style="--at:' + (m.at / top) + '" title="' + esc(lab(m)) + '">' + icon(m.type === 'gift' ? 'gift' : 'truck', { size: 14 }) + '</span>').join('') +
      '</div>' +
      '<div class="c-ms-labels" aria-hidden="true">' + ms.map(m => '<span style="--at:' + (m.at / top) + '">' + money(m.at) + '</span>').join('') + '</div>';
  }
  function updateMilestones(root, t) {
    const box = root && $('[data-part="ms"]', root); if (!box) return;
    const fill = $('.c-ms-fill', box);
    const prevP = fill ? Number(getComputedStyle(fill).getPropertyValue('--p')) || state.lastProgress : state.lastProgress;
    box.innerHTML = msInner(t);
    const nf = $('.c-ms-fill', box);
    if (nf) {
      nf.style.setProperty('--p', String(prevP));
      requestAnimationFrame(() => requestAnimationFrame(() => { if (nf.isConnected) nf.style.setProperty('--p', String(t.progress || 0)); }));
    }
    state.lastProgress = t.progress || 0;
  }
  let milestoneNote = null;
  /** re-evaluate milestones after anything that changes totals without a Store event (coupon, wrap) */
  function syncMilestones() { safe(() => checkMilestones(cartTotals(S.cart.get())), 'ms'); }
  /** confetti the moment a milestone is crossed (upward only) */
  function checkMilestones(t) {
    const reached = new Set((t.milestones || []).filter(m => m.reached).map(m => m.type));
    const prev = state.reached;
    state.reached = reached;
    if (!prev || !t.lines.length) return;
    const gained = (t.milestones || []).filter(m => m.reached && !prev.has(m.type));
    if (!gained.length) return;
    const cartEl = document.getElementById('c-cart');
    let x = innerWidth / 2, y = innerHeight / 3;
    const anchor = cartEl && B.isOpen(cartEl) ? $('[data-part="ms"]', cartEl) : $('[data-cart-button]');
    if (anchor) { const r = anchor.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
    B.confetti({ x, y, count: 90 });
    const lab = m => m.type === 'shipping' ? 'الشحن المجاني' : str(m.label);
    if (!(cartEl && B.isOpen(cartEl))) {
      // an add-to-cart toast in the same tick picks this up instead of stacking a second toast
      milestoneNote = gained.map(lab).join(' + ');
      setTimeout(() => {
        if (!milestoneNote) return;
        B.toast('مبروك! فتحت ' + milestoneNote, { type: 'success', duration: 3400, action: { label: 'افتح السلة', onClick: () => openCart() } });
        milestoneNote = null;
      }, 0);
    }
  }
  function couponHTML(t) {
    const c = state.cart;
    if (c.coupon) {
      const v = t.coupon;
      return '<div class="c-coupon" data-part="coupon">' +
        '<div class="c-coupon-on' + (v && v.valid ? '' : ' c-coupon-warn') + '">' + icon('tag', { size: 18 }) +
          '<div><b dir="ltr">' + esc(c.coupon) + '</b><small>' + esc(v && v.valid ? 'وفّرت ' + money(v.discount) : (v && v.message) || 'الكود مش متاح') + '</small></div>' +
          '<button type="button" class="close-btn c-x" data-c="coupon-rm" aria-label="شيل الكود">' + icon('close', { size: 18 }) + '</button></div></div>';
    }
    return '<div class="c-coupon" data-part="coupon">' +
      '<form class="c-coupon-form" data-c-form="coupon" novalidate>' +
        '<label for="c-coupon-in" class="sr-only">كود الخصم</label>' +
        '<span class="c-coupon-ic">' + icon('tag', { size: 18 }) + '</span>' +
        '<input id="c-coupon-in" class="input" data-k="coupon" placeholder="عندك كود خصم؟" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" value="' + esc(c.couponDraft) + '" aria-describedby="c-coupon-msg">' +
        '<button type="submit" class="btn btn-outline">طبّق</button>' +
      '</form>' +
      '<p class="c-coupon-msg' + (c.couponMsgType ? ' c-' + c.couponMsgType : '') + '" id="c-coupon-msg" role="status">' + esc(c.couponMsg) + '</p></div>';
  }
  function wrapHTML(st) {
    if (!st.giftWrap || !st.giftWrap.enabled) return '';
    const c = state.cart;
    return '<div class="c-wrap' + (c.wrap ? ' c-wrap-on' : '') + '" data-part="wrap">' +
      '<label class="c-wrap-toggle"><span class="c-wrap-ic">' + icon('gift', { size: 22 }) + '</span>' +
        '<span class="c-wrap-txt"><b>غلّفهولي هدية</b><small>علبة أنيقة وكارت بإهداءك · +' + money(st.giftWrap.price) + '</small></span>' +
        '<span class="switch"><input type="checkbox" data-k="wrap"' + (c.wrap ? ' checked' : '') + '><span></span></span></label>' +
      (c.wrap ? '<div class="c-wrap-fields">' +
        '<div class="field"><label for="c-wrap-to">الهدية لمين؟</label><input id="c-wrap-to" class="input" data-k="wrap-to" maxlength="60" placeholder="مثلًا: ماما" value="' + esc(c.to) + '"></div>' +
        '<div class="field"><label for="c-wrap-msg">رسالة الكارت</label><textarea id="c-wrap-msg" class="textarea" data-k="wrap-msg" maxlength="300" rows="2" placeholder="كل سنة وانتي طيبة…">' + esc(c.message) + '</textarea>' +
          '<small class="c-counter" data-part="wrap-count">' + num(c.message.length) + ' / ' + num(300) + '</small></div>' +
      '</div>' : '') +
    '</div>';
  }
  function summaryHTML(t, st, mode) {
    const c = state.cart;
    const ship = !t.lines.length ? '' : t.freeShipping ? '<span class="c-good">مجاني</span>' : t.zone ? money(t.shipping) : (mode === 'checkout' ? '<span class="c-muted-s">اختار المحافظة</span>' : '<span class="c-muted-s">حسب المحافظة</span>');
    return '<dl class="c-sum">' +
      '<div><dt>المنتجات</dt><dd>' + money(t.subtotal) + '</dd></div>' +
      (t.discount ? '<div class="c-sum-disc"><dt>خصم (' + esc(t.coupon.code || c.coupon) + ')</dt><dd>−' + money(t.discount) + '</dd></div>' : '') +
      '<div><dt>الشحن' + (t.zone && !t.freeShipping ? ' <small>(' + esc(t.zone.name) + ')</small>' : '') + '</dt><dd>' + ship + '</dd></div>' +
      (t.wrap ? '<div><dt>تغليف هدية</dt><dd>' + money(t.wrap) + '</dd></div>' : '') +
      (t.giftUnlocked ? '<div class="c-sum-gift"><dt>' + icon('gift', { size: 15 }) + 'هدية</dt><dd>' + esc(st.gift.label) + ' <span class="c-good">ببلاش</span></dd></div>' : '') +
      '<div class="c-sum-total"><dt>الإجمالي</dt><dd>' + money(t.total) + (!t.shippingKnown ? '<small> + الشحن</small>' : '') + '</dd></div>' +
    '</dl>';
  }
  function cartStepHTML(lines, t, st) {
    const bad = lines.filter(l => !l.available);
    return '<div class="c-ms" data-part="ms"></div>' +
      (bad.length ? '<div class="c-cart-alert" role="alert">' + icon('alert', { size: 18 }) + '<p>' + (bad.length === 1 ? 'فيه منتج محتاج تعديل قبل الطلب' : 'فيه ' + num(bad.length) + ' منتجات محتاجة تعديل قبل الطلب') + '</p>' +
        '<button type="button" class="btn btn-outline c-fixall" data-c="fix-all">صلّحهم</button></div>' : '') +
      '<ul class="c-lines">' + lines.map(l => safe(() => lineHTML(l, st), 'line') || '').join('') + '</ul>' +
      couponHTML(t) +
      wrapHTML(st) +
      '<div class="c-sum-wrap" data-part="summary">' + summaryHTML(t, st, 'cart') + '</div>';
  }
  function footHTML(lines, t) {
    const c = state.cart;
    const bad = lines.some(l => !l.available);
    const total = '<div class="c-foot-total"><span>الإجمالي' + (!t.shippingKnown ? ' <small>من غير الشحن</small>' : '') + '</span><b>' + money(t.total) + '</b></div>';
    if (c.step === 'checkout') {
      return total + '<button type="submit" form="c-co-form" class="btn btn-wa btn-lg btn-block c-submit" data-k="co-submit">' + icon('whatsapp') + 'اطلب على الواتساب</button>' +
        '<p class="c-foot-note">هيفتحلك الواتساب برسالة فيها كل تفاصيل طلبك — ابعتها وإحنا هنأكد معاك.</p>';
    }
    return total + '<button type="button" class="btn btn-gold btn-lg btn-block" data-c="to-checkout" data-k="to-checkout"' + (bad ? ' disabled' : '') + '>كمّل الطلب' + icon('arrow-left') + '</button>' +
      (bad ? '<p class="c-foot-note c-foot-warn">عدّل المنتجات اللي عليها علامة الأول</p>' : '<p class="c-foot-note">' + icon('cash', { size: 15 }) + 'الدفع عند الاستلام — مش هتدفع حاجة دلوقتي</p>');
  }
  function emptyCartHTML() {
    const c = state.cart;
    return '<div class="c-empty-state">' +
      '<div class="c-empty-art" aria-hidden="true">' + icon('bag', { size: 40 }) + '<span class="c-empty-gem">' + B.gem({ size: 22, sparkle: true }) + '</span></div>' +
      '<h3>سلتك لسه فاضية</h3><p>ابدأ بعينة ٥ مل وجرّب الريحة على جلدك قبل ما تشتري الإزازة.</p>' +
      (c.coupon ? '<p class="c-empty-coupon">' + icon('tag', { size: 16 }) + 'كود <b dir="ltr">' + esc(c.coupon) + '</b> جاهز وهيتطبق أول ما تضيف منتجات</p>' : '') +
      '<div class="c-empty-ctas"><button type="button" class="btn btn-gold" data-c="shop">تسوّق العطور</button>' +
      '<button type="button" class="btn btn-outline" data-c="finder">' + icon('compass') + 'اكتشف عطرك</button></div></div>';
  }

  /* checkout form */
  const CO_FIELDS = ['co-name', 'co-phone', 'co-gov', 'co-address'];
  const formKey = k => k.replace('co-', '');
  function validateField(k, v) {
    v = str(v);
    switch (k) {
      case 'co-name': return v.trim().length >= 2 ? '' : 'اكتب اسمك';
      case 'co-phone': return !v.trim() ? 'اكتب رقم موبايلك' : (S.isValidEgPhone(v) ? '' : 'الرقم مش مظبوط — لازم ١١ رقم ويبدأ بـ ٠١٠ / ٠١١ / ٠١٢ / ٠١٥');
      case 'co-gov': return v && S.GOVERNORATES.some(g => g.id === v) ? '' : 'اختار المحافظة';
      case 'co-address': return v.trim().length >= 6 ? '' : 'اكتب العنوان بالتفصيل عشان المندوب يوصلك';
      default: return '';
    }
  }
  function showFieldError(k, msg) {
    const n = document.getElementById('c-' + k), e = document.getElementById('c-' + k + '-err');
    if (e) e.textContent = msg || '';
    if (n) { n.classList.toggle('invalid', !!msg); if (msg) n.setAttribute('aria-invalid', 'true'); else n.removeAttribute('aria-invalid'); }
  }
  function govOptions(st, t, sel) {
    const zones = Array.isArray(st.shippingZones) ? st.shippingZones : [];
    const priceTxt = z => t.freeShipping ? 'شحن مجاني' : 'شحن ' + money(z.price);
    const grouped = zones.map(z => {
      const govs = S.GOVERNORATES.filter(g => g.zone === z.id);
      if (!govs.length) return '';
      return '<optgroup label="' + esc(z.name + ' — ' + priceTxt(z)) + '" data-zone="' + esc(z.id) + '">' +
        govs.map(g => '<option value="' + g.id + '"' + (g.id === sel ? ' selected' : '') + '>' + esc(g.name) + ' · ' + esc(priceTxt(z)) + '</option>').join('') + '</optgroup>';
    }).join('');
    const orphans = S.GOVERNORATES.filter(g => !zones.some(z => z.id === g.zone));
    return '<option value="">اختار المحافظة</option>' + grouped +
      (orphans.length ? '<optgroup label="محافظات تانية">' + orphans.map(g => '<option value="' + g.id + '"' + (g.id === sel ? ' selected' : '') + '>' + esc(g.name) + '</option>').join('') + '</optgroup>' : '');
  }
  function updateGovOptions(st, t) {
    const sel = document.getElementById('c-co-gov'); if (!sel) return;
    if (sel.getAttribute('data-free') === String(!!t.freeShipping) && sel.getAttribute('data-sig') === JSON.stringify(st.shippingZones || [])) return;
    const v = sel.value;
    const focused = document.activeElement === sel;
    sel.innerHTML = govOptions(st, t, v);
    sel.value = v;
    sel.setAttribute('data-free', String(!!t.freeShipping));
    sel.setAttribute('data-sig', JSON.stringify(st.shippingZones || []));
    if (focused) sel.focus({ preventScroll: true });
  }
  function govHint(st, t) {
    const gov = state.cart.form.gov;
    if (!gov) return icon('truck', { size: 15 }) + 'الشحن بيتحسب حسب المحافظة · بيوصل خلال ٢–٤ أيام';
    if (t.freeShipping) return icon('sparkle', { size: 15 }) + 'شحن مجاني لـ' + esc(S.govName(gov)) + ' — طلبك فوق ' + money(st.freeShippingThreshold);
    if (!t.zone) return icon('info', { size: 15 }) + 'هنأكد معاك سعر الشحن على الواتساب';
    return icon('truck', { size: 15 }) + 'الشحن لـ' + esc(S.govName(gov)) + ': <b>' + money(t.zone.price) + '</b> · بيوصل خلال ٢–٤ أيام';
  }
  function fieldHTML(k, label, control) {
    return '<div class="field c-field"><label for="c-' + k + '">' + label + '</label>' + control + '<p class="field-error" id="c-' + k + '-err"></p></div>';
  }
  function checkoutHTML(st, t) {
    const f = state.cart.form;
    return '<button type="button" class="c-back" data-c="to-cart">' + icon('arrow-right', { size: 18 }) + 'رجوع للسلة</button>' +
      '<form id="c-co-form" class="c-co" data-c-form="checkout" novalidate>' +
        '<h3 class="c-co-h">' + icon('pin', { size: 20 }) + 'هنوصّلهولك فين؟</h3>' +
        fieldHTML('co-name', 'الاسم', '<input id="c-co-name" class="input" data-k="co-name" autocomplete="name" maxlength="60" placeholder="اسمك بالكامل" value="' + esc(f.name) + '" aria-describedby="c-co-name-err">') +
        fieldHTML('co-phone', 'رقم الموبايل <small>(اللي عليه واتساب)</small>', '<input id="c-co-phone" class="input" type="tel" inputmode="tel" dir="ltr" data-k="co-phone" autocomplete="tel" maxlength="20" placeholder="01xxxxxxxxx" value="' + esc(f.phone) + '" aria-describedby="c-co-phone-err">') +
        '<div class="field c-field"><label for="c-co-gov">المحافظة</label><select id="c-co-gov" class="select" data-k="co-gov" autocomplete="address-level1" aria-describedby="c-co-gov-hint c-co-gov-err" data-free="' + String(!!t.freeShipping) + '" data-sig="' + esc(JSON.stringify(st.shippingZones || [])) + '">' + govOptions(st, t, f.gov) + '</select>' +
          '<p class="c-co-hint" id="c-co-gov-hint" aria-live="polite">' + govHint(st, t) + '</p><p class="field-error" id="c-co-gov-err"></p></div>' +
        fieldHTML('co-address', 'العنوان بالتفصيل', '<textarea id="c-co-address" class="textarea" data-k="co-address" autocomplete="street-address" rows="2" maxlength="300" placeholder="المنطقة، الشارع، رقم العمارة والدور" aria-describedby="c-co-address-err">' + esc(f.address) + '</textarea>') +
        '<div class="field c-field"><label for="c-co-notes">ملاحظات للمندوب <small>(اختياري)</small></label><textarea id="c-co-notes" class="textarea" data-k="co-notes" rows="2" maxlength="300" placeholder="مثلًا: كلّمني قبل ما توصل">' + esc(f.notes) + '</textarea></div>' +
        '<div class="c-co-pay">' + icon('cash', { size: 22 }) + '<div><b>الدفع عند الاستلام</b><small>مش هتدفع أي حاجة دلوقتي — بتدفع للمندوب لما طلبك يوصل</small></div></div>' +
        '<div class="c-ms c-ms-mini" data-part="ms"></div>' +
        '<div class="c-sum-wrap" data-part="co-summary">' + summaryHTML(t, st, 'checkout') + '</div>' +
      '</form>';
  }
  function successHTML() {
    const L = state.cart.last;
    if (!L) return emptyCartHTML();
    return '<div class="c-success">' +
      '<div class="c-success-badge" aria-hidden="true"><svg viewBox="0 0 120 120"><circle class="c-sb-ring" cx="60" cy="60" r="52"/><path class="c-sb-check" d="M38 62 L54 78 L84 44"/></svg><span class="c-sb-gem">' + B.gem({ size: 30, sparkle: true }) + '</span></div>' +
      '<h3 class="c-success-title">طلبك اتسجّل يا ' + esc(str(L.name).split(' ')[0]) + '!</h3>' +
      '<p class="c-success-sub">رقم طلبك</p>' +
      '<div class="c-orderno"><b dir="ltr">' + esc(L.id) + '</b><button type="button" class="icon-btn" data-c="copy-order" aria-label="انسخ رقم الطلب">' + icon('copy', { size: 18 }) + '</button></div>' +
      '<p class="c-success-total">' + num(L.count) + (L.count === 1 ? ' منتج' : ' منتجات') + ' · الإجمالي <b>' + money(L.total) + '</b> · الدفع عند الاستلام</p>' +
      '<p class="c-success-note">' + (L.waOpened
        ? 'فتحنالك الواتساب برسالة فيها كل تفاصيل الطلب — <b>ابعتها</b> عشان نأكد معاك ونجهّزه.'
        : '<b>آخر خطوة:</b> ابعت رسالة الطلب على الواتساب عشان نأكد معاك ونجهّزه.') + '</p>' +
      '<div class="c-success-ctas">' +
        '<a class="btn btn-wa btn-lg btn-block" href="' + esc(L.url) + '" target="_blank" rel="noopener" data-k="succ-wa">' + icon('whatsapp') + (L.waOpened ? 'افتح رسالة الطلب تاني' : 'ابعت الطلب على الواتساب') + '</a>' +
        '<button type="button" class="btn btn-outline btn-lg btn-block" data-c="track-last" data-k="succ-track">' + icon('truck') + 'تابع طلبك</button>' +
        '<button type="button" class="btn btn-ghost btn-block" data-c="continue">كمّل تسوّق</button>' +
      '</div></div>';
  }
  function submitCheckout() {
    const st = S.getSettings(), c = state.cart;
    const errs = {};
    CO_FIELDS.forEach(k => { const m = validateField(k, c.form[formKey(k)]); if (m) errs[k] = m; });
    c.errors = errs;
    CO_FIELDS.forEach(k => showFieldError(k, errs[k] || ''));
    const first = CO_FIELDS.find(k => errs[k]);
    if (first) {
      const n = document.getElementById('c-' + first);
      if (n) { try { n.focus({ preventScroll: true }); } catch (e) { n.focus(); } smoothScroll(n, 'center'); }
      return;
    }
    const lines = S.cart.get();
    if (!lines.length) { c.step = 'cart'; renderCart(true); return; }
    if (lines.some(l => !l.available)) { c.step = 'cart'; renderCart(true); B.toast('فيه منتجات في السلة محتاجة تعديل', { type: 'error' }); return; }
    let res;
    placing = true;
    try {
      res = S.createOrder({
        customer: { name: c.form.name, phone: c.form.phone, gov: c.form.gov, address: c.form.address, notes: c.form.notes },
        couponCode: c.coupon,
        gift: { wrap: !!(c.wrap && st.giftWrap && st.giftWrap.enabled), to: c.to, message: c.message }
      });
    } catch (e) {
      res = { ok: false, reason: e && e.code === 'QUOTA' ? 'quota' : 'error' };
      console.error('[customer] createOrder', e);
    }
    placing = false;
    if (!res || !res.ok) {
      const why = res && res.reason;
      B.toast(why === 'unavailable' ? 'فيه منتجات خلصت — راجع السلة' : why === 'invalid_customer' ? 'راجع بياناتك تاني' : why === 'empty' ? 'السلة فاضية' : 'حصلت مشكلة وإحنا بنسجل الطلب — جرّب تاني', { type: 'error' });
      if (why === 'unavailable' || why === 'empty') c.step = 'cart';
      renderCart(true); updateBubbles();
      return;
    }
    // open WhatsApp synchronously inside the submit gesture (popup blockers)
    let win = null;
    try { win = window.open(res.whatsappUrl, '_blank'); if (win) { try { win.opener = null; } catch (e) { /* cross-origin */ } } } catch (e) { win = null; }
    const o = res.order;
    c.last = { id: o.id, phone: o.customer.phone, name: o.customer.name, total: o.totals.total, url: res.whatsappUrl, count: o.lines.reduce((a, l) => a + (l.qty || 0), 0), waOpened: !!win };
    c.step = 'success';
    c.coupon = ''; c.couponDraft = ''; c.couponMsg = ''; c.couponMsgType = '';
    c.wrap = false; c.to = ''; c.message = ''; c.form.notes = ''; c.errors = {};
    state.reached = new Set(); state.lastProgress = 0;
    rememberOrder(o.id, o.customer.phone, o.status);
    saveDraft();
    renderCart(true);
    updateBubbles();
    const el = document.getElementById('c-cart');
    const badge = el && $('.c-success-badge', el);
    let x = innerWidth / 2, y = innerHeight / 3;
    if (badge) { const r = badge.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
    B.confetti({ x, y, count: 140 });
    const ttl = el && $('#c-cart-title', el); if (ttl) { try { ttl.focus({ preventScroll: true }); } catch (e) { /* noop */ } }
  }
  function applyCoupon(code) {
    const c = state.cart;
    code = S.toLatinDigits(str(code)).trim().toUpperCase().replace(/\s+/g, '');
    if (!code) { c.couponMsg = 'اكتب الكود الأول'; c.couponMsgType = 'bad'; renderCart(); return; }
    const t = cartTotals(S.cart.get());
    const v = S.validateCoupon(code, t.subtotal);
    if (v.valid) {
      c.coupon = v.code; c.couponDraft = ''; c.couponMsg = ''; c.couponMsgType = '';
      saveDraft(); renderCart(); syncMilestones();
      const chip = $('#c-cart .c-coupon-on'); if (chip && !reduced()) { chip.classList.add('c-pop-in'); }
    } else {
      c.couponDraft = code; c.couponMsg = v.message || 'الكود ده مش صحيح'; c.couponMsgType = 'bad';
      renderCart();
      const inp = document.getElementById('c-coupon-in'); if (inp) inp.focus({ preventScroll: true });
    }
  }
  function removeLine(lineId, viaQty) {
    const l = S.cart.get().find(x => x.id === lineId); if (!l) return;
    const snap = { kind: l.kind, productId: l.productId, size: l.size, qty: l.qty, items: (l.items || []).map(it => ({ productId: it.productId, size: it.size })), meta: l.meta || {} };
    const li = $('#c-cart .c-line[data-line="' + cssEsc(lineId) + '"]');
    const go = () => {
      S.cart.remove(lineId);
      const ttl = $('#c-cart-title'); if (ttl && isOpenL('c-cart')) { try { ttl.focus({ preventScroll: true }); } catch (e) { /* noop */ } }
      B.toast('«' + str(l.title) + '» اتشال من السلة', { duration: 5200, action: { label: 'رجّعه', onClick: () => restoreLine(snap) } });
    };
    if (li && !reduced()) { li.classList.add('c-leaving'); setTimeout(go, 230); } else go();
    void viaQty;
  }
  function restoreLine(s) {
    if (s.kind === 'product') {
      const r = S.cart.add(s.productId, s.size, s.qty);
      if (!r || !r.ok) B.toast('مقدرناش نرجّعه — الحجم ده خلص', { type: 'error' });
    } else {
      const r = S.cart.addBundle(s.kind, s.items, s.meta);
      if (r && r.id && s.qty > 1) S.cart.setQty(r.id, s.qty);
    }
  }
  function fixAll() {
    S.cart.get().filter(l => !l.available).forEach(l => {
      if (l.kind === 'product' && l.product && l.product.active !== false && l.variant && vStock(l.variant) > 0) S.cart.setQty(l.id, vStock(l.variant));
      else S.cart.remove(l.id);
    });
    B.toast('تمام — السلة اتظبطت', { type: 'success' });
  }

  /* ================================================================== */
  /* 9. Order tracking                                                    */
  /* ================================================================== */
  const FLOW = ['new', 'confirmed', 'shipped', 'delivered'];
  const STEP_TXT = {
    new: ['اتسجل طلبك', 'طلبك وصلنا وبنراجعه'],
    confirmed: ['اتأكد', 'أكدنا الطلب وبنجهّزه ونغلّفه'],
    shipped: ['اتشحن', 'طلبك مع شركة الشحن في السكة ليك'],
    delivered: ['اتسلم', 'وصلك بالسلامة — نتمنى يعجبك'],
    cancelled: ['اتلغى', 'الطلب ده اتلغى — لو حصل بالغلط كلمنا']
  };
  const STEP_ICON = { new: 'orders', confirmed: 'check', shipped: 'truck', delivered: 'gift', cancelled: 'close' };
  function normOrderId(s) {
    s = S.toLatinDigits(str(s)).trim().toUpperCase().replace(/\s+/g, '').replace(/^#/, '');
    if (/^\d+$/.test(s)) s = 'AR-' + s;
    s = s.replace(/^AR(\d)/, 'AR-$1').replace(/^AR_/, 'AR-');
    return s;
  }
  function myOrders() { const l = local.get('myorders', []); return Array.isArray(l) ? l.filter(x => x && x.id && x.phone) : []; }
  function rememberOrder(id, phone, status) {
    const l = myOrders().filter(x => x.id !== id);
    l.unshift({ id, phone, status });
    local.set('myorders', l.slice(0, 6));
    if (status) myStatus[id] = status;
  }
  function openTrack(prefill) {
    const el = layer('c-track');
    if (prefill) { state.track.id = prefill.id || ''; state.track.phone = prefill.phone || ''; }
    state.track.error = '';
    if (!prefill) state.track.order = state.track.order && S.trackOrder(state.track.order.id, state.track.phone);
    el.innerHTML = '<div class="modal-head"><h2 id="c-track-title">' + icon('truck') + 'تتبع طلبك</h2><button type="button" class="close-btn c-x" data-c="close" data-layer="c-track" aria-label="اقفل">' + icon('close') + '</button></div>' +
      '<div class="modal-body">' +
        '<form class="c-tr-form" data-c-form="track" novalidate>' +
          '<p class="c-tr-lead">اكتب رقم الطلب ورقم الموبايل اللي طلبت بيه.</p>' +
          '<div class="c-tr-fields">' +
            '<div class="field"><label for="c-tr-id">رقم الطلب</label><input id="c-tr-id" class="input ltr" data-k="tr-id" placeholder="AR-1101" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" value="' + esc(state.track.id) + '"' + (state.track.id ? '' : ' autofocus') + '></div>' +
            '<div class="field"><label for="c-tr-phone">رقم الموبايل</label><input id="c-tr-phone" class="input" type="tel" inputmode="tel" dir="ltr" data-k="tr-phone" placeholder="01xxxxxxxxx" autocomplete="tel" maxlength="20" value="' + esc(state.track.phone) + '"></div>' +
          '</div>' +
          '<p class="field-error c-tr-err" role="alert" data-part="tr-err"></p>' +
          '<button type="submit" class="btn btn-gold btn-block">' + icon('search') + 'تابع الطلب</button>' +
          myOrdersHTML() +
        '</form>' +
        '<div class="c-tr-result" data-part="tr-result" aria-live="polite"></div>' +
      '</div>';
    if (!B.isOpen(el)) B.openLayer(el);
    if (state.track.order) renderTrackResult();
    if (prefill && prefill.auto) doTrack();
  }
  function myOrdersHTML() {
    const l = myOrders().filter(x => S.getOrder(x.id));
    if (!l.length) return '';
    return '<div class="c-tr-mine"><p>طلباتك من الجهاز ده:</p><div class="c-tr-mine-list">' +
      l.map(x => '<button type="button" class="c-chip" data-c="track-mine" data-id="' + esc(x.id) + '" data-phone="' + esc(x.phone) + '"><span dir="ltr">' + esc(x.id) + '</span></button>').join('') + '</div></div>';
  }
  function doTrack() {
    const t = state.track;
    const el = document.getElementById('c-track'); if (!el) return;
    const idIn = $('#c-tr-id', el), phIn = $('#c-tr-phone', el);
    if (idIn) t.id = idIn.value; if (phIn) t.phone = phIn.value;
    const id = normOrderId(t.id), digits = S.normalizePhone(t.phone);
    let err = '';
    if (!id || id === 'AR-') err = 'اكتب رقم الطلب — هتلاقيه في رسالة الواتساب (زي AR-1101)';
    else if (digits.length < 8) err = 'اكتب رقم الموبايل اللي طلبت بيه';
    let o = null;
    if (!err) { o = S.trackOrder(id, t.phone); if (!o) err = 'مش لاقيين طلب بالرقم ده والموبايل ده — راجعهم تاني'; }
    t.order = o; t.error = err;
    const e = $('[data-part="tr-err"]', el); if (e) e.textContent = err;
    [idIn, phIn].forEach(n => { if (n) { n.classList.toggle('invalid', !!err); if (err) n.setAttribute('aria-invalid', 'true'); else n.removeAttribute('aria-invalid'); } });
    if (o) { rememberOrder(o.id, o.customer.phone, o.status); if (idIn) idIn.value = o.id; }
    renderTrackResult();
    if (err && idIn) (id && id !== 'AR-' ? phIn : idIn).focus();
  }
  function timelineHTML(o) {
    const hist = Array.isArray(o.history) ? o.history : [];
    const at = s => { const h = hist.filter(x => x && x.status === s).pop(); return h ? h.at : null; };
    let steps;
    if (o.status === 'cancelled') {
      steps = FLOW.filter(s => at(s) || s === 'new').map(s => ({ s, st: 'done', at: at(s) || (s === 'new' ? o.createdAt : null) }))
        .concat([{ s: 'cancelled', st: 'cancelled', at: at('cancelled') }]);
    } else {
      const cur = Math.max(0, FLOW.indexOf(o.status));
      steps = FLOW.map((s, i) => ({ s, st: i < cur || (i === cur && s === 'delivered') ? 'done' : i === cur ? 'cur' : 'todo', at: i <= cur ? (at(s) || (i === 0 ? o.createdAt : null)) : null }));
    }
    return '<ol class="c-tl">' + steps.map(x => '<li class="c-tl-step c-tl-' + x.st + '"' + (x.st === 'cur' ? ' aria-current="step"' : '') + '>' +
      '<span class="c-tl-dot">' + icon(x.st === 'done' ? 'check' : STEP_ICON[x.s], { size: 15 }) + '</span>' +
      '<div class="c-tl-body"><b>' + STEP_TXT[x.s][0] + '</b><small>' + STEP_TXT[x.s][1] + '</small>' + (x.at ? '<time>' + esc(S.fmtDate(x.at)) + '</time>' : '') + '</div></li>').join('') + '</ol>';
  }
  function renderTrackResult(changed) {
    const el = document.getElementById('c-track'); if (!el) return;
    const box = $('[data-part="tr-result"]', el); if (!box) return;
    const o = state.track.order;
    if (!o) { box.innerHTML = ''; return; }
    const st = S.getSettings(), s = statusOf(o.status);
    const items = (o.lines || []).reduce((a, l) => a + (Number(l.qty) || 0), 0);
    box.innerHTML = '<div class="c-tr-card' + (changed ? ' c-tr-changed' : '') + '">' +
      '<div class="c-tr-head"><div><small>طلب رقم</small><b dir="ltr">' + esc(o.id) + '</b></div><span class="c-stpill" style="--c:' + safeColor(s.color, '#93a399') + '">' + esc(s.name) + '</span></div>' +
      '<p class="c-tr-meta">' + esc(S.fmtDate(o.createdAt)) + ' · ' + num(items) + (items === 1 ? ' منتج' : ' منتجات') + ' · ' + money(o.totals && o.totals.total) + '</p>' +
      timelineHTML(o) +
      '<ul class="c-tr-items">' + (o.lines || []).map(l => '<li><span>' + esc(l.title) + (l.size ? ' — ' + esc(arDigits(l.size)) : '') + '</span><b>× ' + num(l.qty) + '</b></li>').join('') + '</ul>' +
      (waNumberOk(st) ? '<a class="btn btn-wa btn-block" href="' + esc(S.waLink(st.whatsapp, 'السلام عليكم 👋 عايز أسأل عن طلبي رقم ' + o.id)) + '" target="_blank" rel="noopener">' + icon('whatsapp') + 'اسأل عن طلبك على الواتساب</a>' : '') +
    '</div>';
  }
  /* live: status updates for orders placed from this device (admin tab changes them) */
  const myStatus = Object.create(null);
  function initMyOrders() { myOrders().forEach(x => { const o = S.getOrder(x.id); if (o) myStatus[o.id] = o.status; }); }
  function onOrdersChanged() {
    const t = state.track;
    if (t.order && isOpenL('c-track')) {
      const o = S.trackOrder(t.order.id, t.phone || t.order.customer.phone);
      const changed = !!(o && o.status !== t.order.status);
      t.order = o;
      if (!o) { const e = $('#c-track [data-part="tr-err"]'); if (e) e.textContent = 'الطلب ده مبقاش موجود'; }
      renderTrackResult(changed);
    }
    myOrders().forEach(x => {
      const o = S.getOrder(x.id); if (!o) return;
      const prev = myStatus[o.id];
      myStatus[o.id] = o.status;
      if (prev && prev !== o.status) {
        B.toast('طلبك ' + o.id + ' بقى: ' + statusOf(o.status).name, { type: o.status === 'cancelled' ? 'error' : 'success', duration: 5000, action: isOpenL('c-track') ? null : { label: 'تابعه', onClick: () => { closeMine(); openTrack({ id: o.id, phone: x.phone, auto: true }); } } });
      }
    });
  }

  /* ================================================================== */
  /* 10. Wishlist drawer                                                  */
  /* ================================================================== */
  function openWishlist() {
    const el = layer('c-wish');
    if (!$('[data-part="wish-body"]', el)) {
      el.innerHTML = '<div class="c-dr-head"><h2 id="c-wish-title" tabindex="-1">' + icon('heart') + '<span>المفضلة</span><span class="c-dr-count" data-part="wish-count"></span></h2>' +
        '<button type="button" class="close-btn c-x" data-c="close" data-layer="c-wish" aria-label="اقفل المفضلة">' + icon('close') + '</button></div>' +
        '<div class="c-dr-body" data-part="wish-body"></div><div class="c-dr-foot" data-part="wish-foot"></div>';
    }
    renderWish();
    if (!B.isOpen(el)) B.openLayer(el);
  }
  function renderWish() {
    const el = document.getElementById('c-wish'); if (!el || !$('[data-part="wish-body"]', el)) return;
    const ps = wishIds().map(id => S.getProduct(id)).filter(Boolean);
    $('[data-part="wish-count"]', el).textContent = ps.length ? '(' + num(ps.length) + ')' : '';
    const body = $('[data-part="wish-body"]', el), foot = $('[data-part="wish-foot"]', el);
    if (!ps.length) {
      patch(body, '<div class="c-empty-state"><div class="c-empty-art" aria-hidden="true">' + icon('heart', { size: 40 }) + '<span class="c-empty-gem">' + B.gem({ size: 22, sparkle: true }) + '</span></div>' +
        '<h3>لسه مفيش حاجة في المفضلة</h3><p>دوس على القلب ♡ في أي عطر عجبك، وهتلاقيه مستنيك هنا.</p>' +
        '<div class="c-empty-ctas"><button type="button" class="btn btn-gold" data-c="shop">تسوّق العطور</button></div></div>');
      foot.innerHTML = ''; foot.hidden = true; return;
    }
    patch(body, '<ul class="c-wl">' + ps.map(p => safe(() => wishItemHTML(p), 'wish') || '').join('') + '</ul>');
    const avail = ps.filter(inStockP).length;
    foot.hidden = !avail;
    patch(foot, avail > 1 ? '<button type="button" class="btn btn-gold btn-block" data-c="wl-addall" data-k="wl-addall">' + icon('bag') + 'ضيف الكل للسلة (' + num(avail) + ')</button>' : avail === 1 ? '<button type="button" class="btn btn-outline btn-block" data-c="cart" data-k="wl-cart">' + icon('bag') + 'افتح السلة</button>' : '');
  }
  function wishItemHTML(p) {
    const vs = variantsOf(p), v = vs[defaultIdx(p)] || null, out = !inStockP(p);
    return '<li class="c-wl-item' + (out ? ' c-soldout' : '') + '" data-id="' + esc(p.id) + '">' +
      '<button type="button" class="c-wl-art' + (p.image ? ' c-has-img' : '') + '" data-c="open" data-id="' + esc(p.id) + '" aria-label="' + esc('شوف ' + str(p.name)) + '">' + B.bottle(p, { label: false }) + '</button>' +
      '<div class="c-wl-info">' +
        '<button type="button" class="c-wl-name" data-c="open" data-id="' + esc(p.id) + '">' + esc(p.name) + '</button>' +
        '<p class="c-wl-sub">' + (v ? esc(sizeLabel(v)) + ' · ' + money(v.price) : '') + '</p>' +
        (out ? '<span class="badge badge-danger">نفدت الكمية</span>' : v && S.isLowStock(v) ? '<span class="c-low">' + icon('flame', { size: 13 }) + stockLeft(vStock(v)) + '</span>' : '') +
        '<div class="c-wl-actions">' + (out
          ? '<button type="button" class="btn btn-outline c-wl-btn" data-c="notify" data-id="' + esc(p.id) + '" data-k="wl-n-' + esc(p.id) + '">' + icon('bell') + 'بلّغني لما يرجع</button>'
          : '<button type="button" class="btn btn-gold c-wl-btn" data-c="wl-add" data-id="' + esc(p.id) + '" data-size="' + esc(v ? v.size : '') + '" data-k="wl-a-' + esc(p.id) + '">' + icon('bag') + 'ضيف للسلة</button>') + '</div>' +
      '</div>' +
      '<button type="button" class="close-btn c-x c-wl-rm" data-c="wl-rm" data-id="' + esc(p.id) + '" data-k="wl-rm-' + esc(p.id) + '" aria-label="' + esc('شيل ' + str(p.name) + ' من المفضلة') + '">' + icon('close', { size: 18 }) + '</button>' +
    '</li>';
  }

  /* ================================================================== */
  /* 11. Search overlay                                                   */
  /* ================================================================== */
  function searchResults(q) {
    const nq = norm(q); if (!nq) return [];
    const terms = nq.split(' ').filter(Boolean);
    return S.getProducts().map(p => {
      const h = haystack(p); if (!terms.every(t => h.indexOf(t) >= 0)) return null;
      const name = norm(p.name), tag = norm(p.tagline);
      let score = name.indexOf(nq) === 0 ? 100 : name.indexOf(nq) >= 0 ? 60 : 0;
      terms.forEach(t => { if (name.indexOf(t) >= 0) score += 20; if (tag.indexOf(t) >= 0) score += 6; });
      score += Math.min(10, (Number(p.sold) || 0) / 50) - (inStockP(p) ? 0 : 25);
      return { p, score };
    }).filter(Boolean).sort((a, b) => b.score - a.score).map(x => x.p);
  }
  function hl(text, q) {
    const t = str(text), qq = str(q).trim();
    if (!qq) return esc(t);
    const m = s => S.toLatinDigits(s).toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
    const i = m(t).indexOf(m(qq));
    if (i < 0) return esc(t);
    return esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + qq.length)) + '</mark>' + esc(t.slice(i + qq.length));
  }
  function popularNotes() {
    const freq = {};
    S.getProducts().forEach(p => { const n = notesOf(p); n.top.concat(n.heart, n.base).forEach(x => { const k = str(x).trim(); if (k) freq[k] = (freq[k] || 0) + 1; }); });
    return Object.keys(freq).sort((a, b) => freq[b] - freq[a]).slice(0, 8);
  }
  function openSearch(q) {
    const el = layer('c-search');
    if (!$('#c-search-in', el)) {
      el.innerHTML = '<div class="c-search-top">' +
          '<div class="c-search-box">' + icon('search') +
            '<label for="c-search-in" class="sr-only">ابحث عن عطر</label>' +
            '<input id="c-search-in" type="search" class="c-search-in" data-k="search" role="combobox" aria-expanded="true" aria-controls="c-search-list" aria-autocomplete="list" autocomplete="off" enterkeyhint="search" maxlength="60" placeholder="دوّر على عطر، نوتة أو قسم…" autofocus>' +
            '<button type="button" class="close-btn c-x" data-c="close" data-layer="c-search" aria-label="اقفل البحث">' + icon('close') + '</button>' +
          '</div></div>' +
        '<div class="c-search-body" data-part="search-body"></div>';
    }
    const inp = $('#c-search-in', el);
    state.search.q = q != null ? q : inp.value;
    inp.value = state.search.q;
    state.search.active = -1;
    updateSearch();
    if (!B.isOpen(el)) B.openLayer(el);
  }
  function updateSearch() {
    const el = document.getElementById('c-search'); if (!el) return;
    const body = $('[data-part="search-body"]', el), inp = $('#c-search-in', el);
    const q = state.search.q.trim();
    let res = q ? searchResults(q) : sortList(S.getProducts(), 'best').slice(0, 4);
    state.search.results = res.slice(0, 8);
    if (state.search.active >= state.search.results.length) state.search.active = state.search.results.length - 1;
    const opt = (p, i) => {
      const v = variantsOf(p)[defaultIdx(p)];
      const fam = famOf(p.family);
      return '<li role="option" id="c-sr-' + i + '" class="c-sr' + (i === state.search.active ? ' c-sr-on' : '') + '" aria-selected="' + (i === state.search.active ? 'true' : 'false') + '" data-c="search-open" data-id="' + esc(p.id) + '" data-i="' + i + '">' +
        '<span class="c-sr-art' + (p.image ? ' c-has-img' : '') + '">' + B.bottle(p, { label: false }) + '</span>' +
        '<span class="c-sr-txt"><b>' + hl(p.name, q) + '</b><small>' + (fam ? esc(fam.name) + ' · ' : '') + esc(str(p.tagline)) + '</small></span>' +
        '<span class="c-sr-price">' + (inStockP(p) ? (v ? money(minPriceP(p)) : '') : '<em>نفدت</em>') + '</span></li>';
    };
    let html = '';
    if (!q) {
      html += '<div class="c-sugg"><p class="c-sugg-h">دوّر بالنوتة</p><div class="c-sugg-chips">' + popularNotes().map(n => '<button type="button" class="c-chip" data-c="search-q" data-q="' + esc(n) + '">' + esc(n) + '</button>').join('') + '</div>' +
        '<p class="c-sugg-h">الأقسام</p><div class="c-sugg-chips">' + S.CATEGORIES.map(c => '<button type="button" class="c-chip" data-c="cat" data-id="' + c.id + '">' + icon(c.icon, { size: 15 }) + esc(c.name) + '</button>').join('') + '</div></div>' +
        '<p class="c-sugg-h">الأكثر مبيعًا</p>';
    }
    if (state.search.results.length) {
      html += '<ul id="c-search-list" class="c-sr-list" role="listbox" aria-label="' + (q ? 'نتايج البحث' : 'الأكثر مبيعًا') + '">' + state.search.results.map(opt).join('') + '</ul>';
      if (q) {
        const all = res.length;
        html += '<button type="button" class="btn btn-outline btn-block c-sr-all" data-c="search-all">' + icon('grid') + 'شوف كل النتايج في المتجر (' + num(all) + ')</button>';
      }
    } else if (q) {
      html += '<div class="c-empty-state c-sr-empty"><div class="c-empty-art" aria-hidden="true">' + icon('search', { size: 36 }) + '</div><h3>مفيش نتايج لـ «' + esc(q) + '»</h3><p>جرّب اسم نوتة زي: عود، ورد، مسك، فانيليا</p>' +
        '<div class="c-sugg-chips c-center">' + popularNotes().slice(0, 5).map(n => '<button type="button" class="c-chip" data-c="search-q" data-q="' + esc(n) + '">' + esc(n) + '</button>').join('') + '</div></div>' +
        '<ul id="c-search-list" class="c-sr-list" role="listbox" aria-label="نتايج البحث"></ul>';
    }
    body.innerHTML = html;
    if (inp) {
      const a = state.search.active;
      if (a >= 0) inp.setAttribute('aria-activedescendant', 'c-sr-' + a); else inp.removeAttribute('aria-activedescendant');
    }
  }
  function setSearchActive(i) {
    const el = document.getElementById('c-search'); if (!el) return;
    state.search.active = i;
    $$('.c-sr', el).forEach((li, j) => { li.classList.toggle('c-sr-on', j === i); li.setAttribute('aria-selected', j === i ? 'true' : 'false'); });
    const inp = $('#c-search-in', el);
    if (inp) { if (i >= 0) inp.setAttribute('aria-activedescendant', 'c-sr-' + i); else inp.removeAttribute('aria-activedescendant'); }
    const cur = document.getElementById('c-sr-' + i); if (cur) cur.scrollIntoView({ block: 'nearest' });
  }
  function searchOpenProduct(id) { closeL('c-search'); openProduct(id); }

  /* ================================================================== */
  /* 12. Footer · 13. Floating WhatsApp                                   */
  /* ================================================================== */
  function prettyPhone(p) {
    let d = S.normalizePhone(p);
    if (d.indexOf('20') === 0 && d.length === 12) d = '0' + d.slice(2);
    return d.length === 11 ? d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7) : d;
  }
  function socialHTML(st) {
    const s = st.social || {};
    const items = [['instagram', 'إنستجرام'], ['facebook', 'فيسبوك'], ['tiktok', 'تيك توك']]
      .filter(x => /^https?:\/\//i.test(str(s[x[0]]).trim()));
    if (!items.length) return '';
    return '<div class="c-social">' + items.map(x => '<a class="c-chip" href="' + esc(str(s[x[0]]).trim()) + '" target="_blank" rel="noopener">' + x[1] + icon('external', { size: 14 }) + '</a>').join('') + '</div>';
  }
  function renderFooter() {
    const host = $('#site-footer'); if (!host) return;
    const st = S.getSettings();
    host.classList.add('c-footer');
    const year = arDigits(new Date().getFullYear());
    host.innerHTML =
      '<div class="c-foot-orn" aria-hidden="true"><span></span>' + B.gem({ size: 22 }) + '<span></span></div>' +
      '<div class="container c-foot-grid">' +
        '<div class="c-foot-brand">' +
          '<div class="c-foot-logo">' + B.logo({ variant: 'compact' }) + '</div>' +
          '<p>' + esc(storeName()) + ' — عطور شرقية وعود ومسك وبخور، مختارة بعناية ومتغلّفة بشياكة. بنشحن لكل محافظات مصر، والدفع عند الاستلام.</p>' +
          (waNumberOk(st) ? '<a class="btn btn-wa" href="' + esc(S.waLink(st.whatsapp, 'السلام عليكم 👋 عندي سؤال عن العطور')) + '" target="_blank" rel="noopener">' + icon('whatsapp') + 'كلمنا على الواتساب</a>' : '') +
          socialHTML(st) +
        '</div>' +
        '<nav class="c-foot-col" aria-label="تسوّق"><h3>تسوّق</h3><ul>' +
          '<li><a href="#catalog" data-c="shop">كل العطور</a></li>' +
          S.CATEGORIES.slice(0, 5).map(c => '<li><button type="button" data-c="cat" data-id="' + c.id + '">' + esc(c.name) + '</button></li>').join('') +
        '</ul></nav>' +
        '<nav class="c-foot-col" aria-label="خدمة العملاء"><h3>خدمة العملاء</h3><ul>' +
          '<li><button type="button" data-c="track">تتبع طلبك</button></li>' +
          '<li><button type="button" data-c="finder">اكتشف عطرك</button></li>' +
          '<li><button type="button" data-c="builder" data-mode="giftbox">كوّن علبة هدية</button></li>' +
          '<li><button type="button" data-c="builder" data-mode="discovery">طقم العينات</button></li>' +
          '<li><button type="button" data-c="wishlist">المفضلة</button></li>' +
        '</ul></nav>' +
        '<div class="c-foot-col"><h3>الشحن والدفع</h3><ul class="c-foot-notes">' +
          '<li>' + icon('cash', { size: 17 }) + 'الدفع عند الاستلام</li>' +
          '<li>' + icon('truck', { size: 17 }) + 'شحن لكل المحافظات خلال ٢–٤ أيام</li>' +
          '<li>' + icon('box', { size: 17 }) + 'شحن مجاني فوق ' + money(st.freeShippingThreshold) + '</li>' +
          '<li>' + icon('exchange', { size: 17 }) + 'استبدال خلال ١٤ يوم</li>' +
        '</ul>' +
        (waNumberOk(st) ? '<p class="c-foot-phone">' + icon('phone', { size: 17 }) + '<a href="tel:+' + esc(S.toIntlPhone(st.whatsapp)) + '" dir="ltr">' + esc(prettyPhone(st.whatsapp)) + '</a></p>' : '') +
        '</div>' +
      '</div>' +
      '<div class="container c-foot-bottom">' +
        '<p>© ' + year + ' ' + esc(storeName()) + ' — كل الحقوق محفوظة</p>' +
        '<a class="c-admin-link" href="admin.html">' + icon('settings', { size: 15 }) + 'دخول الإدارة</a>' +
      '</div>';
    fitLogosSoon();
  }
  function renderWaFloat() {
    const st = S.getSettings();
    let a = document.getElementById('c-wa-float');
    if (!waNumberOk(st)) { if (a) a.remove(); return; }
    if (!a) {
      a = document.createElement('a');
      a.id = 'c-wa-float'; a.className = 'c-wa-float'; a.target = '_blank'; a.rel = 'noopener';
      a.setAttribute('aria-label', 'كلمنا على الواتساب');
      a.innerHTML = '<span class="c-wa-ring" aria-hidden="true"></span>' + icon('whatsapp', { size: 30 }) + '<span class="c-wa-tip" aria-hidden="true">محتاج مساعدة؟ كلمنا</span>';
      document.body.appendChild(a);
    }
    a.href = S.waLink(st.whatsapp, 'السلام عليكم 👋 عندي سؤال عن العطور، ممكن تساعدني أختار؟');
  }

  /* ================================================================== */
  /* DOM events (delegated, namespaced)                                   */
  /* ================================================================== */
  function onClick(e) {
    const t = e.target.closest('[data-c]');
    if (!t) { cardClick(e); return; }
    const act = t.getAttribute('data-c'), id = t.getAttribute('data-id');
    switch (act) {
      case 'menu': openNav(); break;
      case 'top': e.preventDefault(); closeMine(); window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); break;
      case 'shop': e.preventDefault(); closeMine(); scrollToCatalog(); break;
      case 'finder': closeMine(); emitOr('finder:open', undefined, '#finder'); break;
      case 'builder': closeMine(); emitOr('builder:open', { mode: t.getAttribute('data-mode') === 'discovery' ? 'discovery' : 'giftbox' }, '#builder'); break;
      case 'track': closeMine(); openTrack(); break;
      case 'search': closeMine(); openSearch(); break;
      case 'wishlist': closeMine(); openWishlist(); break;
      case 'cart': closeMine(); openCart(); break;
      case 'close': closeL(t.getAttribute('data-layer')); break;
      case 'cat': e.preventDefault(); App.emit('catalog:filter', { category: id }); break;
      case 'copy-code': {
        const code = t.getAttribute('data-code');
        copyText(code).then(ok => B.toast(ok ? 'اتنسخ الكود ' + code : 'الكود: ' + code, {
          type: ok ? 'success' : '', duration: 4200,
          action: { label: 'طبّقه على السلة', onClick: () => { state.cart.coupon = S.toLatinDigits(code).toUpperCase(); state.cart.couponMsg = ''; saveDraft(); closeMine(); openCart(); syncMilestones(); } }
        }));
        break;
      }
      case 'ann-close': {
        const a = S.getSettings().announcement || {};
        sess.set('ann-dismissed', annSig(a));
        const host = $('#announcement');
        if (host && !reduced()) { host.classList.add('c-ann-out'); setTimeout(renderAnnouncement, 260); } else renderAnnouncement();
        break;
      }
      /* catalog */
      case 'q-clear': setFilter({ q: '' }); { const q = $('#c-q'); if (q) { q.value = ''; q.focus(); } } break;
      case 'filters': openFilters(); break;
      case 'f-cat': setFilter({ category: state.f.category === t.getAttribute('data-v') ? '' : t.getAttribute('data-v') }); break;
      case 'f-family': setFilter({ family: state.f.family === t.getAttribute('data-v') ? '' : t.getAttribute('data-v') }); break;
      case 'f-price': setFilter({ price: state.f.price === t.getAttribute('data-v') ? '' : t.getAttribute('data-v') }); break;
      case 'rm-filter': { const k = t.getAttribute('data-v'); if (k in DEFAULT_FILTERS) setFilter({ [k]: DEFAULT_FILTERS[k] }); const q = $('#c-q'); if (k === 'q' && q) q.value = ''; break; }
      case 'clear': setFilter(Object.assign({}, DEFAULT_FILTERS, { sort: state.f.sort })); { const q = $('#c-q'); if (q) q.value = ''; } break;
      case 'open': {
        e.preventDefault();
        if (t.closest('#c-search')) { searchOpenProduct(id); break; }
        openProduct(id, { size: state.cardSize[id] });
        break;
      }
      case 'add': {
        const card = t.closest('.c-card');
        const art = card ? $('.c-card-art', card) : null;
        if (addToCart(id, t.getAttribute('data-size'), 1, art)) addedFeedback(t);
        break;
      }
      case 'wish': toggleWish(id, t); break;
      case 'notify': openNotify(id); break;
      /* product modal */
      case 'pm-qty': {
        const p = S.getProduct(state.pm.id); if (!p) break;
        const { v } = pmVariant(p);
        state.pm.qty = clamp(state.pm.qty + Number(t.getAttribute('data-d')), 1, Math.max(1, vStock(v)));
        updatePMParts();
        break;
      }
      case 'pm-add': {
        const p = S.getProduct(state.pm.id); if (!p) break;
        const { v } = pmVariant(p); if (!v) break;
        if (addToCart(p.id, v.size, state.pm.qty, $('#c-pm .c-pm-art'))) { if (t.classList.contains('c-pm-add')) addedFeedback(t); state.pm.qty = 1; setTimeout(updatePMParts, 1450); }
        break;
      }
      case 'pm-buy': {
        const p = S.getProduct(state.pm.id); if (!p) break;
        const { v } = pmVariant(p); if (!v) break;
        if (addToCart(p.id, v.size, state.pm.qty, null, true)) { closeL('c-pm'); openCart({ step: 'checkout' }); }
        break;
      }
      case 'pm-sample': {
        const pid = state.pm.id;
        closeL('c-pm');
        emitOr('builder:open', { mode: 'discovery', productId: pid }, '#builder');
        break;
      }
      case 'pm-pick-sample': {
        state.pm.size = t.getAttribute('data-size'); state.pm.qty = 1;
        const r = $('#c-pm input[data-c-pmsize][value="' + cssEsc(state.pm.size) + '"]'); if (r) r.checked = true;
        updatePMParts();
        break;
      }
      case 'pm-allrv': state.pm.allReviews = true; renderPM(false); break;
      case 'pm-reviews': smoothScroll($('#c-pm-reviews'), 'start'); break;
      /* cart */
      case 'line-qty': {
        const lid = t.getAttribute('data-line'), d = Number(t.getAttribute('data-d'));
        const l = S.cart.get().find(x => x.id === lid); if (!l) break;
        if (l.qty + d <= 0) { removeLine(lid, true); break; }
        S.cart.setQty(lid, Math.min(l.qty + d, Math.max(1, Number(l.maxQty) || 1)));
        break;
      }
      case 'line-rm': removeLine(t.getAttribute('data-line')); break;
      case 'line-fix': { const lid = t.getAttribute('data-line'); const l = S.cart.get().find(x => x.id === lid); if (l && l.variant) S.cart.setQty(lid, vStock(l.variant)); break; }
      case 'fix-all': fixAll(); break;
      case 'coupon-rm': state.cart.coupon = ''; state.cart.couponMsg = ''; saveDraft(); renderCart(); syncMilestones(); break;
      case 'to-checkout': {
        if (S.cart.get().some(l => !l.available)) { renderCart(); break; }
        state.cart.step = 'checkout'; renderCart(true);
        const b = $('#c-cart [data-part="cart-body"]'); if (b) b.scrollTop = 0;
        setTimeout(() => { const n = document.getElementById('c-co-name'); if (n && !state.cart.form.name) { try { n.focus({ preventScroll: true }); } catch (err) { /* noop */ } } }, 80);
        break;
      }
      case 'to-cart': state.cart.step = 'cart'; renderCart(true); break;
      case 'copy-order': { const L = state.cart.last; if (L) copyText(L.id).then(ok => B.toast(ok ? 'اتنسخ رقم الطلب ' + L.id : 'رقم طلبك: ' + L.id, { type: ok ? 'success' : '' })); break; }
      case 'track-last': { const L = state.cart.last; closeMine(); openTrack(L ? { id: L.id, phone: L.phone, auto: true } : null); break; }
      case 'continue': closeMine(); scrollToCatalog(); break;
      /* tracking */
      case 'track-mine': { state.track.id = id; state.track.phone = t.getAttribute('data-phone'); const a = $('#c-tr-id'), b = $('#c-tr-phone'); if (a) a.value = id; if (b) b.value = state.track.phone; doTrack(); break; }
      /* wishlist */
      case 'wl-add': {
        const li = t.closest('.c-wl-item');
        if (addToCart(id, t.getAttribute('data-size'), 1, li ? $('.c-wl-art', li) : null)) addedFeedback(t);
        break;
      }
      case 'wl-rm': {
        const p = S.getProduct(id);
        if (S.wishlist.has(id)) S.wishlist.toggle(id);
        const ttl = $('#c-wish-title'); if (ttl) { try { ttl.focus({ preventScroll: true }); } catch (err) { /* noop */ } }
        B.toast('«' + str(p && p.name) + '» اتشال من المفضلة', { action: { label: 'رجّعه', onClick: () => { if (!S.wishlist.has(id)) S.wishlist.toggle(id); } } });
        break;
      }
      case 'wl-addall': {
        let n = 0;
        wishIds().map(x => S.getProduct(x)).filter(p => p && inStockP(p)).forEach(p => { const v = variantsOf(p)[defaultIdx(p)]; if (v && S.cart.add(p.id, v.size, 1).ok) n++; });
        B.bump($('[data-cart-button]'));
        B.toast(n ? 'ضفنا ' + num(n) + ' عطور للسلة' : 'مفيش حاجة متاحة نضيفها', { type: n ? 'success' : 'error', action: n ? { label: 'افتح السلة', onClick: () => { closeMine(); openCart(); } } : null });
        break;
      }
      /* search */
      case 'search-open': searchOpenProduct(id); break;
      case 'search-q': { const inp = $('#c-search-in'); state.search.q = t.getAttribute('data-q'); state.search.active = -1; if (inp) { inp.value = state.search.q; inp.focus(); } updateSearch(); break; }
      case 'search-all': { const q = state.search.q; closeL('c-search'); App.emit('catalog:filter', { query: q }); break; }
      default: break;
    }
  }
  function cardClick(e) {
    const card = e.target.closest('.c-card');
    if (!card || e.target.closest('button, a, input, label, select, textarea')) return;
    const id = card.getAttribute('data-id');
    openProduct(id, { size: state.cardSize[id] });
  }
  const searchInput = debounce(() => { state.f.q = str(($('#c-q') || {}).value).slice(0, 60); state.sheetDirty = true; updateCatalog({ animate: true }); }, 140);
  function onInput(e) {
    const t = e.target, k = t.getAttribute && t.getAttribute('data-k');
    if (!k) return;
    const c = state.cart;
    switch (k) {
      case 'q': { const qx = $('#catalog .c-q-x'); if (qx) qx.hidden = !t.value; searchInput(); break; }
      case 'search': state.search.q = t.value; state.search.active = -1; updateSearch(); break;
      case 'coupon': c.couponDraft = t.value; if (c.couponMsg) { c.couponMsg = ''; c.couponMsgType = ''; const m = $('#c-coupon-msg'); if (m) m.textContent = ''; } break;
      case 'wrap-to': c.to = t.value; saveDraft(); break;
      case 'wrap-msg': { c.message = t.value; saveDraft(); const n = $('[data-part="wrap-count"]'); if (n) n.textContent = num(t.value.length) + ' / ' + num(300); break; }
      case 'co-name': case 'co-phone': case 'co-address': case 'co-notes': {
        c.form[formKey(k)] = t.value; saveDraft();
        if (c.errors[k]) { const m = validateField(k, t.value); if (m) c.errors[k] = m; else delete c.errors[k]; showFieldError(k, m); }
        break;
      }
      case 'tr-id': state.track.id = t.value; break;
      case 'tr-phone': state.track.phone = t.value; break;
      default: break;
    }
  }
  function onChange(e) {
    const t = e.target;
    if (t.matches('[data-c-size]')) {
      const pid = t.getAttribute('data-id');
      state.cardSize[pid] = t.value;
      refreshCardFoot(pid);
      return;
    }
    if (t.matches('[data-c-pmsize]')) { state.pm.size = t.value; state.pm.qty = 1; updatePMParts(); return; }
    if (t.matches('[data-c-filter="instock"]')) { setFilter({ inStock: t.checked }); return; }
    const k = t.getAttribute && t.getAttribute('data-k');
    if (k === 'sort') { state.f.sort = t.value; state.sheetDirty = true; updateCatalog({ animate: true }); return; }
    if (k === 'wrap') { state.cart.wrap = t.checked; saveDraft(); renderCart(); const n = document.getElementById(t.checked ? 'c-wrap-to' : ''); if (n) { try { n.focus({ preventScroll: true }); } catch (err) { /* noop */ } } return; }
    if (k === 'co-gov') {
      state.cart.form.gov = t.value; saveDraft();
      const m = validateField('co-gov', t.value);
      if (!m) { delete state.cart.errors['co-gov']; showFieldError('co-gov', ''); }
      renderCart();
    }
  }
  function onBlur(e) {
    const t = e.target, k = t.getAttribute && t.getAttribute('data-k');
    if (!k || CO_FIELDS.indexOf(k) < 0) return;
    const v = state.cart.form[formKey(k)];
    if (!str(v).trim() && !state.cart.errors[k]) return; // don't nag on an untouched empty field
    const m = validateField(k, v);
    if (m) state.cart.errors[k] = m; else delete state.cart.errors[k];
    showFieldError(k, m);
  }
  function onSubmit(e) {
    const f = e.target.closest && e.target.closest('[data-c-form]'); if (!f) return;
    e.preventDefault();
    switch (f.getAttribute('data-c-form')) {
      case 'checkout': submitCheckout(); break;
      case 'coupon': applyCoupon((document.getElementById('c-coupon-in') || {}).value); break;
      case 'waitlist': submitWaitlist(f); break;
      case 'review': submitReview(f); break;
      case 'track': doTrack(); break;
      default: break;
    }
  }
  function onKeydown(e) {
    const t = e.target;
    if (t && t.id === 'c-search-in') {
      const n = state.search.results.length;
      if (e.key === 'ArrowDown' && n) { e.preventDefault(); setSearchActive((state.search.active + 1) % n); }
      else if (e.key === 'ArrowUp' && n) { e.preventDefault(); setSearchActive(state.search.active <= 0 ? n - 1 : state.search.active - 1); }
      else if (e.key === 'Home' && n && e.ctrlKey) { e.preventDefault(); setSearchActive(0); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        const p = state.search.results[Math.max(0, state.search.active)];
        if (p && (state.search.q.trim() || state.search.active >= 0)) searchOpenProduct(p.id);
      }
      return;
    }
    if (t && t.id === 'c-q' && e.key === 'Escape' && t.value) { e.preventDefault(); e.stopPropagation(); t.value = ''; setFilter({ q: '' }); return; }
    if (t && t.id === 'c-q' && e.key === 'Enter') { e.preventDefault(); state.f.q = t.value.slice(0, 60); updateCatalog({ animate: true }); smoothScroll($('#catalog .c-resbar'), 'start'); return; }
    // "/" focuses the header search (desktop nicety)
    if (e.key === '/' && !anyLayerOpen() && !/^(input|textarea|select)$/i.test((t && t.tagName) || '') && !(t && t.isContentEditable)) { e.preventDefault(); openSearch(); }
  }
  function onMouseOver(e) {
    const li = e.target.closest && e.target.closest('#c-search .c-sr');
    if (li) { const i = Number(li.getAttribute('data-i')); if (i !== state.search.active) setSearchActive(i); }
  }

  /* header shrink + scroll progress + hero parallax (one rAF-throttled handler) */
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = window.scrollY || 0;
      const h = $('#site-header');
      if (h) h.classList.toggle('c-scrolled', y > 16);
      const bar = $('#site-header .c-scrollbar i');
      if (bar) { const max = Math.max(1, document.documentElement.scrollHeight - innerHeight); bar.style.transform = 'scaleX(' + clamp(y / max, 0, 1).toFixed(4) + ')'; }
      const stage = $('#hero [data-part="hero-stage"]');
      if (stage && !reduced() && y < 1400) stage.style.setProperty('--sy', String(Math.round(y)));
    });
  }

  /* hash deep link: #product=<id> */
  function handleHash() {
    const m = /^#product=([^&]+)/.exec(location.hash || '');
    if (!m) return;
    let id = m[1]; try { id = decodeURIComponent(id); } catch (e) { /* keep raw */ }
    setTimeout(() => openProduct(id), 250);
  }

  /* ================================================================== */
  /* live (Store events) + App bus                                        */
  /* ================================================================== */
  function productSigs() {
    const o = {};
    S.getProducts({ includeInactive: true }).forEach(p => { o[p.id] = safe(() => JSON.stringify([p.name, p.tagline, p.variants, p.badges, p.bottle, p.image ? str(p.image).length : 0, p.active, p.rating, p.reviewsCount]), 'sig') || ''; });
    return o;
  }
  let prevSigs = {};
  function subscribe() {
    S.on('products', d => {
      const sigs = productSigs();
      const changed = d && d.remote ? Object.keys(sigs).filter(id => prevSigs[id] != null && prevSigs[id] !== sigs[id]) : null;
      prevSigs = sigs;
      safe(refreshCategories, 'cats');
      safe(() => updateCatalog({ animate: false, flash: changed }), 'catalog');
      safe(refreshHero, 'hero');
      if (isOpenL('c-pm')) safe(() => renderPM(false), 'pm');
      if (isOpenL('c-cart')) safe(() => renderCart(), 'cart');
      if (isOpenL('c-wish')) safe(renderWish, 'wish');
      if (isOpenL('c-search')) safe(updateSearch, 'search');
      safe(updateBubbles, 'bubbles');
      safe(() => checkMilestones(cartTotals(S.cart.get())), 'ms');
    });
    S.on('settings', () => {
      safe(renderAnnouncement, 'ann');
      safe(() => { const lg = $('#site-header .c-logo'); if (lg) { lg.innerHTML = B.logo({ variant: 'compact' }); lg.setAttribute('aria-label', storeName() + ' — الرئيسية'); fitLogos(lg); } }, 'logo');
      safe(refreshHeroSettings, 'hero');
      safe(renderTrust, 'trust');
      safe(() => updateCatalog({ animate: false }), 'catalog');
      safe(renderFooter, 'footer');
      safe(renderWaFloat, 'wa');
      if (isOpenL('c-pm')) safe(() => renderPM(false), 'pm');
      if (isOpenL('c-cart')) safe(() => renderCart(), 'cart');
      if (isOpenL('c-wish')) safe(renderWish, 'wish');
      safe(() => checkMilestones(cartTotals(S.cart.get())), 'ms');
    });
    S.on('cart', () => {
      if (placing) return;
      safe(updateBubbles, 'bubbles');
      if (isOpenL('c-cart')) safe(() => renderCart(), 'cart');
      safe(() => checkMilestones(cartTotals(S.cart.get())), 'ms');
    });
    S.on('wishlist', () => {
      safe(updateBubbles, 'bubbles');
      safe(syncHearts, 'hearts');
      if (isOpenL('c-wish')) safe(renderWish, 'wish');
    });
    S.on('orders', () => { safe(onOrdersChanged, 'orders'); });
  }
  function bindBus() {
    App.on('product:open', d => { if (d && d.id) openProduct(d.id, { size: d.size }); });
    App.on('cart:open', d => { closeMine('c-cart'); openCart(d || {}); });
    App.on('catalog:filter', d => applyCatalogFilter(d));
  }
  function bindDom() {
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('mouseover', onMouseOver);
    document.addEventListener('focusout', onBlur);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('hashchange', handleHash);
  }

  /* ================================================================== */
  /* boot                                                                 */
  /* ================================================================== */
  // bus + store subscriptions first, synchronously (features.js loads right after this file)
  safe(subscribe, 'subscribe');
  safe(bindBus, 'bus');
  safe(bindDom, 'dom');
  function boot() {
    prevSigs = safe(productSigs, 'sigs') || {};
    safe(renderAnnouncement, 'announcement');
    safe(renderHeader, 'header');
    safe(renderHero, 'hero');
    safe(renderTrust, 'trust');
    safe(renderCategories, 'categories');
    safe(renderCatalogShell, 'catalog-shell');
    safe(() => updateCatalog({ animate: false }), 'catalog');
    safe(renderFooter, 'footer');
    safe(renderWaFloat, 'wa');
    safe(initMyOrders, 'myorders');
    safe(() => { state.reached = null; checkMilestones(cartTotals(S.cart.get())); }, 'ms');
    safe(() => { $$('#categories .c-head, #catalog .c-head').forEach(h => h.classList.add('reveal')); B.reveal(); }, 'reveal');
    safe(onScroll, 'scroll');
    safe(handleHash, 'hash');
  }
  // mounts sit above the <script> tags, so render now when they exist (no flash); else wait for the DOM
  if (document.getElementById('site-footer') || document.readyState !== 'loading') boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();

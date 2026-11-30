/* =====================================================================
   العربية للعطور — customer features
   Owner: customer-features → assets/js/features.js + assets/css/features.css
   Mounts : #finder #builder #recent #testimonials #story  (+ its own modals)
   App bus: handles finder:open · builder:open {mode:'discovery'|'giftbox', productId?}
            emits   product:open {id} · cart:open · catalog:filter {family}
   Every dynamic string that reaches innerHTML goes through esc() (Store.escape).
   ===================================================================== */
(function () {
  'use strict';
  if (!window.Store || !window.Brand || !window.App) return;

  const S = window.Store, B = window.Brand, A = window.App;

  /* ------------------------------------------------------------------ */
  /* helpers                                                              */
  /* ------------------------------------------------------------------ */
  const esc = S.escape;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const rm = () => B.reducedMotion();
  const num = n => S.fmtNum(n);
  const money = n => S.fmt(n);
  const ic = (name, size) => B.icon(name, { size: size || 20 });
  const gem = (size, sparkle) => B.gem({ size: size || 16, sparkle: !!sparkle });
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const nf1 = new Intl.NumberFormat('ar-EG', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmt1 = n => nf1.format(Number(n) || 0);
  const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
  const cssEsc = s => (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&');
  let seq = 0;
  const uid = p => 'f' + (p || '') + (++seq) + Math.floor(Math.random() * 1e4).toString(36);

  function safeHex(h, fb) { h = String(h == null ? '' : h).trim(); return HEX.test(h) ? h : (fb || '#0a6b3c'); }
  function luminance(hex) {
    let h = safeHex(hex).slice(1);
    if (h.length === 3) h = h.replace(/./g, c => c + c);
    const n = parseInt(h, 16);
    const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255);
  }
  /** Arabic counted nouns: 1 / 2 / 3-10 / 11+ */
  function plural(n, one, two, few, many) {
    n = Math.round(Number(n) || 0);
    if (n === 1) return one;
    if (n === 2) return two;
    return num(n) + ' ' + (n >= 3 && n <= 10 ? few : many);
  }
  function focusEl(el) { if (!el) return; try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { /* noop */ } } }
  function restart(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function eyebrow(text) { return '<span class="eyebrow f-eyebrow">' + gem(14) + '<span>' + esc(text) + '</span></span>'; }
  const ORN = '<span class="f-orn" aria-hidden="true"><i></i></span>';
  function art(p, cls, label) {
    return '<span class="f-art' + (cls ? ' ' + cls : '') + (S.inStock(p) ? '' : ' f-is-out') + '" aria-hidden="true">' + B.bottle(p, { label: !!label }) + '</span>';
  }
  function dot(color) { return '<i class="f-dot" style="--c:' + safeHex(color, '#c9a13b') + '"></i>'; }
  /** keep keyboard focus on "the same" control across a re-render */
  const FOCUS_KEYS = ['data-pick', 'data-open', 'data-family', 'data-toggle', 'data-size', 'data-filter', 'data-occ', 'data-color', 'data-go', 'data-gostep', 'data-act', 'data-fam', 'data-remove', 'data-page', 'data-sugg', 'data-swatch', 'data-open-builder'];
  function keepFocus(container, fn) {
    const a = document.activeElement;
    let key = null;
    if (a && container && a !== container && container.contains(a)) {
      for (let i = 0; i < FOCUS_KEYS.length && !key; i++) {
        const at = FOCUS_KEYS[i];
        // tag name too: a decorative element may share the attribute with the real control
        if (a.hasAttribute(at)) key = a.tagName.toLowerCase() + '[' + at + '="' + cssEsc(a.getAttribute(at)) + '"]';
      }
      if (key) ['data-id', 'data-pid'].forEach(at => { if (a.hasAttribute(at)) key += '[' + at + '="' + cssEsc(a.getAttribute(at)) + '"]'; });
      if (!key && a.id) key = '#' + cssEsc(a.id);
    }
    fn();
    if (key && !container.contains(document.activeElement)) focusEl(container.querySelector(key));
  }

  /* ------------------------------------------------------------------ */
  /* data                                                                 */
  /* ------------------------------------------------------------------ */
  const settings = () => S.getSettings();
  const actives = () => S.getProducts();
  const famById = id => S.FAMILIES.find(f => f.id === id) || null;
  const sampleOf = p => S.sampleVariant(p);
  const sampleOk = p => { const v = p ? sampleOf(p) : null; return !!(v && v.stock > 0); };
  const fullStock = p => S.fullVariants(p).filter(v => v.stock > 0);
  const liveProduct = id => { const p = id ? S.getProduct(id) : null; return p && p.active !== false ? p : null; };
  const bySold = (a, b) => (b.sold || 0) - (a.sold || 0);
  function notesOf(p) { const n = p.notes || {}; return [].concat(n.top || [], n.heart || [], n.base || []); }
  function topNotes(list, max) {
    const freq = new Map();
    list.forEach(p => notesOf(p).forEach(note => {
      const k = String(note == null ? '' : note).trim();
      if (k) freq.set(k, (freq.get(k) || 0) + 1);
    }));
    return Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, max).map(e => e[0]);
  }
  function ratingStats(list) {
    let count = 0, sum = 0;
    list.forEach(p => { const c = Number(p.reviewsCount) || 0; if (c > 0) { count += c; sum += (Number(p.rating) || 0) * c; } });
    return { count, avg: count ? sum / count : 0 };
  }
  function defaultSize(p) {
    const v = (p.variants || [])[S.defaultVariantIndex(p)];
    if (v && !v.isSample && v.stock > 0) return v.size;
    const f = fullStock(p);
    return f.length ? f[0].size : null;
  }
  function discoCfg() {
    const d = settings().discoverySet || {};
    return { enabled: !!d.enabled, count: clamp(Math.round(Number(d.count) || 3), 1, 8), price: Math.max(0, Number(d.price) || 0) };
  }
  function giftCfg() {
    const g = settings().giftBox || {};
    const seen = {};
    let colors = (Array.isArray(g.colors) ? g.colors : [])
      .filter(c => c && String(c.name == null ? '' : c.name).trim())
      .map((c, i) => ({ id: String(c.id || ('c' + i)), name: String(c.name).trim(), hex: safeHex(c.hex, '#0a6b3c') }))
      .filter(c => (seen[c.id] ? false : (seen[c.id] = true)));
    if (!colors.length) colors = [{ id: 'emerald', name: 'زمردي', hex: '#0a6b3c' }];
    let occasions = Array.from(new Set((Array.isArray(g.occasions) ? g.occasions : []).map(o => String(o == null ? '' : o).trim()).filter(Boolean)));
    if (!occasions.length) occasions = ['من غير مناسبة'];
    return { enabled: !!g.enabled, price: Math.max(0, Number(g.price) || 0), colors, occasions };
  }
  const waHref = text => S.waLink(settings().whatsapp, text);

  /* ------------------------------------------------------------------ */
  /* cart / motion helpers                                                */
  /* ------------------------------------------------------------------ */
  function cartButton() {
    const b = document.querySelector('[data-cart-button]');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return (r.width && r.height) ? b : null;
  }
  function flyToCart(fromEl) {
    const to = cartButton();
    if (!fromEl || !to) return;
    try { B.flyTo(fromEl, to); } catch (e) { /* decorative only */ }
  }
  /** fly a small flat token (e.g. a gift icon) from a screen point into the cart.
   *  Brand.flyTo rewrites the clone's inline style, so the colour lives on an inner tile. */
  function flyToken(x, y, html, color) {
    const to = cartButton();
    if (!to || rm()) return;
    const t = document.createElement('span');
    t.className = 'f-fly';
    t.innerHTML = '<span class="f-fly-in" style="--box:' + safeHex(color, '#0a6b3c') + '">' + html + '</span>';
    t.style.cssText = 'left:' + (x - 28) + 'px;top:' + (y - 28) + 'px';
    document.body.appendChild(t);
    try { B.flyTo(t, to); } catch (e) { /* noop */ }
    t.remove();
  }
  function cartToast(msg) {
    B.toast(msg, { type: 'success', duration: 3800, action: { label: 'افتح السلة', onClick: () => A.emit('cart:open') } });
  }
  /** 2D ghost flight between two on-screen elements (bottle → tray slot) */
  function flight(fromEl, toEl, done) {
    const finish = () => { if (done) done(); };
    if (!fromEl || !toEl || rm() || !fromEl.animate) { finish(); return; }
    const a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
    if (!a.width || !b.width) { finish(); return; }
    const g = fromEl.cloneNode(true);
    g.style.cssText = 'position:fixed;z-index:400;pointer-events:none;margin:0;left:' + a.left + 'px;top:' + a.top + 'px;width:' + a.width + 'px;height:' + a.height + 'px';
    document.body.appendChild(g);
    const s = Math.min(b.width / a.width, b.height / a.height);
    const dx = (b.left + b.width / 2) - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2);
    const anim = g.animate([
      { transform: 'translate(0,0) scale(1)' },
      { transform: 'translate(' + (dx * 0.55) + 'px,' + (dy * 0.55 - 70) + 'px) scale(' + ((1 + s) / 2) + ') rotate(-8deg)', offset: 0.55 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')' }
    ], { duration: 640, easing: 'cubic-bezier(.5,0,.3,1)' });
    let ended = false;
    const end = () => { if (ended) return; ended = true; g.remove(); finish(); };
    anim.onfinish = end;
    anim.oncancel = end;
    setTimeout(end, 1200);
  }

  /* ------------------------------------------------------------------ */
  /* layers (built on Brand.openLayer)                                    */
  /* ------------------------------------------------------------------ */
  function makeModal(cls, labelId, html) {
    const el = document.createElement('div');
    el.className = 'modal f-modal ' + cls;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', labelId);
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('inert', '');
    el.innerHTML = html;
    document.body.appendChild(el);
    el.addEventListener('click', e => { if (e.target.closest('[data-f-close]')) B.closeLayer(el); });
    return el;
  }
  function layerIsTop(el) {
    const z = Number(el.style.zIndex) || 0;
    return !$$('[aria-modal="true"]').some(o => o !== el && B.isOpen(o) && (Number(o.style.zIndex) || 0) > z);
  }
  /** open, or bring to the top if it is buried under another layer */
  function showLayer(el, onClose) {
    if (B.isOpen(el)) {
      if (layerIsTop(el)) return;
      B.closeLayer(el);
    }
    B.openLayer(el, { onClose });
  }
  function closeHead(labelId, title, sub, extraCls) {
    return '<div class="modal-head f-mhead">' +
      '<div class="f-mhead-t"><span class="f-mhead-gem">' + gem(26, true) + '</span><div class="f-mhead-txt">' +
      '<h2 class="f-mtitle" id="' + labelId + '">' + title + '</h2><p class="f-msub' + (extraCls ? ' ' + extraCls : '') + '">' + sub + '</p></div></div>' +
      '<button type="button" class="close-btn f-close" data-f-close aria-label="اقفل">' + ic('close', 22) + '</button></div>';
  }

  /* ------------------------------------------------------------------ */
  /* re-render scheduler — coalesces bursts of Store events into one frame */
  /* ------------------------------------------------------------------ */
  const RENDER = {};
  const dirty = new Set();
  let rafId = 0;
  function schedule() {
    for (let i = 0; i < arguments.length; i++) dirty.add(arguments[i]);
    if (!rafId) rafId = requestAnimationFrame(flush);
  }
  function flush() {
    rafId = 0;
    const keys = Array.from(dirty);
    dirty.clear();
    keys.forEach(k => { if (RENDER[k]) { try { RENDER[k](); } catch (e) { console.error(e); } } });
  }

  /* ------------------------------------------------------------------ */
  /* CSS-3D gift box (shared by the #builder card and the gift builder)  */
  /* ------------------------------------------------------------------ */
  function bowSVG() {
    const id = uid('bow');
    return '<svg viewBox="0 0 100 56" aria-hidden="true" focusable="false"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#7a5a14"/><stop offset=".3" stop-color="#f6e27a"/><stop offset=".55" stop-color="#c9a13b"/><stop offset=".75" stop-color="#fff4c2"/><stop offset="1" stop-color="#8a6516"/></linearGradient></defs>' +
      '<path d="M50 52 C36 36 8 2 3 22 C0 38 22 50 50 52 Z" fill="url(#' + id + ')" stroke="#5a400c" stroke-width="1.4"/>' +
      '<path d="M50 52 C64 36 92 2 97 22 C100 38 78 50 50 52 Z" fill="url(#' + id + ')" stroke="#5a400c" stroke-width="1.4"/>' +
      '<path d="M48 50 C38 38 22 20 13 24 M52 50 C62 38 78 20 87 24" fill="none" stroke="#5a400c" stroke-opacity=".45" stroke-width="1.2"/>' +
      '<ellipse cx="50" cy="50" rx="9" ry="6.5" fill="url(#' + id + ')" stroke="#5a400c" stroke-width="1.4"/></svg>';
  }
  const Box = {
    html(o) {
      o = o || {};
      const col = safeHex(o.color, '#0a6b3c');
      const faces = ['front', 'back', 'right', 'left', 'bottom', 'in-back', 'in-front', 'in-left', 'in-right', 'floor'].map(f =>
        '<div class="f-bx-face f-bx-' + f + '">' + (f === 'front' ? '<span class="f-bx-tag"' + (o.occasion ? '' : ' hidden') + '>' + esc(o.occasion || '') + '</span>' : '') + '</div>').join('');
      const lid = ['top', 'under', 'front', 'back', 'right', 'left'].map(f => '<div class="f-bx-face f-bxl-' + f + '"></div>').join('');
      return '<div class="f-bx-scene' + (o.mini ? ' f-bx--mini' : '') + (luminance(col) > 0.45 ? ' f-is-light' : '') + '" style="--box:' + col + '">' +
        '<div class="f-bx-shadow"></div>' +
        '<div class="f-bx-sway"><div class="f-bx" data-lid="' + (o.lid || 'closed') + '">' + faces +
        '<div class="f-bx-items">' + Box.itemsHTML(o.items || []) + '</div>' +
        '<div class="f-bx-lid">' + lid + '<div class="f-bx-bow">' + bowSVG() + '</div><div class="f-bx-bow f-bx-bow2">' + bowSVG() + '</div></div>' +
        '</div></div></div>';
    },
    itemsHTML(list) {
      return list.slice(0, 3).map((p, i) => '<span class="f-bx-item" style="--i:' + i + '" data-pid="' + esc(p.id) + '">' + B.bottle(p, { label: false }) + '</span>').join('');
    },
    setColor(scene, hex) {
      if (!scene) return;
      const col = safeHex(hex, '#0a6b3c');
      scene.style.setProperty('--box', col);
      scene.classList.toggle('f-is-light', luminance(col) > 0.45);
    },
    setLid(scene, state) { const b = scene && scene.querySelector('.f-bx'); if (b && b.getAttribute('data-lid') !== state) b.setAttribute('data-lid', state); },
    setTag(scene, text) {
      const t = scene && scene.querySelector('.f-bx-tag');
      if (!t) return;
      t.textContent = text || '';
      t.hidden = !text;
    },
    setItems(scene, list) {
      const box = scene && scene.querySelector('.f-bx-items');
      if (!box) return;
      const want = list.slice(0, 3).map(p => p.id).join('|');
      if (box.getAttribute('data-key') === want) return;
      const had = (box.getAttribute('data-key') || '').split('|');
      box.setAttribute('data-key', want);
      box.innerHTML = Box.itemsHTML(list);
      $$('.f-bx-item', box).forEach(it => { if (had.indexOf(it.getAttribute('data-pid')) < 0) it.classList.add('f-is-new'); });
    }
  };

  /* ================================================================== */
  /* FRAGRANCE-FINDER QUIZ (modal, finder:open)                          */
  /* ================================================================== */
  const OCC_META = {
    daily: { icon: 'sun', sub: 'للجامعة والمشاوير', reason: 'مناسب للاستخدام اليومي' },
    work: { icon: 'clock', sub: 'شيك ومريح للمكتب', reason: 'شيك ومريح للشغل' },
    evening: { icon: 'sparkle', sub: 'للسهر والعزومات', reason: 'معمول للسهرات' },
    wedding: { icon: 'star', sub: 'للأفراح والمناسبات الكبيرة', reason: 'يليق بالأفراح والمناسبات' },
    date: { icon: 'heart', sub: 'للخروجات والقعدات الحلوة', reason: 'مثالي للخروجات' }
  };
  // how well a category fits "who is it for" (0..1)
  const FIT = {
    'me-m': { men: 1, unisex: 0.9, oud: 0.85, oils: 0.75, gifts: 0.3, bakhoor: 0.25, women: 0.05 },
    'me-f': { women: 1, unisex: 0.9, oils: 0.85, oud: 0.55, gifts: 0.3, bakhoor: 0.25, men: 0.05 },
    'gift-m': { men: 1, oud: 0.95, gifts: 0.9, unisex: 0.85, oils: 0.7, bakhoor: 0.6, women: 0.05 },
    'gift-f': { women: 1, gifts: 0.9, unisex: 0.85, oils: 0.8, bakhoor: 0.6, oud: 0.5, men: 0.05 },
    any: { unisex: 1, oud: 0.9, oils: 0.9, men: 0.8, women: 0.8, gifts: 0.7, bakhoor: 0.5 }
  };
  // neighbouring scent families (partial credit)
  const NEAR = {
    oriental: { woody: 0.6, sweet: 0.6, floral: 0.3, musky: 0.3, fresh: 0.1 },
    woody: { oriental: 0.6, fresh: 0.35, musky: 0.35, sweet: 0.3, floral: 0.2 },
    floral: { musky: 0.6, fresh: 0.5, sweet: 0.45, oriental: 0.3, woody: 0.2 },
    fresh: { floral: 0.5, musky: 0.5, woody: 0.35, sweet: 0.15, oriental: 0.1 },
    sweet: { oriental: 0.6, floral: 0.45, musky: 0.4, woody: 0.3, fresh: 0.15 },
    musky: { floral: 0.6, fresh: 0.5, sweet: 0.4, woody: 0.35, oriental: 0.3 }
  };
  const WEIGHTS = { who: 0.26, families: 0.26, occasion: 0.16, intensity: 0.14, budget: 0.18 };
  const TARGET = { soft: 1.5, medium: 3, strong: 4.5 };
  const BUDGETS = { low: [0, 699.99], mid: [700, 1200], high: [1200.01, Infinity] };

  /** the default full-size variant (Store.defaultVariantIndex) — what the result card prices
   *  and what "ضيف للسلة" adds. null when nothing full-size is in stock (not recommendable). */
  function quizVariant(p) {
    const v = (p.variants || [])[S.defaultVariantIndex(p)];
    if (v && !v.isSample && v.stock > 0) return v;
    return fullStock(p)[0] || null;
  }
  const inBudget = (price, budget) => { const R = BUDGETS[budget]; return !!R && price >= R[0] && price <= R[1]; };
  /** a budget is a ceiling: cheaper than the range is still affordable, pricier is penalised */
  function budgetFit(price, budget) {
    const R = BUDGETS[budget];
    if (!R || inBudget(price, budget)) return 1;
    if (price < R[0]) return 0.9;
    if (budget === 'low') return price <= 850 ? 0.55 : 0.15;
    return price <= 1450 ? 0.45 : 0.2;
  }
  function meterSVG(level) {
    const arcs = [8, 15, 22].map((r, i) => {
      const x = (8 + r * 0.766).toFixed(1), y1 = (16 - r * 0.643).toFixed(1), y2 = (16 + r * 0.643).toFixed(1);
      return '<path d="M' + x + ' ' + y1 + ' A' + r + ' ' + r + ' 0 0 1 ' + x + ' ' + y2 + '"' + (i < level ? ' class="f-on"' : '') + '/>';
    }).join('');
    return '<svg class="f-meter" viewBox="0 0 34 32" aria-hidden="true" focusable="false"><circle cx="8" cy="16" r="3.2" class="f-on"/>' + arcs + '</svg>';
  }

  const Quiz = (function () {
    let el = null, step = 0, view = 'steps', dir = 0, lastPointer = 0, autoT = 0, results = [];
    const ans = { who: null, occasion: null, families: [], intensity: null, budget: null };

    const STEPS = [
      {
        key: 'who', short: 'لمين؟', title: 'العطر ده لمين؟', hint: 'عشان نرشحلك اللي يليق بيه', type: 'single',
        options: () => [
          { v: 'me-m', label: 'ليا راجل', sub: 'عطر يعبّر عنك', icon: 'man' },
          { v: 'me-f', label: 'ليا ست', sub: 'عطر يعبّر عنكِ', icon: 'woman' },
          { v: 'gift-m', label: 'هدية لراجل', sub: 'ونجهزهالك في علبة', icon: 'gift' },
          { v: 'gift-f', label: 'هدية لست', sub: 'ونجهزهالك في علبة', icon: 'gift' },
          { v: 'any', label: 'مش فارقة', sub: 'وريني الأنسب وخلاص', icon: 'sparkle' }
        ]
      },
      {
        key: 'occasion', short: 'إمتى؟', title: 'هتحطه إمتى أكتر؟', hint: 'اختار المناسبة اللي هتلبسه فيها أكتر', type: 'single',
        options: () => S.OCCASIONS.map(o => ({ v: o.id, label: o.name, sub: (OCC_META[o.id] || {}).sub || '', icon: (OCC_META[o.id] || {}).icon || 'sparkle' }))
          .concat([{ v: 'any', label: 'في كل وقت', sub: 'عايزه ينفع مع أي مشوار', icon: 'compass' }])
      },
      {
        key: 'families', short: 'أنهي ريحة؟', title: 'بتحب أنهي ريحة؟', hint: 'اختار واحدة أو أكتر', type: 'multi',
        options: () => S.FAMILIES.map(f => ({ v: f.id, label: f.name, sub: f.desc, color: f.color }))
          .concat([{ v: 'surprise', label: 'مش عارف — فاجئني', sub: 'هنختارلك من كل العائلات', icon: 'sparkle', exclusive: true }])
      },
      {
        key: 'intensity', short: 'فوّاح؟', title: 'عايز ريحته تكون؟', hint: 'قد إيه الناس تحس بيه حواليك', type: 'single',
        options: () => [
          { v: 'soft', label: 'هادية', sub: 'قريبة منك، محدش يحسها غير اللي جنبك', meter: 1 },
          { v: 'medium', label: 'متوسطة', sub: 'تتحس من غير ما تزعج حد', meter: 2 },
          { v: 'strong', label: 'فوّاحة', sub: 'ريحتك توصل قبلك', meter: 3 }
        ]
      },
      {
        key: 'budget', short: 'الميزانية', title: 'ميزانيتك في حدود كام؟', hint: 'للإزازة الكاملة', type: 'single',
        options: () => {
          const pool = actives().filter(p => fullStock(p).length);
          const count = b => pool.filter(p => { const v = quizVariant(p); return v && inBudget(v.price, b); }).length;
          const sub = b => { const n = count(b); return n ? plural(n, 'عطر واحد', 'عطرين', 'عطور', 'عطر') + ' في الحدود دي' : 'هنرشحلك الأقرب'; };
          return [
            { v: 'low', label: 'أقل من ' + money(700), sub: sub('low'), icon: 'cash' },
            { v: 'mid', label: 'من ' + num(700) + ' لـ ' + money(1200), sub: sub('mid'), icon: 'cash' },
            { v: 'high', label: 'فوق ' + money(1200), sub: sub('high'), icon: 'star' },
            { v: 'any', label: 'مش فارقة', sub: 'المهم الريحة', icon: 'heart' }
          ];
        }
      }
    ];
    const steps = () => STEPS;

    function isValid(i) {
      const s = STEPS[i], v = ans[s.key];
      return s.type === 'multi' ? Array.isArray(v) && v.length > 0 : !!v;
    }
    function firstOpen() { for (let i = 0; i < STEPS.length; i++) if (!isValid(i)) return i; return STEPS.length - 1; }

    /* ---------- scoring ---------- */
    function scoreOf(p) {
      const v = quizVariant(p);
      if (!v) return null;
      const fams = (ans.families || []).filter(f => f !== 'surprise');
      const fit = FIT[ans.who] || FIT.any;
      const parts = {
        who: fit[p.category] != null ? fit[p.category] : 0.6,
        families: !fams.length ? 0.75 : fams.indexOf(p.family) >= 0 ? 1 : Math.max.apply(null, fams.map(f => (NEAR[f] || {})[p.family] || 0)),
        occasion: (!ans.occasion || ans.occasion === 'any') ? 0.8 : (p.occasions || []).indexOf(ans.occasion) >= 0 ? 1 : 0.35,
        intensity: TARGET[ans.intensity] != null ? clamp(1 - Math.abs((Number(p.sillage) || 3) - TARGET[ans.intensity]) / 3.5, 0, 1) : 0.8,
        budget: budgetFit(v.price, ans.budget)
      };
      let s = 0;
      Object.keys(WEIGHTS).forEach(k => { s += WEIGHTS[k] * parts[k]; });
      return { p, v, parts, score: s, pct: clamp(Math.round(s * 100), 1, 100) };
    }
    function compute() {
      return actives().map(scoreOf).filter(Boolean)
        .sort((a, b) => (b.score - a.score) || ((b.p.rating || 0) - (a.p.rating || 0)) || bySold(a.p, b.p))
        .slice(0, 3);
    }
    function reasons(r) {
      const p = r.p, out = [];
      const fam = famById(p.family);
      const fams = (ans.families || []).filter(f => f !== 'surprise');
      if (fam && fams.indexOf(p.family) >= 0) out.push('من عيلة «' + fam.name + '» اللي بتحبها');
      else if (fam && fams.length && r.parts.families >= 0.5) out.push('ريحته «' + fam.name + '» وقريبة من ذوقك');
      if (ans.occasion && ans.occasion !== 'any' && (p.occasions || []).indexOf(ans.occasion) >= 0) {
        const o = S.OCCASIONS.find(x => x.id === ans.occasion);
        out.push((OCC_META[ans.occasion] || {}).reason || ('مناسب لـ' + (o ? o.name : '')));
      }
      const sil = Number(p.sillage) || 0;
      if (ans.intensity === 'strong' && sil >= 4) out.push('فوّاح وريحته بتوصل قبلك');
      else if (ans.intensity === 'soft' && sil <= 2) out.push('ريحته هادية وقريبة منك');
      else if (ans.intensity === 'medium' && sil === 3) out.push('فوحانه معتدل ومريح');
      if (inBudget(r.v.price, ans.budget)) out.push('في حدود ميزانيتك: ' + r.v.size + ' بـ ' + money(r.v.price));
      if ((Number(p.longevity) || 0) >= 4) out.push('ثباته عالي (' + num(p.longevity) + ' من ٥)');
      if (/^gift/.test(ans.who || '') && (p.badges || []).indexOf('gift') >= 0) out.push('اختيار مثالي للهدايا');
      const praised = (p.praised || []).map(x => String(x == null ? '' : x).trim()).filter(Boolean);
      if (praised.length) out.push('العملاء بيمدحوه في ' + praised.slice(0, 2).join(' و'));
      if (p.reviewsCount > 0) out.push('تقييمه ' + fmt1(p.rating) + ' من ' + plural(p.reviewsCount, 'تقييم واحد', 'تقييمين', 'تقييمات', 'تقييم'));
      return out.slice(0, 3);
    }

    /* ---------- markup ---------- */
    function build() {
      el = makeModal('f-quiz', 'f-quiz-title',
        closeHead('f-quiz-title', 'اكتشف عطرك', plural(STEPS.length, 'سؤال واحد', 'سؤالين', 'أسئلة', 'سؤال') + ' بسيطة ونرشحلك الأنسب') +
        '<div class="f-q-progress"></div>' +
        '<div class="f-mbody f-q-body"></div>' +
        '<div class="f-mfoot f-q-foot"></div>');
      el.addEventListener('click', onClick);
      el.addEventListener('change', onChange);
      el.addEventListener('pointerdown', e => { if (e.target.closest('.f-opts')) lastPointer = Date.now(); });
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.target.matches && e.target.matches('.f-opt-in')) { e.preventDefault(); next(); }
      });
    }
    function progressHTML() {
      return '<div class="f-q-track" role="progressbar" aria-valuemin="1" aria-valuemax="' + STEPS.length + '"><span class="f-q-fill"></span></div>' +
        '<ol class="f-q-marks">' + STEPS.map((s, i) =>
          '<li class="f-q-mark"><button type="button" class="f-q-dot" data-go="' + i + '" aria-label="السؤال ' + num(i + 1) + ': ' + esc(s.short) + '"></button>' +
          '<span class="f-q-mlabel" aria-hidden="true">' + esc(s.short) + '</span></li>').join('') + '</ol>';
    }
    function syncProgress() {
      const wrap = $('.f-q-progress', el);
      if (!wrap.firstChild) wrap.innerHTML = progressHTML();
      const n = STEPS.length, done = view === 'results';
      const pct = done ? 100 : (n > 1 ? step / (n - 1) * 100 : 100);
      $('.f-q-fill', wrap).style.width = pct + '%';
      const track = $('.f-q-track', wrap);
      track.setAttribute('aria-valuenow', String(done ? n : step + 1));
      track.setAttribute('aria-valuetext', done ? 'خلصت الأسئلة — دي النتيجة' : 'سؤال ' + num(step + 1) + ' من ' + num(n));
      const reach = firstOpen();
      $$('.f-q-mark', wrap).forEach((li, i) => {
        const isDone = done || (i < step && isValid(i)) || (i !== step && isValid(i));
        const isCur = !done && i === step;
        li.classList.toggle('f-is-cur', isCur);
        const btn = $('.f-q-dot', li);
        const want = isDone && !isCur ? 'gem' : 'ring';
        if (btn.getAttribute('data-k') !== want) {
          btn.setAttribute('data-k', want);
          btn.innerHTML = want === 'gem' ? gem(22) : '<span class="f-q-ring"></span>';
        }
        li.classList.toggle('f-is-done', want === 'gem');
        btn.disabled = !(done || i <= reach || isValid(i));
        if (isCur) btn.setAttribute('aria-current', 'step'); else btn.removeAttribute('aria-current');
      });
    }
    function optVisual(o) {
      if (o.color) return '<span class="f-opt-swatch" style="--c:' + safeHex(o.color) + '"></span>';
      if (o.meter) return '<span class="f-opt-ic f-opt-ic--meter">' + meterSVG(o.meter) + '</span>';
      return '<span class="f-opt-ic">' + ic(o.icon || 'sparkle', 22) + '</span>';
    }
    function stepHTML() {
      const s = STEPS[step], opts = s.options(), multi = s.type === 'multi';
      const val = ans[s.key];
      const isOn = v => multi ? (val || []).indexOf(v) >= 0 : val === v;
      const anim = dir > 0 ? ' f-is-fwd' : dir < 0 ? ' f-is-back' : '';
      return '<form class="f-q-step' + anim + '" data-key="' + s.key + '" novalidate onsubmit="return false">' +
        '<fieldset class="f-q-fs"><legend class="f-q-legend"><span class="f-q-num">سؤال ' + num(step + 1) + ' من ' + num(STEPS.length) + '</span>' +
        '<span class="f-q-title">' + esc(s.title) + '</span></legend>' +
        (s.hint ? '<p class="f-q-hint">' + esc(s.hint) + '</p>' : '') +
        '<div class="f-opts f-opts--' + s.key + '">' + opts.map((o, k) =>
          '<label class="f-opt" style="--i:' + k + '"><input class="f-opt-in" type="' + (multi ? 'checkbox' : 'radio') + '" name="f-q-' + s.key + '" value="' + esc(o.v) + '"' +
          (isOn(o.v) ? ' checked' : '') + (o.exclusive ? ' data-exclusive="1"' : '') + '>' +
          '<span class="f-opt-card">' + optVisual(o) + '<span class="f-opt-txt"><b>' + esc(o.label) + '</b>' + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + '</span>' +
          '<span class="f-opt-tick" aria-hidden="true">' + ic('check', 15) + '</span></span></label>').join('') + '</div>' +
        '<p class="f-q-err" aria-live="polite"></p></fieldset></form>';
    }
    function footHTML() {
      if (view === 'results') {
        return '<button type="button" class="btn btn-ghost f-q-edit" data-act="edit">' + ic('edit', 18) + 'عدّل إجاباتك</button>' +
          '<button type="button" class="btn btn-outline f-q-restart" data-act="restart">' + ic('exchange', 18) + 'ابدأ من الأول</button>';
      }
      const last = step === STEPS.length - 1;
      return '<button type="button" class="btn btn-ghost f-q-back" data-act="back"' + (step === 0 ? ' disabled' : '') + '>' + ic('arrow-right', 18) + 'السابق</button>' +
        '<span class="f-q-status" aria-hidden="true">' + num(step + 1) + ' / ' + num(STEPS.length) + '</span>' +
        '<button type="button" class="btn btn-gold f-q-next" data-act="next"' + (isValid(step) ? '' : ' aria-disabled="true"') + '>' + (last ? 'وريني النتيجة' : 'التالي') + ic('arrow-left', 18) + '</button>';
    }
    function ringHTML(pct) {
      const r = 30, c = 2 * Math.PI * r, id = uid('rg');
      return '<span class="f-ring" aria-hidden="true"><svg viewBox="0 0 72 72" focusable="false"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="#fff4c2"/><stop offset=".55" stop-color="#c9a13b"/><stop offset="1" stop-color="#1fd17a"/></linearGradient></defs>' +
        '<circle cx="36" cy="36" r="' + r + '" class="f-ring-bg"/>' +
        '<circle cx="36" cy="36" r="' + r + '" class="f-ring-fg" stroke="url(#' + id + ')" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + c.toFixed(2) + '" data-c="' + c.toFixed(2) + '" data-pct="' + pct + '" transform="rotate(-90 36 36)"/></svg>' +
        '<span class="f-ring-val"><b data-pct="' + pct + '">' + num(pct) + '٪</b><small>تطابق</small></span></span>';
    }
    function answerChips() {
      const out = [];
      STEPS.forEach(s => {
        const opts = s.options(), v = ans[s.key];
        const labels = (s.type === 'multi' ? (v || []) : [v]).map(x => { const o = opts.find(op => op.v === x); return o ? o.label : ''; }).filter(Boolean);
        if (labels.length) out.push('<li>' + esc(labels.join('، ')) + '</li>');
      });
      return out.join('');
    }
    function resultCard(r, i) {
      const p = r.p, v = r.v, f = famById(p.family), why = reasons(r), d = discoCfg();
      const sample = d.enabled && sampleOk(p);
      const rankTxt = i === 0 ? 'أنسب اختيار' : i === 1 ? 'الترشيح التاني' : 'الترشيح التالت';
      return '<li class="f-rc' + (i === 0 ? ' f-is-top' : '') + '" style="--i:' + i + '" data-id="' + esc(p.id) + '">' +
        '<span class="f-rc-rank">' + (i === 0 ? gem(14) : '') + rankTxt + '</span>' +
        '<div class="f-rc-visual">' + art(p, 'f-art-rc', true) + ringHTML(r.pct) + '</div>' +
        '<div class="f-rc-body">' +
        '<h4 class="f-rc-name">' + esc(p.name) + '</h4>' +
        (p.tagline ? '<p class="f-rc-tag">' + esc(p.tagline) + '</p>' : '') +
        '<div class="f-rc-meta">' + (p.reviewsCount > 0 ? B.stars(p.rating, { count: p.reviewsCount }) : '') +
        (f ? '<span class="f-fam-chip">' + dot(f.color) + esc(f.name) + '</span>' : '') + '</div>' +
        '<div class="f-rc-price"><span class="f-rc-size">' + esc(v.size) + '</span>' + B.priceHTML(v) +
        (S.isLowStock(v) ? '<span class="f-low">فاضل ' + num(v.stock) + ' بس</span>' : '') + '</div></div>' +
        (why.length ? '<div class="f-rc-why"><p class="f-rc-why-t">ليه اخترناه؟</p><ul>' + why.map(w => '<li>' + ic('check', 15) + '<span>' + esc(w) + '</span></li>').join('') + '</ul></div>' : '') +
        '<div class="f-rc-actions">' +
        '<button type="button" class="btn btn-gold f-rc-add" data-act="add" data-id="' + esc(p.id) + '">' + ic('bag', 18) + 'ضيف للسلة</button>' +
        '<button type="button" class="btn btn-outline f-rc-more" data-act="details" data-id="' + esc(p.id) + '">شوف التفاصيل</button>' +
        (sample ? '<button type="button" class="btn btn-ghost f-rc-sample" data-act="sample" data-id="' + esc(p.id) + '">' + ic('drop', 18) + 'ضيف عينته للطقم</button>' : '') +
        '</div></li>';
    }
    function resultsHTML() {
      const giftMode = /^gift/.test(ans.who || '');
      if (!results.length) {
        return '<div class="empty f-res-empty">' + ic('search', 48) + '<h3 class="f-res-title" tabindex="-1">مفيش عطور متاحة دلوقتي تناسب إجاباتك</h3>' +
          '<p>كلّمنا على الواتساب ونرشحلك بنفسنا</p><a class="btn btn-wa" href="' + esc(waHref('أهلًا، محتاج ترشيح عطر')) + '" target="_blank" rel="noopener">' + ic('whatsapp') + 'اسألنا على الواتساب</a></div>';
      }
      const g = giftCfg();
      const boxable = giftMode && g.enabled ? results.map(r => r.p).find(p => p.category !== 'gifts' && fullStock(p).length) : null;
      const title = giftMode ? (ans.who === 'gift-m' ? 'دي أنسب هدايا ليه' : 'دي أنسب هدايا ليها') : 'دي أنسب عطور ليك';
      return '<div class="f-res">' +
        '<header class="f-res-head">' + eyebrow(giftMode ? 'ترشيحات الهدية' : 'نتيجتك') +
        '<h3 class="f-res-title" tabindex="-1">' + title + '</h3>' +
        '<ul class="f-res-ans" aria-label="إجاباتك">' + answerChips() + '</ul></header>' +
        '<ol class="f-res-list">' + results.map(resultCard).join('') + '</ol>' +
        (boxable ? '<div class="f-res-gift"><span class="f-res-gift-ic">' + ic('gift', 26) + '</span><div class="f-res-gift-t"><b>خلّيها هدية كاملة</b>' +
          '<p>حط «' + esc(boxable.name) + '» في علبة فخمة بكارت مكتوب ' + (ans.who === 'gift-f' ? 'باسمها' : 'باسمه') + ' — العلبة بـ ' + esc(money(g.price)) + '</p></div>' +
          '<button type="button" class="btn btn-gold" data-act="giftbox" data-id="' + esc(boxable.id) + '">' + ic('gift', 18) + 'كوّن علبة الهدية</button></div>' : '') +
        '</div>';
    }
    function animateResults() {
      const body = $('.f-q-body', el);
      $$('.f-ring-fg', body).forEach(c => {
        const C = Number(c.getAttribute('data-c')), pct = Number(c.getAttribute('data-pct'));
        requestAnimationFrame(() => requestAnimationFrame(() => { c.style.strokeDashoffset = String(C * (1 - pct / 100)); }));
      });
      $$('.f-ring-val b', body).forEach(b => {
        const pct = Number(b.getAttribute('data-pct'));
        B.countUp(b, pct, { duration: 1300, format: n => num(n) + '٪' });
      });
    }

    /* ---------- render ---------- */
    function render(opts) {
      if (!el) return;
      opts = opts || {};
      syncProgress();
      const body = $('.f-q-body', el);
      if (view === 'results') {
        body.innerHTML = resultsHTML();
        body.scrollTop = 0;
        if (opts.animate) animateResults();
        else {
          $$('.f-ring-fg', body).forEach(c => { c.style.transition = 'none'; c.style.strokeDashoffset = String(Number(c.getAttribute('data-c')) * (1 - Number(c.getAttribute('data-pct')) / 100)); });
        }
      } else {
        body.innerHTML = stepHTML();
        body.scrollTop = 0;
      }
      $('.f-q-foot', el).innerHTML = footHTML();
      el.classList.toggle('f-is-results', view === 'results');
      if (opts.focus) {
        if (view === 'results') focusEl($('.f-res-title', body));
        else focusEl($('.f-opt-in:checked', body) || $('.f-opt-in', body));
      }
    }
    function syncFoot() {
      const nx = $('.f-q-next', el);
      if (!nx) return;
      if (isValid(step)) nx.removeAttribute('aria-disabled'); else nx.setAttribute('aria-disabled', 'true');
      syncProgress();
    }
    function clearAuto() { clearTimeout(autoT); autoT = 0; }

    /* ---------- navigation ---------- */
    function go(i, focus) {
      clearAuto();
      i = clamp(i, 0, STEPS.length - 1);
      dir = view === 'results' ? -1 : (i > step ? 1 : i < step ? -1 : 0);
      view = 'steps';
      step = i;
      render({ focus: focus !== false });
    }
    function next() {
      clearAuto();
      if (view !== 'steps') return;
      if (!isValid(step)) {
        const err = $('.f-q-err', el);
        if (err) err.textContent = STEPS[step].type === 'multi' ? 'اختار ريحة واحدة على الأقل' : 'اختار إجابة الأول';
        restart($('.f-opts', el), 'f-is-shake');
        return;
      }
      if (step < STEPS.length - 1) { dir = 1; step++; render({ focus: true }); return; }
      results = compute();
      view = 'results';
      dir = 1;
      render({ animate: true, focus: true });
      if (results.length && !rm()) {
        setTimeout(() => {
          const top = el && $('.f-rc.f-is-top .f-ring', el);
          if (!top || !B.isOpen(el)) return;
          const r = top.getBoundingClientRect();
          B.confetti({ x: r.left + r.width / 2, y: r.top + r.height / 2, count: 70 });
        }, 650);
      }
    }
    function back() {
      clearAuto();
      if (view === 'results') { go(STEPS.length - 1); return; }
      if (step > 0) { dir = -1; step--; render({ focus: true }); }
    }
    function resetAnswers() {
      ans.who = null; ans.occasion = null; ans.families = []; ans.intensity = null; ans.budget = null;
      results = [];
    }

    /* ---------- events ---------- */
    function onChange(e) {
      const inp = e.target;
      if (!inp.classList || !inp.classList.contains('f-opt-in')) return;
      const s = STEPS[step];
      if (s.type === 'multi') {
        const boxes = $$('.f-opt-in', el);
        if (inp.checked && inp.hasAttribute('data-exclusive')) boxes.forEach(b => { if (b !== inp) b.checked = false; });
        else if (inp.checked) boxes.forEach(b => { if (b.hasAttribute('data-exclusive')) b.checked = false; });
        ans[s.key] = boxes.filter(b => b.checked).map(b => b.value);
      } else {
        ans[s.key] = inp.value;
      }
      const err = $('.f-q-err', el);
      if (err) err.textContent = '';
      syncFoot();
      // pointer pick on a single-choice step → glide to the next question
      if (s.type !== 'multi' && Date.now() - lastPointer < 900) {
        clearAuto();
        autoT = setTimeout(() => { autoT = 0; if (B.isOpen(el) && view === 'steps' && STEPS[step] === s) next(); }, rm() ? 120 : 420);
      }
    }
    function onClick(e) {
      const dotBtn = e.target.closest('[data-go]');
      if (dotBtn && !dotBtn.disabled) { go(Number(dotBtn.getAttribute('data-go'))); return; }
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
      if (act === 'next') next();
      else if (act === 'back') back();
      else if (act === 'edit') go(0);
      else if (act === 'restart') { resetAnswers(); go(0); }
      else if (act === 'details') A.emit('product:open', { id });
      else if (act === 'sample') A.emit('builder:open', { mode: 'discovery', productId: id });
      else if (act === 'giftbox') A.emit('builder:open', { mode: 'giftbox', productId: id });
      else if (act === 'add') addToCart(id, b);
    }
    function addToCart(id, btn) {
      const r = results.find(x => x.p.id === id);
      const p = liveProduct(id);
      const v = p && r ? p.variants.find(x => x.size === r.v.size) : null;
      if (!p || !v || v.stock <= 0) { B.toast('الحجم ده خلص دلوقتي', { type: 'error' }); refresh(); return; }
      let res;
      try { res = S.cart.add(p.id, v.size, 1); } catch (e) { B.toast(e && e.message ? e.message : 'حصلت مشكلة، جرّب تاني', { type: 'error' }); return; }
      if (!res || !res.ok) { B.toast('الحجم ده خلص دلوقتي', { type: 'error' }); refresh(); return; }
      const card = btn.closest('.f-rc');
      flyToCart(card && $('.f-art', card));
      if (res.capped) B.toast('ضفنا آخر كمية متاحة (' + num(res.max) + ')', { action: { label: 'افتح السلة', onClick: () => A.emit('cart:open') } });
      else cartToast('اتضاف للسلة: ' + p.name + ' — ' + v.size);
    }

    function open() {
      if (!el) build();
      clearAuto();
      if (view === 'results') results = compute();
      dir = 0;
      render({ animate: view === 'results' });
      showLayer(el, () => clearAuto());
      // Brand focuses the first focusable (close button); move to the question instead
      setTimeout(() => {
        if (!B.isOpen(el)) return;
        if (view === 'results') focusEl($('.f-res-title', el));
        else focusEl($('.f-opt-in:checked', el) || $('.f-opt-in', el));
      }, 90);
    }
    function refresh() {
      if (!el || !B.isOpen(el)) return;
      if (view === 'results') {
        results = compute();
        keepFocus(el, () => render({}));
      } else if (STEPS[step].key === 'budget' && !el.contains(document.activeElement)) {
        render({});
      }
    }
    return { open, refresh, steps };
  })();
  RENDER.quiz = () => Quiz.refresh();

  /* ================================================================== */
  /* DISCOVERY-SET BUILDER (modal)                                        */
  /* ================================================================== */
  const Disco = (function () {
    let el = null, picks = [], filter = 'all';
    const pool = () => actives().filter(sampleOk).sort(bySold);

    function validate() {
      const c = discoCfg();
      const before = picks.join('|');
      picks = picks.filter((id, i, arr) => arr.indexOf(id) === i && sampleOk(liveProduct(id)));
      if (picks.length > c.count) picks = picks.slice(0, c.count);
      return before !== picks.join('|');
    }
    function savings() {
      const c = discoCfg();
      const regular = picks.reduce((a, id) => { const p = liveProduct(id), v = p && sampleOf(p); return a + (v ? v.price : 0); }, 0);
      return { regular, price: c.price, save: regular - c.price, complete: picks.length === c.count };
    }
    function build() {
      el = makeModal('f-disco', 'f-disco-title',
        closeHead('f-disco-title', 'طقم التجربة', '', 'f-disco-sub') +
        '<div class="f-tray-wrap"><div class="f-tray"><div class="f-tray-slots"></div><div class="f-tray-info" aria-live="polite"></div></div>' +
        '<div class="f-tray-bar" aria-hidden="true"><span></span></div></div>' +
        '<div class="f-mbody f-disco-body"><div class="chips f-chips f-disco-chips" role="group" aria-label="فلتر العائلات"></div><div class="f-disco-note"></div><ul class="f-dgrid"></ul></div>' +
        '<div class="f-mfoot f-disco-foot"></div>');
      el.addEventListener('click', onClick);
    }
    function slotHTML(i) {
      const p = picks[i] ? liveProduct(picks[i]) : null;
      if (!p) return '<span class="f-slot f-is-empty" style="--i:' + i + '"><span class="f-slot-n">' + num(i + 1) + '</span></span>';
      return '<button type="button" class="f-slot f-is-filled" data-remove="' + esc(p.id) + '" style="--i:' + i + '" aria-label="شيل ' + esc(p.name) + ' من الطقم">' +
        '<span class="f-slot-art">' + art(p, 'f-art-slot') + '</span><span class="f-slot-x" aria-hidden="true">' + ic('close', 13) + '</span></button>';
    }
    function renderTray() {
      const c = discoCfg();
      const slots = $('.f-tray-slots', el);
      slots.style.setProperty('--n', String(c.count));
      let h = '';
      for (let i = 0; i < c.count; i++) h += slotHTML(i);
      keepFocus(slots, () => { slots.innerHTML = h; });
      const sv = savings(), left = c.count - picks.length;
      let info;
      if (sv.complete) {
        info = '<b class="f-tray-done">' + ic('check', 18) + 'الطقم كمل!</b>' +
          (sv.save > 0
            ? '<span class="f-tray-save"><span>لوحدهم <s>' + esc(money(sv.regular)) + '</s></span><span>في الطقم <b>' + esc(money(sv.price)) + '</b></span><span class="f-save-pill">وفّرت ' + esc(money(sv.save)) + '</span></span>'
            : '<span class="f-tray-save"><span>سعر الطقم <b>' + esc(money(sv.price)) + '</b></span></span>');
      } else {
        info = '<b>اخترت ' + num(picks.length) + ' من ' + num(c.count) + '</b>' +
          '<span class="f-tray-left">' + (picks.length ? 'فاضل ' + plural(left, 'عينة واحدة', 'عينتين', 'عينات', 'عينة') : 'دوس على أي عطر تحت عشان تضيف عينته') + '</span>';
      }
      $('.f-tray-info', el).innerHTML = info;
      $('.f-tray-bar span', el).style.width = (c.count ? picks.length / c.count * 100 : 0) + '%';
      $('.f-tray', el).classList.toggle('f-is-full', sv.complete);
    }
    function cardHTML(p, full) {
      const v = sampleOf(p), f = famById(p.family), idx = picks.indexOf(p.id), on = idx >= 0;
      return '<li class="f-dcard' + (on ? ' f-is-picked' : '') + (!on && full ? ' f-is-dim' : '') + '" data-id="' + esc(p.id) + '">' +
        '<button type="button" class="f-dcard-pick" data-pick="' + esc(p.id) + '" aria-pressed="' + on + '">' +
        '<span class="f-dcard-art">' + art(p, 'f-art-dc') + '</span>' +
        '<span class="f-dcard-name">' + esc(p.name) + '</span>' +
        (f ? '<span class="f-dcard-fam">' + dot(f.color) + esc(f.name) + '</span>' : '') +
        '<span class="f-dcard-price"><span>عينة ' + esc(v.size) + '</span><b>' + esc(money(v.price)) + '</b></span>' +
        '<span class="f-dcard-state" aria-hidden="true">' + (on ? ic('check', 15) + 'في الطقم' : ic('plus', 15) + 'ضيف') + '</span>' +
        '</button>' +
        '<span class="f-dcard-badge" aria-hidden="true">' + (on ? num(idx + 1) : '') + '</span>' +
        '<button type="button" class="f-dcard-info" data-open="' + esc(p.id) + '" aria-label="تفاصيل ' + esc(p.name) + '">' + ic('eye', 18) + '</button></li>';
    }
    function renderGrid() {
      const list = pool(), c = discoCfg();
      const fams = S.FAMILIES.filter(f => list.some(p => p.family === f.id));
      if (filter !== 'all' && !fams.some(f => f.id === filter)) filter = 'all';
      const chips = $('.f-disco-chips', el);
      keepFocus(chips, () => {
        chips.innerHTML = (fams.length > 1 ? '<button type="button" class="chip f-chip" data-filter="all" aria-pressed="' + (filter === 'all') + '">الكل <span class="count">' + num(list.length) + '</span></button>' +
          fams.map(f => '<button type="button" class="chip f-chip" data-filter="' + esc(f.id) + '" aria-pressed="' + (filter === f.id) + '">' + dot(f.color) + esc(f.name) + '</button>').join('') : '');
      });
      const note = $('.f-disco-note', el);
      note.innerHTML = list.length < c.count
        ? '<div class="f-note-warn">' + ic('info', 20) + '<div><b>العينات المتاحة دلوقتي ' + (list.length ? 'أقل من ' + plural(c.count, 'عينة', 'عينتين', 'عينات', 'عينة') : 'خلصت') + '</b>' +
          '<p>كلّمنا على الواتساب ونجهزلك طقمك بنفسنا.</p></div><a class="btn btn-wa btn-sm" href="' + esc(waHref('أهلًا، عايز أكوّن طقم عينات')) + '" target="_blank" rel="noopener">' + ic('whatsapp', 18) + 'كلّمنا</a></div>'
        : '';
      const grid = $('.f-dgrid', el);
      const shown = list.filter(p => filter === 'all' || p.family === filter);
      const full = picks.length >= c.count;
      keepFocus(grid, () => { grid.innerHTML = shown.map(p => cardHTML(p, full)).join(''); });
    }
    /** cheap in-place update of the cards after a pick (keeps focus + the element we fly from) */
    function syncCards() {
      const c = discoCfg(), full = picks.length >= c.count;
      $$('.f-dcard', el).forEach(li => {
        const id = li.getAttribute('data-id'), idx = picks.indexOf(id), on = idx >= 0;
        li.classList.toggle('f-is-picked', on);
        li.classList.toggle('f-is-dim', !on && full);
        const b = $('.f-dcard-pick', li);
        b.setAttribute('aria-pressed', String(on));
        $('.f-dcard-state', li).innerHTML = on ? ic('check', 15) + 'في الطقم' : ic('plus', 15) + 'ضيف';
        $('.f-dcard-badge', li).textContent = on ? num(idx + 1) : '';
      });
    }
    function renderFoot() {
      const c = discoCfg(), sv = savings();
      $('.f-disco-sub', el).innerHTML = 'اختار ' + plural(c.count, 'عينة واحدة', 'عينتين', 'عينات', 'عينة') + ' بـ <b>' + esc(money(c.price)) + '</b> بس — وجرّب براحتك';
      $('.f-disco-foot', el).innerHTML =
        '<div class="f-foot-sum"><small>' + (sv.complete ? 'سعر الطقم' : 'اخترت ' + num(picks.length) + ' من ' + num(c.count)) + '</small><b>' + esc(money(c.price)) + '</b></div>' +
        '<button type="button" class="btn btn-gold btn-lg f-disco-add" data-act="add"' + (sv.complete ? '' : ' aria-disabled="true"') + '>' + ic('bag', 20) + 'ضيف الطقم للسلة</button>';
    }
    function render() {
      if (!el) return;
      renderTray(); renderGrid(); renderFoot();
    }
    function toggle(pid, btn) {
      const c = discoCfg(), p = liveProduct(pid);
      if (!p || !sampleOk(p)) { B.toast('العينة دي خلصت', { type: 'error' }); validate(); render(); return; }
      const i = picks.indexOf(pid);
      if (i >= 0) {
        picks.splice(i, 1);
        renderTray(); syncCards(); renderFoot();
        return;
      }
      if (picks.length >= c.count) {
        restart($('.f-tray', el), 'f-is-shake');
        const info = $('.f-tray-info', el);
        if (info) info.insertAdjacentHTML('beforeend', '<span class="f-tray-warn">الطقم كامل — شيل عينة الأول عشان تبدّل</span>');
        return;
      }
      const fromArt = btn && $('.f-art', btn);
      picks.push(pid);
      renderTray(); syncCards(); renderFoot();
      const slot = $('.f-slot[data-remove="' + cssEsc(pid) + '"]', el);
      if (slot) {
        slot.classList.add('f-is-pending');
        flight(fromArt, slot, () => { slot.classList.remove('f-is-pending'); restart(slot, 'f-is-drop'); });
      }
    }
    function add(btn) {
      const c = discoCfg();
      if (!c.enabled) { B.toast('طقم التجربة مش متاح دلوقتي', { type: 'error' }); B.closeLayer(el); return; }
      if (validate()) { render(); B.toast('في عينة خلصت من الطقم — اختار بدالها', { type: 'error' }); return; }
      if (picks.length !== c.count) {
        restart($('.f-tray', el), 'f-is-shake');
        return;
      }
      const items = picks.map(id => ({ productId: id, size: sampleOf(liveProduct(id)).size }));
      let res;
      try { res = S.cart.addBundle('discovery', items); } catch (e) { B.toast(e && e.message ? e.message : 'حصلت مشكلة، جرّب تاني', { type: 'error' }); return; }
      if (!res || !res.ok) { B.toast('حصلت مشكلة، جرّب تاني', { type: 'error' }); return; }
      flyToCart($('.f-tray-slots', el));
      cartToast('طقم التجربة اتضاف للسلة');
      picks = [];
      filter = 'all';
      B.closeLayer(el);
      render();
    }
    function onClick(e) {
      const rmv = e.target.closest('[data-remove]');
      if (rmv) {
        const id = rmv.getAttribute('data-remove');
        picks = picks.filter(x => x !== id);
        renderTray(); syncCards(); renderFoot();
        focusEl($('.f-dcard-pick[data-pick="' + cssEsc(id) + '"]', el) || $('.f-tray-slots', el));
        return;
      }
      const pick = e.target.closest('[data-pick]');
      if (pick) { toggle(pick.getAttribute('data-pick'), pick); return; }
      const fl = e.target.closest('[data-filter]');
      if (fl) { filter = fl.getAttribute('data-filter'); renderGrid(); return; }
      const op = e.target.closest('[data-open]');
      if (op) { A.emit('product:open', { id: op.getAttribute('data-open') }); return; }
      const ad = e.target.closest('[data-act="add"]');
      if (ad) add(ad);
    }
    function open(pid) {
      const c = discoCfg();
      if (!c.enabled) { B.toast('طقم التجربة مش متاح دلوقتي'); return; }
      if (!el) build();
      validate();
      let landed = null;
      if (pid) {
        const p = liveProduct(pid);
        if (p && sampleOk(p)) {
          if (picks.indexOf(pid) >= 0) landed = pid;
          else if (picks.length < c.count) { picks.push(pid); landed = pid; }
          else B.toast('الطقم كامل — شيل عينة عشان تضيف «' + p.name + '»');
        } else if (p) {
          B.toast(sampleOf(p) ? 'عينة «' + p.name + '» خلصت دلوقتي — اختار غيرها' : 'مفيش عينة من «' + p.name + '» — اختار عطر تاني للطقم');
        }
      }
      render();
      showLayer(el);
      if (landed) setTimeout(() => restart($('.f-slot[data-remove="' + cssEsc(landed) + '"]', el), 'f-is-drop'), rm() ? 0 : 260);
    }
    function refresh() {
      if (!el) return;
      const dropped = validate();
      if (!B.isOpen(el)) { render(); return; }
      render();
      if (dropped) B.toast('في عينة خلصت واتشالت من الطقم', { type: 'error' });
      if (!discoCfg().enabled) { B.closeLayer(el); B.toast('طقم التجربة اتقفل دلوقتي'); }
    }
    return { open, refresh };
  })();
  RENDER.disco = () => Disco.refresh();

  /* ================================================================== */
  /* GIFT-BOX BUILDER (modal, stepper + live CSS-3D box + card preview)   */
  /* ================================================================== */
  const CARD_SUGG = [
    [/ميلاد/, ['كل سنة وإنت طيب، وعقبال ١٠٠ سنة', 'سنة حلوة عليك يا أغلى الناس']],
    [/خطوب|جواز|زفاف|فرح|زواج/, ['ألف مبروك، ربنا يتمم بخير ويسعدكم', 'مبروك يا حبايبي، وعقبال العمر كله سعادة']],
    [/شكر|تقدير/, ['شكرًا على كل حاجة حلوة عملتها عشاني', 'وجودك فرق معايا… شكرًا من قلبي']],
    [/رمضان|عيد/, ['كل سنة وإنت طيب، ورمضان كريم', 'عيدك سعيد، وأيامك كلها ريحتها حلوة']],
    [/مولود|سبوع|بيبي/, ['ألف مبروك المولود، يتربى في عزكم', 'نوّرتوا الدنيا بالبيبي الجديد، مبروك']],
    [/./, ['افتكرتك… فقلت أهاديك ريحة تشبهك', 'هدية بسيطة لحد غالي عليا']]
  ];
  const OCC_ICONS = ['star', 'heart', 'sparkle', 'flower', 'gift', 'sun', 'leaf', 'flame'];

  const Gift = (function () {
    const MAX = 3;
    const STEPS = [
      { short: 'المناسبة', title: 'بتهادي في مناسبة إيه؟', hint: 'هنكتبها على تاج العلبة' },
      { short: 'لون العلبة', title: 'اختار لون العلبة', hint: 'كل العلب بشريطة دهبي' },
      { short: 'العطور', title: 'اختار من ١ لـ ٣ عطور', hint: 'واختار الحجم اللي يناسبك لكل عطر' },
      { short: 'الكارت', title: 'اكتب كارت الإهداء', hint: 'اختياري — هنكتبهولك على كارت فخم جوه العلبة' },
      { short: 'المراجعة', title: 'راجع علبتك', hint: 'كل حاجة تمام؟ ضيفها للسلة' }
    ];
    let el = null, step = 0, dir = 0, ry = -30, swayOn = true;
    const st = { occasion: null, colorId: null, picks: [], to: '', message: '', sizes: {}, filter: 'all' };

    const pool = () => actives().filter(p => p.category !== 'gifts' && fullStock(p).length).sort(bySold);
    function color() { const g = giftCfg(); return g.colors.find(c => c.id === st.colorId) || g.colors[0]; }
    function pickedProducts() { return st.picks.map(x => liveProduct(x.id)).filter(Boolean); }
    function variantOf(x) { const p = liveProduct(x.id); return p ? p.variants.find(v => v.size === x.size && !v.isSample) || null : null; }
    function validatePicks() {
      const before = JSON.stringify(st.picks);
      const seen = {};
      st.picks = st.picks.filter(x => {
        const p = liveProduct(x.id);
        if (!p || seen[x.id] || p.category === 'gifts' || !fullStock(p).length) return false;
        seen[x.id] = true;
        return true;
      }).map(x => {
        const v = variantOf(x);
        return v && v.stock > 0 ? x : { id: x.id, size: defaultSize(liveProduct(x.id)) };
      }).slice(0, MAX);
      return before !== JSON.stringify(st.picks);
    }
    function itemsTotal() { return st.picks.reduce((a, x) => { const v = variantOf(x); return a + (v ? v.price : 0); }, 0); }
    function total() { return itemsTotal() + giftCfg().price; }
    function valid(i) {
      if (i === 0) return !!st.occasion;
      if (i === 1) return !!color();
      if (i === 2) return st.picks.length >= 1 && st.picks.length <= MAX;
      return true;
    }
    function reachable(i) { for (let k = 0; k < i; k++) if (!valid(k)) return false; return true; }
    function lidState() {
      if (step >= 4) return 'closed';
      if (step >= 2) return 'open';
      return st.picks.length ? 'ajar' : 'closed';
    }
    function suggestions() {
      const o = st.occasion || '';
      const hit = CARD_SUGG.find(s => s[0].test(o)) || CARD_SUGG[CARD_SUGG.length - 1];
      const generic = CARD_SUGG[CARD_SUGG.length - 1][1];
      return Array.from(new Set(hit[1].concat(generic))).slice(0, 3);
    }

    /* ---------- markup ---------- */
    function build() {
      const g = giftCfg();
      if (!st.colorId) st.colorId = g.colors[0].id;
      el = makeModal('f-gift', 'f-gift-title',
        closeHead('f-gift-title', 'كوّن علبة هدية', 'اختار المناسبة واللون والعطور واكتب كارت باسمه') +
        '<ol class="f-gsteps"></ol>' +
        '<div class="f-gift-main">' +
        '<div class="f-gstage" aria-hidden="true"><div class="f-gstage-glow"></div>' +
        Box.html({ color: color().hex, items: [], occasion: '', lid: 'closed' }) +
        '<div class="f-gcard"><div class="f-gcard-in"><span class="f-gcard-seal">' + gem(18) + '</span>' +
        '<p class="f-gcard-to"><span>إلى:</span> <b class="f-gcard-name"></b></p><p class="f-gcard-msg"></p></div></div>' +
        '<p class="f-gstage-hint">' + ic('exchange', 14) + 'اسحب عشان تلف العلبة</p></div>' +
        '<div class="f-gpanel"></div></div>' +
        '<p class="sr-only f-glive" aria-live="polite"></p>' +
        '<div class="f-mfoot f-gfoot"></div>');
      el.addEventListener('click', onClick);
      el.addEventListener('input', onInput);
      bindDrag($('.f-gstage', el));
    }
    function stepperHTML() {
      return STEPS.map((s, i) => {
        const done = i < step && valid(i), cur = i === step, can = reachable(i);
        return '<li><button type="button" class="f-gstep' + (done ? ' f-is-done' : '') + '" data-gostep="' + i + '"' + (cur ? ' aria-current="step"' : '') + (can ? '' : ' disabled') + '>' +
          '<span class="f-gstep-n">' + (done ? ic('check', 13) : num(i + 1)) + '</span><span class="f-gstep-t">' + esc(s.short) + '</span></button></li>';
      }).join('');
    }
    function head(i) {
      const s = STEPS[i];
      return '<h3 class="f-gp-title" tabindex="-1">' + esc(s.title) + '</h3><p class="f-gp-hint">' + esc(s.hint) + '</p>';
    }
    function panelHTML() {
      const g = giftCfg();
      const anim = dir > 0 ? ' f-is-fwd' : dir < 0 ? ' f-is-back' : '';
      let h = '<div class="f-gp' + anim + '" data-step="' + step + '">' + head(step);
      if (step === 0) {
        h += '<div class="f-occ-grid">' + g.occasions.map((o, i) =>
          '<button type="button" class="f-occ" data-occ="' + i + '" aria-pressed="' + (st.occasion === o) + '"><span class="f-occ-ic">' + ic(OCC_ICONS[i % OCC_ICONS.length], 20) + '</span><span class="f-occ-t">' + esc(o) + '</span></button>').join('') + '</div>';
      } else if (step === 1) {
        const cur = color();
        h += '<div class="f-color-grid">' + g.colors.map(c =>
          '<button type="button" class="f-color" data-color="' + esc(c.id) + '" aria-pressed="' + (cur && cur.id === c.id) + '" style="--sw:' + c.hex + '">' +
          '<span class="f-color-sw"></span><span class="f-color-name">' + esc(c.name) + '</span><span class="f-color-tick" aria-hidden="true">' + ic('check', 14) + '</span></button>').join('') + '</div>';
      } else if (step === 2) {
        h += productsHTML();
      } else if (step === 3) {
        const sugg = suggestions();
        h += '<div class="f-gc-fields">' +
          '<div class="field"><label for="f-gc-to">إلى</label><input id="f-gc-to" class="input" type="text" maxlength="40" autocomplete="off" placeholder="مثلًا: ماما، أحمد، حبيبتي" value="' + esc(st.to) + '"></div>' +
          '<div class="field"><label for="f-gc-msg">رسالتك</label><textarea id="f-gc-msg" class="textarea" maxlength="200" rows="3" placeholder="اكتب كلمتين من قلبك…">' + esc(st.message) + '</textarea>' +
          '<span class="f-gc-count" aria-live="off">' + num(st.message.length) + ' / ' + num(200) + '</span></div></div>' +
          '<div class="f-sugg"><p class="f-sugg-l">' + ic('sparkle', 16) + 'اقتراحات تكتبها:</p><div class="f-sugg-list">' + sugg.map((t, i) =>
            '<button type="button" class="chip f-chip f-sugg-chip" data-sugg="' + i + '">' + esc(t) + '</button>').join('') + '</div></div>';
      } else {
        h += summaryHTML();
      }
      return h + '<p class="f-g-err" aria-live="polite"></p></div>';
    }
    function productsHTML() {
      const list = pool();
      const fams = S.FAMILIES.filter(f => list.some(p => p.family === f.id));
      if (st.filter !== 'all' && !fams.some(f => f.id === st.filter)) st.filter = 'all';
      const shown = list.filter(p => st.filter === 'all' || p.family === st.filter);
      const full = st.picks.length >= MAX;
      let h = '<div class="f-gp-count"><span class="f-gp-count-n">اخترت ' + num(st.picks.length) + ' من ' + num(MAX) + '</span>' +
        '<span class="f-gp-count-dots" aria-hidden="true">' + [0, 1, 2].map(i => '<i class="' + (i < st.picks.length ? 'f-on' : '') + '"></i>').join('') + '</span></div>';
      if (fams.length > 1) {
        h += '<div class="chips f-chips" role="group" aria-label="فلتر العائلات"><button type="button" class="chip f-chip" data-filter="all" aria-pressed="' + (st.filter === 'all') + '">الكل</button>' +
          fams.map(f => '<button type="button" class="chip f-chip" data-filter="' + esc(f.id) + '" aria-pressed="' + (st.filter === f.id) + '">' + dot(f.color) + esc(f.name) + '</button>').join('') + '</div>';
      }
      if (!list.length) return h + '<div class="empty">' + ic('box', 40) + '<p>مفيش عطور متاحة للعلبة دلوقتي</p></div>';
      h += '<ul class="f-glist">' + shown.map(p => {
        const picked = st.picks.find(x => x.id === p.id);
        const size = picked ? picked.size : (st.sizes[p.id] || defaultSize(p));
        const f = famById(p.family);
        const sizes = S.fullVariants(p).map(v =>
          '<button type="button" class="f-size" data-size="' + esc(v.size) + '" data-pid="' + esc(p.id) + '" aria-pressed="' + (v.size === size) + '"' + (v.stock > 0 ? '' : ' disabled') + '>' +
          '<span>' + esc(v.size) + '</span><small>' + (v.stock > 0 ? esc(money(v.price)) : 'نفد') + '</small></button>').join('');
        return '<li class="f-grow' + (picked ? ' f-is-picked' : '') + (!picked && full ? ' f-is-dim' : '') + '" data-id="' + esc(p.id) + '">' +
          '<span class="f-grow-art">' + art(p, 'f-art-sm') + '</span>' +
          '<div class="f-grow-main"><b class="f-grow-name">' + esc(p.name) + '</b>' +
          (f ? '<span class="f-grow-fam">' + dot(f.color) + esc(f.name) + (p.tagline ? ' · ' + esc(p.tagline) : '') + '</span>' : '') +
          '<div class="f-sizes" role="group" aria-label="حجم ' + esc(p.name) + '">' + sizes + '</div></div>' +
          '<button type="button" class="btn btn-sm f-gtoggle ' + (picked ? 'btn-gold' : 'btn-outline') + '" data-toggle="' + esc(p.id) + '" aria-pressed="' + (!!picked) + '" aria-label="' + (picked ? 'شيل ' : 'ضيف ') + esc(p.name) + (picked ? ' من العلبة' : ' للعلبة') + '">' +
          (picked ? ic('check', 16) + '<span class="f-gtoggle-t">في العلبة</span>' : ic('plus', 16) + '<span class="f-gtoggle-t">ضيف</span>') + '</button></li>';
      }).join('') + '</ul>';
      return h;
    }
    function summaryHTML() {
      const g = giftCfg(), c = color();
      const rows = st.picks.map(x => {
        const p = liveProduct(x.id), v = variantOf(x);
        if (!p || !v) return '';
        return '<li class="f-sum-item"><span class="f-sum-art">' + art(p, 'f-art-xs') + '</span><span class="f-sum-name"><b>' + esc(p.name) + '</b><small>' + esc(v.size) + '</small></span><b class="f-sum-price">' + esc(money(v.price)) + '</b></li>';
      }).join('');
      const card = st.to.trim() || st.message.trim();
      return '<dl class="f-sum">' +
        '<div class="f-sum-row"><dt>المناسبة</dt><dd>' + esc(st.occasion || '') + '</dd><button type="button" class="f-edit" data-gostep="0">تعديل</button></div>' +
        '<div class="f-sum-row"><dt>لون العلبة</dt><dd><span class="f-sum-sw" style="--sw:' + c.hex + '"></span>' + esc(c.name) + '</dd><button type="button" class="f-edit" data-gostep="1">تعديل</button></div>' +
        '<div class="f-sum-row"><dt>الكارت</dt><dd class="f-sum-card">' + (card ? (st.to.trim() ? 'إلى ' + esc(st.to.trim()) : '') + (st.message.trim() ? (st.to.trim() ? ' — ' : '') + '«' + esc(st.message.trim()) + '»' : '') : '<span class="muted">من غير كارت</span>') + '</dd><button type="button" class="f-edit" data-gostep="3">تعديل</button></div>' +
        '</dl>' +
        '<div class="f-sum-block"><div class="f-sum-bh"><b>العطور</b><button type="button" class="f-edit" data-gostep="2">تعديل</button></div><ul class="f-sum-items">' + rows + '</ul></div>' +
        '<div class="f-sum-line"><span>العلبة والشريطة والكارت</span><b>' + esc(money(g.price)) + '</b></div>' +
        '<div class="f-sum-total"><span>الإجمالي</span><b>' + esc(money(total())) + '</b></div>';
    }
    function footHTML() {
      const g = giftCfg();
      const nextLbl = step === 4 ? ic('bag', 18) + 'ضيف العلبة للسلة' : (step === 3 ? 'راجع العلبة' : 'التالي') + ic('arrow-left', 18);
      return '<button type="button" class="btn btn-ghost f-g-back" data-act="back"' + (step === 0 ? ' hidden' : '') + '>' + ic('arrow-right', 18) + 'رجوع</button>' +
        '<div class="f-foot-sum"><small>' + (st.picks.length ? 'الإجمالي' : 'العلبة والكارت') + '</small><b>' + esc(money(st.picks.length ? total() : g.price)) + '</b></div>' +
        '<button type="button" class="btn btn-gold f-g-next" data-act="' + (step === 4 ? 'add' : 'next') + '"' + (valid(step) ? '' : ' aria-disabled="true"') + '>' + nextLbl + '</button>';
    }

    /* ---------- render ---------- */
    function syncStage() {
      const stage = $('.f-gstage', el), scene = $('.f-bx-scene', stage), c = color();
      Box.setColor(scene, c.hex);
      Box.setTag(scene, st.occasion || '');
      Box.setItems(scene, pickedProducts());
      Box.setLid(scene, lidState());
      stage.classList.toggle('f-is-open', lidState() === 'open');
      stage.classList.toggle('f-has-card', step >= 3);
      syncCard();
    }
    /** card preview only — cheap enough to run on every keystroke */
    function syncCard() {
      const stage = $('.f-gstage', el);
      const name = $('.f-gcard-name', stage), msg = $('.f-gcard-msg', stage);
      name.textContent = st.to.trim() || 'اسم اللي بتحبه';
      name.classList.toggle('f-is-ph', !st.to.trim());
      msg.textContent = st.message.trim() || 'رسالتك هتظهر هنا بخط جميل…';
      msg.classList.toggle('f-is-ph', !st.message.trim());
      const L = st.message.trim().length;
      msg.setAttribute('data-len', L > 120 ? 'l' : L > 60 ? 'm' : 's');
    }
    function syncFoot() { $('.f-gfoot', el).innerHTML = footHTML(); }
    function render(focus) {
      if (!el) return;
      $('.f-gsteps', el).innerHTML = stepperHTML();
      const panel = $('.f-gpanel', el);
      panel.innerHTML = panelHTML();
      panel.scrollTop = 0;
      syncStage();
      syncFoot();
      if (focus) focusEl($('.f-gp-title', panel));
    }
    function softRender() {
      // re-render in place (data changed) — keep scroll, focus and the typed card
      if (!el) return;
      const panel = $('.f-gpanel', el), top = panel.scrollTop;
      $('.f-gsteps', el).innerHTML = stepperHTML();
      if (step !== 3) {
        const keep = dir; dir = 0;
        keepFocus(panel, () => { panel.innerHTML = panelHTML(); });
        dir = keep;
        panel.scrollTop = top;
      }
      syncStage();
      keepFocus($('.f-gfoot', el), syncFoot);
    }
    function say(msg) { const l = $('.f-glive', el); if (l) { l.textContent = ''; setTimeout(() => { l.textContent = msg; }, 30); } }
    function showErr(msg) {
      const e = $('.f-g-err', el);
      if (e) e.textContent = msg;
      restart($('.f-gp', el), 'f-is-shake');
    }

    /* ---------- actions ---------- */
    function go(i) {
      i = clamp(i, 0, STEPS.length - 1);
      if (!reachable(i)) return;
      dir = i > step ? 1 : i < step ? -1 : 0;
      step = i;
      render(true);
    }
    function next() {
      if (!valid(step)) {
        showErr(step === 0 ? 'اختار المناسبة الأول' : step === 2 ? 'اختار عطر واحد على الأقل' : 'كمّل الخطوة دي الأول');
        return;
      }
      if (step < STEPS.length - 1) go(step + 1);
    }
    function togglePick(pid, size) {
      const p = liveProduct(pid);
      if (!p || !fullStock(p).length) { B.toast('العطر ده خلص دلوقتي', { type: 'error' }); validatePicks(); softRender(); return; }
      const i = st.picks.findIndex(x => x.id === pid);
      if (i >= 0 && !size) {
        st.picks.splice(i, 1);
        say('اتشال ' + p.name + ' من العلبة');
      } else if (i >= 0 && size) {
        st.picks[i].size = size;
        say('الحجم بقى ' + size);
      } else {
        if (st.picks.length >= MAX) { showErr('العلبة فيها ٣ عطور — شيل واحد الأول'); return; }
        const sz = size || st.sizes[pid] || defaultSize(p);
        const v = p.variants.find(x => x.size === sz && !x.isSample && x.stock > 0);
        st.picks.push({ id: pid, size: v ? v.size : defaultSize(p) });
        say('اتضاف ' + p.name + ' للعلبة');
      }
      softRender();
    }
    function add() {
      const g = giftCfg();
      if (!g.enabled) { B.toast('علب الهدايا مش متاحة دلوقتي', { type: 'error' }); B.closeLayer(el); return; }
      if (validatePicks()) { softRender(); B.toast('في عطر خلص من العلبة — راجع اختياراتك', { type: 'error' }); return; }
      if (!st.occasion) { go(0); return; }
      if (!st.picks.length) { go(2); return; }
      const c = color();
      const items = st.picks.map(x => ({ productId: x.id, size: x.size }));
      const meta = { occasion: st.occasion, color: c.name, to: st.to.trim().slice(0, 40), message: st.message.trim().slice(0, 200) };
      let res;
      try { res = S.cart.addBundle('giftbox', items, meta); } catch (e) { B.toast(e && e.message ? e.message : 'حصلت مشكلة، جرّب تاني', { type: 'error' }); return; }
      if (!res || !res.ok) { B.toast('حصلت مشكلة، جرّب تاني', { type: 'error' }); return; }
      const r = $('.f-gstage', el).getBoundingClientRect();
      flyToken(r.left + r.width / 2, r.top + r.height / 2, ic('gift', 28), c.hex);
      B.confetti({ x: r.left + r.width / 2, y: r.top + r.height / 2, count: 80 });
      cartToast('علبة الهدية اتضافت للسلة');
      reset();
      B.closeLayer(el);
    }
    function reset() {
      st.occasion = null; st.picks = []; st.to = ''; st.message = ''; st.sizes = {}; st.filter = 'all';
      step = 0; dir = 0;
      if (el) render(false);
    }
    function onClick(e) {
      const t = e.target;
      let b;
      if ((b = t.closest('[data-gostep]'))) { if (!b.disabled) go(Number(b.getAttribute('data-gostep'))); return; }
      if ((b = t.closest('[data-occ]'))) {
        const o = giftCfg().occasions[Number(b.getAttribute('data-occ'))];
        if (!o) return;
        st.occasion = o;
        $$('.f-occ', el).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        syncStage(); syncFoot();
        $('.f-gsteps', el).innerHTML = stepperHTML();
        const err = $('.f-g-err', el); if (err) err.textContent = '';
        if (e.detail > 0) setTimeout(() => { if (B.isOpen(el) && step === 0 && st.occasion === o) next(); }, rm() ? 100 : 380);
        return;
      }
      if ((b = t.closest('[data-color]'))) {
        st.colorId = b.getAttribute('data-color');
        $$('.f-color', el).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        syncStage(); syncFoot();
        Builder.syncColor(st.colorId);
        return;
      }
      if ((b = t.closest('[data-filter]'))) { st.filter = b.getAttribute('data-filter'); softRender(); return; }
      if ((b = t.closest('.f-size'))) {
        if (b.disabled) return;
        const pid = b.getAttribute('data-pid'), size = b.getAttribute('data-size');
        st.sizes[pid] = size;
        if (st.picks.some(x => x.id === pid)) togglePick(pid, size);
        else if (st.picks.length < MAX) togglePick(pid, size);
        else {
          const row = b.closest('.f-grow');
          $$('.f-size', row).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        }
        return;
      }
      if ((b = t.closest('[data-toggle]'))) { togglePick(b.getAttribute('data-toggle')); return; }
      if ((b = t.closest('[data-sugg]'))) {
        const txt = suggestions()[Number(b.getAttribute('data-sugg'))];
        if (!txt) return;
        st.message = txt;
        const ta = $('#f-gc-msg', el);
        if (ta) { ta.value = txt; onInput({ target: ta }); }
        return;
      }
      if ((b = t.closest('[data-act]'))) {
        const act = b.getAttribute('data-act');
        if (act === 'back') go(step - 1);
        else if (act === 'next') next();
        else if (act === 'add') add();
      }
    }
    function onInput(e) {
      const t = e.target;
      if (t.id === 'f-gc-to') st.to = t.value.slice(0, 40);
      else if (t.id === 'f-gc-msg') {
        st.message = t.value.slice(0, 200);
        const cnt = $('.f-gc-count', el);
        if (cnt) cnt.textContent = num(st.message.length) + ' / ' + num(200);
      } else return;
      syncCard();
    }

    /* ---------- drag to turn the box ---------- */
    function bindDrag(stage) {
      let down = null;
      const box = () => $('.f-bx', stage);
      stage.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        down = { x: e.clientX, ry, id: e.pointerId, moved: false };
      });
      stage.addEventListener('pointermove', e => {
        if (!down || e.pointerId !== down.id) return;
        const dx = e.clientX - down.x;
        if (!down.moved && Math.abs(dx) < 4) return;
        if (!down.moved) { down.moved = true; try { stage.setPointerCapture(e.pointerId); } catch (er) { /* noop */ } stage.classList.add('f-is-drag', 'f-is-dragged'); }
        ry = clamp(down.ry + dx * 0.45, -85, 35);
        const b = box(); if (b) b.style.setProperty('--ry', ry + 'deg');
      });
      const up = () => { down = null; stage.classList.remove('f-is-drag'); };
      stage.addEventListener('pointerup', up);
      stage.addEventListener('pointercancel', up);
      stage.addEventListener('lostpointercapture', up);
    }

    function open(pid) {
      const g = giftCfg();
      if (!g.enabled) { B.toast('علب الهدايا مش متاحة دلوقتي'); return; }
      if (!el) build();
      validatePicks();
      if (!g.colors.some(c => c.id === st.colorId)) st.colorId = g.colors[0].id;
      if (pid) {
        const p = liveProduct(pid);
        if (p && p.category !== 'gifts' && fullStock(p).length) {
          if (!st.picks.some(x => x.id === pid)) {
            if (st.picks.length < MAX) st.picks.push({ id: pid, size: defaultSize(p) });
            else B.toast('العلبة فيها ٣ عطور بالفعل — شيل واحد عشان تضيف «' + p.name + '»');
          }
        } else if (p) {
          B.toast('«' + p.name + '» مش متاح للعلبة دلوقتي — اختار غيره');
        }
      }
      if (!reachable(step)) step = 0;
      dir = 0;
      render(false);
      showLayer(el);
      setTimeout(() => { if (B.isOpen(el)) focusEl($('.f-gp-title', el)); }, 90);
    }
    function setColor(id) { if (giftCfg().colors.some(c => c.id === id)) { st.colorId = id; if (el) { syncStage(); } } }
    function refresh() {
      if (!el) return;
      const g = giftCfg();
      validatePicks();
      if (!g.colors.some(c => c.id === st.colorId)) st.colorId = g.colors[0].id;
      if (!reachable(step)) step = 0;
      if (B.isOpen(el) && !g.enabled) { B.closeLayer(el); B.toast('علب الهدايا اتقفلت دلوقتي'); return; }
      softRender();
    }
    return { open, refresh, setColor, color: () => color() };
  })();
  RENDER.gift = () => Gift.refresh();

  /* ================================================================== */
  /* #finder — intro + interactive scent wheel                            */
  /* ================================================================== */
  const Finder = (function () {
    const root = document.getElementById('finder');
    let built = false, active = null, tour = 0, touched = false, visible = false, io = null;
    let downType = '', downWasActive = false;
    const hoverable = () => !!(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches);

    function wheelSVG() {
      const gid = uid('wh'), fams = S.FAMILIES, n = fams.length;
      const cx = 210, cy = 210, r0 = 110, r1 = 186, gap = 1.4;
      const pt = (a, r) => [cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)];
      const f2 = v => v.toFixed(2);
      let defs = '<radialGradient id="' + gid + '-c" cx="50%" cy="42%" r="60%"><stop offset="0" stop-color="#14382a"/><stop offset=".7" stop-color="#0a1a12"/><stop offset="1" stop-color="#050c08"/></radialGradient>' +
        '<linearGradient id="' + gid + '-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a5a14"/><stop offset=".3" stop-color="#f6e27a"/><stop offset=".55" stop-color="#c9a13b"/><stop offset=".75" stop-color="#fff4c2"/><stop offset="1" stop-color="#8a6516"/></linearGradient>';
      let segs = '', ticks = '';
      fams.forEach((f, i) => {
        const a0 = -90 + i * 360 / n + gap / 2, a1 = -90 + (i + 1) * 360 / n - gap / 2, mid = (a0 + a1) / 2;
        const p0 = pt(a0, r1), p1 = pt(a1, r1), p2 = pt(a1, r0), p3 = pt(a0, r0);
        const d = 'M' + f2(p0[0]) + ' ' + f2(p0[1]) + ' A' + r1 + ' ' + r1 + ' 0 0 1 ' + f2(p1[0]) + ' ' + f2(p1[1]) + ' L' + f2(p2[0]) + ' ' + f2(p2[1]) + ' A' + r0 + ' ' + r0 + ' 0 0 0 ' + f2(p3[0]) + ' ' + f2(p3[1]) + ' Z';
        const col = safeHex(f.color);
        defs += '<radialGradient id="' + gid + '-g' + i + '" gradientUnits="userSpaceOnUse" cx="' + cx + '" cy="' + cy + '" r="' + r1 + '">' +
          '<stop offset="' + (r0 / r1).toFixed(3) + '" stop-color="' + B.shade(col, -0.55) + '"/><stop offset=".82" stop-color="' + B.shade(col, -0.18) + '"/><stop offset="1" stop-color="' + B.shade(col, 0.1) + '"/></radialGradient>';
        const l = pt(mid, (r0 + r1) / 2 + 2);
        const rad = mid * Math.PI / 180;
        segs += '<g class="f-seg" data-fam="' + esc(f.id) + '" tabindex="0" role="button" aria-label="' + esc(f.name + ': ' + f.desc) + '" style="--dx:' + f2(Math.cos(rad) * 9) + 'px;--dy:' + f2(Math.sin(rad) * 9) + 'px">' +
          '<path class="f-seg-path" d="' + d + '" fill="url(#' + gid + '-g' + i + ')"/>' +
          '<path class="f-seg-edge" d="' + d + '"/>' +
          '<text class="f-seg-label" x="' + f2(l[0]) + '" y="' + f2(l[1] + 7) + '" text-anchor="middle" direction="rtl">' + esc(f.name) + '</text></g>';
        const t = pt(-90 + i * 360 / n, 199);
        ticks += '<rect x="' + f2(t[0] - 3.2) + '" y="' + f2(t[1] - 3.2) + '" width="6.4" height="6.4" transform="rotate(45 ' + f2(t[0]) + ' ' + f2(t[1]) + ')" fill="url(#' + gid + '-gold)"/>';
      });
      return '<svg class="f-wheel-svg" viewBox="0 0 420 420" aria-label="عجلة عائلات الروايح" role="group" focusable="false"><defs>' + defs + '</defs>' +
        '<circle class="f-wheel-halo" cx="210" cy="210" r="204"/>' +
        '<g class="f-wheel-ring"><circle cx="210" cy="210" r="199" fill="none" stroke="url(#' + gid + '-gold)" stroke-width="1" stroke-dasharray="1.5 7" opacity=".8"/></g>' +
        ticks + segs +
        '<circle cx="210" cy="210" r="' + (r0 - 8) + '" fill="url(#' + gid + '-c)" stroke="url(#' + gid + '-gold)" stroke-width="1.4"/>' +
        '<circle cx="210" cy="210" r="' + (r0 - 15) + '" fill="none" stroke="rgba(243,220,139,.18)" stroke-width="1" stroke-dasharray="2 5"/></svg>';
    }
    function familyProducts(fid) { return actives().filter(p => p.family === fid); }
    function centerHTML(fid) {
      const f = famById(fid);
      if (!f) return '';
      const n = familyProducts(fid).length;
      return '<span class="f-wc-gem">' + gem(24) + '</span><span class="f-wc-name" style="--c:' + safeHex(f.color) + '">' + esc(f.name) + '</span>' +
        '<span class="f-wc-count">' + (n ? plural(n, 'عطر واحد', 'عطرين', 'عطور', 'عطر') : 'قريبًا') + '</span>';
    }
    function infoHTML(fid) {
      const f = famById(fid);
      if (!f) return '';
      const list = familyProducts(fid);
      const notes = topNotes(list, 7);
      const show = list.slice().sort((a, b) => (Number(S.inStock(b)) - Number(S.inStock(a))) || bySold(a, b)).slice(0, 3);
      return '<div class="f-wi-head">' + dot(f.color) + '<h3 class="f-wi-name">' + esc(f.name) + '</h3></div>' +
        '<p class="f-wi-desc">' + esc(f.desc) + '</p>' +
        (notes.length ? '<p class="f-wi-label">نوتات هتلاقيها في العيلة دي</p><ul class="f-notes" style="--c:' + safeHex(f.color) + '">' + notes.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
        (show.length
          ? '<div class="f-wi-prods">' + show.map(p => '<button type="button" class="f-wi-prod" data-open="' + esc(p.id) + '" aria-label="افتح ' + esc(p.name) + '">' + art(p, 'f-art-xs') + '<span>' + esc(p.name) + '</span></button>').join('') + '</div>' +
            '<button type="button" class="btn btn-outline f-wi-cta" data-family="' + esc(f.id) + '">شوف كل عطور العيلة دي' + ic('arrow-left', 18) + '</button>'
          : '<p class="f-wi-empty">لسه مفيش عطور من العيلة دي — قريب إن شاء الله</p>');
    }
    function setActive(fid, byUser) {
      if (!built || !famById(fid)) return;
      if (byUser) stopTour();
      const changed = fid !== active;
      active = fid;
      $$('.f-seg', root).forEach(g => g.classList.toggle('f-is-active', g.getAttribute('data-fam') === fid));
      if (!changed) return;
      const c = $('.f-wheel-center', root);
      c.innerHTML = centerHTML(fid);
      restart(c, 'f-is-swap');
      const info = $('.f-wheel-info', root);
      info.setAttribute('aria-live', byUser ? 'polite' : 'off');
      info.innerHTML = infoHTML(fid);
      restart(info, 'f-is-swap');
    }
    function stopTour() { touched = true; if (tour) { clearInterval(tour); tour = 0; } }
    function startTour() {
      if (tour || touched || rm()) return;
      tour = setInterval(() => {
        if (!visible || document.hidden || touched) return;
        const ids = S.FAMILIES.map(f => f.id);
        setActive(ids[(ids.indexOf(active) + 1) % ids.length], false);
      }, 3400);
    }
    function filter(fid) {
      stopTour();
      A.emit('catalog:filter', { family: fid });
    }
    function build() {
      root.classList.add('f-sec');
      root.setAttribute('aria-labelledby', 'f-finder-title');
      const steps = Quiz.steps();
      root.innerHTML =
        '<div class="container f-finder">' +
        '<div class="f-finder-intro reveal">' + eyebrow('محتار تختار؟') +
        '<h2 class="section-title f-finder-title" id="f-finder-title">اكتشف عطرك في <span class="gold-text f-nowrap">' + plural(steps.length, 'سؤال واحد', 'سؤالين', 'أسئلة', 'سؤال') + '</span></h2>' +
        '<p class="section-sub f-lead">جاوب على أسئلة بسيطة، ونرشحلك أنسب ' + num(3) + ' عطور ليك أو للي بتحبه — في أقل من دقيقة.</p>' +
        '<ol class="f-qpills">' + steps.map((s, i) => '<li style="--i:' + i + '"><span class="f-qpill-n">' + num(i + 1) + '</span>' + esc(s.short) + '</li>').join('') + '</ol>' +
        '<div class="f-finder-cta"><button type="button" class="btn btn-gold btn-lg f-open-quiz">' + ic('compass', 20) + 'ابدأ الاختبار</button>' +
        '<span class="f-cta-note">' + ic('clock', 16) + 'أقل من دقيقة · من غير تسجيل</span></div></div>' +
        '<div class="f-wheel-wrap reveal">' +
        '<div class="f-wheel-head"><h3 class="f-h3">عجلة الروايح</h3><p class="f-wheel-hint">' +
        (hoverable() ? 'قف على أي عيلة تعرف ريحتها، ودوس عليها تشوف عطورها' : 'دوس على أي عيلة تعرف ريحتها، ودوس تاني تشوف عطورها') + '</p></div>' +
        '<div class="f-wheel-row"><div class="f-wheel">' + wheelSVG() + '<div class="f-wheel-center" aria-hidden="true"></div></div>' +
        '<div class="f-wheel-info" aria-live="off"></div></div></div></div>';
      built = true;
      bind();
      setActive(S.FAMILIES[0].id, false);
      B.reveal(root);
      if ('IntersectionObserver' in window) {
        io = new IntersectionObserver(en => { visible = en.some(x => x.isIntersecting); if (visible) startTour(); }, { threshold: 0.35 });
        io.observe($('.f-wheel', root));
      }
    }
    function bind() {
      const wheel = $('.f-wheel', root);
      root.addEventListener('click', e => {
        const t = e.target;
        if (t.closest('.f-open-quiz')) { A.emit('finder:open'); return; }
        const seg = t.closest('.f-seg');
        if (seg) {
          const fid = seg.getAttribute('data-fam');
          const touchFirst = downType && downType !== 'mouse' && !downWasActive;
          downType = ''; downWasActive = false;
          if (touchFirst) { setActive(fid, true); return; }
          setActive(fid, true);
          filter(fid);
          return;
        }
        const cta = t.closest('[data-family]');
        if (cta) { filter(cta.getAttribute('data-family')); return; }
        const op = t.closest('[data-open]');
        if (op) { stopTour(); A.emit('product:open', { id: op.getAttribute('data-open') }); }
      });
      wheel.addEventListener('pointerdown', e => {
        const seg = e.target.closest('.f-seg');
        if (!seg) return;
        downType = e.pointerType || 'mouse';
        downWasActive = seg.classList.contains('f-is-active');
      });
      wheel.addEventListener('pointerover', e => {
        if (e.pointerType !== 'mouse') return;
        const seg = e.target.closest('.f-seg');
        if (seg) setActive(seg.getAttribute('data-fam'), true);
      });
      wheel.addEventListener('focusin', e => {
        const seg = e.target.closest('.f-seg');
        if (seg) setActive(seg.getAttribute('data-fam'), true);
      });
      wheel.addEventListener('keydown', e => {
        const seg = e.target.closest('.f-seg');
        if (!seg) return;
        const segs = $$('.f-seg', root), i = segs.indexOf(seg);
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); filter(seg.getAttribute('data-fam')); return; }
        let j = -1;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') j = (i + 1) % segs.length;
        else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') j = (i - 1 + segs.length) % segs.length;
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = segs.length - 1;
        if (j >= 0) { e.preventDefault(); focusEl(segs[j]); }
      });
    }
    function render() {
      if (!root) return;
      if (!built) { build(); return; }
      // products changed: refresh the dynamic parts only
      const fid = active;
      active = null;
      const info = $('.f-wheel-info', root);
      keepFocus(info, () => setActive(fid, false));
      info.classList.remove('f-is-swap');
      $('.f-wheel-center', root).classList.remove('f-is-swap');
    }
    return { render };
  })();
  RENDER.finder = () => Finder.render();

  /* ================================================================== */
  /* #builder — discovery set + gift box cards                            */
  /* ================================================================== */
  const Builder = (function () {
    const root = document.getElementById('builder');
    let built = false;

    function discoCard() {
      const c = discoCfg();
      const list = actives().filter(sampleOk).sort(bySold);
      const prices = list.map(p => sampleOf(p).price).sort((a, b) => b - a);
      const maxSave = list.length >= c.count ? prices.slice(0, c.count).reduce((a, x) => a + x, 0) - c.price : 0;
      const sizes = Array.from(new Set(list.map(p => sampleOf(p).size)));
      let slots = '';
      for (let i = 0; i < c.count; i++) slots += '<span class="f-dv-slot" style="--i:' + i + '">' + (list[i] ? art(list[i], 'f-art-dv') : '') + '</span>';
      return '<article class="f-bcard f-bcard--disco">' +
        '<div class="f-bcard-visual" data-open-builder="discovery" aria-hidden="true"><div class="f-dv"><div class="f-dv-tray" style="--n:' + c.count + '">' + slots + '</div>' +
        '<span class="f-dv-tag">' + esc(money(c.price)) + '</span></div></div>' +
        '<div class="f-bcard-body"><span class="badge badge-emerald f-bcard-badge">' + ic('drop', 14) + 'جرّب قبل ما تشتري</span>' +
        '<h3 class="f-bcard-title">طقم التجربة</h3>' +
        '<p class="f-bcard-lead">اختار <b>' + plural(c.count, 'عينة واحدة', 'عينتين', 'عينات', 'عينة') + '</b> بـ <b class="f-gold">' + esc(money(c.price)) + '</b> بس</p>' +
        '<ul class="f-bcard-points">' +
        '<li>' + ic('check', 16) + (sizes.length === 1 ? 'عينات ' + esc(sizes[0]) + ' من أي عطر يعجبك' : 'عينات صغيرة من أي عطر يعجبك') + '</li>' +
        (maxSave > 0 ? '<li>' + ic('check', 16) + 'وفّر لحد ' + esc(money(maxSave)) + ' عن شرا العينات لوحدها</li>' : '') +
        '<li>' + ic('check', 16) + 'لو عجبك… ارجع خد الإزازة الكبيرة وانت متطمن</li>' +
        (list.length < c.count ? '<li class="f-bcard-warn">' + ic('info', 16) + 'العينات المتاحة دلوقتي قليلة — كلّمنا ونجهزلك طقمك</li>' : '') + '</ul>' +
        '<button type="button" class="btn btn-gold btn-lg f-bcard-cta" data-open-builder="discovery">' + ic('sparkle', 20) + 'كوّن طقمك</button></div></article>';
    }
    function giftCard() {
      const g = giftCfg();
      const sel = Gift.color();
      const items = actives().filter(p => p.category !== 'gifts' && fullStock(p).length).sort(bySold).slice(0, 3);
      return '<article class="f-bcard f-bcard--gift">' +
        '<div class="f-bcard-visual" data-open-builder="giftbox"><div class="f-gv">' +
        '<div class="f-gv-stage" aria-hidden="true">' + Box.html({ color: sel.hex, items, mini: true, lid: 'closed' }) + '</div></div></div>' +
        '<div class="f-bcard-body"><span class="badge f-bcard-badge">' + ic('gift', 14) + 'أحلى هدية</span>' +
        '<h3 class="f-bcard-title">كوّن علبة هدية</h3>' +
        '<p class="f-bcard-lead">اختار المناسبة ولون العلبة والعطور، واكتب كارت باسم اللي بتحبه</p>' +
        '<div class="f-swatches" role="group" aria-label="ألوان العلب">' + g.colors.map(c =>
          '<button type="button" class="f-swatch" data-swatch="' + esc(c.id) + '" aria-pressed="' + (c.id === sel.id) + '" aria-label="علبة ' + esc(c.name) + '" title="' + esc(c.name) + '" style="--sw:' + c.hex + '"><span></span></button>').join('') +
        '<span class="f-swatch-name">' + esc(sel.name) + '</span></div>' +
        '<ul class="f-bcard-points">' +
        '<li>' + ic('check', 16) + 'العلبة والشريطة والكارت بـ ' + esc(money(g.price)) + '</li>' +
        '<li>' + ic('check', 16) + 'من ١ لـ ٣ عطور بالحجم اللي تختاره</li></ul>' +
        '<button type="button" class="btn btn-outline btn-lg f-bcard-cta" data-open-builder="giftbox">' + ic('gift', 20) + 'صمّم العلبة</button></div></article>';
    }
    function build() {
      root.classList.add('f-sec');
      root.setAttribute('aria-labelledby', 'f-builder-title');
      root.innerHTML = '<div class="container">' +
        '<div class="f-head f-head--center reveal">' + eyebrow('جرّب واهدي') +
        '<h2 class="section-title" id="f-builder-title">كوّن طقمك… أو <span class="gold-text">علبة هدية</span></h2>' + ORN +
        '<p class="section-sub">أكبر مشكلة في العطور أونلاين إنك مش بتشم — عشان كده عملنالك طقم تجربة وعلب هدايا على ذوقك.</p></div>' +
        '<div class="f-bcards reveal"></div></div>';
      root.addEventListener('click', e => {
        const sw = e.target.closest('[data-swatch]');
        if (sw) { syncColor(sw.getAttribute('data-swatch'), true); return; }
        const t = e.target.closest('[data-open-builder]');
        if (t) A.emit('builder:open', { mode: t.getAttribute('data-open-builder') });
      });
      built = true;
      B.reveal(root);
    }
    function render() {
      if (!root) return;
      const d = discoCfg(), g = giftCfg();
      if (!d.enabled && !g.enabled) { root.hidden = true; root.classList.add('hidden'); return; }
      root.hidden = false; root.classList.remove('hidden');
      if (!built) build();
      const wrap = $('.f-bcards', root);
      keepFocus(wrap, () => { wrap.innerHTML = (d.enabled ? discoCard() : '') + (g.enabled ? giftCard() : ''); });
      wrap.classList.toggle('f-is-single', !(d.enabled && g.enabled));
    }
    /** keep the mini box + swatches in step with the colour chosen anywhere */
    function syncColor(id, fromCard) {
      if (fromCard) Gift.setColor(id);
      if (!root) return;
      const c = giftCfg().colors.find(x => x.id === id);
      if (!c) return;
      $$('[data-swatch]', root).forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-swatch') === id)));
      const name = $('.f-swatch-name', root); if (name) name.textContent = c.name;
      Box.setColor($('.f-gv .f-bx-scene', root), c.hex);
      if (fromCard) restart($('.f-gv-stage', root), 'f-is-pop');
    }
    function call() {
      if (!root || root.hidden) { B.toast('الخدمة دي مش متاحة دلوقتي'); return; }
      root.scrollIntoView({ behavior: rm() ? 'auto' : 'smooth', block: 'start' });
      $$('.f-bcard', root).forEach(c => restart(c, 'f-is-call'));
    }
    return { render, syncColor, call };
  })();
  RENDER.builder = () => Builder.render();

  /* ================================================================== */
  /* #recent — recently viewed                                            */
  /* ================================================================== */
  const Recent = (function () {
    const root = document.getElementById('recent');
    let built = false;
    function card(p) {
      const f = famById(p.family), multi = S.fullVariants(p).length > 1;
      return '<li class="f-rcard-li"><button type="button" class="f-rcard" data-open="' + esc(p.id) + '">' +
        '<span class="f-rcard-art">' + art(p, 'f-art-rcard') + '</span>' +
        '<span class="f-rcard-body"><b class="f-rcard-name">' + esc(p.name) + '</b>' +
        (f ? '<span class="f-rcard-fam">' + dot(f.color) + esc(f.name) + '</span>' : '') +
        (S.inStock(p) ? '<span class="f-rcard-price">' + (multi ? 'من ' : '') + esc(money(S.minPrice(p))) + '</span>' : '<span class="f-rcard-out">نفدت الكمية</span>') +
        '</span></button></li>';
    }
    function build() {
      root.classList.add('f-sec');
      root.setAttribute('aria-labelledby', 'f-recent-title');
      root.innerHTML = '<div class="container">' +
        '<div class="section-head f-head reveal"><div>' + eyebrow('رجعتلك تاني') +
        '<h2 class="section-title" id="f-recent-title">شوفتهم مؤخرًا</h2><p class="section-sub">العطور اللي اتفرجت عليها — <span class="f-rcount"></span></p></div>' +
        '<div class="f-snav"><button type="button" class="icon-btn f-snav-btn" data-dir="-1" aria-label="اللي قبل">' + ic('chevron-right') + '</button>' +
        '<button type="button" class="icon-btn f-snav-btn" data-dir="1" aria-label="اللي بعد">' + ic('chevron-left') + '</button></div></div>' +
        '<ul class="f-rlist" aria-label="العطور اللي شوفتها مؤخرًا"></ul></div>';
      const list = $('.f-rlist', root);
      root.addEventListener('click', e => {
        const op = e.target.closest('[data-open]');
        if (op) { A.emit('product:open', { id: op.getAttribute('data-open') }); return; }
        const nb = e.target.closest('.f-snav-btn');
        if (nb) list.scrollBy({ left: -Number(nb.getAttribute('data-dir')) * Math.max(160, list.clientWidth * 0.8), behavior: rm() ? 'auto' : 'smooth' });
      });
      list.addEventListener('scroll', syncNav, { passive: true });
      built = true;
      B.reveal(root);
    }
    function syncNav() {
      const list = $('.f-rlist', root);
      if (!list) return;
      const max = list.scrollWidth - list.clientWidth;
      const pos = Math.abs(list.scrollLeft);
      const btns = $$('.f-snav-btn', root);
      if (btns[0]) btns[0].disabled = pos <= 2;
      if (btns[1]) btns[1].disabled = pos >= max - 2;
      $('.f-snav', root).classList.toggle('hidden', max <= 2);
    }
    function render() {
      if (!root) return;
      const list = S.recent.get().map(liveProduct).filter(Boolean).slice(0, 10);
      if (!list.length) { root.hidden = true; root.classList.add('hidden'); return; }
      root.hidden = false; root.classList.remove('hidden');
      if (!built) build();
      const ul = $('.f-rlist', root);
      keepFocus(ul, () => { ul.innerHTML = list.map(card).join(''); });
      $('.f-rcount', root).textContent = plural(list.length, 'عطر واحد', 'عطرين', 'عطور', 'عطر');
      requestAnimationFrame(syncNav);
    }
    return { render };
  })();
  RENDER.recent = () => Recent.render();

  /* ================================================================== */
  /* #testimonials — real reviews carousel                                */
  /* ================================================================== */
  const QUOTE_SVG = '<svg viewBox="0 0 48 36" aria-hidden="true" focusable="false"><path fill="currentColor" d="M0 36V22C0 10 6 2 18 0l2 5C13 7 10 12 10 18h8v18H0zm28 0V22C28 10 34 2 46 0l2 5c-7 2-10 7-10 13h8v18H28z"/></svg>';
  const Testimonials = (function () {
    const root = document.getElementById('testimonials');
    let built = false, items = [], page = 0, per = 1, pages = 1, timer = 0, hoverPause = false, userPause = false, visible = false, drag = null, suppressClick = false;

    function collect() {
      const out = [];
      actives().forEach(p => (p.reviews || []).forEach(r => {
        if (r && String(r.text || '').trim() && (Number(r.stars) || 0) >= 4) out.push({ r, p });
      }));
      out.sort((a, b) => (Number(b.r.date) || 0) - (Number(a.r.date) || 0));
      return out.slice(0, 8);
    }
    function initial(name) { const ch = Array.from(String(name || '').trim()); return ch.length ? ch[0] : '؟'; }
    function cardHTML(x, i, n) {
      const r = x.r, p = x.p;
      return '<li class="f-tcard" role="group" aria-roledescription="شريحة" aria-label="' + num(i + 1) + ' من ' + num(n) + '"><figure class="f-tfig">' +
        '<span class="f-tq">' + QUOTE_SVG + '</span>' + B.stars(Number(r.stars) || 5) +
        '<blockquote class="f-ttext">' + esc(String(r.text).trim()) + '</blockquote>' +
        '<figcaption class="f-tby"><span class="f-tavatar" aria-hidden="true">' + esc(initial(r.name)) + '</span>' +
        '<span class="f-tmeta"><b>' + esc(r.name || 'عميل') + '</b><small>' + (r.verified ? '<span class="f-verified">' + ic('check', 13) + 'اشترى فعلًا</span> · ' : '') + esc(r.date ? S.timeAgo(r.date) : '') + '</small></span></figcaption>' +
        '<button type="button" class="f-tprod" data-open="' + esc(p.id) + '">' + art(p, 'f-art-xs') + '<span>' + esc(p.name) + '</span>' + ic('arrow-left', 16) + '</button>' +
        '</figure></li>';
    }
    function computePer() { const w = root.clientWidth || window.innerWidth; return w >= 1000 ? 3 : w >= 640 ? 2 : 1; }
    function offsetFor(pg) {
      const track = $('.f-ttrack', root), first = track && track.firstElementChild;
      if (!first) return 0;
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      const startIdx = Math.max(0, Math.min(pg * per, items.length - per));
      return startIdx * (first.getBoundingClientRect().width + gap);
    }
    function apply(noAnim) {
      const track = $('.f-ttrack', root);
      if (!track) return;
      if (noAnim) track.classList.add('f-is-drag');
      track.style.transform = 'translate3d(' + offsetFor(page) + 'px,0,0)';
      if (noAnim) { void track.offsetWidth; track.classList.remove('f-is-drag'); }
      $$('.f-tdot', root).forEach((d, i) => { if (i === page) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
      const start = Math.max(0, Math.min(page * per, items.length - per));
      $$('.f-tcard', root).forEach((c, i) => {
        const vis = i >= start && i < start + per;
        c.setAttribute('aria-hidden', String(!vis));
        if (vis) c.removeAttribute('inert'); else c.setAttribute('inert', '');
      });
    }
    function goTo(pg, user) {
      page = (pg + pages) % pages;
      apply(false);
      if (user) {
        // announce position only for user-driven moves (auto-rotation stays silent)
        const pos = $('.f-tpos', root);
        if (pos) pos.textContent = 'صفحة ' + num(page + 1) + ' من ' + num(pages);
        restartTimer();
      }
    }
    function autoplayAllowed() { return !rm() && pages > 1; }
    function restartTimer() {
      clearInterval(timer); timer = 0;
      if (!autoplayAllowed() || userPause) return;
      timer = setInterval(() => {
        if (hoverPause || userPause || !visible || document.hidden || drag) return;
        goTo(page + 1, false);
      }, 6500);
    }
    function layout() {
      per = computePer();
      pages = Math.max(1, Math.ceil(items.length / per));
      if (page >= pages) page = pages - 1;
      const track = $('.f-ttrack', root);
      track.style.setProperty('--per', String(per));
      const dots = $('.f-tdots', root);
      // one card per view (phones): dots are a quiet position indicator — arrows + swipe are the
      // 44px controls. Two+ per view: few pages, so each dot is a real 44px button.
      const asButtons = per > 1;
      dots.classList.toggle('f-is-indicator', !asButtons);
      if (asButtons) dots.removeAttribute('aria-hidden'); else dots.setAttribute('aria-hidden', 'true');
      dots.innerHTML = pages > 1 ? Array.from({ length: pages }, (_, i) => asButtons
        ? '<button type="button" class="f-tdot" data-page="' + i + '" aria-label="صفحة ' + num(i + 1) + ' من ' + num(pages) + '"><span></span></button>'
        : '<span class="f-tdot"><span></span></span>').join('') : '';
      $('.f-tctrl', root).classList.toggle('hidden', pages <= 1);
      const pb = $('.f-tpause', root);
      pb.classList.toggle('hidden', !autoplayAllowed());
      apply(true);
      restartTimer();
    }
    function syncPauseBtn() {
      const pb = $('.f-tpause', root);
      pb.setAttribute('aria-pressed', String(userPause));
      pb.setAttribute('aria-label', userPause ? 'شغّل التقليب التلقائي' : 'وقّف التقليب التلقائي');
      pb.innerHTML = userPause ? '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>' : '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
    }
    function build() {
      root.classList.add('f-sec');
      root.setAttribute('aria-labelledby', 'f-test-title');
      root.innerHTML = '<div class="container">' +
        '<div class="f-head f-head--center reveal">' + eyebrow('من عملائنا') +
        '<h2 class="section-title" id="f-test-title">قالوا إيه عن <span class="gold-text">ريحتنا</span>؟</h2>' + ORN +
        '<p class="section-sub">تقييمات حقيقية من ناس جربت — دوس على اسم العطر تشوفه</p></div>' +
        '<div class="f-tcar reveal" role="region" aria-roledescription="عرض متتابع" aria-label="آراء العملاء">' +
        '<div class="f-tvp"><ul class="f-ttrack"></ul></div>' +
        '<div class="f-tctrl"><button type="button" class="icon-btn f-tarrow" data-step="-1" aria-label="التقييمات اللي قبل">' + ic('chevron-right') + '</button>' +
        '<div class="f-tdots"></div>' +
        '<button type="button" class="icon-btn f-tarrow" data-step="1" aria-label="التقييمات اللي بعد">' + ic('chevron-left') + '</button>' +
        '<button type="button" class="icon-btn f-tpause" aria-pressed="false"></button></div>' +
        '<p class="sr-only f-tpos" aria-live="polite"></p></div></div>';
      built = true;
      syncPauseBtn();
      const car = $('.f-tcar', root), vp = $('.f-tvp', root);
      root.addEventListener('click', e => {
        if (suppressClick) { suppressClick = false; e.preventDefault(); e.stopPropagation(); return; }
        const st = e.target.closest('[data-step]');
        if (st) { goTo(page + Number(st.getAttribute('data-step')), true); return; }
        const d = e.target.closest('[data-page]');
        if (d) { goTo(Number(d.getAttribute('data-page')), true); return; }
        if (e.target.closest('.f-tpause')) { userPause = !userPause; syncPauseBtn(); restartTimer(); return; }
        const op = e.target.closest('[data-open]');
        if (op) A.emit('product:open', { id: op.getAttribute('data-open') });
      }, true);
      car.addEventListener('mouseenter', () => { hoverPause = true; });
      car.addEventListener('mouseleave', () => { hoverPause = false; });
      car.addEventListener('focusin', () => { hoverPause = true; });
      car.addEventListener('focusout', e => { if (!car.contains(e.relatedTarget)) hoverPause = false; });
      car.addEventListener('keydown', e => {
        if (e.target.closest('.f-tdots, .f-tarrow') || e.target === vp) {
          if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(page + 1, true); }
          else if (e.key === 'ArrowRight') { e.preventDefault(); goTo(page - 1, true); }
        }
      });
      // swipe (touch + pen + mouse drag)
      vp.addEventListener('pointerdown', e => {
        if (pages <= 1 || (e.pointerType === 'mouse' && e.button !== 0)) return;
        drag = { x: e.clientX, y: e.clientY, id: e.pointerId, base: offsetFor(page), active: false };
      });
      vp.addEventListener('pointermove', e => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.active) {
          if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
          drag.active = true;
          try { vp.setPointerCapture(e.pointerId); } catch (er) { /* noop */ }
          $('.f-ttrack', root).classList.add('f-is-drag');
        }
        $('.f-ttrack', root).style.transform = 'translate3d(' + (drag.base + dx) + 'px,0,0)';
      });
      const end = e => {
        if (!drag || (e && e.pointerId !== drag.id)) return;
        const d = drag; drag = null;
        $('.f-ttrack', root).classList.remove('f-is-drag');
        if (!d.active) return;
        const dx = (e ? e.clientX : d.x) - d.x;
        suppressClick = Math.abs(dx) > 10;
        setTimeout(() => { suppressClick = false; }, 60);
        if (dx > 50) goTo(page + 1, true);        // RTL: dragging right reveals what comes next
        else if (dx < -50) goTo(page - 1, true);
        else apply(false);
      };
      vp.addEventListener('pointerup', end);
      vp.addEventListener('pointercancel', end);
      let rt = 0;
      window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (items.length && !root.hidden) layout(); }, 150); });
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(en => { visible = en.some(x => x.isIntersecting); }, { threshold: 0.3 }).observe(car);
      } else visible = true;
      B.reveal(root);
    }
    function render() {
      if (!root) return;
      items = collect();
      if (!items.length) { root.hidden = true; root.classList.add('hidden'); clearInterval(timer); timer = 0; return; }
      root.hidden = false; root.classList.remove('hidden');
      if (!built) build();
      const track = $('.f-ttrack', root);
      keepFocus(root, () => { track.innerHTML = items.map((x, i) => cardHTML(x, i, items.length)).join(''); });
      layout();
    }
    return { render };
  })();
  RENDER.testimonials = () => Testimonials.render();

  /* ================================================================== */
  /* #story — brand story, values, real counters                          */
  /* ================================================================== */
  const Story = (function () {
    const root = document.getElementById('story');
    let built = false, seen = false;
    const shown = { products: 0, avg: 0, reviews: 0 };
    function values() {
      const v = actives(), rs = ratingStats(v);
      return { products: v.length, avg: rs.avg, reviews: rs.count };
    }
    function flourish() {
      const id = uid('fl');
      const scroll = 'M150 20 C132 20 124 7 106 9 C90 11 86 27 97 33 C107 38 115 29 108 23';
      return '<svg class="f-flourish" viewBox="0 0 300 40" aria-hidden="true" focusable="false"><defs><linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="300" y2="0">' +
        '<stop offset="0" stop-color="#6e4f10" stop-opacity="0"/><stop offset=".28" stop-color="#c9a13b"/><stop offset=".5" stop-color="#fff4c2"/><stop offset=".72" stop-color="#c9a13b"/><stop offset="1" stop-color="#6e4f10" stop-opacity="0"/></linearGradient></defs>' +
        '<g fill="none" stroke="url(#' + id + ')" stroke-width="1.6" stroke-linecap="round"><path d="M6 20 H96"/><path d="M204 20 H294"/><path d="' + scroll + '"/><path d="' + scroll + '" transform="translate(300 0) scale(-1 1)"/></g></svg>';
    }
    function counterFmt(k) { return k === 'avg' ? (n => fmt1(n)) : (n => num(n)); }
    function setCounter(k, to, animate) {
      const elc = $('[data-count="' + k + '"]', root);
      if (!elc) return;
      const from = shown[k];
      shown[k] = to;
      if (k === 'avg' && !to) { elc.textContent = '—'; return; }
      if (animate) B.countUp(elc, to, { from, duration: 1600, format: counterFmt(k) });
      else elc.textContent = counterFmt(k)(to);
    }
    function build() {
      const s = settings();
      root.classList.add('f-sec');
      root.setAttribute('aria-labelledby', 'f-story-title');
      const wa = waHref('أهلًا، عندي سؤال عن العطور');
      const VALUES = [
        { icon: 'shield', t: 'أصلي ١٠٠٪', d: 'خامات أصلية وتركيبات مضمونة، ومن حقك تستبدل خلال ١٤ يوم.' },
        { icon: 'flower', t: 'تركيبات مختارة بعناية', d: 'كل عطر بنجربه ونختبر ثباته بنفسنا قبل ما يدخل المجموعة.' },
        { icon: 'gift', t: 'تغليف يليق بالهدية', d: 'علب فخمة بشريطة دهبي، وكارت مكتوب باسم اللي بتحبه.' },
        { icon: 'whatsapp', t: 'خدمة على الواتساب', d: 'اسأل واطلب وتابع طلبك مع حد بيرد عليك بجد.', link: true }
      ];
      root.innerHTML = '<div class="container">' +
        '<div class="f-story reveal">' +
        '<div class="f-story-orn">' + flourish() + '<span class="f-story-orn-gem">' + gem(30, true) + '</span></div>' +
        '<div class="f-story-grid"><div class="f-story-text">' + eyebrow('حكايتنا') +
        '<h2 class="section-title" id="f-story-title">ريحة عربية أصيلة… <span class="gold-text">بلمسة مصرية</span></h2>' +
        '<p class="f-story-p"><b class="f-store-name">' + esc(s.storeName || 'العربية للعطور') + '</b> بدأت من حب قديم لريحة العود والعنبر والمسك — الريحة اللي بتفكرنا بالبيت والعيد والناس اللي بنحبها. وحبينا نوصّلها لكل بيت في مصر بسعر يفرّح.</p>' +
        '<p class="f-story-p">كل عطر عندنا بنختاره وبنجرّبه بنفسنا الأول، وبنغلّفه كأنه هدية لحد غالي علينا. ومن أول سؤال لحد ما الطلب يوصل باب بيتك، إحنا معاك على الواتساب.</p></div>' +
        '<div class="f-story-mark" aria-hidden="true"><span class="f-story-ring"></span><span class="f-story-ring f-story-ring2"></span><div class="f-story-medal">' + B.logo({ variant: 'mark' }) + '</div></div></div>' +
        '<ul class="f-values">' + VALUES.map((v, i) => '<li class="f-value" style="--i:' + i + '"><span class="f-value-ic">' + ic(v.icon, 22) + '</span><h3>' + esc(v.t) + '</h3><p>' + esc(v.d) + '</p>' +
          (v.link ? '<a class="f-value-link" href="' + esc(wa) + '" target="_blank" rel="noopener">كلّمنا دلوقتي' + ic('arrow-left', 16) + '</a>' : '') + '</li>').join('') + '</ul>' +
        '<ul class="f-counters" aria-label="أرقامنا من المتجر">' +
        '<li class="f-counter"><b data-count="products">٠</b><span>عطر في المجموعة</span></li>' +
        '<li class="f-counter"><b><span data-count="avg">٠</span><span class="f-counter-star">' + ic('star', 22) + '</span></b><span>متوسط تقييم العملاء</span></li>' +
        '<li class="f-counter"><b data-count="reviews">٠</b><span>تقييم من عملائنا</span></li></ul>' +
        '</div></div>';
      built = true;
      B.reveal(root);
      const cs = $('.f-counters', root);
      const go = () => { if (seen) return; seen = true; const v = values(); setCounter('products', v.products, true); setCounter('avg', v.avg, true); setCounter('reviews', v.reviews, true); };
      if ('IntersectionObserver' in window && !rm()) {
        const io = new IntersectionObserver(en => { if (en.some(x => x.isIntersecting)) { io.disconnect(); go(); } }, { threshold: 0.4 });
        io.observe(cs);
      } else go();
    }
    function render() {
      if (!root) return;
      if (!built) { build(); return; }
      const nm = $('.f-store-name', root);
      if (nm) nm.textContent = settings().storeName || 'العربية للعطور';
      const wa = $('.f-value-link', root);
      if (wa) wa.setAttribute('href', waHref('أهلًا، عندي سؤال عن العطور'));
      if (!seen) return;
      const v = values();
      if (v.products !== shown.products) setCounter('products', v.products, true);
      if (Math.abs(v.avg - shown.avg) > 0.001) setCounter('avg', v.avg, true);
      if (v.reviews !== shown.reviews) setCounter('reviews', v.reviews, true);
    }
    return { render };
  })();
  RENDER.story = () => Story.render();

  /* ================================================================== */
  /* bus + live data                                                      */
  /* ================================================================== */
  A.on('finder:open', () => Quiz.open());
  A.on('builder:open', d => {
    d = (d && typeof d === 'object') ? d : {};
    if (d.mode === 'discovery') Disco.open(d.productId);
    else if (d.mode === 'giftbox') Gift.open(d.productId);
    else Builder.call();
  });
  S.on('products', () => schedule('finder', 'builder', 'recent', 'testimonials', 'story', 'quiz', 'disco', 'gift'));
  S.on('settings', () => schedule('builder', 'story', 'quiz', 'disco', 'gift'));
  S.on('recent', () => schedule('recent'));

  [Finder, Builder, Recent, Testimonials, Story].forEach(m => { try { m.render(); } catch (e) { console.error(e); } });
})();

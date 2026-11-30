/* =====================================================================
   العربية للعطور — Admin catalog
   Views: products (40) · offers & coupons (50) · settings (60)
   Owner: admin-catalog · CSS prefix: cat-
   Talks to the rest of the app only through Admin.register / Store / Brand.
   ===================================================================== */
(function () {
  'use strict';
  if (!window.Admin || !window.Store || !window.Brand) { console.error('admin-catalog: foundation scripts missing'); return; }

  const S = window.Store, B = window.Brand;
  const esc = S.escape;
  const I = (n, o) => B.icon(n, o);
  const $ = (sel, r) => (r || document).querySelector(sel);
  const $$ = (sel, r) => Array.from((r || document).querySelectorAll(sel));
  const clone = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
  const HEX = /^#[0-9a-f]{6}$/i;
  const NS = 'arabia:v1:';
  const QUOTA_CHARS = 5 * 1024 * 1024;
  let seq = 0;
  const nid = p => 'cat-' + (p || 'x') + '-' + (++seq);
  const reduced = () => B.reducedMotion();
  const fmtNum = n => S.fmtNum(n);
  const fmt = n => S.fmt(n);
  const nameOf = (list, id) => { const x = list.find(i => i.id === id); return x ? x.name : ''; };
  /** display-only: Latin digits → Arabic-Indic («5 مل» → «٥ مل»), like every other number on screen */
  const arDigits = s => String(s == null ? '' : s).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

  /* ================================================================== */
  /* small helpers                                                        */
  /* ================================================================== */

  /** text typed by a person → number. Accepts Arabic digits, ٫ decimals, ٬ / , thousands. NaN if not a number. */
  function toNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    const s = S.toLatinDigits(v == null ? '' : String(v)).replace(/[\s,٬]/g, '').replace(/٫/g, '.');
    return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  }
  const str = v => (v == null || (typeof v === 'number' && !isFinite(v)) ? '' : String(v));
  const clampInt = (v, lo, hi, d) => { const n = Math.round(toNum(v)); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

  /** keep a numeric text field clean while typing (Arabic digits → Latin, drop the rest), caret-safe */
  function cleanNum(el) {
    const before = el.value;
    const after = S.toLatinDigits(before).replace(/[^\d]/g, '');
    if (after === before) return;
    let pos = null;
    try { pos = el.selectionStart; } catch (e) { pos = null; }
    el.value = after;
    if (pos != null) {
      const p = S.toLatinDigits(before.slice(0, pos)).replace(/[^\d]/g, '').length;
      try { el.setSelectionRange(p, p); } catch (e) { /* not focusable right now */ }
    }
  }

  /** every Store write goes through here so a full storage (QUOTA) never throws into the UI */
  function tryWrite(fn) {
    try { return { ok: true, value: fn() }; }
    catch (e) {
      const quota = !!(e && e.code === 'QUOTA');
      B.toast(quota ? e.message : 'ماقدرناش نحفظ — ' + ((e && e.message) || 'جرّب تاني'), { type: 'error', duration: 6500 });
      return { ok: false, error: e, quota };
    }
  }

  /** Arabic-friendly search normalisation (hamza forms, taa marbuta, tashkeel, digits) */
  function normAr(s) {
    return S.toLatinDigits(String(s == null ? '' : s)).toLowerCase()
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/\s+/g, ' ').trim();
  }

  const debounce = (fn, ms) => { let t = 0; return function () { const a = arguments; clearTimeout(t); t = setTimeout(() => fn.apply(null, a), ms); }; };
  const rafOnce = fn => { let r = 0; return () => { if (r) return; r = requestAnimationFrame(() => { r = 0; fn(); }); }; };

  /** the topmost open layer (Brand.openLayer gives every layer an inline z-index) */
  function topLayer() {
    let top = null, z = -Infinity;
    $$('[aria-modal="true"]').forEach(el => {
      if (el.getAttribute('aria-hidden') === 'true') return;
      const zi = parseInt(el.style.zIndex, 10);
      const zz = isNaN(zi) ? 0 : zi;
      if (zz >= z) { z = zz; top = el; }
    });
    return top;
  }

  /** inline field error: the control carries data-err-id → the .field-error element */
  function setErr(ctrl, msg) {
    if (!ctrl) return;
    const id = ctrl.getAttribute('data-err-id');
    const box = id ? document.getElementById(id) : null;
    if (box) box.textContent = msg || '';
    ctrl.classList.toggle('invalid', !!msg);
    if (msg) ctrl.setAttribute('aria-invalid', 'true'); else ctrl.removeAttribute('aria-invalid');
  }
  function clearErrs(scope) { $$('[aria-invalid="true"], .invalid', scope).forEach(el => setErr(el, '')); }

  function focusEl(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    try { el.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); } catch (e) { /* old browsers */ }
  }
  function scrollToEl(el) {
    if (!el) return;
    try { el.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); } catch (e) { el.scrollIntoView(); }
  }
  function shake(el) { if (!el) return; el.classList.remove('cat-shake'); void el.offsetWidth; el.classList.add('cat-shake'); }
  function flash(el) { if (!el) return; el.classList.remove('cat-flash'); void el.offsetWidth; el.classList.add('cat-flash'); }

  /** KB/MB label in Arabic digits */
  function sizeLabel(chars) {
    const kb = chars / 1024;
    if (kb < 1024) return fmtNum(Math.max(1, Math.round(kb))) + ' ك.ب';
    const mb = Math.round(kb / 1024 * 10) / 10;
    return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 }).format(mb) + ' م.ب';
  }

  /** Arabic counted noun: cnt(5, N.piece) → «٥ قطع», cnt(2, N.piece) → «قطعتين», cnt(14, …) → «١٤ قطعة» */
  const N = {
    product: ['منتج', 'منتجين', 'منتجات'], piece: ['قطعة', 'قطعتين', 'قطع'], perfume: ['عطر', 'عطرين', 'عطور'],
    size: ['حجم', 'حجمين', 'أحجام'], variant: ['مقاس', 'مقاسين', 'مقاسات'], time: ['مرة', 'مرتين', 'مرات'],
    gov: ['محافظة', 'محافظتين', 'محافظات'], image: ['صورة', 'صورتين', 'صور'], order: ['طلب', 'طلبين', 'طلبات'],
    thing: ['حاجة', 'حاجتين', 'حاجات'], review: ['تقييم', 'تقييمين', 'تقييمات'], sample: ['عينة', 'عينتين', 'عينات']
  };
  function cnt(n, f) {
    n = Math.round(Number(n) || 0);
    if (n === 2) return f[1];
    if (n >= 3 && n <= 10) return fmtNum(n) + ' ' + f[2];
    return fmtNum(n) + ' ' + f[0];
  }

  /** a handler that does nothing once its root left the DOM (logout skips onLeave) */
  const live = (root, fn) => function () { if (!root || !root.isConnected) return; return fn.apply(null, arguments); };

  /** document-level shortcut that cleans itself up when its root is gone */
  function bindSaveShortcut(root, fn) {
    const h = e => {
      if (!root.isConnected) { document.removeEventListener('keydown', h); return; }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 's' || e.key === 'S' || e.code === 'KeyS')) {
        const top = topLayer();
        if (top && !root.contains(top)) return; // a dialog is on top — not ours
        e.preventDefault();
        fn();
      }
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }

  /* ================================================================== */
  /* shared components                                                    */
  /* ================================================================== */

  /**
   * Chip input (notes, praised words, gift-box occasions).
   * chipInput({id, values, placeholder, max, maxLen, suggest:()=>[...], onChange(values), label})
   */
  function chipInput(o) {
    const values = (o.values || []).slice();
    const max = o.max || 12, maxLen = o.maxLen || 32;
    const wrap = document.createElement('div');
    wrap.className = 'cat-chipin';
    wrap.innerHTML =
      '<div class="cat-chipin-box">' +
      '<ul class="cat-chipin-list" aria-label="' + esc(o.label || '') + '"></ul>' +
      '<input class="cat-chipin-input" type="text" id="' + o.id + '" autocomplete="off" enterkeyhint="enter" maxlength="' + maxLen + '"' +
      ' aria-describedby="' + o.id + '-hint' + (o.errId ? ' ' + o.errId : '') + '"' + (o.errId ? ' data-err-id="' + o.errId + '"' : '') + '>' +
      '</div>' +
      '<p class="cat-chipin-hint" id="' + o.id + '-hint">اكتب واضغط Enter أو « ، » عشان تضيف — لحد ' + fmtNum(max) + '</p>' +
      '<div class="cat-chipin-sugg" hidden></div>';
    const list = wrap.querySelector('.cat-chipin-list');
    const input = wrap.querySelector('input');
    const sugg = wrap.querySelector('.cat-chipin-sugg');
    const changed = () => { if (o.onChange) o.onChange(values.slice()); };
    function drawSugg() {
      if (!o.suggest) return;
      const q = normAr(input.value);
      const have = new Set(values.map(normAr));
      const items = values.length >= max ? [] : o.suggest().filter(s => !have.has(normAr(s)) && (!q || normAr(s).indexOf(q) >= 0)).slice(0, q ? 8 : 6);
      sugg.hidden = !items.length;
      sugg.innerHTML = items.length ? '<span class="cat-sugg-label">' + (q ? 'تقصد:' : 'مقترحات:') + '</span>' +
        items.map(s => '<button type="button" class="cat-sugg" data-s="' + esc(s) + '">' + I('plus', { size: 12 }) + '<span>' + esc(s) + '</span></button>').join('') : '';
    }
    function draw() {
      list.innerHTML = values.map((v, i) =>
        '<li class="cat-tag"><span>' + esc(v) + '</span><button type="button" class="cat-tag-x" data-i="' + i + '" aria-label="شيل «' + esc(v) + '»">' + I('close', { size: 14 }) + '</button></li>').join('');
      input.placeholder = values.length >= max ? 'وصلت للحد الأقصى' : (values.length ? 'ضيف كمان…' : (o.placeholder || ''));
      wrap.classList.toggle('is-full', values.length >= max);
      drawSugg();
    }
    function add(raw) {
      const parts = String(raw || '').split(/[,،\n؛;]+/).map(x => x.replace(/\s+/g, ' ').trim().slice(0, maxLen)).filter(Boolean);
      let added = 0, bad = false;
      parts.forEach(p => {
        if (values.length >= max || values.some(v => normAr(v) === normAr(p))) { bad = true; return; }
        values.push(p); added++;
      });
      if (added) { draw(); changed(); }
      if (bad) shake(wrap.querySelector('.cat-chipin-box'));
      return added;
    }
    input.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if (e.key === 'Enter' || e.key === ',' || e.key === '،') {
        e.preventDefault();
        if (input.value.trim()) { add(input.value); input.value = ''; drawSugg(); }
      } else if (e.key === 'Backspace' && !input.value && values.length) {
        values.pop(); draw(); changed();
      }
    });
    input.addEventListener('input', () => {
      if (/[,،\n؛;]/.test(input.value)) { add(input.value); input.value = ''; }
      drawSugg();
    });
    input.addEventListener('blur', () => { if (input.value.trim()) { add(input.value); input.value = ''; drawSugg(); } });
    wrap.addEventListener('click', e => {
      const rm = e.target.closest('button[data-i]');
      if (rm) { values.splice(Number(rm.getAttribute('data-i')), 1); draw(); changed(); input.focus(); return; }
      const sg = e.target.closest('button[data-s]');
      if (sg) { add(sg.getAttribute('data-s')); input.focus(); return; }
      if (e.target.closest('.cat-chipin-box') && !e.target.closest('button')) input.focus();
    });
    draw();
    return {
      el: wrap, input,
      get: () => values.slice(),
      set(v) { values.length = 0; (v || []).forEach(x => values.push(x)); draw(); }
    };
  }

  /** contextual save bar ("عندك تغييرات ماتحفظتش") for the offers + settings pages */
  function makeSaveBar(root, o) {
    const bar = document.createElement('div');
    bar.className = 'cat-savebar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'حفظ التغييرات');
    bar.innerHTML = '<div class="cat-savebar-in">' +
      '<span class="cat-savebar-gem" aria-hidden="true">' + B.gem({ size: 18 }) + '</span>' +
      '<p class="cat-savebar-msg" data-msg aria-live="polite"></p>' +
      '<div class="cat-savebar-actions">' +
      '<button type="button" class="btn btn-ghost btn-sm" data-sb="revert">تراجع</button>' +
      '<button type="button" class="btn btn-gold btn-sm" data-sb="save">' + I('check') + 'حفظ التغييرات</button>' +
      '</div></div>';
    root.appendChild(bar);
    bar.setAttribute('inert', '');
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-sb]');
      if (!b) return;
      if (b.getAttribute('data-sb') === 'save') o.onSave(); else o.onRevert();
    });
    return {
      el: bar,
      show(on, msg) {
        bar.classList.toggle('show', !!on);
        bar.querySelector('[data-msg]').textContent = on ? (msg || 'عندك تغييرات ماتحفظتش') : '';
        if (on) bar.removeAttribute('inert'); else bar.setAttribute('inert', '');
        root.classList.toggle('cat-has-savebar', !!on);
      }
    };
  }

  /** section nav chips (scroll — never a "#" link: the admin router owns the hash) */
  function sectionNav(items) {
    return '<nav class="cat-secnav" aria-label="أقسام الصفحة"><div class="chips">' +
      items.map(x => '<button type="button" class="chip" data-goto="' + x.id + '">' + I(x.icon, { size: 16 }) + esc(x.name) + '</button>').join('') +
      '</div></nav>';
  }

  /* ================================================================== */
  /* PRODUCTS — list                                                      */
  /* ================================================================== */
  const SORTS = [
    { id: 'new', name: 'الأحدث', fn: (a, b) => (b.createdAt || 0) - (a.createdAt || 0) },
    { id: 'sold', name: 'الأكثر مبيعًا', fn: (a, b) => (b.sold || 0) - (a.sold || 0) },
    { id: 'stock', name: 'المخزون: الأقل الأول', fn: (a, b) => S.stockTotal(a) - S.stockTotal(b) },
    { id: 'price-asc', name: 'السعر: الأقل الأول', fn: (a, b) => S.minPrice(a) - S.minPrice(b) },
    { id: 'price-desc', name: 'السعر: الأعلى الأول', fn: (a, b) => S.minPrice(b) - S.minPrice(a) },
    { id: 'name', name: 'الاسم (أ ← ي)', fn: (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar') }
  ];
  const STATUS_FILTERS = [
    { id: 'all', name: 'الكل' }, { id: 'active', name: 'ظاهر' }, { id: 'hidden', name: 'مخفي' },
    { id: 'soldout', name: 'نفد' }, { id: 'low', name: 'قرب يخلص' }
  ];
  const listState = { q: '', cat: 'all', status: 'all', sort: 'new' };
  let productsRoot = null;

  function threshold() { const n = Number(S.getSettings().lowStockThreshold); return isFinite(n) ? n : 3; }
  /** 'soldout' (nothing left) · 'low' (a size is at/below the threshold or out) · 'ok' */
  function productState(p, th) {
    const vs = p.variants || [];
    if (!vs.length || S.stockTotal(p) <= 0) return 'soldout';
    if (vs.some(v => (v.stock || 0) <= th)) return 'low';
    return 'ok';
  }
  function priceRange(p) {
    const full = S.fullVariants(p);
    const vs = full.length ? full : (p.variants || []);
    if (!vs.length) return '<span class="muted">مفيش أسعار</span>';
    const ps = vs.map(v => Number(v.price) || 0);
    const mn = Math.min.apply(null, ps), mx = Math.max.apply(null, ps);
    return mn === mx ? fmt(mn) : fmtNum(mn) + ' – ' + fmt(mx);
  }
  function lowCount() {
    try {
      const th = threshold();
      return S.getProducts({ includeInactive: true }).filter(p => productState(p, th) === 'low').length || null;
    } catch (e) { return null; }
  }

  function renderProducts(container, ctx) {
    const root = document.createElement('div');
    root.className = 'cat-page cat-products';
    container.appendChild(root);
    productsRoot = root;
    root.innerHTML =
      '<header class="cat-hero">' +
      '  <div class="cat-hero-text">' +
      '    <p class="eyebrow">' + B.gem({ size: 16 }) + 'الكتالوج</p>' +
      '    <h2 class="cat-hero-title">منتجاتك</h2>' +
      '    <p class="cat-hero-sub" data-summary></p>' +
      '  </div>' +
      '  <button class="btn btn-gold" type="button" data-act="new">' + I('plus') + 'منتج جديد</button>' +
      '</header>' +
      '<section class="kpi-grid cat-kpis" data-kpis aria-label="ملخص المخزون"></section>' +
      '<div class="cat-filters">' +
      '  <div class="chips cat-status" role="group" aria-label="فلتر حسب الحالة" data-status></div>' +
      '  <div class="toolbar cat-toolbar">' +
      '    <label class="cat-search">' + I('search') + '<span class="sr-only">دوّر على منتج</span>' +
      '      <input class="input" type="search" data-f="q" placeholder="دوّر بالاسم أو النوتة… (مثلًا: عود)" autocomplete="off" enterkeyhint="search"></label>' +
      '    <label class="cat-sel"><span class="sr-only">القسم</span><select class="select" data-f="cat"></select></label>' +
      '    <label class="cat-sel"><span class="sr-only">الترتيب</span><select class="select" data-f="sort">' +
      SORTS.map(s => '<option value="' + s.id + '">' + esc(s.name) + '</option>').join('') + '</select></label>' +
      '  </div>' +
      '  <div class="cat-resultbar"><span data-count role="status" aria-live="polite"></span>' +
      '    <button class="btn btn-ghost btn-sm" type="button" data-act="clear" hidden>' + I('close') + 'امسح الفلاتر</button></div>' +
      '</div>' +
      '<div class="cat-grid" data-grid></div>';

    const q = $('[data-f="q"]', root), catSel = $('[data-f="cat"]', root), sortSel = $('[data-f="sort"]', root);
    q.value = listState.q;
    sortSel.value = listState.sort;

    const onSearch = debounce(() => { listState.q = q.value; renderList(root, { animate: true }); }, 140);
    root.addEventListener('input', e => { if (e.target === q) onSearch(); });
    root.addEventListener('change', e => {
      const t = e.target;
      if (t === catSel) { listState.cat = t.value; renderList(root, { animate: true }); }
      else if (t === sortSel) { listState.sort = t.value; renderList(root, { animate: true }); }
      else if (t.matches('[data-act="toggle"]')) toggleActive(t.getAttribute('data-id'), t.checked, t);
    });
    root.addEventListener('click', e => {
      const t = e.target;
      const st = t.closest('[data-status-id]');
      if (st) { listState.status = st.getAttribute('data-status-id'); renderList(root, { animate: true }); return; }
      const btn = t.closest('[data-act]');
      const act = btn && btn.getAttribute('data-act');
      if (act === 'new') { openEditor(null); return; }
      if (act === 'clear') {
        Object.assign(listState, { q: '', cat: 'all', status: 'all' });
        q.value = '';
        renderList(root, { animate: true });
        q.focus();
        return;
      }
      if (act === 'edit') { openEditor(btn.getAttribute('data-id')); return; }
      if (act === 'dup') { duplicate(btn.getAttribute('data-id')); return; }
      if (act === 'del') { removeProduct(btn.getAttribute('data-id')); return; }
      if (act === 'filter-low') { listState.status = btn.getAttribute('data-to'); renderList(root, { animate: true }); scrollToEl($('.cat-filters', root)); return; }
      if (act === 'toggle' || t.closest('label, a, button, input, select')) return;
      const card = t.closest('.cat-card');
      if (card) openEditor(card.getAttribute('data-id'));
    });

    renderList(root, { animate: true, first: true });
    ctx.on('products', live(root, () => renderList(root)));
    ctx.on('settings', live(root, () => renderList(root)));

    if (ctx.params.edit) {
      if (S.getProduct(ctx.params.edit)) openEditor(ctx.params.edit);
      else { B.toast('المنتج ده مش موجود — يمكن اتمسح', { type: 'error' }); clearEditorHash(); }
    } else if (ctx.params.new) openEditor(null);
  }

  function renderList(root, opts) {
    if (!root || !root.isConnected) return;
    opts = opts || {};
    const th = threshold();
    const all = S.getProducts({ includeInactive: true });
    const states = {};
    const counts = { all: all.length, active: 0, hidden: 0, soldout: 0, low: 0 };
    all.forEach(p => {
      const st = productState(p, th);
      states[p.id] = st;
      if (p.active === false) counts.hidden++; else counts.active++;
      if (st === 'soldout') counts.soldout++;
      else if (st === 'low') counts.low++;
    });

    // remember keyboard focus across the re-render
    const ae = document.activeElement;
    const focusKey = ae && root.contains(ae) ? ae.getAttribute('data-k') : null;

    // summary + KPIs
    const pieces = all.reduce((a, p) => a + S.stockTotal(p), 0);
    const sizes = all.reduce((a, p) => a + (p.variants || []).length, 0);
    const value = all.reduce((a, p) => a + (p.variants || []).reduce((b, v) => b + (Number(v.price) || 0) * (Number(v.stock) || 0), 0), 0);
    $('[data-summary]', root).textContent = all.length
      ? cnt(all.length, N.product) + ' — ' + fmtNum(counts.active) + ' ظاهر في المتجر و' + fmtNum(counts.hidden) + ' مخفي'
      : 'لسه مفيش منتجات — ابدأ بأول عطر';
    const need = counts.low + counts.soldout;
    const kpis = $('[data-kpis]', root);
    kpis.innerHTML =
      kpi('المنتجات', fmtNum(all.length), 'ظاهر ' + fmtNum(counts.active) + ' · مخفي ' + fmtNum(counts.hidden), 'box') +
      kpi('القطع في المخزن', fmtNum(pieces), 'موزعين على ' + cnt(sizes, N.size), 'grid') +
      kpi('قيمة المخزون', fmt(value), 'بسعر البيع الحالي', 'cash') +
      '<button type="button" class="kpi cat-kpi cat-kpi-btn' + (need ? ' is-warn' : '') + '" data-act="filter-low" data-to="' + (counts.low ? 'low' : 'soldout') + '"' + (need ? '' : ' disabled') + '>' +
      '<span class="cat-kpi-ico" aria-hidden="true">' + I('alert') + '</span><span class="kpi-label">محتاج تزويد</span>' +
      '<span class="kpi-value">' + fmtNum(need) + '</span><span class="cat-kpi-sub">' + fmtNum(counts.low) + ' قرب يخلص · ' + fmtNum(counts.soldout) + ' نفد</span></button>';

    // status chips with live counts
    $('[data-status]', root).innerHTML = STATUS_FILTERS.map(f =>
      '<button type="button" class="chip cat-chip-' + f.id + '" data-status-id="' + f.id + '" aria-pressed="' + (listState.status === f.id) + '">' +
      esc(f.name) + '<span class="count">' + fmtNum(counts[f.id]) + '</span></button>').join('');

    // category select with counts
    const catSel = $('[data-f="cat"]', root);
    catSel.innerHTML = '<option value="all">كل الأقسام</option>' + S.CATEGORIES.map(c =>
      '<option value="' + c.id + '">' + esc(c.name) + ' (' + fmtNum(all.filter(p => p.category === c.id).length) + ')</option>').join('');
    catSel.value = listState.cat;

    // filter + sort
    const q = normAr(listState.q);
    const list = all.filter(p => {
      if (listState.cat !== 'all' && p.category !== listState.cat) return false;
      const st = states[p.id];
      if (listState.status === 'active' && p.active === false) return false;
      if (listState.status === 'hidden' && p.active !== false) return false;
      if (listState.status === 'soldout' && st !== 'soldout') return false;
      if (listState.status === 'low' && st !== 'low') return false;
      if (q) {
        const n = p.notes || {};
        const hay = normAr([p.name, p.tagline, nameOf(S.CATEGORIES, p.category), nameOf(S.FAMILIES, p.family)]
          .concat(n.top || [], n.heart || [], n.base || [], (p.variants || []).map(v => v.size)).join(' '));
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    const sorter = (SORTS.find(s => s.id === listState.sort) || SORTS[0]).fn;
    list.sort(sorter);

    const filtered = !!(listState.q.trim() || listState.cat !== 'all' || listState.status !== 'all');
    $('[data-count]', root).textContent = filtered
      ? 'ظاهر ' + fmtNum(list.length) + ' من ' + cnt(all.length, N.product)
      : cnt(all.length, N.product);
    $('[data-act="clear"]', root).hidden = !filtered;

    const grid = $('[data-grid]', root);
    grid.classList.toggle('cat-animate', !!opts.animate && !reduced());
    if (!all.length) {
      grid.innerHTML = '<div class="cat-empty">' + B.gem({ size: 64, sparkle: true }) +
        '<h3>لسه مفيش منتجات</h3><p>ضيف أول عطر، وهيظهر للزبون في المتجر على طول.</p>' +
        '<button type="button" class="btn btn-gold" data-act="new">' + I('plus') + 'ضيف أول منتج</button></div>';
    } else if (!list.length) {
      grid.innerHTML = '<div class="cat-empty">' + I('search') +
        '<h3>مفيش منتجات بالفلاتر دي</h3><p>جرّب كلمة تانية، أو امسح الفلاتر وابدأ من الأول.</p>' +
        '<button type="button" class="btn btn-outline" data-act="clear">امسح الفلاتر</button></div>';
    } else {
      grid.innerHTML = list.map((p, i) => cardHTML(p, th, states[p.id], i)).join('');
    }
    if (focusKey) {
      const el = root.querySelector('[data-k="' + (window.CSS && CSS.escape ? CSS.escape(focusKey) : focusKey) + '"]');
      if (el) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
    }
    if (opts.first && !reduced()) $$('.kpi-value', kpis).forEach(el => { el.classList.add('cat-pop'); });
  }

  function kpi(label, value, sub, icon) {
    return '<div class="kpi cat-kpi"><span class="cat-kpi-ico" aria-hidden="true">' + I(icon) + '</span><span class="kpi-label">' + esc(label) + '</span>' +
      '<span class="kpi-value">' + value + '</span><span class="cat-kpi-sub">' + esc(sub) + '</span></div>';
  }

  function cardHTML(p, th, st, i) {
    const id = esc(p.id);
    const name = esc(p.name || 'من غير اسم');
    const hidden = p.active === false;
    const fam = S.FAMILIES.find(f => f.id === p.family);
    const total = S.stockTotal(p);
    const flags = [];
    if (hidden) flags.push('<span class="badge badge-muted">' + I('eye', { size: 13 }) + 'مخفي</span>');
    if (st === 'soldout') flags.push('<span class="badge badge-danger">نفدت الكمية</span>');
    else if (st === 'low') flags.push('<span class="badge cat-badge-warn">قرب يخلص</span>');
    const badges = (p.badges || []).slice(0, 2).map(b => B.badgeHTML(b)).join('');
    const chips = (p.variants || []).map(v => {
      const s = Number(v.stock) || 0;
      const cls = s <= 0 ? ' is-out' : (s <= th ? ' is-low' : '');
      const label = (v.isSample ? 'عينة ' : '') + arDigits(v.size);
      return '<li class="cat-vchip' + cls + '"><span>' + esc(label) + '</span><b>' + (s <= 0 ? 'نفد' : fmtNum(s)) + '</b></li>';
    }).join('');
    return '<article class="cat-card' + (hidden ? ' is-hidden' : '') + (st === 'soldout' ? ' is-soldout' : '') + '" data-id="' + id + '" style="--i:' + Math.min(i, 14) + '">' +
      '<div class="cat-card-art">' + B.bottle(p, { label: false }) +
      '<div class="cat-card-badges">' + badges + '</div><div class="cat-card-flags">' + flags.join('') + '</div></div>' +
      '<div class="cat-card-body">' +
      '<h3 class="cat-card-name" title="' + name + '">' + name + '</h3>' +
      '<p class="cat-card-meta">' + esc(nameOf(S.CATEGORIES, p.category) || 'من غير قسم') +
      (fam ? '<span class="cat-sep" aria-hidden="true">·</span><span class="cat-dot" style="--c:' + fam.color + '"></span>' + esc(fam.name) : '') + '</p>' +
      '<div class="cat-card-row"><span class="cat-card-price">' + priceRange(p) + '</span>' +
      '<span class="cat-stock is-' + st + '">' + (total <= 0 ? 'مفيش مخزون' : total === 1 ? 'قطعة واحدة' : cnt(total, N.piece)) + '</span></div>' +
      (chips ? '<ul class="cat-vchips" aria-label="المخزون حسب الحجم">' + chips + '</ul>' : '') +
      '</div>' +
      '<footer class="cat-card-foot">' +
      '<label class="cat-switch-label"><span class="switch"><input type="checkbox" data-act="toggle" data-id="' + id + '" data-k="toggle:' + id + '"' + (hidden ? '' : ' checked') +
      ' aria-label="ظاهر في المتجر: ' + name + '"><span></span></span><span class="cat-switch-text">' + (hidden ? 'مخفي' : 'ظاهر') + '</span></label>' +
      '<div class="cat-card-actions">' +
      '<button type="button" class="btn btn-outline btn-sm" data-act="edit" data-id="' + id + '" data-k="edit:' + id + '" aria-label="تعديل ' + name + '">' + I('edit') + 'تعديل</button>' +
      '<button type="button" class="icon-btn" data-act="dup" data-id="' + id + '" data-k="dup:' + id + '" aria-label="اعمل نسخة من ' + name + '" title="نسخة">' + I('copy') + '</button>' +
      '<button type="button" class="icon-btn cat-icon-danger" data-act="del" data-id="' + id + '" data-k="del:' + id + '" aria-label="امسح ' + name + '" title="مسح">' + I('trash') + '</button>' +
      '</div></footer></article>';
  }

  function flashCard(id, focus) {
    const root = productsRoot;
    if (!root || !root.isConnected) return;
    const card = root.querySelector('.cat-card[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
    if (!card) return;
    flash(card);
    const r = card.getBoundingClientRect();
    if (r.top < 70 || r.bottom > window.innerHeight - 80) {
      try { card.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); } catch (e) { card.scrollIntoView(); }
    }
    if (focus) { const b = card.querySelector('[data-act="edit"]'); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { b.focus(); } } }
  }

  function toggleActive(id, on, input) {
    const p = S.getProduct(id);
    if (!p) return;
    const r = tryWrite(() => S.saveProduct({ id, active: on }));
    if (!r.ok) { if (input) input.checked = !on; return; }
    B.toast(on ? '«' + p.name + '» ظاهر في المتجر دلوقتي' : '«' + p.name + '» اتخفى من المتجر', { type: 'success' });
  }

  function duplicate(id) {
    const r = tryWrite(() => S.duplicateProduct(id));
    if (!r.ok || !r.value) return;
    const copy = r.value;
    if (listState.status === 'active' || listState.status === 'low' || listState.status === 'soldout') { listState.status = 'all'; renderList(productsRoot); }
    flashCard(copy.id);
    B.toast('اتعملت نسخة «' + copy.name + '» — مخفية لحد ما تراجعها', { type: 'success', duration: 6000, action: { label: 'عدّلها', onClick: () => Admin.go('products', { edit: copy.id }) } });
  }

  async function removeProduct(id) {
    const p = S.getProduct(id);
    if (!p) return;
    const ok = await Admin.confirm({
      title: 'تمسح «' + p.name + '»؟',
      message: 'هيختفي من المتجر ومن سلال العملا ومفضلتهم. هتقدر ترجّعه من الإشعار اللي هيظهر بعد المسح.',
      confirmText: 'امسح المنتج', danger: true
    });
    if (!ok) return;
    const snap = clone(S.getProduct(id) || p);
    const r = tryWrite(() => S.deleteProduct(id));
    if (!r.ok) return;
    B.toast('اتمسح «' + snap.name + '»', {
      duration: 7000,
      action: { label: 'تراجع', onClick: () => { const rr = tryWrite(() => S.saveProduct(snap)); if (rr.ok) { flashCard(snap.id, true); B.toast('رجع «' + snap.name + '» تاني', { type: 'success' }); } } }
    });
  }

  /* ================================================================== */
  /* PRODUCTS — editor                                                    */
  /* ================================================================== */
  const TABS = [
    { id: 'basic', name: 'البيانات الأساسية', short: 'الأساسي', icon: 'edit' },
    { id: 'notes', name: 'النوتات والمواصفات', short: 'النوتات', icon: 'sparkle' },
    { id: 'sizes', name: 'الأحجام والأسعار', short: 'الأسعار', icon: 'tag' },
    { id: 'look', name: 'الشكل والصورة', short: 'الشكل', icon: 'image' },
    { id: 'reviews', name: 'التقييمات', short: 'التقييمات', icon: 'star' }
  ];
  const LONGEVITY = ['', 'خفيف — حوالي ساعتين', 'معقول — ٣ لـ ٤ ساعات', 'كويس — ٥ لـ ٧ ساعات', 'ثابت — ٨ ساعات وأكتر', 'ثبات وحش — ١٢ ساعة وأكتر'];
  const SILLAGE = ['', 'قريب من الجلد', 'هادي', 'متوسط', 'فوّاح', 'فوّاح جدًا'];
  const PALETTES = [
    { name: 'ذهبي', c: ['#f3dc8b', '#7a5a14'] }, { name: 'عنبر', c: ['#f59e0b', '#7c2d12'] }, { name: 'عود', c: ['#5a2a0c', '#1e0c03'] },
    { name: 'ورد', c: ['#f472b6', '#831843'] }, { name: 'زمرد', c: ['#34d399', '#064e3b'] }, { name: 'بحر', c: ['#38bdf8', '#0c4a6e'] },
    { name: 'فانيليا', c: ['#fde68a', '#b45309'] }, { name: 'مسك', c: ['#f4efe6', '#d8cbb3'] }, { name: 'ليل', c: ['#818cf8', '#1e1b4b'] },
    { name: 'كرز', c: ['#e11d48', '#4c0519'] }
  ];
  const SIZE_PRESETS = [
    { size: '5 مل', sample: true, label: 'عينة ٥ مل' }, { size: '30 مل', label: '٣٠ مل' },
    { size: '50 مل', label: '٥٠ مل' }, { size: '100 مل', label: '١٠٠ مل' }
  ];
  const TIERS = [
    { id: 'top', name: 'الافتتاحية', hint: 'أول ريحة بتشمها — بتعيش أول ربع ساعة', ph: 'مثلًا: زعفران، برغموت' },
    { id: 'heart', name: 'قلب العطر', hint: 'بيبان بعد نص ساعة وبيفضل ساعات', ph: 'مثلًا: ورد طائفي، عود' },
    { id: 'base', name: 'القاعدة', hint: 'اللي بتفضل على الجلد لآخر اليوم', ph: 'مثلًا: عنبر، مسك' }
  ];
  const PRAISED_DEFAULTS = ['الثبات', 'الفوحان', 'الريحة', 'الفخامة', 'السعر', 'التغليف', 'النضافة', 'الانتعاش'];
  const DEF_BOTTLE = { shape: 'classic', colors: ['#d8b456', '#7a5a14'], cap: 'gold' };
  const ratingFmt = new Intl.NumberFormat('ar-EG', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  let editor = null;   // the open editor (one at a time)
  let stash = null;    // an unsaved draft kept when the route changes under an open editor
  let leaveTimer = 0;

  const arr = a => (Array.isArray(a) ? a.map(x => String(x)).filter(Boolean) : []);
  const hexOr = (h, d) => (typeof h === 'string' && HEX.test(h) ? h.toLowerCase() : d);
  const knownIds = (list, ids) => arr(ids).filter(id => list.some(x => x.id === id));

  function draftFrom(p) {
    p = p || {};
    const b = Object.assign({}, DEF_BOTTLE, p.bottle || {});
    const cols = Array.isArray(b.colors) ? b.colors : [];
    const n = p.notes || {};
    return {
      name: String(p.name || ''), tagline: String(p.tagline || ''), description: String(p.description || ''),
      category: S.CATEGORIES.some(c => c.id === p.category) ? p.category : 'unisex',
      family: S.FAMILIES.some(f => f.id === p.family) ? p.family : 'oriental',
      badges: knownIds(S.BADGES, p.badges), active: p.active !== false,
      notes: { top: arr(n.top), heart: arr(n.heart), base: arr(n.base) },
      longevity: clampInt(p.longevity, 1, 5, 3), sillage: clampInt(p.sillage, 1, 5, 3),
      seasons: knownIds(S.SEASONS, p.seasons), occasions: knownIds(S.OCCASIONS, p.occasions), praised: arr(p.praised),
      variants: (p.variants || []).map(v => ({
        key: nid('v'), orig: String(v.size == null ? '' : v.size), size: String(v.size == null ? '' : v.size),
        price: str(v.price), compareAt: v.compareAt ? str(v.compareAt) : '', stock: str(v.stock == null ? '' : v.stock), isSample: !!v.isSample
      })),
      bottle: {
        shape: S.BOTTLE_SHAPES.some(x => x.id === b.shape) ? b.shape : 'classic',
        colors: [hexOr(cols[0], DEF_BOTTLE.colors[0]), hexOr(cols[1], DEF_BOTTLE.colors[1])],
        cap: S.CAPS.some(x => x.id === b.cap) ? b.cap : 'gold'
      },
      image: typeof p.image === 'string' && p.image ? p.image : null
    };
  }
  function newDraft() {
    return draftFrom({ category: 'unisex', family: 'oriental', badges: ['new'], active: true, longevity: 3, sillage: 3,
      variants: [{ size: '50 مل', price: '', compareAt: null, stock: '', isSample: false }], bottle: DEF_BOTTLE });
  }
  /** comparable signature of a draft (numbers normalised) — drives the unsaved-changes state */
  function sig(d) {
    const n = v => { const x = toNum(v); return isFinite(x) ? x : String(v == null ? '' : v).trim(); };
    return JSON.stringify([d.name.trim(), d.tagline.trim(), d.description.trim(), d.category, d.family, d.badges.slice().sort(), d.active,
      d.notes, d.longevity, d.sillage, d.seasons.slice().sort(), d.occasions.slice().sort(), d.praised,
      d.variants.map(v => [v.size.trim(), n(v.price), n(v.compareAt), n(v.stock), !!v.isSample]), d.bottle, d.image ? d.image.length : 0]);
  }
  /** the editable fields only — reviews / rating / sold stay as Store has them (saveProduct merges) */
  function productFrom(d) {
    return {
      name: d.name.trim(), tagline: d.tagline.trim(), description: d.description.trim(),
      category: d.category, family: d.family, badges: d.badges.slice(), active: !!d.active,
      notes: { top: d.notes.top.slice(), heart: d.notes.heart.slice(), base: d.notes.base.slice() },
      longevity: Number(d.longevity) || 3, sillage: Number(d.sillage) || 3,
      seasons: d.seasons.slice(), occasions: d.occasions.slice(), praised: d.praised.slice(),
      variants: d.variants.map(v => {
        const price = toNum(v.price), cmp = toNum(v.compareAt), stock = toNum(v.stock);
        return {
          size: v.size.trim(), price: isFinite(price) ? Math.round(price) : 0,
          compareAt: isFinite(cmp) && cmp > 0 ? Math.round(cmp) : null,
          stock: isFinite(stock) ? Math.max(0, Math.floor(stock)) : 0, isSample: !!v.isSample
        };
      }),
      bottle: { shape: d.bottle.shape, colors: d.bottle.colors.filter(c => HEX.test(c)).slice(0, 2), cap: d.bottle.cap },
      image: d.image || null
    };
  }
  function validateDraft(d) {
    const errs = [];
    const add = (tab, field, msg) => errs.push({ tab, field, msg });
    const name = d.name.trim();
    if (!name) add('basic', 'name', 'اكتب اسم العطر');
    else if (name.length < 2) add('basic', 'name', 'الاسم قصير أوي');
    if (!d.variants.length) add('sizes', 'variants', 'لازم يبقى فيه حجم واحد على الأقل بسعره ومخزونه');
    const seen = {};
    d.variants.forEach(v => {
      const f = x => 'v:' + v.key + ':' + x;
      const size = v.size.trim();
      if (!size) add('sizes', f('size'), 'اكتب الحجم (مثلًا 50 مل)');
      else { const k = normAr(size); if (seen[k]) add('sizes', f('size'), 'الحجم ده متكرر'); seen[k] = true; }
      const price = toNum(v.price);
      if (!String(v.price).trim()) add('sizes', f('price'), 'اكتب السعر');
      else if (!isFinite(price) || price <= 0) add('sizes', f('price'), 'السعر لازم يبقى رقم أكبر من صفر');
      else if (price > 1000000) add('sizes', f('price'), 'السعر ده كبير أوي');
      if (String(v.compareAt).trim()) {
        const c = toNum(v.compareAt);
        if (!isFinite(c)) add('sizes', f('compareAt'), 'اكتب رقم، أو سيبه فاضي');
        else if (c > 0 && isFinite(price) && c <= price) add('sizes', f('compareAt'), 'لازم يبقى أكبر من السعر الحالي عشان يبان خصم');
      }
      const st = toNum(v.stock);
      if (!String(v.stock).trim()) add('sizes', f('stock'), 'اكتب الكمية (ولو صفر)');
      else if (!isFinite(st) || !Number.isInteger(st)) add('sizes', f('stock'), 'الكمية لازم تبقى رقم صحيح');
      else if (st > 100000) add('sizes', f('stock'), 'الكمية دي كبيرة أوي');
    });
    return errs;
  }

  function clearEditorHash() {
    const h = location.hash || '';
    if (/^#\/products\?/.test(h) && /[?&](edit|new)=/.test(h)) { try { history.replaceState(null, '', '#/products'); } catch (e) { /* sandboxed */ } }
  }

  /** route change under an open editor: keep a dirty draft, close quietly, offer to come back */
  function editorOnLeave() {
    const ed = editor;
    if (!ed) return;
    if (!ed.closed && ed.isDirty()) {
      stash = {
        key: ed.key, draft: clone(ed.draft), initial: clone(ed.initial), baseStock: clone(ed.baseStock),
        baseUpdatedAt: ed.baseUpdatedAt, tab: ed.tab, name: ed.draft.name.trim() || 'منتج جديد', toastShown: false
      };
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(() => {
        if (!stash) return;
        stash.toastShown = true;
        const k = stash.key;
        B.toast('سيبت تعديلات على «' + stash.name + '» من غير حفظ', {
          duration: 9000, action: { label: 'كمّل التعديل', onClick: () => Admin.go('products', k === 'new' ? { new: 1 } : { edit: k }) }
        });
      }, 150);
    }
    ed.forceClose();
  }

  function suggestionsFrom(getter, extra) {
    const freq = {};
    S.getProducts({ includeInactive: true }).forEach(p => getter(p).forEach(x => { if (x) freq[x] = (freq[x] || 0) + 1; }));
    (extra || []).forEach(x => { if (!freq[x]) freq[x] = 0.5; });
    return Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
  }

  function pyramidIcon(level) {
    const bands = ['M16 3 L20.85 12 L11.15 12 Z', 'M11.15 12 L20.85 12 L25.42 20.5 L6.58 20.5 Z', 'M6.58 20.5 L25.42 20.5 L30 29 L2 29 Z'];
    return '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" focusable="false">' + bands.map((d, i) =>
      '<path d="' + d + '" fill="' + (i === level ? '#e3c25e' : 'rgba(216,180,86,.14)') + '" stroke="rgba(243,220,139,.55)" stroke-width=".8" stroke-linejoin="round"/>').join('') + '</svg>';
  }

  function textField(o) {
    const errId = o.id + '-err';
    const desc = errId + (o.hint ? ' ' + o.id + '-hint' : '');
    const common = ' id="' + o.id + '" data-field="' + o.field + '" maxlength="' + o.max + '" placeholder="' + esc(o.ph || '') + '" data-err-id="' + errId + '" aria-describedby="' + desc + '"' + (o.req ? ' aria-required="true"' : '');
    const ctrl = o.textarea
      ? '<textarea class="textarea"' + common + ' rows="5">' + esc(o.value) + '</textarea>'
      : '<input class="input" type="text" autocomplete="off"' + common + ' value="' + esc(o.value) + '">';
    return '<div class="field cat-field">' +
      '<div class="cat-label-row"><label for="' + o.id + '">' + esc(o.label) + (o.req ? ' <b class="cat-req" aria-hidden="true">*</b>' : '') + '</label>' +
      '<span class="cat-count" data-count-for="' + o.field + '" aria-hidden="true">' + fmtNum(String(o.value || '').length) + ' / ' + fmtNum(o.max) + '</span></div>' +
      ctrl + (o.hint ? '<p class="cat-hint" id="' + o.id + '-hint">' + esc(o.hint) + '</p>' : '') +
      '<p class="field-error" id="' + errId + '"></p></div>';
  }
  function choiceGroup(o) {
    const sel = new Set(o.value || []);
    const attr = o.type === 'radio' ? 'data-radio' : 'data-check';
    return '<fieldset class="cat-fieldset"><legend class="cat-legend">' + esc(o.legend) + '</legend>' +
      (o.hint ? '<p class="cat-hint">' + esc(o.hint) + '</p>' : '') +
      '<div class="cat-choices' + (o.cls ? ' ' + o.cls : '') + '">' + o.items.map(it =>
        '<label class="cat-choice"><input type="' + o.type + '" name="' + o.name + '" value="' + esc(it.id) + '" ' + attr + '="' + o.field + '"' + (sel.has(it.id) ? ' checked' : '') + '>' +
        '<span>' + (it.dot ? '<i class="cat-dot" style="--c:' + it.dot + '"></i>' : '') + (it.icon ? I(it.icon, { size: 16 }) : '') + esc(it.label) + '</span></label>').join('') +
      '</div>' + (o.after || '') + '</fieldset>';
  }
  function slider(e, field, label, value, labels, tone) {
    const id = e + '-' + field;
    return '<div class="cat-slider cat-slider-' + tone + '">' +
      '<div class="cat-slider-head"><label for="' + id + '">' + esc(label) + '</label><output for="' + id + '" data-out="' + field + '">' + esc(labels[value]) + '</output></div>' +
      '<input type="range" class="cat-range" id="' + id + '" min="1" max="5" step="1" value="' + value + '" data-range="' + field + '" aria-valuetext="' + esc(labels[value]) + '" style="--f:' + ((value - 1) / 4) + '">' +
      '<div class="cat-ticks" aria-hidden="true">' + [1, 2, 3, 4, 5].map(i => '<span' + (i <= value ? ' class="on"' : '') + '>' + fmtNum(i) + '</span>').join('') + '</div>' +
      '</div>';
  }
  function colorField(e, i, label, value) {
    const id = e + '-c' + i;
    return '<div class="cat-color"><label class="cat-legend" for="' + id + '-hex">' + esc(label) + '</label><div class="cat-color-row">' +
      '<span class="cat-swatch" style="--sw:' + esc(value) + '"><input type="color" id="' + id + '" value="' + esc(value) + '" data-color="' + i + '" aria-label="اختار لون ' + esc(label) + '"></span>' +
      '<input class="input ltr cat-hex" id="' + id + '-hex" type="text" maxlength="7" value="' + esc(value) + '" data-hex="' + i + '" spellcheck="false" autocomplete="off" data-err-id="' + id + '-err" aria-describedby="' + id + '-err">' +
      '</div><p class="field-error" id="' + id + '-err"></p></div>';
  }

  function paneBasic(ed) {
    const e = ed.eid, d = ed.draft;
    const fam = S.FAMILIES.find(f => f.id === d.family);
    return '<div class="cat-form">' +
      textField({ id: e + '-name', field: 'name', label: 'اسم العطر', req: true, max: 60, value: d.name, ph: 'مثلًا: سلطان العود' }) +
      '<p class="cat-warn" data-dupname hidden>' + I('info', { size: 16 }) + '<span>فيه منتج تاني بنفس الاسم — ممكن يلخبط الزبون</span></p>' +
      textField({ id: e + '-tagline', field: 'tagline', label: 'سطر قصير تحت الاسم', max: 90, value: d.tagline, ph: 'مثلًا: هيبة العود الكمبودي في رشّة', hint: 'جملة شاعرية بتشد الزبون — بتظهر في كارت المنتج' }) +
      textField({ id: e + '-desc', field: 'description', label: 'الوصف', max: 800, value: d.description, ph: 'احكي عن العطر: بيبدأ بإيه، قلبه إيه، وبيقفل على إيه… ويناسب مين', textarea: true }) +
      choiceGroup({ name: e + '-cat', field: 'category', legend: 'القسم', type: 'radio', items: S.CATEGORIES.map(c => ({ id: c.id, label: c.name, icon: c.icon })), value: [d.category] }) +
      choiceGroup({ name: e + '-fam', field: 'family', legend: 'العائلة العطرية', type: 'radio', items: S.FAMILIES.map(f => ({ id: f.id, label: f.name, dot: f.color })), value: [d.family],
        after: '<p class="cat-hint cat-famdesc" data-famdesc>' + esc(fam ? fam.desc : '') + '</p>' }) +
      choiceGroup({ name: e + '-badges', field: 'badges', legend: 'شارات على الكارت', type: 'checkbox', items: S.BADGES.map(b => ({ id: b.id, label: b.name })), value: d.badges, hint: 'شارة أو اتنين بالكتير — الكتير بيضيّع قيمتها' }) +
      '<div class="cat-toggle-row"><div><b id="' + e + '-act-l">ظاهر في المتجر</b><p class="cat-hint">لو قفلته، المنتج بيختفي من المتجر بس بيفضل محفوظ هنا.</p></div>' +
      '<label class="switch"><input type="checkbox" data-bool="active" aria-labelledby="' + e + '-act-l"' + (d.active ? ' checked' : '') + '><span></span></label></div>' +
      '</div>';
  }
  function paneNotes(ed) {
    const e = ed.eid, d = ed.draft;
    return '<div class="cat-form">' +
      '<section class="cat-block"><h4 class="cat-block-title">' + I('sparkle') + 'هرم النوتات</h4>' +
      '<p class="cat-hint">الزبون مش بيشم أونلاين — النوتات هي اللي بتوصفله الريحة. اكتب النوتة واضغط Enter.</p>' +
      '<div class="cat-pyramid">' + TIERS.map((t, i) =>
        '<div class="cat-tier cat-tier-' + t.id + '"><div class="cat-tier-head"><span class="cat-tier-ico">' + pyramidIcon(i) + '</span>' +
        '<div><label class="cat-tier-name" for="' + e + '-n-' + t.id + '">' + t.name + '</label><p class="cat-hint">' + t.hint + '</p></div></div>' +
        '<div data-chips="notes.' + t.id + '"></div></div>').join('') + '</div></section>' +
      '<section class="cat-block"><h4 class="cat-block-title">' + I('clock') + 'الثبات والفوحان</h4>' +
      slider(e, 'longevity', 'الثبات', d.longevity, LONGEVITY, 'gold') +
      slider(e, 'sillage', 'الفوحان', d.sillage, SILLAGE, 'emerald') + '</section>' +
      choiceGroup({ name: e + '-seasons', field: 'seasons', legend: 'يناسب أنهي موسم؟', type: 'checkbox', items: S.SEASONS.map(s => ({ id: s.id, label: s.name, icon: s.icon })), value: d.seasons }) +
      choiceGroup({ name: e + '-occ', field: 'occasions', legend: 'يتحط إمتى؟', type: 'checkbox', items: S.OCCASIONS.map(s => ({ id: s.id, label: s.name })), value: d.occasions }) +
      '<section class="cat-block"><h4 class="cat-block-title">' + I('heart') + '<label for="' + e + '-praised">العملاء بيمدحوه في</label></h4>' +
      '<p class="cat-hint">كلمات قصيرة بتظهر تحت التقييم: «العملاء بيمدحوه في: الثبات، الفخامة».</p><div data-chips="praised"></div></section>' +
      '</div>';
  }
  function paneSizes(ed) {
    const e = ed.eid;
    return '<div class="cat-form">' +
      '<div><h4 class="cat-block-title">' + I('tag') + 'الأحجام والأسعار</h4>' +
      '<p class="cat-hint">كل حجم بسعره ومخزونه. «قبل الخصم» اختياري — لو كتبته، الزبون هيشوف السعر القديم مشطوب ونسبة الخصم.</p></div>' +
      '<div class="cat-variants" data-variants></div>' +
      '<p class="field-error" id="' + e + '-variants-err" data-err-box="variants"></p>' +
      '<div class="cat-vadd"><button type="button" class="btn btn-outline btn-sm" data-act="v-add">' + I('plus') + 'حجم جديد</button>' +
      '<div class="cat-presets" data-presets role="group" aria-label="أحجام جاهزة"></div></div>' +
      '<div class="cat-sample-tip" data-sampletip hidden>' + B.gem({ size: 26 }) +
      '<div><b>ضيف عينة ٥ مل</b><p>العينات أقوى أداة بيع للعطور أونلاين: الزبون بيجرّب الأول، وبعدين بياخد الإزازة الكبيرة.</p></div>' +
      '<button type="button" class="btn btn-emerald btn-sm" data-act="v-preset" data-size="5 مل" data-sample="1">' + I('plus') + 'ضيف عينة</button></div>' +
      '<div class="cat-vsummary" data-vsummary aria-live="polite"></div>' +
      '</div>';
  }
  function paneLook(ed) {
    const e = ed.eid, d = ed.draft;
    return '<div class="cat-form">' +
      '<p class="cat-note" data-imgnote' + (d.image ? '' : ' hidden') + '>' + I('info', { size: 16 }) + '<span>عندك صورة مرفوعة — المتجر هيعرض الصورة بدل رسمة الإزازة.</span></p>' +
      '<section class="cat-block"><h4 class="cat-block-title" id="' + e + '-shape-l">' + I('sparkle') + 'شكل الإزازة</h4>' +
      '<div class="cat-shapes" role="radiogroup" aria-labelledby="' + e + '-shape-l">' + S.BOTTLE_SHAPES.map(s =>
        '<label class="cat-shape"><input type="radio" name="' + e + '-shape" value="' + s.id + '" data-radio="bottle.shape"' + (d.bottle.shape === s.id ? ' checked' : '') + '>' +
        '<span class="cat-shape-art" aria-hidden="true" data-shape-art="' + s.id + '"></span><span class="cat-shape-name">' + esc(s.name) + '</span>' +
        '<i class="cat-shape-check" aria-hidden="true">' + I('check', { size: 13, stroke: 2.6 }) + '</i></label>').join('') + '</div></section>' +
      '<section class="cat-block"><h4 class="cat-block-title">' + I('drop') + 'لون العطر</h4>' +
      '<div class="cat-colors">' + colorField(e, 0, 'فوق (الفاتح)', d.bottle.colors[0]) + colorField(e, 1, 'تحت (الغامق)', d.bottle.colors[1]) + '</div>' +
      '<div class="cat-palettes" role="group" aria-label="ألوان جاهزة">' + PALETTES.map((p, i) =>
        '<button type="button" class="cat-palette" data-act="palette" data-i="' + i + '" aria-label="ألوان ' + p.name + '">' +
        '<i style="background:linear-gradient(160deg,' + p.c[0] + ' 0 48%,' + p.c[1] + ' 52% 100%)"></i><span>' + p.name + '</span></button>').join('') + '</div></section>' +
      '<fieldset class="cat-fieldset"><legend class="cat-legend">الغطا</legend><div class="cat-choices cat-caps">' + S.CAPS.map(c =>
        '<label class="cat-choice"><input type="radio" name="' + e + '-cap" value="' + c.id + '" data-radio="bottle.cap"' + (d.bottle.cap === c.id ? ' checked' : '') + '>' +
        '<span><i class="cat-cap-sw cat-cap-' + c.id + '" aria-hidden="true"></i>' + esc(c.name) + '</span></label>').join('') + '</div></fieldset>' +
      '<section class="cat-block"><h4 class="cat-block-title">' + I('image') + 'صورة حقيقية للمنتج <small class="cat-muted">(اختياري)</small></h4>' +
      '<div class="cat-drop" data-drop></div><input type="file" accept="image/*" data-file hidden aria-hidden="true" tabindex="-1"></section>' +
      '</div>';
  }

  function openEditor(id, opts) {
    opts = opts || {};
    if (editor) editorOnLeave();   // never drop a dirty draft silently
    const product = id ? S.getProduct(id) : null;
    if (id && !product) { B.toast('المنتج ده مش موجود — يمكن اتمسح', { type: 'error' }); clearEditorHash(); return; }
    const key = id || 'new';
    const ed = {
      id: id || null, key, eid: nid('ed'), tab: 'basic', saving: false, closed: false, asking: false,
      draft: null, initial: null, baseStock: {}, baseUpdatedAt: product ? (product.updatedAt || 0) : 0,
      offs: [], hash: '', pvVariant: null, artKeys: {}, imgInfo: null, chips: {}, deleted: false
    };
    let restoredNotice = false;
    if (stash && stash.key === key) {
      ed.draft = stash.draft; ed.initial = stash.initial; ed.baseStock = stash.baseStock || {};
      ed.baseUpdatedAt = stash.baseUpdatedAt || ed.baseUpdatedAt; ed.tab = stash.tab || 'basic';
      restoredNotice = stash.toastShown;
      stash = null;
      clearTimeout(leaveTimer);
    } else {
      ed.draft = product ? draftFrom(product) : newDraft();
      ed.initial = clone(ed.draft);
      if (product) (product.variants || []).forEach(v => { ed.baseStock[v.size] = Number(v.stock) || 0; });
    }
    if (opts.tab) ed.tab = opts.tab;
    const d = () => ed.draft;
    const e = ed.eid;
    ed.noteSugg = suggestionsFrom(p => { const n = p.notes || {}; return [].concat(n.top || [], n.heart || [], n.base || []); });
    ed.praisedSugg = suggestionsFrom(p => p.praised || [], PRAISED_DEFAULTS);

    const panel = Admin.panel({ title: product ? 'تعديل: ' + product.name : 'منتج جديد', side: 'drawer', size: 'lg' });
    panel.el.classList.add('cat-editor');
    ed.panel = panel;
    editor = ed;
    const P = panel.el;
    const q = s => P.querySelector(s);

    ed.hash = '#/products?' + (ed.id ? 'edit=' + encodeURIComponent(ed.id) : 'new=1');
    if (location.hash !== ed.hash) { try { history.replaceState(null, '', ed.hash); } catch (err) { /* sandboxed */ } }

    panel.body.innerHTML =
      '<div class="cat-ed">' +
      '<div class="cat-ed-main">' +
      '<div class="cat-ed-top">' +
      '<div class="cat-strip" data-strip>' +
      '<span class="cat-strip-art" data-stripart aria-hidden="true"></span>' +
      '<div class="cat-strip-text"><b data-stripname></b><span data-stripmeta></span></div>' +
      '<button type="button" class="btn btn-ghost btn-sm cat-strip-btn" data-act="pv-toggle" aria-expanded="false" aria-controls="' + e + '-pvwrap">' + I('eye') + '<span>معاينة</span></button>' +
      '</div>' +
      '<div class="tabs cat-ed-tabs" role="tablist" aria-label="أقسام المنتج">' + TABS.map(t =>
        '<button type="button" role="tab" class="tab cat-tab" id="' + e + '-t-' + t.id + '" aria-controls="' + e + '-p-' + t.id + '" data-tab="' + t.id + '"' +
        ' aria-selected="' + (t.id === ed.tab) + '" tabindex="' + (t.id === ed.tab ? 0 : -1) + '">' + I(t.icon, { size: 16 }) +
        '<span class="cat-tab-full">' + t.name + '</span><span class="cat-tab-short">' + t.short + '</span>' +
        '<em class="cat-tab-count" data-tabcount="' + t.id + '"></em><i class="cat-tab-err" aria-hidden="true"></i><span class="sr-only" data-taberr="' + t.id + '"></span></button>').join('') +
      '</div></div>' +
      '<div class="cat-ed-pvwrap" id="' + e + '-pvwrap" data-pvwrap hidden><div class="cat-pv" data-pv="inline"></div></div>' +
      '<div class="cat-ed-notices" data-notices></div>' +
      TABS.map(t => '<section class="cat-ed-pane" role="tabpanel" id="' + e + '-p-' + t.id + '" aria-labelledby="' + e + '-t-' + t.id + '" tabindex="0" data-pane="' + t.id + '"' + (t.id === ed.tab ? '' : ' hidden') + '>' +
        (t.id === 'basic' ? paneBasic(ed) : t.id === 'notes' ? paneNotes(ed) : t.id === 'sizes' ? paneSizes(ed) : t.id === 'look' ? paneLook(ed) :
          '<div class="cat-reviews" data-reviews></div>') + '</section>').join('') +
      '</div>' +
      '<aside class="cat-ed-aside" aria-label="معاينة المنتج زي ما الزبون هيشوفه"><div class="cat-pv" data-pv="aside"></div></aside>' +
      '</div>';
    panel.showFoot(
      '<div class="cat-ed-foot">' +
      '<p class="cat-dirty" data-dirty aria-live="polite"></p>' +
      '<div class="cat-ed-foot-btns"><button type="button" class="btn btn-ghost" data-act="cancel">إلغاء</button>' +
      '<button type="button" class="btn btn-gold" data-act="save" title="Ctrl + S">' + I('check') + (ed.id ? 'حفظ التعديلات' : 'حفظ المنتج') + '</button></div>' +
      '</div>');

    /* ---------- chip inputs ---------- */
    const allNotes = () => new Set([].concat(d().notes.top, d().notes.heart, d().notes.base).map(normAr));
    TIERS.forEach(t => {
      const c = chipInput({
        id: e + '-n-' + t.id, values: d().notes[t.id], placeholder: t.ph, max: 8, maxLen: 30, label: 'نوتات ' + t.name,
        suggest: () => ed.noteSugg.filter(s => !allNotes().has(normAr(s))),
        onChange: v => { d().notes[t.id] = v; touch(); }
      });
      q('[data-chips="notes.' + t.id + '"]').appendChild(c.el);
      ed.chips['notes.' + t.id] = c;
    });
    const pc = chipInput({
      id: e + '-praised', values: d().praised, placeholder: 'مثلًا: الثبات، الفخامة', max: 6, maxLen: 24, label: 'العملاء بيمدحوه في',
      suggest: () => ed.praisedSugg, onChange: v => { d().praised = v; touch(); }
    });
    q('[data-chips="praised"]').appendChild(pc.el);
    ed.chips.praised = pc;

    /* ---------- state helpers ---------- */
    ed.isDirty = () => sig(ed.draft) !== sig(ed.initial);
    const th = () => threshold();
    const schedulePreview = rafOnce(() => { if (!ed.closed) renderPreview(); });
    function touch() { schedulePreview(); updateDirty(); updateTabCounts(); }
    function updateDirty() {
      const dirty = ed.isDirty();
      const el = q('[data-dirty]');
      if (!el) return;
      el.classList.toggle('on', dirty);
      el.innerHTML = dirty ? '<i aria-hidden="true"></i>فيه تعديلات ماتحفظتش' : (ed.id ? I('check', { size: 15 }) + 'مفيش تعديلات' : '');
    }
    function updateTabCounts() {
      const n = d().notes.top.length + d().notes.heart.length + d().notes.base.length;
      const set = (id, v) => { const el = q('[data-tabcount="' + id + '"]'); if (el) el.textContent = v ? fmtNum(v) : ''; };
      set('notes', n);
      set('sizes', d().variants.length);
      const fresh = ed.id ? S.getProduct(ed.id) : null;
      set('reviews', fresh ? (fresh.reviews || []).length : 0);
    }

    /* ---------- tabs ---------- */
    function switchTab(id, focusTab) {
      if (!TABS.some(t => t.id === id)) return;
      ed.tab = id;
      $$('[data-tab]', P).forEach(b => {
        const on = b.getAttribute('data-tab') === id;
        b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; b.classList.toggle('active', on);
      });
      $$('[data-pane]', P).forEach(p => { p.hidden = p.getAttribute('data-pane') !== id; });
      if (focusTab) { const b = q('[data-tab="' + id + '"]'); if (b) b.focus(); }
      const tabBtn = q('[data-tab="' + id + '"]');
      if (tabBtn && tabBtn.scrollIntoView) { try { tabBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* noop */ } }
      if (panel.body.scrollTop > 0) panel.body.scrollTop = 0;
      if (id === 'reviews') renderReviews();
    }

    /* ---------- variants ---------- */
    function vByKey(k) { return d().variants.find(v => v.key === k); }
    function variantRow(v, i, n) {
      const fid = f => e + '-v-' + v.key + '-' + f;
      const err = f => ' data-err-id="' + fid(f) + '-err" aria-describedby="' + fid(f) + '-err"';
      const num = (f, label, ph, suffix) => '<div class="field cat-field cat-vf-' + f + '"><label for="' + fid(f) + '">' + label + '</label>' +
        '<div class="cat-affix"><input class="input ltr" id="' + fid(f) + '" type="text" inputmode="numeric" autocomplete="off" data-vf="' + f + '" value="' + esc(v[f]) + '" placeholder="' + ph + '"' + err(f) + '>' +
        '<span class="cat-affix-txt" aria-hidden="true">' + suffix + '</span></div><p class="field-error" id="' + fid(f) + '-err"></p></div>';
      return '<div class="cat-vrow' + (v.isSample ? ' is-sample' : '') + '" data-key="' + v.key + '" role="group" aria-label="الحجم رقم ' + fmtNum(i + 1) + '">' +
        '<div class="cat-vrow-head"><span class="cat-vrow-num" aria-hidden="true">' + fmtNum(i + 1) + '</span>' +
        '<b class="cat-vrow-title" data-vtitle>' + esc(arDigits(v.size.trim()) || 'حجم جديد') + '</b><span class="cat-vrow-badges" data-vbadges></span>' +
        '<div class="cat-vrow-tools">' +
        '<button type="button" class="icon-btn cat-ib" data-act="v-up" aria-label="قدّم الحجم ده"' + (i === 0 ? ' disabled' : '') + '>' + I('chevron-down', { size: 18 }) + '</button>' +
        '<button type="button" class="icon-btn cat-ib cat-ib-down" data-act="v-down" aria-label="أخّر الحجم ده"' + (i === n - 1 ? ' disabled' : '') + '>' + I('chevron-down', { size: 18 }) + '</button>' +
        '<button type="button" class="icon-btn cat-ib cat-icon-danger" data-act="v-del" aria-label="امسح الحجم ده">' + I('trash', { size: 18 }) + '</button>' +
        '</div></div>' +
        '<div class="cat-vrow-grid">' +
        '<div class="field cat-field cat-vf-size"><label for="' + fid('size') + '">الحجم</label><input class="input" id="' + fid('size') + '" type="text" maxlength="24" autocomplete="off" data-vf="size" value="' + esc(v.size) + '" placeholder="مثلًا: 50 مل"' + err('size') + '><p class="field-error" id="' + fid('size') + '-err"></p></div>' +
        num('price', 'السعر', '0', 'ج.م') +
        num('compareAt', 'قبل الخصم', 'اختياري', 'ج.م') +
        '<div class="field cat-field cat-vf-stock"><label for="' + fid('stock') + '">المخزون</label><div class="cat-stepper">' +
        '<button type="button" class="cat-step" data-act="v-step" data-d="1" aria-label="زوّد المخزون واحد">' + I('plus', { size: 16 }) + '</button>' +
        '<input class="input ltr" id="' + fid('stock') + '" type="text" inputmode="numeric" autocomplete="off" data-vf="stock" value="' + esc(v.stock) + '" placeholder="0"' + err('stock') + '>' +
        '<button type="button" class="cat-step" data-act="v-step" data-d="-1" aria-label="قلّل المخزون واحد">' + I('minus', { size: 16 }) + '</button>' +
        '</div><p class="field-error" id="' + fid('stock') + '-err"></p></div>' +
        '</div>' +
        '<label class="cat-check"><input type="checkbox" data-vf="isSample"' + (v.isSample ? ' checked' : '') + '><span class="cat-check-box" aria-hidden="true">' + I('check', { size: 14, stroke: 2.6 }) + '</span>' +
        '<span>دي عينة <small class="cat-muted">— بتظهر للزبون «عينة» وتدخل في طقم التجربة</small></span></label>' +
        '</div>';
    }
    function renderVariants() {
      const vs = d().variants;
      const box = q('[data-variants]');
      box.innerHTML = vs.length ? vs.map((v, i) => variantRow(v, i, vs.length)).join('')
        : '<div class="cat-empty cat-empty-sm">' + I('tag') + '<h3>مفيش أحجام لسه</h3><p>ضيف حجم واحد على الأقل بسعره ومخزونه.</p></div>';
      vs.forEach(updateVRow);
      updateSizesMeta();
    }
    function updateVRow(v) {
      const row = q('.cat-vrow[data-key="' + v.key + '"]');
      if (!row) return;
      const price = toNum(v.price), cmp = toNum(v.compareAt), st = toNum(v.stock);
      const off = isFinite(price) && isFinite(cmp) && price > 0 && cmp > price ? Math.round((1 - price / cmp) * 100) : 0;
      let b = '';
      if (v.isSample) b += '<span class="badge badge-emerald">عينة</span>';
      if (off) b += '<span class="price-off">-' + fmtNum(off) + '٪</span>';
      if (String(v.stock).trim() !== '' && isFinite(st)) b += st <= 0 ? '<span class="badge badge-danger">نفد</span>' : (st <= th() ? '<span class="badge cat-badge-warn">قرب يخلص</span>' : '');
      row.querySelector('[data-vbadges]').innerHTML = b;
      row.querySelector('[data-vtitle]').textContent = arDigits(v.size.trim()) || 'حجم جديد';
      row.classList.toggle('is-sample', !!v.isSample);
    }
    function updateSizesMeta() {
      const vs = d().variants;
      const have = new Set(vs.map(v => normAr(v.size)));
      q('[data-presets]').innerHTML = SIZE_PRESETS.filter(p => !have.has(normAr(p.size))).map(p =>
        '<button type="button" class="chip cat-preset" data-act="v-preset" data-size="' + esc(p.size) + '"' + (p.sample ? ' data-sample="1"' : '') + '>' + I('plus', { size: 14 }) + esc(p.label) + '</button>').join('');
      q('[data-sampletip]').hidden = vs.some(v => v.isSample) || have.has(normAr('5 مل'));
      const prices = vs.map(v => toNum(v.price)).filter(n => isFinite(n) && n > 0);
      const stock = vs.reduce((a, v) => { const n = toNum(v.stock); return a + (isFinite(n) ? n : 0); }, 0);
      const best = vs.reduce((a, v) => { const p = toNum(v.price), c = toNum(v.compareAt); return isFinite(p) && isFinite(c) && p > 0 && c > p ? Math.max(a, Math.round((1 - p / c) * 100)) : a; }, 0);
      q('[data-vsummary]').innerHTML = vs.length ?
        '<span>' + I('box', { size: 16 }) + 'إجمالي المخزون: <b>' + cnt(stock, N.piece) + '</b></span>' +
        (prices.length ? '<span>' + I('tag', { size: 16 }) + 'الأسعار: <b>' + (Math.min.apply(null, prices) === Math.max.apply(null, prices) ? fmt(prices[0]) : fmtNum(Math.min.apply(null, prices)) + ' – ' + fmt(Math.max.apply(null, prices))) + '</b></span>' : '') +
        (best ? '<span>' + I('sparkle', { size: 16 }) + 'أعلى خصم: <b>' + fmtNum(best) + '٪</b></span>' : '') : '';
    }
    function addVariant(size, sample) {
      if (sample) d().variants.forEach(v => { v.isSample = false; });
      const v = { key: nid('v'), orig: '', size: size || '', price: '', compareAt: '', stock: '', isSample: !!sample };
      if (sample) d().variants.unshift(v); else d().variants.push(v);
      renderVariants(); touch();
      const input = q('.cat-vrow[data-key="' + v.key + '"] [data-vf="' + (size ? 'price' : 'size') + '"]');
      if (input) focusEl(input);
      flash(q('.cat-vrow[data-key="' + v.key + '"]'));
    }

    /* ---------- look: shapes, colours, image ---------- */
    function renderShapesArt() {
      const b = d().bottle;
      $$('[data-shape-art]', P).forEach(sp => {
        const shape = sp.getAttribute('data-shape-art');
        const k = shape + b.colors.join() + b.cap;
        if (sp.getAttribute('data-k') === k) return;
        sp.setAttribute('data-k', k);
        sp.innerHTML = B.bottle({ name: '', image: null, bottle: { shape, colors: b.colors.slice(), cap: b.cap } }, { label: false });
      });
      $$('.cat-shape', P).forEach(l => l.classList.toggle('is-on', l.querySelector('input').checked));
    }
    const scheduleShapes = rafOnce(() => { if (!ed.closed) renderShapesArt(); });
    function setColor(i, hex, from) {
      if (!HEX.test(hex)) return false;
      hex = hex.toLowerCase();
      d().bottle.colors[i] = hex;
      const picker = q('[data-color="' + i + '"]'), text = q('[data-hex="' + i + '"]');
      if (picker && from !== 'picker') picker.value = hex;
      if (text && from !== 'text') { text.value = hex; setErr(text, ''); }
      if (picker) picker.parentNode.style.setProperty('--sw', hex);
      scheduleShapes(); touch();
      return true;
    }
    function imgMeta() {
      const info = ed.imgInfo;
      const img = d().image || '';
      const bytes = Math.round(Math.max(0, img.length - img.indexOf(',') - 1) * 3 / 4);
      return info ? fmtNum(info.w) + '×' + fmtNum(info.h) + ' بكسل · ' + sizeLabel(info.to) + (info.from > info.to ? ' (كانت ' + sizeLabel(info.from) + ')' : '')
        : 'حجمها ' + sizeLabel(bytes);
    }
    function renderDrop() {
      const box = q('[data-drop]');
      const img = d().image;
      box.classList.toggle('has-img', !!img);
      box.innerHTML = img
        ? '<div class="cat-drop-img"><img src="' + esc(img) + '" alt="صورة ' + esc(d().name.trim() || 'المنتج') + '"></div>' +
          '<div class="cat-drop-meta"><b>' + I('check', { size: 16 }) + 'الصورة جاهزة</b><span class="cat-hint">' + imgMeta() + '</span>' +
          '<div class="cat-drop-actions"><button type="button" class="btn btn-outline btn-sm" data-act="img-pick">' + I('upload') + 'غيّر الصورة</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-act="img-remove">' + I('trash') + 'شيل الصورة</button></div></div>'
        : '<div class="cat-drop-ico" aria-hidden="true">' + I('image', { size: 30 }) + '</div>' +
          '<p class="cat-drop-title">اسحب صورة المنتج وسيبها هنا</p>' +
          '<p class="cat-hint">أو اختارها من جهازك (أو الصقها بـ Ctrl+V) — JPG أو PNG. هنصغّرها لوحدنا عشان المتجر يفضل سريع.</p>' +
          '<button type="button" class="btn btn-outline btn-sm" data-act="img-pick">' + I('upload') + 'اختار صورة</button>';
      const note = q('[data-imgnote]');
      if (note) note.hidden = !img;
    }
    async function takeImage(file) {
      const box = q('[data-drop]');
      if (!file) return;
      if (!/^image\//.test(file.type || '')) { B.toast('ده مش ملف صورة — اختار صورة JPG أو PNG', { type: 'error' }); shake(box); return; }
      if (file.size > 25 * 1024 * 1024) { B.toast('الصورة كبيرة أوي (أكتر من ٢٥ م.ب) — اختار صورة أصغر', { type: 'error' }); shake(box); return; }
      box.classList.add('is-busy');
      box.setAttribute('aria-busy', 'true');
      try {
        const out = await compressImage(file);
        if (ed.closed) return;
        d().image = out.dataUrl;
        ed.imgInfo = { w: out.width, h: out.height, from: file.size, to: out.bytes };
        renderDrop(); touch();
        B.toast('الصورة اتضافت' + (file.size > out.bytes ? ' — صغّرناها من ' + sizeLabel(file.size) + ' لـ ' + sizeLabel(out.bytes) : ''), { type: 'success' });
      } catch (err) {
        if (!ed.closed) { B.toast('ماقدرناش نقرا الصورة دي — جرّب صورة JPG أو PNG تانية', { type: 'error' }); shake(box); }
      } finally {
        box.classList.remove('is-busy');
        box.removeAttribute('aria-busy');
      }
    }

    /* ---------- reviews ---------- */
    function renderReviews() {
      const box = q('[data-reviews]');
      if (!box) return;
      if (!ed.id) {
        box.innerHTML = '<div class="cat-empty cat-empty-sm">' + I('star') + '<h3>التقييمات هتظهر هنا</h3><p>بعد ما تحفظ المنتج ويبدأ العملا يكتبوا رأيهم من المتجر.</p></div>';
        return;
      }
      const p = S.getProduct(ed.id);
      if (!p) { box.innerHTML = '<div class="cat-empty cat-empty-sm">' + I('alert') + '<h3>المنتج ده اتمسح</h3></div>'; return; }
      const list = p.reviews || [];
      box.innerHTML =
        '<div class="cat-rv-summary"><div class="cat-rv-score"><b>' + ratingFmt.format(Number(p.rating) || 0) + '</b><span>من ٥</span></div>' +
        '<div class="cat-rv-sumtext">' + B.stars(p.rating, { count: p.reviewsCount || 0, size: 16 }) +
        '<p class="cat-hint">' + (list.length ? 'التقييمات المكتوبة هنا: ' + fmtNum(list.length) + ' — امسح أي تقييم مش لايق أو سبام.' : 'مفيش تقييمات مكتوبة لسه') + '</p></div></div>' +
        (list.length ? '<ul class="cat-rv-list">' + list.map(r =>
          '<li class="cat-rv"><div class="cat-rv-head"><span class="cat-rv-av" aria-hidden="true">' + esc(String(r.name || '؟').trim().charAt(0) || '؟') + '</span>' +
          '<div class="cat-rv-who"><b>' + esc(r.name || 'عميل') + '</b><span>' + esc(S.fmtDate(r.date, false)) +
          (r.verified ? '<em class="cat-rv-ver">' + I('check', { size: 12, stroke: 2.6 }) + 'اشترى فعلًا</em>' : '') + '</span></div>' +
          B.stars(r.stars, { size: 13 }) +
          '<button type="button" class="icon-btn cat-ib cat-icon-danger" data-act="rv-del" data-rid="' + esc(r.id) + '" aria-label="امسح تقييم ' + esc(r.name || 'العميل') + '">' + I('trash', { size: 18 }) + '</button></div>' +
          '<p class="cat-rv-text">' + esc(r.text || '') + '</p></li>').join('') + '</ul>'
          : '<div class="cat-empty cat-empty-sm">' + I('star') + '<h3>لسه مفيش تقييمات مكتوبة</h3><p>أول ما عميل يكتب رأيه في المتجر، هيظهر هنا على طول.</p></div>');
    }

    /* ---------- live preview ---------- */
    function previewProduct() {
      const p = productFrom(d());
      const fresh = ed.id ? S.getProduct(ed.id) : null;
      p.id = ed.id || 'preview';
      p.rating = fresh ? fresh.rating : 0;
      p.reviewsCount = fresh ? fresh.reviewsCount : 0;
      return p;
    }
    function artKey(p, label) {
      return p.image ? 'img:' + p.image.length + p.image.slice(-24) : JSON.stringify([p.bottle, label ? p.name : '']);
    }
    function renderPreview() {
      const p = previewProduct();
      const vs = p.variants;
      let vi = ed.pvVariant;
      if (vi == null || vi >= vs.length) vi = vs.length ? S.defaultVariantIndex(p) : -1;
      const v = vi >= 0 ? vs[vi] : null;
      const fam = S.FAMILIES.find(f => f.id === p.family);
      const soldout = !vs.length || S.stockTotal(p) <= 0;
      const off = v ? S.discountPct(v) : 0;
      $$('[data-pv]', P).forEach(box => {
        if (!box.firstChild) {
          box.innerHTML = '<div class="cat-pv-cap"><span>معاينة مباشرة</span><span class="cat-pv-live"><i aria-hidden="true"></i>بتتحدّث وانت بتكتب</span></div>' +
            '<article class="cat-pv-card"><div class="cat-pv-art" data-art></div><div class="cat-pv-flags" data-pvflags></div><div class="cat-pv-body" data-pvbody></div></article>' +
            '<div class="cat-pv-extra" data-pvextra></div>';
          if (box.getAttribute('data-pv') === 'aside') B.tilt(box.querySelector('[data-art]'), { max: 10 });
        }
        const card = box.querySelector('.cat-pv-card');
        card.classList.toggle('is-hidden', !p.active);
        card.classList.toggle('is-soldout', soldout);
        const art = box.querySelector('[data-art]');
        const k = artKey(p, true);
        if (art.getAttribute('data-k') !== k) { art.setAttribute('data-k', k); art.innerHTML = B.bottle(p, { label: true }); }
        box.querySelector('[data-pvflags]').innerHTML =
          '<div class="cat-pv-badges">' + p.badges.slice(0, 2).map(b => B.badgeHTML(b)).join('') + '</div>' +
          (off ? '<span class="price-off">-' + fmtNum(off) + '٪</span>' : '') +
          (!p.active ? '<span class="cat-pv-hidden">' + I('eye', { size: 14 }) + 'مخفي من المتجر</span>' : '');
        const stockNote = !v ? '' : (v.stock <= 0 ? '<p class="cat-pv-stock is-out">نفدت الكمية</p>' : (S.isLowStock(v) ? '<p class="cat-pv-stock">فاضل ' + fmtNum(v.stock) + ' بس</p>' : ''));
        box.querySelector('[data-pvbody]').innerHTML =
          (fam ? '<span class="cat-pv-fam"><i class="cat-dot" style="--c:' + fam.color + '"></i>' + esc(fam.name) + '</span>' : '') +
          '<h4 class="cat-pv-name">' + (p.name ? esc(p.name) : '<span class="cat-pv-ph">اسم العطر</span>') + '</h4>' +
          '<p class="cat-pv-tag' + (p.tagline ? '' : ' cat-pv-ph') + '">' + (p.tagline ? esc(p.tagline) : 'السطر الشاعري هيظهر هنا') + '</p>' +
          (p.reviewsCount ? '<div class="cat-pv-stars">' + B.stars(p.rating, { count: p.reviewsCount }) + '</div>' : '<p class="cat-pv-norev">' + I('star', { size: 13 }) + 'لسه مفيش تقييمات</p>') +
          (vs.length ? '<div class="cat-pv-sizes" role="group" aria-label="اختار حجم للمعاينة">' + vs.map((x, i) =>
            '<button type="button" class="cat-pv-size' + (i === vi ? ' on' : '') + (x.stock <= 0 ? ' out' : '') + '" data-act="pv-size" data-i="' + i + '" aria-pressed="' + (i === vi) + '">' +
            esc((x.isSample ? 'عينة ' : '') + (arDigits(x.size) || '—')) + '</button>').join('') + '</div>' : '') +
          '<div class="cat-pv-price">' + (v && v.price > 0 ? B.priceHTML(v) : '<span class="cat-pv-ph">السعر هيظهر هنا</span>') + '</div>' + stockNote +
          '<div class="cat-pv-cta" aria-hidden="true">' + I(soldout ? 'bell' : 'bag', { size: 17 }) + (soldout ? 'بلّغني لما يرجع' : 'ضيف للسلة') + '</div>';
        const n = p.notes;
        const tier = (label, list) => '<div class="cat-pv-tier"><span>' + label + '</span><p>' + (list.length ? list.map(esc).join(' · ') : '<i class="cat-pv-ph">—</i>') + '</p></div>';
        const meter = (label, val, tone) => '<div class="cat-pv-meter cat-pv-meter-' + tone + '"><span>' + label + '</span><div>' + [1, 2, 3, 4, 5].map(i => '<i' + (i <= val ? ' class="on"' : '') + '></i>').join('') + '</div></div>';
        box.querySelector('[data-pvextra]').innerHTML =
          '<div class="cat-pv-notes">' + tier('افتتاحية', n.top) + tier('قلب', n.heart) + tier('قاعدة', n.base) + '</div>' +
          '<div class="cat-pv-meters">' + meter('الثبات', p.longevity, 'gold') + meter('الفوحان', p.sillage, 'emerald') + '</div>';
      });
      // mobile strip
      const sa = q('[data-stripart]');
      const sk = artKey(p, false);
      if (sa.getAttribute('data-k') !== sk) { sa.setAttribute('data-k', sk); sa.innerHTML = B.bottle(p, { label: false }); }
      q('[data-stripname]').textContent = p.name || (ed.id ? 'من غير اسم' : 'منتج جديد');
      const prices = vs.filter(x => x.price > 0);
      q('[data-stripmeta]').innerHTML = (prices.length ? priceRange(p) : '<span class="cat-pv-ph">من غير سعر</span>') +
        (soldout && vs.length ? ' · <span class="cat-strip-out">نفدت الكمية</span>' : '') + (!p.active ? ' · <span class="cat-strip-hidden">مخفي</span>' : '');
    }

    /* ---------- validation + save ---------- */
    function fieldEl(field) {
      if (field === 'name') return q('[data-field="name"]');
      if (field === 'variants') return q('[data-err-box="variants"]');
      const m = /^v:([^:]+):(\w+)$/.exec(field);
      if (m) return q('.cat-vrow[data-key="' + m[1] + '"] [data-vf="' + m[2] + '"]');
      return null;
    }
    function showErrors(errs) {
      clearErrs(P);
      const vbox = q('[data-err-box="variants"]');
      if (vbox) vbox.textContent = '';
      $$('.cat-tab', P).forEach(t => t.classList.remove('has-err'));
      $$('[data-taberr]', P).forEach(s => { s.textContent = ''; });
      errs.forEach(er => {
        if (er.field === 'variants') { if (vbox) vbox.textContent = er.msg; }
        else setErr(fieldEl(er.field), er.msg);
        const tb = q('[data-tab="' + er.tab + '"]');
        if (tb) tb.classList.add('has-err');
        const sr = q('[data-taberr="' + er.tab + '"]');
        if (sr) sr.textContent = ' — فيه حاجات محتاجة تتظبط';
      });
      if (!errs.length) return;
      switchTab(errs[0].tab);
      setTimeout(() => focusEl(fieldEl(errs[0].field) || q('[data-tab="' + errs[0].tab + '"]')), 30);
      B.toast(errs.length === 1 ? errs[0].msg : 'فيه ' + cnt(errs.length, N.thing) + ' محتاجة تتظبط — متعلّمة بالأحمر', { type: 'error' });
    }
    function save() {
      if (ed.closed || ed.saving) return;
      const errs = validateDraft(d());
      if (errs.length) { showErrors(errs); return; }
      showErrors([]);
      const payload = productFrom(d());
      if (ed.id) payload.id = ed.id;
      ed.saving = true;
      const r = tryWrite(() => S.saveProduct(payload));
      ed.saving = false;
      if (!r.ok) {
        if (r.quota) notice('quota', 'error', 'مساحة التخزين في المتصفح اتملت. صغّر الصورة أو شيلها، أو امسح منتجات قديمة، وجرّب تاني.');
        return;
      }
      const saved = r.value;
      stash = null;
      realClose();
      if (productsRoot && productsRoot.isConnected && !productsRoot.querySelector('.cat-card[data-id="' + (window.CSS && CSS.escape ? CSS.escape(saved.id) : saved.id) + '"]')) {
        Object.assign(listState, { q: '', cat: 'all', status: 'all' });
        const qi = $('[data-f="q"]', productsRoot);
        if (qi) qi.value = '';
        renderList(productsRoot);
      }
      flashCard(saved.id, true);
      B.toast('اتحفظ — المتجر اتحدّث', { type: 'success', duration: 4200, action: { label: 'شوفه في المتجر', onClick: () => { window.open('index.html', '_blank', 'noopener'); } } });
    }

    /* ---------- notices (restored draft, live stock, edited/deleted elsewhere, quota) ---------- */
    function notice(id, tone, html, action) {
      const box = q('[data-notices]');
      if (!box) return;
      let n = box.querySelector('[data-notice="' + id + '"]');
      if (!n) { n = document.createElement('div'); n.setAttribute('data-notice', id); box.appendChild(n); }
      n.className = 'cat-notice is-' + tone;
      n.setAttribute('role', tone === 'error' ? 'alert' : 'status');
      n.innerHTML = I(tone === 'error' ? 'alert' : tone === 'ok' ? 'check' : 'info', { size: 18 }) + '<p>' + html + '</p>' +
        (action ? '<button type="button" class="btn btn-ghost btn-sm" data-act="notice-' + id + '">' + esc(action) + '</button>' : '') +
        '<button type="button" class="close-btn cat-notice-x" data-act="notice-x" aria-label="اقفل التنبيه">' + I('close', { size: 16 }) + '</button>';
      flash(n);
    }
    function mergeFresh() {
      if (!ed.id || ed.closed || ed.saving) return;
      const fresh = S.getProduct(ed.id);
      if (!fresh) {
        if (!ed.deleted) { ed.deleted = true; notice('deleted', 'error', 'المنتج ده اتمسح من مكان تاني. لو حفظت، هيرجع المتجر تاني بالبيانات اللي هنا.'); }
        return;
      }
      if (ed.deleted) { ed.deleted = false; const n = q('[data-notice="deleted"]'); if (n) n.remove(); }
      let merged = 0, conflicts = 0;
      d().variants.forEach(v => {
        if (!v.orig) return;
        const fv = (fresh.variants || []).find(x => x.size === v.orig);
        const base = ed.baseStock[v.orig];
        if (!fv || base == null || Number(fv.stock) === base) return;
        ed.baseStock[v.orig] = Number(fv.stock) || 0;
        if (toNum(v.stock) === base) {
          v.stock = String(ed.baseStock[v.orig]);
          const iv = ed.initial.variants.find(x => x.key === v.key);
          if (iv) iv.stock = v.stock;
          const input = q('.cat-vrow[data-key="' + v.key + '"] [data-vf="stock"]');
          if (input) { input.value = v.stock; flash(input.closest('.cat-stepper')); }
          updateVRow(v);
          merged++;
        } else conflicts++;
      });
      if (merged) { notice('stock', 'info', 'المخزون اتحدّث لوحده هنا — فيه طلب جديد اتعمل من المتجر وانت بتعدّل.'); updateSizesMeta(); }
      if (conflicts) notice('stock-conflict', 'warn', 'المخزون في المتجر اتغيّر بسبب طلب جديد، وانت كاتب كمية بإيدك — اتأكد من الكمية قبل ما تحفظ.');
      if ((fresh.updatedAt || 0) !== ed.baseUpdatedAt) {
        ed.baseUpdatedAt = fresh.updatedAt || 0;
        notice('edited', 'warn', 'المنتج ده اتعدّل من تاب تاني. لو حفظت، تعديلاتك هنا هي اللي هتتسجل.', 'حمّل النسخة الجديدة');
      }
      updateDirty(); updateTabCounts(); schedulePreview();
      if (ed.tab === 'reviews') renderReviews();
    }
    async function reloadFromStore() {
      if (ed.isDirty()) {
        const ok = await Admin.confirm({ title: 'تحمّل النسخة الجديدة؟', message: 'التعديلات اللي عملتها هنا هتضيع، وهتشوف آخر نسخة محفوظة.', confirmText: 'حمّل الجديد', danger: true });
        if (!ok || ed.closed) return;
      }
      const tab = ed.tab;
      realClose();
      openEditor(ed.id, { tab });
    }

    /* ---------- close guard ---------- */
    const realClose = () => { if (!ed.closed) B.closeLayer(P); };
    async function requestClose() {
      if (ed.closed || ed.asking) return;
      if (!ed.isDirty()) { realClose(); return; }
      ed.asking = true;
      const ok = await Admin.confirm({ title: 'تقفل من غير ما تحفظ؟', message: 'التعديلات اللي عملتها على المنتج هتضيع.', confirmText: 'اقفل من غير حفظ', cancelText: 'كمّل تعديل', danger: true });
      ed.asking = false;
      if (ok) { stash = null; realClose(); }
    }
    ed.forceClose = realClose;
    panel.close = requestClose;                 // the ✕ button calls panel.close()
    const onKeyCapture = ev => {                // Esc → guard first (brand.js closes layers on document keydown)
      if (ev.key !== 'Escape' || ed.closed || topLayer() !== P || !ed.isDirty()) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      requestClose();
    };
    const onClickCapture = ev => {              // click on the shared overlay → guard first
      const t = ev.target;
      if (ed.closed || !t || !t.classList || !t.classList.contains('overlay') || topLayer() !== P || !ed.isDirty()) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      requestClose();
    };
    // no beforeunload prompt on purpose: it blocks automated navigation (CDP) and in-app moves are covered by the draft stash
    window.addEventListener('keydown', onKeyCapture, true);
    window.addEventListener('click', onClickCapture, true);
    panel.onClose = () => {                     // every close path ends here
      ed.closed = true;
      window.removeEventListener('keydown', onKeyCapture, true);
      window.removeEventListener('click', onClickCapture, true);
      ed.offs.forEach(off => { try { off(); } catch (err) { /* noop */ } });
      ed.offs = [];
      if (location.hash === ed.hash) { try { history.replaceState(null, '', '#/products'); } catch (err) { /* noop */ } }
      if (editor === ed) editor = null;
    };
    ed.offs.push(S.on('products', () => mergeFresh()));
    ed.offs.push(S.on('settings', () => { if (!ed.closed) { d().variants.forEach(updateVRow); schedulePreview(); } }));

    /* ---------- events (all delegated on the panel) ---------- */
    P.addEventListener('input', ev => {
      const t = ev.target;
      const f = t.getAttribute('data-field');
      if (f) {
        d()[f] = t.value;
        setErr(t, '');
        const c = q('[data-count-for="' + f + '"]');
        if (c) c.textContent = fmtNum(t.value.length) + ' / ' + fmtNum(Number(t.getAttribute('maxlength')) || 0);
        if (f === 'name') {
          const nn = normAr(t.value);
          q('[data-dupname]').hidden = !nn || !S.getProducts({ includeInactive: true }).some(p => p.id !== ed.id && normAr(p.name) === nn);
          const tb = q('[data-tab="basic"]'); if (tb) tb.classList.remove('has-err');
        }
        touch();
        return;
      }
      const vf = t.getAttribute('data-vf');
      if (vf && vf !== 'isSample') {
        const row = t.closest('.cat-vrow');
        const v = row && vByKey(row.getAttribute('data-key'));
        if (!v) return;
        if (vf !== 'size') cleanNum(t);
        v[vf] = t.value;
        setErr(t, '');
        updateVRow(v); updateSizesMeta(); touch();
        return;
      }
      const rg = t.getAttribute('data-range');
      if (rg) {
        const val = clampInt(t.value, 1, 5, 3);
        d()[rg] = val;
        const labels = rg === 'longevity' ? LONGEVITY : SILLAGE;
        t.setAttribute('aria-valuetext', labels[val]);
        t.style.setProperty('--f', String((val - 1) / 4));
        const out = q('[data-out="' + rg + '"]'); if (out) out.textContent = labels[val];
        $$('span', t.parentNode.querySelector('.cat-ticks')).forEach((s, i) => s.classList.toggle('on', i < val));
        touch();
        return;
      }
      const ci = t.getAttribute('data-color');
      if (ci != null) { setColor(Number(ci), t.value, 'picker'); return; }
      const hi = t.getAttribute('data-hex');
      if (hi != null) {
        let val = t.value.trim();
        if (val && val[0] !== '#') val = '#' + val;
        if (HEX.test(val)) { setErr(t, ''); setColor(Number(hi), val, 'text'); }
        else setErr(t, val.length >= 7 ? 'اكتب اللون بالشكل ده: ‎#c9a13b' : '');
      }
    });
    P.addEventListener('change', ev => {
      const t = ev.target;
      const rd = t.getAttribute('data-radio');
      if (rd) {
        if (rd === 'bottle.shape') { d().bottle.shape = t.value; renderShapesArt(); }
        else if (rd === 'bottle.cap') { d().bottle.cap = t.value; scheduleShapes(); }
        else {
          d()[rd] = t.value;
          if (rd === 'family') { const fam = S.FAMILIES.find(x => x.id === t.value); q('[data-famdesc]').textContent = fam ? fam.desc : ''; }
        }
        touch();
        return;
      }
      const ck = t.getAttribute('data-check');
      if (ck) {
        const list = d()[ck];
        const i = list.indexOf(t.value);
        if (t.checked && i < 0) list.push(t.value);
        if (!t.checked && i >= 0) list.splice(i, 1);
        touch();
        return;
      }
      const bl = t.getAttribute('data-bool');
      if (bl) { d()[bl] = t.checked; touch(); return; }
      if (t.getAttribute('data-vf') === 'isSample') {
        const row = t.closest('.cat-vrow');
        const v = row && vByKey(row.getAttribute('data-key'));
        if (!v) return;
        if (t.checked) d().variants.forEach(x => {
          if (x !== v && x.isSample) {
            x.isSample = false;
            const other = q('.cat-vrow[data-key="' + x.key + '"] [data-vf="isSample"]');
            if (other) other.checked = false;
            updateVRow(x);
          }
        });
        v.isSample = t.checked;
        updateVRow(v); updateSizesMeta(); touch();
        return;
      }
      if (t.hasAttribute('data-file')) { const f = t.files && t.files[0]; t.value = ''; takeImage(f); }
    });
    P.addEventListener('click', ev => {
      const t = ev.target;
      const tab = t.closest('[data-tab]');
      if (tab) { switchTab(tab.getAttribute('data-tab')); return; }
      const b = t.closest('[data-act]');
      if (!b || !P.contains(b)) return;
      const act = b.getAttribute('data-act');
      const row = b.closest('.cat-vrow');
      const v = row ? vByKey(row.getAttribute('data-key')) : null;
      switch (act) {
        case 'save': save(); break;
        case 'cancel': requestClose(); break;
        case 'v-add': addVariant('', false); break;
        case 'v-preset': addVariant(b.getAttribute('data-size'), b.hasAttribute('data-sample')); break;
        case 'v-del': {
          if (!v) break;
          const i = d().variants.indexOf(v);
          d().variants.splice(i, 1);
          if (ed.pvVariant != null && ed.pvVariant >= d().variants.length) ed.pvVariant = null;
          renderVariants(); touch();
          const next = q('.cat-vrow:nth-child(' + Math.min(i + 1, d().variants.length) + ') [data-act="v-del"]') || q('[data-act="v-add"]');
          if (next) next.focus();
          break;
        }
        case 'v-up': case 'v-down': {
          if (!v) break;
          const vs = d().variants, i = vs.indexOf(v), j = act === 'v-up' ? i - 1 : i + 1;
          if (j < 0 || j >= vs.length) break;
          vs[i] = vs[j]; vs[j] = v;
          ed.pvVariant = null;
          renderVariants(); touch();
          const again = q('.cat-vrow[data-key="' + v.key + '"] [data-act="' + act + '"]');
          if (again && !again.disabled) again.focus(); else { const o = q('.cat-vrow[data-key="' + v.key + '"] [data-act="' + (act === 'v-up' ? 'v-down' : 'v-up') + '"]'); if (o) o.focus(); }
          flash(q('.cat-vrow[data-key="' + v.key + '"]'));
          break;
        }
        case 'v-step': {
          if (!v) break;
          const cur = toNum(v.stock);
          const nv = Math.max(0, (isFinite(cur) ? Math.floor(cur) : 0) + Number(b.getAttribute('data-d')));
          v.stock = String(nv);
          const input = row.querySelector('[data-vf="stock"]');
          input.value = v.stock; setErr(input, '');
          updateVRow(v); updateSizesMeta(); touch();
          break;
        }
        case 'palette': {
          const pal = PALETTES[Number(b.getAttribute('data-i'))];
          if (pal) { setColor(0, pal.c[0]); setColor(1, pal.c[1]); $$('.cat-palette', P).forEach(x => x.classList.toggle('is-on', x === b)); }
          break;
        }
        case 'img-pick': { const f = q('[data-file]'); if (f) f.click(); break; }
        case 'img-remove': d().image = null; ed.imgInfo = null; renderDrop(); touch(); { const pk = q('[data-act="img-pick"]'); if (pk) pk.focus(); } break;
        case 'pv-size': ed.pvVariant = Number(b.getAttribute('data-i')); renderPreview(); break;
        case 'pv-toggle': {
          const wrap = q('[data-pvwrap]');
          const open = wrap.hidden;
          wrap.hidden = !open;
          b.setAttribute('aria-expanded', String(open));
          b.classList.toggle('active', open);
          if (open) renderPreview();
          break;
        }
        case 'rv-del': deleteReview(b.getAttribute('data-rid')); break;
        case 'notice-x': { const n = b.closest('[data-notice]'); if (n) n.remove(); break; }
        case 'notice-edited': reloadFromStore(); break;
        case 'notice-restored': {
          ed.draft = clone(ed.initial);
          const tabNow = ed.tab;
          realClose();
          openEditor(ed.id, { tab: tabNow });
          break;
        }
        default: break;
      }
    });
    P.addEventListener('keydown', ev => {
      const tab = ev.target.closest && ev.target.closest('[data-tab]');
      if (tab) {
        const ids = TABS.map(t => t.id);
        let i = ids.indexOf(tab.getAttribute('data-tab'));
        if (ev.key === 'ArrowLeft') i = (i + 1) % ids.length;          // RTL: left = next
        else if (ev.key === 'ArrowRight') i = (i - 1 + ids.length) % ids.length;
        else if (ev.key === 'Home') i = 0;
        else if (ev.key === 'End') i = ids.length - 1;
        else return;
        ev.preventDefault();
        switchTab(ids[i], true);
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (ev.key === 's' || ev.key === 'S' || ev.code === 'KeyS')) {
        if (topLayer() !== P) return;
        ev.preventDefault();
        // commit a half-typed chip before saving
        const ae = document.activeElement;
        if (ae && ae.classList && ae.classList.contains('cat-chipin-input') && ae.value.trim()) ae.blur();
        save();
      }
    });
    // drag & drop + paste for the image
    const drop = q('[data-drop]');
    const hasFiles = ev => !!(ev.dataTransfer && Array.from(ev.dataTransfer.types || []).indexOf('Files') >= 0);
    ['dragenter', 'dragover'].forEach(type => drop.addEventListener(type, ev => {
      if (!hasFiles(ev)) return;
      ev.preventDefault();
      try { ev.dataTransfer.dropEffect = 'copy'; } catch (err) { /* noop */ }
      drop.classList.add('is-over');
    }));
    drop.addEventListener('dragleave', ev => { if (!drop.contains(ev.relatedTarget)) drop.classList.remove('is-over'); });
    drop.addEventListener('drop', ev => {
      ev.preventDefault();
      drop.classList.remove('is-over');
      const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      takeImage(f);
    });
    // a file dropped anywhere else in the editor must not navigate the page away
    P.addEventListener('dragover', ev => { if (hasFiles(ev)) ev.preventDefault(); });
    P.addEventListener('drop', ev => { if (hasFiles(ev) && !drop.contains(ev.target)) { ev.preventDefault(); switchTab('look'); B.toast('سيب الصورة جوّه المربع اللي في «الشكل والصورة»'); } });
    P.addEventListener('paste', ev => {
      if (ed.tab !== 'look' || !ev.clipboardData) return;
      const item = Array.from(ev.clipboardData.items || []).find(x => x.kind === 'file' && /^image\//.test(x.type));
      if (!item) return;
      ev.preventDefault();
      takeImage(item.getAsFile());
    });

    async function deleteReview(rid) {
      const p = S.getProduct(ed.id);
      const r = p && (p.reviews || []).find(x => x.id === rid);
      if (!r) return;
      const ok = await Admin.confirm({ title: 'تمسح التقييم ده؟', message: '«' + String(r.text || '').slice(0, 90) + '» — ' + (r.name || 'عميل') + '. التقييم هيتشال من المتجر ومتوسط النجوم هيتحسب من جديد.', confirmText: 'امسح التقييم', danger: true });
      if (!ok || ed.closed) return;
      const res = tryWrite(() => S.deleteReview(ed.id, rid));
      if (res.ok) { B.toast('اتمسح التقييم', { type: 'success' }); renderReviews(); updateTabCounts(); schedulePreview(); }
    }

    /* ---------- first paint ---------- */
    renderVariants();
    renderShapesArt();
    renderDrop();
    renderPreview();
    updateDirty();
    updateTabCounts();
    switchTab(ed.tab);
    {
      const nn = normAr(d().name);
      q('[data-dupname]').hidden = !nn || !S.getProducts({ includeInactive: true }).some(p => p.id !== ed.id && normAr(p.name) === nn);
    }
    if (restoredNotice) notice('restored', 'ok', 'رجّعنا التعديلات اللي ماكنتش اتحفظت.', 'ابدأ من آخر نسخة محفوظة');
    if (ed.id) mergeFresh();
    if (!ed.id && window.matchMedia && matchMedia('(pointer:fine)').matches) {
      setTimeout(() => { const n = q('[data-field="name"]'); if (n && !ed.closed && topLayer() === P) n.focus(); }, 140);
    }
    return ed;
  }

  /** ≤ 900px JPEG (~0.85) data URL — keeps localStorage small */
  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const w0 = img.naturalWidth, h0 = img.naturalHeight;
          if (!w0 || !h0) throw new Error('empty image');
          let max = 900, data = '', w = 0, h = 0;
          for (let pass = 0; pass < 4; pass++) {
            const k = Math.min(1, max / Math.max(w0, h0));
            w = Math.max(1, Math.round(w0 * k)); h = Math.max(1, Math.round(h0 * k));
            const cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            const ctx = cv.getContext('2d');
            ctx.fillStyle = '#0e1a14';            // transparent PNGs land on the store's dark surface
            ctx.fillRect(0, 0, w, h);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, w, h);
            data = cv.toDataURL('image/jpeg', 0.85);
            if (data.length > 380000) data = cv.toDataURL('image/jpeg', 0.72);
            if (data.length <= 380000) break;
            max = Math.round(max * 0.8);
          }
          URL.revokeObjectURL(url);
          if (data.indexOf('data:image/jpeg') !== 0) throw new Error('encode failed');
          resolve({ dataUrl: data, width: w, height: h, bytes: Math.round((data.length - data.indexOf(',') - 1) * 3 / 4) });
        } catch (err) { URL.revokeObjectURL(url); reject(err); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
      img.src = url;
    });
  }

  /* ================================================================== */
  /* OFFERS & COUPONS                                                     */
  /* ================================================================== */
  /* --- small form-binding kit shared by offers + settings (state holds raw strings while typing) --- */
  const getPath = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  function setPath(o, path, v) { const ks = path.split('.'); const last = ks.pop(); const t = ks.reduce((a, k) => a[k], o); t[last] = v; }
  function fillBinds(root, state) {
    $$('[data-bind]', root).forEach(el => {
      const v = getPath(state, el.getAttribute('data-bind'));
      if (el.type === 'checkbox') el.checked = !!v;
      else if (el.value !== str(v)) el.value = str(v);
    });
  }
  function numInput(o) {   // {id, bind, label, suffix, hint, ph}
    const err = o.id + '-err';
    return '<div class="field cat-field' + (o.cls ? ' ' + o.cls : '') + '"><label for="' + o.id + '">' + esc(o.label) + '</label>' +
      '<div class="cat-affix"><input class="input ltr" id="' + o.id + '" type="text" inputmode="numeric" autocomplete="off" data-bind="' + o.bind + '" data-num' +
      ' placeholder="' + esc(o.ph || '0') + '" data-err-id="' + err + '" aria-describedby="' + err + (o.hint ? ' ' + o.id + '-hint' : '') + '">' +
      '<span class="cat-affix-txt" aria-hidden="true">' + esc(o.suffix || 'ج.م') + '</span></div>' +
      (o.hint ? '<p class="cat-hint" id="' + o.id + '-hint">' + o.hint + '</p>' : '') + '<p class="field-error" id="' + err + '"></p></div>';
  }
  function txtInput(o) {   // {id, bind, label, max, ph, hint, ltr, upper}
    const err = o.id + '-err';
    return '<div class="field cat-field"><div class="cat-label-row"><label for="' + o.id + '">' + esc(o.label) + '</label>' +
      (o.max ? '<span class="cat-count" data-count-for="' + o.bind + '" aria-hidden="true"></span>' : '') + '</div>' +
      '<input class="input' + (o.ltr ? ' ltr' : '') + (o.cls ? ' ' + o.cls : '') + '" id="' + o.id + '" type="text" autocomplete="off" data-bind="' + o.bind + '"' + (o.upper ? ' data-upper spellcheck="false"' : '') +
      (o.max ? ' maxlength="' + o.max + '"' : '') + (o.list ? ' list="' + o.list + '"' : '') + ' placeholder="' + esc(o.ph || '') + '" data-err-id="' + err + '" aria-describedby="' + err + (o.hint ? ' ' + o.id + '-hint' : '') + '">' +
      (o.hint ? '<p class="cat-hint" id="' + o.id + '-hint">' + o.hint + '</p>' : '') + '<p class="field-error" id="' + err + '"></p></div>';
  }
  function secHead(icon, title, sub, sw) {   // sw: {bind, id, label}
    return '<header class="cat-sec-head"><span class="cat-sec-ico" aria-hidden="true">' + I(icon) + '</span>' +
      '<div class="cat-sec-titles"><h3' + (sw ? ' id="' + sw.id + '-t"' : '') + '>' + esc(title) + '</h3>' + (sub ? '<p class="cat-hint">' + sub + '</p>' : '') + '</div>' +
      (sw ? '<label class="cat-sec-switch"><span class="cat-sec-switch-txt" data-onoff="' + sw.bind + '"></span><span class="switch"><input type="checkbox" data-bind="' + sw.bind + '" aria-label="' + esc(sw.label) + '"><span></span></span></label>' : '') +
      '</header>';
  }

  /** Arabic keyboard → Latin letters (owners often forget to switch layout): «شقشلهش» → «ARABIA» */
  const AR_KEYS = { 'ض': 'Q', 'ص': 'W', 'ث': 'E', 'ق': 'R', 'ف': 'T', 'غ': 'Y', 'ع': 'U', 'ه': 'I', 'خ': 'O', 'ح': 'P', 'ش': 'A', 'س': 'S', 'ي': 'D', 'ب': 'F', 'ل': 'G', 'ا': 'H', 'ت': 'J', 'ن': 'K', 'م': 'L', 'ئ': 'Z', 'ء': 'X', 'ؤ': 'C', 'ر': 'V', 'ى': 'N', 'ة': 'M', 'أ': 'H', 'إ': 'H', 'آ': 'H' };
  function codeFromTyping(raw) {
    let s = S.toLatinDigits(raw || '');
    const hadArabic = /[؀-ۿﻻ]/.test(s);
    s = s.replace(/لا|ﻻ/g, 'B').replace(/[؀-ۿ]/g, ch => AR_KEYS[ch] || '');
    return { code: s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20), hadArabic };
  }
  function applyCodeInput(el, hintEl) {
    const before = el.value;
    const r = codeFromTyping(before);
    if (r.code !== before) {
      let pos = null; try { pos = el.selectionStart; } catch (e) { pos = null; }
      el.value = r.code;
      if (pos != null) { const p = codeFromTyping(before.slice(0, pos)).code.length; try { el.setSelectionRange(p, p); } catch (e) { /* noop */ } }
    }
    if (hintEl && r.hadArabic) { hintEl.hidden = false; }
    return r.code;
  }

  let offersDraft = null;      // unsaved offers form kept across navigation
  let offersRoot = null;
  const offersUI = { state: null, base: '', saveBar: null };

  function offersFrom(s) {
    const g = s.gift || {}, ds = s.discoverySet || {}, gb = s.giftBox || {}, gw = s.giftWrap || {}, an = s.announcement || {};
    return {
      freeShippingThreshold: str(s.freeShippingThreshold),
      gift: { enabled: !!g.enabled, threshold: str(g.threshold), label: String(g.label || '') },
      discoverySet: { enabled: !!ds.enabled, count: clampInt(ds.count, 2, 5, 3), price: str(ds.price) },
      giftBox: {
        enabled: !!gb.enabled, price: str(gb.price), occasions: arr(gb.occasions),
        colors: (Array.isArray(gb.colors) ? gb.colors : []).map((c, i) => ({ id: String((c && c.id) || 'c' + i), name: String((c && c.name) || ''), hex: hexOr(c && c.hex, '#0a6b3c') }))
      },
      giftWrap: { enabled: !!gw.enabled, price: str(gw.price) },
      announcement: { enabled: !!an.enabled, text: String(an.text || ''), code: String(an.code || '') }
    };
  }
  /** form state → the exact numbers/strings Store will keep (NaN marks an invalid number) */
  function offersOut(st) {
    const n = v => { const x = toNum(v); return isFinite(x) ? Math.round(x) : NaN; };
    return {
      freeShippingThreshold: n(st.freeShippingThreshold),
      gift: { enabled: !!st.gift.enabled, threshold: n(st.gift.threshold), label: st.gift.label.trim() },
      discoverySet: { enabled: !!st.discoverySet.enabled, count: clampInt(st.discoverySet.count, 2, 5, 3), price: n(st.discoverySet.price) },
      giftBox: { enabled: !!st.giftBox.enabled, price: n(st.giftBox.price), occasions: st.giftBox.occasions.slice(), colors: st.giftBox.colors.map(c => ({ id: c.id, name: c.name.trim(), hex: String(c.hex).toLowerCase() })) },
      giftWrap: { enabled: !!st.giftWrap.enabled, price: n(st.giftWrap.price) },
      announcement: { enabled: !!st.announcement.enabled, text: st.announcement.text.trim(), code: codeFromTyping(st.announcement.code).code }
    };
  }
  function validateOffers(st) {
    const o = offersOut(st), errs = [];
    const add = (bind, msg) => errs.push({ bind, msg });
    const money = (v, min) => isFinite(v) && v >= min && v <= 1000000;
    if (!money(o.freeShippingThreshold, 0)) add('freeShippingThreshold', 'اكتب مبلغ صحيح — أو ٠ لو الشحن مجاني على طول');
    if (!money(o.gift.threshold, 1)) add('gift.threshold', 'اكتب المبلغ اللي بعده الهدية تتفتح');
    if (o.gift.enabled && !o.gift.label) add('gift.label', 'اكتب الهدية إيه (مثلًا: عينة ٥ مل هدية)');
    if (!money(o.discoverySet.price, 1)) add('discoverySet.price', 'اكتب سعر الطقم');
    if (!money(o.giftBox.price, 0)) add('giftBox.price', 'اكتب سعر العلبة (أو ٠ لو ببلاش)');
    if (o.giftBox.enabled && !o.giftBox.occasions.length) add('giftBox.occasions', 'ضيف مناسبة واحدة على الأقل');
    if (o.giftBox.enabled && !o.giftBox.colors.length) add('giftBox.colors', 'ضيف لون علبة واحد على الأقل');
    const seen = {};
    o.giftBox.colors.forEach(c => {
      if (!c.name) add('color:' + c.id, 'اكتب اسم اللون');
      else if (seen[normAr(c.name)]) add('color:' + c.id, 'الاسم ده متكرر');
      seen[normAr(c.name)] = true;
    });
    if (!money(o.giftWrap.price, 0)) add('giftWrap.price', 'اكتب سعر التغليف (أو ٠ لو ببلاش)');
    if (o.announcement.enabled && !o.announcement.text) add('announcement.text', 'اكتب نص الإعلان، أو اقفل الشريط');
    return errs;
  }
  /** dirty = differs from the settings the form was last synced with (not from whatever another tab just wrote) */
  const offersDirty = () => !!offersUI.state && JSON.stringify(offersOut(offersUI.state)) !== offersUI.base;
  const setOffersBase = () => { offersUI.base = JSON.stringify(offersOut(offersFrom(S.getSettings()))); };

  const couponDesc = c => (c.type === 'fixed' ? 'خصم ' + fmt(c.value) : 'خصم ' + fmtNum(c.value) + '٪');
  const couponMin = c => (Number(c.minOrder) > 0 ? 'للطلبات من ' + fmt(c.minOrder) + ' وطالع' : 'على أي طلب');

  function renderOffers(container, ctx) {
    const root = document.createElement('div');
    root.className = 'cat-page cat-offers';
    container.appendChild(root);
    offersRoot = root;
    const st = offersDraft ? clone(offersDraft) : offersFrom(S.getSettings());
    offersDraft = null;
    offersUI.state = st;
    setOffersBase();
    const e = nid('of');
    const NAV = [
      { id: 'coupons', name: 'الكوبونات', icon: 'tag' }, { id: 'ship', name: 'الشحن والهدية', icon: 'truck' },
      { id: 'giftbox', name: 'علبة الهدايا', icon: 'gift' }, { id: 'discovery', name: 'طقم التجربة', icon: 'sparkle' },
      { id: 'wrap', name: 'التغليف', icon: 'heart' }, { id: 'announce', name: 'شريط الإعلان', icon: 'bell' }
    ];
    root.innerHTML =
      '<header class="cat-hero"><div class="cat-hero-text"><p class="eyebrow">' + B.gem({ size: 16 }) + 'العروض</p>' +
      '<h2 class="cat-hero-title">العروض والكوبونات</h2><p class="cat-hero-sub" data-osummary></p></div>' +
      '<button class="btn btn-gold" type="button" data-act="cp-new">' + I('plus') + 'كوبون جديد</button></header>' +
      sectionNav(NAV) +
      '<section class="cat-sec cat-sec-coupons" data-sec="coupons" aria-labelledby="' + e + '-cp-t">' +
      '<header class="cat-sec-head"><span class="cat-sec-ico" aria-hidden="true">' + I('tag') + '</span><div class="cat-sec-titles"><h3 id="' + e + '-cp-t">الكوبونات</h3>' +
      '<p class="cat-hint">الزبون بيكتب الكود في السلة وياخد الخصم على طول. أي تغيير هنا بيتحفظ فورًا.</p></div>' +
      '<button class="btn btn-outline btn-sm" type="button" data-act="cp-new">' + I('plus') + 'كوبون جديد</button></header>' +
      '<div data-coupons></div></section>' +
      '<div class="cat-cols">' +
      '<div class="cat-col">' +
      /* shipping + gift milestones */
      '<section class="cat-sec" data-sec="ship">' + secHead('truck', 'الشحن المجاني وهدية الطلب', 'الحدود دي بتظهر للزبون في السلة كشريط تقدّم: «فاضلك … وتاخد …».') +
      '<div class="cat-sec-body">' +
      numInput({ id: e + '-fs', bind: 'freeShippingThreshold', label: 'الشحن مجاني للطلبات من', hint: 'اكتب ٠ لو عايز الشحن مجاني على كل الطلبات' }) +
      '<div class="cat-subsec" data-subsec="gift"><div class="cat-subsec-head"><b id="' + e + '-gift-l">' + I('gift', { size: 18 }) + 'هدية فوق مبلغ معيّن</b>' +
      '<label class="cat-sec-switch"><span class="cat-sec-switch-txt" data-onoff="gift.enabled"></span><span class="switch"><input type="checkbox" data-bind="gift.enabled" aria-labelledby="' + e + '-gift-l"><span></span></span></label></div>' +
      '<div class="form-grid cols-2" data-dim="gift.enabled">' +
      numInput({ id: e + '-gt', bind: 'gift.threshold', label: 'الهدية تتفتح من' }) +
      txtInput({ id: e + '-gl', bind: 'gift.label', label: 'الهدية إيه؟', max: 60, ph: 'عينة ٥ مل هدية من اختيارنا' }) +
      '</div></div>' +
      '<div class="cat-sim" data-sim></div>' +
      '</div></section>' +
      /* gift box */
      '<section class="cat-sec" data-sec="giftbox">' + secHead('gift', 'علبة الهدايا', 'الزبون بيختار المناسبة ولون العلبة والعطور، ويكتب كارت بإيده.', { bind: 'giftBox.enabled', id: e + '-gb', label: 'علبة الهدايا شغالة' }) +
      '<div class="cat-sec-body" data-dim="giftBox.enabled">' +
      numInput({ id: e + '-gbp', bind: 'giftBox.price', label: 'سعر العلبة (فوق سعر العطور)', hint: 'اكتب ٠ لو العلبة هدية مننا' }) +
      '<div class="field cat-field"><label for="' + e + '-occ">المناسبات</label><div data-occ></div><p class="field-error" id="' + e + '-occ-err"></p></div>' +
      '<div class="field cat-field"><span class="cat-legend" id="' + e + '-col-l">ألوان العلبة</span><div class="cat-gbcolors" data-gbcolors role="group" aria-labelledby="' + e + '-col-l"></div>' +
      '<p class="field-error" id="' + e + '-cols-err"></p>' +
      '<button type="button" class="btn btn-outline btn-sm cat-addcolor" data-act="gb-add">' + I('plus') + 'لون جديد</button></div>' +
      '<div class="cat-boxes" data-boxes aria-hidden="true"></div>' +
      '</div></section>' +
      '</div>' +
      '<div class="cat-col">' +
      /* discovery set */
      '<section class="cat-sec" data-sec="discovery">' + secHead('sparkle', 'طقم التجربة (العينات)', 'الزبون بيختار كام عينة بسعر ثابت — أسهل طريقة يجرّب بيها قبل الإزازة الكبيرة.', { bind: 'discoverySet.enabled', id: e + '-ds', label: 'طقم التجربة شغال' }) +
      '<div class="cat-sec-body" data-dim="discoverySet.enabled">' +
      '<div class="field cat-field"><span class="cat-legend" id="' + e + '-cnt-l">عدد العينات في الطقم</span>' +
      '<div class="seg cat-seg" role="group" aria-labelledby="' + e + '-cnt-l" data-count-seg>' + [2, 3, 4, 5].map(n => '<button type="button" data-act="ds-count" data-n="' + n + '">' + cnt(n, N.sample) + '</button>').join('') + '</div></div>' +
      numInput({ id: e + '-dsp', bind: 'discoverySet.price', label: 'سعر الطقم' }) +
      '<div class="cat-dsinfo" data-dsinfo aria-live="polite"></div>' +
      '</div></section>' +
      /* gift wrap */
      '<section class="cat-sec" data-sec="wrap">' + secHead('heart', 'تغليف الهدية', 'اختيار في السلة: «غلّفهولي هدية» + اسم اللي هيستلم ورسالة.', { bind: 'giftWrap.enabled', id: e + '-gw', label: 'تغليف الهدية شغال' }) +
      '<div class="cat-sec-body" data-dim="giftWrap.enabled">' + numInput({ id: e + '-gwp', bind: 'giftWrap.price', label: 'سعر التغليف', hint: 'اكتب ٠ لو التغليف ببلاش' }) + '</div></section>' +
      /* announcement */
      '<section class="cat-sec" data-sec="announce">' + secHead('bell', 'شريط الإعلان', 'السطر الدهبي اللي فوق المتجر — مكان ممتاز لكود الخصم.', { bind: 'announcement.enabled', id: e + '-an', label: 'شريط الإعلان ظاهر' }) +
      '<div class="cat-sec-body">' +
      '<div class="cat-annpv" data-annpv aria-label="معاينة الشريط"></div>' +
      '<div data-dim="announcement.enabled" class="cat-stack">' +
      txtInput({ id: e + '-ant', bind: 'announcement.text', label: 'نص الإعلان', max: 120, ph: 'خصم ١٠٪ على أول طلب بكود' }) +
      txtInput({ id: e + '-anc', bind: 'announcement.code', label: 'كود يظهر جنبه (اختياري)', ph: 'ARABIA10', ltr: true, upper: true, list: e + '-codes', cls: 'cat-code-input',
        hint: 'الزبون يقدر ينسخه بضغطة. <span data-arhint hidden>— حوّلنا الحروف العربي لإنجليزي، اتأكد إن الكيبورد إنجليزي.</span>' }) +
      '<datalist id="' + e + '-codes" data-codes></datalist>' +
      '<p class="cat-warn cat-warn-inline" data-annwarn hidden></p>' +
      '</div></div></section>' +
      '</div></div>';

    const saveBar = makeSaveBar(root, { onSave: save, onRevert: revert });
    offersUI.saveBar = saveBar;
    const q = s => root.querySelector(s);

    /* gift-box occasions chips */
    const occ = chipInput({
      id: e + '-occ', values: st.giftBox.occasions, placeholder: 'مثلًا: عيد ميلاد', max: 12, maxLen: 30, label: 'مناسبات علبة الهدايا', errId: e + '-occ-err',
      suggest: () => ['عيد ميلاد', 'خطوبة وجواز', 'شكر وتقدير', 'رمضان والعيد', 'مولود جديد', 'عيد الأم', 'تخرّج', 'عيد الحب', 'من غير مناسبة'],
      onChange: v => { offersUI.state.giftBox.occasions = v; setErr(occ.input, ''); refresh(); }
    });
    q('[data-occ]').appendChild(occ.el);
    occ.input.setAttribute('data-bind-err', 'giftBox.occasions');

    function renderCoupons() {
      const s = S.getSettings();
      const list = Array.isArray(s.coupons) ? s.coupons : [];
      const uses = {};
      S.getOrders().forEach(o => { if (o.coupon) { const k = String(o.coupon).toUpperCase(); uses[k] = (uses[k] || 0) + 1; } });
      const ae = document.activeElement;
      const fk = ae && root.contains(ae) ? ae.getAttribute('data-k') : null;
      const annCode = String((s.announcement && s.announcement.code) || '').toUpperCase();
      q('[data-coupons]').innerHTML = list.length ? '<div class="cat-tickets">' + list.map(c => {
        const code = esc(c.code);
        const on = c.active !== false;
        const used = uses[String(c.code).toUpperCase()] || 0;
        return '<article class="cat-ticket' + (on ? '' : ' is-off') + '" data-code="' + code + '">' +
          '<div class="cat-ticket-main"><span class="cat-ticket-code" dir="ltr">' + code + '</span>' +
          '<b class="cat-ticket-val">' + esc(couponDesc(c)) + '</b><span class="cat-ticket-min">' + esc(couponMin(c)) + '</span></div>' +
          '<div class="cat-ticket-meta"><span>' + I('orders', { size: 14 }) + (used ? 'اتستخدم ' + (used === 1 ? 'مرة واحدة' : cnt(used, N.time)) : 'لسه محدش استخدمه') + '</span>' +
          (annCode && annCode === String(c.code).toUpperCase() ? '<span class="cat-ticket-ann">' + I('bell', { size: 14 }) + 'في شريط الإعلان</span>' : '') + '</div>' +
          '<footer class="cat-ticket-foot"><label class="cat-switch-label"><span class="switch"><input type="checkbox" data-act="cp-toggle" data-code="' + code + '" data-k="cp-toggle:' + code + '"' + (on ? ' checked' : '') +
          ' aria-label="الكوبون ' + code + ' شغال"><span></span></span><span class="cat-switch-text">' + (on ? 'شغال' : 'متوقف') + '</span></label>' +
          '<div class="cat-card-actions"><button type="button" class="btn btn-outline btn-sm" data-act="cp-edit" data-code="' + code + '" data-k="cp-edit:' + code + '" aria-label="تعديل الكوبون ' + code + '">' + I('edit') + 'تعديل</button>' +
          '<button type="button" class="icon-btn cat-icon-danger" data-act="cp-del" data-code="' + code + '" data-k="cp-del:' + code + '" aria-label="امسح الكوبون ' + code + '">' + I('trash') + '</button></div></footer></article>';
      }).join('') + '</div>'
        : '<div class="cat-empty cat-empty-sm">' + I('tag') + '<h3>مفيش كوبونات</h3><p>اعمل كود خصم للزبون الجديد أو للمناسبات.</p>' +
          '<button type="button" class="btn btn-gold" data-act="cp-new">' + I('plus') + 'اعمل أول كوبون</button></div>';
      q('[data-codes]').innerHTML = list.map(c => '<option value="' + esc(c.code) + '">' + esc(couponDesc(c)) + '</option>').join('');
      if (fk) { const el = root.querySelector('[data-k="' + (window.CSS && CSS.escape ? CSS.escape(fk) : fk) + '"]'); if (el) { try { el.focus({ preventScroll: true }); } catch (err) { el.focus(); } } }
      const active = list.filter(c => c.active !== false).length;
      const sv = S.getSettings();
      q('[data-osummary]').textContent = 'الكوبونات الشغالة: ' + fmtNum(active) + ' · ' +
        (Number(sv.freeShippingThreshold) > 0 ? 'الشحن مجاني من ' + fmt(sv.freeShippingThreshold) : 'الشحن مجاني دايمًا') +
        (sv.gift && sv.gift.enabled ? ' · هدية من ' + fmt(sv.gift.threshold) : '');
    }

    function renderColors() {
      const cols = offersUI.state.giftBox.colors;
      q('[data-gbcolors]').innerHTML = cols.map((c, i) => {
        const id = e + '-gc-' + i;
        return '<div class="cat-gbcolor" data-cid="' + esc(c.id) + '">' +
          '<span class="cat-swatch cat-swatch-sm" style="--sw:' + esc(c.hex) + '"><input type="color" value="' + esc(c.hex) + '" data-gbhex aria-label="لون العلبة ' + esc(c.name || fmtNum(i + 1)) + '"></span>' +
          '<input class="input" id="' + id + '" type="text" maxlength="24" value="' + esc(c.name) + '" data-gbname placeholder="اسم اللون (مثلًا: زمردي)" aria-label="اسم لون العلبة رقم ' + fmtNum(i + 1) + '" data-err-id="' + id + '-err" aria-describedby="' + id + '-err" data-bind-err="color:' + esc(c.id) + '">' +
          '<button type="button" class="icon-btn cat-ib cat-icon-danger" data-act="gb-del" aria-label="امسح اللون ' + esc(c.name || '') + '">' + I('trash', { size: 18 }) + '</button>' +
          '<p class="field-error" id="' + id + '-err"></p></div>';
      }).join('') || '<p class="cat-hint">مفيش ألوان — ضيف لون واحد على الأقل.</p>';
    }

    function renderPreviews() {
      const o = offersOut(offersUI.state);
      const s = S.getSettings();
      // on/off labels + dimming
      $$('[data-onoff]', root).forEach(x => { x.textContent = getPath(offersUI.state, x.getAttribute('data-onoff')) ? 'شغال' : 'مقفول'; });
      $$('[data-dim]', root).forEach(x => x.classList.toggle('cat-off', !getPath(offersUI.state, x.getAttribute('data-dim'))));
      // counters
      $$('[data-count-for]', root).forEach(x => {
        const inp = root.querySelector('[data-bind="' + x.getAttribute('data-count-for') + '"]');
        if (inp) x.textContent = fmtNum(inp.value.length) + ' / ' + fmtNum(Number(inp.getAttribute('maxlength')) || 0);
      });
      // discovery count seg
      $$('[data-act="ds-count"]', root).forEach(b => b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-n')) === o.discoverySet.count)));
      // milestones simulator
      renderSim(o);
      // discovery info (real numbers from the catalogue)
      const withSample = S.getProducts().filter(p => { const sv = S.sampleVariant(p); return sv && sv.stock > 0; });
      const prices = withSample.map(p => S.sampleVariant(p).price).sort((a, b) => a - b);
      const want = o.discoverySet.count;
      let info = '<div class="cat-dspv"><span class="cat-dspv-vials" aria-hidden="true">' + Array.from({ length: want }, (_, i) => '<i style="--i:' + i + '"></i>').join('') + '</span>' +
        '<div><b>طقم التجربة</b><p>اختار ' + cnt(want, N.sample) + ' بـ ' + (isFinite(o.discoverySet.price) ? fmt(o.discoverySet.price) : '…') + '</p></div></div>';
      if (withSample.length < want) info += '<p class="cat-warn cat-warn-inline">' + I('alert', { size: 16 }) + '<span>' + (withSample.length ? 'عندك ' + cnt(withSample.length, N.perfume) + ' بس فيها عينة متاحة' : 'مفيش ولا عطر فيه عينة متاحة') + ' — الزبون مش هيقدر يكمّل طقم من ' + cnt(want, N.sample) + '. ضيف عينات من صفحة المنتجات.</span></p>';
      else if (prices.length && isFinite(o.discoverySet.price)) {
        const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
        const save = Math.round(avg * want - o.discoverySet.price);
        info += save > 0
          ? '<p class="cat-ok">' + I('check', { size: 16 }) + '<span>عندك ' + cnt(withSample.length, N.perfume) + ' فيهم عينات متاحة. متوسط سعر العينة ' + fmt(avg) + '، يعني الزبون بيوفّر حوالي ' + fmt(save) + ' في الطقم.</span></p>'
          : '<p class="cat-warn cat-warn-inline">' + I('alert', { size: 16 }) + '<span>سعر الطقم أغلى من إن الزبون يشتري العينات لوحدها (متوسط العينة ' + fmt(avg) + ') — قلّل السعر عشان العرض يبان.</span></p>';
      }
      q('[data-dsinfo]').innerHTML = info;
      // gift boxes preview
      q('[data-boxes]').innerHTML = o.giftBox.colors.map(c => '<span class="cat-box" style="--bx:' + esc(c.hex) + '"><i class="cat-box-lid"></i><i class="cat-box-body"></i><i class="cat-box-ribbon"></i><em>' + esc(c.name || '—') + '</em></span>').join('');
      $$('.cat-gbcolor', root).forEach(row => { const c = offersUI.state.giftBox.colors.find(x => x.id === row.getAttribute('data-cid')); if (c) row.querySelector('.cat-swatch').style.setProperty('--sw', c.hex); });
      // announcement preview + code check
      const an = o.announcement;
      q('[data-annpv]').innerHTML = '<div class="cat-annbar' + (an.enabled ? '' : ' is-off') + '">' + B.gem({ size: 14 }) +
        '<span>' + (an.text ? esc(an.text) : '<i class="cat-pv-ph">نص الإعلان هيظهر هنا</i>') + '</span>' +
        (an.code ? '<b class="cat-annbar-code" dir="ltr">' + esc(an.code) + I('copy', { size: 13 }) + '</b>' : '') + '</div>' +
        (an.enabled ? '' : '<p class="cat-hint cat-annoff">' + I('eye', { size: 14 }) + 'الشريط مقفول — مش ظاهر للزبون دلوقتي</p>');
      const w = q('[data-annwarn]');
      const cp = an.code ? (s.coupons || []).find(c => String(c.code).toUpperCase() === an.code) : null;
      w.hidden = !an.code || (cp && cp.active !== false);
      w.innerHTML = !an.code ? '' : (!cp ? I('alert', { size: 16 }) + '<span>مفيش كوبون بالكود ده — الزبون هينسخه ومش هيشتغل. اعمله من «كوبون جديد».</span>'
        : I('alert', { size: 16 }) + '<span>الكوبون ده متوقف — شغّله من الكوبونات فوق عشان الكود يشتغل.</span>');
    }
    function renderSim(o) {
      const box = q('[data-sim]');
      const ms = [];
      if (o.gift.enabled && isFinite(o.gift.threshold) && o.gift.threshold > 0) ms.push({ type: 'gift', at: o.gift.threshold, label: o.gift.label || 'هدية' });
      if (isFinite(o.freeShippingThreshold) && o.freeShippingThreshold > 0) ms.push({ type: 'ship', at: o.freeShippingThreshold, label: 'شحن مجاني' });
      ms.sort((a, b) => a.at - b.at);
      if (!ms.length) {
        box.innerHTML = '<p class="cat-hint">' + I('info', { size: 15 }) + ' ' + (isFinite(o.freeShippingThreshold) && o.freeShippingThreshold === 0 ? 'الشحن مجاني على كل الطلبات، ومفيش هدية فوق مبلغ.' : 'مفيش حدود شغالة دلوقتي.') + '</p>';
        return;
      }
      const top = ms[ms.length - 1].at;
      const max = Math.max(100, Math.ceil(top * 1.2 / 50) * 50);
      let val = offersUI.simVal;
      if (val == null || val > max) val = offersUI.simVal = Math.round(ms[0].at * 0.7 / 10) * 10;
      const next = ms.find(m => val < m.at);
      const got = ms.filter(m => val >= m.at);
      const msg = next ? 'فاضلك <b>' + fmt(next.at - val) + '</b> وتاخد <b>' + esc(next.type === 'ship' ? 'شحن مجاني' : next.label) + '</b>'
        : 'مبروك! الطلب ده واخد ' + got.map(m => '<b>' + esc(m.type === 'ship' ? 'شحن مجاني' : m.label) + '</b>').join(' + ') + ' 🎉';
      const pct = Math.min(100, val / top * 100);
      if (!box.querySelector('.cat-sim-range')) {
        box.innerHTML = '<div class="cat-sim-head"><b>' + I('eye', { size: 16 }) + 'جرّب زي الزبون</b><span class="cat-hint">حرّك قيمة السلة وشوف الرسالة اللي هتظهرله</span></div>' +
          '<div class="cat-sim-msg" data-simmsg aria-live="polite"></div>' +
          '<div class="cat-sim-track" data-simtrack><i class="cat-sim-fill" data-simfill></i></div>' +
          '<label class="cat-sim-ctl"><span>قيمة السلة: <b data-simval></b></span><input type="range" class="cat-range cat-sim-range" min="0" step="10" data-simrange aria-label="قيمة السلة للتجربة"></label>';
      }
      const range = box.querySelector('[data-simrange]');
      range.max = String(max);
      if (Number(range.value) !== val) range.value = String(val);
      range.style.setProperty('--f', String(val / max));
      range.setAttribute('aria-valuetext', fmt(val));
      box.querySelector('[data-simval]').textContent = fmt(val);
      box.querySelector('[data-simmsg]').innerHTML = msg;
      box.querySelector('[data-simfill]').style.width = pct + '%';
      const track = box.querySelector('[data-simtrack]');
      $$('.cat-sim-mark', track).forEach(m => m.remove());
      ms.forEach(m => {
        const el = document.createElement('span');
        el.className = 'cat-sim-mark' + (val >= m.at ? ' on' : '');
        el.style.setProperty('--at', (m.at / top * 100) + '%');
        el.innerHTML = '<i>' + I(m.type === 'ship' ? 'truck' : 'gift', { size: 14 }) + '</i><em>' + fmt(m.at) + '</em>';
        track.appendChild(el);
      });
    }

    const refresh = rafOnce(() => {
      if (!root.isConnected) return;
      renderPreviews();
      saveBar.show(offersDirty());
    });

    function fillAll() {
      fillBinds(root, offersUI.state);
      occ.set(offersUI.state.giftBox.occasions);
      renderColors();
      clearErrs(root);
      renderPreviews();
      saveBar.show(offersDirty());
    }
    function showOffersErrors(errs) {
      clearErrs(root);
      errs.forEach(er => {
        let el = root.querySelector('[data-bind="' + er.bind + '"]:not([type="checkbox"])') || root.querySelector('[data-bind-err="' + (window.CSS && CSS.escape ? CSS.escape(er.bind) : er.bind) + '"]');
        if (er.bind === 'giftBox.colors') { const b = q('#' + e + '-cols-err'); if (b) b.textContent = er.msg; el = q('[data-act="gb-add"]'); return; }
        setErr(el, er.msg);
      });
      const first = errs[0] && (root.querySelector('[aria-invalid="true"]') || q('[data-act="gb-add"]'));
      focusEl(first);
      B.toast(errs.length === 1 ? errs[0].msg : 'فيه ' + cnt(errs.length, N.thing) + ' محتاجة تتظبط — متعلّمة بالأحمر', { type: 'error' });
    }
    function save() {
      const errs = validateOffers(offersUI.state);
      if (errs.length) { showOffersErrors(errs); return; }
      const o = offersOut(offersUI.state);
      const cur = S.getSettings();
      const patch = {
        freeShippingThreshold: o.freeShippingThreshold,
        gift: Object.assign({}, cur.gift, o.gift),
        discoverySet: Object.assign({}, cur.discoverySet, o.discoverySet),
        giftBox: Object.assign({}, cur.giftBox, o.giftBox),
        giftWrap: Object.assign({}, cur.giftWrap, o.giftWrap),
        announcement: Object.assign({}, cur.announcement, o.announcement)
      };
      const r = tryWrite(() => S.saveSettings(patch));
      if (!r.ok) return;
      setOffersBase();
      offersUI.state = offersFrom(S.getSettings());
      fillAll();
      B.toast('اتحفظت العروض — المتجر اتحدّث', { type: 'success' });
    }
    function revert() {
      setOffersBase();
      offersUI.state = offersFrom(S.getSettings());
      offersUI.simVal = null;
      fillAll();
      B.toast('رجّعنا آخر نسخة محفوظة');
    }

    /* coupons */
    function toggleCoupon(code, on, input) {
      const s = S.getSettings();
      const coupons = (s.coupons || []).map(c => (c.code === code ? Object.assign({}, c, { active: on }) : c));
      const r = tryWrite(() => S.saveSettings({ coupons }));
      if (!r.ok) { if (input) input.checked = !on; return; }
      B.toast(on ? 'الكوبون ' + code + ' شغال دلوقتي' : 'الكوبون ' + code + ' اتوقف', { type: 'success' });
    }
    async function deleteCoupon(code) {
      const s = S.getSettings();
      const list = s.coupons || [];
      const idx = list.findIndex(c => c.code === code);
      if (idx < 0) return;
      const inAnn = s.announcement && String(s.announcement.code || '').toUpperCase() === String(code).toUpperCase();
      const ok = await Admin.confirm({
        title: 'تمسح الكوبون ' + code + '؟',
        message: (inAnn ? 'الكود ده مكتوب في شريط الإعلان — هيفضل ظاهر هناك بس مش هيشتغل. ' : '') + 'الطلبات القديمة اللي استخدمته مش هتتأثر.',
        confirmText: 'امسح الكوبون', danger: true
      });
      if (!ok) return;
      const snap = clone(list[idx]);
      const r = tryWrite(() => S.saveSettings({ coupons: (S.getSettings().coupons || []).filter(c => c.code !== code) }));
      if (!r.ok) return;
      B.toast('اتمسح الكوبون ' + code, {
        duration: 7000, action: {
          label: 'تراجع', onClick: () => {
            const cur = S.getSettings().coupons || [];
            if (cur.some(c => String(c.code).toUpperCase() === String(snap.code).toUpperCase())) return;
            const next = cur.slice(); next.splice(Math.min(idx, next.length), 0, snap);
            if (tryWrite(() => S.saveSettings({ coupons: next })).ok) B.toast('رجع الكوبون ' + snap.code, { type: 'success' });
          }
        }
      });
    }

    /* events */
    root.addEventListener('input', ev => {
      const t = ev.target;
      if (t.hasAttribute('data-simrange')) { offersUI.simVal = Number(t.value); renderSim(offersOut(offersUI.state)); return; }
      const bind = t.getAttribute('data-bind');
      if (bind && t.type !== 'checkbox') {
        if (t.hasAttribute('data-num')) cleanNum(t);
        if (t.hasAttribute('data-upper')) applyCodeInput(t, q('[data-arhint]'));
        setPath(offersUI.state, bind, t.value);
        setErr(t, '');
        refresh();
        return;
      }
      const row = t.closest('.cat-gbcolor');
      if (row) {
        const c = offersUI.state.giftBox.colors.find(x => x.id === row.getAttribute('data-cid'));
        if (!c) return;
        if (t.hasAttribute('data-gbhex') && HEX.test(t.value)) c.hex = t.value.toLowerCase();
        if (t.hasAttribute('data-gbname')) { c.name = t.value; setErr(t, ''); }
        refresh();
      }
    });
    root.addEventListener('change', ev => {
      const t = ev.target;
      const bind = t.getAttribute('data-bind');
      if (bind && t.type === 'checkbox') { setPath(offersUI.state, bind, t.checked); refresh(); return; }
      if (t.getAttribute('data-act') === 'cp-toggle') toggleCoupon(t.getAttribute('data-code'), t.checked, t);
    });
    root.addEventListener('click', ev => {
      const go = ev.target.closest('[data-goto]');
      if (go) { scrollToEl(q('[data-sec="' + go.getAttribute('data-goto') + '"]')); return; }
      const b = ev.target.closest('[data-act]');
      if (!b) return;
      const act = b.getAttribute('data-act');
      if (act === 'cp-new') openCouponEditor(null);
      else if (act === 'cp-edit') openCouponEditor(b.getAttribute('data-code'));
      else if (act === 'cp-del') deleteCoupon(b.getAttribute('data-code'));
      else if (act === 'ds-count') { offersUI.state.discoverySet.count = Number(b.getAttribute('data-n')); refresh(); }
      else if (act === 'gb-add') {
        const cols = offersUI.state.giftBox.colors;
        const id = 'c-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
        cols.push({ id, name: '', hex: ['#0a6b3c', '#151515', '#6b1028', '#efe6d2', '#1e3a8a', '#b45309'][cols.length % 6] });
        renderColors(); refresh();
        const inp = root.querySelector('.cat-gbcolor[data-cid="' + id + '"] [data-gbname]');
        if (inp) focusEl(inp);
        const ce = q('#' + e + '-cols-err'); if (ce) ce.textContent = '';
      } else if (act === 'gb-del') {
        const row = b.closest('.cat-gbcolor');
        const cols = offersUI.state.giftBox.colors;
        const i = cols.findIndex(x => x.id === row.getAttribute('data-cid'));
        if (i >= 0) cols.splice(i, 1);
        renderColors(); refresh();
        const nb = root.querySelectorAll('.cat-gbcolor [data-act="gb-del"]')[Math.min(i, cols.length - 1)] || q('[data-act="gb-add"]');
        if (nb) nb.focus();
      }
    });
    bindSaveShortcut(root, () => { if (offersDirty()) save(); });

    renderCoupons();
    fillAll();
    ctx.on('settings', live(root, d => {
      renderCoupons();
      const wasDirty = offersDirty();
      setOffersBase();
      if (!wasDirty) { offersUI.state = offersFrom(S.getSettings()); fillAll(); }
      else if (d && d.remote) saveBar.show(true, 'العروض اتغيّرت من تاب تاني وانت بتعدّل — «تراجع» يحمّل الجديد، و«حفظ» يكتب تعديلاتك فوقها');
      else refresh();
    }));
    ctx.on('products', live(root, () => renderPreviews()));
    ctx.on('orders', live(root, () => renderCoupons()));
    if (ctx.params.section) setTimeout(() => scrollToEl(q('[data-sec="' + ctx.params.section + '"]')), 60);
    if (ctx.params.coupon === 'new') openCouponEditor(null);
  }

  function offersOnLeave() {
    if (offersRoot && offersUI.state && offersDirty()) {
      offersDraft = clone(offersUI.state);
      B.toast('تعديلات العروض لسه ماتحفظتش — هتلاقيها مستنياك', { duration: 7000, action: { label: 'ارجع لها', onClick: () => Admin.go('offers') } });
    } else offersDraft = null;
    offersRoot = null;
    offersUI.state = null;
  }

  /* ---------- coupon editor (Admin.panel modal) ---------- */
  function openCouponEditor(code) {
    const s = S.getSettings();
    const list = Array.isArray(s.coupons) ? s.coupons : [];
    const orig = code ? list.find(c => c.code === code) : null;
    if (code && !orig) { B.toast('الكوبون ده مش موجود', { type: 'error' }); return; }
    const st = orig
      ? { code: orig.code, type: orig.type === 'fixed' ? 'fixed' : 'percent', value: str(orig.value), minOrder: str(orig.minOrder || 0), active: orig.active !== false }
      : { code: '', type: 'percent', value: '10', minOrder: '0', active: true };
    const e = nid('cp');
    const pn = Admin.panel({ title: orig ? 'تعديل الكوبون ' + orig.code : 'كوبون جديد', side: 'modal', size: 'sm' });
    pn.el.classList.add('modal-sm', 'cat-coupon-modal');
    const P = pn.el;
    const q = sel => P.querySelector(sel);
    pn.body.innerHTML =
      '<div class="cat-cp">' +
      '<div class="cat-ticket cat-ticket-preview" data-cpv aria-hidden="true"></div>' +
      '<div class="field cat-field"><div class="cat-label-row"><label for="' + e + '-code">الكود</label>' +
      '<button type="button" class="cat-linkbtn" data-act="cp-gen">' + I('sparkle', { size: 14 }) + 'ولّد كود</button></div>' +
      '<input class="input ltr cat-code-input" id="' + e + '-code" type="text" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ARABIA10" value="' + esc(st.code) + '"' +
      ' data-cp="code" data-err-id="' + e + '-code-err" aria-describedby="' + e + '-code-hint ' + e + '-code-err">' +
      '<p class="cat-hint" id="' + e + '-code-hint">حروف إنجليزي وأرقام بس، من ٣ لـ ٢٠. <span data-arhint hidden>حوّلنا الحروف العربي لإنجليزي — اتأكد إن الكيبورد إنجليزي.</span></p>' +
      '<p class="field-error" id="' + e + '-code-err"></p></div>' +
      '<div class="field cat-field"><span class="cat-legend" id="' + e + '-type-l">نوع الخصم</span><div class="seg cat-seg" role="group" aria-labelledby="' + e + '-type-l">' +
      '<button type="button" data-act="cp-type" data-v="percent">نسبة ٪</button><button type="button" data-act="cp-type" data-v="fixed">مبلغ ثابت</button></div></div>' +
      '<div class="cat-cp-grid">' +
      '<div class="field cat-field"><label for="' + e + '-val">قيمة الخصم</label><div class="cat-affix"><input class="input ltr" id="' + e + '-val" type="text" inputmode="numeric" autocomplete="off" value="' + esc(st.value) + '" data-cp="value" data-err-id="' + e + '-val-err" aria-describedby="' + e + '-val-err"><span class="cat-affix-txt" data-valsuffix aria-hidden="true"></span></div><p class="field-error" id="' + e + '-val-err"></p></div>' +
      '<div class="field cat-field"><label for="' + e + '-min">أقل قيمة للطلب</label><div class="cat-affix"><input class="input ltr" id="' + e + '-min" type="text" inputmode="numeric" autocomplete="off" value="' + esc(st.minOrder) + '" data-cp="minOrder" data-err-id="' + e + '-min-err" aria-describedby="' + e + '-min-hint ' + e + '-min-err"><span class="cat-affix-txt" aria-hidden="true">ج.م</span></div><p class="cat-hint" id="' + e + '-min-hint">٠ = على أي طلب</p><p class="field-error" id="' + e + '-min-err"></p></div>' +
      '</div>' +
      '<div class="cat-toggle-row"><div><b id="' + e + '-act-l">الكوبون شغال</b><p class="cat-hint">لو قفلته، الكود مش هيشتغل لحد ما تفتحه تاني.</p></div>' +
      '<label class="switch"><input type="checkbox" data-cp="active" aria-labelledby="' + e + '-act-l"' + (st.active ? ' checked' : '') + '><span></span></label></div>' +
      '</div>';
    pn.showFoot('<button type="button" class="btn btn-gold" data-act="cp-save">' + I('check') + 'حفظ الكوبون</button><button type="button" class="btn btn-ghost" data-act="cp-cancel">إلغاء</button>');

    const taken = c => (S.getSettings().coupons || []).some(x => x !== orig && (!orig || x.code !== orig.code) && String(x.code).toUpperCase() === c);
    function draw() {
      $$('[data-act="cp-type"]', P).forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === st.type)));
      q('[data-valsuffix]').textContent = st.type === 'percent' ? '٪' : 'ج.م';
      const v = toNum(st.value), m = toNum(st.minOrder);
      const c = { code: st.code || 'CODE', type: st.type, value: isFinite(v) ? v : 0, minOrder: isFinite(m) ? m : 0 };
      q('[data-cpv]').className = 'cat-ticket cat-ticket-preview' + (st.active ? '' : ' is-off');
      q('[data-cpv]').innerHTML = '<div class="cat-ticket-main"><span class="cat-ticket-code" dir="ltr">' + esc(c.code) + '</span><b class="cat-ticket-val">' + esc(couponDesc(c)) + '</b>' +
        '<span class="cat-ticket-min">' + esc(couponMin(c)) + '</span></div>';
    }
    function save() {
      const errs = [];
      const codeV = codeFromTyping(st.code).code;
      const v = toNum(st.value), m = toNum(st.minOrder === '' ? '0' : st.minOrder);
      if (!/^[A-Z0-9]{3,20}$/.test(codeV)) errs.push(['code', codeV ? 'الكود لازم يبقى من ٣ لـ ٢٠ حرف إنجليزي أو رقم' : 'اكتب الكود']);
      else if (taken(codeV)) errs.push(['code', 'فيه كوبون تاني بنفس الكود']);
      if (!isFinite(v) || !Number.isInteger(v) || v <= 0) errs.push(['value', 'اكتب قيمة الخصم']);
      else if (st.type === 'percent' && v > 95) errs.push(['value', 'النسبة لازم تبقى من ١ لـ ٩٥٪']);
      else if (st.type === 'fixed' && v > 100000) errs.push(['value', 'المبلغ ده كبير أوي']);
      if (!isFinite(m) || !Number.isInteger(m) || m < 0 || m > 1000000) errs.push(['minOrder', 'اكتب مبلغ صحيح (أو ٠)']);
      if (st.type === 'fixed' && isFinite(v) && isFinite(m) && m > 0 && v >= m) errs.push(['value', 'الخصم لازم يبقى أقل من أقل قيمة للطلب']);
      clearErrs(P);
      if (errs.length) {
        errs.forEach(([f, msg]) => setErr(q('[data-cp="' + f + '"]'), msg));
        focusEl(q('[data-cp="' + errs[0][0] + '"]'));
        return;
      }
      const next = { code: codeV, type: st.type, value: v, minOrder: m, active: !!st.active };
      const fresh = S.getSettings();
      const cur = (fresh.coupons || []).slice();
      const idx = orig ? cur.findIndex(c => c.code === orig.code) : -1;
      if (idx >= 0) cur[idx] = Object.assign({}, cur[idx], next); else cur.push(next);
      const patch = { coupons: cur };
      let movedAnn = false;
      if (orig && orig.code !== codeV && fresh.announcement && String(fresh.announcement.code || '').toUpperCase() === String(orig.code).toUpperCase()) {
        patch.announcement = Object.assign({}, fresh.announcement, { code: codeV });
        movedAnn = true;
      }
      if (movedAnn && offersUI.state && codeFromTyping(offersUI.state.announcement.code).code === String(orig.code).toUpperCase()) {
        offersUI.state.announcement.code = codeV;
        const inp = offersRoot && offersRoot.querySelector('[data-bind="announcement.code"]');
        if (inp) inp.value = codeV;
      }
      const r = tryWrite(() => S.saveSettings(patch));
      if (!r.ok) return;
      pn.close();
      B.toast((orig ? 'اتحفظ الكوبون ' : 'اتعمل الكوبون ') + codeV + (movedAnn ? ' — وغيّرنا الكود في شريط الإعلان كمان' : ''), { type: 'success' });
      if (offersRoot) setTimeout(() => {
        const t = offersRoot && offersRoot.querySelector('.cat-ticket[data-code="' + (window.CSS && CSS.escape ? CSS.escape(codeV) : codeV) + '"]');
        if (t) { flash(t); const ed = t.querySelector('[data-act="cp-edit"]'); if (ed) { try { ed.focus({ preventScroll: true }); } catch (err) { ed.focus(); } } }
      }, 60);
    }
    P.addEventListener('input', ev => {
      const t = ev.target;
      const f = t.getAttribute('data-cp');
      if (!f || f === 'active') return;
      if (f === 'code') applyCodeInput(t, q('[data-arhint]'));
      else cleanNum(t);
      st[f] = t.value;
      setErr(t, '');
      draw();
    });
    P.addEventListener('change', ev => { if (ev.target.getAttribute('data-cp') === 'active') { st.active = ev.target.checked; draw(); } });
    P.addEventListener('click', ev => {
      const b = ev.target.closest('[data-act]');
      if (!b) return;
      const act = b.getAttribute('data-act');
      if (act === 'cp-type') { st.type = b.getAttribute('data-v'); draw(); }
      else if (act === 'cp-gen') {
        const words = ['ARABIA', 'OUD', 'MUSK', 'AMBER', 'GOLD', 'ROSE', 'VIP', 'GIFT', 'EID'];
        const v = Math.round(toNum(st.value)) || 10;
        let c = '';
        for (let i = 0; i < 60 && (!c || taken(c)); i++) c = (words[Math.floor(Math.random() * words.length)] + (i < 20 ? v : v + Math.floor(Math.random() * 90 + 10))).slice(0, 20);
        if (taken(c)) c = 'AR' + Math.random().toString(36).slice(2, 8).toUpperCase();
        st.code = c;
        const inp = q('[data-cp="code"]'); inp.value = c; setErr(inp, '');
        draw(); flash(q('[data-cpv]'));
      } else if (act === 'cp-save') save();
      else if (act === 'cp-cancel') pn.close();
    });
    P.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' && ev.target.matches && ev.target.matches('input[type="text"]')) { ev.preventDefault(); save(); }
    });
    draw();
    if (!orig && window.matchMedia && matchMedia('(pointer:fine)').matches) setTimeout(() => { const c = q('[data-cp="code"]'); if (c && topLayer() === P) c.focus(); }, 120);
  }

  /* ================================================================== */
  /* SETTINGS                                                             */
  /* ================================================================== */
  const ZONE_FALLBACK = { cairo: 'القاهرة الكبرى', alex: 'الإسكندرية والدلتا', canal: 'مدن القناة', upper: 'الصعيد', remote: 'المحافظات الحدودية' };
  const ZONE_IDS = (() => { const ids = []; S.GOVERNORATES.forEach(g => { if (ids.indexOf(g.zone) < 0) ids.push(g.zone); }); return ids; })();
  const SOCIAL = [
    { id: 'instagram', name: 'إنستجرام', base: 'https://instagram.com/', ph: '@arabia.perfumes أو لينك الصفحة' },
    { id: 'facebook', name: 'فيسبوك', base: 'https://facebook.com/', ph: 'لينك الصفحة أو اسمها' },
    { id: 'tiktok', name: 'تيك توك', base: 'https://www.tiktok.com/@', ph: '@arabia.perfumes' }
  ];
  const SOCIAL_ICONS = {
    instagram: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M14.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H9.2v3h2.5V21"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 3c.4 2.6 2.2 4.3 5 4.5"/></svg>'
  };
  function localPhone(p) {
    let d = S.normalizePhone(p || '');
    if (d.indexOf('0020') === 0) d = '0' + d.slice(4);
    else if (d.indexOf('20') === 0 && d.length === 12) d = '0' + d.slice(2);
    return d;
  }
  /** '' → '' · '@handle' / 'handle' / 'instagram.com/x' / full URL → https URL · invalid → null */
  function socialUrl(id, raw) {
    let v = S.toLatinDigits(String(raw || '')).trim();
    if (!v) return '';
    const net = SOCIAL.find(x => x.id === id);
    if (/^@?[\w.\-]{2,60}$/.test(v) && (v[0] === '@' || v.indexOf('.') < 0)) return net.base + v.replace(/^@/, '');
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
    try {
      const u = new URL(v);
      if (!/^https?:$/.test(u.protocol) || u.hostname.indexOf('.') < 0 || /\s/.test(v)) return null;
      return u.href;
    } catch (e) { return null; }
  }

  let settingsDraft = null;
  let settingsRoot = null;
  const settingsUI = { state: null, base: '' };
  let lastLogoName = S.getSettings().storeName;   // what the shell drew at boot

  function settingsFrom(s) {
    const zones = Array.isArray(s.shippingZones) ? s.shippingZones : [];
    const soc = s.social || {};
    return {
      storeName: String(s.storeName || ''), tagline: String(s.tagline || ''),
      whatsapp: localPhone(s.whatsapp),
      shippingZones: ZONE_IDS.map(id => { const z = zones.find(x => x && x.id === id) || {}; return { id, name: String(z.name || ZONE_FALLBACK[id] || id), price: str(z.price) }; }),
      lowStockThreshold: str(s.lowStockThreshold),
      social: { instagram: String(soc.instagram || ''), facebook: String(soc.facebook || ''), tiktok: String(soc.tiktok || '') }
    };
  }
  function settingsOut(st) {
    const n = v => { const x = toNum(v); return isFinite(x) ? Math.round(x) : NaN; };
    return {
      storeName: st.storeName.trim().replace(/\s+/g, ' '), tagline: st.tagline.trim(),
      whatsapp: S.isValidEgPhone(st.whatsapp) ? S.toIntlPhone(localPhone(st.whatsapp)) : '!' + st.whatsapp,
      shippingZones: st.shippingZones.map(z => ({ id: z.id, price: n(z.price) })),
      lowStockThreshold: n(st.lowStockThreshold),
      social: { instagram: socialUrl('instagram', st.social.instagram), facebook: socialUrl('facebook', st.social.facebook), tiktok: socialUrl('tiktok', st.social.tiktok) }
    };
  }
  function validateSettings(st) {
    const o = settingsOut(st), errs = [];
    const add = (bind, msg) => errs.push({ bind, msg });
    if (!o.storeName) add('storeName', 'اكتب اسم المتجر');
    else if (o.storeName.length < 2) add('storeName', 'الاسم قصير أوي');
    if (!S.isValidEgPhone(st.whatsapp)) add('whatsapp', st.whatsapp.trim() ? 'الرقم ده مش موبايل مصري صحيح (010 / 011 / 012 / 015 + ٨ أرقام)' : 'اكتب رقم الواتساب');
    o.shippingZones.forEach((z, i) => { if (!isFinite(z.price) || z.price < 0 || z.price > 10000) add('shippingZones.' + i + '.price', 'اكتب سعر الشحن (أو ٠)'); });
    if (!isFinite(o.lowStockThreshold) || o.lowStockThreshold < 0 || o.lowStockThreshold > 999) add('lowStockThreshold', 'اكتب رقم من ٠ لـ ٩٩٩');
    SOCIAL.forEach(x => { if (o.social[x.id] === null) add('social.' + x.id, 'اللينك ده مش مظبوط — جرّب تنسخه من المتصفح'); });
    return errs;
  }
  const settingsDirty = () => !!settingsUI.state && JSON.stringify(settingsOut(settingsUI.state)) !== settingsUI.base;
  const setSettingsBase = () => { settingsUI.base = JSON.stringify(settingsOut(settingsFrom(S.getSettings()))); };

  /** the shell draws its sidebar logo once; keep it in sync with the store name */
  function syncShellLogo() {
    const name = S.getSettings().storeName;
    if (name === lastLogoName) return;
    lastLogoName = name;
    const side = document.querySelector('.side-logo');
    if (side) side.innerHTML = B.logo({ variant: 'compact' });
    const mark = document.querySelector('.topbar-brand .brand-logo');
    if (mark) mark.setAttribute('aria-label', name);
  }

  function storageUsage() {
    const parts = { products: 0, orders: 0, settings: 0, other: 0 };
    let total = 0, images = 0, imgCount = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k.indexOf(NS) !== 0) continue;
        const n = k.length + (localStorage.getItem(k) || '').length;
        total += n;
        const key = k.slice(NS.length);
        if (Object.prototype.hasOwnProperty.call(parts, key)) parts[key] += n; else parts.other += n;
      }
      S.getProducts({ includeInactive: true }).forEach(p => { if (p.image) { imgCount++; images += String(p.image).length; } });
    } catch (e) { return null; }
    return { total, parts, images, imgCount };
  }

  function backupProblem(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || d.app !== 'arabia-perfumes') return 'الملف ده مش نسخة احتياطية من المتجر';
    if (!Array.isArray(d.products)) return 'النسخة دي ناقصة — مفيهاش منتجات';
    if (d.products.some(p => !p || typeof p !== 'object' || !p.id || !Array.isArray(p.variants))) return 'فيه منتجات في النسخة دي بياناتها بايظة';
    if (d.orders != null && !Array.isArray(d.orders)) return 'الطلبات في النسخة دي بايظة';
    if ((d.orders || []).some(o => !o || !o.id || !o.customer || !Array.isArray(o.lines) || !o.totals)) return 'فيه طلبات في النسخة دي بياناتها بايظة';
    if (d.waitlist != null && !Array.isArray(d.waitlist)) return 'قايمة «بلّغني لما يرجع» في النسخة دي بايظة';
    if (d.settings != null && (typeof d.settings !== 'object' || Array.isArray(d.settings))) return 'الإعدادات في النسخة دي بايظة';
    return null;
  }
  /** Store.importData keeps settings as-is — make the numbers real numbers so totals can't break */
  function cleanImportedSettings(s) {
    s = s && typeof s === 'object' ? clone(s) : {};
    // num: optional key (absent is fine) · req: the key must be there and be a number
    const num = (o, k, min) => { if (!o || !(k in o)) return true; const n = toNum(o[k]); if (isFinite(n) && n >= (min || 0)) { o[k] = Math.round(n); return true; } return false; };
    const req = (o, k, min) => !!o && typeof o === 'object' && (k in o) && num(o, k, min);
    if (!num(s, 'freeShippingThreshold')) delete s.freeShippingThreshold;
    if (!num(s, 'lowStockThreshold')) delete s.lowStockThreshold;
    if ('gift' in s && !req(s.gift, 'threshold', 1)) delete s.gift;
    if ('discoverySet' in s && !(req(s.discoverySet, 'price') && req(s.discoverySet, 'count', 2))) delete s.discoverySet;
    if (s.discoverySet) s.discoverySet.count = Math.min(5, s.discoverySet.count);
    if ('giftBox' in s && !(req(s.giftBox, 'price') && Array.isArray(s.giftBox.colors) && Array.isArray(s.giftBox.occasions))) delete s.giftBox;
    if (s.giftBox) {
      s.giftBox.colors = s.giftBox.colors.filter(c => c && HEX.test(c.hex || '') && String(c.name || '').trim());
      s.giftBox.occasions = s.giftBox.occasions.filter(o => typeof o === 'string' && o.trim());
      if (!s.giftBox.colors.length) delete s.giftBox;
    }
    if ('giftWrap' in s && !req(s.giftWrap, 'price')) delete s.giftWrap;
    if ('announcement' in s && (!s.announcement || typeof s.announcement !== 'object')) delete s.announcement;
    if (s.shippingZones) {
      if (!Array.isArray(s.shippingZones)) delete s.shippingZones;
      else {
        s.shippingZones = s.shippingZones.filter(z => z && z.id && num(z, 'price'));
        if (ZONE_IDS.some(id => !s.shippingZones.some(z => z.id === id))) delete s.shippingZones;
      }
    }
    if (s.coupons) {
      if (!Array.isArray(s.coupons)) delete s.coupons;
      else s.coupons = s.coupons.filter(c => c && /^[A-Z0-9]{1,20}$/i.test(String(c.code || '')) && num(c, 'value', 0) && num(c, 'minOrder', 0));
    }
    if ('adminPin' in s) { const pin = S.toLatinDigits(String(s.adminPin)); if (/^\d{4,8}$/.test(pin)) s.adminPin = pin; else delete s.adminPin; }
    if (s.whatsapp && !S.isValidEgPhone(s.whatsapp)) delete s.whatsapp;
    return s;
  }

  function renderSettings(container, ctx) {
    const root = document.createElement('div');
    root.className = 'cat-page cat-settings';
    container.appendChild(root);
    settingsRoot = root;
    const st = settingsDraft ? clone(settingsDraft) : settingsFrom(S.getSettings());
    settingsDraft = null;
    settingsUI.state = st;
    setSettingsBase();
    const e = nid('st');
    const NAV = [
      { id: 'identity', name: 'اسم المتجر', icon: 'store' }, { id: 'contact', name: 'الواتساب والسوشيال', icon: 'phone' },
      { id: 'zones', name: 'الشحن', icon: 'truck' }, { id: 'stock', name: 'المخزون', icon: 'box' },
      { id: 'pin', name: 'الرقم السري', icon: 'shield' }, { id: 'data', name: 'النسخ الاحتياطي', icon: 'download' }
    ];
    root.innerHTML =
      '<header class="cat-hero"><div class="cat-hero-text"><p class="eyebrow">' + B.gem({ size: 16 }) + 'الإعدادات</p>' +
      '<h2 class="cat-hero-title">إعدادات المتجر</h2><p class="cat-hero-sub">الاسم والتواصل والشحن والأمان — وأي تغيير بيوصل للمتجر على طول.</p></div></header>' +
      sectionNav(NAV) +
      '<div class="cat-cols">' +
      '<div class="cat-col">' +
      /* identity */
      '<section class="cat-sec" data-sec="identity">' + secHead('store', 'اسم المتجر واللوجو', 'اللوجو الدهبي بيتكتب بالاسم ده في المتجر ولوحة التحكم.') +
      '<div class="cat-sec-body">' +
      '<div class="cat-logo-pv" data-logopv aria-hidden="true"></div>' +
      txtInput({ id: e + '-name', bind: 'storeName', label: 'اسم المتجر', max: 30, ph: 'العربية للعطور' }) +
      '<p class="cat-warn cat-warn-inline" data-longname hidden>' + I('info', { size: 16 }) + '<span>الاسم طويل — اللوجو هيبان أصغر. الأحسن من ٢ لـ ٣ كلمات.</span></p>' +
      txtInput({ id: e + '-tag', bind: 'tagline', label: 'جملة تعريفية', max: 60, ph: 'فخامة الريحة العربية' }) +
      '</div></section>' +
      /* shipping zones */
      '<section class="cat-sec" data-sec="zones">' + secHead('truck', 'أسعار الشحن', 'سعر الشحن لكل منطقة — الزبون بيشوفه أول ما يختار محافظته.') +
      '<div class="cat-sec-body"><div class="cat-zones" data-zones></div>' +
      '<p class="cat-note" data-freeship></p></div></section>' +
      '</div>' +
      '<div class="cat-col">' +
      /* contact */
      '<section class="cat-sec" data-sec="contact">' + secHead('phone', 'الواتساب والسوشيال', 'الطلبات والاستفسارات بتوصل على الرقم ده.') +
      '<div class="cat-sec-body">' +
      '<div class="field cat-field"><label for="' + e + '-wa">رقم الواتساب</label><div class="cat-wa-row">' +
      '<input class="input ltr" id="' + e + '-wa" type="tel" inputmode="tel" autocomplete="tel" data-bind="whatsapp" maxlength="20" placeholder="01012345678" data-err-id="' + e + '-wa-err" aria-describedby="' + e + '-wa-hint ' + e + '-wa-err">' +
      '<a class="btn btn-wa cat-wa-test" data-watest target="_blank" rel="noopener">' + I('whatsapp') + 'جرّب</a></div>' +
      '<p class="cat-hint" id="' + e + '-wa-hint">موبايل مصري (010 / 011 / 012 / 015) — تقدر تكتبه بالأرقام العربي. «جرّب» بيفتح محادثة مع الرقم ده.</p><p class="field-error" id="' + e + '-wa-err"></p></div>' +
      SOCIAL.map(x => '<div class="field cat-field"><label for="' + e + '-so-' + x.id + '">' + SOCIAL_ICONS[x.id] + x.name + '</label><div class="cat-wa-row">' +
        '<input class="input ltr" id="' + e + '-so-' + x.id + '" type="text" inputmode="url" autocomplete="off" spellcheck="false" data-bind="social.' + x.id + '" maxlength="200" placeholder="' + esc(x.ph) + '" data-err-id="' + e + '-so-' + x.id + '-err" aria-describedby="' + e + '-so-' + x.id + '-err">' +
        '<a class="icon-btn cat-so-open" data-soopen="' + x.id + '" target="_blank" rel="noopener" aria-label="افتح صفحة ' + x.name + '">' + I('external') + '</a></div>' +
        '<p class="field-error" id="' + e + '-so-' + x.id + '-err"></p></div>').join('') +
      '</div></section>' +
      /* stock threshold */
      '<section class="cat-sec" data-sec="stock">' + secHead('box', 'تنبيه المخزون', 'أي مقاس كميته وصلت للرقم ده أو أقل بيتعلّم «قرب يخلص» — وبيظهر للزبون «فاضل ٢ بس».') +
      '<div class="cat-sec-body">' + numInput({ id: e + '-low', bind: 'lowStockThreshold', label: 'نبّهني لما الكمية توصل لـ', suffix: 'قطع' }) +
      '<p class="cat-note" data-lowinfo aria-live="polite"></p></div></section>' +
      /* PIN */
      '<section class="cat-sec" data-sec="pin">' + secHead('shield', 'الرقم السري للوحة التحكم', 'غيّر رقم الدخول — من ٤ لـ ٨ أرقام.') +
      '<div class="cat-sec-body"><form class="cat-pin" data-pinform novalidate autocomplete="off">' +
      '<input type="text" name="username" autocomplete="username" value="admin" class="sr-only" tabindex="-1" aria-hidden="true">' +
      [['current', 'الرقم السري الحالي', 'current-password'], ['next', 'الرقم الجديد', 'new-password'], ['confirm', 'اكتب الجديد تاني', 'new-password']].map(f =>
        '<div class="field cat-field"><label for="' + e + '-pin-' + f[0] + '">' + f[1] + '</label>' +
        '<input class="input ltr cat-pin-input" id="' + e + '-pin-' + f[0] + '" type="password" inputmode="numeric" maxlength="8" autocomplete="' + f[2] + '" data-pin="' + f[0] + '" data-err-id="' + e + '-pin-' + f[0] + '-err" aria-describedby="' + e + '-pin-' + f[0] + '-err">' +
        (f[0] === 'next' ? '<div class="cat-pin-dots" data-pindots aria-hidden="true"></div>' : '') +
        '<p class="field-error" id="' + e + '-pin-' + f[0] + '-err"></p></div>').join('') +
      '<div class="cat-pin-actions"><button type="button" class="btn btn-ghost btn-sm" data-act="pin-show" aria-pressed="false">' + I('eye') + '<span>اظهر الأرقام</span></button>' +
      '<button type="submit" class="btn btn-gold">' + I('shield') + 'غيّر الرقم السري</button></div></form></div></section>' +
      '</div></div>' +
      /* data */
      '<section class="cat-sec cat-sec-data" data-sec="data">' + secHead('download', 'البيانات والنسخ الاحتياطي', 'كل بيانات المتجر محفوظة في المتصفح ده — خد نسخة احتياطية قبل أي تغيير كبير.') +
      '<div class="cat-sec-body">' +
      '<div class="cat-meter" data-meter></div>' +
      '<div class="cat-backup" data-backupdrop>' +
      '<div class="cat-backup-txt"><b>' + I('download', { size: 18 }) + 'نسخة احتياطية</b><p class="cat-hint">ملف واحد فيه المنتجات والطلبات والعروض والإعدادات. تقدر ترجّعه في أي وقت — أو تسحبه وتسيبه هنا.</p></div>' +
      '<div class="cat-backup-actions"><button type="button" class="btn btn-gold" data-act="export">' + I('download') + 'نزّل نسخة احتياطية</button>' +
      '<button type="button" class="btn btn-outline" data-act="import">' + I('upload') + 'استرجع نسخة</button>' +
      '<input type="file" accept="application/json,.json" data-import hidden aria-hidden="true" tabindex="-1"></div></div>' +
      '<div class="cat-danger"><div><b>' + I('alert', { size: 18 }) + 'رجّع بيانات الديمو الأصلية</b>' +
      '<p class="cat-hint">بيمسح كل التعديلات والطلبات ويرجّع المنتجات والعروض زي أول مرة. الرقم السري هيرجع ١٢٣٤.</p></div>' +
      '<button type="button" class="btn btn-danger" data-act="reset">' + I('exchange') + 'رجّع الديمو</button></div>' +
      '</div></section>';

    const saveBar = makeSaveBar(root, { onSave: save, onRevert: revert });
    const q = s => root.querySelector(s);

    function renderZones() {
      q('[data-zones]').innerHTML = settingsUI.state.shippingZones.map((z, i) => {
        const govs = S.GOVERNORATES.filter(g => g.zone === z.id);
        const id = e + '-z-' + z.id;
        return '<div class="cat-zone"><div class="cat-zone-info"><b>' + esc(z.name) + '</b>' +
          '<span class="cat-zone-n">' + fmtNum(govs.length) + ' ' + (govs.length > 10 ? 'محافظة' : 'محافظات') + '</span>' +
          '<p class="cat-zone-govs">' + govs.map(g => esc(g.name)).join('، ') + '</p></div>' +
          '<div class="field cat-field cat-zone-price"><label class="sr-only" for="' + id + '">سعر الشحن لـ ' + esc(z.name) + '</label>' +
          '<div class="cat-affix"><input class="input ltr" id="' + id + '" type="text" inputmode="numeric" autocomplete="off" data-bind="shippingZones.' + i + '.price" data-num placeholder="0" data-err-id="' + id + '-err" aria-describedby="' + id + '-err">' +
          '<span class="cat-affix-txt" aria-hidden="true">ج.م</span></div><p class="field-error" id="' + id + '-err"></p></div></div>';
      }).join('');
    }
    function renderMeter() {
      const u = storageUsage();
      const box = q('[data-meter]');
      if (!u) { box.innerHTML = '<p class="cat-hint">مش قادرين نقرا مساحة التخزين في المتصفح ده.</p>'; return; }
      const pct = Math.min(100, u.total / QUOTA_CHARS * 100);
      const tone = pct >= 85 ? 'is-danger' : pct >= 60 ? 'is-warn' : '';
      const seg = (k, cls, label) => ({ k, cls, label, n: u.parts[k], w: u.parts[k] / QUOTA_CHARS * 100 });
      const segs = [seg('products', 'p', 'المنتجات والصور'), seg('orders', 'o', 'الطلبات'), seg('settings', 's', 'الإعدادات والعروض'), seg('other', 'x', 'السلة والمفضلة وغيرها')];
      const pf = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: pct < 10 ? 1 : 0 }).format(pct);
      box.className = 'cat-meter ' + tone;
      box.innerHTML = '<div class="cat-meter-head"><b>المساحة المستخدمة في المتصفح</b><span>' + sizeLabel(u.total) + ' من حوالي ٥ م.ب — <b>' + pf + '٪</b></span></div>' +
        '<div class="cat-meter-bar" role="meter" aria-label="مساحة التخزين المستخدمة" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(pct) + '" aria-valuetext="' + pf + '٪">' +
        segs.map(s => '<i class="cat-meter-seg cat-meter-' + s.cls + '" style="width:' + Math.max(s.n ? 0.6 : 0, s.w).toFixed(2) + '%"></i>').join('') + '</div>' +
        '<ul class="cat-meter-legend">' + segs.map(s => '<li><i class="cat-meter-' + s.cls + '"></i>' + esc(s.label) + ' <b>' + sizeLabel(s.n) + '</b></li>').join('') + '</ul>' +
        '<p class="cat-hint">' + (u.imgCount ? 'عندك ' + (u.imgCount === 1 ? 'صورة واحدة' : cnt(u.imgCount, N.image)) + ' للمنتجات واخدة ' + sizeLabel(u.images) + ' — الصور هي أكتر حاجة بتاخد مساحة.' : 'مفيش صور مرفوعة — كل المنتجات بترسم الإزازة لوحدها، فالمساحة قليلة جدًا.') +
        (pct >= 85 ? ' <b class="cat-danger-txt">المساحة قربت تخلص: صغّر الصور أو امسح منتجات وطلبات قديمة.</b>' : '') + '</p>';
    }
    function renderPreviews() {
      const o = settingsOut(settingsUI.state);
      const name = o.storeName || 'اسم المتجر';
      const lp = q('[data-logopv]');
      if (lp.getAttribute('data-name') !== name) {
        lp.setAttribute('data-name', name);
        lp.innerHTML = '<div class="cat-logo-full">' + B.logo({ variant: 'full', title: name }) + '</div><div class="cat-logo-compact">' + B.logo({ variant: 'compact', title: name }) + '</div>';
      }
      q('[data-longname]').hidden = o.storeName.length <= 18;
      $$('[data-count-for]', root).forEach(x => {
        const inp = root.querySelector('[data-bind="' + x.getAttribute('data-count-for') + '"]');
        if (inp) x.textContent = fmtNum(inp.value.length) + ' / ' + fmtNum(Number(inp.getAttribute('maxlength')) || 0);
      });
      // WhatsApp test link (uses what is typed — test before saving)
      const wa = q('[data-watest]');
      const ok = S.isValidEgPhone(settingsUI.state.whatsapp);
      if (ok) wa.href = S.waLink(settingsUI.state.whatsapp, 'رسالة تجربة من لوحة تحكم ' + name + ' ✅'); else wa.removeAttribute('href');
      wa.classList.toggle('cat-disabled', !ok);
      if (ok) { wa.removeAttribute('aria-disabled'); wa.removeAttribute('tabindex'); } else { wa.setAttribute('aria-disabled', 'true'); wa.setAttribute('tabindex', '-1'); }
      SOCIAL.forEach(x => {
        const a = q('[data-soopen="' + x.id + '"]');
        const url = o.social[x.id];
        if (url) { a.href = url; a.classList.remove('cat-disabled'); a.removeAttribute('aria-disabled'); a.removeAttribute('tabindex'); }
        else { a.removeAttribute('href'); a.classList.add('cat-disabled'); a.setAttribute('aria-disabled', 'true'); a.setAttribute('tabindex', '-1'); }
      });
      // low stock live count from the real catalogue
      const th = isFinite(o.lowStockThreshold) ? o.lowStockThreshold : threshold();
      let low = 0, out = 0, total = 0;
      S.getProducts({ includeInactive: true }).forEach(p => (p.variants || []).forEach(v => { total++; if ((v.stock || 0) <= 0) out++; else if (v.stock <= th) low++; }));
      q('[data-lowinfo]').innerHTML = I('info', { size: 16 }) + '<span>بالرقم ده: <b>' + cnt(low, N.variant) + '</b> هيتعلّم «قرب يخلص»' + (out ? '، و<b>' + cnt(out, N.variant) + '</b> نفد خالص' : '') + ' — من ' + cnt(total, N.variant) + ' في المتجر.</span>';
      const fs = Number(S.getSettings().freeShippingThreshold) || 0;
      q('[data-freeship]').innerHTML = I('gift', { size: 16 }) + '<span>' + (fs > 0 ? 'الشحن مجاني تلقائي للطلبات من ' + fmt(fs) + '.' : 'الشحن مجاني على كل الطلبات دلوقتي.') + '</span>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="to-offers">غيّره من العروض</button>';
    }
    const refresh = rafOnce(() => { if (!root.isConnected) return; renderPreviews(); saveBar.show(settingsDirty()); });
    function fillAll() {
      renderZones();
      fillBinds(root, settingsUI.state);
      clearErrs(root);
      renderPreviews();
      saveBar.show(settingsDirty());
    }
    function save() {
      const errs = validateSettings(settingsUI.state);
      if (errs.length) {
        clearErrs(root);
        errs.forEach(er => setErr(root.querySelector('[data-bind="' + er.bind + '"]'), er.msg));
        focusEl(root.querySelector('[aria-invalid="true"]'));
        B.toast(errs.length === 1 ? errs[0].msg : 'فيه ' + cnt(errs.length, N.thing) + ' محتاجة تتظبط — متعلّمة بالأحمر', { type: 'error' });
        return;
      }
      const o = settingsOut(settingsUI.state);
      const cur = S.getSettings();
      const zones = (Array.isArray(cur.shippingZones) ? cur.shippingZones : []).filter(z => z && z.id).map(z => clone(z));
      o.shippingZones.forEach(z => {
        const ex = zones.find(x => x.id === z.id);
        if (ex) ex.price = z.price; else zones.push({ id: z.id, name: ZONE_FALLBACK[z.id] || z.id, price: z.price });
      });
      const r = tryWrite(() => S.saveSettings({
        storeName: o.storeName, tagline: o.tagline, whatsapp: o.whatsapp, shippingZones: zones,
        lowStockThreshold: o.lowStockThreshold, social: Object.assign({}, cur.social, o.social)
      }));
      if (!r.ok) return;
      setSettingsBase();
      settingsUI.state = settingsFrom(S.getSettings());
      fillAll();
      syncShellLogo();
      B.toast('اتحفظت الإعدادات — المتجر اتحدّث', { type: 'success' });
    }
    function revert() {
      setSettingsBase();
      settingsUI.state = settingsFrom(S.getSettings());
      fillAll();
      B.toast('رجّعنا آخر نسخة محفوظة');
    }

    /* PIN */
    const pinForm = q('[data-pinform]');
    const pinEl = f => pinForm.querySelector('[data-pin="' + f + '"]');
    function drawPinDots() {
      const n = pinEl('next').value.length;
      let h = '';
      for (let i = 0; i < Math.max(4, n); i++) h += '<span class="cat-pin-dot' + (i < n ? ' on' : '') + '">' + (i < n ? B.gem({ size: 18 }) : '') + '</span>';
      q('[data-pindots]').innerHTML = h;
    }
    pinForm.addEventListener('input', ev => {
      const t = ev.target;
      if (!t.hasAttribute('data-pin')) return;
      cleanNum(t);
      setErr(t, '');
      if (t.getAttribute('data-pin') === 'next') drawPinDots();
    });
    pinForm.addEventListener('submit', ev => {
      ev.preventDefault();
      const cur = pinEl('current').value, next = pinEl('next').value, conf = pinEl('confirm').value;
      const saved = S.toLatinDigits(String(S.getSettings().adminPin || '1234'));
      clearErrs(pinForm);
      const errs = [];
      if (!cur) errs.push(['current', 'اكتب الرقم السري الحالي']);
      else if (cur !== saved) errs.push(['current', 'الرقم السري الحالي غلط']);
      if (!/^\d{4,8}$/.test(next)) errs.push(['next', 'الرقم الجديد لازم يبقى من ٤ لـ ٨ أرقام']);
      else if (next === saved) errs.push(['next', 'ده نفس الرقم الحالي — اختار رقم جديد']);
      if (!errs.some(x => x[0] === 'next') && conf !== next) errs.push(['confirm', 'الرقمين مش زي بعض']);
      if (errs.length) {
        errs.forEach(([f, m]) => setErr(pinEl(f), m));
        focusEl(pinEl(errs[0][0]));
        shake(pinForm);
        return;
      }
      const r = tryWrite(() => S.saveSettings({ adminPin: S.toLatinDigits(next) }));
      if (!r.ok) return;
      pinForm.reset();
      drawPinDots();
      B.toast('اتغيّر الرقم السري — استخدمه المرة الجاية وانت داخل', { type: 'success', duration: 4500 });
    });

    /* backup */
    function exportBackup() {
      const d = new Date();
      const p2 = n => String(n).padStart(2, '0');
      const name = 'arabia-backup-' + d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + '.json';
      Admin.download(name, S.exportData(), 'application/json');
      B.toast('اتنزّلت النسخة الاحتياطية — احتفظ بيها في مكان أمان', { type: 'success' });
    }
    async function importBackup(file) {
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) { B.toast('الملف ده كبير أوي على نسخة احتياطية', { type: 'error' }); return; }
      let data;
      try { data = JSON.parse(await file.text()); }
      catch (err) { B.toast('الملف ده مش نسخة احتياطية سليمة (JSON بايظ)', { type: 'error' }); return; }
      const problem = backupProblem(data);
      if (problem) { B.toast(problem, { type: 'error', duration: 5000 }); return; }
      const orders = (data.orders || []).length;
      const when = Number(data.exportedAt) ? '، اتعملت ' + S.fmtDate(Number(data.exportedAt)) : '';
      const ok = await Admin.confirm({
        title: 'ترجّع النسخة دي؟',
        message: 'النسخة فيها ' + cnt(data.products.length, N.product) + ' و' + cnt(orders, N.order) + when + '. هتستبدل كل البيانات الحالية (المنتجات والطلبات والعروض والإعدادات)، والرقم السري هيبقى زي اللي في النسخة.',
        confirmText: 'استرجع النسخة', danger: true
      });
      if (!ok) return;
      const snapshot = S.exportData();
      const clean = Object.assign({}, data, { settings: cleanImportedSettings(data.settings) });
      try {
        S.importData(clean);
        settingsDraft = null; offersDraft = null; stash = null;
        B.toast('رجعت النسخة الاحتياطية — المتجر كله اتحدّث', { type: 'success', duration: 4500 });
      } catch (err) {
        let restored = true;
        try { S.importData(JSON.parse(snapshot)); } catch (e2) { restored = false; }
        B.toast((err && err.code === 'QUOTA' ? 'المساحة مش مكفّية للنسخة دي' : 'ماقدرناش نرجّع النسخة') + (restored ? ' — رجّعنا البيانات زي ما كانت' : ''), { type: 'error', duration: 7000 });
      }
    }
    async function resetDemo() {
      const ok = await Admin.confirm({
        title: 'ترجّع بيانات الديمو الأصلية؟',
        message: 'هيتمسح كل اللي اتعدّل: المنتجات والطلبات والعروض والإعدادات، والرقم السري هيرجع ١٢٣٤. لو عايز تحتفظ بحاجة، نزّل نسخة احتياطية الأول.',
        confirmText: 'أيوه، رجّع الديمو', danger: true
      });
      if (!ok) return;
      const r = tryWrite(() => S.resetDemo());
      if (!r.ok) return;
      settingsDraft = null; offersDraft = null; stash = null;
      if (root.isConnected) { setSettingsBase(); settingsUI.state = settingsFrom(S.getSettings()); fillAll(); syncShellLogo(); }
      B.toast('رجعت بيانات الديمو زي الأول', { type: 'success' });
    }
    const imp = q('[data-import]');
    imp.addEventListener('change', () => { const f = imp.files && imp.files[0]; imp.value = ''; importBackup(f); });
    const bdrop = q('[data-backupdrop]');
    const hasFiles = ev => !!(ev.dataTransfer && Array.from(ev.dataTransfer.types || []).indexOf('Files') >= 0);
    ['dragenter', 'dragover'].forEach(t => bdrop.addEventListener(t, ev => { if (!hasFiles(ev)) return; ev.preventDefault(); bdrop.classList.add('is-over'); }));
    bdrop.addEventListener('dragleave', ev => { if (!bdrop.contains(ev.relatedTarget)) bdrop.classList.remove('is-over'); });
    bdrop.addEventListener('drop', ev => { ev.preventDefault(); bdrop.classList.remove('is-over'); importBackup(ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]); });

    /* events */
    root.addEventListener('input', ev => {
      const t = ev.target;
      const bind = t.getAttribute('data-bind');
      if (!bind || t.type === 'checkbox') return;
      if (t.hasAttribute('data-num')) cleanNum(t);
      setPath(settingsUI.state, bind, t.value);
      setErr(t, '');
      refresh();
    });
    root.addEventListener('click', ev => {
      const go = ev.target.closest('[data-goto]');
      if (go) { scrollToEl(q('[data-sec="' + go.getAttribute('data-goto') + '"]')); return; }
      const dis = ev.target.closest('a.cat-disabled');
      if (dis) { ev.preventDefault(); return; }
      const b = ev.target.closest('[data-act]');
      if (!b) return;
      const act = b.getAttribute('data-act');
      if (act === 'export') exportBackup();
      else if (act === 'import') imp.click();
      else if (act === 'reset') resetDemo();
      else if (act === 'to-offers') Admin.go('offers', { section: 'ship' });
      else if (act === 'pin-show') {
        const on = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', String(on));
        b.querySelector('span').textContent = on ? 'اخفي الأرقام' : 'اظهر الأرقام';
        $$('[data-pin]', pinForm).forEach(i => { i.type = on ? 'text' : 'password'; });
      }
    });
    bindSaveShortcut(root, () => { if (settingsDirty()) save(); });

    fillAll();
    drawPinDots();
    renderMeter();
    syncShellLogo();
    ctx.on('settings', live(root, d => {
      const wasDirty = settingsDirty();
      setSettingsBase();
      if (!wasDirty) { settingsUI.state = settingsFrom(S.getSettings()); fillAll(); }
      else if (d && d.remote) saveBar.show(true, 'الإعدادات اتغيّرت من تاب تاني وانت بتعدّل — «تراجع» يحمّل الجديد، و«حفظ» يكتب تعديلاتك فوقها');
      else refresh();
      syncShellLogo();
    }));
    ctx.on('products', live(root, () => refresh()));
    const meterLater = debounce(live(root, renderMeter), 120);
    ctx.on('*', () => meterLater());
    if (ctx.params.section) setTimeout(() => scrollToEl(q('[data-sec="' + ctx.params.section + '"]')), 60);
  }

  function settingsOnLeave() {
    if (settingsRoot && settingsUI.state && settingsDirty()) {
      settingsDraft = clone(settingsUI.state);
      B.toast('تعديلات الإعدادات لسه ماتحفظتش — هتلاقيها مستنياك', { duration: 7000, action: { label: 'ارجع لها', onClick: () => Admin.go('settings') } });
    } else settingsDraft = null;
    settingsRoot = null;
    settingsUI.state = null;
  }

  /* ================================================================== */
  /* register the three views                                             */
  /* ================================================================== */
  Admin.register({
    id: 'products', title: 'المنتجات', icon: 'box', order: 40,
    render: renderProducts,
    badge: lowCount,
    onLeave() { editorOnLeave(); productsRoot = null; }
  });
  Admin.register({ id: 'offers', title: 'العروض والكوبونات', icon: 'tag', order: 50, render: renderOffers, onLeave() { offersOnLeave(); } });
  // the store name can change from another tab while any admin page is open — keep the sidebar logo honest
  S.on('settings', () => { try { syncShellLogo(); } catch (e) { /* shell not drawn (login screen) */ } });
  Admin.register({ id: 'settings', title: 'الإعدادات', icon: 'settings', order: 60, render: renderSettings, onLeave() { settingsOnLeave(); } });
})();

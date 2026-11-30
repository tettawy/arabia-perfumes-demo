/* =====================================================================
   العربية للعطور — Brand + UI kit (shared by customer + admin)
   Owner: foundation. Builders: call these, don't edit.

   window.Brand = { logo, gem, bottle, icon, stars, priceHTML, badgeHTML,
                    toast, confetti, flyTo, tilt, reveal, countUp,
                    openLayer, closeLayer, isOpen, reducedMotion }
   window.App   = { on, emit }   — tiny UI event bus between modules
   ===================================================================== */
(function () {
  'use strict';

  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seq = 0;
  const nid = p => (p || 'b') + (++seq) + Math.floor(Math.random() * 1e4);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* ------------------------------------------------------------------ */
  /* UI event bus                                                         */
  /* ------------------------------------------------------------------ */
  const bus = Object.create(null);
  window.App = {
    on(evt, fn) { (bus[evt] = bus[evt] || []).push(fn); return () => { bus[evt] = bus[evt].filter(f => f !== fn); }; },
    emit(evt, data) { (bus[evt] || []).slice().forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); }
  };

  /* ------------------------------------------------------------------ */
  /* colour helpers                                                       */
  /* ------------------------------------------------------------------ */
  function hexToRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function mix(a, b, t) { const A = hexToRgb(a), B = hexToRgb(b); return 'rgb(' + A.map((x, i) => Math.round(x + (B[i] - x) * t)).join(',') + ')'; }
  function shade(hex, amt) { return amt >= 0 ? mix(hex, '#ffffff', amt) : mix(hex, '#000000', -amt); }

  /* ------------------------------------------------------------------ */
  /* gradients shared by logo + gems                                      */
  /* ------------------------------------------------------------------ */
  function goldStops() {
    return '<stop offset="0" stop-color="#7a5a14"/><stop offset=".2" stop-color="#f6e27a"/><stop offset=".42" stop-color="#c9a13b"/>' +
      '<stop offset=".6" stop-color="#fff4c2"/><stop offset=".8" stop-color="#b8892a"/><stop offset="1" stop-color="#6e4f10"/>';
  }
  function gemDefs(id) {
    return '<linearGradient id="' + id + '-gold" x1="0" y1="0" x2="1" y2="1">' + goldStops() + '</linearGradient>' +
      '<radialGradient id="' + id + '-table" cx=".36" cy=".32" r=".8"><stop offset="0" stop-color="#d8ffea"/><stop offset=".28" stop-color="#5dffae"/>' +
      '<stop offset=".7" stop-color="#0c9a50"/><stop offset="1" stop-color="#045a2d"/></radialGradient>';
  }

  /* ------------------------------------------------------------------ */
  /* green diamond (round brilliant, top view) set in a gold bezel        */
  /* drawn around (cx,cy) with radius r; uses defs from gemDefs(id)       */
  /* ------------------------------------------------------------------ */
  function gemShape(cx, cy, r, id, opts) {
    opts = opts || {};
    const k = r / 50;
    const P = (ang, rad) => [Math.cos(ang) * rad, Math.sin(ang) * rad];
    const T = [], G = [];
    for (let i = 0; i < 8; i++) T.push(P(i * Math.PI / 4 - Math.PI / 8, 21));
    for (let j = 0; j < 16; j++) G.push(P(j * Math.PI / 8 - Math.PI / 8, 43));
    const light = Math.atan2(-0.8, -0.6);
    const tone = (pts, bias) => {
      const cxp = pts.reduce((a, p) => a + p[0], 0) / pts.length, cyp = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      let b = 0.5 + 0.42 * Math.cos(Math.atan2(cyp, cxp) - light) + bias;
      b = Math.max(0, Math.min(1, b));
      return b < 0.5 ? mix('#011f0f', '#0a9a52', b * 2) : mix('#0a9a52', '#7dffbf', (b - 0.5) * 2);
    };
    const poly = (pts, fill) => '<polygon points="' + pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ') + '" fill="' + fill + '"/>';
    let facets = '';
    for (let i = 0; i < 8; i++) {
      const t0 = T[i], t1 = T[(i + 1) % 8];
      const g0 = G[(2 * i) % 16], g1 = G[(2 * i + 1) % 16], g2 = G[(2 * i + 2) % 16];
      facets += poly([t0, g1, g0], tone([t0, g1, g0], 0.16));
      facets += poly([t1, g2, g1], tone([t1, g2, g1], -0.16));
      facets += poly([t0, t1, g1], tone([t0, t1, g1], 0));
    }
    const prongs = opts.prongs === false ? '' : [45, 135, 225, 315].map(a => {
      const p = P(a * Math.PI / 180, 45.5);
      return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="5.2" fill="url(#' + id + '-gold)" stroke="#5a400c" stroke-width=".6"/>';
    }).join('');
    return '<g class="gem-shape" transform="translate(' + cx + ' ' + cy + ') scale(' + k.toFixed(4) + ')">' +
      '<circle r="50" fill="url(#' + id + '-gold)"/>' +
      '<circle r="45.5" fill="#021a0d"/>' +
      poly(G, '#064d29') + facets +
      poly(T, 'url(#' + id + '-table)') +
      '<polygon points="-13,-14 -3,-18 -8,-6" fill="#fff" opacity=".85"/>' +
      '<circle cx="9" cy="9" r="2.2" fill="#fff" opacity=".45"/>' +
      '<polygon points="' + G.slice(9, 13).map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + ' 0,0" fill="#000" opacity=".12"/>' +
      prongs + '</g>';
  }
  function sparkle(x, y, s, delay, id) {
    const anim = reducedMotion() ? '' :
      '<animate attributeName="opacity" values="0;1;0;0" keyTimes="0;.18;.4;1" dur="3.2s" begin="' + delay + 's" repeatCount="indefinite"/>' +
      '<animateTransform attributeName="transform" type="scale" values=".2;1;.2;.2" keyTimes="0;.18;.4;1" dur="3.2s" begin="' + delay + 's" repeatCount="indefinite"/>';
    return '<g transform="translate(' + x + ' ' + y + ')"><path d="M0,-' + s + ' L' + (s * .22) + ',-' + (s * .22) + ' L' + s + ',0 L' + (s * .22) + ',' + (s * .22) + ' L0,' + s + ' L-' + (s * .22) + ',' + (s * .22) + ' L-' + s + ',0 L-' + (s * .22) + ',-' + (s * .22) + 'Z" fill="#f2fff8" opacity="' + (reducedMotion() ? .8 : 0) + '">' + anim + '</path></g>';
  }

  /** standalone gem: Brand.gem({size:24, sparkle:true}) → <svg> */
  function gem(opts) {
    opts = opts || {};
    const id = nid('gm'), s = opts.size || 24;
    return '<svg class="gem" width="' + s + '" height="' + s + '" viewBox="0 0 120 120" aria-hidden="true"><defs>' + gemDefs(id) + '</defs>' +
      gemShape(60, 60, 52, id) + (opts.sparkle ? sparkle(96, 22, 14, Math.random() * 2, id) : '') + '</svg>';
  }

  /* ------------------------------------------------------------------ */
  /* LOGO — "العربية للعطور" in gold, studded with green diamonds         */
  /* Brand.logo({variant:'full'|'compact'|'mark', tagline?:string,        */
  /*             animate?:bool, title?:string})                           */
  /* ------------------------------------------------------------------ */
  function logo(opts) {
    opts = opts || {};
    const variant = opts.variant || 'full';
    const name = esc(opts.title || (window.Store ? Store.getSettings().storeName : 'العربية للعطور'));
    const animate = opts.animate !== false && !reducedMotion();
    const id = nid('lg');
    const shine = animate
      ? '<linearGradient id="' + id + '-shine" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="140" y2="0">' +
        '<stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fffbe6" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>' +
        '<animateTransform attributeName="gradientTransform" type="translate" values="-260 0;820 0;820 0" keyTimes="0;.55;1" dur="5.5s" repeatCount="indefinite"/></linearGradient>'
      : '';
    const defs = '<defs>' + gemDefs(id) +
      '<linearGradient id="' + id + '-text" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4c2"/><stop offset=".35" stop-color="#f3d777"/>' +
      '<stop offset=".55" stop-color="#c9a13b"/><stop offset=".75" stop-color="#f6e27a"/><stop offset="1" stop-color="#8a6516"/></linearGradient>' +
      shine +
      '<linearGradient id="' + id + '-gline" gradientUnits="userSpaceOnUse" x1="40" y1="0" x2="600" y2="0">' +
      '<stop offset="0" stop-color="#6e4f10" stop-opacity=".2"/><stop offset=".18" stop-color="#c9a13b"/><stop offset=".5" stop-color="#fff4c2"/>' +
      '<stop offset=".82" stop-color="#c9a13b"/><stop offset="1" stop-color="#6e4f10" stop-opacity=".2"/></linearGradient>' +
      '<filter id="' + id + '-shadow" x="-10%" y="-30%" width="120%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#000" flood-opacity=".65"/></filter>' +
      '<filter id="' + id + '-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs>';
    const text = (x, y, size, extra) =>
      '<text x="' + x + '" y="' + y + '" text-anchor="middle" direction="rtl" font-size="' + size + '" font-weight="700" ' +
      'fill="url(#' + id + '-text)" stroke="#4a3408" stroke-width="' + (size / 90).toFixed(2) + '" paint-order="stroke" filter="url(#' + id + '-shadow)" ' + (extra || '') + '>' + name + '</text>' +
      (animate ? '<text x="' + x + '" y="' + y + '" text-anchor="middle" direction="rtl" font-size="' + size + '" font-weight="700" fill="url(#' + id + '-shine)" style="mix-blend-mode:screen" aria-hidden="true">' + name + '</text>' : '');
    // horizontal lines have a zero-height bbox, so they need a userSpace gradient
    const goldLine = (d, w) => '<path d="' + d + '" fill="none" stroke="url(#' + id + '-gline)" stroke-width="' + w + '" stroke-linecap="round"/>';
    const diamond = (x, y, s) => '<polygon points="' + x + ',' + (y - s) + ' ' + (x + s) + ',' + y + ' ' + x + ',' + (y + s) + ' ' + (x - s) + ',' + y + '" fill="url(#' + id + '-gold)"/>';

    if (variant === 'mark') {
      return '<svg class="brand-logo brand-mark" viewBox="0 0 120 120" role="img" aria-label="' + name + '">' + defs +
        gemShape(60, 60, 52, id) + sparkle(98, 20, 14, .4, id) + '</svg>';
    }
    if (variant === 'compact') {
      return '<svg class="brand-logo brand-logo-compact" viewBox="0 0 440 112" role="img" aria-label="' + name + '">' + defs +
        text(196, 70, 76) +
        goldLine('M40 96 H352', 2) + diamond(36, 96, 4) + diamond(356, 96, 4) +
        gemShape(116, 96, 7, id, { prongs: false }) + gemShape(196, 96, 9.5, id) + gemShape(276, 96, 7, id, { prongs: false }) +
        '<g filter="url(#' + id + '-glow)">' + gemShape(404, 54, 26, id) + '</g>' +
        sparkle(424, 30, 9, .2, id) + sparkle(64, 34, 7, 1.4, id) + sparkle(330, 22, 6, 2.3, id) +
        '</svg>';
    }
    // full
    const tag = opts.tagline === '' ? '' : esc(opts.tagline || 'ARABIA · PERFUMES');
    const scroll = 'M290 62 C262 62 252 44 228 46 C206 48 200 70 216 77 C230 83 240 70 230 63';
    return '<svg class="brand-logo brand-logo-full" viewBox="0 0 640 ' + (tag ? 300 : 262) + '" role="img" aria-label="' + name + '">' + defs +
      goldLine(scroll, 3) + '<g transform="translate(640 0) scale(-1 1)">' + goldLine(scroll, 3) + '</g>' +
      goldLine('M252 62 H200', 1.6) + goldLine('M388 62 H440', 1.6) + diamond(196, 62, 4) + diamond(444, 62, 4) +
      '<g filter="url(#' + id + '-glow)">' + gemShape(320, 60, 34, id) + '</g>' +
      text(320, 190, 112) +
      goldLine('M92 236 H548', 2.4) + diamond(86, 236, 6) + diamond(554, 236, 6) +
      gemShape(150, 236, 7, id, { prongs: false }) + gemShape(220, 236, 10, id) + gemShape(320, 236, 15, id) + gemShape(420, 236, 10, id) + gemShape(490, 236, 7, id, { prongs: false }) +
      (tag ? '<text x="320" y="284" text-anchor="middle" font-family="Tajawal, sans-serif" font-size="17" font-weight="700" letter-spacing="9" fill="url(#' + id + '-gold)">' + tag + '</text>' : '') +
      sparkle(352, 30, 12, .3, id) + sparkle(110, 120, 9, 1.2, id) + sparkle(560, 110, 10, 2, id) + sparkle(320, 236, 9, 2.6, id) +
      '</svg>';
  }

  /* ------------------------------------------------------------------ */
  /* BOTTLE ART — product.image if uploaded, else an SVG bottle by shape  */
  /* Brand.bottle(product, {label:true|false})                            */
  /* ------------------------------------------------------------------ */
  function roundRect(x, y, w, h, r) {
    return 'M' + (x + r) + ' ' + y + ' H' + (x + w - r) + ' A' + r + ' ' + r + ' 0 0 1 ' + (x + w) + ' ' + (y + r) +
      ' V' + (y + h - r) + ' A' + r + ' ' + r + ' 0 0 1 ' + (x + w - r) + ' ' + (y + h) + ' H' + (x + r) +
      ' A' + r + ' ' + r + ' 0 0 1 ' + x + ' ' + (y + h - r) + ' V' + (y + r) + ' A' + r + ' ' + r + ' 0 0 1 ' + (x + r) + ' ' + y + ' Z';
  }
  const CAP_GRADS = {
    gold: goldStops(),
    black: '<stop offset="0" stop-color="#1a1a1a"/><stop offset=".35" stop-color="#5a5a5a"/><stop offset=".5" stop-color="#2a2a2a"/><stop offset="1" stop-color="#050505"/>',
    crystal: '<stop offset="0" stop-color="#ffffff" stop-opacity=".9"/><stop offset=".4" stop-color="#cfe9ff" stop-opacity=".55"/><stop offset=".7" stop-color="#ffffff" stop-opacity=".8"/><stop offset="1" stop-color="#9fb8c9" stop-opacity=".6"/>',
    wood: '<stop offset="0" stop-color="#4a2e14"/><stop offset=".3" stop-color="#9b6a3a"/><stop offset=".55" stop-color="#6b4220"/><stop offset="1" stop-color="#3a220d"/>'
  };
  function bottleLabel(name, x, y, w, h, id) {
    const n = esc(name || '');
    const size = Math.max(9, Math.min(16, (w - 10) / Math.max(1, (name || '').length * 0.52)));
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="5" fill="rgba(5,12,9,.55)" stroke="url(#' + id + '-cap)" stroke-width="1.4"/>' +
      '<text x="' + (x + w / 2) + '" y="' + (y + h / 2 + size * .36) + '" text-anchor="middle" direction="rtl" font-family="El Messiri, Tajawal, serif" font-weight="700" font-size="' + size.toFixed(1) + '" fill="#f6e7b0">' + n + '</text>';
  }
  function medallion(cx, cy, r, id) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r + 3) + '" fill="url(#' + id + '-cap)"/>' + gemShape(cx, cy, r, id, { prongs: false });
  }
  function bottle(p, opts) {
    opts = opts || {};
    p = p || {};
    const name = p.name || '';
    if (p.image) return '<img class="bottle-img" src="' + esc(p.image) + '" alt="' + esc(name) + '" loading="lazy" decoding="async">';
    const b = Object.assign({ shape: 'classic', colors: ['#d8b456', '#7a5a14'], cap: 'gold' }, p.bottle || {});
    const c0 = b.colors[0] || '#d8b456', c1 = b.colors[1] || shade(c0, -.5);
    const id = nid('bt');
    const showLabel = opts.label !== false;
    const defs = '<defs>' + gemDefs(id) +
      '<linearGradient id="' + id + '-liq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + shade(c0, .18) + '"/><stop offset=".55" stop-color="' + c0 + '"/><stop offset="1" stop-color="' + c1 + '"/></linearGradient>' +
      '<linearGradient id="' + id + '-glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".25" stop-color="#fff" stop-opacity=".05"/><stop offset=".75" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#fff" stop-opacity=".16"/></linearGradient>' +
      '<linearGradient id="' + id + '-cap" x1="0" y1="0" x2="1" y2="0">' + (CAP_GRADS[b.cap] || CAP_GRADS.gold) + '</linearGradient>' +
      '<linearGradient id="' + id + '-box" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + shade(c0, .12) + '"/><stop offset="1" stop-color="' + c1 + '"/></linearGradient>' +
      '</defs>';
    const shadow = '<ellipse cx="100" cy="256" rx="66" ry="6" fill="#000" opacity=".4"/>';
    const glassBody = (d, liquidTop) =>
      '<clipPath id="' + id + '-clip"><path d="' + d + '"/></clipPath>' +
      '<path d="' + d + '" fill="rgba(255,255,255,.06)"/>' +
      '<g clip-path="url(#' + id + '-clip)"><rect x="0" y="' + liquidTop + '" width="200" height="270" fill="url(#' + id + '-liq)"/>' +
      '<rect x="0" y="' + liquidTop + '" width="200" height="3" fill="#fff" opacity=".25"/>' +
      '<path d="' + d + '" fill="url(#' + id + '-glass)"/></g>' +
      '<path d="' + d + '" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="1.6"/>';
    const highlight = (x, y1, y2) => '<path d="M' + x + ' ' + y1 + ' V' + y2 + '" stroke="#fff" stroke-opacity=".5" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M' + (x + 9) + ' ' + y1 + ' V' + (y1 + (y2 - y1) * .3) + '" stroke="#fff" stroke-opacity=".25" stroke-width="2.5" stroke-linecap="round"/>';
    let body = '';
    switch (b.shape) {
      case 'round': {
        const d = 'M18 166 A82 82 0 1 0 182 166 A82 82 0 1 0 18 166 Z';
        body = glassBody(d, 112) + '<path d="M44 120 A62 62 0 0 1 82 92" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/>' +
          '<rect x="86" y="54" width="28" height="18" rx="3" fill="url(#' + id + '-cap)"/>' +
          '<rect x="74" y="16" width="52" height="42" rx="9" fill="url(#' + id + '-cap)"/>' +
          (showLabel ? bottleLabel(name, 52, 160, 96, 36, id) : medallion(100, 178, 13, id));
        break;
      }
      case 'tall': {
        const d = roundRect(52, 76, 96, 176, 14);
        body = glassBody(d, 94) + highlight(66, 94, 234) +
          '<rect x="84" y="64" width="32" height="14" rx="3" fill="url(#' + id + '-cap)"/>' +
          '<rect x="72" y="6" width="56" height="60" rx="6" fill="url(#' + id + '-cap)"/>' +
          '<rect x="72" y="6" width="56" height="8" rx="4" fill="#fff" opacity=".18"/>' +
          (showLabel ? bottleLabel(name, 60, 162, 80, 40, id) : medallion(100, 182, 12, id));
        break;
      }
      case 'faceted': {
        const pts = [[100, 80], [164, 112], [172, 188], [100, 252], [28, 188], [36, 112]];
        const d = 'M' + pts.map(q => q.join(' ')).join(' L') + ' Z';
        const lines = pts.map(q => '<path d="M100 172 L' + q[0] + ' ' + q[1] + '" stroke="#fff" stroke-opacity=".16" stroke-width="1.2"/>').join('');
        body = glassBody(d, 104) + lines +
          '<path d="M36 112 L100 80 L164 112" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>' +
          '<rect x="86" y="68" width="28" height="14" rx="3" fill="url(#' + id + '-cap)"/>' +
          '<polygon points="100,6 134,22 134,58 100,72 66,58 66,22" fill="url(#' + id + '-cap)"/>' +
          '<polygon points="100,6 134,22 100,38 66,22" fill="#fff" opacity=".22"/>' +
          '<path d="M100 38 V72" stroke="#000" stroke-opacity=".2"/>' +
          (showLabel ? bottleLabel(name, 62, 168, 76, 32, id) : medallion(100, 180, 13, id));
        break;
      }
      case 'oud': {
        const d = 'M88 116 C88 140 38 150 38 200 C38 236 66 252 100 252 C134 252 162 236 162 200 C162 150 112 140 112 116 Z';
        body = glassBody(d, 150) +
          '<rect x="89" y="66" width="22" height="54" rx="5" fill="rgba(255,255,255,.1)" stroke="rgba(255,255,255,.45)" stroke-width="1.4"/>' +
          '<rect x="86" y="108" width="28" height="8" rx="3" fill="url(#' + id + '-cap)"/>' +
          '<rect x="86" y="62" width="28" height="8" rx="3" fill="url(#' + id + '-cap)"/>' +
          '<path d="M100 4 C116 28 118 44 100 58 C82 44 84 28 100 4 Z" fill="url(#' + id + '-cap)"/>' +
          '<circle cx="100" cy="62" r="5" fill="url(#' + id + '-cap)"/>' +
          '<path d="M56 186 C56 168 70 158 82 154" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="5" stroke-linecap="round"/>' +
          medallion(100, 206, 17, id);
        break;
      }
      case 'oil': {
        const d = roundRect(62, 92, 76, 148, 12);
        body = glassBody(d, 108) + highlight(74, 106, 224) +
          '<rect x="58" y="228" width="84" height="14" rx="4" fill="url(#' + id + '-cap)"/>' +
          '<rect x="82" y="78" width="36" height="16" rx="3" fill="url(#' + id + '-cap)"/>' +
          '<polygon points="100,8 128,40 114,80 86,80 72,40" fill="url(#' + id + '-cap)"/>' +
          '<polygon points="100,8 128,40 100,48 72,40" fill="#fff" opacity=".35"/>' +
          '<path d="M100 48 L100 80 M72 40 L86 80 M128 40 L114 80" stroke="#fff" stroke-opacity=".3"/>' +
          medallion(100, 168, 14, id);
        break;
      }
      case 'box': {
        body = '<path d="M58 72 Q100 18 142 72 Z" fill="url(#' + id + '-cap)"/>' +
          '<circle cx="100" cy="32" r="7" fill="url(#' + id + '-cap)"/>' +
          '<rect x="34" y="70" width="132" height="28" rx="5" fill="url(#' + id + '-box)" stroke="url(#' + id + '-cap)" stroke-width="2"/>' +
          '<rect x="26" y="98" width="148" height="146" rx="9" fill="url(#' + id + '-box)" stroke="url(#' + id + '-cap)" stroke-width="2.5"/>' +
          '<path d="M44 236 V150 Q44 120 72 118 Q100 104 128 118 Q156 120 156 150 V236" fill="none" stroke="url(#' + id + '-cap)" stroke-width="2"/>' +
          '<path d="M26 112 H174" stroke="url(#' + id + '-cap)" stroke-width="1.5" opacity=".7"/>' +
          medallion(100, 176, 20, id);
        break;
      }
      case 'set': {
        const mini = (x, col) => '<rect x="' + x + '" y="92" width="30" height="58" rx="5" fill="' + col + '" stroke="rgba(255,255,255,.5)"/>' +
          '<rect x="' + (x + 7) + '" y="76" width="16" height="18" rx="3" fill="url(#' + id + '-cap)"/>';
        body = '<polygon points="30,122 170,122 160,70 40,70" fill="' + shade(c1, -.3) + '" stroke="url(#' + id + '-cap)" stroke-width="2"/>' +
          mini(38, shade(c0, .35)) + mini(70, '#c2410c') + mini(102, '#be185d') + mini(134, '#0369a1') +
          '<rect x="16" y="120" width="168" height="124" rx="10" fill="url(#' + id + '-box)" stroke="url(#' + id + '-cap)" stroke-width="2.5"/>' +
          '<rect x="16" y="166" width="168" height="16" fill="url(#' + id + '-cap)"/>' +
          '<path d="M100 174 C78 150 62 168 84 178 M100 174 C122 150 138 168 116 178" fill="none" stroke="url(#' + id + '-cap)" stroke-width="5" stroke-linecap="round"/>' +
          medallion(100, 214, 14, id);
        break;
      }
      default: { // classic
        const d = roundRect(34, 76, 132, 170, 20);
        body = glassBody(d, 98) + highlight(50, 98, 226) +
          '<rect x="80" y="62" width="40" height="16" rx="3" fill="url(#' + id + '-cap)"/>' +
          '<rect x="66" y="16" width="68" height="48" rx="7" fill="url(#' + id + '-cap)"/>' +
          '<rect x="66" y="16" width="68" height="7" rx="3.5" fill="#fff" opacity=".2"/>' +
          (showLabel ? bottleLabel(name, 52, 150, 96, 42, id) : medallion(100, 170, 15, id));
      }
    }
    return '<svg class="bottle-art" viewBox="0 0 200 264" role="img" aria-label="' + esc(name) + '">' + defs + shadow + body + '</svg>';
  }

  /* ------------------------------------------------------------------ */
  /* ICONS (24px stroke icons). Brand.icon('bag', {size, fill})          */
  /* ------------------------------------------------------------------ */
  const ICONS = {
    bag: '<path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/>',
    heart: '<path d="M12 20.5s-7.5-4.6-9.6-9.3C1 7.8 3.2 4.5 6.8 4.5c2.1 0 3.6 1.1 5.2 2.9 1.6-1.8 3.1-2.9 5.2-2.9 3.6 0 5.8 3.3 4.4 6.7-2.1 4.7-9.6 9.3-9.6 9.3z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    'chevron-left': '<path d="M15 6l-6 6 6 6"/>', 'chevron-right': '<path d="M9 6l6 6-6 6"/>', 'chevron-down': '<path d="M6 9l6 6 6-6"/>',
    'arrow-left': '<path d="M19 12H5M11 6l-6 6 6 6"/>', 'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
    truck: '<path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
    cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5v.01M17.5 14.5v.01"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    exchange: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/>',
    gift: '<rect x="3" y="9" width="18" height="12" rx="1.5"/><path d="M3 13h18M12 9v12"/><path d="M12 9c-1.5-3-5.5-4-6-1.5S9 9 12 9zm0 0c1.5-3 5.5-4 6-1.5S15 9 12 9z"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5z"/>',
    sparkle: '<path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6L12 3z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .7 3.5 2.8 3.5 6"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    sort: '<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    box: '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5v-9z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.4 4.4l2.1 2.1M17.5 17.5l2.1 2.1M2.5 12h3M18.5 12h3M4.4 19.6l2.1-2.1M17.5 6.5l2.1-2.1"/>',
    logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    orders: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 11h6M9 15h4"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
    store: '<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9h16v2a3 3 0 0 1-5.3 2 3 3 0 0 1-5.4 0A3 3 0 0 1 4 11V9z"/><path d="M5 13v8h14v-8"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4l2-2z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    flame: '<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 2 1.2 3 2.2 3.2C11 9 11 6 12 3z"/>',
    drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    smoke: '<path d="M8 20c-2-2 2-3 0-5s2-3 0-5M12 20c-2-2 2-3 0-5s2-3 0-5M16 20c-2-2 2-3 0-5s2-3 0-5"/>',
    man: '<circle cx="12" cy="5" r="2.5"/><path d="M9 21v-7H7.5V9.5A1.5 1.5 0 0 1 9 8h6a1.5 1.5 0 0 1 1.5 1.5V14H15v7"/>',
    woman: '<circle cx="12" cy="5" r="2.5"/><path d="M9.5 8h5l2.5 8h-3v5h-4v-5H7l2.5-8z"/>',
    snow: '<path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10"/><path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    flower: '<circle cx="12" cy="12" r="2.5"/><path d="M12 9.5C10 6 12 3 12 3s2 3 0 6.5zM14.5 12C18 10 21 12 21 12s-3 2-6.5 0zM12 14.5C14 18 12 21 12 21s-2-3 0-6.5zM9.5 12C6 14 3 12 3 12s3-2 6.5 0z"/>',
    leaf: '<path d="M5 19C5 9 11 4 20 4c0 9-5 15-15 15z"/><path d="M5 19l8-8"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
    alert: '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5M12 18v.01"/>',
    print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5L5 20"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5 5-2z"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    whatsapp: null
  };
  const WA_PATH = '<path fill="currentColor" stroke="none" d="M16 3C8.8 3 3 8.7 3 15.8c0 2.5.7 4.9 2 7L3 29l6.4-2c2 1.1 4.3 1.7 6.6 1.7 7.2 0 13-5.7 13-12.8S23.2 3 16 3zm0 23.4c-2.1 0-4.1-.6-5.9-1.7l-.4-.3-3.8 1.2 1.2-3.7-.3-.4c-1.2-1.8-1.9-3.9-1.9-6 0-5.9 4.9-10.7 11-10.7s11 4.8 11 10.7-4.9 10.9-10.9 10.9zm6-8c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.9-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.3.3-.6.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.7s1.2 3.1 1.4 3.4c.2.2 2.4 3.6 5.7 5 .8.3 1.4.5 1.9.7.8.3 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.3-.3-.4-.7-.5z"/>';
  function icon(name, opts) {
    opts = opts || {};
    const s = opts.size || 20;
    if (name === 'whatsapp') return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 32 32" aria-hidden="true" focusable="false">' + WA_PATH + '</svg>';
    const body = ICONS[name] || ICONS.sparkle;
    const filled = opts.fill || name === 'star';
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="' + (filled ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="' + (opts.stroke || 1.8) +
      '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  /* ------------------------------------------------------------------ */
  /* small HTML helpers                                                   */
  /* ------------------------------------------------------------------ */
  function stars(rating, opts) {
    opts = opts || {};
    const r = Math.round((Number(rating) || 0) * 2) / 2;
    let h = '<span class="stars" role="img" aria-label="تقييم ' + (Number(rating) || 0) + ' من ٥">';
    for (let i = 1; i <= 5; i++) {
      const cls = r >= i ? '' : (r >= i - .5 ? ' half' : ' off');
      const st = icon('star', { size: opts.size || 14 });
      h += '<span class="star' + cls + '">' + st + (cls === ' half' ? st : '') + '</span>';
    }
    h += '</span>';
    if (opts.count != null) h += '<span class="rating-text">' + (window.Store ? Store.fmtNum(opts.count) : opts.count) + ' تقييم</span>';
    return h;
  }
  function priceHTML(variant) {
    if (!variant) return '';
    const f = n => esc(window.Store ? Store.fmt(n) : String(n));
    const off = window.Store ? Store.discountPct(variant) : 0;
    return '<span class="price"><span class="price-now">' + f(variant.price) + '</span>' +
      (off ? '<span class="price-was">' + f(variant.compareAt) + '</span><span class="price-off">-' + (window.Store ? Store.fmtNum(off) : off) + '٪</span>' : '') + '</span>';
  }
  function badgeHTML(badgeId) {
    const b = window.Store && Store.BADGES.find(x => x.id === badgeId);
    if (!b) return '';
    const cls = b.tone === 'gold' ? 'badge badge-gold' : b.tone === 'emerald' ? 'badge badge-emerald' : 'badge';
    return '<span class="' + cls + '">' + esc(b.name) + '</span>';
  }

  /* ------------------------------------------------------------------ */
  /* toast                                                                */
  /* ------------------------------------------------------------------ */
  let stack;
  function toast(msg, opts) {
    opts = opts || {};
    if (!stack) { stack = document.createElement('div'); stack.className = 'toast-stack'; stack.setAttribute('role', 'status'); stack.setAttribute('aria-live', 'polite'); document.body.appendChild(stack); }
    const el = document.createElement('div');
    el.className = 'toast ' + (opts.type || '');
    el.innerHTML = (opts.type === 'success' ? icon('check') : opts.type === 'error' ? icon('alert') : icon('sparkle')) + '<span>' + esc(msg) + '</span>';
    if (opts.action) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = opts.action.label;
      b.addEventListener('click', () => { opts.action.onClick && opts.action.onClick(); dismiss(); });
      el.appendChild(b);
    }
    stack.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    let gone = false;
    function dismiss() { if (gone) return; gone = true; el.classList.remove('show'); setTimeout(() => el.remove(), 300); }
    setTimeout(dismiss, opts.duration || 2600);
    return dismiss;
  }

  /* ------------------------------------------------------------------ */
  /* confetti — gold + emerald burst                                      */
  /* ------------------------------------------------------------------ */
  function confetti(opts) {
    if (reducedMotion()) return;
    opts = opts || {};
    const cv = document.createElement('canvas');
    cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:300';
    document.body.appendChild(cv);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
    const ox = opts.x != null ? opts.x : innerWidth / 2, oy = opts.y != null ? opts.y : innerHeight / 3;
    const colors = ['#f6e27a', '#c9a13b', '#fff4c2', '#1fd17a', '#3dfc9a', '#07894a'];
    const parts = Array.from({ length: opts.count || 110 }, () => {
      const a = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 8;
      return { x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 5, r: 3 + Math.random() * 5, rot: Math.random() * 6, vr: (Math.random() - .5) * .4, c: colors[(Math.random() * colors.length) | 0], diamond: Math.random() > .5 };
    });
    const t0 = performance.now();
    (function frame(t) {
      const e = t - t0; ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts.forEach(p => {
        p.vy += .28; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = Math.max(0, 1 - e / 1800); ctx.fillStyle = p.c;
        if (p.diamond) { ctx.beginPath(); ctx.moveTo(0, -p.r); ctx.lineTo(p.r * .7, 0); ctx.lineTo(0, p.r); ctx.lineTo(-p.r * .7, 0); ctx.closePath(); ctx.fill(); }
        else ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
        ctx.restore();
      });
      if (e < 1800) requestAnimationFrame(frame); else cv.remove();
    })(t0);
  }

  /* ------------------------------------------------------------------ */
  /* flyTo — animate a copy of `fromEl` into `toEl` (add-to-cart)        */
  /* ------------------------------------------------------------------ */
  function flyTo(fromEl, toEl, done) {
    if (!fromEl || !toEl || reducedMotion() || !fromEl.animate) { bumpEl(toEl); done && done(); return; }
    const a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
    const ghost = fromEl.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.style.cssText = 'position:fixed;z-index:400;pointer-events:none;margin:0;left:' + a.left + 'px;top:' + a.top + 'px;width:' + a.width + 'px;height:' + a.height + 'px;border-radius:16px;overflow:hidden';
    document.body.appendChild(ghost);
    const dx = (b.left + b.width / 2) - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2);
    ghost.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: 'translate(' + dx * .5 + 'px,' + (dy * .5 - 80) + 'px) scale(.55)', opacity: .95, offset: .5 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.08)', opacity: .3 }
    ], { duration: 750, easing: 'cubic-bezier(.5,0,.3,1)' }).onfinish = () => { ghost.remove(); bumpEl(toEl); done && done(); };
  }
  function bumpEl(el) { if (!el) return; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }

  /* ------------------------------------------------------------------ */
  /* tilt — 3D hover tilt for product art (fine pointers only)           */
  /* ------------------------------------------------------------------ */
  function tilt(el, opts) {
    if (!el || reducedMotion() || !(window.matchMedia && matchMedia('(pointer:fine)').matches)) return () => {};
    const max = (opts && opts.max) || 12;
    el.style.transformStyle = 'preserve-3d';
    el.style.transition = 'transform .2s ease-out';
    const move = e => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      el.style.transform = 'perspective(800px) rotateY(' + (x * max) + 'deg) rotateX(' + (-y * max) + 'deg) scale(1.02)';
    };
    const leave = () => { el.style.transform = ''; };
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }

  /* ------------------------------------------------------------------ */
  /* reveal — add .in to .reveal elements when they scroll into view     */
  /* ------------------------------------------------------------------ */
  let io;
  function reveal(root) {
    const els = (root || document).querySelectorAll('.reveal:not(.in)');
    if (!('IntersectionObserver' in window) || reducedMotion()) { els.forEach(e => e.classList.add('in')); return; }
    if (!io) io = new IntersectionObserver(entries => entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: .08 });
    els.forEach(e => io.observe(e));
  }

  /* countUp(el, to, {duration, format}) */
  function countUp(el, to, opts) {
    opts = opts || {};
    const format = opts.format || (n => window.Store ? Store.fmtNum(n) : Math.round(n));
    if (!el) return;
    if (reducedMotion()) { el.textContent = format(to); return; }
    const from = Number(opts.from) || 0, dur = opts.duration || 900, t0 = performance.now();
    (function step(t) {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = format(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  /* ------------------------------------------------------------------ */
  /* layers — modals/drawers with one shared overlay, Esc, focus trap,   */
  /* scroll lock and focus restore. Element needs class .modal/.drawer.   */
  /* Brand.openLayer(el, {onClose, persistent}) / Brand.closeLayer(el)    */
  /* ------------------------------------------------------------------ */
  const layers = [];
  let overlayEl = null;
  const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  function ensureOverlay() {
    if (overlayEl) return;
    overlayEl = document.createElement('div');
    overlayEl.className = 'overlay';
    overlayEl.addEventListener('click', () => { const top = layers[layers.length - 1]; if (top && !top.persistent) closeLayer(top.el); });
    document.body.appendChild(overlayEl);
  }
  function syncLayers() {
    layers.forEach((l, i) => { l.el.style.zIndex = String(90 + i * 10); });
    if (layers.length) { overlayEl.classList.add('open'); overlayEl.style.zIndex = String(85 + (layers.length - 1) * 10); document.body.classList.add('no-scroll'); }
    else if (overlayEl) { overlayEl.classList.remove('open'); document.body.classList.remove('no-scroll'); }
  }
  function openLayer(el, opts) {
    if (!el) return;
    opts = opts || {};
    ensureOverlay();
    if (layers.some(l => l.el === el)) return;
    layers.push({ el, prevFocus: document.activeElement, onClose: opts.onClose, persistent: !!opts.persistent });
    if (!el.hasAttribute('role')) el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.removeAttribute('aria-hidden');
    el.removeAttribute('inert');
    syncLayers();
    requestAnimationFrame(() => {
      el.classList.add('open');
      setTimeout(() => {
        const f = el.querySelector('[autofocus]') || el.querySelector(FOCUSABLE);
        if (f && document.activeElement !== f) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
      }, 60);
    });
  }
  function closeLayer(el) {
    const i = layers.findIndex(l => l.el === el);
    if (i < 0) return;
    const l = layers.splice(i, 1)[0];
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('inert', '');
    syncLayers();
    try { l.onClose && l.onClose(); } catch (e) { console.error(e); }
    if (l.prevFocus && l.prevFocus.focus && document.contains(l.prevFocus)) { try { l.prevFocus.focus({ preventScroll: true }); } catch (e) { /* noop */ } }
  }
  function isOpen(el) { return layers.some(l => l.el === el); }
  document.addEventListener('keydown', e => {
    if (!layers.length) return;
    const top = layers[layers.length - 1];
    if (e.key === 'Escape' && !top.persistent) { e.preventDefault(); closeLayer(top.el); return; }
    if (e.key === 'Tab') {
      const f = Array.from(top.el.querySelectorAll(FOCUSABLE)).filter(x => x.offsetParent !== null || x === document.activeElement);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!top.el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    }
  });

  window.Brand = {
    logo, gem, bottle, icon, stars, priceHTML, badgeHTML,
    toast, confetti, flyTo, bump: bumpEl, tilt, reveal, countUp,
    openLayer, closeLayer, isOpen, reducedMotion, escape: esc, shade, mix
  };
})();

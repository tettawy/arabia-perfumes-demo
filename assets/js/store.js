/* =====================================================================
   العربية للعطور — Store (shared data layer for customer + admin)
   Owner: foundation. Builders: read this file, call its API, don't edit.

   Everything lives in localStorage (key prefix "arabia:v1:") so the admin
   screen and the customer screen share data in the same browser, and other
   open tabs update live through the "storage" event.
   ===================================================================== */
(function () {
  'use strict';

  const NS = 'arabia:v1:';
  const SEED_VERSION = 4;

  /* ------------------------------------------------------------------ */
  /* storage + events                                                     */
  /* ------------------------------------------------------------------ */
  const mem = Object.create(null);
  let canLS = true;
  try { localStorage.setItem(NS + '__t', '1'); localStorage.removeItem(NS + '__t'); } catch (e) { canLS = false; }

  function readRaw(key) { try { return canLS ? localStorage.getItem(NS + key) : (key in mem ? mem[key] : null); } catch (e) { return null; } }
  function read(key, fallback) {
    const raw = readRaw(key);
    if (raw == null) return clone(fallback);
    try {
      const v = JSON.parse(raw);
      // corrupted / foreign value (e.g. "null" or an object where a list belongs) → fallback
      if (v == null) return clone(fallback);
      if (Array.isArray(fallback) && !Array.isArray(v)) return clone(fallback);
      if (fallback && typeof fallback === 'object' && !Array.isArray(fallback) && (typeof v !== 'object' || Array.isArray(v))) return clone(fallback);
      return v;
    } catch (e) { return clone(fallback); }
  }
  function write(key, value, silent) {
    const raw = JSON.stringify(value);
    if (canLS) {
      try { localStorage.setItem(NS + key, raw); }
      catch (e) {
        const err = new Error('مساحة التخزين في المتصفح اتملت — صغّر الصور أو امسح منتجات قديمة');
        err.code = 'QUOTA';
        throw err;
      }
    } else { mem[key] = raw; }
    if (!silent) emit(key, { remote: false });
  }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

  const listeners = Object.create(null);
  /** on('products'|'settings'|'orders'|'cart'|'wishlist'|'recent'|'waitlist'|'*', fn) → off() */
  function on(evt, fn) {
    (listeners[evt] = listeners[evt] || []).push(fn);
    return () => { listeners[evt] = (listeners[evt] || []).filter(f => f !== fn); };
  }
  function emit(evt, detail) {
    const d = Object.assign({ type: evt }, detail || {});
    (listeners[evt] || []).slice().forEach(fn => { try { fn(d); } catch (e) { console.error(e); } });
    (listeners['*'] || []).slice().forEach(fn => { try { fn(d); } catch (e) { console.error(e); } });
  }
  // live sync between tabs (admin tab ↔ customer tab)
  window.addEventListener('storage', e => {
    if (!e.key || e.key.indexOf(NS) !== 0) return;
    const key = e.key.slice(NS.length);
    if (key === 'seeded' || key === 'seq') return;
    emit(key, { remote: true });
  });

  /* ------------------------------------------------------------------ */
  /* helpers                                                              */
  /* ------------------------------------------------------------------ */
  const now = () => Date.now();
  const uid = (p) => (p || 'id') + '-' + now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);

  function escape(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  /** Arabic-Indic / Persian digits → Latin digits */
  function toLatinDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0));
  }
  function normalizePhone(s) { return toLatinDigits(s).replace(/[^\d]/g, ''); }
  /** Egyptian mobile: 010/011/012/015 + 8 digits (also accepts +20 / 0020 prefix) */
  function isValidEgPhone(s) {
    let d = normalizePhone(s);
    if (d.indexOf('0020') === 0) d = d.slice(4);
    if (d.indexOf('20') === 0 && d.length === 12) d = '0' + d.slice(2);
    return /^01[0125]\d{8}$/.test(d);
  }
  /** "01012345678" → "201012345678" (wa.me format) */
  function toIntlPhone(s) {
    let d = normalizePhone(s);
    if (d.indexOf('0020') === 0) d = d.slice(2);
    if (d.indexOf('0') === 0) d = '20' + d.slice(1);
    return d;
  }
  function waLink(phone, text) {
    return 'https://wa.me/' + toIntlPhone(phone) + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  const nf = new Intl.NumberFormat('ar-EG');
  function fmtNum(n) { return nf.format(Math.round(Number(n) || 0)); }
  function fmt(n) { return fmtNum(n) + ' ' + (getSettingsCached().currency || 'ج.م'); }
  function fmtDate(ts, withTime) {
    const o = withTime === false ? { day: 'numeric', month: 'short', year: 'numeric' }
      : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };
    try { return new Intl.DateTimeFormat('ar-EG', o).format(new Date(ts)); } catch (e) { return new Date(ts).toLocaleString(); }
  }
  function timeAgo(ts) {
    const s = Math.max(0, Math.round((now() - ts) / 1000));
    if (s < 60) return 'من لحظات';
    const m = Math.round(s / 60);
    if (m < 60) return m === 1 ? 'من دقيقة' : m === 2 ? 'من دقيقتين' : 'من ' + fmtNum(m) + ' دقيقة';
    const h = Math.round(m / 60);
    if (h < 24) return h === 1 ? 'من ساعة' : h === 2 ? 'من ساعتين' : 'من ' + fmtNum(h) + ' ساعات';
    const d = Math.round(h / 24);
    return d === 1 ? 'من يوم' : d === 2 ? 'من يومين' : 'من ' + fmtNum(d) + (d <= 10 ? ' أيام' : ' يوم');
  }

  /* ------------------------------------------------------------------ */
  /* static labels                                                        */
  /* ------------------------------------------------------------------ */
  const CATEGORIES = [
    { id: 'men', name: 'رجالي', icon: 'man' },
    { id: 'women', name: 'حريمي', icon: 'woman' },
    { id: 'unisex', name: 'للجنسين', icon: 'sparkle' },
    { id: 'oud', name: 'عود', icon: 'flame' },
    { id: 'oils', name: 'دهن ومسك', icon: 'drop' },
    { id: 'bakhoor', name: 'بخور', icon: 'smoke' },
    { id: 'gifts', name: 'أطقم هدايا', icon: 'gift' }
  ];
  const FAMILIES = [
    { id: 'oriental', name: 'شرقي', color: '#c07a2c', desc: 'دافي وتقيل: عنبر، توابل، زعفران' },
    { id: 'woody', name: 'خشبي', color: '#8b5a2b', desc: 'رزين وفخم: عود، صندل، أرز' },
    { id: 'floral', name: 'زهري', color: '#d16b86', desc: 'رقيق ورومانسي: ورد، ياسمين' },
    { id: 'fresh', name: 'فريش', color: '#3aa6b9', desc: 'منعش وخفيف: حمضيات، نعناع، بحر' },
    { id: 'sweet', name: 'حلو', color: '#d9a05b', desc: 'دافي وجذاب: فانيليا، كراميل' },
    { id: 'musky', name: 'مسكي', color: '#cfc6b8', desc: 'نضيف وناعم: مسك أبيض، بودرة' }
  ];
  const SEASONS = [
    { id: 'winter', name: 'شتوي', icon: 'snow' }, { id: 'summer', name: 'صيفي', icon: 'sun' },
    { id: 'spring', name: 'ربيعي', icon: 'flower' }, { id: 'autumn', name: 'خريفي', icon: 'leaf' }
  ];
  const OCCASIONS = [
    { id: 'daily', name: 'يومي' }, { id: 'work', name: 'شغل' }, { id: 'evening', name: 'سهرات' },
    { id: 'wedding', name: 'أفراح ومناسبات' }, { id: 'date', name: 'خروجات' }
  ];
  const BADGES = [
    { id: 'bestseller', name: 'الأكثر مبيعًا', tone: 'gold' },
    { id: 'new', name: 'جديد', tone: 'emerald' },
    { id: 'limited', name: 'إصدار محدود', tone: 'default' },
    { id: 'gift', name: 'هدية مثالية', tone: 'default' },
    { id: 'exclusive', name: 'حصري أونلاين', tone: 'emerald' }
  ];
  const STATUSES = [
    { id: 'new', name: 'جديد', color: '#6ec6ff' },
    { id: 'confirmed', name: 'اتأكد', color: '#f3c969' },
    { id: 'shipped', name: 'اتشحن', color: '#c9a13b' },
    { id: 'delivered', name: 'اتسلم', color: '#1fd17a' },
    { id: 'cancelled', name: 'اتلغى', color: '#ff6b6b' }
  ];
  const BOTTLE_SHAPES = [
    { id: 'classic', name: 'كلاسيك' }, { id: 'round', name: 'دائري' }, { id: 'tall', name: 'طويل' },
    { id: 'faceted', name: 'مقصوص زي الألماظ' }, { id: 'oud', name: 'دورق عود' }, { id: 'oil', name: 'زجاجة دهن' },
    { id: 'box', name: 'علبة بخور' }, { id: 'set', name: 'طقم هدايا' }
  ];
  const CAPS = [{ id: 'gold', name: 'دهبي' }, { id: 'black', name: 'أسود' }, { id: 'crystal', name: 'كريستال' }, { id: 'wood', name: 'خشب' }];

  const SHIPPING_ZONES_DEFAULT = [
    { id: 'cairo', name: 'القاهرة الكبرى', price: 50 },
    { id: 'alex', name: 'الإسكندرية والدلتا', price: 60 },
    { id: 'canal', name: 'مدن القناة', price: 65 },
    { id: 'upper', name: 'الصعيد', price: 80 },
    { id: 'remote', name: 'المحافظات الحدودية', price: 100 }
  ];
  const GOVERNORATES = [
    ['cairo', 'القاهرة', 'cairo'], ['giza', 'الجيزة', 'cairo'], ['qalyubia', 'القليوبية', 'cairo'],
    ['alex', 'الإسكندرية', 'alex'], ['beheira', 'البحيرة', 'alex'], ['dakahlia', 'الدقهلية', 'alex'],
    ['gharbia', 'الغربية', 'alex'], ['monufia', 'المنوفية', 'alex'], ['sharqia', 'الشرقية', 'alex'],
    ['kafr', 'كفر الشيخ', 'alex'], ['damietta', 'دمياط', 'alex'],
    ['port', 'بورسعيد', 'canal'], ['ismailia', 'الإسماعيلية', 'canal'], ['suez', 'السويس', 'canal'],
    ['fayoum', 'الفيوم', 'upper'], ['beni', 'بني سويف', 'upper'], ['minya', 'المنيا', 'upper'],
    ['assiut', 'أسيوط', 'upper'], ['sohag', 'سوهاج', 'upper'], ['qena', 'قنا', 'upper'],
    ['luxor', 'الأقصر', 'upper'], ['aswan', 'أسوان', 'upper'],
    ['redsea', 'البحر الأحمر', 'remote'], ['newvalley', 'الوادي الجديد', 'remote'], ['matrouh', 'مطروح', 'remote'],
    ['nsinai', 'شمال سيناء', 'remote'], ['ssinai', 'جنوب سيناء', 'remote']
  ].map(([id, name, zone]) => ({ id, name, zone }));

  /* ------------------------------------------------------------------ */
  /* seed data (fictional products — no real brand names)                 */
  /* ------------------------------------------------------------------ */
  const DAY = 86400000;
  function v(size, price, compareAt, stock, isSample) {
    return { size, price, compareAt: compareAt || null, stock: stock == null ? 20 : stock, isSample: !!isSample };
  }
  function rv(name, stars, text, daysAgo) { return { id: uid('r'), name, stars, text, date: now() - daysAgo * DAY, verified: true }; }

  function seedProducts() {
    const t = now();
    return [
      {
        id: 'p-sultan', name: 'سلطان العود', category: 'oud', family: 'woody',
        tagline: 'هيبة العود الكمبودي في رشّة',
        description: 'عطر ملوكي بيبدأ بلمعة زعفران وهيل، وبعدين يفتح على قلب عود كمبودي وورد طائفي، ويقفل على عنبر وجلد دافي. ريحته بتفضل معاك من الصبح لآخر الليل.',
        notes: { top: ['زعفران', 'هيل'], heart: ['عود كمبودي', 'ورد طائفي'], base: ['عنبر', 'جلد', 'مسك'] },
        longevity: 5, sillage: 5, seasons: ['winter', 'autumn'], occasions: ['evening', 'wedding'],
        variants: [v('5 مل', 180, null, 40, true), v('50 مل', 1450, 1800, 12), v('100 مل', 2400, 2900, 6)],
        badges: ['bestseller'], rating: 4.9, reviewsCount: 128, praised: ['الثبات', 'الفوحان', 'الفخامة'],
        reviews: [rv('أحمد سمير', 5, 'أقوى عود جربته بالسعر ده، الثبات أكتر من ١٢ ساعة.', 3), rv('محمد عادل', 5, 'ريحته فخمة جدًا واتسألت عليه في فرح أخويا.', 9), rv('كريم فؤاد', 4, 'تقيل شوية للصيف بس في الشتا ملوش حل.', 21)],
        bottle: { shape: 'oud', colors: ['#5a2a0c', '#1e0c03'], cap: 'gold' }, image: null,
        active: true, sold: 342, createdAt: t - 120 * DAY
      },
      {
        id: 'p-cairo-nights', name: 'ليالي القاهرة', category: 'unisex', family: 'oriental',
        tagline: 'دفا السهرة وريحة الشوارع القديمة',
        description: 'برتقال مر وقرفة في الأول، قلب ورد وباتشولي، وقاعدة فانيليا وعنبر وتونكا. عطر سهرات دافي يناسب الراجل والست.',
        notes: { top: ['برتقال مر', 'قرفة'], heart: ['ورد', 'باتشولي'], base: ['فانيليا', 'عنبر', 'تونكا'] },
        longevity: 4, sillage: 4, seasons: ['winter', 'autumn'], occasions: ['evening', 'date'],
        variants: [v('5 مل', 120, null, 50, true), v('50 مل', 850, 1000, 18), v('100 مل', 1350, null, 10)],
        badges: ['new'], rating: 4.7, reviewsCount: 64, praised: ['الريحة', 'الدفا', 'السعر'],
        reviews: [rv('منة الله خالد', 5, 'ريحته بتفكرني بالحسين في رمضان 😍', 2), rv('يوسف حسن', 4, 'حلو جدًا بس كنت عايزه أتقل شوية.', 14)],
        bottle: { shape: 'faceted', colors: ['#c2410c', '#5c1a06'], cap: 'gold' }, image: null,
        active: true, sold: 188, createdAt: t - 10 * DAY
      },
      {
        id: 'p-musk-royal', name: 'مسك الطهارة الملكي', category: 'oils', family: 'musky',
        tagline: 'نضافة المسك الأبيض اللي الكل بيحبها',
        description: 'دهن مسك مركز بدون كحول، ريحة نضيفة وناعمة زي القطن المغسول. ينفع لوحده أو تحته أي عطر.',
        notes: { top: ['كمثرى بيضاء'], heart: ['مسك أبيض', 'زهر القطن'], base: ['مسك', 'بودرة'] },
        longevity: 4, sillage: 2, seasons: ['summer', 'spring'], occasions: ['daily', 'work'],
        variants: [v('6 مل', 220, null, 60), v('12 مل', 380, 450, 35)],
        badges: ['bestseller'], rating: 4.8, reviewsCount: 210, praised: ['النضافة', 'السعر', 'الثبات'],
        reviews: [rv('سارة مصطفى', 5, 'بحطه كل يوم للشغل، ريحته نضيفة ومش خانقة.', 5), rv('هبة علي', 5, 'تالت مرة أطلبه.', 30)],
        bottle: { shape: 'oil', colors: ['#f4efe6', '#d8cbb3'], cap: 'crystal' }, image: null,
        active: true, sold: 410, createdAt: t - 200 * DAY
      },
      {
        id: 'p-coast', name: 'نسيم الساحل', category: 'men', family: 'fresh',
        tagline: 'انتعاش الصيف وملح البحر',
        description: 'ليمون ونعناع وملح بحري في الأول، قلب لافندر وميرمية، وقاعدة أخشاب بحرية. فريش ونضيف للشغل والخروجات.',
        notes: { top: ['ليمون', 'نعناع', 'ملح بحري'], heart: ['لافندر', 'ميرمية'], base: ['أخشاب بحرية', 'أمبروكسان'] },
        longevity: 3, sillage: 3, seasons: ['summer', 'spring'], occasions: ['daily', 'work', 'date'],
        variants: [v('5 مل', 90, null, 45, true), v('50 مل', 620, null, 25), v('100 مل', 950, 1150, 14)],
        badges: ['bestseller'], rating: 4.6, reviewsCount: 97, praised: ['الانتعاش', 'السعر'],
        reviews: [rv('عمر ياسر', 5, 'أحسن عطر صيفي اشتريته.', 6), rv('مصطفى جمال', 4, 'حلو بس محتاج تجدده بالليل.', 18)],
        bottle: { shape: 'tall', colors: ['#38bdf8', '#0c4a6e'], cap: 'black' }, image: null,
        active: true, sold: 260, createdAt: t - 90 * DAY
      },
      {
        id: 'p-damask', name: 'وردة دمشق', category: 'women', family: 'floral',
        tagline: 'باقة ورد دمشقي في إزازة',
        description: 'ليتشي وتوت أحمر في البداية، قلب ورد دمشقي وفاوانيا، وقاعدة باتشولي ومسك. أنثوي ورومانسي.',
        notes: { top: ['ليتشي', 'توت أحمر'], heart: ['ورد دمشقي', 'فاوانيا'], base: ['باتشولي', 'مسك'] },
        longevity: 4, sillage: 3, seasons: ['spring', 'autumn'], occasions: ['daily', 'date', 'wedding'],
        variants: [v('5 مل', 110, null, 30, true), v('50 مل', 780, null, 15), v('100 مل', 1200, 1400, 2)],
        badges: ['gift'], rating: 4.8, reviewsCount: 83, praised: ['الأنوثة', 'الريحة', 'التغليف'],
        reviews: [rv('نورهان أشرف', 5, 'جوزي جابهولي هدية وبقى عطري المفضل 🌹', 4), rv('ريم طارق', 5, 'ريحته ورد حقيقي مش صناعي.', 11)],
        bottle: { shape: 'round', colors: ['#f472b6', '#831843'], cap: 'gold' }, image: null,
        active: true, sold: 205, createdAt: t - 60 * DAY
      },
      {
        id: 'p-desert-amber', name: 'عنبر الصحراء', category: 'unisex', family: 'oriental',
        tagline: 'دفا الرمل وقت الغروب',
        description: 'فلفل وردي في الافتتاحية، قلب عنبر ولبان، وقاعدة صندل وفانيليا. عطر دافي وغامض بإصدار محدود.',
        notes: { top: ['فلفل وردي'], heart: ['عنبر', 'لبان'], base: ['صندل', 'فانيليا'] },
        longevity: 5, sillage: 4, seasons: ['winter', 'autumn'], occasions: ['evening', 'wedding'],
        variants: [v('5 مل', 140, null, 20, true), v('50 مل', 990, null, 8), v('100 مل', 1550, 1800, 4)],
        badges: ['limited'], rating: 4.9, reviewsCount: 41, praised: ['الثبات', 'التميز'],
        reviews: [rv('خالد منصور', 5, 'محدش لابس زيه، كل اللي بيقابلني بيسألني عليه.', 7)],
        bottle: { shape: 'classic', colors: ['#f59e0b', '#7c2d12'], cap: 'gold' }, image: null,
        active: true, sold: 96, createdAt: t - 30 * DAY
      },
      {
        id: 'p-vanilla', name: 'دلع الفانيليا', category: 'women', family: 'sweet',
        tagline: 'حلاوة الفانيليا والكراميل',
        description: 'كمثرى وكراميل في الأول، قلب ياسمين، وقاعدة فانيليا وبراليه ومسك. حلو وجذاب من غير ما يبقى خانق.',
        notes: { top: ['كمثرى', 'كراميل'], heart: ['ياسمين'], base: ['فانيليا', 'براليه', 'مسك'] },
        longevity: 4, sillage: 4, seasons: ['winter', 'autumn'], occasions: ['daily', 'date'],
        variants: [v('5 مل', 100, null, 40, true), v('50 مل', 690, null, 20), v('100 مل', 1050, 1250, 12)],
        badges: ['new'], rating: 4.7, reviewsCount: 58, praised: ['الحلاوة', 'الفوحان'],
        reviews: [rv('ملك إبراهيم', 5, 'ريحة حلويات بس شيك 😂❤️', 1), rv('دينا سامي', 4, 'حلو بس الثبات متوسط على هدومي.', 16)],
        bottle: { shape: 'round', colors: ['#fde68a', '#b45309'], cap: 'gold' }, image: null,
        active: true, sold: 150, createdAt: t - 7 * DAY
      },
      {
        id: 'p-cedar', name: 'خشب الأرز', category: 'men', family: 'woody',
        tagline: 'رزانة الخشب وثقة الجلد',
        description: 'جريب فروت وفلفل أسود، قلب أرز أطلسي وفيتيفر، وقاعدة جلد وطحلب البلوط. للراجل الرسمي في الشغل والمناسبات.',
        notes: { top: ['جريب فروت', 'فلفل أسود'], heart: ['أرز أطلسي', 'فيتيفر'], base: ['جلد', 'طحلب البلوط'] },
        longevity: 4, sillage: 3, seasons: ['autumn', 'winter', 'spring'], occasions: ['work', 'evening'],
        variants: [v('5 مل', 95, null, 30, true), v('50 مل', 720, null, 16), v('100 مل', 1100, null, 9)],
        badges: [], rating: 4.5, reviewsCount: 39, praised: ['الرزانة', 'الثبات'],
        reviews: [rv('حسام عبد الله', 5, 'شيك جدًا للشغل.', 12)],
        bottle: { shape: 'classic', colors: ['#78716c', '#1c1917'], cap: 'wood' }, image: null,
        active: true, sold: 88, createdAt: t - 75 * DAY
      },
      {
        id: 'p-jasmine', name: 'ياسمين الشام', category: 'women', family: 'floral',
        tagline: 'ياسمين أبيض وزهر برتقال',
        description: 'برغموت منعش، قلب ياسمين سامباك وزهر برتقال، وقاعدة مسك أبيض وصندل. نضيف وأنيق.',
        notes: { top: ['برغموت'], heart: ['ياسمين سامباك', 'زهر البرتقال'], base: ['مسك أبيض', 'صندل'] },
        longevity: 3, sillage: 3, seasons: ['spring', 'summer'], occasions: ['daily', 'work'],
        variants: [v('5 مل', 100, null, 0, true), v('50 مل', 740, null, 0), v('100 مل', 1150, null, 0)],
        badges: [], rating: 4.6, reviewsCount: 52, praised: ['النعومة', 'الأناقة'],
        reviews: [rv('آية محمود', 5, 'مستنياه يرجع تاني 😢', 8)],
        bottle: { shape: 'tall', colors: ['#fefce8', '#a3a3a3'], cap: 'crystal' }, image: null,
        active: true, sold: 120, createdAt: t - 150 * DAY
      },
      {
        id: 'p-bakhoor', name: 'بخور الملوك', category: 'bakhoor', family: 'woody',
        tagline: 'ريحة البيت في الأعياد',
        description: 'بخور معمول من عود وورد وعنبر، يملى البيت ريحة فخمة تفضل لساعات. مثالي للضيوف والمناسبات.',
        notes: { top: ['ورد'], heart: ['عود'], base: ['عنبر', 'صندل'] },
        longevity: 5, sillage: 5, seasons: ['winter', 'autumn', 'spring', 'summer'], occasions: ['wedding', 'evening'],
        variants: [v('علبة 50 جم', 350, null, 25), v('علبة 100 جم', 600, 700, 15)],
        badges: ['gift'], rating: 4.8, reviewsCount: 76, praised: ['الريحة', 'الكمية'],
        reviews: [rv('أم يوسف', 5, 'البيت كله بقى ريحته عود، الضيوف سألوا عليه.', 10)],
        bottle: { shape: 'box', colors: ['#7c2d12', '#3b0d0d'], cap: 'gold' }, image: null,
        active: true, sold: 140, createdAt: t - 100 * DAY
      },
      {
        id: 'p-oud-oil', name: 'دهن العود الكمبودي', category: 'oils', family: 'woody',
        tagline: 'قطرة واحدة تكفي',
        description: 'دهن عود كمبودي مركز للعارفين. قطرة واحدة على المعصم بتفضل يومين.',
        notes: { top: ['عود'], heart: ['عود معتق'], base: ['عسل', 'جلد'] },
        longevity: 5, sillage: 4, seasons: ['winter', 'autumn'], occasions: ['evening', 'wedding'],
        variants: [v('3 مل', 650, null, 10), v('6 مل', 1200, 1400, 3)],
        badges: ['limited', 'exclusive'], rating: 5, reviewsCount: 22, praised: ['الأصالة', 'الثبات'],
        reviews: [rv('الحاج سعيد', 5, 'عود أصلي ١٠٠٪، ريحته زي اللي بنجيبه من السعودية.', 20)],
        bottle: { shape: 'oil', colors: ['#3b1a06', '#120600'], cap: 'gold' }, image: null,
        active: true, sold: 48, createdAt: t - 45 * DAY
      },
      {
        id: 'p-gift-gold', name: 'طقم الهدايا الذهبي', category: 'gifts', family: 'oriental',
        tagline: '٤ عطور في علبة تبهر',
        description: 'علبة فاخرة فيها ٤ من أشهر عطورنا بحجم ٣٠ مل: سلطان العود، ليالي القاهرة، وردة دمشق، ونسيم الساحل. هدية جاهزة بكارت.',
        notes: { top: ['زعفران', 'ليمون'], heart: ['ورد', 'عود'], base: ['عنبر', 'مسك'] },
        longevity: 4, sillage: 4, seasons: ['winter', 'spring', 'summer', 'autumn'], occasions: ['wedding', 'evening', 'daily'],
        variants: [v('٤ × ٣٠ مل', 1600, 2000, 9)],
        badges: ['gift', 'bestseller'], rating: 4.9, reviewsCount: 47, praised: ['التغليف', 'القيمة'],
        reviews: [rv('شيماء رأفت', 5, 'هدية لأخويا في الخطوبة، العلبة شكلها غالي جدًا.', 6)],
        bottle: { shape: 'set', colors: ['#0a6b3c', '#03361d'], cap: 'gold' }, image: null,
        active: true, sold: 77, createdAt: t - 40 * DAY
      },
      {
        id: 'p-tobacco', name: 'تبغ وعسل', category: 'men', family: 'sweet',
        tagline: 'سهرة دافية بنكهة العسل',
        description: 'توابل في الافتتاحية، قلب تبغ وكاكاو، وقاعدة فانيليا وتونكا وعسل. جذاب ودافي للسهرات.',
        notes: { top: ['توابل'], heart: ['تبغ', 'كاكاو'], base: ['فانيليا', 'تونكا', 'عسل'] },
        longevity: 5, sillage: 4, seasons: ['winter'], occasions: ['evening', 'date'],
        variants: [v('5 مل', 120, null, 25, true), v('50 مل', 880, null, 11), v('100 مل', 1380, null, 7)],
        badges: [], rating: 4.7, reviewsCount: 35, praised: ['الجاذبية', 'الثبات'],
        reviews: [rv('زياد وائل', 5, 'أكتر عطر بتتعمل عليه كومبليمنتس.', 9)],
        bottle: { shape: 'faceted', colors: ['#a16207', '#3f2306'], cap: 'black' }, image: null,
        active: true, sold: 70, createdAt: t - 25 * DAY
      },
      {
        id: 'p-pomegranate', name: 'رمان ومسك', category: 'unisex', family: 'fresh',
        tagline: 'فاكهة منعشة على مسك ناعم',
        description: 'رمان وبرغموت في الأول، قلب ورد وفريزيا، وقاعدة مسك وخشب الكشمير. خفيف ومبهج لكل يوم.',
        notes: { top: ['رمان', 'برغموت'], heart: ['ورد', 'فريزيا'], base: ['مسك', 'خشب الكشمير'] },
        longevity: 3, sillage: 3, seasons: ['spring', 'summer'], occasions: ['daily', 'work', 'date'],
        variants: [v('5 مل', 85, null, 35, true), v('50 مل', 590, 690, 22), v('100 مل', 920, null, 13)],
        badges: ['exclusive'], rating: 4.6, reviewsCount: 28, praised: ['الانتعاش', 'السعر'],
        reviews: [rv('فرح عمرو', 5, 'خفيف وحلو للجامعة.', 13)],
        bottle: { shape: 'classic', colors: ['#e11d48', '#4c0519'], cap: 'gold' }, image: null,
        active: true, sold: 64, createdAt: t - 15 * DAY
      }
    ];
  }

  function defaultSettings() {
    return {
      storeName: 'العربية للعطور',
      tagline: 'فخامة الريحة العربية',
      whatsapp: '201068530159',
      currency: 'ج.م',
      announcement: { enabled: true, text: 'خصم ١٠٪ على أول طلب بكود', code: 'ARABIA10' },
      freeShippingThreshold: 1500,
      gift: { enabled: true, threshold: 1000, label: 'عينة ٥ مل هدية من اختيارنا' },
      discoverySet: { enabled: true, count: 3, price: 249 },
      giftBox: {
        enabled: true, price: 75,
        colors: [
          { id: 'emerald', name: 'زمردي', hex: '#0a6b3c' }, { id: 'black', name: 'أسود ملكي', hex: '#151515' },
          { id: 'burgundy', name: 'عنابي', hex: '#6b1028' }, { id: 'ivory', name: 'عاجي', hex: '#efe6d2' }
        ],
        occasions: ['عيد ميلاد', 'خطوبة وجواز', 'شكر وتقدير', 'رمضان والعيد', 'مولود جديد', 'من غير مناسبة']
      },
      giftWrap: { enabled: true, price: 40 },
      shippingZones: clone(SHIPPING_ZONES_DEFAULT),
      coupons: [
        { code: 'ARABIA10', type: 'percent', value: 10, minOrder: 0, active: true },
        { code: 'GIFT100', type: 'fixed', value: 100, minOrder: 1200, active: true }
      ],
      lowStockThreshold: 3,
      adminPin: '1234',
      social: { instagram: '', facebook: '', tiktok: '' }
    };
  }

  // deterministic pseudo-random for seed orders
  function prng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  function seedOrders(products) {
    const rnd = prng(20261129);
    const names = ['أحمد سمير', 'منة الله خالد', 'محمد عادل', 'سارة مصطفى', 'يوسف حسن', 'نورهان أشرف', 'كريم فؤاد', 'هبة علي', 'عمر ياسر', 'ريم طارق', 'خالد منصور', 'دينا سامي', 'زياد وائل', 'آية محمود', 'مصطفى جمال', 'شيماء رأفت', 'حسام عبد الله', 'ملك إبراهيم'];
    const govs = ['cairo', 'giza', 'alex', 'dakahlia', 'sharqia', 'qalyubia', 'assiut', 'ismailia', 'gharbia', 'minya'];
    const streets = ['شارع التسعين، التجمع الخامس', 'شارع فيصل، الهرم', 'سموحة، شارع فوزي معاذ', 'شارع الجمهورية', 'مدينة نصر، عباس العقاد', 'المعادي، شارع ٩', 'حي الجامعة'];
    const sellable = products.filter(p => p.variants.some(x => x.stock > 0));
    const orders = [];
    const t = now();
    for (let i = 0; i < 22; i++) {
      const daysAgo = Math.floor(rnd() * 14);
      const createdAt = t - daysAgo * DAY - Math.floor(rnd() * 10) * 3600000 - 600000;
      const nLines = 1 + Math.floor(rnd() * 2);
      const lines = [];
      for (let k = 0; k < nLines; k++) {
        const p = sellable[Math.floor(rnd() * sellable.length)];
        const full = p.variants.filter(x => !x.isSample);
        const vv = full[Math.floor(rnd() * full.length)] || p.variants[0];
        if (lines.some(l => l.productId === p.id && l.size === vv.size)) continue;
        lines.push({ kind: 'product', productId: p.id, title: p.name, size: vv.size, qty: 1 + (rnd() > .85 ? 1 : 0), unitPrice: vv.price });
      }
      const subtotal = lines.reduce((a, l) => a + l.unitPrice * l.qty, 0);
      const gov = govs[Math.floor(rnd() * govs.length)];
      const zone = GOVERNORATES.find(g => g.id === gov).zone;
      const zonePrice = SHIPPING_ZONES_DEFAULT.find(z => z.id === zone).price;
      const shipping = subtotal >= 1500 ? 0 : zonePrice;
      let status;
      if (daysAgo === 0) status = rnd() > .5 ? 'new' : 'confirmed';
      else if (daysAgo <= 2) status = ['new', 'confirmed', 'shipped'][Math.floor(rnd() * 3)];
      else status = rnd() > .92 ? 'cancelled' : 'delivered';
      const flow = ['new', 'confirmed', 'shipped', 'delivered'];
      const history = status === 'cancelled'
        ? [{ status: 'new', at: createdAt }, { status: 'cancelled', at: createdAt + 3600000 }]
        : flow.slice(0, flow.indexOf(status) + 1).map((s, idx) => ({ status: s, at: createdAt + idx * 7 * 3600000 }));
      // every 4th order comes from a returning customer, so the demo has repeat buyers
      const ci = (i % 4 === 3) ? (i - 3) % names.length : i % names.length;
      const name = names[ci];
      const wrapOn = rnd() > .75;
      const wrap = wrapOn ? 40 : 0;
      orders.push({
        id: 'AR-' + (1001 + i), createdAt, status, history,
        customer: { name, phone: '0100000' + String(1000 + ci * 37).slice(-4), gov, address: streets[Math.floor(rnd() * streets.length)], notes: '' },
        lines, gift: { wrap: wrapOn, to: '', message: '' }, coupon: null,
        totals: { subtotal, discount: 0, shipping, wrap, total: subtotal + shipping + wrap, giftUnlocked: subtotal >= 1000 },
        channel: 'whatsapp', seeded: true
      });
    }
    orders.sort((a, b) => b.createdAt - a.createdAt);
    return orders;
  }

  function seed(force) {
    if (!force && Number(readRaw('seeded')) === SEED_VERSION) return;
    const products = seedProducts();
    write('products', products, true);
    write('settings', defaultSettings(), true);
    write('orders', seedOrders(products), true);
    write('seq', 1100, true);
    write('waitlist', [], true);
    if (force) { write('cart', [], true); write('wishlist', [], true); write('recent', [], true); }
    write('seeded', SEED_VERSION, true);
    settingsCache = null;
  }

  /* ------------------------------------------------------------------ */
  /* settings                                                             */
  /* ------------------------------------------------------------------ */
  let settingsCache = null;
  function getSettingsCached() { return settingsCache || (settingsCache = Object.assign(defaultSettings(), read('settings', {}))); }
  on('settings', () => { settingsCache = null; });
  function getSettings() { return clone(getSettingsCached()); }
  /** shallow-merge top-level keys (pass whole nested objects you change) */
  function saveSettings(partial) {
    const next = Object.assign(getSettings(), clone(partial));
    settingsCache = null;
    write('settings', next);
    return clone(next);
  }
  function zoneForGov(govId) {
    const g = GOVERNORATES.find(x => x.id === govId);
    if (!g) return null;
    return getSettingsCached().shippingZones.find(z => z.id === g.zone) || null;
  }

  /* ------------------------------------------------------------------ */
  /* products                                                             */
  /* ------------------------------------------------------------------ */
  function getProducts(opts) {
    const all = read('products', []);
    return (opts && opts.includeInactive) ? all : all.filter(p => p.active !== false);
  }
  function getProduct(id) { return read('products', []).find(p => p.id === id) || null; }
  function normalizeProduct(p) {
    const base = {
      name: '', category: 'unisex', family: 'oriental', tagline: '', description: '',
      notes: { top: [], heart: [], base: [] }, longevity: 3, sillage: 3, seasons: [], occasions: [],
      variants: [], badges: [], rating: 0, reviewsCount: 0, praised: [], reviews: [],
      bottle: { shape: 'classic', colors: ['#d8b456', '#7a5a14'], cap: 'gold' }, image: null,
      active: true, sold: 0
    };
    const out = Object.assign(base, clone(p));
    out.notes = Object.assign({ top: [], heart: [], base: [] }, out.notes || {});
    out.bottle = Object.assign({ shape: 'classic', colors: ['#d8b456', '#7a5a14'], cap: 'gold' }, out.bottle || {});
    out.variants = (out.variants || []).map(x => ({
      size: String(x.size || '').trim(), price: Math.max(0, Number(x.price) || 0),
      compareAt: Number(x.compareAt) > 0 ? Number(x.compareAt) : null,
      stock: Math.max(0, Math.floor(Number(x.stock) || 0)), isSample: !!x.isSample
    }));
    return out;
  }
  /**
   * upsert; returns saved product. Partial updates are safe:
   * saveProduct({id, active:false}) keeps every other field.
   * throws {code:'QUOTA'} if storage is full
   */
  function saveProduct(p) {
    const list = read('products', []);
    const i = p && p.id ? list.findIndex(x => x.id === p.id) : -1;
    const item = normalizeProduct(Object.assign({}, i >= 0 ? list[i] : {}, p));
    if (!item.id) { item.id = uid('p'); }
    if (!item.createdAt) item.createdAt = now();
    item.updatedAt = now();
    if (i >= 0) list[i] = item; else list.unshift(item);
    write('products', list);
    return clone(item);
  }
  function deleteProduct(id) {
    write('products', read('products', []).filter(p => p.id !== id));
    write('wishlist', read('wishlist', []).filter(x => x !== id));
    write('cart', read('cart', []).filter(l => l.productId !== id));
  }
  function duplicateProduct(id) {
    const p = getProduct(id); if (!p) return null;
    const copy = clone(p); delete copy.id; copy.name = p.name + ' (نسخة)'; copy.sold = 0; copy.reviews = []; copy.reviewsCount = 0; copy.rating = 0; copy.active = false;
    return saveProduct(copy);
  }

  // product helpers
  const isSampleV = x => !!x.isSample;
  function fullVariants(p) { return (p.variants || []).filter(x => !isSampleV(x)); }
  function sampleVariant(p) { return (p.variants || []).find(isSampleV) || null; }
  function stockTotal(p) { return (p.variants || []).reduce((a, x) => a + (x.stock || 0), 0); }
  function inStock(p) { return stockTotal(p) > 0; }
  function minPrice(p) {
    const vs = fullVariants(p).length ? fullVariants(p) : (p.variants || []);
    return vs.length ? Math.min.apply(null, vs.map(x => x.price)) : 0;
  }
  function defaultVariantIndex(p) {
    const vs = p.variants || [];
    let i = vs.findIndex(x => !x.isSample && x.stock > 0);
    if (i < 0) i = vs.findIndex(x => x.stock > 0);
    return i < 0 ? 0 : i;
  }
  function discountPct(variant) {
    if (!variant || !variant.compareAt || variant.compareAt <= variant.price) return 0;
    return Math.round((1 - variant.price / variant.compareAt) * 100);
  }
  function isLowStock(variant) { return variant && variant.stock > 0 && variant.stock <= getSettingsCached().lowStockThreshold; }

  /* reviews */
  function addReview(productId, r) {
    const list = read('products', []);
    const p = list.find(x => x.id === productId); if (!p) return null;
    const stars = Math.min(5, Math.max(1, Math.round(Number(r.stars) || 5)));
    const review = { id: uid('r'), name: String(r.name || 'عميل').slice(0, 40), stars, text: String(r.text || '').slice(0, 600), date: now(), verified: false };
    p.reviews = [review].concat(p.reviews || []);
    const c = p.reviewsCount || 0;
    p.rating = Math.round(((p.rating || 0) * c + stars) / (c + 1) * 10) / 10;
    p.reviewsCount = c + 1;
    write('products', list);
    return review;
  }
  function deleteReview(productId, reviewId) {
    const list = read('products', []);
    const p = list.find(x => x.id === productId); if (!p) return;
    const r = (p.reviews || []).find(x => x.id === reviewId); if (!r) return;
    p.reviews = p.reviews.filter(x => x.id !== reviewId);
    const c = p.reviewsCount || 0;
    if (c > 1) { p.rating = Math.round(Math.max(0, ((p.rating || 0) * c - r.stars) / (c - 1)) * 10) / 10; p.reviewsCount = c - 1; }
    else { p.rating = 0; p.reviewsCount = 0; }
    write('products', list);
  }

  /* ------------------------------------------------------------------ */
  /* cart                                                                 */
  /* line: {id, kind:'product'|'discovery'|'giftbox', productId?, size?,  */
  /*        qty, items?:[{productId,size}], meta?}                        */
  /* ------------------------------------------------------------------ */
  function cartRaw() { return read('cart', []); }
  function enrichLine(l, products) {
    const byId = id => products.find(p => p.id === id);
    if (l.kind === 'product') {
      const p = byId(l.productId);
      const variant = p && p.variants.find(x => x.size === l.size);
      return Object.assign({}, l, {
        product: p || null, variant: variant || null,
        title: p ? p.name : 'منتج مش متاح', subtitle: l.size,
        unitPrice: variant ? variant.price : 0, compareAt: variant ? variant.compareAt : null,
        available: !!(p && p.active !== false && variant && variant.stock >= l.qty),
        maxQty: variant ? variant.stock : 0
      });
    }
    const s = getSettingsCached();
    const items = (l.items || []).map(it => {
      const p = byId(it.productId);
      const variant = p && p.variants.find(x => x.size === it.size);
      return { productId: it.productId, size: it.size, product: p || null, variant: variant || null, price: variant ? variant.price : 0 };
    });
    const allOk = items.length > 0 && items.every(it => it.product && it.product.active !== false && it.variant && it.variant.stock > 0);
    if (l.kind === 'discovery') {
      const regular = items.reduce((a, it) => a + it.price, 0);
      return Object.assign({}, l, {
        items, title: 'طقم التجربة', subtitle: items.map(it => it.product ? it.product.name : '؟').join(' + '),
        unitPrice: s.discoverySet.price, compareAt: regular > s.discoverySet.price ? regular : null,
        available: allOk && items.length === s.discoverySet.count, maxQty: 5
      });
    }
    // giftbox
    const itemsTotal = items.reduce((a, it) => a + it.price, 0);
    return Object.assign({}, l, {
      items, title: 'علبة هدية' + (l.meta && l.meta.occasion ? ' — ' + l.meta.occasion : ''),
      subtitle: items.map(it => it.product ? it.product.name + ' ' + it.size : '؟').join(' + '),
      unitPrice: itemsTotal + (s.giftBox.price || 0), compareAt: null, available: allOk, maxQty: 3
    });
  }
  const cart = {
    /** enriched lines with live prices */
    get() { const products = read('products', []); return cartRaw().map(l => enrichLine(l, products)); },
    count() { return cartRaw().reduce((a, l) => a + (l.qty || 0), 0); },
    /** add a single product variant; merges with an existing identical line */
    add(productId, size, qty) {
      qty = Math.max(1, Math.floor(qty || 1));
      const lines = cartRaw();
      const p = getProduct(productId);
      const variant = p && p.variants.find(x => x.size === size);
      if (!variant || variant.stock <= 0) return { ok: false, reason: 'out_of_stock' };
      const ex = lines.find(l => l.kind === 'product' && l.productId === productId && l.size === size);
      const want = (ex ? ex.qty : 0) + qty;
      if (want > variant.stock) {
        if (ex) ex.qty = variant.stock; else lines.push({ id: uid('l'), kind: 'product', productId, size, qty: variant.stock });
        write('cart', lines);
        return { ok: true, capped: true, max: variant.stock };
      }
      if (ex) ex.qty = want; else lines.push({ id: uid('l'), kind: 'product', productId, size, qty });
      write('cart', lines);
      return { ok: true };
    },
    /** kind: 'discovery' | 'giftbox'; items: [{productId,size}], meta: {occasion,color,to,message} */
    addBundle(kind, items, meta) {
      const lines = cartRaw();
      const line = { id: uid('l'), kind, qty: 1, items: clone(items || []), meta: clone(meta || {}) };
      lines.push(line);
      write('cart', lines);
      return { ok: true, id: line.id };
    },
    setQty(lineId, qty) {
      const lines = cartRaw();
      const l = lines.find(x => x.id === lineId); if (!l) return;
      qty = Math.floor(qty);
      if (qty <= 0) { write('cart', lines.filter(x => x.id !== lineId)); return; }
      if (l.kind === 'product') {
        const p = getProduct(l.productId); const variant = p && p.variants.find(x => x.size === l.size);
        if (variant) qty = Math.min(qty, Math.max(1, variant.stock));
      }
      l.qty = qty;
      write('cart', lines);
    },
    remove(lineId) { write('cart', cartRaw().filter(x => x.id !== lineId)); },
    clear() { write('cart', []); }
  };

  /* ------------------------------------------------------------------ */
  /* coupons + totals                                                     */
  /* ------------------------------------------------------------------ */
  function validateCoupon(code, subtotal) {
    code = String(code || '').trim().toUpperCase();
    if (!code) return { valid: false, message: '' };
    const c = getSettingsCached().coupons.find(x => x.code.toUpperCase() === code);
    if (!c || !c.active) return { valid: false, message: 'الكود ده مش صحيح أو انتهى' };
    if (subtotal < (c.minOrder || 0)) return { valid: false, message: 'الكود ده لطلبات فوق ' + fmt(c.minOrder) };
    const discount = c.type === 'percent' ? Math.round(subtotal * c.value / 100) : Math.min(subtotal, c.value);
    return { valid: true, code: c.code, discount, message: 'تم تطبيق الكود — وفّرت ' + fmt(discount) };
  }
  /**
   * computeTotals({lines?, govId?, couponCode?, giftWrap?})
   * lines defaults to cart.get(). Returns everything the UI needs.
   */
  function computeTotals(opts) {
    opts = opts || {};
    const s = getSettingsCached();
    const lines = opts.lines || cart.get();
    const subtotal = lines.reduce((a, l) => a + (l.unitPrice || 0) * (l.qty || 0), 0);
    const coupon = validateCoupon(opts.couponCode, subtotal);
    const discount = coupon.valid ? coupon.discount : 0;
    const net = Math.max(0, subtotal - discount);
    const zone = opts.govId ? zoneForGov(opts.govId) : null;
    const freeShipping = net >= s.freeShippingThreshold;
    const shipping = !lines.length ? 0 : (freeShipping ? 0 : (zone ? zone.price : 0));
    const wrap = (opts.giftWrap && s.giftWrap.enabled) ? s.giftWrap.price : 0;
    const giftUnlocked = !!(s.gift.enabled && net >= s.gift.threshold);
    const milestones = [];
    if (s.gift.enabled) milestones.push({ type: 'gift', at: s.gift.threshold, label: s.gift.label, reached: giftUnlocked, remaining: Math.max(0, s.gift.threshold - net) });
    milestones.push({ type: 'shipping', at: s.freeShippingThreshold, label: 'شحن مجاني', reached: freeShipping, remaining: Math.max(0, s.freeShippingThreshold - net) });
    milestones.sort((a, b) => a.at - b.at);
    const next = milestones.find(m => !m.reached) || null;
    const topAt = milestones.length ? Math.max.apply(null, milestones.map(m => m.at)) : 0;
    return {
      lines, subtotal, discount, net, coupon, zone, shippingKnown: !!zone || freeShipping,
      shipping, freeShipping, wrap, giftUnlocked, total: net + shipping + wrap,
      milestones, next, progress: topAt > 0 ? Math.min(1, net / topAt) : 1
    };
  }

  /* ------------------------------------------------------------------ */
  /* orders                                                               */
  /* ------------------------------------------------------------------ */
  const validOrder = o => o && typeof o === 'object' && o.id && o.customer && o.totals && Array.isArray(o.lines);
  function getOrders() { return read('orders', []).filter(validOrder).sort((a, b) => b.createdAt - a.createdAt); }
  function getOrder(id) { id = String(id || '').trim().toUpperCase(); return read('orders', []).find(o => o.id.toUpperCase() === id) || null; }
  /**
   * createOrder({customer:{name,phone,gov,address,notes}, couponCode, gift:{wrap,to,message}})
   * Takes the current cart, decrements stock, increments sold, clears the cart.
   * Returns {ok, order, whatsappUrl, message} or {ok:false, reason}.
   */
  function createOrder(input) {
    const lines = cart.get();
    if (!lines.length) return { ok: false, reason: 'empty' };
    if (lines.some(l => !l.available)) return { ok: false, reason: 'unavailable' };
    const c = input.customer || {};
    if (!String(c.name || '').trim() || !isValidEgPhone(c.phone) || !c.gov || !String(c.address || '').trim()) return { ok: false, reason: 'invalid_customer' };
    const gift = Object.assign({ wrap: false, to: '', message: '' }, input.gift || {});
    const totals = computeTotals({ lines, govId: c.gov, couponCode: input.couponCode, giftWrap: gift.wrap });
    let seq = Number(read('seq', 1100)) + 1;
    write('seq', seq, true);
    const t = now();
    const order = {
      id: 'AR-' + seq, createdAt: t, status: 'new', history: [{ status: 'new', at: t }],
      customer: { name: String(c.name).trim().slice(0, 60), phone: normalizePhone(c.phone), gov: c.gov, address: String(c.address).trim().slice(0, 300), notes: String(c.notes || '').trim().slice(0, 300) },
      lines: lines.map(l => ({
        kind: l.kind, productId: l.productId || null, title: l.title, size: l.size || null, qty: l.qty, unitPrice: l.unitPrice,
        items: l.items ? l.items.map(it => ({ productId: it.productId, size: it.size, title: it.product ? it.product.name : '' })) : undefined,
        meta: l.meta || undefined
      })),
      gift: { wrap: !!gift.wrap, to: String(gift.to || '').slice(0, 60), message: String(gift.message || '').slice(0, 300) },
      coupon: totals.coupon.valid ? totals.coupon.code : null,
      totals: { subtotal: totals.subtotal, discount: totals.discount, shipping: totals.shipping, wrap: totals.wrap, total: totals.total, giftUnlocked: totals.giftUnlocked },
      channel: 'whatsapp'
    };
    // stock + sold
    const products = read('products', []);
    const dec = (pid, size, q) => {
      const p = products.find(x => x.id === pid); if (!p) return;
      const vv = p.variants.find(x => x.size === size); if (vv) vv.stock = Math.max(0, vv.stock - q);
      p.sold = (p.sold || 0) + q;
    };
    order.lines.forEach(l => {
      if (l.kind === 'product') dec(l.productId, l.size, l.qty);
      else (l.items || []).forEach(it => dec(it.productId, it.size, l.qty));
    });
    write('products', products);
    const orders = read('orders', []); orders.unshift(order); write('orders', orders);
    cart.clear();
    const message = orderMessage(order);
    return { ok: true, order: clone(order), message, whatsappUrl: waLink(getSettingsCached().whatsapp, message) };
  }
  function govName(id) { const g = GOVERNORATES.find(x => x.id === id); return g ? g.name : (id || ''); }
  function orderMessage(o) {
    const s = getSettingsCached();
    const L = [];
    L.push('🛍️ *طلب جديد — ' + s.storeName + '*');
    L.push('رقم الطلب: *' + o.id + '*');
    L.push('');
    o.lines.forEach(l => {
      if (l.kind === 'product') L.push('• ' + l.title + ' (' + l.size + ') × ' + l.qty + ' = ' + fmt(l.unitPrice * l.qty));
      else {
        L.push('• ' + l.title + ' × ' + l.qty + ' = ' + fmt(l.unitPrice * l.qty));
        (l.items || []).forEach(it => L.push('   ◦ ' + it.title + ' ' + it.size));
        if (l.meta && l.meta.color) L.push('   ◦ لون العلبة: ' + l.meta.color);
        if (l.meta && l.meta.message) L.push('   ◦ كارت: "' + l.meta.message + '"');
      }
    });
    L.push('');
    L.push('المنتجات: ' + fmt(o.totals.subtotal));
    if (o.totals.discount) L.push('خصم (' + o.coupon + '): -' + fmt(o.totals.discount));
    L.push('الشحن: ' + (o.totals.shipping ? fmt(o.totals.shipping) : 'مجاني 🎉'));
    if (o.totals.wrap) L.push('تغليف هدية: ' + fmt(o.totals.wrap));
    if (o.totals.giftUnlocked) L.push('🎁 هدية: ' + s.gift.label);
    L.push('*الإجمالي: ' + fmt(o.totals.total) + '*');
    L.push('');
    L.push('👤 ' + o.customer.name);
    L.push('📞 ' + o.customer.phone);
    L.push('📍 ' + govName(o.customer.gov) + ' — ' + o.customer.address);
    if (o.customer.notes) L.push('📝 ' + o.customer.notes);
    if (o.gift.wrap) L.push('🎀 تغليف هدية' + (o.gift.to ? ' لـ ' + o.gift.to : '') + (o.gift.message ? ' — "' + o.gift.message + '"' : ''));
    L.push('');
    L.push('الدفع عند الاستلام 💵');
    return L.join('\n');
  }
  function updateOrderStatus(id, status) {
    const orders = read('orders', []);
    const o = orders.find(x => x.id === id); if (!o || o.status === status) return null;
    const prev = o.status;
    // cancelling restocks; un-cancelling takes stock again
    if (status === 'cancelled' || prev === 'cancelled') {
      const products = read('products', []);
      const sign = status === 'cancelled' ? 1 : -1;
      const adj = (pid, size, q) => {
        const p = products.find(x => x.id === pid); if (!p) return;
        const vv = p.variants.find(x => x.size === size); if (vv) vv.stock = Math.max(0, vv.stock + sign * q);
        p.sold = Math.max(0, (p.sold || 0) - sign * q);
      };
      o.lines.forEach(l => { if (l.kind === 'product') adj(l.productId, l.size, l.qty); else (l.items || []).forEach(it => adj(it.productId, it.size, l.qty)); });
      write('products', products);
    }
    o.status = status;
    o.history = (o.history || []).concat([{ status, at: now() }]);
    write('orders', orders);
    return clone(o);
  }
  function deleteOrder(id) { write('orders', read('orders', []).filter(o => o.id !== id)); }
  /** customer-side tracking: order id + phone must match */
  function trackOrder(id, phone) {
    const o = getOrder(toLatinDigits(id));
    if (!o) return null;
    if (normalizePhone(o.customer.phone).slice(-8) !== normalizePhone(phone).slice(-8)) return null;
    return o;
  }

  /* ------------------------------------------------------------------ */
  /* wishlist / recently viewed / waitlist                                */
  /* ------------------------------------------------------------------ */
  const wishlist = {
    get() { return read('wishlist', []); },
    has(id) { return read('wishlist', []).indexOf(id) >= 0; },
    toggle(id) {
      const w = read('wishlist', []); const i = w.indexOf(id);
      if (i >= 0) w.splice(i, 1); else w.unshift(id);
      write('wishlist', w); return i < 0;
    }
  };
  const recent = {
    get() { return read('recent', []); },
    push(id) { const r = read('recent', []).filter(x => x !== id); r.unshift(id); write('recent', r.slice(0, 10)); }
  };
  /** "notify me when back in stock" requests */
  const waitlist = {
    get() { return read('waitlist', []); },
    add(productId, name, phone) {
      if (!isValidEgPhone(phone)) return { ok: false, reason: 'invalid_phone' };
      const w = read('waitlist', []);
      if (w.some(x => x.productId === productId && normalizePhone(x.phone) === normalizePhone(phone))) return { ok: true, duplicate: true };
      w.unshift({ id: uid('w'), productId, name: String(name || '').slice(0, 60), phone: normalizePhone(phone), at: now() });
      write('waitlist', w); return { ok: true };
    },
    remove(id) { write('waitlist', read('waitlist', []).filter(x => x.id !== id)); }
  };

  /* ------------------------------------------------------------------ */
  /* stats (admin dashboard)                                              */
  /* ------------------------------------------------------------------ */
  function stats(days) {
    days = days || 14;
    const orders = getOrders().filter(o => o.status !== 'cancelled');
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const from = start.getTime() - i * DAY, to = from + DAY;
      const day = orders.filter(o => o.createdAt >= from && o.createdAt < to);
      series.push({ date: from, revenue: day.reduce((a, o) => a + o.totals.total, 0), orders: day.length });
    }
    const today = series[series.length - 1];
    const week = series.slice(-7);
    const prevWeek = series.slice(-14, -7);
    const sum = (arr, k) => arr.reduce((a, x) => a + x[k], 0);
    const byStatus = STATUSES.map(s => ({ id: s.id, name: s.name, color: s.color, count: getOrders().filter(o => o.status === s.id).length }));
    const productSales = {};
    orders.forEach(o => o.lines.forEach(l => {
      const ids = l.kind === 'product' ? [l.productId] : (l.items || []).map(it => it.productId);
      ids.forEach(pid => { productSales[pid] = (productSales[pid] || 0) + l.qty; });
    }));
    const products = getProducts({ includeInactive: true });
    const top = Object.keys(productSales).map(pid => ({ product: products.find(p => p.id === pid), qty: productSales[pid] }))
      .filter(x => x.product).sort((a, b) => b.qty - a.qty).slice(0, 5);
    const low = [];
    products.forEach(p => p.variants.forEach(vv => { if (vv.stock <= getSettingsCached().lowStockThreshold) low.push({ product: p, variant: vv }); }));
    const allTotal = orders.reduce((a, o) => a + o.totals.total, 0);
    return {
      series, today,
      weekRevenue: sum(week, 'revenue'), prevWeekRevenue: sum(prevWeek, 'revenue'),
      weekOrders: sum(week, 'orders'), prevWeekOrders: sum(prevWeek, 'orders'),
      avgOrder: orders.length ? allTotal / orders.length : 0,
      newCount: byStatus.find(s => s.id === 'new').count,
      byStatus, top, low
    };
  }
  /** unique customers aggregated from orders */
  function customers() {
    const map = {};
    getOrders().forEach(o => {
      const k = normalizePhone(o.customer.phone);
      const c = map[k] || (map[k] = { phone: k, name: o.customer.name, gov: o.customer.gov, orders: 0, spent: 0, last: 0 });
      c.orders++; if (o.status !== 'cancelled') c.spent += o.totals.total; c.last = Math.max(c.last, o.createdAt);
    });
    return Object.keys(map).map(k => map[k]).sort((a, b) => b.last - a.last);
  }

  /* ------------------------------------------------------------------ */
  /* backup                                                               */
  /* ------------------------------------------------------------------ */
  function exportData() {
    return JSON.stringify({ app: 'arabia-perfumes', version: 1, exportedAt: now(), products: read('products', []), settings: read('settings', {}), orders: read('orders', []), waitlist: read('waitlist', []), seq: read('seq', 1100) }, null, 2);
  }
  function importData(json) {
    const d = typeof json === 'string' ? JSON.parse(json) : json;
    if (!d || d.app !== 'arabia-perfumes' || !Array.isArray(d.products)) throw new Error('الملف ده مش نسخة احتياطية من المتجر');
    write('products', d.products.filter(p => p && p.id && Array.isArray(p.variants)).map(normalizeProduct));
    write('settings', Object.assign(defaultSettings(), d.settings || {}));
    write('orders', (Array.isArray(d.orders) ? d.orders : []).filter(validOrder));
    write('waitlist', Array.isArray(d.waitlist) ? d.waitlist : []); write('seq', Number(d.seq) || 1100, true);
    settingsCache = null;
  }
  function resetDemo() { seed(true); ['products', 'settings', 'orders', 'cart', 'wishlist', 'recent', 'waitlist'].forEach(k => emit(k, { remote: false })); }

  /* ------------------------------------------------------------------ */
  seed(false);

  window.Store = {
    // events
    on, emit,
    // settings
    getSettings, saveSettings, zoneForGov, govName,
    // products
    getProducts, getProduct, saveProduct, deleteProduct, duplicateProduct,
    fullVariants, sampleVariant, stockTotal, inStock, minPrice, defaultVariantIndex, discountPct, isLowStock,
    addReview, deleteReview,
    // cart + totals + orders
    cart, validateCoupon, computeTotals,
    getOrders, getOrder, createOrder, orderMessage, updateOrderStatus, deleteOrder, trackOrder,
    // lists
    wishlist, recent, waitlist,
    // admin
    stats, customers, exportData, importData, resetDemo,
    // utils
    escape, toLatinDigits, normalizePhone, isValidEgPhone, toIntlPhone, waLink, fmt, fmtNum, fmtDate, timeAgo, uid,
    // labels
    CATEGORIES, FAMILIES, SEASONS, OCCASIONS, BADGES, STATUSES, BOTTLE_SHAPES, CAPS, GOVERNORATES,
    storageAvailable: canLS
  };
})();

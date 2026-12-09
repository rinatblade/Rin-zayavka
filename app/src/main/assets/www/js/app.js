/* Rin-zayavka: логика приложения */
(function () {
  'use strict';
  var RZ = window.RZ;
  var AND = window.Android || null;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function uid() { return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* переполнено */ } }
  };

  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2300);
  }

  /* ---------- шрифты ---------- */
  var FONTS = [];
  (function buildFonts() {
    var css = '';
    var list = window.FONT_LIST || [];
    var CYR = 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116';
    var LAT = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
    list.forEach(function (f) {
      var fam = 'RZ-' + f.id;
      css += '@font-face{font-family:"' + fam + '";src:url("fonts/' + f.cyr + '") format("woff2");unicode-range:' + CYR + ';font-display:block}\n';
      if (f.lat) css += '@font-face{font-family:"' + fam + '";src:url("fonts/' + f.lat + '") format("woff2");unicode-range:' + LAT + ';font-display:block}\n';
      FONTS.push({ id: f.id, name: f.name, css: '"' + fam + '", sans-serif', fam: fam, scale: f.scale || 1, web: true });
    });
    if (css) { var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }
    FONTS.push({ id: 'sys-sans', name: 'Системный', css: 'Roboto, "Noto Sans", "Droid Sans", sans-serif', scale: 1 });
    FONTS.push({ id: 'sys-serif', name: 'Системный с засечками', css: '"Noto Serif", "Droid Serif", Georgia, serif', scale: 0.98 });
    FONTS.push({ id: 'sys-mono', name: 'Печатная машинка', css: '"Droid Sans Mono", "Courier New", monospace', scale: 0.92 });
  })();
  function fontById(id) { for (var i = 0; i < FONTS.length; i++) if (FONTS[i].id === id) return FONTS[i]; return FONTS[0]; }
  var fontPromises = {};
  RZ.loadFont = function (f) {
    if (!f.web || !document.fonts || !document.fonts.load) return Promise.resolve();
    if (!fontPromises[f.id]) {
      var t = 'Абвгд Abc 123 №';
      fontPromises[f.id] = Promise.all([
        document.fonts.load('400 40px "' + f.fam + '"', t),
        document.fonts.load('700 40px "' + f.fam + '"', t)
      ]).catch(function () { });
    }
    return fontPromises[f.id];
  };

  /* ---------- состояние ---------- */
  function today() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear();
  }
  function newDoc() { return { id: uid(), title: 'Заявка', to: '', from: '', date: today(), items: [newItem()], note: '' }; }
  function newItem() { return { id: uid(), name: '', qty: '', unit: '', note: '', icon: null, auto: true }; }

  var settings = store.get('rz_settings', {});
  var DEF = { theme: 'graphite', font: FONTS[0].id, sheet: 's-lined', marker: 'num', icons: true, scale: 1 };
  Object.keys(DEF).forEach(function (k) { if (settings[k] === undefined) settings[k] = DEF[k]; });
  if (!fontExists(settings.font)) settings.font = FONTS[0].id;
  function fontExists(id) { return FONTS.some(function (f) { return f.id === id; }); }
  var doc = store.get('rz_doc', null) || newDoc();
  if (!doc.items || !doc.items.length) doc.items = [newItem()];
  var saved = store.get('rz_saved', []);
  var memo = store.get('rz_memo', {});
  var clips = store.get('rz_clips', {});
  RZ.getClips = function () { return clips; };

  var saveTimer = null;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 350);
  }
  function flush() { clearTimeout(saveTimer); store.set('rz_doc', doc); store.set('rz_settings', settings); }
  window.__flush = flush;

  function curSheet() { for (var i = 0; i < RZ.SHEETS.length; i++) if (RZ.SHEETS[i].id === settings.sheet) return RZ.SHEETS[i]; return RZ.SHEETS[0]; }
  function curFont() { return fontById(settings.font); }
  function renderOpt() { return { marker: settings.marker, icons: settings.icons, scale: settings.scale }; }

  /* ---------- темы ---------- */
  function svgURI(svg) { return 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg) + '")'; }
  function noiseSVG(freq, oct, a, rgb) {
    return svgURI("<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='" + freq + "' numOctaves='" + oct + "' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 " + rgb[0] + " 0 0 0 0 " + rgb[1] + " 0 0 0 0 " + rgb[2] + " 0 0 0 " + a + " 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>");
  }
  function texture(name, k) {
    var w = 'rgba(255,255,255,', b = 'rgba(0,0,0,';
    switch (name) {
      case 'noise': return { img: noiseSVG(0.85, 3, 0.55 * k, [1, 1, 1]), size: '200px 200px', op: 0.16 };
      case 'carbon': return { img: 'radial-gradient(' + b + '.5) 15%, transparent 16%), radial-gradient(' + b + '.5) 15%, transparent 16%), radial-gradient(' + w + '.07) 15%, transparent 20%), radial-gradient(' + w + '.07) 15%, transparent 20%)', pos: '0 0, 6px 6px, 0 1px, 6px 7px', size: '12px 12px', op: 1 };
      case 'brushed': return { img: 'repeating-linear-gradient(90deg,' + w + '.04) 0 1px,' + b + '.07) 1px 2px, transparent 2px 4px),' + noiseSVG(0.02 + ' 0.9', 2, 0.35, [1, 1, 1]), size: 'auto, 220px 220px', op: 0.35 };
      case 'asphalt': return { img: noiseSVG(0.6, 2, 0.9, [0.7, 0.7, 0.72]), size: '160px 160px', op: 0.13 };
      case 'waves': return { img: 'repeating-radial-gradient(circle at 0 100%, transparent 0 22px,' + w + '.05) 23px 24px), repeating-radial-gradient(circle at 100% 0, transparent 0 30px,' + w + '.035) 31px 32px)', size: 'auto', op: 1 };
      case 'weave': return { img: 'repeating-linear-gradient(45deg,' + w + '.04) 0 3px, transparent 3px 6px), repeating-linear-gradient(-45deg,' + b + '.22) 0 3px, transparent 3px 6px)', size: 'auto', op: 1 };
      case 'wood': return { img: 'repeating-linear-gradient(90deg,' + b + '.22) 0 2px, transparent 2px 9px,' + w + '.03) 9px 10px, transparent 10px 24px),' + noiseSVG('0.012 0.35', 3, 0.6, [1, 0.9, 0.8]), size: 'auto, 300px 300px', op: 0.4 };
      case 'leather': return { img: 'radial-gradient(' + b + '.35) 1px, transparent 1.6px),' + noiseSVG(0.9, 2, 0.8, [1, 0.85, 0.6]), size: '6px 6px, 120px 120px', op: 0.45 };
      case 'stars': return { img: 'radial-gradient(1px 1px at 20px 30px,#fff, transparent), radial-gradient(1.5px 1.5px at 80px 70px,rgba(255,255,255,.85), transparent), radial-gradient(1px 1px at 130px 20px,rgba(255,255,255,.7), transparent), radial-gradient(1.2px 1.2px at 40px 100px,rgba(255,255,255,.8), transparent), radial-gradient(2px 2px at 150px 110px,rgba(200,210,255,.9), transparent), radial-gradient(1px 1px at 105px 55px,rgba(255,255,255,.6), transparent)', size: '170px 130px', op: 0.55 };
      case 'diag': return { img: 'repeating-linear-gradient(45deg,' + w + '.045) 0 2px, transparent 2px 12px)', size: 'auto', op: 1 };
      case 'marble': return { img: svgURI("<svg xmlns='http://www.w3.org/2000/svg' width='600' height='600'><filter id='m'><feTurbulence type='fractalNoise' baseFrequency='.006 .018' numOctaves='5' seed='4'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 9 -4.4'/></filter><rect width='100%' height='100%' filter='url(#m)'/></svg>"), size: '600px 600px', op: 0.17 };
      case 'dots': return { img: 'radial-gradient(' + w + '.09) 1.2px, transparent 1.7px)', size: '14px 14px', op: 1 };
      case 'hex': return { img: svgURI("<svg xmlns='http://www.w3.org/2000/svg' width='56' height='100'><path d='M28 66L0 50V16L28 0l28 16v34zM28 100L0 84V66m56 0v18L28 100' fill='none' stroke='rgba(255,255,255,0.07)' stroke-width='1.4'/></svg>"), size: '56px 100px', op: 1 };
      case 'grid': return { img: 'linear-gradient(' + w + '.045) 1px, transparent 1px), linear-gradient(90deg,' + w + '.045) 1px, transparent 1px)', size: '24px 24px', op: 1 };
      case 'smoke': return { img: 'radial-gradient(60% 40% at 15% 10%,' + w + '.07), transparent), radial-gradient(50% 40% at 85% 65%,' + w + '.06), transparent), radial-gradient(40% 30% at 30% 95%,' + w + '.05), transparent),' + noiseSVG(0.5, 2, 0.4, [1, 1, 1]), size: 'auto, auto, auto, 200px 200px', op: 0.9 };
      case 'cross': return { img: 'repeating-linear-gradient(0deg,' + w + '.035) 0 1px, transparent 1px 7px), repeating-linear-gradient(90deg,' + w + '.035) 0 1px, transparent 1px 7px)', size: 'auto', op: 1 };
    }
    return { img: 'none', size: 'auto', op: 0 };
  }
  function hexRGB(h) { h = h.replace('#', ''); var n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgba(h, a) { var c = hexRGB(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function themeById(id) { for (var i = 0; i < RZ.THEMES.length; i++) if (RZ.THEMES[i].id === id) return RZ.THEMES[i]; return RZ.THEMES[0]; }

  function applyTheme() {
    var t = themeById(settings.theme), r = document.documentElement.style;
    r.setProperty('--bg', t.bg); r.setProperty('--surf', t.surf); r.setProperty('--line', t.line);
    r.setProperty('--txt', t.txt); r.setProperty('--mut', t.mut); r.setProperty('--acc', t.acc);
    r.setProperty('--bg82', rgba(t.bg, 0.82)); r.setProperty('--surf92', rgba(t.surf, 0.92));
    r.setProperty('--acc22', rgba(t.acc, 0.22)); r.setProperty('--acc28', rgba(t.acc, 0.28)); r.setProperty('--acc30', rgba(t.acc, 0.3));
    r.setProperty('--mut75', rgba(t.mut, 0.75)); r.setProperty('--bgtab', t.bg);
    var tx = texture(t.tex, t.ti);
    var bg = $('#bgtex');
    bg.style.background = t.bg;
    bg.innerHTML = '';
    var layer = el('div'); layer.style.cssText = 'position:absolute;inset:0;';
    layer.style.backgroundImage = tx.img; layer.style.backgroundSize = tx.size; if (tx.pos) layer.style.backgroundPosition = tx.pos;
    layer.style.opacity = tx.op;
    bg.appendChild(layer);
    var glow = el('div'); glow.style.cssText = 'position:absolute;inset:0;background:radial-gradient(120% 60% at 50% 0%,' + rgba(t.acc, 0.10) + ', transparent 60%);';
    bg.appendChild(glow);
    document.body.style.background = t.bg;
    // читаемый цвет текста на кнопке акцента
    var c = hexRGB(t.acc), lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
    r.setProperty('--acc-ink', lum > 0.55 ? '#0b0d10' : '#ffffff');
    if (AND) { try { AND.setBars(t.bg); } catch (e) { } }
  }
  function applyFont() { document.documentElement.style.setProperty('--ui', curFont().css); }

  /* ---------- клипарт: словарь ---------- */
  function norm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').trim(); }
  var INDEX = [];
  RZ.CLIP.forEach(function (row) {
    row[1].split(/\s+/).forEach(function (st) {
      if (!st) return;
      var exact = st.charAt(st.length - 1) === '$';
      var key = norm(exact ? st.slice(0, -1) : st);
      if (key) INDEX.push({ e: row[0], k: key, x: exact });
    });
  });
  /* База эмодзи с русскими названиями (скачивается при сборке, работает без интернета) */
  var EDB = [];
  (window.EMOJI_RU || []).forEach(function (r) {
    var toks = norm(r[1]).split(/[^a-zа-я0-9]+/).filter(function (w) { return w.length >= 3; });
    var first = norm(r[1]).split(/[^a-zа-я0-9]+/).filter(Boolean);
    EDB.push({ e: r[0], t: toks, f: first.slice(0, 2) });
  });
  function stemScore(w, t) {
    if (w === t) return 10 + t.length;
    var n = Math.min(w.length, t.length), p = 0;
    while (p < n && w.charAt(p) === t.charAt(p)) p++;
    if (p >= 4 && p >= n - 2) return p;
    return 0;
  }
  function dbFind(words) {
    var best = null, bs = 0;
    words.forEach(function (w, wi) {
      if (w.length < 3) return;
      EDB.forEach(function (it) {
        var m = 0;
        for (var i = 0; i < it.t.length; i++) { var sc = stemScore(w, it.t[i]); if (sc > m) m = sc; }
        if (!m) return;
        // слова из названия эмодзи важнее тегов
        if (it.f.indexOf(w) >= 0 || (it.f[0] && stemScore(w, it.f[0]) > 0) || (it.f[1] && stemScore(w, it.f[1]) > 0)) m += 3;
        m -= wi * 0.3;
        if (m > bs) { bs = m; best = it.e; }
      });
    });
    return best;
  }
  function searchLocal(q, limit) {
    var words = norm(q).split(/[^a-zа-я0-9]+/).filter(function (w) { return w.length >= 3; });
    var res = [], seen = {};
    EDB.forEach(function (it) {
      var m = 0;
      words.forEach(function (w) { for (var i = 0; i < it.t.length; i++) { var sc = stemScore(w, it.t[i]); if (sc > m) m = sc; } });
      if (m) res.push([m, it.e]);
    });
    res.sort(function (a, b) { return b[0] - a[0]; });
    return res.filter(function (r) { if (seen[r[1]]) return false; seen[r[1]] = 1; return true; }).slice(0, limit || 18).map(function (r) { return r[1]; });
  }
  function findEmoji(name) {
    var n = norm(name);
    if (!n) return null;
    if (memo[n]) return memo[n];
    var words = n.split(/[^a-zа-я0-9]+/).filter(Boolean);
    var best = null, bs = 0;
    words.forEach(function (w, wi) {
      INDEX.forEach(function (it) {
        var ok = it.x ? (w === it.k) : (w.indexOf(it.k) === 0 && (it.k.length >= 3 || w === it.k));
        if (!ok) return;
        var sc = it.k.length + (it.x ? 1 : 0) - wi * 0.2 + (w === it.k ? 0.5 : 0);
        if (sc > bs) { bs = sc; best = it.e; }
      });
    });
    if (!best) best = dbFind(words);
    return best ? { t: 'e', v: best } : null;
  }
  // Если подходящего эмодзи нет — создаём свой: цветная плашка с первой буквой
  function genIcon(name) {
    var n = (name || '').trim(), ch = '';
    var m = n.match(/[A-Za-zА-Яа-яЁё0-9]/); if (m) ch = m[0].toUpperCase();
    var h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
    return { t: 'g', v: ch || '•', h: h % 360 };
  }
  RZ.genIcon = genIcon;
  function smartIcon(name) { return findEmoji(name) || genIcon(name); }

  /* ---------- клипарт из интернета (Iconify + перевод) ---------- */
  function timeoutFetch(url, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, ms || 9000);
      fetch(url).then(function (r) { if (done) return; done = true; clearTimeout(t); resolve(r); }, function (e) { if (done) return; done = true; clearTimeout(t); reject(e); });
    });
  }
  function toEnglish(q) {
    if (!/[а-яё]/i.test(q)) return Promise.resolve(q);
    var url = 'https://api.mymemory.translated.net/get?langpair=ru|en&q=' + encodeURIComponent(q);
    return timeoutFetch(url, 8000).then(function (r) { return r.json(); }).then(function (j) {
      var t = j && j.responseData && j.responseData.translatedText;
      if (t && !/MYMEMORY|INVALID/i.test(t)) return String(t).toLowerCase().replace(/[^a-z0-9 \-]/g, ' ').replace(/\s+/g, ' ').trim() || q;
      return q;
    }).catch(function () { return q; });
  }
  var PREFIXES = 'noto,fluent-emoji-flat,openmoji,twemoji,emojione,fxemoji,flat-color-icons';
  function searchIcons(q, limit) {
    return toEnglish(q).then(function (en) {
      var url = 'https://api.iconify.design/search?limit=' + (limit || 12) + '&prefixes=' + PREFIXES + '&query=' + encodeURIComponent(en);
      return timeoutFetch(url, 9000).then(function (r) { return r.json(); }).then(function (j) { return (j && j.icons) || []; });
    });
  }
  function iconSVGData(name) {
    if (clips[name]) return Promise.resolve(clips[name]);
    var p = name.split(':');
    var url = 'https://api.iconify.design/' + p[0] + '/' + p[1] + '.svg?height=128';
    return timeoutFetch(url, 9000).then(function (r) { return r.text(); }).then(function (t) {
      if (t.indexOf('<svg') < 0) throw new Error('bad svg');
      if (t.indexOf('xmlns') < 0) t = t.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      var data = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(t)));
      clips[name] = data;
      var keys = Object.keys(clips);
      if (keys.length > 160) delete clips[keys[0]];
      store.set('rz_clips', clips);
      return data;
    });
  }
  function onlineIcon(q) {
    if (navigator.onLine === false) return Promise.resolve(null);
    return searchIcons(q, 6).then(function (list) {
      if (!list.length) return null;
      return iconSVGData(list[0]).then(function () { return { t: 'i', k: list[0] }; });
    }).catch(function () { return null; });
  }

  /* ---------- вкладки ---------- */
  var view = 'edit';
  var TITLES = { edit: 'Заявка', sheets: 'Листочки', style: 'Оформление', saved: 'Мои заявки' };
  function go(v) {
    view = v;
    $$('.view').forEach(function (s) { s.classList.toggle('active', s.id === 'v-' + v); });
    $$('#tabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.v === v); });
    $('#vtitle').textContent = TITLES[v];
    $('#fab').classList.toggle('hide', v === 'style' || v === 'saved');
    $('#main').scrollTop = 0;
    if (v === 'sheets') buildSheets();
    if (v === 'style') buildStyle();
    if (v === 'saved') buildSaved();
    if (v === 'edit') { buildSizes(); refreshChip(); }
  }
  $$('#tabs button').forEach(function (b) { b.addEventListener('click', function () { go(b.dataset.v); }); });

  /* ---------- модальные окна ---------- */
  var modals = [];
  function openModal(opts) {
    var root = $('#modal-root');
    var ov = el('div', 'ov' + (opts.center ? ' center' : ''));
    var box = el('div', opts.center ? 'dlg' : 'sheet' + (opts.full ? ' full' : ''));
    if (opts.title && !opts.center) {
      var head = el('div', 'sh-head');
      head.appendChild(el('h3', null, opts.title));
      var x = el('button', 'icon-btn', '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>');
      x.addEventListener('click', function () { m.close(); });
      head.appendChild(x);
      box.appendChild(head);
    }
    ov.appendChild(box);
    ov.addEventListener('click', function (e) { if (e.target === ov) m.close(); });
    root.appendChild(ov);
    var m = { ov: ov, box: box, close: function () { if (!ov.parentNode) return; ov.parentNode.removeChild(ov); modals = modals.filter(function (z) { return z !== m; }); if (opts.onClose) opts.onClose(); } };
    modals.push(m);
    return m;
  }
  function confirmDlg(title, text, okLabel, onOk, danger) {
    var m = openModal({ center: true });
    m.box.innerHTML = '<h3></h3><div class="msg"></div><div class="acts"><button class="btn cancel">Отмена</button><button class="btn ok"></button></div>';
    $('h3', m.box).textContent = title; $('.msg', m.box).textContent = text;
    var ok = $('.ok', m.box); ok.textContent = okLabel; ok.classList.add(danger ? 'danger' : 'acc');
    $('.cancel', m.box).addEventListener('click', function () { m.close(); });
    ok.addEventListener('click', function () { m.close(); onOk(); });
  }
  window.__back = function () {
    if (modals.length) { modals[modals.length - 1].close(); return true; }
    if (view !== 'edit') { go('edit'); return true; }
    return false;
  };

  /* ---------- редактор ---------- */
  var fTitle = $('#fTitle'), fTo = $('#fTo'), fFrom = $('#fFrom'), fDate = $('#fDate'), fNote = $('#fNote');
  function fillHeader() {
    fTitle.value = doc.title || ''; fTo.value = doc.to || ''; fFrom.value = doc.from || ''; fDate.value = doc.date || ''; fNote.value = doc.note || '';
  }
  [[fTitle, 'title'], [fTo, 'to'], [fFrom, 'from'], [fDate, 'date'], [fNote, 'note']].forEach(function (p) {
    p[0].addEventListener('input', function () { doc[p[1]] = p[0].value; persist(); scheduleChip(); });
  });

  var itemsBox = $('#items');
  function iconHTML(ic) {
    if (!ic) return '＋';
    if (ic.t === 'e') return ic.v;
    if (ic.t === 'g') return '<span class="gi" style="background:linear-gradient(135deg,hsl(' + ic.h + ',70%,58%),hsl(' + ((ic.h + 40) % 360) + ',70%,40%))">' + ic.v + '</span>';
    if (ic.t === 'i' && clips[ic.k]) return '<img alt="" src="' + clips[ic.k] + '">';
    return '＋';
  }
  function setClipBtn(btn, ic) {
    btn.innerHTML = iconHTML(ic);
    btn.classList.toggle('has', !!ic && !(ic.t === 'i' && !clips[ic.k]));
  }
  var ICON_UP = '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
  var ICON_DOWN = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
  var ICON_DEL = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/></svg>';

  function buildItems(focusId) {
    itemsBox.innerHTML = '';
    doc.items.forEach(function (it) {
      var row = el('div', 'item'); row.dataset.id = it.id;
      var clip = el('button', 'clip'); clip.dataset.act = 'icon'; setClipBtn(clip, it.icon);
      var main = el('div', 'item-main');
      var name = el('input', 'i-name'); name.placeholder = 'Товар или пункт'; name.value = it.name || ''; name.autocomplete = 'off'; name.setAttribute('enterkeyhint', 'next');
      var sub = el('div', 'i-sub');
      var qty = el('input', 'i-qty'); qty.placeholder = 'Кол-во'; qty.value = it.qty || ''; qty.setAttribute('inputmode', 'decimal'); qty.autocomplete = 'off';
      var unit = el('select', 'i-unit');
      var o0 = el('option'); o0.value = ''; o0.textContent = '—'; unit.appendChild(o0);
      RZ.UNITS.forEach(function (u) { var o = el('option'); o.value = u; o.textContent = u; unit.appendChild(o); });
      if (it.unit && RZ.UNITS.indexOf(it.unit) < 0) { var ox = el('option'); ox.value = it.unit; ox.textContent = it.unit; unit.appendChild(ox); }
      unit.value = it.unit || '';
      var note = el('input', 'i-note'); note.placeholder = 'Прим.'; note.value = it.note || ''; note.autocomplete = 'off';
      sub.appendChild(qty); sub.appendChild(unit); sub.appendChild(note);
      main.appendChild(name); main.appendChild(sub);
      var btns = el('div', 'item-btns');
      [['up', ICON_UP], ['down', ICON_DOWN], ['del', ICON_DEL]].forEach(function (p) {
        var b = el('button', null, p[1]); b.dataset.act = p[0]; b.setAttribute('aria-label', p[0]); btns.appendChild(b);
      });
      row.appendChild(clip); row.appendChild(main); row.appendChild(btns);
      itemsBox.appendChild(row);
      if (focusId === it.id) setTimeout(function () { name.focus(); row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60);
    });
    $('#cnt').textContent = doc.items.filter(function (i) { return (i.name || '').trim(); }).length || '';
  }
  function itemById(id) { for (var i = 0; i < doc.items.length; i++) if (doc.items[i].id === id) return doc.items[i]; return null; }

  var autoTimers = {};
  function autoIcon(it, row) {
    clearTimeout(autoTimers[it.id]);
    if (it.auto === false) return;
    var name = (it.name || '').trim();
    if (name.length < 1) { if (it.icon && it.auto) { it.icon = null; setClipBtn($('.clip', row), null); } return; }
    autoTimers[it.id] = setTimeout(function () {
      var ic = smartIcon(name);
      it.icon = ic; var r0 = $('.item[data-id="' + it.id + '"]'); if (r0) setClipBtn($('.clip', r0), ic); persist(); scheduleChip();
    }, 400);
  }

  itemsBox.addEventListener('input', function (e) {
    var row = e.target.closest('.item'); if (!row) return;
    var it = itemById(row.dataset.id); if (!it) return;
    var c = e.target.classList;
    if (c.contains('i-name')) { it.name = e.target.value; autoIcon(it, row); $('#cnt').textContent = doc.items.filter(function (i) { return (i.name || '').trim(); }).length || ''; }
    else if (c.contains('i-qty')) it.qty = e.target.value;
    else if (c.contains('i-note')) it.note = e.target.value;
    persist(); scheduleChip();
  });
  itemsBox.addEventListener('change', function (e) {
    if (!e.target.classList.contains('i-unit')) return;
    var row = e.target.closest('.item'); var it = itemById(row.dataset.id);
    if (it) { it.unit = e.target.value; persist(); scheduleChip(); }
  });
  itemsBox.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.classList.contains('i-name')) { e.preventDefault(); addItem(); }
  });
  itemsBox.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var row = b.closest('.item'); var it = itemById(row.dataset.id); if (!it) return;
    var idx = doc.items.indexOf(it);
    var act = b.dataset.act;
    if (act === 'del') {
      doc.items.splice(idx, 1); if (!doc.items.length) doc.items.push(newItem());
      buildItems(); persist(); scheduleChip();
    } else if (act === 'up' && idx > 0) {
      doc.items.splice(idx - 1, 0, doc.items.splice(idx, 1)[0]); buildItems(); persist(); scheduleChip();
    } else if (act === 'down' && idx < doc.items.length - 1) {
      doc.items.splice(idx + 1, 0, doc.items.splice(idx, 1)[0]); buildItems(); persist(); scheduleChip();
    } else if (act === 'icon') {
      openPicker(it, row);
    }
  });
  function addItem(data) {
    var it = newItem();
    if (data) { for (var k in data) it[k] = data[k]; }
    // убираем единственную пустую строку, если добавляем пачкой
    doc.items.push(it);
    buildItems(it.id); persist(); scheduleChip();
    return it;
  }
  $('#btnAdd').addEventListener('click', function () { addItem(); });

  /* ---------- вставка списка ---------- */
  var UNIT_MAP = { 'шт': 'шт', 'штук': 'шт', 'штуки': 'шт', 'штука': 'шт', 'кг': 'кг', 'г': 'г', 'гр': 'г', 'грамм': 'г', 'л': 'л', 'литр': 'л', 'литра': 'л', 'литров': 'л', 'мл': 'мл', 'уп': 'уп', 'упаковка': 'уп', 'упаковки': 'уп', 'пач': 'пач', 'пачка': 'пач', 'пачки': 'пач', 'бут': 'бут', 'бутылка': 'бут', 'бутылки': 'бут', 'банка': 'банка', 'банки': 'банка', 'банок': 'банка', 'м': 'м', 'рул': 'рул', 'рулон': 'рул', 'рулона': 'рул', 'кор': 'кор', 'коробка': 'кор', 'коробки': 'кор', 'пара': 'пара', 'пары': 'пара', 'пар': 'пара', 'компл': 'компл', 'комплект': 'компл' };
  var UNIT_RE = '(штук[аи]?|шт|кг|гр|грамм|г|литров|литра|литр|л|мл|упаковк[аи]|уп|пачк[аи]|пач|бутылк[аи]|бут|банк[аи]|банок|м|рулона|рулон|рул|коробк[аи]|кор|пары|пара|пар|комплект|компл)';
  function parseLine(line) {
    var s = line.replace(/^\s*(?:[-–—•*·▪️✅☑️✔️]+\s*|\d+\s*[.)]\s+)/u, '').trim();
    if (!s) return null;
    var m, name = s, qty = '', unit = '';
    if ((m = s.match(new RegExp('^(.*\\S)[\\s,:–—-]+(\\d+(?:[.,]\\d+)?)\\s*' + UNIT_RE + '?\\.?\\s*$', 'i')))) {
      name = m[1]; qty = m[2].replace(',', '.'); unit = m[3] ? (UNIT_MAP[m[3].toLowerCase()] || '') : '';
    } else if ((m = s.match(/^(.*\S)\s*[x×хХ*]\s*(\d+(?:[.,]\d+)?)\s*$/))) {
      name = m[1]; qty = m[2].replace(',', '.');
    } else if ((m = s.match(new RegExp('^(\\d+(?:[.,]\\d+)?)\\s*' + UNIT_RE + '?\\s+(\\S.*)$', 'i')))) {
      qty = m[1].replace(',', '.'); unit = m[2] ? (UNIT_MAP[m[2].toLowerCase()] || '') : ''; name = m[3];
    }
    name = name.replace(/[\s,:;–—-]+$/, '').trim();
    if (!name) return null;
    return { name: name, qty: qty, unit: unit };
  }
  $('#btnPaste').addEventListener('click', function () {
    var m = openModal({ title: 'Вставить списком' });
    var body = el('div', 'sh-body');
    body.innerHTML = '<div class="hint">Каждый пункт с новой строки. Можно с количеством: «молоко 2 л», «хлеб 3», «картошка х5».</div><textarea id="pasteArea" rows="9" placeholder="Хлеб 2 шт\nМолоко 3 л\nСыр 500 г\nЧай"></textarea>';
    m.box.appendChild(body);
    var foot = el('div', 'sh-foot');
    var ok = el('button', 'btn big acc', 'Добавить в список');
    foot.appendChild(ok); m.box.appendChild(foot);
    setTimeout(function () { $('#pasteArea', body).focus(); }, 80);
    ok.addEventListener('click', function () {
      var lines = $('#pasteArea', body).value.split(/\n/);
      var added = 0;
      // пустая единственная строка заменяется
      if (doc.items.length === 1 && !(doc.items[0].name || '').trim()) doc.items = [];
      lines.forEach(function (ln) {
        var p = parseLine(ln); if (!p) return;
        var it = newItem(); it.name = p.name; it.qty = p.qty; it.unit = p.unit;
        it.icon = smartIcon(p.name);
        doc.items.push(it); added++;
      });
      if (!doc.items.length) doc.items.push(newItem());
      m.close();
      buildItems(); persist(); scheduleChip();
      if (added) {
        toast('Добавлено пунктов: ' + added);
      }
    });
  });

  /* ---------- голосовой ввод ---------- */
  var NUMW = { 'ноль': 0, 'один': 1, 'одна': 1, 'одну': 1, 'одно': 1, 'два': 2, 'две': 2, 'три': 3, 'четыре': 4, 'пять': 5, 'шесть': 6, 'семь': 7, 'восемь': 8, 'девять': 9, 'десять': 10, 'одиннадцать': 11, 'двенадцать': 12, 'пятнадцать': 15, 'двадцать': 20, 'тридцать': 30, 'сорок': 40, 'пятьдесят': 50, 'сто': 100, 'двести': 200, 'триста': 300, 'пятьсот': 500, 'полтора': 1.5, 'полторы': 1.5 };
  function voiceNormalize(t) {
    t = ' ' + String(t || '').toLowerCase().replace(/ё/g, 'е') + ' ';
    t = t.replace(/(\d)\s*,\s*(\d)/g, '$1.$2');
    t = t.replace(/(?<=\s)(килограммов|килограмма|килограмм|кило|килограммы)(?=[\s,;.]|$)/g, 'кг').replace(/(?<=\s)(граммов|грамма|граммы|грамм)(?=[\s,;.]|$)/g, 'г').replace(/(?<=\s)(миллилитров|миллилитра)(?=[\s,;.]|$)/g, 'мл');
    // «два с половиной» -> 2.5
    t = t.replace(/(?<=\s)([а-я]+)\s+с половиной(?=[\s,;.]|$)/g, function (m, w) { return NUMW[w] != null ? (NUMW[w] + 0.5) : m; });
    t = t.replace(/(?<=\s)полкило(?=[\s,;.]|$)/g, '0.5 кг').replace(/(?<=\s)пол ?литра(?=[\s,;.]|$)/g, '0.5 л');
    // числа словами -> цифры (двадцать пять -> 25, сто пятьдесят -> 150)
    t = t.replace(/([,;])/g, ' $1 ');
    var words = t.split(/\s+/), out = [], i = 0;
    while (i < words.length) {
      var w = words[i];
      if (NUMW[w] != null) {
        var sum = NUMW[w]; var j = i + 1;
        while (j < words.length && NUMW[words[j]] != null && NUMW[words[j]] < sum && sum % 10 === 0 && NUMW[words[j]] < 10 && sum >= 20 && sum < 100) { sum += NUMW[words[j]]; j++; }
        while (j < words.length && NUMW[words[j]] != null && sum >= 100 && sum % 100 === 0 && NUMW[words[j]] < 100 && NUMW[words[j]] >= 1 && words[j] !== 'сто') { sum += NUMW[words[j]]; j++; }
        out.push(String(sum)); i = j;
      } else { out.push(w); i++; }
    }
    return out.join(' ').replace(/\s+([,;])/g, '$1').replace(/\s+/g, ' ').trim();
  }
  function voiceItems(text) {
    var t = voiceNormalize(text);
    var parts = t.split(/\s*(?:,|;|\n|\.\s| и затем | затем | потом | еще | дальше | следующий | запятая | новая строка )\s*/);
    // «и» между товарами: делим, только если после него идёт слово (не число)
    var res = [];
    parts.forEach(function (ph) {
      ph.split(/\s+и\s+(?=[а-я])/).forEach(function (x) {
        x = x.replace(/^(и|добавь|добавить|запиши|записать|надо|нужно|еще)\s+/, '').trim();
        var p = parseLine(x); if (p) res.push(p);
      });
    });
    return res.map(function (p) { p.name = p.name.charAt(0).toUpperCase() + p.name.slice(1); return p; });
  }
  var voiceCb = null;
  window.__voice = function (type, text) { if (voiceCb) voiceCb(type, text); };

  $('#btnVoice').addEventListener('click', function () {
    var m = openModal({ title: 'Голосовой ввод', onClose: function () { stopVoice(); voiceCb = null; } });
    var body = el('div', 'sh-body');
    body.innerHTML = '<div class="vbox"><button class="mic" id="micBtn" aria-label="Микрофон">🎤</button><div class="vstat" id="vStat">Нажмите на микрофон и диктуйте: «хлеб две штуки, молоко три литра»</div><textarea id="vText" class="vtext" rows="3" placeholder="Здесь появится ваша речь. Текст можно поправить."></textarea><div class="vprev" id="vPrev"></div></div>';
    m.box.appendChild(body);
    var foot = el('div', 'sh-foot'); var ok = el('button', 'btn big acc', 'Добавить в список'); foot.appendChild(ok); m.box.appendChild(foot);
    var mic = $('#micBtn', body), stat = $('#vStat', body), ta = $('#vText', body), prev = $('#vPrev', body);
    var base = '', listening = false, web = null;

    function refresh() {
      var list = voiceItems(ta.value); prev.innerHTML = '';
      list.forEach(function (p) {
        var d = el('div'); var f = findEmoji(p.name);
        d.innerHTML = '<span class="e">' + (f ? f.v : (p.name.charAt(0) || '•')) + '</span><b></b><em></em>';
        $('b', d).textContent = p.name; $('em', d).textContent = RZ.qtyText(p);
        prev.appendChild(d);
      });
      return list;
    }
    ta.addEventListener('input', refresh);
    function setRec(v) { listening = v; mic.classList.toggle('rec', v); }
    voiceCb = function (type, text) {
      if (type === 'ready') { stat.textContent = 'Слушаю… говорите'; setRec(true); }
      else if (type === 'partial') { ta.value = (base ? base + ', ' : '') + text; refresh(); }
      else if (type === 'final') { if (text) { ta.value = (base ? base + ', ' : '') + text; base = ta.value; } setRec(false); stat.textContent = 'Готово. Нажмите на микрофон, чтобы продолжить'; refresh(); }
      else if (type === 'end') { stat.textContent = 'Обрабатываю…'; }
      else if (type === 'error') {
        setRec(false);
        var msg = { denied: 'Нет доступа к микрофону. Разрешите его в настройках приложения', unavailable: 'На телефоне нет службы распознавания речи (нужен Google или Яндекс)', '7': 'Не расслышал. Попробуйте ещё раз', '6': 'Ничего не слышно. Нажмите на микрофон и говорите', '2': 'Нет интернета для распознавания', '3': 'Ошибка записи звука', '8': 'Распознавание занято, повторите' }[text] || 'Ошибка распознавания (' + text + ')';
        stat.textContent = msg;
      }
    };
    function startVoice() {
      base = ta.value.trim();
      if (AND && AND.voiceStart) { stat.textContent = 'Подключаюсь к микрофону…'; AND.voiceStart(); return; }
      var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { stat.textContent = 'Голосовой ввод работает в приложении на телефоне'; return; }
      web = new SR(); web.lang = 'ru-RU'; web.interimResults = true;
      web.onstart = function () { voiceCb('ready', ''); };
      web.onresult = function (e) { var t = ''; var fin = false; for (var i = e.resultIndex; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) fin = true; } voiceCb(fin ? 'final' : 'partial', t); };
      web.onerror = function (e) { voiceCb('error', e.error); };
      web.onend = function () { if (listening) voiceCb('final', ''); };
      web.start();
    }
    function stopVoice() { try { if (AND && AND.voiceStop) AND.voiceStop(); if (web) web.stop(); } catch (e) { } setRec(false); }
    mic.addEventListener('click', function () { if (listening) { stopVoice(); stat.textContent = 'Остановлено'; } else startVoice(); });
    setTimeout(startVoice, 250);   // сразу начинаем слушать

    ok.addEventListener('click', function () {
      stopVoice();
      var list = refresh();
      if (!list.length) { toast('Ничего не распознано'); return; }
      if (doc.items.length === 1 && !(doc.items[0].name || '').trim()) doc.items = [];
      list.forEach(function (p) {
        var it = newItem(); it.name = p.name; it.qty = p.qty; it.unit = p.unit;
        it.icon = smartIcon(p.name);
        doc.items.push(it);
      });
      m.close(); buildItems(); persist(); scheduleChip(); toast('Добавлено пунктов: ' + list.length);
    });
  });

  /* ---------- выбор клипарта ---------- */
  function splitEmoji(str) {
    if (window.Intl && Intl.Segmenter) {
      var seg = new Intl.Segmenter('en', { granularity: 'grapheme' }), out = [];
      var it = seg.segment(str)[Symbol.iterator](), n;
      while (!(n = it.next()).done) out.push(n.value.segment);
      return out;
    }
    return str.match(/(?:\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)/gu) || [];
  }
  function chooseIcon(it, row, ic) {
    it.icon = ic; it.auto = false;
    if (ic && (it.name || '').trim()) { memo[norm(it.name)] = ic; store.set('rz_memo', memo); }
    setClipBtn($('.clip', row), ic); persist(); scheduleChip();
  }
  function openPicker(it, row) {
    var m = openModal({ title: 'Картинка к пункту' });
    var body = el('div', 'sh-body');
    m.box.appendChild(body);
    var q = el('div', 'srow');
    var inp = el('input'); inp.placeholder = 'Найти в интернете…'; inp.value = (it.name || '').trim();
    var go1 = el('button', 'btn sm acc', 'Найти');
    q.appendChild(inp); q.appendChild(go1); body.appendChild(q);
    var res = el('div'); body.appendChild(res);
    var tabs = el('div', 'tabsm'); body.appendChild(tabs);
    var grid = el('div', 'pickgrid'); body.appendChild(grid);
    var none = el('button', 'btn sm', 'Без картинки'); none.style.marginTop = '12px';
    body.appendChild(none);
    none.addEventListener('click', function () { chooseIcon(it, row, null); it.auto = false; m.close(); });

    function showCat(i) {
      $$('button', tabs).forEach(function (b, k) { b.classList.toggle('on', k === i); });
      grid.innerHTML = '';
      splitEmoji(RZ.PICKER[i].list).forEach(function (e) {
        var b = el('button', null, e);
        b.addEventListener('click', function () { chooseIcon(it, row, { t: 'e', v: e }); m.close(); });
        grid.appendChild(b);
      });
    }
    RZ.PICKER.forEach(function (c, i) {
      var b = el('button', null, c.name); b.addEventListener('click', function () { showCat(i); }); tabs.appendChild(b);
    });
    showCat(0);

    function search() {
      var text = inp.value.trim(); if (!text) return;
      res.innerHTML = '<div class="loading">Ищу «' + text.replace(/</g, '&lt;') + '»…</div>';
      var emo = findEmoji(text);
      var loc = searchLocal(text, 18);
      searchIcons(text, 12).then(function (list) {
        res.innerHTML = '';
        var g = el('div', 'pickgrid'); g.style.marginBottom = '10px';
        var shown = {};
        (emo ? [emo.v] : []).concat(loc).forEach(function (ev) { if (shown[ev]) return; shown[ev] = 1; var eb = el('button', null, ev); eb.addEventListener('click', function () { chooseIcon(it, row, { t: 'e', v: ev }); m.close(); }); g.appendChild(eb); });
        if (!list.length && !emo && !loc.length) { res.innerHTML = '<div class="hint">Ничего не нашлось. Выберите из набора ниже.</div>'; return; }
        list.forEach(function (name) {
          var b = el('button'); b.innerHTML = '<span style="opacity:.4;font-size:12px">…</span>'; g.appendChild(b);
          iconSVGData(name).then(function (data) {
            b.innerHTML = '<img alt="" src="' + data + '">';
            b.addEventListener('click', function () { chooseIcon(it, row, { t: 'i', k: name }); m.close(); });
          }, function () { b.style.display = 'none'; });
        });
        res.appendChild(g);
      }).catch(function () {
        res.innerHTML = '<div class="hint">Нет связи с интернетом. Выберите картинку из набора ниже.</div>';
      });
    }
    go1.addEventListener('click', search);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') search(); });
    if (inp.value && !findEmoji(inp.value)) search();
  }

  /* ---------- миниатюра выбранного листочка ---------- */
  var chipTimer = null;
  function scheduleChip() { clearTimeout(chipTimer); chipTimer = setTimeout(refreshChip, 500); }
  function sampleDoc() {
    var has = doc.items.some(function (i) { return (i.name || '').trim(); });
    if (has) return doc;
    return {
      title: doc.title || 'Заявка', to: doc.to || 'Алексею', from: doc.from || '', date: doc.date || today(), note: doc.note || 'Срочно, до пятницы',
      items: [
        { name: 'Хлеб', qty: '2', unit: 'шт', icon: { t: 'e', v: '🍞' } },
        { name: 'Молоко', qty: '3', unit: 'л', icon: { t: 'e', v: '🥛' } },
        { name: 'Яблоки', qty: '1.5', unit: 'кг', icon: { t: 'e', v: '🍎' } },
        { name: 'Сыр', qty: '500', unit: 'г', icon: { t: 'e', v: '🧀' } },
        { name: 'Чай', qty: '2', unit: 'уп', icon: { t: 'e', v: '🍵' } },
        { name: 'Мыло', qty: '4', unit: 'шт', icon: { t: 'e', v: '🧼' } }
      ]
    };
  }
  function refreshChip() {
    if (view !== 'edit') return;
    var st = curSheet();
    $('#chipName').textContent = st.name + ' · ' + st.group;
    RZ.renderPages(sampleDoc(), st, curFont(), renderOpt(), 168, true).then(function (r) {
      var c = $('#chipThumb'), src = r.canvases[0];
      var ctx = c.getContext('2d');
      c.width = 56; c.height = 72;
      ctx.drawImage(src, 0, 0, src.width, src.width * 72 / 56, 0, 0, 56, 72);
    });
  }
  $('#sheetChip').addEventListener('click', function () { go('sheets'); });

  /* ---------- размер текста прямо в редакторе ---------- */
  var SIZES = [[0.85, 'Мелкий', 13], [1, 'Средний', 17], [1.15, 'Крупный', 21], [1.3, 'Огромный', 25]];
  function buildSizes() {
    var seg = $('#sizeSeg'); seg.innerHTML = '';
    var near = 0, bd = 9;
    SIZES.forEach(function (z, i) { var d = Math.abs(z[0] - settings.scale); if (d < bd) { bd = d; near = i; } });
    SIZES.forEach(function (z, i) {
      var b = el('button', i === near && bd < 0.04 ? 'on' : '', 'А'); b.style.fontSize = z[2] + 'px'; b.setAttribute('aria-label', z[1]);
      b.addEventListener('click', function () { settings.scale = z[0]; flush(); buildSizes(); refreshChip(); toast('Размер текста: ' + z[1].toLowerCase()); });
      seg.appendChild(b);
    });
  }

  /* ---------- листочки ---------- */
  var sheetFilter = 'Все';
  var GROUPS = ['Все', 'Строгие', 'Пастельные', 'Весёлые', 'С рамками'];
  var thumbToken = 0;
  function buildSheets() {
    var box = $('#v-sheets'); box.innerHTML = '';
    var chips = el('div', 'chips');
    GROUPS.forEach(function (g) {
      var b = el('button', g === sheetFilter ? 'on' : '', g); b.addEventListener('click', function () { sheetFilter = g; buildSheets(); }); chips.appendChild(b);
    });
    box.appendChild(chips);
    var grid = el('div', 'grid'); box.appendChild(grid);
    var token = ++thumbToken;
    var d = sampleDoc();
    var list = RZ.SHEETS.filter(function (s) { return sheetFilter === 'Все' || s.group === sheetFilter; });
    var queue = [];
    list.forEach(function (st) {
      var card = el('button', 'sh' + (st.id === settings.sheet ? ' sel' : ''));
      var th = el('div', 'th'); var nm = el('div', 'nm');
      nm.innerHTML = '<span></span>' + (st.id === settings.sheet ? '<i>✓</i>' : '');
      $('span', nm).textContent = st.name;
      card.appendChild(th); card.appendChild(nm);
      card.addEventListener('click', function () {
        settings.sheet = st.id; flush(); toast('Листочек: ' + st.name); go('edit');
      });
      grid.appendChild(card);
      queue.push({ st: st, th: th });
    });
    (function next() {
      if (token !== thumbToken || view !== 'sheets') return;
      var q = queue.shift(); if (!q) return;
      RZ.renderPages(d, q.st, curFont(), renderOpt(), 360, true).then(function (r) {
        if (token !== thumbToken) return;
        q.th.appendChild(r.canvases[0]);
        setTimeout(next, 0);
      });
    })();
    var sel = $('.sh.sel', box);
    if (sel) setTimeout(function () { sel.scrollIntoView({ block: 'center' }); }, 50);
  }

  /* ---------- оформление ---------- */
  function buildStyle() {
    var box = $('#v-style'); box.innerHTML = '';
    // темы
    box.appendChild(el('div', 'sec-title', '<span>Тема приложения</span><em>' + RZ.THEMES.length + '</em>'));
    var tg = el('div', 'themes');
    RZ.THEMES.forEach(function (t) {
      var c = el('button', 'th-card' + (t.id === settings.theme ? ' sel' : ''));
      c.style.background = t.bg;
      var tx = el('div', 'tx'); var tt = texture(t.tex, t.ti);
      tx.style.backgroundImage = tt.img; tx.style.backgroundSize = tt.size; if (tt.pos) tx.style.backgroundPosition = tt.pos; tx.style.opacity = tt.op;
      c.appendChild(tx);
      var glow = el('div', 'tx'); glow.style.background = 'linear-gradient(135deg,' + rgba(t.acc, 0.18) + ', transparent 55%)'; c.appendChild(glow);
      var lb = el('div', 'lb'); lb.style.color = t.txt;
      lb.innerHTML = '<span class="sw" style="background:' + t.acc + '"></span><span></span>';
      lb.lastChild.textContent = t.name; c.appendChild(lb);
      if (t.id === settings.theme) c.appendChild(el('span', 'ck', '✓'));
      c.addEventListener('click', function () { settings.theme = t.id; flush(); applyTheme(); buildStyle(); });
      tg.appendChild(c);
    });
    box.appendChild(tg);

    // шрифты
    box.appendChild(el('div', 'sec-title', '<span>Шрифт</span><em>' + FONTS.length + '</em>'));
    var fl = el('div', 'fontlist');
    FONTS.forEach(function (f) {
      var b = el('button', 'fo' + (f.id === settings.font ? ' sel' : ''));
      var s = el('span', 'smp'); s.style.fontFamily = f.css; s.textContent = 'Заявка: хлеб, молоко 123';
      var n = el('small'); n.textContent = f.name;
      b.appendChild(s); b.appendChild(n);
      b.addEventListener('click', function () {
        settings.font = f.id; flush();
        RZ.loadFont(f).then(function () { applyFont(); buildStyle(); toast('Шрифт: ' + f.name); });
      });
      fl.appendChild(b);
    });
    box.appendChild(fl);

    // вид списка
    box.appendChild(el('div', 'sec-title', '<span>Вид списка</span>'));
    var card = el('div', 'card');
    // маркер
    var o1 = el('div', 'opt'); o1.innerHTML = '<div class="t"><b>Отметка пункта</b><small>Нумерация, галочки, точки</small></div>';
    var seg = el('div', 'seg');
    [['num', '1.'], ['box', '☐'], ['dot', '•'], ['none', '—']].forEach(function (p) {
      var b = el('button', settings.marker === p[0] ? 'on' : '', p[1]);
      b.addEventListener('click', function () { settings.marker = p[0]; flush(); buildStyle(); });
      seg.appendChild(b);
    });
    o1.appendChild(seg); card.appendChild(o1);
    // картинки
    card.appendChild(toggleRow('Картинки товаров', 'Маленький клипарт рядом с пунктом', 'icons'));
    // текст вместе с картинкой
    // размер
    var o4 = el('div', 'opt'); o4.style.flexDirection = 'column'; o4.style.alignItems = 'stretch';
    o4.innerHTML = '<div class="t"><b>Размер текста: <span id="scv">' + Math.round(settings.scale * 100) + '%</span></b></div>';
    var rg = el('input'); rg.type = 'range'; rg.min = '80'; rg.max = '140'; rg.step = '5'; rg.value = Math.round(settings.scale * 100);
    rg.addEventListener('input', function () { settings.scale = rg.value / 100; $('#scv').textContent = rg.value + '%'; flush(); });
    o4.appendChild(rg); card.appendChild(o4);
    box.appendChild(card);
  }
  function toggleRow(title, sub, key) {
    var o = el('div', 'opt');
    o.innerHTML = '<div class="t"><b></b><small></small></div>';
    $('b', o).textContent = title; $('small', o).textContent = sub;
    var t = el('button', 'sw-toggle' + (settings[key] ? ' on' : '')); t.setAttribute('aria-label', title);
    t.addEventListener('click', function () { settings[key] = !settings[key]; t.classList.toggle('on', settings[key]); flush(); });
    o.appendChild(t); return o;
  }

  /* ---------- сохранённые ---------- */
  function docCount(d) { return (d.items || []).filter(function (i) { return (i.name || '').trim(); }).length; }
  function hasContent(d) { return docCount(d) > 0 || (d.to || '').trim() || (d.note || '').trim(); }
  function saveCurrent(silent) {
    if (!hasContent(doc)) { if (!silent) toast('Заявка пустая'); return false; }
    var copy = JSON.parse(JSON.stringify(doc)); copy.saved = Date.now();
    var found = false;
    saved = saved.map(function (s) { if (s.id === copy.id) { found = true; return copy; } return s; });
    if (!found) saved.unshift(copy);
    store.set('rz_saved', saved);
    if (!silent) toast('Сохранено в «Мои заявки»');
    return true;
  }
  $('#btnSave').addEventListener('click', function () { flush(); saveCurrent(false); });
  $('#btnNew').addEventListener('click', function () {
    if (!hasContent(doc)) { toast('Это уже новая заявка'); return; }
    confirmDlg('Новая заявка', 'Текущая заявка сохранится в «Мои заявки».', 'Создать', function () {
      saveCurrent(true); doc = newDoc(); fillHeader(); buildItems(); flush(); go('edit'); toast('Новая заявка');
    });
  });
  function buildSaved() {
    var box = $('#v-saved'); box.innerHTML = '';
    if (!saved.length) {
      box.innerHTML = '<div class="empty"><b>Пока пусто</b>Нажмите значок дискеты вверху, чтобы сохранить текущую заявку. Здесь она появится под своим заголовком и датой.</div>';
      return;
    }
    saved.forEach(function (s) {
      var c = el('div', 'saved');
      c.innerHTML = '<div class="ic">📝</div><div class="inf"><b></b><small></small></div>';
      $('b', c).textContent = s.title || 'Заявка';
      $('small', c).textContent = (s.date || '') + ' · пунктов: ' + docCount(s) + (s.to ? ' · ' + s.to : '');
      var open = el('button', 'btn sm acc', 'Открыть');
      var cp = el('button', 'btn sm', '⧉');
      var del = el('button', 'btn sm danger', '✕');
      open.addEventListener('click', function () {
        if (hasContent(doc) && doc.id !== s.id) saveCurrent(true);
        doc = JSON.parse(JSON.stringify(s)); delete doc.saved; fillHeader(); buildItems(); flush(); go('edit');
      });
      cp.addEventListener('click', function () {
        var n = JSON.parse(JSON.stringify(s)); n.id = uid(); n.title = (n.title || 'Заявка') + ' (копия)'; n.date = today(); n.saved = Date.now();
        n.items.forEach(function (i) { i.id = uid(); });
        saved.unshift(n); store.set('rz_saved', saved); buildSaved(); toast('Копия создана');
      });
      del.addEventListener('click', function () {
        confirmDlg('Удалить заявку?', '«' + (s.title || 'Заявка') + '» будет удалена без возможности восстановления.', 'Удалить', function () {
          saved = saved.filter(function (z) { return z.id !== s.id; }); store.set('rz_saved', saved); buildSaved();
        }, true);
      });
      c.appendChild(open); c.appendChild(cp); c.appendChild(del);
      box.appendChild(c);
    });
  }

  /* ---------- предпросмотр и отправка ---------- */
  function buildText() {
    var t = (doc.title || 'Заявка') + '\n';
    if ((doc.to || '').trim()) t += 'Кому: ' + doc.to.trim() + '\n';
    if ((doc.from || '').trim()) t += 'От: ' + doc.from.trim() + '\n';
    if ((doc.date || '').trim()) t += 'Дата: ' + doc.date.trim() + '\n';
    t += '\n';
    var n = 0;
    doc.items.forEach(function (it) {
      if (!(it.name || '').trim()) return;
      n++;
      var q = RZ.qtyText(it);
      t += n + '. ' + it.name.trim() + (q ? ' — ' + q : '') + ((it.note || '').trim() ? ' (' + it.note.trim() + ')' : '') + '\n';
    });
    if ((doc.note || '').trim()) t += '\n' + doc.note.trim() + '\n';
    return t.trim();
  }
  function b64(canvas) { return canvas.toDataURL('image/jpeg', 0.93).split(',')[1]; }

  $('#btnPreview').addEventListener('click', function () {
    flush();
    if (!doc.items.some(function (i) { return (i.name || '').trim(); })) { toast('Добавьте хотя бы один пункт'); return; }
    var m = openModal({ title: 'Предпросмотр', full: true });
    var body = el('div', 'sh-body'); body.innerHTML = '<div class="loading">Рисую листочек…</div>';
    m.box.appendChild(body);
    var foot = el('div', 'sh-foot');
    foot.innerHTML = '<div class="btn-row"><button class="btn" data-t="whatsapp"><span class="e">💬</span>WhatsApp</button><button class="btn" data-t="telegram"><span class="e">✈️</span>Telegram</button><button class="btn acc" data-t="any"><span class="e">📤</span>Другое</button></div><button class="btn" data-t="save">💾 Сохранить в галерею</button>';
    m.box.appendChild(foot);
    var pages = null;
    RZ.renderPages(doc, curSheet(), curFont(), renderOpt(), 1080, false).then(function (r) {
      pages = r.canvases; body.innerHTML = '';
      var pv = el('div', 'pv'); pages.forEach(function (c) { pv.appendChild(c); }); body.appendChild(pv);
    }).catch(function (e) { body.innerHTML = '<div class="loading">Ошибка: ' + (e && e.message) + '</div>'; });
    foot.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !pages) return;
      var t = b.dataset.t;
      var arr = pages.map(b64);
      if (AND) {
        if (t === 'save') {
          var where = AND.save(JSON.stringify(arr));
          toast(where ? 'Сохранено: ' + where : 'Не удалось сохранить');
        } else {
          AND.share(JSON.stringify(arr), '', t);
        }
      } else {
        // режим браузера: скачиваем картинку
        pages.forEach(function (c, i) { var a = document.createElement('a'); a.href = c.toDataURL('image/jpeg', 0.93); a.download = 'zayavka_' + (i + 1) + '.jpg'; a.click(); });
      }
    });
  });

  /* ---------- старт ---------- */
  applyFont(); applyTheme(); fillHeader(); buildItems(); buildSizes();
  go('edit');
  // подгружаем выбранный шрифт заранее
  RZ.loadFont(curFont()).then(refreshChip);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });
  window.RZ_DEBUG = { doc: function () { return doc; }, settings: settings, go: go, findEmoji: findEmoji, parseLine: parseLine, FONTS: FONTS };
})();

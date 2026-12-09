/* Отрисовка листочка на canvas: рамки, фон, текст, клипарты, страницы */
(function () {
  'use strict';
  var RZ = window.RZ;
  var W0 = 1080;           // условная ширина листа
  var P = 52;              // шаг строки
  var EMOJI_FONT = '"Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji","Twemoji Mozilla",sans-serif';

  /* ---------- вспомогательное ---------- */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }
  function alpha(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function wrap(ctx, text, maxW) {
    var out = [];
    var paragraphs = String(text).split(/\n/);
    paragraphs.forEach(function (para) {
      var words = para.split(/\s+/).filter(Boolean);
      var cur = '';
      words.forEach(function (w) {
        // слишком длинное слово режем по символам
        while (ctx.measureText(w).width > maxW && w.length > 1) {
          var cut = w.length - 1;
          while (cut > 1 && ctx.measureText(w.slice(0, cut)).width > maxW) cut--;
          if (cur) { out.push(cur); cur = ''; }
          out.push(w.slice(0, cut));
          w = w.slice(cut);
        }
        var t = cur ? cur + ' ' + w : w;
        if (ctx.measureText(t).width <= maxW) { cur = t; }
        else { out.push(cur); cur = w; }
      });
      if (cur) out.push(cur);
      if (!words.length && paragraphs.length > 1) out.push('');
    });
    return out.length ? out : [''];
  }

  /* ---------- картинки-клипарты из интернета (кэш) ---------- */
  var imgCache = {};
  function loadImg(src) {
    if (!imgCache[src]) {
      imgCache[src] = new Promise(function (res) {
        var im = new Image();
        im.onload = function () { res(im); };
        im.onerror = function () { res(null); };
        im.src = src;
      });
    }
    return imgCache[src];
  }

  /* ---------- шрифт ---------- */
  function fontFamily(f) { return f.css; }

  /* ---------- макет ---------- */
  function layout(doc, st, font, opt, ctx) {
    var s = opt.scale || 1;           // размер текста
    var fs = (font.scale || 1) * s;
    var M = st.frame === 'stamp' ? 140 : (st.frame === 'ornate' || st.frame === 'certificate' || st.frame === 'floral' || st.frame === 'leaves' ? 125 : 105);
    var padTop = st.deco === 'topbar' || st.deco === 'rainbowbar' ? 120 : (st.frame === 'stamp' ? 130 : 105);
    var padBottom = 100;
    var L = M, R = W0 - M;
    var fam = fontFamily(font);

    var titleSize = 78 * fs;
    var metaSize = 36 * fs;
    var nameSize = 44 * fs;
    var noteSize = 31 * fs;
    var qtySize = 42 * fs;

    var out = { st: st, L: L, R: R, M: M, padTop: padTop, padBottom: padBottom, fam: fam, fs: fs,
      titleSize: titleSize, metaSize: metaSize, nameSize: nameSize, noteSize: noteSize, qtySize: qtySize, opt: opt };

    // заголовок
    ctx.font = '700 ' + titleSize + 'px ' + fam;
    var titleLines = wrap(ctx, doc.title || 'Заявка', R - L);
    out.titleLines = titleLines;
    var y = padTop + titleSize * 0.9;
    out.titleY = y;
    y += (titleLines.length - 1) * titleSize * 1.12;
    y += 34;
    out.titleLineY = y;
    y += 26;

    // шапка: кому / от / дата
    var meta = [];
    if (doc.to && doc.to.trim()) meta.push(['Кому', doc.to.trim()]);
    if (doc.from && doc.from.trim()) meta.push(['От', doc.from.trim()]);
    if (doc.date && doc.date.trim()) meta.push(['Дата', doc.date.trim()]);
    ctx.font = '400 ' + metaSize + 'px ' + fam;
    var metaRows = [];
    meta.forEach(function (m) {
      var labW = ctx.measureText(m[0] + ': ').width;
      var lines = wrap(ctx, m[1], R - L - labW - 6);
      metaRows.push({ label: m[0], lines: lines, labW: labW });
    });
    out.metaRows = metaRows;
    out.metaStart = y;
    var metaLinesCount = 0;
    metaRows.forEach(function (r) { metaLinesCount += r.lines.length; });
    var metaH = metaLinesCount ? (metaLinesCount * P * 0.92 + 20) : 0;
    y += metaH;
    var off = padTop % P;
    out.listStart = Math.ceil((y - off) / P) * P + off;

    // колонки
    var markerW = 0;
    if (opt.marker === 'num') {
      var cnt = (doc.items || []).length;
      ctx.font = '700 ' + (nameSize * 0.9) + 'px ' + fam;
      markerW = Math.max(54, ctx.measureText(cnt + '.').width + 18);
    } else if (opt.marker === 'box') markerW = 58;
    else if (opt.marker === 'dot') markerW = 40;
    var iconW = opt.icons ? 84 : 0;
    out.markerW = markerW; out.iconW = iconW;

    // ширина колонки с количеством
    ctx.font = '700 ' + qtySize + 'px ' + fam;
    var qtyW = 0;
    var items = (doc.items || []).filter(function (it) { return (it.name || '').trim() || (it.qty || '').trim(); });
    items.forEach(function (it) {
      var q = qtyText(it);
      if (q) qtyW = Math.max(qtyW, ctx.measureText(q).width);
    });
    qtyW = Math.min(qtyW, 300);
    out.qtyW = qtyW;
    var nameX = L + markerW + iconW;
    var nameMax = R - qtyW - (qtyW ? 28 : 0) - nameX;
    out.nameX = nameX; out.nameMax = Math.max(nameMax, 200);

    // строки
    var rows = [];
    items.forEach(function (it, idx) {
      ctx.font = '400 ' + nameSize + 'px ' + fam;
      var nl = wrap(ctx, it.name || '', out.nameMax);
      ctx.font = 'italic 400 ' + noteSize + 'px ' + fam;
      var nt = (it.note && it.note.trim()) ? wrap(ctx, it.note.trim(), R - nameX) : [];
      var h = P * (nl.length + 1) + nt.length * P * 0.8;
      h = Math.ceil(h / P) * P;
      rows.push({ it: it, idx: idx, nl: nl, nt: nt, h: h });
    });
    out.rows = rows;

    // нижняя часть: комментарий
    ctx.font = '400 ' + metaSize + 'px ' + fam;
    var foot = (doc.note && doc.note.trim()) ? wrap(ctx, doc.note.trim(), R - L) : [];
    out.footLines = foot;
    out.footH = foot.length ? (P * 0.6 + foot.length * P * 0.92 + 10) : 0;

    // страницы
    var minH = Math.round(W0 * 1.3), maxH = Math.round(W0 * 1.85);
    var pages = [];
    var cur = { rows: [], used: out.listStart, first: true };
    rows.forEach(function (r) {
      if (cur.rows.length && cur.used + r.h + padBottom > maxH) {
        pages.push(cur);
        cur = { rows: [], used: padTop + 70 + 0, first: false };
        cur.used = Math.ceil(cur.used / P) * P + (padTop % P);
      }
      r.y = cur.used;
      cur.rows.push(r);
      cur.used += r.h;
    });
    if (!rows.length) cur.used = out.listStart + P * 3;
    // комментарий на последней странице
    if (out.footH && cur.used + out.footH + padBottom > maxH && cur.rows.length > 1) {
      pages.push(cur);
      cur = { rows: [], used: Math.ceil((padTop + 70) / P) * P + (padTop % P), first: false };
    }
    cur.footY = cur.used + P * 0.5;
    cur.used += out.footH;
    cur.last = true;
    pages.push(cur);
    var H = minH;
    pages.forEach(function (p) { H = Math.max(H, p.used + padBottom); });
    H = Math.min(Math.max(H, minH), Math.max(maxH, H));
    out.H = Math.round(H);
    out.pages = pages;
    pages.forEach(function (p, i) { p.first = (i === 0); p.listTop = p.first ? out.listStart : (Math.ceil((padTop + 70) / P) * P + (padTop % P)); });
    return out;
  }

  function qtyText(it) {
    var q = (it.qty || '').toString().trim();
    var u = (it.unit || '').trim();
    if (!q && !u) return '';
    if (!q) return u;
    return q + (u ? ' ' + u : '');
  }

  /* ---------- фон и узор ---------- */
  function drawBackground(ctx, st, H, lay, pg) {
    var W = W0;
    if (st.outer) { ctx.fillStyle = st.outer; ctx.fillRect(0, 0, W, H); }
    ctx.fillStyle = st.bg;
    if (st.frame === 'stamp') {
      ctx.fillRect(48, 48, W - 96, H - 96);
    } else {
      ctx.fillRect(0, 0, W, H);
    }
    var pc = st.pc;
    var top = pg.listTop;
    var r = rng(hash(st.id));
    ctx.save();
    if (st.pat === 'lines') {
      ctx.strokeStyle = pc; ctx.lineWidth = 2.2;
      for (var y = top + P; y < H - 40; y += P) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
      if (st.margin) {
        ctx.strokeStyle = alpha('#d94a4a', 0.55); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(lay.L - 22, 0); ctx.lineTo(lay.L - 22, H); ctx.stroke();
      }
    } else if (st.pat === 'grid') {
      ctx.strokeStyle = pc; ctx.lineWidth = 1.8;
      for (var gy = top % P; gy < H; gy += P) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
      for (var gx = lay.L % P; gx < W; gx += P) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
    } else if (st.pat === 'dots') {
      ctx.fillStyle = pc;
      for (var dy = top % P; dy < H; dy += P) {
        for (var dx = lay.L % P; dx < W; dx += P) { ctx.beginPath(); ctx.arc(dx, dy, 3.2, 0, 6.3); ctx.fill(); }
      }
    } else if (st.pat === 'kraft') {
      for (var i = 0; i < 2600; i++) {
        ctx.fillStyle = i % 2 ? alpha('#ffffff', 0.08 * r()) : alpha('#3a2410', 0.10 * r());
        ctx.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 2);
      }
      ctx.strokeStyle = alpha('#3a2410', 0.07); ctx.lineWidth = 1.5;
      for (var k = 0; k < 90; k++) {
        var kx = r() * W, ky = r() * H;
        ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(kx + 20 + r() * 60, ky + (r() - 0.5) * 8); ctx.stroke();
      }
    } else if (st.pat === 'linen') {
      ctx.strokeStyle = pc; ctx.lineWidth = 1;
      for (var lx = 0; lx < W; lx += 6) { ctx.globalAlpha = 0.25 + 0.35 * r(); ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, H); ctx.stroke(); }
      for (var ly = 0; ly < H; ly += 6) { ctx.globalAlpha = 0.25 + 0.35 * r(); ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(W, ly); ctx.stroke(); }
      ctx.globalAlpha = 1;
    } else if (st.pat === 'check') {
      ctx.fillStyle = pc;
      var cs = P;
      for (var cy = 0, row = 0; cy < H; cy += cs, row++) {
        for (var cx = 0, col = 0; cx < W; cx += cs, col++) {
          if ((row + col) % 2 === 0) ctx.fillRect(cx, cy, cs, cs);
        }
      }
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = st.bg;
      ctx.globalAlpha = 1;
    } else if (st.pat === 'polka') {
      ctx.fillStyle = pc;
      for (var py = 0, pr = 0; py < H + 70; py += 70, pr++) {
        for (var px = (pr % 2 ? 35 : 0); px < W + 70; px += 70) { ctx.beginPath(); ctx.arc(px, py, 13, 0, 6.3); ctx.fill(); }
      }
    } else if (st.pat === 'waves') {
      ctx.strokeStyle = pc; ctx.lineWidth = 4;
      for (var wy = top % 60; wy < H; wy += 60) {
        ctx.beginPath();
        for (var wx = 0; wx <= W; wx += 8) {
          var yy = wy + Math.sin(wx / 34) * 7;
          if (wx === 0) ctx.moveTo(wx, yy); else ctx.lineTo(wx, yy);
        }
        ctx.stroke();
      }
    } else if (st.pat === 'stripes') {
      ctx.fillStyle = pc;
      for (var sx = -H; sx < W + H; sx += 70) {
        ctx.beginPath();
        ctx.moveTo(sx, 0); ctx.lineTo(sx + 28, 0); ctx.lineTo(sx + 28 + H, H); ctx.lineTo(sx + H, H);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ---------- рамки ---------- */
  function drawFrame(ctx, st, H) {
    var W = W0, c = st.fc, f = st.frame;
    if (f === 'none') return;
    ctx.save();
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineJoin = 'round';
    var i = 36;
    if (f === 'line') {
      ctx.lineWidth = 4; ctx.strokeRect(i, i, W - 2 * i, H - 2 * i);
    } else if (f === 'double') {
      ctx.lineWidth = 5; ctx.strokeRect(i, i, W - 2 * i, H - 2 * i);
      ctx.lineWidth = 2; ctx.strokeRect(i + 16, i + 16, W - 2 * i - 32, H - 2 * i - 32);
    } else if (f === 'dashed') {
      ctx.lineWidth = 4; ctx.setLineDash([22, 14]); ctx.strokeRect(i, i, W - 2 * i, H - 2 * i);
    } else if (f === 'dotted') {
      ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.setLineDash([1, 18]); ctx.strokeRect(i, i, W - 2 * i, H - 2 * i);
    } else if (f === 'round') {
      ctx.lineWidth = 7; rr(ctx, i, i, W - 2 * i, H - 2 * i, 54); ctx.stroke();
      ctx.lineWidth = 2; rr(ctx, i + 16, i + 16, W - 2 * i - 32, H - 2 * i - 32, 40); ctx.stroke();
    } else if (f === 'waves') {
      ctx.lineWidth = 5;
      ctx.beginPath();
      var a = 8, n = 0, x, y;
      for (x = i; x <= W - i; x += 6) { y = i + Math.sin(x / 22) * a; if (!n++) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      for (y = i; y <= H - i; y += 6) { x = W - i + Math.sin(y / 22) * a; ctx.lineTo(x, y); }
      for (x = W - i; x >= i; x -= 6) { y = H - i + Math.sin(x / 22) * a; ctx.lineTo(x, y); }
      for (y = H - i; y >= i; y -= 6) { x = i + Math.sin(y / 22) * a; ctx.lineTo(x, y); }
      ctx.closePath(); ctx.stroke();
    } else if (f === 'scallop') {
      var rad = 22, g = rad * 2;
      var cols = Math.floor((W - 2 * i) / g), rows = Math.floor((H - 2 * i) / g);
      var ox = (W - cols * g) / 2, oy = (H - rows * g) / 2;
      ctx.lineWidth = 5;
      var k;
      for (k = 0; k < cols; k++) {
        ctx.beginPath(); ctx.arc(ox + k * g + rad, oy, rad, 0, Math.PI); ctx.stroke();
        ctx.beginPath(); ctx.arc(ox + k * g + rad, H - oy, rad, Math.PI, 0); ctx.stroke();
      }
      for (k = 0; k < rows; k++) {
        ctx.beginPath(); ctx.arc(ox, oy + k * g + rad, rad, -Math.PI / 2, Math.PI / 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(W - ox, oy + k * g + rad, rad, Math.PI / 2, -Math.PI / 2); ctx.stroke();
      }
    } else if (f === 'corners') {
      ctx.lineWidth = 2; ctx.strokeRect(i + 10, i + 10, W - 2 * i - 20, H - 2 * i - 20);
      ctx.lineWidth = 9; ctx.lineCap = 'square';
      var cl = 110;
      [[i, i, 1, 1], [W - i, i, -1, 1], [i, H - i, 1, -1], [W - i, H - i, -1, -1]].forEach(function (p) {
        ctx.beginPath(); ctx.moveTo(p[0] + p[2] * cl, p[1]); ctx.lineTo(p[0], p[1]); ctx.lineTo(p[0], p[1] + p[3] * cl); ctx.stroke();
      });
    } else if (f === 'ornate') {
      ctx.lineWidth = 6; ctx.strokeRect(i, i, W - 2 * i, H - 2 * i);
      ctx.lineWidth = 2; ctx.strokeRect(i + 18, i + 18, W - 2 * i - 36, H - 2 * i - 36);
      [[i, i, 0], [W - i, i, 1], [i, H - i, 3], [W - i, H - i, 2]].forEach(function (p) {
        ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(p[2] * Math.PI / 2);
        // уголок: четверть круга и ромб
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, 70, 0, Math.PI / 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 50, 0, Math.PI / 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(34, 34); ctx.lineTo(44, 24); ctx.lineTo(54, 34); ctx.lineTo(44, 44); ctx.closePath(); ctx.fill();
        ctx.restore();
      });
      // середины сторон
      [[W / 2, i + 18], [W / 2, H - i - 18]].forEach(function (p) {
        ctx.beginPath(); ctx.moveTo(p[0] - 14, p[1]); ctx.lineTo(p[0], p[1] - 10); ctx.lineTo(p[0] + 14, p[1]); ctx.lineTo(p[0], p[1] + 10); ctx.closePath(); ctx.fill();
      });
    } else if (f === 'certificate') {
      ctx.lineWidth = 14; ctx.strokeRect(i, i, W - 2 * i, H - 2 * i);
      ctx.lineWidth = 3; ctx.strokeRect(i + 26, i + 26, W - 2 * i - 52, H - 2 * i - 52);
      [[i + 26, i + 26], [W - i - 26, i + 26], [i + 26, H - i - 26], [W - i - 26, H - i - 26]].forEach(function (p) {
        ctx.beginPath(); ctx.arc(p[0], p[1], 15, 0, 6.3); ctx.fillStyle = st.bg; ctx.fill(); ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, 6.3); ctx.fillStyle = c; ctx.fill();
      });
    } else if (f === 'floral') {
      ctx.lineWidth = 3; ctx.strokeRect(i + 6, i + 6, W - 2 * i - 12, H - 2 * i - 12);
      var petal = alpha(c, 0.85);
      [[i + 6, i + 6], [W - i - 6, i + 6], [i + 6, H - i - 6], [W - i - 6, H - i - 6]].forEach(function (p) {
        flower(ctx, p[0], p[1], 44, petal, '#fff3c4');
        leaf(ctx, p[0] + (p[0] < W / 2 ? 58 : -58), p[1], 28, 0, '#7da06a');
        leaf(ctx, p[0], p[1] + (p[1] < H / 2 ? 58 : -58), 28, Math.PI / 2, '#7da06a');
      });
      for (var t = 0; t < 7; t++) {
        var tx = i + 140 + t * ((W - 2 * i - 280) / 6);
        ctx.fillStyle = alpha(c, 0.7);
        ctx.beginPath(); ctx.arc(tx, i + 6, 6, 0, 6.3); ctx.fill();
        ctx.beginPath(); ctx.arc(tx, H - i - 6, 6, 0, 6.3); ctx.fill();
      }
    } else if (f === 'leaves') {
      ctx.lineWidth = 3; ctx.strokeRect(i + 8, i + 8, W - 2 * i - 16, H - 2 * i - 16);
      var rl = rng(7), step = 64, nx = Math.floor((W - 2 * i - 80) / step), ny = Math.floor((H - 2 * i - 80) / step);
      var q;
      for (q = 0; q <= nx; q++) {
        var lx = i + 40 + q * step;
        leaf(ctx, lx, i + 8, 26, -0.7 + (q % 2) * 1.4, '#6f9a45');
        leaf(ctx, lx, H - i - 8, 26, 0.7 - (q % 2) * 1.4 + Math.PI, '#6f9a45');
      }
      for (q = 0; q <= ny; q++) {
        var ly = i + 40 + q * step;
        leaf(ctx, i + 8, ly, 26, Math.PI / 2 - 0.7 + (q % 2) * 1.4, '#7fae52');
        leaf(ctx, W - i - 8, ly, 26, -Math.PI / 2 + 0.7 - (q % 2) * 1.4, '#7fae52');
      }
      void rl;
    } else if (f === 'stamp') {
      // зубчики по краю марки
      ctx.fillStyle = st.outer || '#ddd';
      var sr = 14, sg = 38, k2;
      for (k2 = 48 + sg / 2; k2 < W - 48; k2 += sg) {
        ctx.beginPath(); ctx.arc(k2, 48, sr, 0, 6.3); ctx.fill();
        ctx.beginPath(); ctx.arc(k2, H - 48, sr, 0, 6.3); ctx.fill();
      }
      for (k2 = 48 + sg / 2; k2 < H - 48; k2 += sg) {
        ctx.beginPath(); ctx.arc(48, k2, sr, 0, 6.3); ctx.fill();
        ctx.beginPath(); ctx.arc(W - 48, k2, sr, 0, 6.3); ctx.fill();
      }
      ctx.strokeStyle = c; ctx.lineWidth = 3;
      ctx.strokeRect(82, 82, W - 164, H - 164);
      ctx.lineWidth = 1.5; ctx.strokeRect(92, 92, W - 184, H - 184);
    } else if (f === 'ticket') {
      ctx.lineWidth = 4; ctx.setLineDash([16, 10]);
      ctx.strokeRect(i + 4, i + 4, W - 2 * i - 8, H - 2 * i - 8);
      ctx.setLineDash([]);
      // вырезы по бокам
      ctx.fillStyle = '#ffffff';
      [i + 4, W - i - 4].forEach(function (x) {
        [H * 0.25, H * 0.5, H * 0.75].forEach(function (y) {
          ctx.beginPath(); ctx.arc(x, y, 26, 0, 6.3); ctx.fillStyle = st.bg; ctx.fill();
          ctx.lineWidth = 4; ctx.strokeStyle = c; ctx.setLineDash([]); ctx.stroke();
        });
      });
    }
    ctx.restore();
  }

  function flower(ctx, x, y, r, petal, center) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = petal;
    for (var i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath(); ctx.ellipse(r * 0.55, 0, r * 0.5, r * 0.28, 0, 0, 6.3); ctx.fill();
    }
    ctx.fillStyle = center;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.26, 0, 6.3); ctx.fill();
    ctx.restore();
  }
  function leaf(ctx, x, y, len, ang, color) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -len * 0.45, len, 0);
    ctx.quadraticCurveTo(len * 0.5, len * 0.45, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  function star(ctx, x, y, r, rot, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var rad = i % 2 ? r * 0.45 : r;
      var a = i * Math.PI / 5 - Math.PI / 2;
      if (i) ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); else ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function heart(ctx, x, y, r, rot, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.35);
    ctx.bezierCurveTo(-r * 1.1, -r * 0.4, -r * 0.45, -r * 1.1, 0, -r * 0.4);
    ctx.bezierCurveTo(r * 0.45, -r * 1.1, r * 1.1, -r * 0.4, 0, r * 0.35 + r * 0.55);
    ctx.fill();
    ctx.restore();
  }

  /* ---------- декор ---------- */
  var CONF = ['#ff5e7e', '#ffb400', '#3ec3a0', '#5aa0ff', '#a066ff', '#ff8a3d'];

  function bands(W, H, lay) {
    // возможные места для декора: поля вокруг текста
    return { top: lay.padTop - 30, bottom: H - lay.padBottom + 30, left: lay.M - 30, right: W - lay.M + 30 };
  }

  function drawDecoBack(ctx, st, H, lay, pg) {
    var W = W0, d = st.deco, i;
    var r = rng(hash(st.id + 'd'));
    var b = bands(W, H, lay);
    ctx.save();
    if (d === 'confetti') {
      for (i = 0; i < 70; i++) {
        var side = Math.floor(r() * 4), x, y;
        if (side === 0) { x = r() * W; y = 14 + r() * (b.top - 14); }
        else if (side === 1) { x = r() * W; y = b.bottom + r() * (H - b.bottom - 14); }
        else if (side === 2) { x = 14 + r() * (b.left - 14); y = r() * H; }
        else { x = b.right + r() * (W - b.right - 14); y = r() * H; }
        ctx.save(); ctx.translate(x, y); ctx.rotate(r() * 6.3);
        ctx.fillStyle = CONF[i % CONF.length];
        if (i % 3 === 0) { ctx.beginPath(); ctx.arc(0, 0, 8 + r() * 5, 0, 6.3); ctx.fill(); }
        else ctx.fillRect(-6, -14, 12, 28 * (0.5 + r() * 0.5));
        ctx.restore();
      }
    } else if (d === 'stars') {
      for (i = 0; i < 26; i++) {
        var s2 = Math.floor(r() * 4), sx, sy;
        if (s2 === 0) { sx = r() * W; sy = 18 + r() * (b.top - 18); }
        else if (s2 === 1) { sx = r() * W; sy = b.bottom + r() * (H - b.bottom - 18); }
        else if (s2 === 2) { sx = 18 + r() * (b.left - 18); sy = r() * H; }
        else { sx = b.right + r() * (W - b.right - 18); sy = r() * H; }
        var col = st.dark ? alpha('#ffd36b', 0.5 + r() * 0.5) : alpha(st.accent, 0.5 + r() * 0.5);
        star(ctx, sx, sy, 10 + r() * 14, r() * 1.2, col);
      }
    } else if (d === 'hearts') {
      for (i = 0; i < 22; i++) {
        var s3 = Math.floor(r() * 4), hx, hy;
        if (s3 === 0) { hx = r() * W; hy = 26 + r() * (b.top - 26); }
        else if (s3 === 1) { hx = r() * W; hy = b.bottom + r() * (H - b.bottom - 26); }
        else if (s3 === 2) { hx = 26 + r() * (b.left - 26); hy = r() * H; }
        else { hx = b.right + r() * (W - b.right - 26); hy = r() * H; }
        heart(ctx, hx, hy, 12 + r() * 14, (r() - 0.5) * 0.8, alpha(st.accent, 0.45 + r() * 0.5));
      }
    } else if (d === 'flowers') {
      var cols = ['#ff8fb8', '#ffc24d', '#8fb8ff', '#c79bff'];
      for (i = 0; i < 16; i++) {
        var s4 = Math.floor(r() * 4), fx, fy;
        if (s4 === 0) { fx = r() * W; fy = 30 + r() * (b.top - 30); }
        else if (s4 === 1) { fx = r() * W; fy = b.bottom + r() * (H - b.bottom - 30); }
        else if (s4 === 2) { fx = 30 + r() * (b.left - 30); fy = r() * H; }
        else { fx = b.right + r() * (W - b.right - 30); fy = r() * H; }
        leaf(ctx, fx + 8, fy + 10, 26, r() * 6.3, '#8fc46a');
        flower(ctx, fx, fy, 22 + r() * 8, cols[i % cols.length], '#fff2a8');
      }
    } else if (d === 'doodle') {
      ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (i = 0; i < 18; i++) {
        var s5 = Math.floor(r() * 4), qx, qy;
        if (s5 === 0) { qx = r() * W; qy = 30 + r() * (b.top - 30); }
        else if (s5 === 1) { qx = r() * W; qy = b.bottom + r() * (H - b.bottom - 30); }
        else if (s5 === 2) { qx = 28 + r() * (b.left - 28); qy = r() * H; }
        else { qx = b.right + r() * (W - b.right - 28); qy = r() * H; }
        ctx.strokeStyle = alpha(CONF[i % CONF.length], 0.9);
        ctx.beginPath();
        if (i % 3 === 0) { ctx.moveTo(qx - 14, qy); ctx.quadraticCurveTo(qx - 7, qy - 14, qx, qy); ctx.quadraticCurveTo(qx + 7, qy + 14, qx + 14, qy); }
        else if (i % 3 === 1) { ctx.arc(qx, qy, 11, 0, 6.3); }
        else { ctx.moveTo(qx - 10, qy - 10); ctx.lineTo(qx + 10, qy + 10); ctx.moveTo(qx + 10, qy - 10); ctx.lineTo(qx - 10, qy + 10); }
        ctx.stroke();
      }
    } else if (d === 'sun') {
      ctx.translate(W - 120, 120);
      ctx.fillStyle = '#ffb000';
      for (i = 0; i < 12; i++) {
        ctx.rotate(Math.PI / 6);
        ctx.beginPath(); ctx.moveTo(44, -8); ctx.lineTo(80, 0); ctx.lineTo(44, 8); ctx.closePath(); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(0, 0, 36, 0, 6.3); ctx.fillStyle = '#ffc933'; ctx.fill();
      ctx.fillStyle = '#7a4a00';
      ctx.beginPath(); ctx.arc(-11, -6, 4, 0, 6.3); ctx.arc(11, -6, 4, 0, 6.3); ctx.fill();
      ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(0, 4, 15, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    } else if (d === 'topbar') {
      ctx.fillStyle = st.accent; ctx.fillRect(0, 0, W, 64);
      ctx.fillStyle = alpha('#000', 0.15); ctx.fillRect(0, 64, W, 4);
    } else if (d === 'rainbowbar') {
      var rc = ['#ff5e7e', '#ff9a3d', '#ffd23d', '#3ec36f', '#3d9bff', '#8a5cff'], bw = W / rc.length;
      rc.forEach(function (c, k) { ctx.fillStyle = c; ctx.fillRect(k * bw, 0, bw + 1, 58); });
    } else if (d === 'holes') {
      ctx.fillStyle = '#d6d8de';
      [0.2, 0.5, 0.8].forEach(function (f) {
        ctx.beginPath(); ctx.arc(34, H * f, 16, 0, 6.3); ctx.fillStyle = alpha('#000', 0.18); ctx.fill();
        ctx.beginPath(); ctx.arc(34, H * f, 13, 0, 6.3); ctx.fillStyle = '#c5c9d3'; ctx.fill();
      });
    }
    ctx.restore();
  }

  function drawDecoFront(ctx, st, H) {
    var W = W0, d = st.deco;
    ctx.save();
    if (d === 'tape') {
      var tc = st.id === 's-kraft' ? 'rgba(255,248,200,0.75)' : alpha(st.accent, 0.35);
      [[130, 26, -0.45], [W - 130, 26, 0.45]].forEach(function (p) {
        ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(p[2]);
        ctx.fillStyle = tc; ctx.fillRect(-85, -26, 170, 52);
        ctx.fillStyle = alpha('#fff', 0.25); ctx.fillRect(-85, -26, 170, 8);
        ctx.restore();
      });
    } else if (d === 'clip') {
      ctx.translate(W - 190, 20);
      ctx.strokeStyle = '#8a95a6'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(10, 90); ctx.lineTo(10, 14); ctx.arc(30, 14, 20, Math.PI, 0); ctx.lineTo(50, 78); ctx.arc(34, 78, 16, 0, Math.PI);
      ctx.lineTo(18, 32); ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- текст страницы ---------- */
  function drawPage(ctx, lay, doc, pageIndex, imgs) {
    var st = lay.st, pg = lay.pages[pageIndex], H = lay.H, opt = lay.opt;
    var fam = lay.fam, i;
    drawBackground(ctx, st, H, lay, pg);
    drawDecoBack(ctx, st, H, lay, pg);
    drawFrame(ctx, st, H);

    var ink = st.ink, acc = st.accent;
    var muted = alpha(st.ink, 0.62);
    var L = lay.L, R = lay.R;
    ctx.textBaseline = 'alphabetic';

    // заголовок и шапка — на первой странице
    if (pg.first) {
      ctx.fillStyle = acc;
      ctx.font = '700 ' + lay.titleSize + 'px ' + fam;
      ctx.textAlign = st.align === 'center' ? 'center' : 'left';
      var tx = st.align === 'center' ? (L + R) / 2 : L;
      lay.titleLines.forEach(function (t, k) { ctx.fillText(t, tx, lay.titleY + k * lay.titleSize * 1.12); });
      // линия под заголовком
      var ly = lay.titleLineY;
      ctx.strokeStyle = acc; ctx.fillStyle = acc;
      if (st.tline === 'double') {
        ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(L, ly); ctx.lineTo(R, ly); ctx.stroke();
        ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(L, ly + 9); ctx.lineTo(R, ly + 9); ctx.stroke();
      } else if (st.tline === 'dots') {
        for (var dx = L; dx <= R; dx += 18) { ctx.beginPath(); ctx.arc(dx, ly, 3, 0, 6.3); ctx.fill(); }
      } else {
        ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(L, ly); ctx.lineTo(R, ly); ctx.stroke();
      }
      // мета
      var my = lay.metaStart + lay.metaSize * 0.95;
      ctx.textAlign = 'left';
      lay.metaRows.forEach(function (row) {
        var full = row.label + ': ';
        var k, valW = 0;
        ctx.font = '400 ' + lay.metaSize + 'px ' + fam;
        var labW = ctx.measureText(full).width;
        ctx.font = '700 ' + lay.metaSize + 'px ' + fam;
        for (k = 0; k < row.lines.length; k++) valW = Math.max(valW, ctx.measureText(row.lines[k]).width);
        var lx = st.align === 'center' ? Math.max(L, (W0 - (labW + valW)) / 2) : L;
        ctx.font = '400 ' + lay.metaSize + 'px ' + fam;
        ctx.fillStyle = muted;
        ctx.fillText(full, lx, my);
        ctx.fillStyle = ink;
        ctx.font = '700 ' + lay.metaSize + 'px ' + fam;
        for (k = 0; k < row.lines.length; k++) {
          ctx.fillText(row.lines[k], lx + labW, my);
          my += P * 0.92;
        }
      });
    } else {
      ctx.fillStyle = muted;
      ctx.font = 'italic 400 ' + (lay.metaSize * 0.9) + 'px ' + fam;
      ctx.textAlign = 'left';
      ctx.fillText((doc.title || 'Заявка') + ' (продолжение)', L, lay.padTop + lay.metaSize * 0.6);
    }

    // строки
    var sepLines = !(st.pat === 'lines' || st.pat === 'grid');
    lay.rows.forEach(function () { });
    pg.rows.forEach(function (r) {
      var top = r.y;
      var base1 = top + 2 * P - 12;
      ctx.textAlign = 'left';
      // маркер
      var mx = L;
      if (opt.marker === 'num') {
        ctx.font = '700 ' + (lay.nameSize * 0.9) + 'px ' + fam; ctx.fillStyle = acc;
        ctx.fillText((r.idx + 1) + '.', mx, base1);
      } else if (opt.marker === 'box') {
        ctx.strokeStyle = acc; ctx.lineWidth = 3.5;
        rr(ctx, mx + 2, base1 - 34, 34, 34, 7); ctx.stroke();
      } else if (opt.marker === 'dot') {
        ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(mx + 10, base1 - 15, 8, 0, 6.3); ctx.fill();
      }
      // клипарт
      if (opt.icons && r.it.icon) {
        var cx = L + lay.markerW + 34, cy = base1 - 17, ic = r.it.icon;
        if (ic.t === 'e') {
          ctx.font = '56px ' + EMOJI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = '#000';
          ctx.fillText(ic.v, cx, cy + 3);
          ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
        } else if (ic.t === 'g') {
          var gr = ctx.createLinearGradient(cx - 30, cy - 30, cx + 30, cy + 30);
          gr.addColorStop(0, 'hsl(' + ic.h + ',70%,58%)'); gr.addColorStop(1, 'hsl(' + ((ic.h + 40) % 360) + ',70%,40%)');
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, cy + 2, 30, 0, 6.3); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = '700 34px ' + lay.fam; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(ic.v, cx, cy + 4); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
        } else if (ic.t === 'i') {
          var im = imgs && imgs[ic.k];
          if (im) ctx.drawImage(im, cx - 33, cy - 33, 66, 66);
        }
      }
      // название
      ctx.fillStyle = ink; ctx.font = '400 ' + lay.nameSize + 'px ' + fam;
      r.nl.forEach(function (t, k) { ctx.fillText(t, lay.nameX, base1 + k * P); });
      // количество
      var q = qtyText(r.it);
      if (q) {
        ctx.textAlign = 'right'; ctx.fillStyle = acc; ctx.font = '700 ' + lay.qtySize + 'px ' + fam;
        ctx.fillText(q, R, base1);
        ctx.textAlign = 'left';
      }
      // примечание
      if (r.nt.length) {
        ctx.fillStyle = muted; ctx.font = 'italic 400 ' + lay.noteSize + 'px ' + fam;
        var ny = base1 + (r.nl.length - 1) * P + P * 0.8;
        r.nt.forEach(function (t, k) { ctx.fillText(t, lay.nameX, ny + k * P * 0.8); });
      }
      // разделитель
      if (sepLines) {
        ctx.strokeStyle = alpha(st.ink, 0.16); ctx.lineWidth = 2; ctx.setLineDash([3, 9]);
        ctx.beginPath(); ctx.moveTo(L, top + r.h - 6); ctx.lineTo(R, top + r.h - 6); ctx.stroke(); ctx.setLineDash([]);
      }
    });

    // комментарий
    if (pg.last && lay.footLines.length) {
      ctx.fillStyle = ink; ctx.font = '400 ' + lay.metaSize + 'px ' + fam; ctx.textAlign = 'left';
      var fy = pg.footY + P * 0.55;
      ctx.strokeStyle = alpha(acc, 0.8); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(L, pg.footY - 8); ctx.lineTo(L + 90, pg.footY - 8); ctx.stroke();
      lay.footLines.forEach(function (t, k) { ctx.fillText(t, L, fy + P * 0.5 + k * P * 0.92); });
    }

    // номер страницы
    if (lay.pages.length > 1) {
      ctx.fillStyle = muted; ctx.font = '400 ' + (lay.metaSize * 0.8) + 'px ' + fam; ctx.textAlign = 'right';
      ctx.fillText((pageIndex + 1) + ' / ' + lay.pages.length, R, H - lay.padBottom + 58);
    }

    drawDecoFront(ctx, st, H);
    void i;
  }

  /* ---------- публичное API ---------- */
  function ensureImgs(doc) {
    var map = {};
    var jobs = [];
    var clips = RZ.getClips ? RZ.getClips() : {};
    (doc.items || []).forEach(function (it) {
      if (it.icon && it.icon.t === 'i' && clips[it.icon.k]) {
        jobs.push(loadImg(clips[it.icon.k]).then(function (im) { map[it.icon.k] = im; }));
      }
    });
    return Promise.all(jobs).then(function () { return map; });
  }

  // Возвращает массив canvas (страницы) шириной px
  function renderPages(doc, st, font, opt, px, onlyFirst) {
    return Promise.all([ensureImgs(doc), RZ.loadFont(font)]).then(function (res) {
      var imgs = res[0];
      var probe = document.createElement('canvas').getContext('2d');
      var lay = layout(doc, st, font, opt, probe);
      var count = onlyFirst ? 1 : lay.pages.length;
      var out = [];
      for (var i = 0; i < count; i++) {
        var c = document.createElement('canvas');
        var sc = px / W0;
        c.width = Math.round(px); c.height = Math.round(lay.H * sc);
        var ctx = c.getContext('2d');
        ctx.scale(sc, sc);
        drawPage(ctx, lay, doc, i, imgs);
        out.push(c);
      }
      return { canvases: out, pages: lay.pages.length, ratio: lay.H / W0 };
    });
  }

  RZ.renderPages = renderPages;
  RZ.wrapText = wrap;
  RZ.qtyText = qtyText;
  RZ.EMOJI_FONT = EMOJI_FONT;
})();

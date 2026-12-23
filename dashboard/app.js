/* ==========================================================================
   OpenCCA - shared script (Solar / Diagnostics / Advanced)
   Plain ES5 + fetch. No modules, no build step. Chart.js 3.x/4.x optional.
   Append ?demo to any page URL to run on generated data (no device needed).
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- Configuration --------------------------------------------- */

  var CFG = {
    api: '/cgi-bin/api.cgi',
    load: '/cgi-bin/load.cgi',
    pollPanels: 10000,         // ms
    pollLoad: 3000,
    pollChart: 300000,
    pollToday: 60000,
    timeout: 30000,
    peakW: 0,                  // array nameplate in W (e.g. 20 * 400 = 8000). 0 = learn the highest total seen
    nightW: 5,                 // below this total the array is treated as idle
    faultGapMs: 20 * 3600000,  // silent this long while the rest produced = fault
    lowRatio: 0.7,             // a panel under 70% of its string median is flagged
    lowMinW: 20                // ...but only when the string median is above this
  };

  var DEMO = /[?&]demo\b/.test(location.search);
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Small helpers --------------------------------------------- */

  function $(id) { return document.getElementById(id); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function num(v) {
    if (v === null || v === undefined || v === '') { return null; }
    var n = parseFloat(v);
    return isFinite(n) ? n : null;
  }
  function fix(v, d) { return v === null || v === undefined ? '--' : Number(v).toFixed(d); }
  function setText(id, t) { var el = $(id); if (el && el.textContent !== t) { el.textContent = t; } }
  function median(a) {
    if (!a.length) { return 0; }
    var s = a.slice().sort(function (x, y) { return x - y; });
    var m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function setSel(id, val) {
    var el = $(id);
    if (!el) return;
    var s = String(val);
    for (var i = 0; i < el.options.length; i++) {
      if (el.options[i].value === s) { el.value = s; return; }
    }
  }

  function store(key, val) {
    try {
      if (val === undefined) { return localStorage.getItem('opencca.' + key); }
      localStorage.setItem('opencca.' + key, val);
    } catch (e) { /* private mode */ }
    return null;
  }

  function fmtDateEU(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    return m ? m[3] + '/' + m[2] : iso;
  }

  /* ---------- API -------------------------------------------------------- */

  // On a slow CCA an answer can take longer than the polling interval. Asking
  // again meanwhile only adds load, so callers share the request in progress.
  var inFlight = {};
  function api(view, extra, path) {
    if (DEMO) { return Promise.resolve(demoData(view, extra)); }
    var key = (path || CFG.api) + '|' + view + '|' + (extra || '');
    if (!inFlight[key]) {
      var end = function () { delete inFlight[key]; };
      inFlight[key] = apiText(view, extra, path);
      inFlight[key].then(end, end);
    }
    // parsed for each caller: nobody gets an object that another one changes
    return inFlight[key].then(function (s) { return JSON.parse(s); });
  }
  function apiText(view, extra, path) {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, CFG.timeout) : null;
    var url = (path || CFG.api) + '?view=' + encodeURIComponent(view);
    if (extra) { url += '&' + extra; }
    return fetch(url, {
      cache: 'no-store',
      signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      if (!r.ok) { throw new Error('HTTP ' + r.status); }
      return r.text();
    }).then(function (s) {
      // only now: an answer that stops halfway must time out too
      if (timer) { clearTimeout(timer); }
      return s;
    }, function (e) {
      if (timer) { clearTimeout(timer); }
      throw e;
    });
  }

  /* ---------- Toast ------------------------------------------------------ */

  var toastTimer = null;
  function toast(msg, kind, ms) {
    var el = $('toast');
    if (!el) { return; }
    el.textContent = msg;
    el.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, ms || 3200);
  }
  // After a reboot request: say it takes about two minutes, keep the message up,
  // and reload the page once the CCA answers again. Polling starts after 30 s so
  // the old system, still shutting down, is not mistaken for the new one.
  function waitReboot() {
    toast(t('reboot_wait'), 'info', 300000);
    setTimeout(function () {
      setInterval(function () {
        fetch(location.pathname + '?_=' + Date.now(), { cache: 'no-store', method: 'HEAD' })
          .then(function (r) { if (r && (r.ok || r.status === 401)) { location.reload(); } })
          .catch(function () { });
      }, 5000);
    }, 30000);
  }

  /* ---------- System (golden) backup progress --------------------------- */
  // After the wizard finishes (setup_done) or a LAN toggle, the CCA rebuilds the
  // golden backup — it compresses the whole firmware, so it takes a while. Poll
  // api.cgi?view=sysbackup and show a banner while it runs. Safe to call anytime:
  // if nothing is running the first poll stops the watcher.
  // The result stays on disk after the backup ends and every page reads it, so
  // it is announced once: "created" only to a browser that saw the backup
  // running, an error to anyone who has not been told yet. store('sysbk') holds
  // 'running', or the time stamp of the last result handled.
  var sysbkIv = null;
  function sysbkBanner() {
    var b = $('sysbk-banner');
    if (!b) {
      b = document.createElement('div');
      b.id = 'sysbk-banner';
      b.className = 'upd-banner';
      b.setAttribute('role', 'status');
      b.innerHTML = '<div class="upd-banner-txt"><b></b><span></span></div>';
      var m = document.querySelector('main') || document.body;
      m.insertBefore(b, m.firstChild);
    }
    b.querySelector('b').textContent = t('sysbk_running');
    b.querySelector('.upd-banner-txt span').textContent = t('sysbk_wait');
  }
  function sysbkClear() { var b = $('sysbk-banner'); if (b && b.parentNode) { b.parentNode.removeChild(b); } }
  function sysbkStop() { if (sysbkIv) { clearInterval(sysbkIv); sysbkIv = null; } }
  function watchBackup() {
    if (sysbkIv || DEMO) { return; }
    function tick() {
      api('sysbackup').then(function (d) {
        if (d && d.state === 'running') { store('sysbk', 'running'); sysbkBanner(); return; }
        sysbkStop(); sysbkClear();
        if (!d || (d.state !== 'done' && d.state !== 'error')) { return; }
        var seen = store('sysbk'), stamp = String(d.ts || '');
        store('sysbk', stamp);
        if (d.state === 'done') { if (seen === 'running') { toast(t('sysbk_done'), 'ok', 6000); } }
        else if (seen !== stamp) { toast(d.msg || t('sysbk_error'), 'error', 9000); }
      }).catch(function () { /* transient; keep polling */ });
    }
    tick();
    sysbkIv = setInterval(tick, 3000);
  }
  window.openccaWatchBackup = watchBackup;

  /* ---------- Number tween ---------------------------------------------- */

  var tweens = {};
  function tween(key, to, draw, ms) {
    var t = tweens[key] || (tweens[key] = { cur: null, raf: 0 });
    if (t.raf) { cancelAnimationFrame(t.raf); t.raf = 0; }
    if (REDUCED || t.cur === null || to === null || document.hidden) { t.cur = to; draw(to); return; }
    var from = t.cur, start = 0, dur = ms || 700;
    if (from === to) { draw(to); return; }
    function step(now) {
      if (!start) { start = now; }
      var p = clamp((now - start) / dur, 0, 1);
      var e = 1 - Math.pow(1 - p, 3);            // easeOutCubic
      t.cur = from + (to - from) * e;
      draw(t.cur);
      if (p < 1) { t.raf = requestAnimationFrame(step); } else { t.raf = 0; t.cur = to; draw(to); }
    }
    t.raf = requestAnimationFrame(step);
  }

  /* ---------- Colour scales --------------------------------------------- */

  // 0 -> red, 0.5 -> amber/yellow, 1 -> green
  function heat(r) { return 'hsl(' + Math.round(4 + clamp(r, 0, 1) * 141) + ',82%,48%)'; }
  // cool blue -> green -> amber -> hot red
  function thermal(r) { return 'hsl(' + Math.round(210 - clamp(r, 0, 1) * 206) + ',82%,50%)'; }

  var METRICS = {
    power: {
      unit: 'W', lo: 'low', hi: 'high',
      val: function (p) { return p.power; },
      text: function (v) { return String(Math.round(v)); },
      ratio: function (v, ctx) { return ctx.maxPower > 0 ? v / ctx.maxPower : 0; },
      color: heat
    },
    vin: {
      unit: 'V', lo: 'low', hi: 'high',
      val: function (p) { return p.vin; },
      text: function (v) { return v.toFixed(1); },
      ratio: function (v, ctx) { return ctx.maxVin > 0 ? (v / ctx.maxVin - 0.6) / 0.4 : 0; },
      color: heat
    },
    temp: {
      unit: '°C', lo: 'cool', hi: 'hot',
      val: function (p) { return p.temp; },
      text: function (v) { return String(Math.round(v)); },
      ratio: function (v) { return (v - 15) / 55; },          // 15 C .. 70 C
      color: thermal
    },
    rssi: {
      unit: 'RSSI', lo: 'weak', hi: 'strong',
      val: function (p) { return p.rssi; },
      text: function (v) { return String(Math.round(v)); },
      ratio: function (v) { return v / 255; },                // raw 0-255
      color: heat
    }
  };

  /* ======================================================================
     SOLAR PAGE
     ====================================================================== */

  var S = {
    panels: [],
    byLabel: {},
    ctx: { maxPower: 0, maxVin: 0, total: 0 },
    metric: store('metric') || 'power',
    gridSig: '',
    selected: null,
    search: '',
    lastOk: 0,
    failed: false,
    todayWh: null,
    todayUnsupported: false,
    charts: {},
    sun: { rise: '', set: '' },
    hist: false,
    histDates: [],
    histDate: '',
    histTimes: [],
    histTime: '',
    topo: []
  };
  if (!METRICS[S.metric]) { S.metric = 'power'; }
  S.tsort = (function () {
    var s = String(store('tsort') || 'label:1').split(':');
    return { k: s[0] || 'label', dir: s[1] === '-1' ? -1 : 1 };
  })();

  // "YYYY-MM-DD HH:MM" in the CCA's local time -> ms, or null
  function parseLocalTs(v) {
    var m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/.exec(String(v || ''));
    return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime() : null;
  }
  // short "when": 10:19 today, otherwise 14/12 10:19
  function fmtWhen(ms) {
    var d = new Date(ms), n = new Date();
    function p2(x) { return (x < 10 ? '0' : '') + x; }
    var hm = p2(d.getHours()) + ':' + p2(d.getMinutes());
    return d.toDateString() === n.toDateString() ? hm : p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + ' ' + hm;
  }
  // Outside daylight: before sunrise + 1 h or after sunset - 1 h, when the
  // gateway knows the sun times; otherwise trust the production level alone.
  function darkNow() {
    function mins(hm) { var m = /^(\d\d?):(\d\d)/.exec(hm || ''); return m ? +m[1] * 60 + +m[2] : null; }
    var r = mins(S.sun.rise), st = mins(S.sun.set);
    if (r === null || st === null) { return true; }
    var d = new Date(), now = d.getHours() * 60 + d.getMinutes();
    return now < r + 60 || now > st - 60;
  }

  function normalizePanels(data) {
    var arr = Array.isArray(data) ? data : (data && (data.panels || data.data)) || [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var d = arr[i] || {};
      var label = String(d.label || d.name || ('P' + (i + 1)));
      var m = /^([A-Za-z]+)\s*(\d+)$/.exec(label);
      var power = num(d.power);
      out.push({
        label: label,
        string: m ? m[1].toUpperCase() : '',
        index: m ? parseInt(m[2], 10) : i,
        power: power,
        vin: num(d.vin), vout: num(d.vout), iin: num(d.iin),
        temp: num(d.temp), rssi: num(d.rssi),
        pwm: num(d.pwm), status: num(d.status), flags: num(d.flags),
        brssi: num(d.brssi), id: num(d.id), plcrssi: num(d.plcrssi),
        serial: String(d.serial || '').replace(/[^0-9A-Fa-f]/g, '').toUpperCase(),
        online: power !== null && d.online !== false,
        lastSeen: parseLocalTs(d.last_seen),
        fault: false, standby: false,
        low: false, rank: null
      });
    }
    out.sort(function (a, b) {
      return a.string === b.string ? a.index - b.index : (a.string < b.string ? -1 : 1);
    });
    return out;
  }

  function analyse(panels) {
    var ctx = { maxPower: 0, maxVin: 0, total: 0, online: 0, tempSum: 0, tempN: 0, tempMax: null, best: null, low: [], off: [], strings: {}, order: [] };
    var i, p, s, arrLast = null;
    for (i = 0; i < panels.length; i++) {
      if (panels[i].lastSeen && (arrLast === null || panels[i].lastSeen > arrLast)) { arrLast = panels[i].lastSeen; }
    }
    for (i = 0; i < panels.length; i++) {
      p = panels[i];
      p.fault = false; p.standby = false;
      if (p.online && !(p.power >= 1) && arrLast !== null && (!p.lastSeen || arrLast - p.lastSeen > CFG.faultGapMs)) {
        p.online = false;
      }
      s = ctx.strings[p.string];
      if (!s) { s = ctx.strings[p.string] = { name: p.string, panels: [], total: 0, median: 0 }; ctx.order.push(p.string); }
      s.panels.push(p);
      if (!p.online) { ctx.off.push(p); continue; }
      ctx.online++;
      ctx.total += p.power;
      s.total += p.power;
      if (p.power > ctx.maxPower) { ctx.maxPower = p.power; ctx.best = p; }
      if (p.vin !== null && p.vin > ctx.maxVin) { ctx.maxVin = p.vin; }
      if (p.temp !== null) {
        ctx.tempSum += p.temp; ctx.tempN++;
        if (ctx.tempMax === null || p.temp > ctx.tempMax.temp) { ctx.tempMax = p; }
      }
    }
    for (i = 0; i < ctx.order.length; i++) {
      s = ctx.strings[ctx.order[i]];
      var vals = [];
      for (var j = 0; j < s.panels.length; j++) { if (s.panels[j].online) { vals.push(s.panels[j].power); } }
      s.median = median(vals);
      if (s.median >= CFG.lowMinW) {
        for (j = 0; j < s.panels.length; j++) {
          p = s.panels[j];
          if (p.online && p.power < s.median * CFG.lowRatio) {
            p.low = true;
            p.deficit = Math.round((1 - p.power / s.median) * 100);
            ctx.low.push(p);
          }
        }
      }
    }
    var ranked = panels.filter(function (x) { return x.online; }).sort(function (a, b) { return b.power - a.power; });
    for (i = 0; i < ranked.length; i++) { ranked[i].rank = i + 1; }
    ctx.night = ctx.total < CFG.nightW;

    // A silent panel is a fault only when it stopped producing well before the
    // rest of the array (dead for hours or days). When the whole array went
    // quiet together at dusk, the optimizers are simply asleep: standby.
    ctx.standby = [];
    for (i = 0; i < ctx.off.length; i++) {
      p = ctx.off[i];
      p.fault = arrLast !== null && (!p.lastSeen || arrLast - p.lastSeen > CFG.faultGapMs);
    }
    if (ctx.night && darkNow()) {
      ctx.standby = ctx.off.filter(function (x) { return !x.fault; });
      ctx.off = ctx.off.filter(function (x) { return x.fault; });
      for (i = 0; i < ctx.standby.length; i++) { ctx.standby[i].standby = true; }
    }
    return ctx;
  }

  /* ---------- Hero + stats ---------------------------------------------- */

  function peakW(total) {
    if (CFG.peakW > 0) { return CFG.peakW; }
    var seen = num(store('peakW')) || 0;
    if (total > seen) { seen = total; store('peakW', String(Math.round(total))); }
    return seen;
  }

  function fmtPower(w) {
    return w >= 1000 ? { v: (w / 1000).toFixed(2), u: 'kW' } : { v: String(Math.round(w)), u: 'W' };
  }

  function renderHero() {
    var c = S.ctx, n = S.panels.length;
    var peak = peakW(c.total);
    var ratio = peak > 0 ? clamp(c.total / peak, 0, 1) : 0;

    tween('total', c.total, function (v) {
      var f = fmtPower(v);
      setText('totalPower', f.v);
      setText('totalUnit', f.u);
    }, 900);

    $('gaugeArc').style.strokeDasharray = (ratio * 100).toFixed(1) + ' 100';
    document.documentElement.style.setProperty('--glow', ratio.toFixed(3));
    document.body.classList.toggle('is-night', c.night);

    var pill = $('statusPill');
    if (!n) { pill.className = 'status-pill bad'; pill.textContent = t('no_panel_data'); }
    else if (c.night) { pill.className = 'status-pill night'; pill.textContent = t('idle'); }
    else if (c.off.length || c.low.length) { pill.className = 'status-pill warn'; pill.textContent = t('producing_att'); }
    else { pill.className = 'status-pill ok'; pill.textContent = t('producing'); }

    var sub = $('heroSub');
    if (c.night) {
      sub.textContent = t('waiting');
    } else if (peak > 0) {
      var pf = fmtPower(peak);
      sub.innerHTML = '<b>' + Math.round(ratio * 100) + '%</b> ' + t('of_best', pf.v + ' ' + pf.u);
    } else {
      sub.innerHTML = '&nbsp;';
    }

    // stats
    setText('statActive', String(c.online));
    setText('statActiveOf', '/' + n);
    var faults = c.off.filter(function (p) { return p.fault; });
    setText('statActiveSub',
      faults.length && faults.length === c.off.length
        ? (faults.length === 1 ? t('down_one', faults[0].label) : t('down_many', faults.length))
        : c.off.length ? c.off.length + ' ' + t('not_reporting')
        : c.standby.length ? t('standby_night') : t('all_reporting'));

    var bestTile = document.querySelector('.stat.link-best');
    if (bestTile) { bestTile.classList.toggle('is-link', !!(c.best && !c.night)); }
    if (c.best && !c.night) {
      tween('best', c.best.power, function (v) { setText('statBest', String(Math.round(v))); });
      setText('statBestSub', t('panel') + ' ' + c.best.label);
    } else {
      setText('statBest', '--'); setText('statBestSub', ' ');
    }

    if (c.tempN) {
      tween('temp', c.tempSum / c.tempN, function (v) { setText('statTemp', v.toFixed(1)); });
      setText('statTempSub', t('max_on', Math.round(c.tempMax.temp), c.tempMax.label));
    } else {
      setText('statTemp', '--'); setText('statTempSub', ' ');
    }

    setText('gridMeta', n ? t('n_panels', n) : '');

    if (S.sun.rise) { setText('statSunrise', S.sun.rise); }
    if (S.sun.set) { setText('statSunset', S.sun.set); }
    var sunRow = $('sunRow');
    if (sunRow) { sunRow.hidden = !S.sun.rise; }
  }

  function renderInsight() {
    var c = S.ctx, el = $('insight'), txt = $('insightText');
    if (!S.panels.length) { el.hidden = true; return; }
    var html, kind;
    function names(list) {
      return list.slice(0, 4).map(function (p) { return '<b>' + esc(p.label) + '</b>'; }).join(', ') +
        (list.length > 4 ? ' +' + (list.length - 4) : '');
    }
    if (c.off.length) {
      kind = 'bad';
      var dead = c.off.filter(function (p) { return p.fault; });
      if (dead.length === c.off.length && dead.length === 1) {
        var d1 = dead[0], nm = '<b>' + esc(d1.label) + '</b>';
        html = d1.lastSeen ? t('silent_one', nm, fmtWhen(d1.lastSeen)) : t('silent_never', nm);
      } else if (dead.length === c.off.length) {
        html = t('silent_many', names(dead));
      } else {
        html = t('not_rep_insight', names(c.off));
      }
      if (c.low.length) { html += ' ' + t('below_median', names(c.low)); }
      if (c.standby.length) { html += ' ' + t('others_standby'); }
    } else if (c.low.length) {
      kind = 'warn';
      var worst = c.low.slice().sort(function (a, b) { return b.deficit - a.deficit; })[0];
      html = c.low.length === 1
        ? t('under_one', '<b>' + esc(worst.label) + '</b>', worst.deficit, esc(worst.string))
        : t('under_many', names(c.low), esc(worst.label), worst.deficit);
    } else if (c.night) {
      kind = '';
      html = t('idle_array');
    } else {
      kind = 'ok';
      var min = null;
      for (var i = 0; i < S.panels.length; i++) {
        if (S.panels[i].online && (min === null || S.panels[i].power < min)) { min = S.panels[i].power; }
      }
      var spread = c.maxPower > 0 ? Math.round((1 - min / c.maxPower) * 100) : 0;
      html = t('all_balanced', c.online, spread);
    }
    el.className = 'insight' + (kind ? ' ' + kind : '');
    txt.innerHTML = html;
    el.hidden = false;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  /* ---------- Panel grid ------------------------------------------------- */

  function buildGrid() {
    var c = S.ctx, root = $('strings');
    root.innerHTML = '';
    for (var i = 0; i < c.order.length; i++) {
      var s = c.strings[c.order[i]];
      var wrap = document.createElement('div');
      wrap.className = 'string';
      var head = document.createElement('div');
      head.className = 'string-head';
      head.innerHTML = '<h3>' + (s.name ? t('string_x', esc(s.name)) : t('panels')) + '</h3>' +
        '<span><b data-string-sum="' + esc(s.name) + '">--</b></span>';
      var grid = document.createElement('div');
      grid.className = 'string-grid';
      for (var j = 0; j < s.panels.length; j++) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'panel';
        b.setAttribute('data-label', s.panels[j].label);
        b.innerHTML = '<span class="panel-label"></span><span class="panel-val">--</span>' +
          '<span class="panel-unit"></span><i class="panel-bar"></i>';
        b.firstChild.textContent = s.panels[j].label;
        grid.appendChild(b);
      }
      wrap.appendChild(head);
      wrap.appendChild(grid);
      root.appendChild(wrap);
    }
  }

  function renderGrid() {
    var sig = S.panels.map(function (p) { return p.label; }).join('|');
    if (sig !== S.gridSig) { buildGrid(); S.gridSig = sig; }

    var m = METRICS[S.metric], c = S.ctx;
    var tiles = $('strings').querySelectorAll('.panel');
    for (var i = 0; i < tiles.length; i++) {
      var el = tiles[i], p = S.byLabel[el.getAttribute('data-label')];
      if (!p) { continue; }
      var v = p.online ? m.val(p) : null;
      var idle = S.metric === 'power' && c.night && p.online;
      var has = v !== null;
      var r = has ? clamp(m.ratio(v, c), 0, 1) : 0;

      el.classList.toggle('is-off', !p.online && !p.standby);
      el.classList.toggle('is-standby', !!p.standby);
      el.classList.toggle('is-fault', !p.online && p.fault);
      el.classList.toggle('is-idle', idle || (p.online && !has));
      el.classList.toggle('is-low', p.low);
      el.classList.toggle('is-selected', S.selected === p.label);
      el.style.setProperty('--c', has && !idle ? m.color(r) : 'transparent');
      el.style.setProperty('--f', has && !idle ? r.toFixed(3) : '0');
      el.children[1].textContent = p.standby ? '\u2013' : !p.online ? 'off' : has ? m.text(v) : '--';
      el.children[2].textContent = p.online ? m.unit : '';
      el.setAttribute('aria-label', t('panel') + ' ' + p.label + ', ' +
        (p.standby ? 'standby' : !p.online ? 'not reporting' : has ? m.text(v) + ' ' + m.unit : 'no value') +
        (p.low ? ', underperforming' : ''));
    }

    var sums = $('strings').querySelectorAll('[data-string-sum]');
    for (i = 0; i < sums.length; i++) {
      var s = c.strings[sums[i].getAttribute('data-string-sum')];
      if (s) { var f = fmtPower(s.total); sums[i].textContent = f.v + ' ' + f.u; }
    }

    var lg = $('legend');
    lg.classList.toggle('is-temp', S.metric === 'temp');
    setText('legendLo', t(m.lo));
    setText('legendHi', t(m.hi));

    var btns = $('metricSeg').querySelectorAll('button');
    for (i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-metric') === S.metric ? 'true' : 'false');
    }

    renderTable();
  }

  /* ---------- Panel table ----------------------------------------------- */

  var TCOLS = ['power', 'pct', 'vin', 'vout', 'iin', 'temp', 'rssi', 'rank', 'pwm', 'status', 'flags', 'brssi', 'id', 'plcrssi'];
  var TDEC = { pct: 0, vin: 1, vout: 1, iin: 2, temp: 1, rssi: 0, rank: 0, pwm: 0, status: 0, brssi: 0, id: 0, plcrssi: 0 };
  var tableHtml = '';

  function tval(p, k) {
    var c = S.ctx;
    if (k === 'label') { return null; }
    if (k === 'id') { return p.id; }
    if (k === 'rank') { return p.rank; }
    if (!p.online) { return null; }
    if (k === 'pct') { return !c.night && c.maxPower > 0 ? p.power / c.maxPower * 100 : null; }
    return p[k];
  }

  function tcell(p, k) {
    var v = tval(p, k);
    if (v === null || v === undefined) { return '--'; }
    if (k === 'power') { return fix(v, v < 100 ? 1 : 0); }
    if (k === 'flags') { return '0x' + (v >>> 0).toString(16).toUpperCase(); }
    return fix(v, TDEC[k]);
  }

  function renderTable() {
    var body = $('ptableBody');
    if (!body || !S.panels.length) { return; }
    var c = S.ctx, st = S.tsort, q = S.search.toLowerCase(), i, j;

    var rows = S.panels.filter(function (p) { return !q || p.label.toLowerCase().indexOf(q) >= 0; });
    if (st.k === 'label') {
      if (st.dir < 0) { rows.reverse(); }
    } else {
      rows.sort(function (a, b) {
        var x = tval(a, st.k), y = tval(b, st.k);
        if (x === null) { return y === null ? 0 : 1; }   // empty cells always last
        if (y === null) { return -1; }
        return (x - y) * st.dir;
      });
    }

    var extra = S.panels.some(function (p) { return p.pwm !== null || p.status !== null || p.id !== null; });
    $('ptable').classList.toggle('no-extra', !extra);

    var html = '';
    for (i = 0; i < rows.length; i++) {
      var p = rows[i];
      var r = p.online && c.maxPower > 0 ? clamp(p.power / c.maxPower, 0, 1) : 0;
      var cls = [];
      if (!p.online) { cls.push(p.standby ? 'is-standby' : 'is-off'); }
      if (p.fault && !p.online) { cls.push('is-fault'); }
      if (p.low) { cls.push('is-low'); }
      html += '<tr tabindex="0" data-label="' + esc(p.label) + '"' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + '>' +
        '<td class="txt"><i class="ptable-dot" style="--c:' + (p.online && !c.night ? heat(r) : 'transparent') + '"></i>' + esc(p.label) + '</td>';
      for (j = 0; j < TCOLS.length; j++) {
        var k = TCOLS[j];
        if (k === 'power') {
          html += '<td class="pw" style="--f:' + (c.night ? 0 : r).toFixed(3) + '">' + (p.online ? tcell(p, k) : p.standby ? '\u2013' : esc(t('off'))) + '</td>';
        } else {
          html += '<td' + (j >= 8 ? ' class="x"' : '') + '>' + tcell(p, k) + '</td>';
        }
      }
      html += '<td class="ser">' + (p.serial ? esc(p.serial) : '--') + '</td></tr>';
    }
    if (!rows.length) { html = '<tr class="ptable-empty"><td colspan="16">--</td></tr>'; }

    // rebuild only on content change so hover, focus and scroll survive the 10 s poll
    if (html !== tableHtml) {
      var focused = document.activeElement && document.activeElement.parentNode === body
        ? document.activeElement.getAttribute('data-label') : null;
      body.innerHTML = html;
      tableHtml = html;
      if (focused) {
        for (i = 0; i < body.children.length; i++) {
          if (body.children[i].getAttribute('data-label') === focused) { body.children[i].focus(); break; }
        }
      }
    }
    for (i = 0; i < body.children.length; i++) {
      body.children[i].classList.toggle('is-selected', body.children[i].getAttribute('data-label') === S.selected);
    }

    var ths = $('ptableHead').children;
    for (i = 0; i < ths.length; i++) {
      var on = ths[i].getAttribute('data-sort') === st.k;
      ths[i].setAttribute('aria-sort', on ? (st.dir > 0 ? 'ascending' : 'descending') : 'none');
    }
    setText('tableMeta', rows.length === S.panels.length ? t('n_panels', rows.length) : rows.length + '/' + S.panels.length);
  }

  function bindTable() {
    var head = $('ptableHead'), body = $('ptableBody');
    if (!head || !body) { return; }

    function sortBy(th) {
      var k = th && th.getAttribute('data-sort');
      if (!k) { return; }
      // numbers start high-to-low, the label column starts A-Z
      S.tsort = { k: k, dir: S.tsort.k === k ? -S.tsort.dir : (k === 'label' ? 1 : -1) };
      store('tsort', S.tsort.k + ':' + S.tsort.dir);
      renderTable();
    }
    for (var i = 0; i < head.children.length; i++) { head.children[i].tabIndex = 0; }
    head.addEventListener('click', function (e) { sortBy(e.target); });
    head.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sortBy(e.target); }
    });

    function pick(e) {
      var tr = e.target;
      while (tr && tr !== body && tr.tagName !== 'TR') { tr = tr.parentNode; }
      var label = tr && tr !== body ? tr.getAttribute('data-label') : null;
      if (label) { openSheet(label); }
    }
    body.addEventListener('click', pick);
    body.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); }
    });
  }

  /* ---------- Panel search ----------------------------------------------- */

  function filterPanels() {
    var q = S.search.toLowerCase();
    var tiles = $('strings').querySelectorAll('.panel');
    for (var i = 0; i < tiles.length; i++) {
      var label = tiles[i].getAttribute('data-label') || '';
      tiles[i].style.display = !q || label.toLowerCase().indexOf(q) >= 0 ? '' : 'none';
    }
    var strings = $('strings').querySelectorAll('.string');
    for (i = 0; i < strings.length; i++) {
      var visible = strings[i].querySelectorAll('.panel[style=""], .panel:not([style])');
      var hidden = strings[i].querySelectorAll('.panel[style*="none"]');
      strings[i].style.display = hidden.length === strings[i].querySelectorAll('.panel').length ? 'none' : '';
    }
  }

  /* ---------- Detail sheet ---------------------------------------------- */

  var lastFocus = null;

  function openSheet(label) {
    if (!S.byLabel[label]) { return; }
    if (!S.selected) { lastFocus = document.activeElement; }
    S.selected = label;
    renderSheet();
    renderGrid();
    $('sheet').setAttribute('aria-hidden', 'false');
    document.body.classList.add('sheet-open');
    $('sheetClose').focus();
  }

  function closeSheet() {
    if (!S.selected) { return; }
    S.selected = null;
    $('sheet').setAttribute('aria-hidden', 'true');
    document.body.classList.remove('sheet-open');
    renderGrid();
    if (lastFocus && lastFocus.focus) { lastFocus.focus(); }
  }

  function stepSheet(dir) {
    if (!S.selected || !S.panels.length) { return; }
    var i = S.panels.indexOf(S.byLabel[S.selected]);
    var n = S.panels.length;
    S.selected = S.panels[(i + dir + n) % n].label;
    renderSheet();
    renderGrid();
  }

  function renderSheet() {
    var p = S.byLabel[S.selected], c = S.ctx;
    if (!p) { return; }
    var ratio = p.online && c.maxPower > 0 ? clamp(p.power / c.maxPower, 0, 1) : 0;

    var chip = $('sheetChip');
    chip.textContent = p.label;
    chip.style.setProperty('--c', p.online && !c.night ? heat(ratio) : 'transparent');

    setText('sheetPower', p.online ? fix(p.power, p.power < 100 ? 1 : 0) : '--');
    var ser = $('sheetSerial');
    if (ser) { ser.hidden = !p.serial; ser.textContent = p.serial ? t('serial') + ' ' + p.serial : ''; }
    setText('sheetSub', p.standby ? t('standby_long')
      : !p.online ? t('not_rep_long') + (p.fault && p.lastSeen ? ' \u00b7 ' + t('last_output', fmtWhen(p.lastSeen)) : '')
      : p.low ? t('underp_detail', p.deficit, p.string)
      : c.night ? t('idle')
      : (p.string ? t('string_x', p.string) + ' - ' : '') + t('operating'));

    var meter = $('sheetMeter');
    meter.className = 'meter' + (p.standby ? '' : !p.online ? ' bad' : p.low ? ' warn' : '');
    meter.firstElementChild.style.width = (c.night ? 0 : ratio * 100).toFixed(1) + '%';
    setText('sheetPct', p.online && !c.night ? Math.round(ratio * 100) + '%' : '--');

    setText('dVin', fix(p.vin, 1));
    setText('dVout', fix(p.vout, 1));
    setText('dIin', fix(p.iin, 2));
    setText('dTemp', fix(p.temp, 1));
    setText('dRssi', p.rssi === null ? '--' : String(Math.round(p.rssi)));
    setText('dRank', p.rank ? String(p.rank) : '--');
    setText('dRankOf', p.rank ? '/' + c.online : '');

    var level = p.rssi === null ? 0 : Math.ceil(clamp(p.rssi / 255, 0, 1) * 4);
    var bars = $('dBars').children;
    for (var i = 0; i < bars.length; i++) { bars[i].className = i < level ? 'on' : ''; }

    var hasExtra = p.pwm !== null || p.status !== null || p.id !== null;
    var extraEl = $('detailExtra');
    if (extraEl) { extraEl.hidden = !hasExtra; }

    setText('dPwm', p.pwm === null ? '--' : String(Math.round(p.pwm)));
    setText('dStatus', p.status === null ? '--' : String(Math.round(p.status)));
    setText('dFlags', p.flags === null ? '--' : '0x' + (p.flags >>> 0).toString(16).toUpperCase());
    setText('dBrssi', p.brssi === null ? '--' : String(Math.round(p.brssi)));
    setText('dId', p.id === null ? '--' : String(Math.round(p.id)));
    setText('dPlcrssi', p.plcrssi === null ? '--' : String(Math.round(p.plcrssi)));

    var blevel = p.brssi === null ? 0 : Math.ceil(clamp(p.brssi / 255, 0, 1) * 4);
    var bbars = $('dBBars');
    if (bbars) { for (i = 0; i < bbars.children.length; i++) { bbars.children[i].className = i < blevel ? 'on' : ''; } }
  }

  function bindSheet() {
    $('strings').addEventListener('click', function (e) {
      var t = e.target;
      while (t && t !== this && !(t.classList && t.classList.contains('panel'))) { t = t.parentNode; }
      if (t && t !== this) { openSheet(t.getAttribute('data-label')); }
    });
    $('sheetBackdrop').addEventListener('click', closeSheet);
    $('sheetClose').addEventListener('click', closeSheet);
    $('sheetPrev').addEventListener('click', function () { stepSheet(-1); });
    $('sheetNext').addEventListener('click', function () { stepSheet(1); });
    document.addEventListener('keydown', function (e) {
      if (!S.selected) { return; }
      if (e.key === 'Escape') { closeSheet(); }
      else if (e.key === 'ArrowLeft') { stepSheet(-1); }
      else if (e.key === 'ArrowRight') { stepSheet(1); }
    });

    // swipe down to dismiss, swipe sideways to change panel
    var sheet = $('sheet'), x0 = 0, y0 = 0, dy = 0, dx = 0, drag = false;
    sheet.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { return; }
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = dy = 0;
      drag = sheet.scrollTop <= 0;
    }, { passive: true });
    sheet.addEventListener('touchmove', function (e) {
      if (!drag) { return; }
      dx = e.touches[0].clientX - x0;
      dy = e.touches[0].clientY - y0;
      if (dy > 0 && dy > Math.abs(dx) && window.innerWidth < 720) {
        sheet.style.transition = 'none';
        sheet.style.transform = 'translateY(' + dy + 'px)';
      }
    }, { passive: true });
    sheet.addEventListener('touchend', function () {
      if (!drag) { return; }
      drag = false;
      sheet.style.transition = '';
      sheet.style.transform = '';
      if (dy > 90 && dy > Math.abs(dx)) { closeSheet(); }
      else if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) { stepSheet(dx < 0 ? 1 : -1); }
    });
  }

  /* ---------- Charts ----------------------------------------------------- */

  function chartReady() {
    return window.Chart && parseInt(String(window.Chart.version || '0').split('.')[0], 10) >= 3;
  }

  function chartDefaults() {
    var C = window.Chart;
    C.defaults.color = '#8b95ae';
    C.defaults.borderColor = 'rgba(255,255,255,.06)';
    C.defaults.font.family = getComputedStyle(document.body).fontFamily;
    C.defaults.font.size = 11;
    C.defaults.animation.duration = REDUCED ? 0 : 700;
  }

  function tooltipStyle(labelFn) {
    return {
      backgroundColor: '#1d2542', borderColor: 'rgba(255,255,255,.14)', borderWidth: 1,
      titleColor: '#8b95ae', bodyColor: '#e9edf7', padding: 10, displayColors: false,
      bodyFont: { size: 14, weight: 'bold' },
      callbacks: { label: labelFn }
    };
  }

  function fmtKwh(wh) { return wh >= 100000 ? Math.round(wh / 1000) + ' kWh' : (wh / 1000).toFixed(1) + ' kWh'; }

  function renderWeek(data) {
    var labels = ((data && data.labels) || []).map(fmtDateEU);
    // null = no data for that day (history starts later): no bar, left out of the average
    var values = ((data && data.values) || []).map(function (v) { return num(v); });
    var n = values.length;

    if (n) {
      var sum = 0, have = 0;
      for (var i = 0; i < n; i++) { if (values[i] !== null) { sum += values[i]; have++; } }
      // while the CCA is still reading its history some days are missing: no
      // number is better than one that is too low
      var part = !!(data && data.pending);
      if (values[n - 1] !== null || !part) {
        S.todayWh = values[n - 1] || 0;
        tween('today', S.todayWh / 1000, function (v) { setText('statToday', v.toFixed(1)); });
      }
      setText('weekTotal', part ? '--' : fmtKwh(sum));
      setText('weekAvg', have && !part ? fmtKwh(sum / have) : '--');
      if (values[n - 1] !== null && n > 1 && values[n - 2] > 0) {
        var d = Math.round((values[n - 1] / values[n - 2] - 1) * 100);
        setText('statTodaySub', (d >= 0 ? '+' : '') + d + '% ' + t('vs_yesterday'));
      } else {
        setText('statTodaySub', ' ');
      }
    }

    if (!chartReady()) {
      $('weekBox').hidden = true;
      var note = $('weekNote');
      note.hidden = false;
      note.textContent = n
        ? labels.map(function (l, i) { return l + ': ' + (values[i] === null ? '--' : fmtKwh(values[i])); }).join('  ·  ')
        : t('no_history');
      return;
    }

    var kwh = values.map(function (v) { return v === null ? null : v / 1000; });
    var colors = values.map(function (v, i) { return i === n - 1 ? '#ffb300' : 'rgba(0,230,118,.55)'; });
    var ch = S.charts.week;
    if (ch) {
      ch.data.labels = labels;
      ch.data.datasets[0].data = kwh;
      ch.data.datasets[0].backgroundColor = colors;
      ch.update();
      return;
    }
    chartDefaults();
    S.charts.week = new window.Chart($('weekChart'), {
      type: 'bar',
      data: { labels: labels, datasets: [{ data: kwh, backgroundColor: colors, borderRadius: 6, borderSkipped: false, maxBarThickness: 44 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: tooltipStyle(function (c) { return c.parsed.y.toFixed(2) + ' kWh'; })
        },
        scales: {
          x: { grid: { display: false }, border: { display: false } },
          y: { beginAtZero: true, border: { display: false }, ticks: { maxTicksLimit: 5, callback: function (v) { return v + ' kWh'; } } }
        }
      }
    });
  }

  function renderToday(data) {
    var labels = (data && data.labels) || [];
    var values = ((data && data.values) || []).map(function (v) { return num(v) || 0; });
    if (!labels.length || !chartReady()) { $('todayCard').hidden = true; return; }
    $('todayCard').hidden = false;

    var peak = Math.max.apply(null, values);
    var pf = fmtPower(peak);
    setText('todayPeak', pf.v + ' ' + pf.u + ' ' + t('peak_at') + ' ' + labels[values.indexOf(peak)]);

    var ch = S.charts.today;
    if (ch) {
      ch.data.labels = labels;
      ch.data.datasets[0].data = values;
      ch.update('none');
      return;
    }
    chartDefaults();
    S.charts.today = new window.Chart($('todayChart'), {
      type: 'line',
      data: {
        labels: labels,
        datasets: [{
          data: values, borderColor: '#ffb300', borderWidth: 2, tension: 0.35,
          pointRadius: 0, pointHitRadius: 12, pointHoverRadius: 4, pointHoverBackgroundColor: '#ffb300',
          fill: true,
          backgroundColor: function (c) {
            var a = c.chart.chartArea;
            if (!a) { return 'rgba(255,179,0,.15)'; }
            var g = c.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom);
            g.addColorStop(0, 'rgba(255,179,0,.38)');
            g.addColorStop(1, 'rgba(255,179,0,0)');
            return g;
          }
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: tooltipStyle(function (c) { var f = fmtPower(c.parsed.y); return f.v + ' ' + f.u; })
        },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 6, maxRotation: 0 } },
          y: { beginAtZero: true, border: { display: false }, ticks: { maxTicksLimit: 5, callback: function (v) { return v >= 1000 ? (v / 1000) + ' kW' : v + ' W'; } } }
        }
      }
    });
  }

  /* ---------- Polling ---------------------------------------------------- */

  function loadPanels() {
    return api('panels').then(function (data) {
      S.panels = mergeTopo(normalizePanels(data));
      S.byLabel = {};
      for (var i = 0; i < S.panels.length; i++) { S.byLabel[S.panels[i].label] = S.panels[i]; }
      if (data && data.timestamp) {
        var p = data.timestamp.split(/[- :]/);
        S.dataTs = new Date(+p[0], p[1]-1, +p[2], +p[3], +p[4], +p[5]).getTime();
        var ageMin = (Date.now() - S.dataTs) / 60000;
        if (ageMin > 15) { for (var j = 0; j < S.panels.length; j++) S.panels[j].online = false; }
      }
      S.ctx = analyse(S.panels);
      S.lastOk = Date.now();
      if (S.failed) { S.failed = false; toast(t('conn_restored'), 'ok'); }
      doneLoading();
      if ($('totalPower')) { renderHero(); }
      if ($('insight')) { renderInsight(); }
      if ($('strings')) { renderGrid(); }
      if (S.selected) { if (S.byLabel[S.selected]) { renderSheet(); } else { closeSheet(); } }
      if (S.openOnLoad && S.byLabel[S.openOnLoad]) { openSheet(S.openOnLoad); }
      S.openOnLoad = null;
    }).catch(function () {
      var first = loadFailed();
      if (!S.failed) { S.failed = true; if (!first) { toast(t('gw_not_responding'), 'bad'); } }
    }).then(tickLive);
  }

  function loadWeek() {
    return api('chart').then(function (d) {
      // the CCA is still reading its history: ask again soon, and keep the
      // spinner until there is something to show
      if (d && d.pending) {
        clearTimeout(S.weekRetry);
        S.weekRetry = setTimeout(loadWeek, 3000);
        if (!(d.values || []).some(function (v) { return v > 0; })) { return; }
      }
      $('weekSpin').hidden = true; renderWeek(d);
    }).catch(function () {
      $('weekSpin').hidden = true;
      if (!S.charts.week) {
        $('weekBox').hidden = true;
        $('weekNote').hidden = false;
        $('weekNote').textContent = t('history_unavail');
      }
    });
  }

  function loadToday() {
    if (S.todayUnsupported) { return; }
    api('today').then(renderToday).catch(function () {
      // endpoint not implemented on this firmware: hide the card and stop asking
      S.todayUnsupported = true;
      $('todayCard').hidden = true;
    });
  }

  function setLive() { S.lastOk = Date.now(); if (S.failed) { S.failed = false; } }

  function tickLive() {
    var el = $('live');
    if (!el) { return; }
    var age = S.lastOk ? Math.round((Date.now() - S.lastOk) / 1000) : null;
    // pre: words dropped on narrow screens (the dot colour carries the state);
    // txt: the part always shown.
    var cls, txt, pre = '';
    if (DEMO) { cls = 'is-demo'; txt = t('demo_data'); }
    else if (age === null) { cls = S.failed ? 'is-down' : ''; txt = t(S.failed ? 'offline' : 'connecting'); }
    else if (S.failed || age * 1000 > CFG.pollPanels * 3) { cls = S.failed ? 'is-down' : 'is-stale'; pre = t('last_data'); txt = fmtAge(age); }
    else if (S.dataTs && (Date.now() - S.dataTs) > 900000) { cls = 'is-stale'; pre = t('last_reading'); txt = new Date(S.dataTs).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}); }
    else { cls = 'is-live'; txt = age < 3 ? t('live') : t('live') + ' · ' + fmtAge(age); }
    el.className = 'live ' + cls;
    el.title = pre ? pre + ' ' + txt : txt;
    var lt = $('liveText');
    if (lt) {
      var html = (pre ? '<span class="live-pre">' + esc(pre) + ' </span>' : '') + esc(txt);
      if (lt.innerHTML !== html) lt.innerHTML = html;
    }
  }
  // Elapsed time for install/backup phases: seconds up to a minute, then minutes.
  function fmtDur(s) { s = Math.max(0, Math.round(s)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + ('0' + s % 60).slice(-2) + 's'; }
  function fmtAge(s) { return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm' : Math.floor(s / 3600) + 'h'; }

  function every(fn, ms) {
    // setInterval that sleeps while the tab is hidden and refreshes on return
    var id = setInterval(function () { if (!document.hidden) { fn(); } }, ms);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { fn(); } });
    return id;
  }

  /* ---------- Topology (all panels including offline) --------------------- */

  function loadTopology() {
    api('topology').then(function (data) {
      var arr = Array.isArray(data) ? data : [];
      var panels = [];
      for (var i = 0; i < arr.length; i++) {
        if (arr[i] && (arr[i].type === 2 || arr[i].type === '2')) {
          panels.push({ label: arr[i].label || '', serial: arr[i].serial || '', mp: parseInt(arr[i].MP || '0', 10) });
        }
      }
      S.topo = panels;
    }).catch(function () {});
  }

  function mergeTopo(panels) {
    if (!S.topo.length) { return panels; }
    var byLabel = {};
    for (var i = 0; i < panels.length; i++) { byLabel[panels[i].label] = true; }
    var merged = panels.slice();
    for (i = 0; i < S.topo.length; i++) {
      if (!byLabel[S.topo[i].label]) {
        var m = /^([A-Za-z]+)\s*(\d+)$/.exec(S.topo[i].label);
        merged.push({
          label: S.topo[i].label,
          string: m ? m[1].toUpperCase() : '',
          index: m ? parseInt(m[2], 10) : 999,
          power: null, vin: null, vout: null, iin: null, temp: null, rssi: null,
          pwm: null, status: null, flags: null, brssi: null, id: null, plcrssi: null,
          serial: String(S.topo[i].serial || '').replace(/[^0-9A-Fa-f]/g, '').toUpperCase(),
          online: false, lastSeen: null, fault: false, standby: false, low: false, rank: null
        });
      }
    }
    merged.sort(function (a, b) {
      return a.string === b.string ? a.index - b.index : (a.string < b.string ? -1 : 1);
    });
    return merged;
  }

  function doRescan() {
    toast(t('scanning'), 'info');
    fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'action=rescan&confirm=YES' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.ok) {
          toast(d.message || t('done'), 'ok');
          loadTopology();
          setTimeout(loadPanels, 500);
        } else {
          toast(d.error || d.message || t('rescan_failed'), 'error');
        }
      })
      .catch(function () { toast(t('rescan_failed'), 'error'); });
  }

  /* ---------- Sunrise/sunset --------------------------------------------- */

  function loadSun() {
    api('status').then(function (d) {
      if (d && d.sun) {
        S.sun.rise = d.sun.rise || '';
        S.sun.set = d.sun.set || '';
      }
      setLive();
    }).catch(function () {});
  }

  /* ---------- History navigation ---------------------------------------- */

  function enterHistory() {
    S.hist = true;
    var bar = $('histBar');
    if (bar) { bar.hidden = false; }
    var live = $('liveBtn');
    if (live) { live.hidden = false; }
    var pill = $('statusPill');
    if (pill) { pill.className = 'status-pill hist'; pill.textContent = 'Historical'; }
  }

  function exitHistory() {
    S.hist = false;
    S.histDate = ''; S.histTime = '';
    var bar = $('histBar');
    if (bar) { bar.hidden = true; }
    var live = $('liveBtn');
    if (live) { live.hidden = true; }
    var sel = $('histDateSel');
    if (sel) { sel.value = ''; }
    var tsel = $('histTimeSel');
    if (tsel) { tsel.innerHTML = '<option value="">--:--</option>'; }
    loadPanels();
  }

  function loadHistDates() {
    api('history').then(function (d) {
      if (d && d.pending) { setTimeout(loadHistDates, 5000); }
      // the list is being used: do not rebuild it under the user
      if (S.histDate) { return; }
      S.histDates = (d && d.dates) || [];
      var sel = $('histDateSel');
      if (!sel) { return; }
      sel.innerHTML = '<option value="">Select date</option>';
      for (var i = S.histDates.length - 1; i >= 0; i--) {
        var o = document.createElement('option');
        o.value = S.histDates[i]; o.textContent = fmtDateEU(S.histDates[i]);
        sel.appendChild(o);
      }
    }).catch(function () {});
  }

  function loadHistTimes(date) {
    S.histDate = date;
    api('history', 'date=' + encodeURIComponent(date)).then(function (d) {
      S.histTimes = (d && d.times) || [];
      var sel = $('histTimeSel');
      if (!sel) { return; }
      sel.innerHTML = '';
      for (var i = 0; i < S.histTimes.length; i++) {
        var o = document.createElement('option');
        o.value = S.histTimes[i]; o.textContent = S.histTimes[i];
        sel.appendChild(o);
      }
      if (S.histTimes.length) {
        sel.value = S.histTimes[S.histTimes.length - 1];
        loadHistPanels(date, sel.value);
      }
    }).catch(function () {});
  }

  function loadHistPanels(date, time) {
    S.histTime = time;
    api('history', 'date=' + encodeURIComponent(date) + '&time=' + encodeURIComponent(time)).then(function (data) {
      S.panels = normalizePanels(data);
      S.byLabel = {};
      for (var i = 0; i < S.panels.length; i++) { S.byLabel[S.panels[i].label] = S.panels[i]; }
      S.ctx = analyse(S.panels);
      renderHero();
      renderInsight();
      renderGrid();
      if (S.selected) { if (S.byLabel[S.selected]) { renderSheet(); } else { closeSheet(); } }
      var pill = $('statusPill');
      if (pill) { pill.className = 'status-pill hist'; pill.textContent = fmtDateEU(date) + ' ' + time; }
    }).catch(function () {
      toast('History data unavailable', 'bad');
    });
  }

  function bindHistory() {
    var dateEl = $('histDateSel');
    var timeEl = $('histTimeSel');
    var liveBtn = $('liveBtn');
    var toggle = $('histToggle');

    if (toggle) {
      toggle.addEventListener('click', function () {
        if (S.hist) { exitHistory(); }
        else {
          var bar = $('histBar');
          if (bar) { bar.hidden = !bar.hidden; }
        }
      });
    }

    if (dateEl) {
      dateEl.addEventListener('change', function () {
        if (!dateEl.value) { return; }
        enterHistory();
        loadHistTimes(dateEl.value);
      });
    }
    if (timeEl) {
      timeEl.addEventListener('change', function () {
        if (!timeEl.value || !S.histDate) { return; }
        loadHistPanels(S.histDate, timeEl.value);
      });
    }
    if (liveBtn) {
      liveBtn.addEventListener('click', exitHistory);
    }
  }

  /* ---------- System overview (meter + inverter/battery) --------------- */

  var SYS = { meter: null, inv: null, unsupported: false };

  function setFlowLine(id, active, color, reverse, watts) {
    var el = $(id);
    if (!el) return;
    if (!active) {
      el.classList.remove('active', 'reverse');
      return;
    }
    el.style.color = color;
    var grad = $(id + 'Grad');
    var stops = grad ? grad.getElementsByTagName('stop') : [];
    if (stops.length > 1) {
      stops[0].setAttribute('stop-color', color);
      stops[1].setAttribute('stop-color', color);
      stops[0].setAttribute('stop-opacity', reverse ? '.3' : '1');
      stops[1].setAttribute('stop-opacity', reverse ? '1' : '.3');
    } else {
      el.setAttribute('stroke', color);
    }
    var dots = el.querySelector('.flow-dots');
    if (dots) {
      var w = Math.abs(watts || 0);
      dots.style.animationDuration = (2.2 - clamp(w / 4000, 0, 1) * 1.5).toFixed(2) + 's';
    }
    el.classList.add('active');
    if (reverse) el.classList.add('reverse');
    else el.classList.remove('reverse');
  }

  function renderFlow() {
    var card = $('flowCard');
    if (!card) return;
    var m = SYS.meter, s = SYS.inv;
    if (!m && !s) { card.hidden = true; return; }
    card.hidden = false;

    var pvW = 0, consW = 0, gridW = 0, batW = 0, batSoc = null;

    if (s) {
      pvW = (num(s.PV_Power1) || 0) + (num(s.PV_Power2) || 0);
      if (pvW < 1 && S.ctx && S.ctx.total > 0) pvW = S.ctx.total;
      gridW = num(s.Grid_ImportPower) || 0;
      batW = num(s.Bat1_ChargePower) || 0;
      batSoc = num(s.Bat1_SOC);
    }
    if (m) {
      consW = num(m.TotalSysPowW) || 0;
      // A meter on the grid connection wins over the inverter. Here < 0 is buying.
      if (num(m.GridW) !== null) { gridW = num(m.GridW); }
    }

    var solarNode = document.querySelector('.fn-solar');
    var homeNode = document.querySelector('.fn-home');
    var gridNode = document.querySelector('.fn-grid');
    var batNode = document.querySelector('.fn-bat');
    var hub = document.querySelector('.flow-hub');

    var hasMeter = !!m && num(m.TotalSysPowW) !== null;
    var hasBat = batSoc !== null;
    var hide = [
      [homeNode, 'fTrackHome', 'fLineHome', hasMeter],
      [batNode,  'fTrackBat',  'fLineBat',  hasBat]
    ];
    for (var i = 0; i < hide.length; i++) {
      var vis = hide[i][3] ? '' : 'none';
      if (hide[i][0]) hide[i][0].style.display = vis;
      var tr = $(hide[i][1]); if (tr) tr.style.display = vis;
      var ln = $(hide[i][2]); if (ln) ln.style.display = vis;
    }
    var svg = card.querySelector('.flow-svg');
    if (svg) svg.setAttribute('viewBox', '0 0 360 ' + (hasBat ? 384 : 280));

    var anyActive = pvW > 0 || consW > 0 || gridW !== 0 || batW !== 0;
    if (hub) hub.classList.toggle('active', anyActive);

    if (solarNode) solarNode.classList.toggle('glow', pvW > 5);
    if (homeNode) homeNode.classList.toggle('glow', consW > 5);
    if (gridNode) {
      gridNode.classList.toggle('glow', Math.abs(gridW) > 5);
      gridNode.classList.toggle('export', gridW > 5);
    }
    if (batNode) {
      batNode.classList.toggle('glow', Math.abs(batW) > 5);
      batNode.classList.toggle('discharge', batW < -5);
      batNode.classList.toggle('low', batSoc !== null && batSoc < 15);
    }

    setFlowLine('fLineSolar', pvW > 5, '#ffb300', false, pvW);
    setFlowLine('fLineHome', consW > 5, '#e9edf7', false, consW);
    setFlowLine('fLineGrid', Math.abs(gridW) > 5,
      gridW < 0 ? '#448aff' : '#00e676',
      gridW > 0, gridW);
    setFlowLine('fLineBat', Math.abs(batW) > 5,
      batW > 0 ? '#00e676' : '#ffab40',
      batW < 0, batW);

    var pv = fmtPower(pvW);
    setText('fSolarV', pv.v + ' ' + pv.u);
    setText('fSolarS', pvW > 5 ? t('producing') : t('solar'));

    var co = fmtPower(Math.abs(consW));
    setText('fHomeV', co.v + ' ' + co.u);
    setText('fHomeS', t('home'));

    var gf = fmtPower(Math.abs(gridW));
    setText('fGridV', gf.v + ' ' + gf.u);
    setText('fGridS', gridW < -5 ? t('importing') : gridW > 5 ? t('exporting') : t('grid'));

    var fill = $('fBatFill');
    if (batSoc !== null) {
      var bf = fmtPower(Math.abs(batW));
      var batText = Math.round(batSoc) + '%';
      if (Math.abs(batW) > 5) batText += ' · ' + bf.v + ' ' + bf.u;
      setText('fBatV', batText);
      setText('fBatS', batW > 5 ? t('charging') : batW < -5 ? t('discharging') : t('battery'));

      if (fill) {
        var h = Math.max(clamp(batSoc / 100, 0, 1) * 19, 1.5);
        fill.setAttribute('height', h.toFixed(1));
        fill.setAttribute('y', (10.5 - h).toFixed(1));
      }
    } else {
      setText('fBatV', '--');
      setText('fBatS', t('battery'));
      if (fill) {
        fill.setAttribute('height', '0');
        fill.setAttribute('y', '10.5');
      }
    }
  }

  function renderSystem() {
    var card = $('sysCard');
    if (!card) { return; }
    var m = SYS.meter, s = SYS.inv;
    if (!m && !s) { card.hidden = true; return; }
    card.hidden = false;

    renderFlow();

    // the grid: its own meter when there is one, else what the inverter says. < 0 is buying
    var gp = m && num(m.GridW) !== null ? num(m.GridW) : s ? num(s.Grid_ImportPower) || 0 : null;
    if (gp !== null) {
      tween('sysgrid', gp, function (v) {
        var f = fmtPower(Math.abs(v));
        setText('sysGridW', f.v);
        var u = $('sysGridW'); if (u) u.nextElementSibling.textContent = f.u;
      });
      setText('sysGridSub', gp < 0 ? t('importing') : gp > 0 ? t('exporting') : t('balanced'));
    }

    if (m) setText('sysTs', m.timestamp ? m.timestamp.substring(11, 16) : '');
    if (m && num(m.TotalSysPowW) !== null) {
      var consW = num(m.TotalSysPowW);
      tween('syscons', consW, function (v) {
        var f = fmtPower(Math.abs(v));
        setText('sysConsW', f.v);
        var u = $('sysConsW'); if (u) u.nextElementSibling.textContent = f.u;
      });
      var ph = [];
      if (m.Phase1PowW) ph.push('L1:' + Math.round(m.Phase1PowW));
      if (m.Phase2PowW) ph.push('L2:' + Math.round(m.Phase2PowW));
      if (m.Phase3PowW) ph.push('L3:' + Math.round(m.Phase3PowW));
      setText('sysConsSub', ph.length > 1 ? ph.join(' ') + ' W' : (m.Frequency ? m.Frequency.toFixed(1) + ' Hz' : ' '));
    }

    if (s) {
      var soc = num(s.Bat1_SOC);
      if (soc !== null) {
        tween('sysbat', soc, function (v) { setText('sysBatSoc', Math.round(v)); });
        var bp = num(s.Bat1_ChargePower) || 0;
        var bf = fmtPower(Math.abs(bp));
        setText('sysBatSub', (bp > 0 ? t('charging') + ' ' : bp < 0 ? t('discharging') + ' ' : t('idle') + ' ') + (bp !== 0 ? bf.v + ' ' + bf.u : ''));
      }

      var pv1 = num(s.PV_Power1) || 0, pv2 = num(s.PV_Power2) || 0;
      var pvT = pv1 + pv2;
      if (pvT < 1 && S.ctx && S.ctx.total > 0) pvT = S.ctx.total;
      tween('syspv', pvT, function (v) {
        var f = fmtPower(v);
        setText('sysPvW', f.v);
        var u = $('sysPvW'); if (u) u.nextElementSibling.textContent = f.u;
      });
      var pvParts = [];
      if (pv1 || pv2) pvParts.push('S1:' + Math.round(pv1) + ' S2:' + Math.round(pv2) + ' W');
      if (s.Inv_Temp) pvParts.push('Inv ' + s.Inv_Temp + ' C');
      setText('sysPvSub', pvParts.join(' · ') || ' ');
    }
  }

  function loadSystem() {
    if (SYS.unsupported) return;
    var got = 0, need = 2;
    function done() { if (++got >= need) renderSystem(); }

    api('meter').then(function (d) {
      if (d && !d.error) SYS.meter = d;
    }).catch(function () {}).then(done);

    api('system').then(function (d) {
      if (d && !d.error) SYS.inv = d;
      else if (!SYS.inv && (!SYS.meter || SYS.meter.error)) SYS.unsupported = true;
    }).catch(function () {}).then(done);
  }

  /* ---------- Trend chart (minute resolution, sliding 1-48 h window) ---- */

  var TR_SYS = [
    { k: 'pv',   name: 'solar',   color: '#ffb300', fill: true },
    { k: 'home', name: 'home',    color: '#e9edf7' },
    { k: 'grid', name: 'grid',    color: '#448aff' },
    { k: 'bat',  name: 'battery', color: '#00e676' },
    { k: 'soc',  name: 'SOC',     color: '#69f0ae', axis: 'y2', dash: [4, 4] }
  ];
  var TR_UNIT = { Pin: 'W', Vin: 'V', Vout: 'V', Temp: '°C', RSSI: '' };
  var TR_DEC = { Pin: 1, Vin: 2, Vout: 2, Temp: 0, RSSI: 0 };
  var TR_HOURS = [1, 3, 6, 12, 24, 48];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function isoDay(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function shiftDay(iso, n) { var p = iso.split('-'); return isoDay(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
  function dayStartAbs(iso) { var p = iso.split('-'); return Math.round(new Date(+p[0], +p[1] - 1, +p[2]).getTime() / 60000); }

  // x axis = minutes from local midnight of the day the page was opened, so hour ticks land on local hours
  var TR_REF = dayStartAbs(isoDay(new Date()));
  function nowX() { return Math.ceil(Date.now() / 60000) - TR_REF; }
  function xDate(x) { return new Date((x + TR_REF) * 60000); }
  function xDay(x) { return isoDay(xDate(x)); }
  function dayX(iso) { return dayStartAbs(iso) - TR_REF; }
  function clock(x) { var d = xDate(x); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function dm(x) { var d = xDate(x); return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1); }
  function isMidnight(x) { return ((x % 1440) + 1440) % 1440 === 0; }

  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function cmpLabel(a, b) {
    var x = /^([A-Za-z]*)(\d*)/.exec(a), y = /^([A-Za-z]*)(\d*)/.exec(b);
    return x[1] === y[1] ? (+x[2] || 0) - (+y[2] || 0) : (x[1] < y[1] ? -1 : 1);
  }
  function kwh(wh) { return wh >= 10000 ? (wh / 1000).toFixed(1) : (wh / 1000).toFixed(2); }

  var TR = {
    mode: store('trendMode') === 'panels' ? 'panels' : 'sys',
    field: TR_UNIT.hasOwnProperty(store('trendField')) ? store('trendField') : 'Pin',
    hours: TR_HOURS.indexOf(+store('trendHours')) >= 0 ? +store('trendHours') : 24,
    live: true, end: 0,               // live: the window ends now and follows the clock
    cache: {}, pending: {}, req: 0, zoom: null, win: [0, 1440], sets: [], chart: null,
    hide: (function () {
      try { var h = JSON.parse(store('trendHide') || '{}'); return { sys: h.sys || {}, panels: h.panels || {} }; }
      catch (e) { return { sys: {}, panels: {} }; }
    })()
  };

  function trendHidden() { return TR.hide[TR.mode]; }
  function saveTrendHide() { store('trendHide', JSON.stringify(TR.hide)); }
  function trendWin() { var end = TR.live ? nowX() : TR.end; return [end - TR.hours * 60, end]; }
  function trendDays(w) {
    var out = [], d = xDay(w[0]), last = xDay(w[1] - 1);
    for (var i = 0; i < 4; i++) { out.push(d); if (d >= last) { break; } d = shiftDay(d, 1); }
    return out;
  }
  function trendKey(day) { return TR.mode + ':' + (TR.mode === 'panels' ? TR.field : '') + ':' + day; }

  function trendHeader() {
    var w = TR.win;
    $('trendDate').value = xDay(w[1] - 1);
    $('trendNext').disabled = TR.live;
    setText('trendMeta', TR.live ? (TR.hours === 1 ? t('last_hour') : t('last_hours', TR.hours)) : rangeText(w));
  }

  function loadTrend(refresh) {
    var id = ++TR.req, today = isoDay(new Date());
    TR.win = trendWin();
    trendHeader();
    var need = trendDays(TR.win).filter(function (d) { return !TR.cache[trendKey(d)] || (refresh && d === today); });
    if (!need.length) { renderTrend(); return; }
    $('trendSpin').classList.toggle('is-first', !TR.chart);
    $('trendSpin').hidden = false;
    // one day at a time: each uncached day is a few seconds of awk on the CCA
    var chain = Promise.resolve();
    need.forEach(function (d) {
      chain = chain.then(function () {
        if (id !== TR.req) { return; }
        return fetchTrendDay(d);
      });
    });
    chain.then(function () {
      if (id !== TR.req) { return; }
      $('trendSpin').hidden = true;
      // Nothing arrived at all: "no data for this day" would be wrong.
      if (S.failed && need.every(function (d) { return !TR.cache[trendKey(d)]; }) && loadFailed()) {
        setTimeout(function () { if (id === TR.req) { loadTrend(); } }, 5000);
        return;
      }
      renderTrend();
    });
  }

  function fetchTrendDay(d) {
    // quick clicks would otherwise ask the CCA for the same day several times over
    var key = trendKey(d);
    if (TR.pending[key]) { return TR.pending[key]; }
    var q = 'src=' + TR.mode + '&date=' + d + (TR.mode === 'panels' ? '&field=' + TR.field : '');
    var p = api('series', q).then(function (r) {
      TR.cache[key] = r;
      setLive();
    }, function () {
      if (!S.failed) { S.failed = true; if (TR.chart) { toast(t('gw_not_responding'), 'bad'); } }
    });
    p.then(function () { delete TR.pending[key]; });
    TR.pending[key] = p;
    return p;
  }

  function trendSets() {
    var days = trendDays(TR.win), byKey = {}, sets = [], i, j, k;
    function get(key, make) { if (!byKey[key]) { byKey[key] = make(); sets.push(byKey[key]); } return byKey[key]; }
    for (var di = 0; di < days.length; di++) {
      var d = TR.cache[trendKey(days[di])], off = dayX(days[di]);
      if (!d) { continue; }
      if (TR.mode === 'sys') {
        for (i = 0; i < TR_SYS.length; i++) {
          var def = TR_SYS[i], src = d[def.k];
          if (!src || !src.t || !src.t.length) { continue; }
          var s = get(def.k, (function (q) {
            return function () {
              return { key: q.k, order: TR_SYS.indexOf(q), label: q.name === 'SOC' ? 'SOC' : t(q.name), unit: q.axis ? '%' : 'W', dec: 0,
                       color: q.color, axis: q.axis || 'y', dash: q.dash, fill: q.fill, pts: [] };
            };
          })(def));
          for (j = 0; j < src.t.length; j++) { s.pts.push({ x: off + src.t[j], y: src.v[j] }); }
        }
      } else {
        var panels = d.panels || {}, labels = Object.keys(panels);
        for (k = 0; k < labels.length; k++) {
          var arr = panels[labels[k]], p = null;
          for (j = 0; j < d.t.length; j++) {
            if (arr[j] === null) { continue; }
            if (!p) {
              p = get(labels[k], (function (l) {
                return function () { return { key: l, label: l, unit: TR_UNIT[TR.field] || '', dec: TR_DEC[TR.field] || 0, axis: 'y', pts: [] }; };
              })(labels[k]));
            }
            p.pts.push({ x: off + d.t[j], y: arr[j] });
          }
        }
      }
    }
    if (TR.mode === 'sys') {
      sets.sort(function (a, b) { return a.order - b.order; });
    } else {
      sets.sort(function (a, b) { return cmpLabel(a.key, b.key); });
      for (i = 0; i < sets.length; i++) { sets[i].color = 'hsl(' + Math.round(i * 360 / sets.length) + ',78%,62%)'; }
    }
    return sets;
  }

  function renderTrendChips() {
    var hidden = trendHidden(), html = '', i;
    if (TR.mode === 'panels' && TR.sets.length > 1) {
      var groups = {};
      for (i = 0; i < TR.sets.length; i++) { groups[(/^[A-Za-z]*/.exec(TR.sets[i].key)[0] || '').toUpperCase()] = 1; }
      html += '<button type="button" class="chip chip-grp" data-grp="*">' + esc(t('all')) + '</button>';
      var names = Object.keys(groups).sort();
      for (i = 0; i < names.length && names.length > 1; i++) {
        if (names[i]) { html += '<button type="button" class="chip chip-grp" data-grp="' + esc(names[i]) + '">' + esc(t('string_x', names[i])) + '</button>'; }
      }
    }
    for (i = 0; i < TR.sets.length; i++) {
      var s = TR.sets[i];
      html += '<button type="button" class="chip" data-key="' + esc(s.key) + '" aria-pressed="' + (hidden[s.key] ? 'false' : 'true') +
        '" style="--c:' + s.color + '"><i></i>' + esc(s.label) + '</button>';
    }
    $('trendChips').innerHTML = html;
  }

  function trendStep(span) {
    return span > 1440 ? 240 : span > 720 ? 120 : span > 300 ? 60 : span > 120 ? 30 : span > 40 ? 10 : 5;
  }

  function rangeText(w) {
    var sameDay = xDay(w[0]) === xDay(w[1] - 1);
    return dm(w[0]) + ' ' + clock(w[0]) + ' – ' + (sameDay ? '' : dm(w[1] - 1) + ' ') + (isMidnight(w[1]) ? '24:00' : clock(w[1]));
  }

  function renderTrend() {
    TR.win = trendWin();
    TR.sets = trendSets();
    if (TR.zoom && (TR.zoom[0] < TR.win[0] || TR.zoom[1] > TR.win[1])) { TR.zoom = null; }
    renderTrendChips();

    var w = TR.win, any = TR.sets.some(function (s) {
      for (var i = 0; i < s.pts.length; i++) { if (s.pts[i].x >= w[0] && s.pts[i].x <= w[1]) { return true; } }
      return false;
    });
    $('trendEmpty').hidden = any;
    trendHeader();
    if (!chartReady()) { return; }

    var hidden = trendHidden(), panels = TR.mode === 'panels';
    var ds = TR.sets.map(function (s) {
      return {
        label: s.label, key: s.key, unit: s.unit, dec: s.dec, data: s.pts, yAxisID: s.axis,
        hidden: !!hidden[s.key], parsing: false, normalized: true, spanGaps: 6,
        borderColor: s.color, borderWidth: panels ? 1.4 : 1.8, borderDash: s.dash || [],
        backgroundColor: s.fill ? rgba(s.color, 0.14) : s.color, fill: s.fill ? 'origin' : false,
        pointRadius: 0, pointHoverRadius: 3, pointHitRadius: 4, tension: 0.2
      };
    });
    var unit = panels ? (TR_UNIT[TR.field] || '') : 'W';
    var showY2 = ds.some(function (d) { return d.yAxisID === 'y2' && !d.hidden; });

    if (!TR.chart) {
      chartDefaults();
      var cross = {
        id: 'trendCross',
        afterDatasetsDraw: function (c) {
          var act = c.tooltip && c.tooltip.getActiveElements ? c.tooltip.getActiveElements() : [];
          if (!act.length) { return; }
          var x = act[0].element.x, a = c.chartArea, g = c.ctx;
          g.save(); g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x, a.top); g.lineTo(x, a.bottom); g.stroke(); g.restore();
        }
      };
      var tip = tooltipStyle(function (c) {
        var d = c.dataset, v = c.parsed.y;
        if (d.unit === 'W') { var f = fmtPower(Math.abs(v)); return ' ' + d.label + '  ' + (v < 0 ? '-' : '') + f.v + ' ' + f.u; }
        return ' ' + d.label + '  ' + v.toFixed(d.dec) + (d.unit ? ' ' + d.unit : '');
      });
      tip.displayColors = true; tip.boxWidth = 8; tip.boxHeight = 8; tip.usePointStyle = true;
      tip.bodyFont = { size: 12, weight: 'bold' };
      tip.callbacks.title = function (items) {
        if (!items.length) { return ''; }
        var x = items[0].parsed.x, w2 = TR.zoom || TR.win;
        return clock(x) + (xDay(w2[0]) !== xDay(w2[1] - 1) ? ' · ' + dm(x) : '');
      };
      tip.callbacks.labelColor = function (c) { return { borderColor: c.dataset.borderColor, backgroundColor: c.dataset.borderColor }; };
      tip.itemSort = function (a, b) { return b.parsed.y - a.parsed.y; };
      tip.filter = function (item, idx, all) {
        // one row per series: drop repeat hits from the same dataset
        for (var i = 0; i < idx; i++) { if (all[i].datasetIndex === item.datasetIndex) { return false; } }
        return true;
      };

      TR.chart = new window.Chart($('trendChart'), {
        type: 'line',
        data: { datasets: ds },
        plugins: [cross],
        options: {
          responsive: true, maintainAspectRatio: false, animation: false,
          interaction: { mode: 'nearest', axis: 'x', intersect: false },
          plugins: { legend: { display: false }, tooltip: tip },
          scales: {
            x: { type: 'linear', grid: { color: function (c) { return c.tick && isMidnight(c.tick.value) ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.04)'; } },
                 border: { display: false },
                 ticks: { maxRotation: 0, autoSkip: true, callback: function (v) { return isMidnight(v) ? dm(v) : clock(v); } },
                 // ticks on whole steps (full hours, :30, ...) instead of counting from the window edge
                 afterBuildTicks: function (axis) {
                   var stp = trendStep(axis.max - axis.min), v = Math.ceil(axis.min / stp) * stp, out = [];
                   for (; v <= axis.max; v += stp) { out.push({ value: v }); }
                   axis.ticks = out;
                 } },
            y: { border: { display: false }, ticks: { maxTicksLimit: 6 } },
            y2: { position: 'right', min: 0, max: 100, grid: { display: false }, border: { display: false },
                  ticks: { maxTicksLimit: 5, callback: function (v) { return v + '%'; } } }
          }
        }
      });
    } else {
      TR.chart.data.datasets = ds;
    }

    var sc = TR.chart.options.scales;
    sc.y.beginAtZero = panels ? TR.field === 'Pin' : true;
    sc.y.ticks.callback = unit === 'W'
      ? function (v) { return Math.abs(v) >= 1000 ? (v / 1000) + ' kW' : v + ' W'; }
      : function (v) { return v + (unit ? ' ' + unit : ''); };
    sc.y2.display = showY2;
    applyTrendZoom();
    doneLoading();
  }

  function applyTrendZoom() {
    var c = TR.chart;
    if (!c) { return; }
    var r = TR.zoom || TR.win;
    c.options.scales.x.min = r[0];
    c.options.scales.x.max = r[1];
    c.options.scales.x.ticks.stepSize = trendStep(r[1] - r[0]);
    c.update('none');
    $('trendZoomBar').hidden = !TR.zoom;
    $('trendHint').hidden = !!TR.zoom || !$('trendEmpty').hidden;
    setText('trendRange', TR.zoom ? clock(r[0]) + '–' + clock(r[1]) : '');
    renderTrendStats(r);
  }

  function setTrendZoom(z) {
    if (z && z[0] <= TR.win[0] && z[1] >= TR.win[1]) { z = null; }
    TR.zoom = z;
    applyTrendZoom();
  }

  function renderTrendStats(r) {
    var el = $('trendStats'), hidden = trendHidden(), tiles = [], i, j;
    function tile(k, v, u, s) {
      tiles.push('<div class="stat"><div class="k">' + esc(k) + '</div><div class="v"><span>' + v + '</span><small>' + esc(u) + '</small></div>' +
        (s ? '<div class="s">' + esc(s) + '</div>' : '') + '</div>');
    }
    function inRange(s, fn) { for (var q = 0; q < s.pts.length; q++) { var p = s.pts[q]; if (p.x >= r[0] && p.x <= r[1]) { fn(p.y); } } }

    if (TR.mode === 'sys') {
      for (i = 0; i < TR.sets.length; i++) {
        var s = TR.sets[i];
        if (s.key === 'soc') { continue; }
        var pos = 0, neg = 0;
        inRange(s, function (v) { if (v > 0) { pos += v; } else { neg -= v; } });   // W per minute -> Wh = /60
        if (s.key === 'grid') {
          tile(t('importing'), kwh(pos / 60), 'kWh');
          tile(t('exporting'), kwh(neg / 60), 'kWh');
        } else if (s.key === 'bat') {
          tile(t('battery'), kwh(pos / 60), 'kWh', t('charging') + ' · ' + t('discharging').toLowerCase() + ' ' + kwh(neg / 60) + ' kWh');
        } else {
          tile(s.label, kwh(pos / 60), 'kWh');
        }
      }
    } else if (TR.sets.length) {
      var vis = TR.sets.filter(function (x) { return !hidden[x.key]; });
      var unit = TR_UNIT[TR.field] || '', dec = TR_DEC[TR.field] || 0;
      if (TR.field === 'Pin') {
        var tot = 0, best = null, bestWh = -1, peak = null, peakAt = null;
        for (i = 0; i < vis.length; i++) {
          var wh = 0;
          inRange(vis[i], function (v) {
            wh += v;
            if (peak === null || v > peak) { peak = v; peakAt = vis[i].key; }
          });
          wh /= 60; tot += wh;
          if (wh > bestWh) { bestWh = wh; best = vis[i].key; }
        }
        tile(t('total'), kwh(tot), 'kWh', vis.length + '/' + TR.sets.length + ' ' + t('panels').toLowerCase());
        if (best) { tile(t('best_panel'), kwh(bestWh), 'kWh', best); }
        if (peak !== null) { tile(t('peak'), String(Math.round(peak)), 'W', peakAt); }
      } else {
        var lo = null, hi = null, loAt = '', hiAt = '', sum = 0, n = 0;
        for (i = 0; i < vis.length; i++) {
          for (j = 0; j < vis[i].pts.length; j++) {
            var p = vis[i].pts[j];
            if (p.x < r[0] || p.x > r[1]) { continue; }
            sum += p.y; n++;
            if (lo === null || p.y < lo) { lo = p.y; loAt = vis[i].key + ' ' + clock(p.x); }
            if (hi === null || p.y > hi) { hi = p.y; hiAt = vis[i].key + ' ' + clock(p.x); }
          }
        }
        if (n) {
          tile('Min', lo.toFixed(dec), unit, loAt);
          tile(t('avg'), (sum / n).toFixed(dec), unit);
          tile('Max', hi.toFixed(dec), unit, hiAt);
        }
      }
    }
    el.innerHTML = tiles.join('');
    el.hidden = !tiles.length;
  }

  function setTrendEnd(endX) {
    TR.zoom = null;
    if (endX === null || endX >= nowX() - 5) { TR.live = true; } else { TR.live = false; TR.end = endX; }
    loadTrend();
  }

  function syncTrendSegs() {
    var groups = [['trendMode', 'data-mode', TR.mode], ['trendField', 'data-field', TR.field], ['trendHours', 'data-hours', String(TR.hours)]];
    for (var g = 0; g < groups.length; g++) {
      var b = $(groups[g][0]).querySelectorAll('button');
      for (var i = 0; i < b.length; i++) { b[i].setAttribute('aria-pressed', b[i].getAttribute(groups[g][1]) === groups[g][2] ? 'true' : 'false'); }
    }
    $('trendField').hidden = TR.mode !== 'panels';
  }

  function bindTrend() {
    if (!$('trendCard')) { return; }
    var dateEl = $('trendDate');
    dateEl.max = isoDay(new Date());
    dateEl.addEventListener('change', function () {
      if (!dateEl.value) { return; }
      // a past day shows the window that ends at its midnight; today follows the clock
      setTrendEnd(dateEl.value >= isoDay(new Date()) ? null : dayX(shiftDay(dateEl.value, 1)));
    });
    function step(dir) { var w = trendWin(); setTrendEnd(w[1] + dir * TR.hours * 60); }
    $('trendPrev').addEventListener('click', function () { step(-1); });
    $('trendNext').addEventListener('click', function () { step(1); });

    $('trendHours').addEventListener('click', function (e) {
      var h = +(e.target.getAttribute && e.target.getAttribute('data-hours'));
      if (!h || h === TR.hours) { return; }
      TR.hours = h; store('trendHours', String(h)); TR.zoom = null; syncTrendSegs(); loadTrend();
    });
    $('trendMode').addEventListener('click', function (e) {
      var m = e.target.getAttribute && e.target.getAttribute('data-mode');
      if (!m || m === TR.mode) { return; }
      TR.mode = m; store('trendMode', m); syncTrendSegs(); loadTrend();
    });
    $('trendField').addEventListener('click', function (e) {
      var f = e.target.getAttribute && e.target.getAttribute('data-field');
      if (!f || f === TR.field) { return; }
      TR.field = f; store('trendField', f); syncTrendSegs(); loadTrend();
    });

    $('trendChips').addEventListener('click', function (e) {
      var b = e.target;
      while (b && b !== this && b.tagName !== 'BUTTON') { b = b.parentNode; }
      if (!b || b === this) { return; }
      var hidden = trendHidden(), i, key = b.getAttribute('data-key'), grp = b.getAttribute('data-grp');
      if (key) {
        if (hidden[key]) { delete hidden[key]; } else { hidden[key] = 1; }
      } else if (grp) {
        // "All" shows everything, a string chip shows only that string
        for (i = 0; i < TR.sets.length; i++) {
          var k = TR.sets[i].key;
          if (grp === '*' || (/^[A-Za-z]*/.exec(k)[0] || '').toUpperCase() === grp) { delete hidden[k]; } else { hidden[k] = 1; }
        }
      }
      saveTrendHide();
      renderTrend();
    });

    $('trendReset').addEventListener('click', function () { setTrendZoom(null); });

    // drag sideways across the plot to zoom into that time span
    var cv = $('trendChart'), sel = $('trendSel'), x0 = null, y0 = 0, active = false, pid = null;
    function relX(e) { return e.clientX - cv.getBoundingClientRect().left; }
    function stop() { x0 = null; active = false; sel.hidden = true; }
    cv.addEventListener('pointerdown', function (e) {
      if (!TR.chart || e.button > 0) { return; }
      x0 = relX(e); y0 = e.clientY; active = false; pid = e.pointerId;
    });
    cv.addEventListener('pointermove', function (e) {
      if (x0 === null || e.pointerId !== pid) { return; }
      var x = relX(e), dx = x - x0, dy = e.clientY - y0;
      if (!active) {
        if (Math.abs(dx) < 8) { return; }
        if (Math.abs(dy) > Math.abs(dx)) { stop(); return; }
        active = true;
        try { cv.setPointerCapture(pid); } catch (er) { /* old browsers */ }
      }
      var a = TR.chart.chartArea;
      var l = clamp(Math.min(x0, x), a.left, a.right), rr = clamp(Math.max(x0, x), a.left, a.right);
      sel.style.left = l + 'px'; sel.style.width = (rr - l) + 'px';
      sel.style.top = a.top + 'px'; sel.style.height = (a.bottom - a.top) + 'px';
      sel.hidden = false;
    });
    cv.addEventListener('pointerup', function (e) {
      if (x0 !== null && active) {
        var sx = TR.chart.scales.x, x = relX(e);
        var snap = TR.hours <= 3 ? 1 : 5;
        var m0 = Math.max(Math.floor(sx.getValueForPixel(Math.min(x0, x)) / snap) * snap, TR.win[0]);
        var m1 = Math.min(Math.ceil(sx.getValueForPixel(Math.max(x0, x)) / snap) * snap, TR.win[1]);
        if (m1 - m0 >= 3) { setTrendZoom([m0, m1]); }
      }
      stop();
    });
    cv.addEventListener('pointercancel', stop);
    cv.addEventListener('dblclick', function () { setTrendZoom(null); });

    syncTrendSegs();
    loadTrend();
    every(function () {
      if (trendDays(trendWin()).indexOf(isoDay(new Date())) >= 0) { loadTrend(true); }
    }, 60000);
  }

  function initOverview() {
    setText('statusPill', t('loading'));
    // the best-panel tile opens that panel on the Panels tab
    var best = $('statBest');
    var tile = best && best.closest ? best.closest('.stat') : null;
    if (tile) {
      tile.classList.add('link-best');
      tile.addEventListener('click', function () {
        if (S.ctx.best && !S.ctx.night) { location.href = 'panels.html#p=' + encodeURIComponent(S.ctx.best.label); }
      });
    }

    loadTopology();
    loadPanels();
    loadWeek();
    loadSun();
    loadSystem();
    every(loadPanels, CFG.pollPanels);
    every(loadWeek, CFG.pollChart);
    every(loadSun, 60000);
    every(loadSystem, CFG.pollPanels);
    setInterval(tickLive, 1000);
  }

  function initPanels() {
    var m = /[#&]p=([^&]+)/.exec(location.hash);
    if (m) {
      S.openOnLoad = decodeURIComponent(m[1]);
      if (window.history && history.replaceState) { history.replaceState(null, '', location.pathname + location.search); }
    }

    bindSheet();
    bindTable();
    bindHistory();

    $('metricSeg').addEventListener('click', function (e) {
      var mm = e.target.getAttribute && e.target.getAttribute('data-metric');
      if (!mm || !METRICS[mm]) { return; }
      S.metric = mm;
      store('metric', mm);
      renderGrid();
    });

    var searchEl = $('panelSearch');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        S.search = searchEl.value;
        filterPanels();
        renderTable();
      });
    }

    var rescanBtn = $('rescanBtn');
    if (rescanBtn) { rescanBtn.addEventListener('click', doRescan); }

    loadTopology();
    loadPanels();
    loadHistDates();
    every(function () { if (!S.hist) { loadPanels(); } }, CFG.pollPanels);
    setInterval(tickLive, 1000);
  }

  function initTrend() {
    // this page refreshes once a minute, so "live" goes stale on that clock
    CFG.pollPanels = 60000;
    bindTrend();
    window.OC_onLangChange = function () { if (TR.sets.length) { renderTrend(); } };
    setInterval(tickLive, 1000);
  }

  /* ---------- Demo data -------------------------------------------------- */

  function demoSeries(extra) {
    var q = String(extra || ''), m, i;
    var day = (/date=([0-9-]+)/.exec(q) || [])[1] || '';
    var seed = day ? +day.slice(-2) : 1;
    var sun = function (x) { return x < 440 || x > 1000 ? 0 : Math.pow(Math.sin((x - 440) / 560 * Math.PI), 1.6) * (0.75 + 0.25 * Math.sin(x / 37 + seed)); };
    if (/src=panels/.test(q)) {
      var field = (/field=([A-Za-z]+)/.exec(q) || [])[1] || 'Pin';
      var tt = [], panels = {};
      for (m = 440; m <= 1000; m++) { tt.push(m); }
      for (var s = 0; s < 2; s++) {
        for (i = 1; i <= 10; i++) {
          var label = 'AB'.charAt(s) + i, k = 0.88 + 0.12 * Math.sin(i * 1.7 + s * 3);
          panels[label] = tt.map(function (x) {
            var p = 330 * k * sun(x) * (label === 'B4' && x > 760 ? 0.45 : 1);
            if (field === 'Pin') { return +p.toFixed(1); }
            if (field === 'Vin') { return +(28 + 8 * Math.sqrt(p / 330) + i * 0.1).toFixed(2); }
            if (field === 'Vout') { return +(26 + 10 * Math.sqrt(p / 330)).toFixed(2); }
            if (field === 'Temp') { return Math.round(8 + 30 * p / 330 + s); }
            return Math.round(90 + 40 * Math.sin(i + s));
          });
        }
      }
      return { date: day, field: field, t: tt, panels: panels };
    }
    var pv = { t: [], v: [] }, home = { t: [], v: [] }, grid = { t: [], v: [] }, bat = { t: [], v: [] }, soc = { t: [], v: [] };
    var charge = 20;
    for (m = 0; m < 1440; m++) {
      var p2 = 6200 * sun(m), h = 420 + 380 * Math.max(0, Math.sin(m / 90)) + (m > 1100 && m < 1260 ? 2200 : 0);
      var b = clamp(p2 - h, -2500, 2500);
      if ((charge >= 100 && b > 0) || (charge <= 5 && b < 0)) { b = 0; }
      charge = clamp(charge + b / 60 / 100, 0, 100);
      if (p2 > 0) { pv.t.push(m); pv.v.push(Math.round(p2)); }
      home.t.push(m); home.v.push(Math.round(h));
      grid.t.push(m); grid.v.push(Math.round(h - p2 + b));
      bat.t.push(m); bat.v.push(Math.round(b));
      soc.t.push(m); soc.v.push(Math.round(charge));
    }
    return { date: day, pv: pv, home: home, grid: grid, bat: bat, soc: soc };
  }

  // local "YYYY-MM-DD HH:MM", offset in minutes from now
  function demoTs(minOff) {
    var d = new Date(Date.now() + minOff * 60000);
    function p2(x) { return (x < 10 ? '0' : '') + x; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }

  function demoData(view, extra) {
    if (view === 'series') { return demoSeries(extra); }
    var i, t = Date.now() / 1000;
    if (view === 'load') { return { t: Math.round(t * 100), i: Math.round(t * 54), mt: 247980, ma: 209684 }; }
    if (view === 'panels') {
      var out = [];
      for (var s = 0; s < 2; s++) {
        for (i = 1; i <= 10; i++) {
          var label = 'AB'.charAt(s) + i;
          var k = 0.9 + 0.1 * Math.sin(i * 1.7 + s * 3) + 0.03 * Math.sin(t / 7 + i);
          if (label === 'B4') { k *= 0.52; }              // shaded
          var p = Math.max(0, 318 * k);
          if (label === 'B9') {                           // not reporting
            out.push({ label: label, power: null, vin: null, vout: null, temp: null, rssi: 0, iin: null, last_seen: demoTs(-26 * 60) });
            continue;
          }
          var vin = 33.5 + 2 * Math.sin(i + s) + (label === 'B4' ? -3 : 0);
          out.push({
            label: label, power: +p.toFixed(1), vin: +vin.toFixed(1),
            vout: +(vin * (0.9 + 0.08 * Math.sin(i))).toFixed(1),
            temp: +(41 + 6 * Math.sin(i * 0.9 + s) + (label === 'A7' ? 9 : 0)).toFixed(1),
            rssi: Math.round(150 + 60 * Math.sin(i * 2.1 + s)), iin: +(p / vin).toFixed(2),
            last_seen: demoTs(-1)
          });
        }
      }
      return { panels: out };
    }
    if (view === 'chart') {
      var labels = [], d = new Date();
      for (i = 6; i >= 0; i--) {
        var dd = new Date(d.getTime() - i * 86400000);
        var mm = dd.getMonth() + 1, dy = dd.getDate();
        labels.push(dd.getFullYear() + '-' + (mm < 10 ? '0' : '') + mm + '-' + (dy < 10 ? '0' : '') + dy);
      }
      return { labels: labels, values: [31200, 12800, 27400, 35100, 33900, 22600, 18400] };
    }
    if (view === 'today') {
      var l = [], v = [];
      for (i = 0; i <= 36; i++) {                          // 05:30 .. 14:30, 15-min steps
        var mins = 330 + i * 15;
        var h = Math.floor(mins / 60), m = mins % 60;
        l.push((h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m);
        var x = clamp((mins - 330) / 840, 0, 1);
        var w = 6200 * Math.pow(Math.sin(Math.PI * x), 1.6);
        if (i > 20 && i < 25) { w *= 0.62; }               // passing cloud
        v.push(Math.round(w));
      }
      return { labels: l, values: v };
    }
    if (view === 'status') {
      return { sun: { rise: '07:12', set: '16:48' } };
    }
    if (view === 'events') {
      var now = Math.floor(t), after = parseInt((/after=(\d+)/.exec(extra || '') || [])[1], 10) || 0;
      return { events: [
        { ts: now - 190000, level: 'info', code: 'boot', detail: '' },
        { ts: now - 95000, level: 'ok', code: 'usb_mounted', detail: '' },
        { ts: now - 90000, level: 'ok', code: 'backup_ok', detail: '' }
      ].filter(function (e) { return e.ts > after; }) };
    }
    if (view === 'history') {
      return { dates: ['2026-12-04', '2026-12-05', '2026-12-06'] };
    }
    if (view === 'topology') {
      var topo = [];
      for (var s2 = 0; s2 < 2; s2++) {
        for (i = 1; i <= 10; i++) {
          topo.push({ type: 2, label: 'AB'.charAt(s2) + i, serial: 'DEMO' + s2 + i, MP: '215' });
        }
      }
      topo.push({ type: 2, label: 'C1', serial: 'DEMO_BROKEN', MP: '215' });
      return topo;
    }
    if (view === 'meter') {
      if (/[?&]nometer\b/.test(location.search)) return { error: 'no meter' };
      var hour = new Date().getHours();
      var base = 400 + 200 * Math.sin(hour / 4);
      return {
        TotalSysPowW: Math.round(base + 50 * Math.sin(t / 10)),
        Phase1PowW: Math.round(base * 0.4), Phase2PowW: Math.round(base * 0.35), Phase3PowW: Math.round(base * 0.25),
        Frequency: 50.02, ImportKWh: 1842.3, ExportKWh: 3291.7,
        timestamp: new Date().toISOString()
      };
    }
    if (view === 'system') {
      var pvBase = 2800 + 400 * Math.sin(t / 20);
      var sysData = {
        PV_Power1: Math.round(pvBase * 0.55), PV_Power2: Math.round(pvBase * 0.45),
        Grid_ImportPower: Math.round(500 + 300 * Math.sin(t / 15)),
        Inv_Temp: +(38 + 4 * Math.sin(t / 50)).toFixed(1),
        Inv_Status: 1, Inv_Voltage: 230.4
      };
      if (!/[?&]nobat\b/.test(location.search)) {
        sysData.Bat1_SOC = Math.round(65 + 15 * Math.sin(t / 60));
        sysData.Bat1_ChargePower = Math.round(800 * Math.sin(t / 30));
      }
      return sysData;
    }
    return {};
  }

  /* ---------- Diagnostics page ------------------------------------------- */

  function doOtaToggle(currentlyBlocked) {
    var action = currentlyBlocked ? 'ota_unblock' : 'ota_block';
    if (currentlyBlocked && !confirm('Unblock OTA updates?\n\nThe original Tigo firmware will auto-install when available, removing all OpenCCA modifications.')) { return; }
    toast(currentlyBlocked ? 'Unblocking OTA...' : 'Blocking OTA...', 'info');
    fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'action=' + action + '&confirm=YES' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.ok) { toast(d.message || 'Done', 'ok'); loadAdvStatus(); }
        else { toast(d.error || d.message || 'Failed', 'error'); }
      })
      .catch(function () { toast(t('request_failed'), 'error'); });
  }

  function doLanToggle(currentlyOn) {
    var action = currentlyOn ? 'lan_off' : 'lan_on';
    toast(currentlyOn ? 'Removing LAN access...' : 'Enabling LAN access...', 'info');
    fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'action=' + action + '&confirm=YES' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.ok) { toast(d.message || 'Done', 'ok'); loadAdvStatus(); watchBackup(); }
        else { toast(d.error || d.message || 'Failed', 'error'); }
      })
      .catch(function () { toast(t('request_failed'), 'error'); });
  }

  /* Diagnostic file: fetched once, shown on the page and saved as a file. */
  function makeReport() {
    var btn = $('report-make'), view = $('report-view');
    btn.classList.add('is-busy');
    btn.textContent = t('report_working');
    fetch('/cgi-bin/report.cgi', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })
      .then(function (txt) {
        if (txt.indexOf('== End ==') < 0) throw new Error('incomplete');
        view.textContent = txt;
        view.hidden = false;
        var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }));
        a.download = 'opencca-report-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.txt';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
        toast(t('report_done'), 'ok');
      })
      .catch(function () { toast(t('report_failed'), 'error'); })
      .then(function () {
        btn.classList.remove('is-busy');
        btn.textContent = t('report_make');
      });
  }

  function initDiag() {
    if ($('report-make')) $('report-make').addEventListener('click', makeReport);
    loadDiag();
    every(loadDiag, 15000);
    setInterval(tickLive, 1000);
  }

  function loadDiag() {
    api('status').then(function (d) {
      if (!d) return;
      doneLoading();
      var dev = d.device || {};
      var net = d.network || {};
      var svc = d.services || {};
      var oc = d.opencca || {};
      setText('d-fw', dev.firmware || '—');
      setText('d-serial', dev.serial || '—');
      setText('d-kernel', dev.kernel || '—');
      setText('d-uptime', dev.uptime || '—');
      setText('d-clock', dev.clock || '—');
      setText('d-temp', dev.cpu_temp ? dev.cpu_temp + ' C' : '—');
      setText('d-mem', dev.mem_used && dev.mem_total ? dev.mem_used + ' / ' + dev.mem_total + ' MB' : '—');
      setText('d-flash', dev.flash_used && dev.flash_total ? dev.flash_used + ' / ' + dev.flash_total + ' MB' : '—');
      setText('n-wlan', net.wlan0 || '—');
      setText('n-eth', net.eth0 || '—');
      setText('n-gw', net.gateway || '—');
      setText('n-dns', net.dns || '—');
      var sshBootEl = $('oc-ssh-boot');
      var sshBoot = svc.ssh && svc.ssh.boot;
      if (sshBootEl) { sshBootEl.textContent = sshBoot ? t('yes') : t('no'); sshBootEl.className = 'pill ' + (sshBoot ? 'pill-green' : 'pill-dim'); }

      var el = $('svc-list');
      if (el) {
        el.innerHTML = '';
        el.className = 'svc-grid';
        // [key, label, process] - OpenCCA add-ons first, then the Tigo daemons
        var SVCS = [
          ['opencca', 'opencca :8080', 'httpd'], ['recovery', 'recovery :8088', 'httpd'],
          ['ssh', 'ssh', 'dropbear'], ['telnet', 'telnet', 'telnetd'],
          ['ftp', 'ftp', 'tcpsvd ftpd'], ['mqtt', 'mqtt', 'opencca-mqtt'],
          ['tailscale', 'tailscale', 'tailscaled'],
          ['web', 'web :80', 'httpd'], ['cloud', 'datacenter', 'dcid'],
          ['tigocloud', 'tigo cloud', 'tigocloudd'], ['datasync', 'datasync', 'datasyncd'],
          ['lda', 'local data', 'localdataserverd'], ['modbus', 'modbus', 'modbusd'],
          ['mesh', 'mesh', 'meshdcd'], ['bluetooth', 'bluetooth', 'btserver'], ['cron', 'cron', 'crond']
        ];
        SVCS.forEach(function (d) {
          var s = svc[d[0]];
          if (!s) return;
          if (d[0] === 'tailscale' && s.installed === false) return;
          var row = document.createElement('div');
          row.className = 'kv ' + (s.running ? 'is-on' : 'is-off');
          row.title = d[2] + (s.pid ? ' (pid ' + s.pid + ')' : '');
          row.innerHTML = '<span class="k">' + esc(d[1]) + '</span><span class="v"><span class="pill ' + (s.running ? 'pill-green' : 'pill-dim') + '">' + (s.running ? t('running') : t('stopped')) + '</span></span>';
          el.appendChild(row);
        });
      }

      setLive();
    }).catch(function () { S.failed = true; loadFailed(); });

    api('storage').then(function (d) {
      if (!d || !d.mounts) return;
      var el = $('storage-list');
      if (!el) return;
      el.innerHTML = '';
      d.mounts.forEach(function (m) {
        var pct = m.total > 0 ? Math.round(100 * m.used / m.total) : 0;
        var usedMB = Math.round(m.used / 1024);
        var totalMB = Math.round(m.total / 1024);
        var bar = document.createElement('div');
        bar.className = 'storage-row';
        bar.innerHTML = '<div class="kv"><span class="k">' + esc(m.path || '?') + '</span><span class="v mono">' + usedMB + ' / ' + totalMB + ' MB</span></div>' +
          '<div class="storage-bar"><i style="width:' + clamp(pct, 0, 100) + '%"></i></div>';
        el.appendChild(bar);
      });
    }).catch(function () { });
  }

  /* ---------- Advanced page ----------------------------------------------- */

  function bindBootToggle(id, actionOn, actionOff) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('change', function () {
      var action = el.checked ? actionOn : actionOff;
      toast(t('saving'), 'info');
      fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'action=' + action + '&confirm=YES' })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.ok) { toast(d.message || t('saved'), 'ok'); }
          else { toast(d.message || t('failed'), 'error'); el.checked = !el.checked; }
        })
        .catch(function () { toast(t('request_failed'), 'error'); el.checked = !el.checked; });
    });
  }

  // Why a connected stick is not usable, or '' when there is no stick.
  function usbProblem(state) {
    if (state === 'ntfs') return t('usb_bad_format', 'NTFS');
    if (state === 'exfat') return t('usb_bad_format', 'exFAT');
    return state === 'failed' ? t('usb_unreadable') : '';
  }

  function loadHist() {
    api('histstore').then(function (d) {
      if (!d) return;
      var st = $('hist-status'), row = $('hist-usb-row'), note = $('hist-usb-note'), tog = $('hist-usb-toggle');
      if (st) {
        st.textContent = d.days ? t('hist_days', d.days, fmtDateEU(d.first)) : t('hist_none');
      }
      if (!row || !note || !tog) return;
      // The USB option exists only with a stick plugged in; nothing is written until it is turned on.
      row.hidden = !(d.usb && d.usb_writable);
      tog.checked = !!d.usb_enabled;
      if (!d.usb) {
        note.textContent = usbProblem(d.usb_state) || t('hist_no_usb');
      } else if (!d.usb_writable) {
        note.textContent = t('hist_usb_ro');
      } else if (d.usb_enabled) {
        note.textContent = t('hist_usb_state', d.usb_archive_mb, d.usb_last || '--', d.usb_free_mb);
      } else {
        note.textContent = t('hist_usb_off');
      }
    }).catch(function () {});
  }

  function loadAdvForms() {
    // Outside the status poll, which would overwrite what is being edited.
    var timing = api('timing').then(function (d) {
      if (!d) return;
      setSel('t-cloud', d.cloud_upload);
      setSel('t-modbus', d.modbus_poll);
      setSel('t-aggr', d.aggregate);
    }).catch(function () {});
    var eco = api('ecopush').then(function (d) {
      if (!d) return;
      var tog = $('eco-toggle'), opts = $('eco-opts');
      if (tog) { tog.checked = d.enabled; }
      if (opts) { opts.hidden = !d.enabled; }
      setSel('t-night', d.night_freq);
      var info = $('eco-sun-info');
      if (info && d.sunrise && d.sunset) {
        info.textContent = d.sunrise + ' – ' + d.sunset;
        info.hidden = false;
      }
    }).catch(function () {});
    return Promise.all([timing, eco]);
  }

  function initAdv() {
    loadAdvStatus();
    every(loadAdvStatus, 10000);
    setInterval(tickLive, 1000);

    document.querySelectorAll('[data-action]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var action = btn.getAttribute('data-action');
        doAdvAction(action);
      });
    });

    var reopenBtn = $('reopen-wizard');
    if (reopenBtn) reopenBtn.addEventListener('click', function () {
      if (window.__ocWizard && window.__ocWizard.reopen) { window.__ocWizard.reopen(); }
    });


    loadHist();
    var histTog = $('hist-usb-toggle');
    if (histTog) histTog.addEventListener('change', function () {
      var action = histTog.checked ? 'hist_usb_on' : 'hist_usb_off';
      fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'action=' + action + '&confirm=YES' })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          toast(d.message || '', d.ok ? 'ok' : 'error');
          if (!d.ok) { histTog.checked = !histTog.checked; }
          setTimeout(loadHist, 3000);
        })
        .catch(function () { toast(t('request_failed'), 'error'); histTog.checked = !histTog.checked; });
    });

    bindBootToggle('ssh-boot-toggle', 'ssh_boot_on', 'ssh_boot_off');
    bindBootToggle('telnet-boot-toggle', 'telnet_boot_on', 'telnet_boot_off');

    var ftpBoot = $('ftp-boot-toggle');
    if (ftpBoot) ftpBoot.addEventListener('change', function () {
      fetch('/cgi-bin/addons.cgi?action=autostart&id=ftp&enabled=' + (ftpBoot.checked ? '1' : '0'), { method: 'POST', headers: { 'X-Confirm': '1' } })
        .then(function (r) { return r.json(); })
        .then(function (d) { toast(d.message || '', d.ok ? 'ok' : 'error'); loadFtpStatus(); })
        .catch(function () {});
    });

    var mqttBoot = $('mqtt-boot-toggle');
    if (mqttBoot) mqttBoot.addEventListener('change', function () {
      fetch('/cgi-bin/addons.cgi?action=autostart&id=mqtt&enabled=' + (mqttBoot.checked ? '1' : '0'), { method: 'POST', headers: { 'X-Confirm': '1' } })
        .then(function (r) { return r.json(); })
        .then(function (d) { toast(d.message || '', d.ok ? 'ok' : 'error'); loadMqttStatus(); })
        .catch(function () {});
    });
    var mqttSaveBtn = $('mqtt-save');
    if (mqttSaveBtn) mqttSaveBtn.addEventListener('click', mqttSave);

    var ecoToggle = $('eco-toggle');
    var ecoOpts = $('eco-opts');
    if (ecoToggle) {
      ecoToggle.addEventListener('change', function () {
        if (ecoOpts) { ecoOpts.hidden = !ecoToggle.checked; }
      });
    }

    var ecoSave = $('eco-save');
    if (ecoSave) {
      ecoSave.addEventListener('click', function () {
        var tog = $('eco-toggle'), night = $('t-night');
        var parts = ['action=ecopush_set', 'confirm=YES'];
        parts.push('eco_enabled=' + (tog && tog.checked ? '1' : '0'));
        if (night && night.value) parts.push('eco_night=' + encodeURIComponent(night.value));
        toast(t('saving'), 'info');
        fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: parts.join('&') })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (d.ok) { toast(d.message || t('saved'), 'ok'); loadAdvForms(); }
            else { toast(d.message || t('failed'), 'error'); }
          })
          .catch(function () { toast(t('request_failed'), 'error'); });
      });
    }

    var timingSave = $('timing-save');
    if (timingSave) {
      timingSave.addEventListener('click', function () {
        var c = $('t-cloud'), m = $('t-modbus'), a = $('t-aggr');
        var parts = ['action=timing_set', 'confirm=YES'];
        if (c && c.value) parts.push('cloud_upload=' + encodeURIComponent(c.value));
        if (m && m.value) parts.push('modbus_poll=' + encodeURIComponent(m.value));
        if (a && a.value) parts.push('aggregate=' + encodeURIComponent(a.value));
        toast(t('saving'), 'info');
        fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: parts.join('&') })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (d.ok) { toast(d.message || t('saved'), 'ok'); loadAdvForms(); }
            else { toast(d.message || t('failed'), 'error'); }
          })
          .catch(function () { toast(t('request_failed'), 'error'); });
      });
    }
  }

  /* ---------- File upload (Update OpenCCA) ------------------------------ */

  var uploadFile = null;

  function bindUpload() {
    var zone = $('uploadZone');
    var input = $('updateFile');
    var row = $('uploadRow');
    var nameEl = $('uploadName');
    var btn = $('uploadBtn');
    if (!zone || !input) { return; }

    zone.addEventListener('click', function () { input.click(); });

    zone.addEventListener('dragover', function (e) { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', function () { zone.classList.remove('drag-over'); });
    zone.addEventListener('drop', function (e) {
      e.preventDefault(); zone.classList.remove('drag-over');
      if (e.dataTransfer.files.length) { pickFile(e.dataTransfer.files[0]); }
    });

    input.addEventListener('change', function () {
      if (input.files.length) { pickFile(input.files[0]); }
    });

    if (btn) { btn.addEventListener('click', doUpload); }

    function pickFile(f) {
      if (!f.name.match(/\.(tar\.gz|tgz)$/i)) {
        toast(t('select_file'), 'error'); return;
      }
      if (f.size > 1048576) {
        toast(t('file_too_large'), 'error'); return;
      }
      uploadFile = f;
      nameEl.textContent = f.name + ' (' + (f.size / 1024).toFixed(1) + ' KB)';
      row.hidden = false;
    }
  }

  function doUpload() {
    if (!uploadFile) { return; }
    if (!confirm(t('apply_confirm'))) { return; }
    var prog = $('uploadProgress');
    var bar = $('uploadBar');
    if (prog) { prog.hidden = false; }
    if (bar) { bar.style.width = '0'; }

    var xhr = new XMLHttpRequest();
    xhr.open('POST', CFG.api + '?action=update', true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    xhr.upload.addEventListener('progress', function (e) {
      if (e.lengthComputable && bar) {
        bar.style.width = Math.round(e.loaded / e.total * 100) + '%';
      }
    });

    xhr.onload = function () {
      if (bar) { bar.style.width = '100%'; }
      try {
        var d = JSON.parse(xhr.responseText);
        if (d.ok) {
          toast(d.message || t('update_applied'), 'ok');
          uploadFile = null;
          $('uploadRow').hidden = true;
          setTimeout(function () { if (prog) { prog.hidden = true; } }, 2000);
        } else {
          toast(d.message || t('update_failed'), 'error');
        }
      } catch (e) { toast(t('update_failed'), 'error'); }
    };
    xhr.onerror = function () { toast(t('upload_failed'), 'error'); };
    xhr.send(uploadFile);
  }

  function loadAdvStatus() {
    var ok = false, jobs = [loadFtpStatus(), loadMqttStatus()];
    // The form values are read once, and again only if the CCA was unreachable.
    if (!S.advForms) { jobs.push(loadAdvForms()); }
    jobs.push(api('status').then(function (d) {
      if (!d) return;
      ok = true;
      setLive();
      var svc = d.services || {};
      renderSvcButtons('ssh', svc.ssh && svc.ssh.running, $('ssh-status-text'), $('ssh-buttons'));
      renderSvcButtons('telnet', svc.telnet && svc.telnet.running, $('telnet-status-text'), $('telnet-buttons'));
      var sshBoot = $('ssh-boot-toggle');
      if (sshBoot) sshBoot.checked = !!(svc.ssh && svc.ssh.boot);
      var telBoot = $('telnet-boot-toggle');
      if (telBoot) telBoot.checked = !!(svc.telnet && svc.telnet.boot);
      var oc = d.opencca || {}, paSt = $('pa-status');
      if (paSt) {
        paSt.textContent = oc.panel_user ? t('panel_pw_on').replace('{0}', oc.panel_user) : t('panel_pw_off');
        paSt.className = 'card-note ' + (oc.panel_user ? 'addon-ok' : 'addon-err');
        if ($('pa-off')) $('pa-off').hidden = !oc.panel_user;
      }
      var otaEl = $('oc-ota'), otaBtn = $('ota-toggle'), otaWarn = $('ota-warn');
      if (otaEl) {
        otaEl.textContent = oc.ota_blocked ? t('blocked') : t('allowed');
        otaEl.className = 'pill ' + (oc.ota_blocked ? 'pill-green' : 'pill-warn');
      }
      if (otaBtn) {
        otaBtn.textContent = oc.ota_blocked ? t('unblock') : t('block');
        otaBtn.className = 'btn btn-sm' + (oc.ota_blocked ? '' : ' accent');
        otaBtn.onclick = function () { doOtaToggle(oc.ota_blocked); };
      }
      if (otaWarn) { otaWarn.hidden = oc.ota_blocked; }
      var lanEl = $('oc-lan'), lanBtn = $('lan-toggle-btn'), lanSt = oc.lan_access;
      if (lanEl) {
        if (lanSt === 'on') { lanEl.textContent = t('lan_on'); lanEl.className = 'pill pill-green'; }
        else if (lanSt === 'off') { lanEl.textContent = t('lan_off'); lanEl.className = 'pill'; }
        else { lanEl.textContent = t('lan_na'); lanEl.className = 'pill'; }
      }
      if (lanBtn) {
        if (lanSt === 'on') { lanBtn.hidden = false; lanBtn.textContent = t('disable'); lanBtn.className = 'btn btn-sm'; lanBtn.onclick = function () { doLanToggle(true); }; }
        else if (lanSt === 'off') { lanBtn.hidden = false; lanBtn.textContent = t('enable'); lanBtn.className = 'btn btn-sm accent'; lanBtn.onclick = function () { doLanToggle(false); }; }
        else { lanBtn.hidden = true; }
      }
      var lanUrlRow = $('oc-lan-url-row'), lanUrl = $('oc-lan-url');
      if (lanUrlRow && lanUrl) {
        if (lanSt === 'on') {
          var u = window.location.protocol + '//' + window.location.hostname + '/cgi-bin/lmudui';
          lanUrl.href = u; lanUrl.textContent = window.location.protocol + '//' + window.location.hostname + '/'; lanUrlRow.hidden = false;
        } else { lanUrlRow.hidden = true; }
      }
    }).catch(function () { }));
    // Controls unlock together, once they all show the real state.
    Promise.all(jobs).then(function () {
      if (ok) { S.advForms = true; doneLoading(); } else { S.failed = true; loadFailed(); }
    });
    api('ecopush').then(function (d) {
      if (!d) return;
      var badge = $('eco-badge');
      if (badge) {
        if (d.enabled && d.mode === 'night') {
          badge.hidden = false; badge.textContent = t('night'); badge.className = 'eco-badge is-night';
        } else if (d.enabled && d.mode === 'day') {
          badge.hidden = false; badge.textContent = t('day'); badge.className = 'eco-badge is-day';
        } else {
          badge.hidden = true;
        }
      }
      var info = $('eco-sun-info');
      if (info && d.sunrise && d.sunset) {
        info.textContent = d.sunrise + ' – ' + d.sunset;
        info.hidden = false;
      }
    }).catch(function () {});

    api('lda').then(function (d) {
      if (!d) return;
      var textEl = $('lda-status-text'), btnEl = $('lda-buttons');
      if (!textEl || !btnEl) return;
      var on = d.enabled && d.running;
      textEl.textContent = on ? t('lds_running') : d.enabled ? t('lds_auth') : t('lds_disabled');
      textEl.style.color = on ? 'var(--accent)' : 'var(--muted)';
      if (on) {
        btnEl.innerHTML = '<button type="button" class="btn warn" data-action="lda_disable">' + t('disable') + '</button>';
      } else {
        btnEl.innerHTML = '<button type="button" class="btn accent" data-action="lda_enable">' + t('enable') + '</button>';
      }
      btnEl.querySelectorAll('[data-action]').forEach(function (b) {
        b.addEventListener('click', function () { doAdvAction(b.getAttribute('data-action')); });
      });
    }).catch(function () {});
  }

  function renderSvcButtons(svc, running, textEl, btnEl) {
    if (!textEl || !btnEl) return;
    if (running) {
      textEl.textContent = t('svc_running', svc.toUpperCase());
      textEl.style.color = 'var(--accent)';
      btnEl.innerHTML = '<button type="button" class="btn" data-action="' + svc + '_restart">' + t('restart') + '</button>' +
        '<button type="button" class="btn warn" data-action="' + svc + '_stop">' + t('stop') + '</button>';
    } else {
      textEl.textContent = t('svc_not_running', svc.toUpperCase());
      textEl.style.color = 'var(--muted)';
      btnEl.innerHTML = '<button type="button" class="btn accent" data-action="' + svc + '">' + t('enable') + ' ' + svc.toUpperCase() + '</button>';
    }
    btnEl.querySelectorAll('[data-action]').forEach(function (b) {
      b.addEventListener('click', function () { doAdvAction(b.getAttribute('data-action')); });
    });
  }

  function loadFtpStatus() {
    return fetch('/cgi-bin/addons.cgi?view=ftpstatus').then(function (r) { return r.json(); }).then(renderFtpSvc).catch(function () {});
  }
  function ftpSvc(action) {
    fetch('/cgi-bin/addons.cgi?action=service&id=ftp&do=' + action, { method: 'POST', headers: { 'X-Confirm': '1' } })
      .then(function (r) { return r.json(); })
      .then(function (d) { toast(d.message || '', d.ok ? 'ok' : 'error'); setTimeout(loadFtpStatus, 800); })
      .catch(function () {});
  }
  function renderFtpSvc(d) {
    if (!d) return;
    var textEl = $('ftp-status-text'), btnEl = $('ftp-buttons'), tog = $('ftp-boot-toggle'), warn = $('ftp-warn-note');
    if (textEl) {
      textEl.textContent = d.running ? t('svc_running', 'FTP') : t('svc_not_running', 'FTP');
      textEl.style.color = d.running ? 'var(--accent)' : 'var(--muted)';
    }
    if (btnEl) {
      if (d.running) {
        btnEl.innerHTML = '<button type="button" class="btn" data-ftp="restart">' + t('restart') + '</button>' +
          '<button type="button" class="btn warn" data-ftp="stop">' + t('stop') + '</button>';
      } else {
        btnEl.innerHTML = '<button type="button" class="btn accent" data-ftp="start">' + t('enable') + ' FTP</button>';
      }
      btnEl.querySelectorAll('[data-ftp]').forEach(function (b) {
        b.addEventListener('click', function () { ftpSvc(b.getAttribute('data-ftp')); });
      });
    }
    if (tog) tog.checked = !!d.autostart;
    if (warn) warn.textContent = t('ftp_warn');
  }

  function loadMqttStatus() {
    return fetch('/cgi-bin/addons.cgi?view=mqttstatus').then(function (r) { return r.json(); }).then(renderMqttStatus).catch(function () {});
  }
  function mqttSvc(action) {
    fetch('/cgi-bin/addons.cgi?action=service&id=mqtt&do=' + action, { method: 'POST', headers: { 'X-Confirm': '1' } })
      .then(function (r) { return r.json(); })
      .then(function (d) { toast(d.message || '', d.ok ? 'ok' : 'error'); setTimeout(loadMqttStatus, 800); })
      .catch(function () {});
  }
  function mqttSave() {
    var enc = encodeURIComponent;
    var mode = (document.querySelector('input[name="mqtt-mode"]:checked') || {}).value || 'agg';
    var fields = {
      broker: ($('mqtt-broker').value || '').trim(),
      port: $('mqtt-port').value || '1883',
      user: $('mqtt-user').value || '',
      pass: $('mqtt-pass').value || '',
      prefix: ($('mqtt-prefix').value || '').trim() || 'opencca',
      interval: $('mqtt-interval').value || '30',
      mode: mode
    };
    var msg = $('mqtt-msg');
    if (!fields.broker) {
      if (msg) { msg.textContent = t('mqtt_need_broker'); msg.className = 'card-note addon-err'; }
      return;
    }
    var body = [];
    for (var k in fields) { if (fields.hasOwnProperty(k)) body.push(k + '=' + enc(fields[k])); }
    if (msg) { msg.textContent = t('loading'); msg.className = 'card-note'; }
    fetch('/cgi-bin/addons.cgi?action=config&id=mqtt', {
      method: 'POST',
      headers: { 'X-Confirm': '1', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.join('&')
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (msg) { msg.textContent = d.message || ''; msg.className = 'card-note ' + (d.ok ? 'addon-ok' : 'addon-err'); }
      if (d.ok && $('mqtt-pass')) { $('mqtt-pass').value = ''; }
      if (d.ok) { renderMqttStatus.done = true; loadMqttStatus(); }
    }).catch(function (e) { if (msg) { msg.textContent = 'Error: ' + e; msg.className = 'card-note addon-err'; } });
  }
  function renderMqttStatus(d) {
    if (!d) return;
    var textEl = $('mqtt-status-text'), btnEl = $('mqtt-buttons'), tog = $('mqtt-boot-toggle');
    if (textEl) {
      textEl.textContent = d.running ? t('svc_running', 'MQTT') : t('svc_not_running', 'MQTT');
      textEl.style.color = d.running ? 'var(--accent)' : 'var(--muted)';
    }
    if (btnEl) {
      if (d.running) {
        btnEl.innerHTML = '<button type="button" class="btn" data-mqtt="restart">' + t('restart') + '</button>' +
          '<button type="button" class="btn warn" data-mqtt="stop">' + t('stop') + '</button>';
      } else {
        btnEl.innerHTML = '<button type="button" class="btn accent" data-mqtt="start">' + t('enable') + ' MQTT</button>';
      }
      btnEl.querySelectorAll('[data-mqtt]').forEach(function (b) {
        b.addEventListener('click', function () { mqttSvc(b.getAttribute('data-mqtt')); });
      });
    }
    if (tog) tog.checked = !!d.autostart;
    // Prefill the form once, so a later status refresh never clobbers what the user is typing.
    if (!renderMqttStatus.done && d.config && $('mqtt-broker')) {
      var c = d.config;
      $('mqtt-broker').value = c.broker || '';
      $('mqtt-port').value = c.port || '1883';
      $('mqtt-user').value = c.user || '';
      $('mqtt-prefix').value = c.prefix || 'opencca';
      if ($('mqtt-interval')) $('mqtt-interval').value = c.interval || '30';
      var r = $('mqtt-mode-' + (c.mode === 'full' ? 'full' : 'agg'));
      if (r) r.checked = true;
      if ($('mqtt-pass')) $('mqtt-pass').placeholder = c.has_pass ? '•••••• (saved)' : '••••••';
      renderMqttStatus.done = true;
    }
  }

  // New signed release found by the daily check on the CCA: a banner on every
  // page (except Update, which lists it) with Update and Ignore, plus a dot on
  // the Update tab. Ignore skips only that version; the next one shows again.
  function checkUpdateNotice() {
    if (DEMO) { return; }
    fetch('/cgi-bin/update.cgi?view=notice', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      var old = $('upd-banner');
      if (old) { old.parentNode.removeChild(old); }
      var show = !!(d && d.ok && d.show && d.build);
      var tab = document.querySelector('.tabbar a[href="update.html"]');
      if (tab) { tab.classList.toggle('has-update', show); }
      var moreTab = document.querySelector('.tabbar .tab-more');
      if (moreTab) { moreTab.classList.toggle('has-update', show); }
      var m = document.querySelector('main');
      if (!show || !m || document.body.getAttribute('data-page') === 'update') { return; }
      var b = document.createElement('div');
      b.id = 'upd-banner';
      b.className = 'upd-banner';
      b.setAttribute('role', 'status');
      b.innerHTML = '<div class="upd-banner-txt"><b></b><span></span></div>' +
        '<div class="upd-banner-act"><a class="btn primary" href="update.html"></a><button type="button" class="btn"></button></div>';
      b.querySelector('b').textContent = t('upd_banner', d.build);
      b.querySelector('.upd-banner-txt span').textContent = d.notes || '';
      b.querySelector('a').textContent = t('upd_banner_go');
      var skip = b.querySelector('button');
      skip.textContent = t('upd_banner_skip');
      skip.addEventListener('click', function () {
        skip.disabled = true;
        fetch('/cgi-bin/update.cgi', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'action=ignore&tag=' + encodeURIComponent(d.tag) })
          .then(function (r) { return r.json(); })
          .then(function (x) {
            if (!x || !x.ok) { throw new Error((x && x.message) || ''); }
            if (b.parentNode) { b.parentNode.removeChild(b); }
            if (tab) { tab.classList.remove('has-update'); }
            if (moreTab) { moreTab.classList.remove('has-update'); }
            toast(t('upd_banner_skipped', d.build), 'ok', 6000);
          })
          .catch(function (e) { skip.disabled = false; toast((e && e.message) || t('gw_not_responding'), 'error'); });
      });
      var pw = $('pw-default-banner');
      m.insertBefore(b, pw ? pw.nextSibling : m.firstChild);
    }).catch(function () {});
  }

  function doAdvAction(action) {
    var body = 'action=' + encodeURIComponent(action) + '&confirm=YES';

    if (action === 'root') {
      var rp = $('root-password');
      body += '&password=' + encodeURIComponent(rp ? rp.value : '');
    } else if (action === 'web') {
      var wp = $('web-password');
      body += '&password=' + encodeURIComponent(wp ? wp.value : '');
    } else if (action === 'reboot') {
      if (!confirm(t('reboot_confirm'))) return;
    } else if (action === 'panel_auth_set') {
      var pu = ($('pa-user') ? $('pa-user').value : '').trim();
      var p1 = $('pa-pass') ? $('pa-pass').value : '', p2 = $('pa-pass2') ? $('pa-pass2').value : '';
      if (!/^[A-Za-z0-9._-]{1,32}$/.test(pu)) { toast(t('pw_bad_user'), 'error'); return; }
      if (p1.length < 8) { toast(t('pw_short'), 'error'); return; }
      if (p1 !== p2) { toast(t('pw_mismatch'), 'error'); return; }
      body += '&user=' + encodeURIComponent(pu) + '&password=' + encodeURIComponent(p1);
    } else if (action === 'panel_auth_off') {
      if (!confirm(t('panel_pw_confirm_off'))) return;
    }

    toast(action + '...', 'info');

    fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.ok && action === 'reboot') { waitReboot(); return; }
        if (d.ok) {
          toast(d.message || t('done'), 'ok');
          if (action === 'root' && $('root-password')) $('root-password').value = '';
          if (action === 'web' && $('web-password')) $('web-password').value = '';
          if (action === 'panel_auth_set') {
            $('pa-pass').value = ''; $('pa-pass2').value = '';
            setTimeout(function () { location.reload(); }, 1500);
          }
          loadAdvStatus();
        } else {
          toast(d.message || d.error || t('failed'), 'error');
        }
      })
      .catch(function () { toast(t('request_failed'), 'error'); });
  }

  /* ---------- Shared exports for diagnostics.html / advanced.html -------- */

  window.OpenCCA = { cfg: CFG, api: api, toast: toast, tween: tween, every: every, heat: heat, esc: esc, $: $, eventsSeen: eventsSeen, eventRow: eventRow, loaded: doneLoading, loadFailed: loadFailed, busy: busy };

  /* ---------- Boot ------------------------------------------------------- */

  function initLang() {
    var sel = $('langSel');
    if (!sel || !window.OC_LANGS) return;
    var langs = window.OC_LANGS;
    sel.innerHTML = '';
    Object.keys(langs).forEach(function (code) {
      var o = document.createElement('option');
      o.value = code;
      o.textContent = langs[code]._name;
      sel.appendChild(o);
    });
    sel.value = window.OC_LANG || 'en';
    // Show a short code (IT) in the bar; the native picker still lists full names.
    var pick = document.createElement('label');
    pick.className = 'lang-pick';
    var code = document.createElement('span');
    code.className = 'lang-code'; code.setAttribute('aria-hidden', 'true');
    sel.parentNode.insertBefore(pick, sel);
    pick.appendChild(code); pick.appendChild(sel);
    function showCode() { code.textContent = sel.value.toUpperCase(); }
    sel.addEventListener('change', function () { setLang(sel.value); showCode(); });
    setLang(sel.value, false); showCode();
  }

  // Every page starts with main.is-loading (placeholders, locked controls) and
  // leaves it when its first data arrives. If the CCA does not answer, the
  // placeholders stay still under a notice, and each page keeps retrying.
  function doneLoading() {
    var m = document.querySelector('main'), e = $('loadErr');
    if (m) { m.classList.remove('is-loading', 'is-failed'); m.removeAttribute('aria-busy'); }
    if (e) { e.parentNode.removeChild(e); }
  }
  // Returns false when the page already has data: the caller then reports as usual.
  function loadFailed() {
    var m = document.querySelector('main');
    if (!m || !m.classList.contains('is-loading')) { return false; }
    m.classList.add('is-failed');
    if (!$('loadErr')) {
      var e = document.createElement('p');
      e.id = 'loadErr'; e.className = 'load-err'; e.setAttribute('role', 'alert');
      e.setAttribute('data-i18n', 'load_failed'); e.textContent = t('load_failed');
      m.insertBefore(e, m.firstChild);
    }
    return true;
  }
  // Thin moving bar under the top bar while a later request runs (CSS shows it
  // only when it takes more than a moment).
  function busy(p) {
    var m = document.querySelector('main'), n;
    if (!m) { return p; }
    n = m._busy = (m._busy || 0) + 1;
    m.classList.add('is-busy');
    function end() { if (m._busy === n) { m.classList.remove('is-busy'); } }
    p.then(end, end);
    return p;
  }

  function initCollapse(page) {
    var saved;
    try { saved = JSON.parse(store('collapsed') || '[]'); } catch (e) { saved = []; }
    if (!Array.isArray(saved)) { saved = []; }

    var cards = document.querySelectorAll('section.card');
    for (var i = 0; i < cards.length; i++) {
      (function (card) {
        var head = card.querySelector(':scope > .card-head');
        var h2 = head && head.querySelector('h2');
        if (!h2) { return; }
        var key = page + ':' + (card.id || h2.getAttribute('data-i18n') || h2.textContent.trim());

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'icon-btn collapse-btn';
        btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
        head.appendChild(btn);
        h2.classList.add('is-toggle');

        function apply(closed) {
          card.classList.toggle('is-collapsed', closed);
          btn.setAttribute('aria-expanded', closed ? 'false' : 'true');
          btn.setAttribute('aria-label', h2.textContent.trim());
        }
        function toggle() {
          var closed = !card.classList.contains('is-collapsed');
          apply(closed);
          var at = saved.indexOf(key);
          if (closed && at < 0) { saved.push(key); }
          if (!closed && at >= 0) { saved.splice(at, 1); }
          store('collapsed', JSON.stringify(saved));
        }
        apply(saved.indexOf(key) >= 0);
        btn.addEventListener('click', toggle);
        h2.addEventListener('click', toggle);
      })(cards[i]);
    }
  }

  /* ---------- Add-ons page ---------------------------------------------- */

  function initAddons() {
    var ADDONS_API = '/cgi-bin/addons.cgi';

    function fmtKB(kb) {
      if (kb > 1048576) return (kb / 1048576).toFixed(1) + ' GB';
      if (kb > 1024) return (kb / 1024).toFixed(0) + ' MB';
      return kb + ' KB';
    }

    function addonMsg(id, txt, isErr) {
      var el = $('msg-' + id);
      if (el) { el.textContent = txt; el.className = 'card-note' + (isErr ? ' addon-err' : ' addon-ok'); }
    }

    function addonAction(url, id, loadingMsg) {
      addonMsg(id, loadingMsg || t('loading'));
      return fetch(ADDONS_API + url, {
        method: 'POST', headers: { 'X-Confirm': '1' }
      }).then(function (r) { return r.json(); }).then(function (d) {
        addonMsg(id, d.message, !d.ok);
        if (d.ok) setTimeout(loadAddons, 1000);
        return d;
      }).catch(function (e) { addonMsg(id, 'Error: ' + e, true); });
    }

    function pollProgress(id) {
      var iv = setInterval(function () {
        fetch(ADDONS_API + '?view=progress&id=' + id).then(function (r) { return r.json(); }).then(function (d) {
          if (d.downloading) {
            addonMsg(id, d.progress || t('loading'));
          } else {
            clearInterval(iv);
            addonMsg(id, d.progress === 'done' ? t('addon_done') : (d.progress || ''), d.progress !== 'done');
            setTimeout(loadAddons, 500);
          }
        }).catch(function () { clearInterval(iv); });
      }, 2000);
    }

    // expose to onclick handlers
    window.addonDownload = function (id) {
      if (!confirm(t('addon_confirm_download').replace('{0}', id))) return;
      addonAction('?action=download&id=' + id, id, t('addon_downloading'));
      setTimeout(function () { pollProgress(id); }, 500);
    };
    window.addonSvc = function (id, action) {
      var labels = { start: t('addon_starting'), stop: t('addon_stopping'), restart: t('addon_restarting') };
      if (!confirm(t('addon_confirm_svc').replace('{0}', id).replace('{1}', action))) return;
      addonAction('?action=service&id=' + id + '&do=' + action, id, labels[action] || t('loading'));
    };
    window.addonRemove = function (id) {
      if (!confirm(t('addon_confirm_remove').replace('{0}', id))) return;
      addonAction('?action=remove&id=' + id, id, t('addon_removing'));
    };
    window.addonAutostart = function (id, cb) {
      var val = cb.checked ? '1' : '0';
      addonAction('?action=autostart&id=' + id + '&enabled=' + val, id,
        cb.checked ? t('addon_autostart_on') : t('addon_autostart_off'));
    };

    function renderTsConn(d) {
      var box = $('ts-conn'); if (!box) return;
      var h = '';
      if (!d.daemon) {
        h = '<p class="card-note addon-err">' + t('ts_needs_daemon') + '</p>';
      } else if (d.backend === 'Running' && d.ip) {
        h = '<p class="card-note addon-ok">' + t('ts_connected') + ' &middot; <code>' + esc(d.ip) + '</code></p>';
        h += '<div class="btn-row"><button type="button" class="btn warn" onclick="tsLogout()">' + t('ts_logout') + '</button></div>';
      } else if (d.auth_url) {
        h = '<p class="card-note">' + t('ts_login_hint') + '</p>';
        h += '<p class="card-note"><a href="' + esc(d.auth_url) + '" target="_blank" rel="noopener noreferrer">' + esc(d.auth_url) + '</a></p>';
        h += '<div class="btn-row"><button type="button" class="btn" onclick="tsRefresh()">' + t('ts_refresh') + '</button></div>';
      } else {
        h = '<p class="card-note">' + t('ts_not_connected') + '</p>';
        h += '<div class="btn-row"><button type="button" class="btn accent" onclick="tsLogin()">' + t('ts_connect') + '</button></div>';
      }
      box.innerHTML = h;
    }
    function loadTsStatus() {
      fetch(ADDONS_API + '?view=tsstatus').then(function (r) { return r.json(); }).then(renderTsConn).catch(function () {});
    }
    window.tsRefresh = loadTsStatus;
    window.tsLogin = function () {
      var box = $('ts-conn'); if (box) box.innerHTML = '<p class="card-note">' + t('ts_connecting') + '</p>';
      fetch(ADDONS_API + '?action=service&id=tailscale&do=login', { method: 'POST', headers: { 'X-Confirm': '1' } })
        .then(function (r) { return r.json(); }).then(function (d) {
          if (d.auth_url) { renderTsConn({ daemon: true, auth_url: d.auth_url }); }
          else { loadTsStatus(); }
          var tries = 0;
          var iv = setInterval(function () {
            tries++;
            fetch(ADDONS_API + '?view=tsstatus').then(function (r) { return r.json(); }).then(function (s) {
              if (s.backend === 'Running' && s.ip) { clearInterval(iv); renderTsConn(s); toast(t('ts_connected'), 'ok'); }
              else if (tries > 150) { clearInterval(iv); }
            }).catch(function () {});
          }, 2000);
        }).catch(function () { loadTsStatus(); });
    };
    window.tsLogout = function () {
      if (!confirm(t('ts_logout_confirm'))) return;
      fetch(ADDONS_API + '?action=service&id=tailscale&do=logout', { method: 'POST', headers: { 'X-Confirm': '1' } })
        .then(function (r) { return r.json(); }).then(function () { loadTsStatus(); }).catch(function () {});
    };

    function renderAddons(data) {
      var u = data.usb;
      var usbIcon = $('usb-icon');
      var usbLabel = $('usb-label');
      var usbDetail = $('usb-detail');
      doneLoading();
      if (u.mounted) {
        if (usbIcon) usbIcon.textContent = '✅';
        usbLabel.textContent = t('usb_mounted');
        usbDetail.textContent = fmtKB(u.avail_kb) + ' ' + t('free_on') + ' ' + fmtKB(u.total_kb);
      } else {
        if (usbIcon) usbIcon.textContent = '❌';
        var problem = usbProblem(u.state);
        usbLabel.textContent = t(problem ? 'usb_not_usable' : 'usb_not_found');
        usbDetail.textContent = '';
        $('no-usb').querySelector('p').textContent = problem || t('usb_required');
        $('no-usb').style.display = '';
        $('addons-list').innerHTML = '';
        return;
      }
      $('no-usb').style.display = 'none';

      var box = $('addons-list');
      box.innerHTML = '';
      data.addons.forEach(function (a) {
        var card = document.createElement('section');
        card.className = 'card';
        card.id = 'card-' + a.id;
        var h = '<div class="card-head"><h2>' + esc(a.name);
        if (a.installed) h += ' <span class="badge accent">' + t('addon_installed') + '</span>';
        if (a.running) h += ' <span class="badge ok">' + t('addon_active') + ' (PID ' + a.pid + ')</span>';
        else if (a.installed) h += ' <span class="badge warn">' + t('addon_stopped') + '</span>';
        if (a.downloading) h += ' <span class="badge">' + t('addon_downloading') + '</span>';
        h += '</h2></div>';
        h += '<p class="card-note">' + esc(a.description) + '</p>';
        if (a.id === 'ftp') {
          h += '<p class="card-note addon-err">' + t('ftp_warn') + '</p>';
        }
        if (a.installed && !a.builtin) {
          h += '<p class="card-note">';
          if (a.version) h += 'v' + esc(a.version) + ' &middot; ';
          h += fmtKB(a.size_kb);
          h += '</p>';
        }
        h += '<p class="card-note" id="msg-' + a.id + '"></p>';
        h += '<div class="btn-row">';
        if (!a.installed && !a.downloading && !a.builtin) {
          h += '<button type="button" class="btn accent" onclick="addonDownload(\'' + a.id + '\')">' + t('addon_install') + '</button>';
        } else if (a.installed && !a.downloading && !a.builtin) {
          h += '<button type="button" class="btn" onclick="addonDownload(\'' + a.id + '\')">' + t('addon_update') + '</button>';
        }
        if (a.downloading) {
          h += '<button type="button" class="btn" disabled>' + t('addon_downloading') + '</button>';
        }
        if (a.installed && a.running) {
          h += '<button type="button" class="btn" onclick="addonSvc(\'' + a.id + '\',\'restart\')">' + t('addon_restart') + '</button>';
          h += '<button type="button" class="btn warn" onclick="addonSvc(\'' + a.id + '\',\'stop\')">' + t('addon_stop') + '</button>';
        } else if (a.installed && !a.running) {
          h += '<button type="button" class="btn accent" onclick="addonSvc(\'' + a.id + '\',\'start\')">' + t('addon_start') + '</button>';
        }
        if (a.installed && !a.running && !a.downloading && !a.builtin) {
          h += '<button type="button" class="btn warn" onclick="addonRemove(\'' + a.id + '\')">' + t('addon_remove') + '</button>';
        }
        h += '</div>';
        if (a.installed) {
          var chk = a.autostart ? ' checked' : '';
          h += '<div class="boot-row">';
          h += '<span class="boot-label">' + t('autostart') + '</span>';
          h += '<label class="toggle-label" for="autostart-' + a.id + '">';
          h += '<input type="checkbox" id="autostart-' + a.id + '"' + chk + ' onchange="addonAutostart(\'' + a.id + '\',this)">';
          h += '<span class="toggle-track"><i class="toggle-thumb"></i></span>';
          h += '</label>';
          h += '</div>';
        }
        if (a.id === 'tailscale' && a.installed) {
          h += '<div id="ts-conn" class="ts-conn"><p class="card-note">' + t('loading') + '</p></div>';
        }
        card.innerHTML = h;
        box.appendChild(card);
        if (a.downloading) pollProgress(a.id);
        if (a.id === 'tailscale' && a.installed) loadTsStatus();
      });
    }

    function loadAddons() {
      fetch(ADDONS_API + '?view=addons')
        .then(function (r) { return r.json(); })
        .then(renderAddons)
        .catch(function (e) {
          if (loadFailed()) { setTimeout(loadAddons, 5000); return; }
          $('usb-label').textContent = 'Error: ' + e;
        });
    }

    // A language change writes the initial texts back: load the page state again.
    window.OC_onLangChange = loadAddons;
    loadAddons();
  }

  function initUpdate() {
    bindUpload();
    var UPD = '/cgi-bin/update.cgi';
    var BUSY_UPD = { downloading: 1, verifying: 1, applying: 1 };
    var BUSY_INS = { uploading: 1, validating: 1, preparing_backup: 1, preflight: 1, installing: 1, verifying: 1, rebooting: 1 };
    var timer = null;
    var inst = null;

    function getJSON(q) { return fetch(UPD + q, { cache: 'no-store' }).then(function (r) { return r.json(); }); }
    function post(body) {
      return fetch(UPD, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body })
        .then(function (r) { return r.json(); });
    }
    function note(id, txt, err) {
      var el = $(id);
      if (el) { el.textContent = txt || ''; el.className = 'card-note' + (err ? ' addon-err' : (txt ? ' addon-ok' : '')); }
    }
    // Live "still working" feedback for the slow phases (download, validate,
    // backup, install): a pulsing dot plus seconds elapsed in the current phase,
    // ticked client-side so the line never looks frozen between status polls.
    var work = { key: null, id: null, t0: 0, iv: null };
    function workElapsed() { return Math.max(0, Math.round((Date.now() - work.t0) / 1000)); }
    function workPaint() {
      if (!work.id) return;
      var el = $(work.id); if (!el) return;
      var s = el.querySelector('.secs'); if (s) s.textContent = fmtDur(workElapsed());
    }
    function working(id, txt, key) {
      var el = $(id); if (!el) return;
      if (work.key !== key) { work.key = key; work.id = id; work.t0 = Date.now(); }
      el.className = 'card-note addon-ok working';
      el.innerHTML = '<span class="spin"></span>' + esc(txt || '') + ' <span class="secs">' + fmtDur(workElapsed()) + '</span>';
      if (!work.iv) work.iv = setInterval(workPaint, 1000);
      workPaint();
    }
    function stopWorking(id) {
      if (id && work.id !== id) return;
      work.key = null; work.id = null;
      if (work.iv) { clearInterval(work.iv); work.iv = null; }
    }
    // Dedicated full-screen install view: a stepper (download -> verify -> backup
    // -> install -> reboot), the current phase with elapsed seconds, and the
    // interactive backup / install / reboot controls. It opens the moment an
    // install starts and drives every phase, so the flow never scatters as text
    // under the release list. During the reboot a ping loop reloads the page as
    // soon as the CCA is back online.
    var INST_STEPS = ['download', 'verify', 'backup', 'install', 'reboot'];
    var instOpen = false, instTag = null, instPatched = false, instT0 = 0, instIv = null, pingIv = null, instStepCur = null;
    function openInst(build) {
      if (build != null && build !== '') setText('upd-install-build', build);
      var v = $('inst-view'); if (!v) return;
      if (!instOpen) { instOpen = true; v.hidden = false; document.body.classList.add('inst-lock'); }
    }
    function closeInst() {
      var v = $('inst-view'); if (v) v.hidden = true;
      instOpen = false; instStepCur = null; instTag = null; instPatched = false;
      instOverlay(true);
      instProgress(0, 0);
      document.body.classList.remove('inst-lock');
      if (instIv) { clearInterval(instIv); instIv = null; }
      if (pingIv) { clearInterval(pingIv); pingIv = null; }
    }
    // An overlay update has no backup or reboot step: hide those two. It is the
    // normal case, so the page starts that way; only a full image shows them.
    function instOverlay(on) {
      var ol = $('inst-steps'); if (ol) ol.classList.toggle('overlay', on);
    }
    // 'patched' is the updater's final state for an overlay. It stays on disk, so
    // it is shown only to a page that followed the update. Closing the view
    // reloads the page, because the update replaced the dashboard files.
    function showPatched() {
      instPatched = true;
      instOverlay(true);
      instStep('done');
      instMsg(t('upd_patched'));
      $('upd-install-msg').className = 'inst-msg ok';
      $('upd-discard').hidden = true;
      $('upd-done').hidden = false;
      $('inst-close').hidden = false;
    }
    function instStep(active) {
      if (active !== instStepCur) { instStepCur = active; instT0 = Date.now(); }
      // 'done': every step completed (new boot confirmed)
      var ai = active === 'done' ? INST_STEPS.length : INST_STEPS.indexOf(active);
      Array.prototype.forEach.call(document.querySelectorAll('#inst-steps li'), function (li) {
        var i = INST_STEPS.indexOf(li.getAttribute('data-step'));
        li.className = i < ai ? 'done' : (i === ai ? 'active' : '');
      });
    }
    function instWorking(msg) {
      var el = $('upd-install-msg'); if (!el) return;
      el.className = 'inst-msg working';
      var secs = fmtDur((Date.now() - instT0) / 1000);
      el.innerHTML = '<span class="spin"></span>' + esc(msg || '') + ' <span class="secs" id="instSecs">' + secs + '</span>';
      if (!instIv) instIv = setInterval(function () { var s = $('instSecs'); if (s) s.textContent = fmtDur((Date.now() - instT0) / 1000); }, 1000);
    }
    function instMsg(msg, err) {
      if (instIv) { clearInterval(instIv); instIv = null; }
      var el = $('upd-install-msg'); if (!el) return;
      el.className = 'inst-msg' + (err ? ' err' : '');
      el.textContent = msg || '';
    }
    // Download progress bar: the status reports bytes written so far (got) and
    // the manifest size (total); speed and time left come from the last sample.
    var prog = { got: 0, ts: 0, bps: 0 };
    function fmtMB(b) { return (b / 1048576).toFixed(1); }
    function instProgress(got, total) {
      var box = $('inst-prog'); if (!box) return;
      if (!(total > 0)) { box.hidden = true; prog.got = 0; prog.ts = 0; prog.bps = 0; return; }
      got = Math.min(Math.max(got || 0, 0), total);
      var now = Date.now();
      if (prog.ts && got >= prog.got && now > prog.ts) {
        var inst = (got - prog.got) * 1000 / (now - prog.ts);
        prog.bps = prog.bps ? prog.bps * 0.6 + inst * 0.4 : inst;
      }
      prog.got = got; prog.ts = now;
      var pct = Math.floor(got * 100 / total);
      box.hidden = false;
      $('inst-prog-fill').style.width = pct + '%';
      $('inst-prog-track').setAttribute('aria-valuenow', String(pct));
      setText('inst-prog-pct', pct + '%');
      var info = fmtMB(got) + ' / ' + fmtMB(total) + ' MB';
      if (prog.bps > 1024 && got < total) {
        info += ' \u00b7 ' + (prog.bps >= 1048576 ? (prog.bps / 1048576).toFixed(1) + ' MB/s' : Math.round(prog.bps / 1024) + ' KB/s');
        info += ' \u00b7 ~' + fmtDur(Math.max(1, (total - got) / prog.bps));
      }
      setText('inst-prog-info', info);
    }
    // Reboot: "about two minutes" plus a timer that counts from the click (kept
    // across a reload in sessionStorage). The CCA keeps answering for a few
    // seconds after the click, so the reload check starts 30 s after it.
    var RB_KEY = 'opencca-reboot-t0';
    function startPing(clicked) {
      var t0 = 0;
      try { if (clicked) sessionStorage.setItem(RB_KEY, String(Date.now())); t0 = +sessionStorage.getItem(RB_KEY) || 0; } catch (e) { }
      if (Date.now() - t0 > 600000) t0 = clicked ? Date.now() : 0;
      instStep('reboot');
      if (t0) instT0 = t0;
      instWorking(t('reboot_wait'));
      if (pingIv) { return; }
      pingIv = setTimeout(function () {
        pingIv = setInterval(function () {
          fetch(location.pathname + '?_=' + Date.now(), { cache: 'no-store', method: 'HEAD' })
            .then(function (r) { if (r && (r.ok || r.status === 401)) { location.reload(); } })
            .catch(function () { });
        }, 3000);
      }, Math.max(0, 30000 - (Date.now() - (t0 || Date.now()))));
    }
    function fmtSize(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB'; }
    function schedule(ms) { clearTimeout(timer); timer = setTimeout(refresh, ms); }

    function releaseRowHtml(r, lead) {
      var ver = '<span class="upd-rel-ver">' + esc(r.build || r.tag) + '</span>';
      if (r.signed === false) {
        return '<div class="upd-rel-head">' + ver + '<span class="upd-chip warn">' + t('upd_unsigned') + '</span></div>';
      }
      var h = '';
      if (lead && r.newer) h += '<div class="upd-rel-eyebrow"><span class="upd-dot" aria-hidden="true"></span>' + t('upd_avail') + '</div>';
      h += '<div class="upd-rel-head">' + ver + '<span class="upd-chip ok"><span aria-hidden="true">&#10003;</span>' + t('upd_signed') + '</span></div>';
      h += '<div class="upd-rel-meta">' + (r.type === 'image' ? '<span>' + t('upd_image') + '</span>' : '') + '<span>' + fmtSize(r.size) + '</span></div>';
      if (r.notes) h += '<p class="upd-rel-notes">' + esc(r.notes) + '</p>';
      h += '<button type="button" class="btn block upd-rel-cta ' + (lead ? 'primary' : 'accent') + '" data-tag="' + esc(r.tag) + '"' +
        (r.installable ? '' : ' disabled') + '>' + (r.installable ? '<span class="upd-ico" aria-hidden="true">&#8595;</span>' : '') +
        '<span>' + t(r.installable ? 'upd_fetch' : 'upd_not_installable') + '</span></button>';
      return h;
    }

    function releaseRow(r, lead) {
      var row = document.createElement('div');
      row.className = 'upd-release' + (lead ? ' is-lead' : '');
      row.innerHTML = releaseRowHtml(r, lead);
      return row;
    }

    function renderReleases(d) {
      var box = $('upd-releases');
      box.innerHTML = '';
      if (!d.ok) { note('upd-check-msg', d.message, true); return; }
      $('upd-current').textContent = d.current || '?';
      var list = (d.releases || []).filter(function (r) { return r.signed === false || r.newer; });
      note('upd-check-msg', list.length ? '' : t('upd_none'));
      if (!list.length) return;
      box.appendChild(releaseRow(list[0], true));
      var older = d.older || [];
      if (!older.length) return;
      var tog = document.createElement('button');
      tog.type = 'button';
      tog.className = 'upd-older-toggle';
      tog.setAttribute('aria-expanded', 'false');
      tog.innerHTML = '<span>' + t('upd_older') + ' (' + older.length + ')</span><span class="upd-older-chev">▾</span>';
      var wrap = document.createElement('div');
      wrap.className = 'upd-older-list';
      wrap.hidden = true;
      // only the names: details and signature are read when one is downloaded
      older.forEach(function (tag) {
        var row = document.createElement('div');
        row.className = 'upd-release';
        row.innerHTML = '<div class="upd-rel-head"><span class="upd-rel-ver">' + esc(tag.replace(/^v/, '')) + '</span></div>' +
          '<button type="button" class="btn block upd-rel-cta accent" data-tag="' + esc(tag) + '"><span class="upd-ico" aria-hidden="true">&#8595;</span><span>' + t('upd_fetch') + '</span></button>';
        wrap.appendChild(row);
      });
      tog.addEventListener('click', function () {
        var open = wrap.hidden;
        wrap.hidden = !open;
        tog.setAttribute('aria-expanded', open ? 'true' : 'false');
        tog.classList.toggle('open', open);
      });
      box.appendChild(tog);
      box.appendChild(wrap);
    }

    function check() {
      note('upd-check-msg', t('upd_checking'));
      $('upd-check').disabled = true;
      getJSON('?view=check').then(renderReleases).catch(function () { note('upd-check-msg', t('upd_check_failed'), true); })
        .then(function () { $('upd-check').disabled = false; });
    }

    // Installer phase -> stepper step. uploading/validating are the installer
    // receiving and checking the downloaded IMG, so they belong to Verify: an
    // unmapped phase used to fall back to Install, making the stepper jump
    // ahead and then back to Backup once the installer reached ready.
    var PH_STEP = { uploading: 'verify', validating: 'verify', preparing_backup: 'backup', ready: 'backup', preflight: 'install', installing: 'install', verifying: 'install', installed: 'reboot', rebooting: 'reboot', booted: 'done' };
    // A finished install (booted) is shown once as a success; after Done the
    // job is discarded so the view does not reopen on every visit. The id is
    // also remembered locally for backends that refuse discard after install.
    var DONE_KEY = 'opencca-inst-done';
    function doneSeen(id) { try { return !!id && localStorage.getItem(DONE_KEY) === id; } catch (e) { return false; } }
    function finishInst() {
      if (inst && inst.id) { try { localStorage.setItem(DONE_KEY, inst.id); } catch (e) { } }
      post('action=discard').catch(function () { });
      closeInst();
    }
    function renderInstaller(d) {
      inst = d;
      var ph = d.phase || 'idle';
      if (ph === 'idle' || ph === 'refused') { return; }
      if (ph === 'booted' && doneSeen(d.id)) { return; }
      openInst(d.build || '');
      instOverlay(false);
      if (ph === 'error') { instMsg(d.msg, true); }
      else if (ph === 'booted') { try { sessionStorage.removeItem(RB_KEY); } catch (e) { } instStep('done'); instMsg(d.msg); $('upd-install-msg').className = 'inst-msg ok'; }
      else { instStep(PH_STEP[ph] || instStepCur || 'verify'); if (BUSY_INS[ph]) { instWorking(d.msg); } else { instMsg(d.msg); } }
      var ready = ph === 'ready';
      $('upd-backup').hidden = !(ready && !d.backup_token);
      $('upd-skip-backup').hidden = !(ready && !d.backup_token);
      $('upd-backup-step').hidden = !(ready && d.backup_token);
      if (ready && d.backup_token) $('upd-backup-link').href = UPD + '?view=backup&token=' + encodeURIComponent(d.backup_token);
      $('upd-reboot').hidden = ph !== 'installed';
      $('upd-done').hidden = ph !== 'booted';
      $('upd-discard').hidden = !(ready || ph === 'error');
      $('inst-close').hidden = !(ph === 'error' || ph === 'booted');
      if (ph === 'rebooting') { startPing(); }
      if (BUSY_INS[ph] && ph !== 'rebooting') schedule(3000);
    }

    // The updater's own messages are in Italian: say the same in the page language.
    function updText(s) {
      if (s.phase === 'downloading') { return t(s.total > 0 ? 'upd_st_download' : 'upd_st_manifest'); }
      if (s.phase === 'verifying') { return t('upd_st_verify'); }
      return t('upd_st_apply', (s.tag || '').replace(/^v/, ''));
    }

    function refresh() {
      getJSON('?view=status').then(function (s) {
        $('upd-current').textContent = s.current || '?';
        if (BUSY_UPD[s.phase]) {
          openInst((s.tag || '').replace(/^v/, ''));
          instStep(s.phase === 'downloading' ? 'download' : (s.phase === 'verifying' ? 'verify' : 'install'));
          instOverlay(s.type !== 'image');
          instWorking(updText(s));
          // Applying cannot be cancelled: only an overlay gets here.
          if (s.phase === 'applying') { $('upd-discard').hidden = true; }
          var dl = s.phase === 'downloading' && s.total > 0;
          instProgress(dl ? s.got : 0, dl ? s.total : 0);
          schedule(dl ? 1000 : 2000); return null;
        }
        instProgress(0, 0);
        if (s.phase === 'patched' && instOpen) {
          // Another tag means a previous update: this one never started.
          if (instTag && s.tag !== instTag) { closeInst(); note('upd-check-msg', t('upd_not_started'), true); }
          else showPatched();
          return null;
        }
        if (s.phase === 'error' && instOpen) { instMsg(s.message, true); $('upd-discard').hidden = false; $('inst-close').hidden = false; }
        return getJSON('?view=install').then(renderInstaller);
      }).then(doneLoading, function () { loadFailed(); if (instOpen && !pingIv) instWorking(t('upd_net_lost')); schedule(5000); });
    }

    // A network error on an action does not mean the action failed: the CCA may
    // have started it and only the reply was lost (phone screen locked, Wi-Fi
    // hiccup). Say so and keep polling, so the real state shows up again.
    function netLost() {
      if (instOpen) instWorking(t('upd_net_lost'));
      schedule(3000);
    }

    function act(body, confirmKey) {
      if (confirmKey && !confirm(t(confirmKey))) return;
      post(body).then(function (d) {
        if (d.ok === false) note('upd-install-msg', d.message || d.msg, true);
        schedule(800);
      }).catch(netLost);
    }

    $('upd-check').addEventListener('click', check);
    $('upd-releases').addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-tag]');
      if (!b || b.disabled) return;
      if (!confirm(t('upd_confirm_fetch').replace('{0}', b.getAttribute('data-tag')))) return;
      openInst(b.getAttribute('data-tag').replace(/^v/, ''));
      instTag = b.getAttribute('data-tag');
      instStep('download'); instWorking(t('upd_checking'));
      $('upd-discard').hidden = false; $('inst-close').hidden = true;
      post('action=fetch&tag=' + encodeURIComponent(b.getAttribute('data-tag'))).then(function (d) {
        if (d.ok === false) { instMsg(d.message, true); $('inst-close').hidden = false; return; }
        schedule(800);
      }).catch(netLost);
    });
    $('upd-backup').addEventListener('click', function () {
      instStep('backup'); instWorking(t('upd_prepare_backup'));
      post('action=backup').then(function (d) { if (d.ok === false) instMsg(d.message || d.msg, true); schedule(800); }).catch(netLost);
    });
    $('upd-saved').addEventListener('change', function () { $('upd-install').disabled = !this.checked; });
    $('upd-skip-backup').addEventListener('click', function () {
      if (!inst) return;
      if (!confirm(t('upd_confirm_skip'))) return;
      instStep('install'); instWorking(t('flash_install_msg'));
      $('upd-backup').hidden = true; $('upd-skip-backup').hidden = true; $('upd-discard').hidden = true; $('inst-close').hidden = true;
      post('action=install&confirm=SKIP&hash=' + encodeURIComponent(inst.hash)).then(function (d) {
        if (d.ok === false) { instMsg(d.message || d.msg, true); $('upd-discard').hidden = false; return; }
        schedule(800);
      }).catch(netLost);
    });
    $('upd-install').addEventListener('click', function () {
      if (!inst) return;
      if (!confirm(t('upd_confirm_install'))) return;
      instStep('install'); instWorking(t('flash_install_msg'));
      $('upd-backup-step').hidden = true; $('upd-discard').hidden = true; $('inst-close').hidden = true;
      post('action=install&confirm=SAVED&hash=' + encodeURIComponent(inst.hash)).then(function (d) {
        if (d.ok === false) { instMsg(d.message || d.msg, true); $('upd-discard').hidden = false; return; }
        schedule(800);
      }).catch(netLost);
    });
    $('upd-reboot').addEventListener('click', function () {
      if (!confirm(t('upd_confirm_reboot'))) return;
      $('upd-reboot').hidden = true;
      post('action=reboot').then(function (d) {
        if (d.ok === false) { instMsg(d.message || d.msg, true); $('upd-reboot').hidden = false; return; }
        startPing(true);
      }).catch(function () { startPing(true); });
    });
    $('upd-discard').addEventListener('click', function () {
      if (!confirm(t('upd_confirm_discard'))) return;
      post('action=discard').then(function (d) {
        if (d.ok === false) { instMsg(d.message || d.msg, true); return; }
        closeInst(); schedule(800);
      }).catch(netLost);
    });
    $('inst-close').addEventListener('click', function () { if (instPatched) location.reload(); else if (inst && inst.phase === 'booted') finishInst(); else closeInst(); });
    $('upd-done').addEventListener('click', function () { if (instPatched) location.reload(); else finishInst(); });

    refresh();
  }

  // Show the running OpenCCA build next to the logo (every page) and, on wide
  // screens, discreetly in the bottom-left corner. Injected from JS so it works
  // on all pages without editing each HTML header.
  function showVersion() {
    var brand = document.querySelector('.brand');
    if (brand && !$('brandVer')) {
      var top = document.createElement('span');
      top.id = 'brandVer'; top.className = 'brand-ver';
      brand.appendChild(top);
    }
    if (!$('ocVerCorner')) {
      var corner = document.createElement('div');
      corner.id = 'ocVerCorner'; corner.className = 'oc-ver-corner';
      document.body.appendChild(corner);
    }
    api('status').then(function (d) {
      /* Prefer the installed OpenCCA build (e.g. 4.0.8-ct-15); fall back to the
         Tigo firmware only if an older release doesn't report a build. */
      var oc = d && d.opencca && d.opencca.build;
      var fw = d && d.device && d.device.firmware;
      var v = oc || fw;
      if (!v) { return; }
      setText('brandVer', v);
      setText('ocVerCorner', 'OpenCCA ' + v);
    }).catch(function () { });
  }

  /* ---------- Notification bell ------------------------------------------ */
  // The events live on the CCA; what has been read is remembered per browser.
  // Without an argument returns the time stamp of the last event read.
  function eventsSeen(ts) {
    var seen = parseInt(store('ntseen'), 10) || 0;
    if (ts > seen) { store('ntseen', String(ts)); }
    return seen;
  }

  // One notification as a list row: for the bell's drop-down and notif.js.
  var EV_ICONS = {
    ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    info: '<path d="M12 11v6M12 7.2v.1"/>',
    warn: '<path d="M12 6v7.5M12 17.3v.1"/>',
    error: '<path d="M7 7l10 10M17 7L7 17"/>'
  };
  // Codes with a translated title; anything else shows its own code.
  var EV_CODES = ['boot', 'updated', 'update_failed', 'update_available', 'backup_ok', 'backup_error',
    'usb_mounted', 'usb_removed', 'usb_bad', 'revert', 'action'];
  function eventTitle(e) {
    if (e.code === 'action') { return t(e.level === 'error' ? 'nt_action_error' : 'nt_action'); }
    return EV_CODES.indexOf(e.code) < 0 ? e.code : t('nt_' + e.code);
  }
  function eventDetail(e) {
    if (e.code === 'usb_bad') { return t(e.detail === 'failed' ? 'nt_usb_unreadable' : 'nt_usb_format', String(e.detail).toUpperCase()); }
    if (e.code === 'updated') { return e.detail ? 'OpenCCA ' + e.detail : ''; }
    if (e.code === 'update_available') { return 'OpenCCA ' + e.detail; }
    return e.detail || '';
  }
  // withDay: also say the day, unless it is today.
  function eventRow(e, isNew, withDay) {
    function el(tag, cls, text) {
      var x = document.createElement(tag);
      if (cls) { x.className = cls; }
      if (text) { x.textContent = text; }
      return x;
    }
    var level = EV_ICONS[e.level] ? e.level : 'info', loc = window.OC_LANG || 'en';
    var li = el('li', 'nt-row nt-' + level + (isNew ? ' is-new' : ''));
    var ic = el('span', 'nt-ic');
    ic.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + EV_ICONS[level] + '</svg>';
    var body = el('div', 'nt-body'), txt = eventDetail(e);
    body.appendChild(el('b', '', eventTitle(e)));
    if (txt) { body.appendChild(el('span', 'nt-det', txt)); }
    li.appendChild(ic); li.appendChild(body);
    if (e.ts) {
      var d = new Date(e.ts * 1000), hm = d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
      var day = withDay && d.toDateString() !== new Date().toDateString() ? d.toLocaleDateString(loc, { day: 'numeric', month: 'short' }) + ', ' : '';
      var tm = el('time', 'nt-time', day + hm);
      tm.dateTime = d.toISOString(); tm.title = d.toLocaleString(loc);
      li.appendChild(tm);
    }
    return li;
  }

  // The bell opens a drop-down with the new notifications, filled up with the
  // latest ones when there are few. Opening it marks everything as read.
  var BELL_MIN = 4, BELL_MAX = 20;
  function initBell() {
    var bar = document.querySelector('.topbar'), next = bar && bar.querySelector('.spacer');
    if (!next) { return; }
    var here = document.body.getAttribute('data-page') === 'notif';
    var a = document.createElement(here ? 'a' : 'button');
    a.className = 'bell';
    a.setAttribute('data-i18n-title', 'nt_title');
    a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 15 6 10z"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg>';
    bar.insertBefore(a, next.nextSibling);
    if (here) { a.href = 'notifications.html'; a.setAttribute('aria-current', 'page'); return; }
    a.type = 'button';
    a.setAttribute('aria-expanded', 'false'); a.setAttribute('aria-controls', 'bellPop');
    var n = document.createElement('b');
    n.hidden = true; a.appendChild(n);

    var pop = document.createElement('div');
    pop.className = 'bell-pop'; pop.id = 'bellPop'; pop.hidden = true;
    pop.setAttribute('role', 'region'); pop.setAttribute('data-i18n-title', 'nt_title');
    pop.innerHTML = '<p class="bell-head" role="status"></p><ul class="bell-list"></ul><a class="bell-all" href="notifications.html" data-i18n="nt_see_all"></a>';
    a.insertAdjacentElement('afterend', pop);    // next in the tab order
    var head = pop.querySelector('.bell-head'), ul = pop.querySelector('.bell-list');
    var list = null, seen = 0, failed = false, retry = null;

    function draw() {
      var fresh = list ? list.filter(function (e) { return e.ts > seen; }).length : 0;
      head.textContent = failed ? t('load_failed') : !list ? t('loading') : !list.length ? t('nt_empty')
        : fresh ? t('nt_new', fresh) : t('nt_none_new');
      ul.innerHTML = '';
      (list || []).slice(0, Math.max(BELL_MIN, Math.min(fresh, BELL_MAX))).forEach(function (e) {
        ul.appendChild(eventRow(e, e.ts > seen, true));
      });
      ul.hidden = !ul.children.length;
    }
    function load() {
      api('events').then(function (d) {
        if (pop.hidden) { return; }              // closed before the answer: still unread
        list = (d.events || []).slice().reverse(); failed = false;
        if (list.length) { eventsSeen(list[0].ts); }
        n.hidden = true; a.classList.remove('has-problem');
        draw();
      }).catch(function () {
        if (pop.hidden || list) { return; }
        failed = true; draw();
        clearTimeout(retry); retry = setTimeout(function () { if (!pop.hidden && !list) { load(); } }, 5000);
      });
    }
    function open() {
      // right edge under the bell; on phones the style makes it full width
      pop.style.setProperty('--bell-r', Math.max(8, Math.round(bar.getBoundingClientRect().right - a.getBoundingClientRect().right)) + 'px');
      list = null; failed = false; seen = eventsSeen();
      pop.hidden = false; a.setAttribute('aria-expanded', 'true');
      draw(); load();
    }
    function close() { pop.hidden = true; a.setAttribute('aria-expanded', 'false'); }
    a.addEventListener('click', function () { if (pop.hidden) { open(); } else { close(); } });
    document.addEventListener('click', function (ev) { if (!pop.hidden && !pop.contains(ev.target) && !a.contains(ev.target)) { close(); } });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !pop.hidden) { close(); a.focus(); } });
    window.addEventListener('resize', function () { if (!pop.hidden) { close(); } });
    document.addEventListener('opencca:lang', function () { if (!pop.hidden) { draw(); } });

    function check() {
      if (document.hidden) { return; }
      if (!pop.hidden) { load(); return; }
      var last = eventsSeen();
      api('events', last ? 'after=' + last : '').then(function (d) {
        if (!pop.hidden) { return; }
        var ev = (d.events || []).filter(function (e) { return e.ts > eventsSeen(); });
        n.hidden = !ev.length;
        n.textContent = ev.length > 9 ? '9+' : String(ev.length);
        a.classList.toggle('has-problem', ev.some(function (e) { return e.level === 'error' || e.level === 'warn'; }));
      }).catch(function () { });
    }
    check();
    every(check, 60000);
  }

  /* ---------- CPU and memory in the top bar ------------------------------ */
  // Usage is the difference between two readings. The last one is kept in the
  // browser, so the next page shows a value at once instead of starting over.
  function initLoad() {
    var bar = document.querySelector('.topbar'), next = bar && bar.querySelector('.bell');
    // The Processes page has its own, larger meters.
    if (!next || document.body.getAttribute('data-page') === 'procs') { return; }
    var a = document.createElement('a');
    a.className = 'load'; a.href = 'processes.html'; a.hidden = true;
    var parts = ['CPU', 'RAM'].map(function (name) {
      var p = document.createElement('span'), bx = document.createElement('i'), fill = document.createElement('u'), val = document.createElement('b');
      bx.appendChild(fill); p.appendChild(bx); p.appendChild(document.createTextNode(name + ' ')); p.appendChild(val);
      a.appendChild(p);
      return { el: p, fill: fill, val: val, pct: null };
    });
    bar.insertBefore(a, next);

    var last = null, fails = 0, busy = false;
    try { last = JSON.parse(store('load')); } catch (e) { /* unreadable: start over */ }

    function draw() {
      parts.forEach(function (p) {
        var v = p.pct === null ? 0 : p.pct;
        p.val.textContent = p.pct === null ? '…' : v + '%';
        p.fill.style.transform = 'scaleY(' + v / 100 + ')';
        p.el.className = v >= 90 ? 'crit' : v >= 70 ? 'high' : '';
      });
      a.title = t('load_title');
      a.setAttribute('aria-label', t('load_title') + ': CPU ' + parts[0].val.textContent + ', RAM ' + parts[1].val.textContent);
      a.hidden = false;
    }
    function check() {
      if (busy) { return; }                    // a CCA slower than the interval: never pile up
      busy = true;
      api('load', '', CFG.load).then(function (d) {
        if (!(d.t > 0) || !(d.mt > 0)) { throw new Error('bad answer'); }
        fails = 0; a.classList.remove('is-old');
        parts[1].pct = Math.round(100 - d.ma * 100 / d.mt);
        var dt = last ? d.t - last.t : -1;
        // Nothing to compare with: first reading, the CCA restarted, or the last
        // one is over a minute old (an average that long is not "now").
        if (dt < 0 || dt > 6000) { last = null; }
        if (!last || dt >= 200) {              // under two seconds the figure jumps about
          if (last) { parts[0].pct = Math.max(0, Math.min(100, Math.round(100 - (d.i - last.i) * 100 / dt))); }
          last = { t: d.t, i: d.i, cpu: parts[0].pct };
          store('load', JSON.stringify(last));
        } else if (parts[0].pct === null && typeof last.cpu === 'number') { parts[0].pct = last.cpu; }
        draw();
      }).catch(function () { if (++fails > 1) { a.classList.add('is-old'); } }).then(function () { busy = false; });
    }
    check();
    every(check, CFG.pollLoad);
    document.addEventListener('opencca:lang', function () { if (!a.hidden) { draw(); } });
  }

  /* ---------- Phone tab bar: main tabs + "More" sheet -------------------- */
  // Under 960px only the first MAIN_TABS links stay in the bar; the rest move
  // into a sheet opened by a "More" button. The desktop rail shows them all.
  var MAIN_TABS = 4;
  function initMoreMenu() {
    var bar = document.querySelector('.tabbar');
    if (!bar || bar.querySelector('.tab-more')) { return; }
    var links = Array.prototype.slice.call(bar.querySelectorAll('a'));
    var extra = links.slice(MAIN_TABS);
    if (!extra.length) { return; }
    extra.forEach(function (a) { a.classList.add('tab-extra'); });
    var more = document.createElement('a');
    more.href = '#'; more.className = 'tab-more';
    more.setAttribute('role', 'button'); more.setAttribute('aria-haspopup', 'true'); more.setAttribute('aria-expanded', 'false');
    more.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>' +
      '<span data-i18n="tab_more">More</span>';
    if (extra.some(function (a) { return a.getAttribute('aria-current') === 'page'; })) { more.classList.add('is-current'); }
    bar.appendChild(more);

    var sheet = document.createElement('div');
    sheet.className = 'tab-sheet'; sheet.hidden = true;
    sheet.setAttribute('role', 'menu');
    document.body.appendChild(sheet);
    function close() {
      sheet.hidden = true; more.setAttribute('aria-expanded', 'false'); more.classList.remove('open');
    }
    function open() {
      sheet.innerHTML = '';
      extra.forEach(function (a) {
        var c = a.cloneNode(true);
        c.classList.remove('tab-extra'); c.setAttribute('role', 'menuitem');
        sheet.appendChild(c);
      });
      sheet.hidden = false; more.setAttribute('aria-expanded', 'true'); more.classList.add('open');
      var first = sheet.querySelector('a'); if (first) { first.focus(); }
    }
    more.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      if (sheet.hidden) { open(); } else { close(); }
    });
    document.addEventListener('click', function (ev) { if (!sheet.hidden && !sheet.contains(ev.target)) { close(); } });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !sheet.hidden) { close(); more.focus(); } });
    window.addEventListener('resize', function () { if (!sheet.hidden && window.innerWidth >= 960) { close(); } });
  }

  /* ---------- OpenCCA Test ------------------------------------------------ */
  // The dashboard runs from RAM and changes nothing (opencca_test.sh): only the
  // pages that read data are there. lang.js sets OC_TEST in that copy.
  var TEST = !!window.OC_TEST;
  function initTest() {
    var there = { 'index.html': 1, 'panels.html': 1, 'trend.html': 1, 'diagnostics.html': 1 };
    Array.prototype.forEach.call(document.querySelectorAll('.tabbar a'), function (a) {
      if (!there[a.getAttribute('href')]) { a.parentNode.removeChild(a); }
    });
    if ($('rescanBtn')) { $('rescanBtn').hidden = true; }
    var m = document.querySelector('main'), b = document.createElement('div');
    if (!m) { return; }
    b.className = 'upd-banner test-banner';
    b.setAttribute('role', 'status');
    b.innerHTML = '<div class="upd-banner-txt"><b data-i18n="test_title"></b><span data-i18n="test_note"></span></div>' +
      '<div class="upd-banner-act"><a class="btn primary" href="diagnostics.html#report-make" data-i18n="report_title"></a>' +
      '<button type="button" class="btn" data-i18n="test_end"></button></div>';
    if (document.body.getAttribute('data-page') === 'diag') { b.querySelector('a').hidden = true; }
    b.querySelector('button').addEventListener('click', function () {
      if (!confirm(t('test_end_ask'))) { return; }
      fetch('/cgi-bin/test.cgi', { method: 'POST' })
        .then(function (r) { if (!r.ok) { throw new Error('HTTP ' + r.status); } return r.json(); })
        .then(function () {
          // nothing answers any more: stop every timer on the page
          for (var i = setInterval(function () {}, 1e6); i > 0; i--) { clearInterval(i); }
          document.body.innerHTML = '<main class="page"><section class="card"><p class="card-note test-over"></p></section></main>';
          document.querySelector('.test-over').textContent = t('test_ended');
        })
        .catch(function () { toast(t('request_failed'), 'error'); });
    });
    m.insertBefore(b, m.firstChild);
  }

  function boot() {
    if (TEST) { initTest(); }
    initMoreMenu();
    if (!TEST) { initBell(); }
    initLoad();
    initLang();
    showVersion();
    var m = document.querySelector('main');
    if (m) { m.classList.add('is-loading'); m.setAttribute('aria-busy', 'true'); }
    var page = document.body.getAttribute('data-page');
    initCollapse(page || 'page');
    var init = { solar: initOverview, panels: initPanels, trend: initTrend, diag: initDiag, adv: initAdv, addons: initAddons, update: initUpdate }[page];
    if (!TEST) { checkUpdateNotice(); watchBackup(); }
    tickLive();
    try {
      if (init) { init(); }
    } catch (err) {
      // a page that fails to start must not stay on the loading pulse forever
      if (window.console) { console.error('OpenCCA init failed', err); }
      doneLoading();
    }
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();

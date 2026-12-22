/* ==========================================================================
   OpenCCA - process monitor (processes.html). Talks to cgi-bin/procs.cgi.
   CPU % is computed in the page from two samples (process ticks over total
   CPU ticks). Signals are sent only after an explicit confirmation.
   ========================================================================== */
(function () {
  'use strict';

  var API = '/cgi-bin/procs.cgi';
  var POLL = 3000;

  var STR = {
    en: {
      ps_title: 'Processes', fm_filter: 'Filter', fm_go_adv: 'Open Advanced', fm_refresh: 'Reload', fm_cancel: 'Cancel',
      ps_kthreads: 'Kernel threads', ps_pause: 'Pause', ps_resume: 'Resume',
      ps_proc: 'Process', ps_user: 'User', ps_all_users: 'All users', ps_none: 'No matching process', ps_mem: 'Mem',
      ps_cpu: 'CPU', ps_ram: 'Memory', ps_count: 'Processes', ps_uptime: 'Uptime',
      ps_used: '{0} used of {1}',
      ps_noauth: 'The process monitor runs as root, so it works only when the panel is protected by a password. Set one in Advanced → Panel password.',
      ps_pid: 'PID', ps_ppid: 'Parent', ps_state: 'State', ps_threads: 'Threads', ps_vsz: 'Virtual', ps_rss: 'Resident',
      ps_cmd: 'Command line', ps_protected: 'Protected: init, kernel threads and the panel itself cannot be signalled.',
      ps_term: 'Terminate (TERM)', ps_kill: 'Force kill (KILL)', ps_more: 'Other signal', ps_send: 'Send',
      ps_close: 'Close',
      ps_confirm_title: 'Confirm',
      ps_confirm: 'Send SIG{0} to {1} (PID {2})?',
      ps_confirm_term: 'The process is asked to quit; it can save its state first.',
      ps_confirm_kill: 'The process is stopped at once, without saving anything.',
      ps_confirm_stop: 'The process is frozen until it receives CONT.',
      ps_confirm_other: 'The effect depends on the program.',
      ps_tigo_warn: 'This is a Tigo system process: stopping it can interrupt monitoring or the cloud link until the CCA restarts it or reboots.',
      ps_sent: 'SIG{0} sent to {1}', ps_gone: 'The process has already ended.',
      ps_err: 'Error: {0}', ps_updated: 'every {0} s', ps_paused: 'paused',
      ps_states: 'R running · S sleeping · D disk wait · Z zombie · T stopped'
    },
    it: {
      ps_title: 'Processi', fm_filter: 'Filtra', fm_go_adv: 'Apri Avanzate', fm_refresh: 'Ricarica', fm_cancel: 'Annulla',
      ps_kthreads: 'Thread del kernel', ps_pause: 'Pausa', ps_resume: 'Riprendi',
      ps_proc: 'Processo', ps_user: 'Utente', ps_all_users: 'Tutti gli utenti', ps_none: 'Nessun processo corrisponde', ps_mem: 'Mem',
      ps_cpu: 'CPU', ps_ram: 'Memoria', ps_count: 'Processi', ps_uptime: 'Acceso da',
      ps_used: '{0} usati su {1}',
      ps_noauth: 'Il monitor processi gira come root, quindi funziona solo se il pannello è protetto da password. Impostala in Avanzate → Password pannello.',
      ps_pid: 'PID', ps_ppid: 'Padre', ps_state: 'Stato', ps_threads: 'Thread', ps_vsz: 'Virtuale', ps_rss: 'Residente',
      ps_cmd: 'Riga di comando', ps_protected: 'Protetto: init, thread del kernel e il pannello stesso non si possono terminare.',
      ps_term: 'Termina (TERM)', ps_kill: 'Forza chiusura (KILL)', ps_more: 'Altro segnale', ps_send: 'Invia',
      ps_close: 'Chiudi',
      ps_confirm_title: 'Conferma',
      ps_confirm: 'Inviare SIG{0} a {1} (PID {2})?',
      ps_confirm_term: 'Al processo viene chiesto di chiudersi; può prima salvare il suo stato.',
      ps_confirm_kill: 'Il processo viene fermato subito, senza salvare nulla.',
      ps_confirm_stop: 'Il processo resta congelato finché non riceve CONT.',
      ps_confirm_other: 'L\'effetto dipende dal programma.',
      ps_tigo_warn: 'È un processo di sistema Tigo: fermarlo può interrompere il monitoraggio o il collegamento al cloud finché il CCA non lo riavvia o non si riavvia.',
      ps_sent: 'SIG{0} inviato a {1}', ps_gone: 'Il processo è già terminato.',
      ps_err: 'Errore: {0}', ps_updated: 'ogni {0} s', ps_paused: 'in pausa',
      ps_states: 'R in esecuzione · S in attesa · D attesa disco · Z zombie · T fermo'
    }
  };
  if (window.OC_LANGS) {
    Object.keys(STR).forEach(function (l) {
      if (!window.OC_LANGS[l]) { return; }
      Object.keys(STR[l]).forEach(function (k) { window.OC_LANGS[l][k] = STR[l][k]; });
    });
  }
  function T(k, a, b, c) { return window.t ? window.t(k, a, b, c) : k; }
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }
  function toast(m, k, ms) { if (window.OpenCCA) { window.OpenCCA.toast(m, k, ms); } }
  function fmtKB(kb) {
    if (kb < 1024) { return kb + ' KiB'; }
    var m = kb / 1024;
    return (m < 10 ? m.toFixed(1) : Math.round(m)) + ' MiB';
  }
  function fmtUp(s) {
    var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    return (d ? d + 'd ' : '') + h + 'h ' + m + 'm';
  }

  /* ---------- state ------------------------------------------------------ */
  var S = { data: null, prev: null, cpu: {}, totalCpu: null, sort: 'cpu', desc: true, filter: '', user: '', kthreads: false, paused: false, timer: null };

  // Not anchored: Tigo daemons also run under "/bin/sh /bin/watch.sh <daemon>".
  function isTigo(p) { return /\/mnt\/ffs\/(mgmtu|bin)\/|\/bin\/watch\.sh( |$)/.test(p.c); }

  function fetchList() {
    return fetch(API + '?view=list', { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return { ok: false, message: 'HTTP ' + r.status }; }); });
  }

  function load() {
    clearTimeout(S.timer);
    return fetchList().then(function (d) {
      if (!d.ok) {
        if (d.code === 'noauth') {
          $('ps-ui').hidden = true; $('ps-locked').hidden = false; $('ps-locked-msg').textContent = T('ps_noauth');
          window.OpenCCA.loaded();
          return;
        }
        if (!window.OpenCCA.loadFailed()) { toast(T('ps_err', d.message), 'bad'); }
      } else {
        $('ps-locked').hidden = true; $('ps-ui').hidden = false;
        sample(d); render();
        window.OpenCCA.loaded();
      }
      schedule();
    }).catch(function (e) { if (!window.OpenCCA.loadFailed()) { toast(T('ps_err', e.message), 'bad'); } schedule(); });
  }
  function schedule() {
    clearTimeout(S.timer);
    if (!S.paused && !document.hidden) { S.timer = setTimeout(load, POLL); }
    $('ps-age').textContent = S.paused ? T('ps_paused') : T('ps_updated', POLL / 1000);
  }

  /* CPU %: process tick delta over total tick delta, keyed by pid+start. */
  function sample(d) {
    var prev = S.prev, dt = prev ? d.cpu_total - prev.cpu_total : 0, cpu = {};
    var old = {};
    if (prev) { prev.procs.forEach(function (p) { old[p.pid + ':' + p.start] = p.t; }); }
    d.procs.forEach(function (p) {
      var k = p.pid + ':' + p.start;
      cpu[k] = dt > 0 && old[k] !== undefined ? Math.max(0, (p.t - old[k]) * 100 / dt) : null;
    });
    S.totalCpu = dt > 0 ? Math.max(0, 100 - (d.cpu_idle - prev.cpu_idle) * 100 / dt) : null;
    S.cpu = cpu; S.prev = d; S.data = d;
  }
  function cpuOf(p) { return S.cpu[p.pid + ':' + p.start]; }

  /* ---------- sorting (click a column header; again to reverse) ---------- */
  var SORT_KEY = 'opencca.ps.sort';
  var DESC_FIRST = { pid: false, n: false, u: false, cpu: true, rss: true };
  function compare(a, b, key) {
    if (key === 'cpu') { return (cpuOf(a) || 0) - (cpuOf(b) || 0); }
    if (key === 'n' || key === 'u') { return a[key].localeCompare(b[key], undefined, { sensitivity: 'base', numeric: true }); }
    return a[key] - b[key];
  }
  function sortBy(key) {
    if (key === S.sort) { S.desc = !S.desc; } else { S.sort = key; S.desc = DESC_FIRST[key]; }
    try { localStorage.setItem(SORT_KEY, S.sort + (S.desc ? ':desc' : ':asc')); } catch (e) { /* private mode */ }
    render();
  }
  function restoreSort() {
    try {
      var v = (localStorage.getItem(SORT_KEY) || '').split(':');
      if (DESC_FIRST.hasOwnProperty(v[0])) { S.sort = v[0]; S.desc = v[1] === 'desc'; }
    } catch (e) { /* private mode */ }
  }

  /* ---------- user filter ------------------------------------------------ */
  // Rebuilt only when its content changes, so a refresh never closes an open menu.
  var userSig = null;
  function renderUsers() {
    var n = {}, all = 0;
    S.data.procs.forEach(function (p) {
      if (p.k && !S.kthreads) { return; }
      n[p.u] = (n[p.u] || 0) + 1; all++;
    });
    if (S.user && !n[S.user]) { n[S.user] = 0; }   // keep the choice if its last process ended
    var opts = [['', T('ps_all_users') + ' (' + all + ')']];
    Object.keys(n).sort().forEach(function (u) { opts.push([u, u + ' (' + n[u] + ')']); });
    var sig = JSON.stringify(opts);
    if (sig === userSig) { return; }
    userSig = sig;
    var sel = $('ps-user'); sel.innerHTML = '';
    opts.forEach(function (o) { var e = el('option', '', o[1]); e.value = o[0]; sel.appendChild(e); });
    sel.value = S.user;
  }

  /* ---------- render ----------------------------------------------------- */
  function render() {
    var d = S.data; if (!d) { return; }
    var sum = $('ps-sum'); sum.innerHTML = '';
    function stat(label, val, sub) {
      var b = el('div', 'ps-stat');
      b.appendChild(el('span', 'ps-sl', label));
      b.appendChild(el('b', '', val));
      if (sub) { b.appendChild(el('span', 'ps-ss', sub)); }
      sum.appendChild(b);
    }
    var used = d.mem_total - d.mem_avail;
    stat(T('ps_cpu'), S.totalCpu === null ? '…' : S.totalCpu.toFixed(0) + ' %');
    stat(T('ps_ram'), d.mem_total ? Math.round(used * 100 / d.mem_total) + ' %' : '--', T('ps_used', fmtKB(used), fmtKB(d.mem_total)));
    stat(T('ps_count'), String(d.procs.filter(function (p) { return !p.k; }).length));
    stat(T('ps_uptime'), fmtUp(d.uptime));

    renderUsers();
    var f = S.filter.toLowerCase();
    var list = d.procs.filter(function (p) {
      if (p.k && !S.kthreads) { return false; }
      if (S.user && p.u !== S.user) { return false; }
      return !f || (p.n + ' ' + p.c + ' ' + p.pid + ' ' + p.u).toLowerCase().indexOf(f) >= 0;
    });
    list.sort(function (a, b) {
      var r = compare(a, b, S.sort);
      if (S.desc) { r = -r; }
      return r || b.rss - a.rss || a.pid - b.pid;
    });
    document.querySelectorAll('#ps-head [data-sort]').forEach(function (h) {
      var on = h.getAttribute('data-sort') === S.sort;
      h.classList.toggle('on', on); h.classList.toggle('desc', on && S.desc);
      h.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    var box = $('ps-list'); box.innerHTML = '';
    if (!list.length) { box.appendChild(el('div', 'fm-empty', T('ps_none'))); }
    list.forEach(function (p) { box.appendChild(row(p)); });
    box.appendChild(el('div', 'ps-legend', T('ps_states')));
  }

  function row(p) {
    var r = el('div', 'ps-row' + (p.k ? ' kt' : '') + (p.st === 'Z' ? ' zombie' : ''));
    r.appendChild(el('span', 'ps-pid', String(p.pid)));
    var nm = el('div', 'ps-name');
    var top = el('div', 'ps-n');
    top.appendChild(el('b', '', p.n));
    top.appendChild(el('span', 'ps-st st-' + p.st, p.st));
    if (p.p) { var lk = el('span', 'ps-lock', '🔒'); lk.title = T('ps_protected'); top.appendChild(lk); }
    nm.appendChild(top);
    if (p.c && p.c !== p.n) { nm.appendChild(el('div', 'ps-c', p.c)); }
    r.appendChild(nm);
    r.appendChild(el('span', 'ps-u', p.u));
    var c = cpuOf(p);
    var cs = el('span', 'ps-cpu', c === null || c === undefined ? '·' : c.toFixed(1));
    if (c >= 20) { cs.classList.add('hot'); }
    r.appendChild(cs);
    r.appendChild(el('span', 'ps-rss', p.rss ? fmtKB(p.rss) : ''));
    var mb = el('button', 'btn fm-sm fm-more', '⋯'); mb.type = 'button'; mb.setAttribute('aria-label', 'Menu');
    mb.onclick = function (ev) { ev.stopPropagation(); details(p); };
    r.appendChild(mb);
    r.onclick = function () { details(p); };
    return r;
  }

  /* ---------- dialog ----------------------------------------------------- */
  var dlg, dlgResolve;
  function dialog(title, body, buttons) {
    $('fm-dlg-title').textContent = title;
    var b = $('fm-dlg-body'); b.innerHTML = '';
    if (typeof body === 'string') { b.appendChild(el('p', 'fm-dlg-text', body)); } else { b.appendChild(body); }
    var row = $('fm-dlg-btns'); row.innerHTML = '';
    return new Promise(function (resolve) {
      dlgResolve = resolve;
      buttons.forEach(function (bt) {
        var x = el('button', 'btn ' + (bt.cls || ''), bt.text); x.type = 'button';
        x.onclick = function () { closeDlg(bt.value); };
        row.appendChild(x);
      });
      if (dlg.showModal) { dlg.showModal(); } else { dlg.setAttribute('open', ''); }
    });
  }
  function closeDlg(v) {
    if (dlg.close) { dlg.close(); } else { dlg.removeAttribute('open'); }
    if (dlgResolve) { var r = dlgResolve; dlgResolve = null; r(v); }
  }

  function details(p) {
    var wasPaused = S.paused;
    S.paused = true; clearTimeout(S.timer);   // freeze the list while the dialog is open
    var box = el('div', 'ps-det');
    var dl = el('dl');
    [[T('ps_pid'), p.pid], [T('ps_ppid'), p.ppid], [T('ps_user'), p.u], [T('ps_state'), p.st],
      [T('ps_threads'), p.th], [T('ps_rss'), fmtKB(p.rss)], [T('ps_vsz'), fmtKB(p.vsz)]].forEach(function (kv) {
      dl.appendChild(el('dt', '', kv[0])); dl.appendChild(el('dd', '', String(kv[1])));
    });
    box.appendChild(dl);
    if (p.c) { box.appendChild(el('div', 'fm-meta', T('ps_cmd'))); box.appendChild(el('pre', 'ps-cmd', p.c)); }
    var sel = null;
    var buttons = [{ text: T('ps_close'), value: null }];
    if (p.p) {
      box.appendChild(el('p', 'card-note ps-prot', T('ps_protected')));
    } else {
      var other = el('div', 'ps-other');
      other.appendChild(el('span', 'fm-meta', T('ps_more')));
      sel = el('select', 'fm-select');
      ['HUP', 'INT', 'STOP', 'CONT'].forEach(function (s) { var o = el('option', '', 'SIG' + s); o.value = s; sel.appendChild(o); });
      other.appendChild(sel);
      box.appendChild(other);
      buttons = [{ text: T('ps_close'), value: null }, { text: T('ps_send'), value: 'OTHER' },
        { text: T('ps_term'), value: 'TERM', cls: 'warn-btn' }, { text: T('ps_kill'), value: 'KILL', cls: 'danger' }];
    }
    dialog(p.n + ' — PID ' + p.pid, box, buttons).then(function (sig) {
      if (sig === 'OTHER') { sig = sel.value; }
      if (!sig) { S.paused = wasPaused; schedule(); return; }
      confirmKill(p, sig).then(function () { S.paused = wasPaused; load(); });
    });
  }

  function confirmKill(p, sig) {
    var box = el('div');
    box.appendChild(el('p', 'fm-dlg-text ps-q', T('ps_confirm', sig, p.n, p.pid)));
    var note = sig === 'TERM' ? 'ps_confirm_term' : sig === 'KILL' ? 'ps_confirm_kill' : sig === 'STOP' ? 'ps_confirm_stop' : 'ps_confirm_other';
    box.appendChild(el('p', 'fm-dlg-text', T(note)));
    if (isTigo(p)) { box.appendChild(el('p', 'card-note ps-prot', T('ps_tigo_warn'))); }
    if (p.c) { box.appendChild(el('pre', 'ps-cmd', p.c)); }
    return dialog(T('ps_confirm_title'), box, [
      { text: T('fm_cancel'), value: false },
      { text: 'SIG' + sig, value: true, cls: sig === 'KILL' || sig === 'TERM' ? 'danger' : 'accent' }
    ]).then(function (ok) {
      if (!ok) { return; }
      return fetch(API + '?action=kill&pid=' + p.pid + '&start=' + p.start + '&sig=' + sig, {
        method: 'POST', credentials: 'same-origin', headers: { 'X-Confirm': '1' }
      }).then(function (r) { return r.json().catch(function () { return { ok: false, message: 'HTTP ' + r.status }; }); })
        .then(function (d) {
          if (d.ok) { toast(T('ps_sent', sig, p.n), 'ok'); }
          else if (d.code === 'gone') { toast(T('ps_gone'), 'info'); }
          else { toast(T('ps_err', d.message), 'bad', 6000); }
        });
    });
  }

  /* ---------- wiring ----------------------------------------------------- */
  function init() {
    dlg = $('fm-dlg');
    $('fm-dlg-form').addEventListener('submit', function (ev) { ev.preventDefault(); });
    dlg.addEventListener('cancel', function (ev) { ev.preventDefault(); closeDlg(null); });
    $('ps-filter').oninput = function () { S.filter = this.value; render(); };
    $('ps-user').onchange = function () { S.user = this.value; render(); };
    restoreSort();
    document.querySelectorAll('#ps-head [data-sort]').forEach(function (h) {
      h.onclick = function () { sortBy(h.getAttribute('data-sort')); };
    });
    $('ps-kthreads').onchange = function () { S.kthreads = this.checked; render(); };
    $('ps-refresh').onclick = function () { load(); };
    $('ps-pause').onclick = function () {
      S.paused = !S.paused;
      this.textContent = T(S.paused ? 'ps_resume' : 'ps_pause');
      if (S.paused) { schedule(); } else { load(); }
    };
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !S.paused && !dlgResolve) { load(); } });
    window.OC_onLangChange = function () { render(); $('ps-pause').textContent = T(S.paused ? 'ps_resume' : 'ps_pause'); schedule(); };
    load();
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }
})();

/* ==========================================================================
   OpenCCA - file manager (files.html). Talks to cgi-bin/files.cgi.
   Plain ES5, no build step. Strings: English + Italian, others fall back to
   English through window.t().
   ========================================================================== */
(function () {
  'use strict';

  var API = '/cgi-bin/files.cgi';
  var EDIT_MAX = 262144;

  /* ---------- strings ---------------------------------------------------- */
  var STR = {
    en: {
      fm_title: 'File manager', fm_back: 'Back', fm_go_adv: 'Open Advanced', fm_go: 'Go',
      fm_up: 'Parent folder', fm_refresh: 'Reload',
      fm_upload: 'Upload', fm_mkdir: 'New folder', fm_newfile: 'New file', fm_filter: 'Filter',
      fm_sort_name: 'Name', fm_sort_size: 'Size', fm_sort_date: 'Date',
      fm_copy: 'Copy', fm_cut: 'Cut', fm_perms: 'Permissions', fm_delete: 'Delete', fm_clear_sel: 'Clear',
      fm_paste: 'Paste here', fm_cancel: 'Cancel', fm_drop: 'Drop files to upload here',
      fm_download: 'Download', fm_download_tgz: 'Download .tar.gz', fm_edit: 'Edit', fm_rename: 'Rename',
      fm_open: 'Open', fm_save: 'Save', fm_create: 'Create', fm_apply: 'Apply',
      fm_selected: '{0} selected', fm_clip_copy: 'Copy {0} item(s)', fm_clip_cut: 'Move {0} item(s)',
      fm_empty: 'Empty folder', fm_nomatch: 'No match',
      fm_ro: 'read-only', fm_rw: 'read-write', fm_free: '{0} free of {1}',
      fm_folder_name: 'Folder name', fm_file_name: 'File name', fm_new_name: 'New name',
      fm_confirm_rm: 'Delete {0}? This cannot be undone.', fm_confirm_rm_n: 'Delete {0} items? This cannot be undone.',
      fm_overwrite: '"{0}" already exists. Overwrite it?',
      fm_csum_warn: '"{0}" is a stock Tigo file protected by the nightly checksum check. Overwrite it and update its checksum? A mistake here can break the CCA.',
      fm_csum_badge: 'Tigo', fm_csum_tip: 'Stock Tigo file: cannot be deleted or moved; overwriting updates its checksum.',
      fm_csum_dtip: 'Holds stock Tigo files: cannot be deleted or moved.',
      fm_binary: 'This looks like a binary file: download it instead.',
      fm_toobig: 'Too large for the editor (max 256 KiB): download it instead.',
      fm_owner: 'Owner (user or user:group)', fm_octal: 'Octal', fm_recursive: 'Apply to the contents too',
      fm_r: 'Read', fm_w: 'Write', fm_x: 'Exec', fm_user: 'Owner', fm_group: 'Group', fm_other: 'Others',
      fm_special: 'Special', fm_setuid: 'setuid', fm_setgid: 'setgid', fm_sticky: 'sticky',
      fm_done: 'Done', fm_uploaded: 'Uploaded {0}', fm_uploading: 'Uploading {0} ({1}/{2})',
      fm_saved: 'Saved', fm_saved_csum: 'Saved, checksum updated',
      fm_link: 'link to {0}', fm_ffs_note: 'Files you add under /mnt/ffs are not in the system backup until it is refreshed.',
      fm_noauth: 'The file manager gives root access to the CCA files, so it works only when the panel is protected by a password. Set one in Advanced → Panel password.',
      fm_err: 'Error: {0}', fm_quick: 'Shortcuts',
      fm_mode_cur: 'Current: {0}'
    },
    it: {
      fm_title: 'File manager', fm_back: 'Indietro', fm_go_adv: 'Apri Avanzate', fm_go: 'Vai',
      fm_up: 'Cartella superiore', fm_refresh: 'Ricarica',
      fm_upload: 'Carica', fm_mkdir: 'Nuova cartella', fm_newfile: 'Nuovo file', fm_filter: 'Filtra',
      fm_sort_name: 'Nome', fm_sort_size: 'Dimensione', fm_sort_date: 'Data',
      fm_copy: 'Copia', fm_cut: 'Taglia', fm_perms: 'Permessi', fm_delete: 'Elimina', fm_clear_sel: 'Deseleziona',
      fm_paste: 'Incolla qui', fm_cancel: 'Annulla', fm_drop: 'Trascina qui i file da caricare',
      fm_download: 'Scarica', fm_download_tgz: 'Scarica .tar.gz', fm_edit: 'Modifica', fm_rename: 'Rinomina',
      fm_open: 'Apri', fm_save: 'Salva', fm_create: 'Crea', fm_apply: 'Applica',
      fm_selected: '{0} selezionati', fm_clip_copy: 'Copia {0} elementi', fm_clip_cut: 'Sposta {0} elementi',
      fm_empty: 'Cartella vuota', fm_nomatch: 'Nessun risultato',
      fm_ro: 'sola lettura', fm_rw: 'lettura-scrittura', fm_free: '{0} liberi su {1}',
      fm_folder_name: 'Nome cartella', fm_file_name: 'Nome file', fm_new_name: 'Nuovo nome',
      fm_confirm_rm: 'Eliminare {0}? Non si può annullare.', fm_confirm_rm_n: 'Eliminare {0} elementi? Non si può annullare.',
      fm_overwrite: '"{0}" esiste già. Sovrascrivere?',
      fm_csum_warn: '"{0}" è un file originale Tigo protetto dal controllo checksum notturno. Sovrascriverlo e aggiornarne il checksum? Un errore qui può bloccare il CCA.',
      fm_csum_badge: 'Tigo', fm_csum_tip: 'File originale Tigo: non si può eliminare né spostare; sovrascriverlo aggiorna il checksum.',
      fm_csum_dtip: 'Contiene file originali Tigo: non si può eliminare né spostare.',
      fm_binary: 'Sembra un file binario: scaricalo invece.',
      fm_toobig: 'Troppo grande per l\'editor (max 256 KiB): scaricalo invece.',
      fm_owner: 'Proprietario (utente o utente:gruppo)', fm_octal: 'Ottale', fm_recursive: 'Applica anche al contenuto',
      fm_r: 'Lettura', fm_w: 'Scrittura', fm_x: 'Esec.', fm_user: 'Proprietario', fm_group: 'Gruppo', fm_other: 'Altri',
      fm_special: 'Speciali', fm_setuid: 'setuid', fm_setgid: 'setgid', fm_sticky: 'sticky',
      fm_done: 'Fatto', fm_uploaded: 'Caricato {0}', fm_uploading: 'Caricamento {0} ({1}/{2})',
      fm_saved: 'Salvato', fm_saved_csum: 'Salvato, checksum aggiornato',
      fm_link: 'collegamento a {0}', fm_ffs_note: 'I file aggiunti sotto /mnt/ffs entrano nel backup di sistema solo quando viene rigenerato.',
      fm_noauth: 'Il file manager dà accesso root ai file del CCA, quindi funziona solo se il pannello è protetto da password. Impostala in Avanzate → Password pannello.',
      fm_err: 'Errore: {0}', fm_quick: 'Scorciatoie',
      fm_mode_cur: 'Attuali: {0}'
    }
  };
  if (window.OC_LANGS) {
    Object.keys(STR).forEach(function (l) {
      if (!window.OC_LANGS[l]) { return; }
      Object.keys(STR[l]).forEach(function (k) { window.OC_LANGS[l][k] = STR[l][k]; });
    });
  }
  function T(k, a, b, c) { return window.t ? window.t(k, a, b, c) : k; }

  /* ---------- helpers ---------------------------------------------------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }
  function toast(m, k, ms) { if (window.OpenCCA) { window.OpenCCA.toast(m, k, ms); } }
  function join(dir, name) { return (dir === '/' ? '' : dir) + '/' + name; }
  function parent(p) { var i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); }
  function base(p) { return p.slice(p.lastIndexOf('/') + 1); }
  function fmtSize(n) {
    if (n < 1024) { return n + ' B'; }
    var u = ['KiB', 'MiB', 'GiB', 'TiB'], i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return (n < 10 ? n.toFixed(1) : Math.round(n)) + ' ' + u[i];
  }
  function fmtDate(s) {
    var d = new Date(s * 1000), p = function (x) { return (x < 10 ? '0' : '') + x; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function qs(o) {
    return Object.keys(o).filter(function (k) { return o[k] !== undefined && o[k] !== null; })
      .map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&');
  }
  function errText(d, fallback) {
    if (d && d.code === 'noauth') { return T('fm_noauth'); }
    return T('fm_err', (d && d.message) || fallback || '?');
  }

  function getJSON(params) {
    return fetch(API + '?' + qs(params), { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, message: 'HTTP ' + r.status }; });
      });
  }
  function post(params, body) {
    return fetch(API + '?' + qs(params), {
      method: 'POST', credentials: 'same-origin',
      headers: { 'X-Confirm': '1', 'Content-Type': 'application/octet-stream' },
      body: body === undefined ? '' : body
    }).then(function (r) {
      return r.json().catch(function () { return { ok: false, message: 'HTTP ' + r.status }; });
    });
  }
  function upload(params, blob, onProgress) {
    return new Promise(function (resolve) {
      var x = new XMLHttpRequest();
      x.open('POST', API + '?' + qs(params));
      x.setRequestHeader('X-Confirm', '1');
      x.setRequestHeader('Content-Type', 'application/octet-stream');
      if (x.upload && onProgress) {
        x.upload.onprogress = function (e) { if (e.lengthComputable) { onProgress(e.loaded / e.total); } };
      }
      x.onload = function () {
        var d; try { d = JSON.parse(x.responseText); } catch (e) { d = { ok: false, message: 'HTTP ' + x.status }; }
        resolve(d);
      };
      x.onerror = function () { resolve({ ok: false, message: 'network' }); };
      x.send(blob);
    });
  }

  /* ---------- state ------------------------------------------------------ */
  var S = {
    path: '/mnt/ffs', data: null, sel: {}, clip: null, sort: 'name', filter: ''
  };
  try {
    var saved = localStorage.getItem('opencca.fm.path');
    if (saved && saved.charAt(0) === '/') { S.path = saved; }
    var m = /[?&]path=([^&]*)/.exec(location.search);
    if (m) { S.path = decodeURIComponent(m[1]) || '/'; }
  } catch (e) { /* ignore */ }

  var QUICK = ['/', '/mnt/ffs', '/mnt/ffs/etc', '/mnt/ffs/www/opencca', '/mnt/ffs/sbin', '/mnt/usb', '/tmp', '/var/log'];

  /* ---------- dialog ----------------------------------------------------- */
  var dlg, dlgResolve;
  function dialog(title, body, okText, opts) {
    opts = opts || {};
    $('fm-dlg-title').textContent = title;
    var b = $('fm-dlg-body'); b.innerHTML = '';
    if (typeof body === 'string') { b.appendChild(el('p', 'fm-dlg-text', body)); } else if (body) { b.appendChild(body); }
    var ok = $('fm-dlg-ok');
    ok.textContent = okText || 'OK';
    ok.className = 'btn ' + (opts.danger ? 'danger' : 'accent');
    dlg.className = 'fm-dlg' + (opts.wide ? ' wide' : '');
    return new Promise(function (resolve) {
      dlgResolve = resolve;
      if (dlg.showModal) { dlg.showModal(); } else { dlg.setAttribute('open', ''); }
      var f = b.querySelector('input,textarea');
      if (f) { setTimeout(function () { f.focus(); if (f.select && f.type === 'text') { f.select(); } }, 30); }
    });
  }
  function closeDlg(v) {
    if (dlg.close) { dlg.close(); } else { dlg.removeAttribute('open'); }
    if (dlgResolve) { var r = dlgResolve; dlgResolve = null; r(v); }
  }
  function confirmDlg(text, okText, danger) {
    return dialog(T('fm_title'), text, okText || 'OK', { danger: danger });
  }
  function promptDlg(title, label, value, okText) {
    var wrap = el('label', 'field');
    wrap.appendChild(el('span', '', label));
    var inp = el('input'); inp.type = 'text'; inp.value = value || ''; inp.spellcheck = false;
    wrap.appendChild(inp);
    return dialog(title, wrap, okText).then(function (ok) {
      var v = inp.value.trim();
      return ok && v ? v : null;
    });
  }
  function validName(n) {
    return n && n !== '.' && n !== '..' && n.indexOf('/') < 0 && !/[\x00-\x1f\\]/.test(n);
  }

  /* ---------- listing ---------------------------------------------------- */
  function load(path, keepSel) {
    if (path) { S.path = path; }
    if (!keepSel) { S.sel = {}; }
    $('fm-path').value = S.path;
    return window.OpenCCA.busy(getJSON({ view: 'list', path: S.path })).then(function (d) {
      window.OpenCCA.loaded();
      if (!d.ok) {
        if (d.code === 'noauth') { locked(); return; }
        toast(errText(d), 'bad', 5000);
        if (!S.data) { S.data = { path: S.path, entries: [], ro: 1 }; render(); }
        return;
      }
      $('fm-locked').hidden = true; $('fm-ui').hidden = false;
      S.data = d; S.path = d.path;
      try { localStorage.setItem('opencca.fm.path', S.path); } catch (e) { /* ignore */ }
      render();
    }).catch(function (e) {
      if (window.OpenCCA.loadFailed()) { setTimeout(load, 5000); return; }
      toast(T('fm_err', e.message), 'bad');
    });
  }

  function locked() {
    $('fm-ui').hidden = true; $('fm-locked').hidden = false;
    $('fm-locked-msg').textContent = T('fm_noauth');
  }

  function sorted() {
    var list = (S.data.entries || []).slice();
    var f = S.filter.toLowerCase();
    if (f) { list = list.filter(function (e) { return e.n.toLowerCase().indexOf(f) >= 0; }); }
    var key = S.sort;
    list.sort(function (a, b) {
      var da = a.t === 'd' || (a.t === 'l' && a.ld), db = b.t === 'd' || (b.t === 'l' && b.ld);
      if (da !== db) { return da ? -1 : 1; }
      if (key === 'size' && a.s !== b.s) { return b.s - a.s; }
      if (key === 'mt' && a.mt !== b.mt) { return b.mt - a.mt; }
      return a.n.localeCompare(b.n, undefined, { numeric: true, sensitivity: 'base' });
    });
    return list;
  }

  var ICON = { d: '📁', f: '📄', l: '🔗', c: '⚙️', b: '💾', p: '↔️', s: '🔌', o: '❓' };

  function render() {
    var d = S.data;
    $('fm-path').value = S.path;

    // breadcrumbs
    var cr = $('fm-crumbs'); cr.innerHTML = '';
    var parts = S.path.split('/').filter(Boolean), acc = '';
    var rootA = el('a', '', '/'); rootA.href = '#'; rootA.onclick = function (e) { e.preventDefault(); load('/'); };
    cr.appendChild(rootA);
    parts.forEach(function (p, i) {
      acc += '/' + p;
      var target = acc;
      if (i) { cr.appendChild(el('span', 'fm-sep', '/')); }
      var a = el('a', '', p); a.href = '#';
      a.onclick = function (e) { e.preventDefault(); load(target); };
      cr.appendChild(a);
    });

    // info line
    var info = $('fm-info'); info.innerHTML = '';
    if (d.fs) {
      info.appendChild(el('span', 'pill ' + (d.ro ? 'pill-warn' : 'pill-green'), d.ro ? T('fm_ro') : T('fm_rw')));
      info.appendChild(el('span', 'fm-meta', d.fs + ' · ' + d.mnt));
      if (d.total) { info.appendChild(el('span', 'fm-meta', T('fm_free', fmtSize(d.avail * 1024), fmtSize(d.total * 1024)))); }
      if (d.real && d.real !== d.path) { info.appendChild(el('span', 'fm-meta', '→ ' + d.real)); }
      if ((d.real || '').indexOf('/mnt/ffs') === 0 && !d.ro) { info.appendChild(el('span', 'fm-meta fm-dim', T('fm_ffs_note'))); }
    }
    ['fm-upload-btn', 'fm-mkdir', 'fm-newfile'].forEach(function (id) { $(id).disabled = !!d.ro; });
    $('fm-paste').disabled = !!d.ro;

    // rows
    var box = $('fm-list'); box.innerHTML = '';
    var list = sorted();
    if (!list.length) {
      box.appendChild(el('div', 'fm-empty', (d.entries || []).length ? T('fm_nomatch') : T('fm_empty')));
    }
    list.forEach(function (e) { box.appendChild(row(e)); });
    renderSel(); renderClip();
  }

  function isDirLike(e) { return e.t === 'd' || (e.t === 'l' && e.ld); }
  function isText(e) { return (e.t === 'f' || (e.t === 'l' && !e.ld)) && e.s <= EDIT_MAX; }

  function row(e) {
    var p = join(S.path, e.n);
    var r = el('div', 'fm-row' + (S.sel[e.n] ? ' sel' : ''));
    r.setAttribute('role', 'row');

    var cb = el('input'); cb.type = 'checkbox'; cb.checked = !!S.sel[e.n]; cb.className = 'fm-cb';
    cb.setAttribute('aria-label', e.n);
    cb.onchange = function () {
      if (cb.checked) { S.sel[e.n] = e; } else { delete S.sel[e.n]; }
      r.classList.toggle('sel', cb.checked); renderSel();
    };
    r.appendChild(cb);

    var nm = el('div', 'fm-name');
    var ic = el('span', 'fm-ic', ICON[e.t] || ICON.o);
    if (e.t === 'l' && e.ld) { ic.textContent = '📂'; }
    nm.appendChild(ic);
    var a = el('a', '', e.n); a.href = '#';
    a.onclick = function (ev) { ev.preventDefault(); open(e, p); };
    nm.appendChild(a);
    if (e.k) {
      var bd = el('span', 'badge warn', T('fm_csum_badge'));
      bd.title = e.k === 1 ? T('fm_csum_tip') : T('fm_csum_dtip');
      nm.appendChild(bd);
    }
    if (e.t === 'l') { nm.appendChild(el('span', 'fm-lt', '→ ' + e.lt)); }
    r.appendChild(nm);

    r.appendChild(el('span', 'fm-size', e.t === 'd' ? '' : fmtSize(e.s)));
    var pm = el('span', 'fm-perm', e.p + ' ' + e.m);
    pm.title = T('fm_perms');
    if (!S.data.ro) { pm.classList.add('click'); pm.onclick = function () { permDialog([e]); }; }
    r.appendChild(pm);
    r.appendChild(el('span', 'fm-own', e.u + ':' + e.g));
    r.appendChild(el('span', 'fm-date', fmtDate(e.mt)));

    var mb = el('button', 'btn fm-sm fm-more', '⋯'); mb.type = 'button';
    mb.setAttribute('aria-label', 'Menu');
    mb.onclick = function (ev) { ev.stopPropagation(); menu(mb, e, p); };
    r.appendChild(mb);
    return r;
  }

  function open(e, p) {
    if (isDirLike(e)) { load(p); return; }
    if (isText(e)) { editFile(p, e); return; }
    location.href = API + '?' + qs({ view: 'download', path: p });
  }

  /* ---------- context menu ---------------------------------------------- */
  var menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { closeMenu(); } });

  function menu(anchor, e, p) {
    closeMenu();
    var ro = !!S.data.ro;
    var items = [];
    if (isDirLike(e)) { items.push([T('fm_open'), function () { load(p); }]); }
    if (e.t === 'f' || (e.t === 'l' && !e.ld)) {
      items.push([T('fm_download'), function () { location.href = API + '?' + qs({ view: 'download', path: p }); }]);
      if (isText(e)) { items.push([T('fm_edit'), function () { editFile(p, e); }]); }
    }
    if (e.t === 'd') {
      items.push([T('fm_download_tgz'), function () { location.href = API + '?' + qs({ view: 'download', path: p }); }]);
    }
    if (!ro) {
      if (!e.k) { items.push([T('fm_rename'), function () { renameItem(e); }]); }
      items.push([T('fm_copy'), function () { setClip('cp', [e]); }]);
      if (!e.k) { items.push([T('fm_cut'), function () { setClip('mv', [e]); }]); }
      items.push([T('fm_perms'), function () { permDialog([e]); }]);
      if (!e.k) { items.push([T('fm_delete'), function () { removeItems([e]); }, 'danger']); }
    }
    menuEl = el('div', 'fm-menu');
    items.forEach(function (it) {
      var b = el('button', it[2] || '', it[0]); b.type = 'button';
      b.onclick = function (ev) { ev.stopPropagation(); closeMenu(); it[1](); };
      menuEl.appendChild(b);
    });
    document.body.appendChild(menuEl);
    var rc = anchor.getBoundingClientRect();
    var top = rc.bottom + window.scrollY + 4;
    var left = Math.max(8, rc.right + window.scrollX - menuEl.offsetWidth);
    if (rc.bottom + menuEl.offsetHeight + 8 > window.innerHeight) { top = rc.top + window.scrollY - menuEl.offsetHeight - 4; }
    menuEl.style.top = top + 'px'; menuEl.style.left = left + 'px';
  }

  /* ---------- selection & clipboard ------------------------------------- */
  function selList() { return Object.keys(S.sel).map(function (k) { return S.sel[k]; }); }
  function renderSel() {
    var n = selList().length;
    $('fm-selbar').hidden = !n;
    $('fm-selcount').textContent = T('fm_selected', n);
    var ro = S.data && S.data.ro;
    var anyProt = selList().some(function (e) { return e.k; });
    document.querySelectorAll('[data-bulk]').forEach(function (b) {
      var k = b.getAttribute('data-bulk');
      b.disabled = (ro && k !== 'copy' && k !== 'none') || (anyProt && (k === 'cut' || k === 'rm'));
    });
  }
  function setClip(op, items) {
    S.clip = { op: op, from: S.path, items: items.map(function (e) { return { n: e.n, t: e.t }; }) };
    renderClip();
  }
  function renderClip() {
    var c = S.clip;
    $('fm-clip').hidden = !c;
    if (c) {
      $('fm-cliptext').textContent = T(c.op === 'cp' ? 'fm_clip_copy' : 'fm_clip_cut', c.items.length) + ' — ' + c.from;
    }
  }

  function paste() {
    var c = S.clip; if (!c) { return; }
    var names = {};
    (S.data.entries || []).forEach(function (e) { names[e.n] = 1; });
    var chain = Promise.resolve(), errs = 0;
    c.items.forEach(function (it) {
      chain = chain.then(function () {
        var src = join(c.from, it.n), name = it.n;
        if (c.from === S.path) {
          if (c.op === 'mv') { return; }
          var i = 1, stem = name.replace(/(\.[^.]*)?$/, ''), ext = (/\.[^.]*$/.exec(name) || [''])[0];
          while (names[name]) { name = stem + (i === 1 ? ' copy' : ' copy ' + i) + ext; i++; }
        } else if (names[name]) {
          toast(T('fm_err', name + ': exists'), 'bad'); errs++; return;
        }
        names[name] = 1;
        return post({ action: c.op, path: src, dir: S.path, name: name }).then(function (d) {
          if (!d.ok) { errs++; toast(errText(d), 'bad', 6000); }
        });
      });
    });
    chain.then(function () {
      if (c.op === 'mv') { S.clip = null; }
      if (!errs) { toast(T('fm_done'), 'ok'); }
      load();
    });
  }

  /* ---------- actions ---------------------------------------------------- */
  function renameItem(e) {
    promptDlg(T('fm_rename'), T('fm_new_name'), e.n, T('fm_rename')).then(function (n) {
      if (!n || n === e.n) { return; }
      if (!validName(n)) { toast(T('fm_err', n), 'bad'); return; }
      post({ action: 'mv', path: join(S.path, e.n), dir: S.path, name: n }).then(function (d) {
        if (!d.ok) { toast(errText(d), 'bad', 6000); return; }
        load();
      });
    });
  }

  function removeItems(items) {
    var msg = items.length === 1 ? T('fm_confirm_rm', join(S.path, items[0].n)) : T('fm_confirm_rm_n', items.length);
    confirmDlg(msg, T('fm_delete'), true).then(function (ok) {
      if (!ok) { return; }
      var chain = Promise.resolve(), errs = 0;
      items.forEach(function (e) {
        chain = chain.then(function () {
          return post({ action: 'rm', path: join(S.path, e.n) }).then(function (d) {
            if (!d.ok) { errs++; toast(errText(d), 'bad', 6000); }
          });
        });
      });
      chain.then(function () { if (!errs) { toast(T('fm_done'), 'ok'); } load(); });
    });
  }

  function mkdir() {
    promptDlg(T('fm_mkdir'), T('fm_folder_name'), '', T('fm_create')).then(function (n) {
      if (!n) { return; }
      if (!validName(n)) { toast(T('fm_err', n), 'bad'); return; }
      post({ action: 'mkdir', path: join(S.path, n) }).then(function (d) {
        if (!d.ok) { toast(errText(d), 'bad', 6000); return; }
        load();
      });
    });
  }

  function newFile() {
    promptDlg(T('fm_newfile'), T('fm_file_name'), '', T('fm_create')).then(function (n) {
      if (!n) { return; }
      if (!validName(n)) { toast(T('fm_err', n), 'bad'); return; }
      var p = join(S.path, n);
      post({ action: 'upload', path: p }, '').then(function (d) {
        if (!d.ok) { toast(errText(d), 'bad', 6000); return; }
        load().then(function () { editFile(p, { n: n, s: 0 }); });
      });
    });
  }

  /* Write CONTENT to P; asks before overwriting and before touching a
     checksummed Tigo file. Resolves with the server answer or null. */
  function writeFile(p, content, overwrite, onProgress) {
    var params = { action: 'upload', path: p, overwrite: overwrite ? 1 : undefined };
    return upload(params, content, onProgress).then(function again(d) {
      if (d.ok) { return d; }
      if (d.code === 'exists') {
        return confirmDlg(T('fm_overwrite', base(p)), T('fm_save')).then(function (ok) {
          if (!ok) { return null; }
          params.overwrite = 1;
          return upload(params, content, onProgress).then(again);
        });
      }
      if (d.code === 'csumwrite') {
        return confirmDlg(T('fm_csum_warn', p), T('fm_save'), true).then(function (ok) {
          if (!ok) { return null; }
          params.overwrite = 1; params.csum = 1;
          return upload(params, content, onProgress).then(again);
        });
      }
      toast(errText(d), 'bad', 7000);
      return null;
    });
  }

  function editFile(p, e) {
    if (e.s > EDIT_MAX) { toast(T('fm_toobig'), 'bad'); return; }
    fetch(API + '?' + qs({ view: 'read', path: p }), { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        var ct = r.headers.get('Content-Type') || '';
        if (ct.indexOf('application/json') === 0) { return r.json().then(function (d) { throw new Error(errText(d)); }); }
        return r.arrayBuffer();
      })
      .then(function (buf) {
        var bytes = new Uint8Array(buf);
        for (var i = 0; i < Math.min(bytes.length, 8192); i++) {
          if (bytes[i] === 0) { toast(T('fm_binary'), 'bad'); return; }
        }
        var text = new TextDecoder('utf-8').decode(bytes);
        var ta = el('textarea', 'fm-editor'); ta.value = text; ta.spellcheck = false;
        ta.readOnly = !!S.data.ro;
        ta.addEventListener('keydown', function (ev) {
          if (ev.key === 'Tab') {
            ev.preventDefault();
            var s = ta.selectionStart; ta.setRangeText('\t', s, ta.selectionEnd, 'end');
          }
        });
        var wrap = el('div');
        wrap.appendChild(el('div', 'fm-meta fm-edpath', p));
        wrap.appendChild(ta);
        dialog(T('fm_edit') + ' — ' + base(p), wrap, T('fm_save'), { wide: true }).then(function (ok) {
          if (!ok || S.data.ro || ta.value === text) { return; }
          writeFile(p, new Blob([ta.value]), true).then(function (d) {
            if (d) { toast(d.csum ? T('fm_saved_csum') : T('fm_saved'), 'ok'); load(null, true); }
          });
        });
      })
      .catch(function (err) { toast(err.message, 'bad', 6000); });
  }

  function uploadFiles(files) {
    if (!files || !files.length || S.data.ro) { return; }
    var list = Array.prototype.slice.call(files), i = 0, okN = 0;
    var bar = $('fm-bar'), pr = $('fm-progress'), txt = $('fm-progtext');
    pr.hidden = false;
    function next() {
      if (i >= list.length) {
        pr.hidden = true;
        if (okN) { toast(T('fm_uploaded', okN === 1 ? list[0].name : okN), 'ok'); }
        load(null, true); return;
      }
      var f = list[i++];
      if (!validName(f.name)) { toast(T('fm_err', f.name), 'bad'); next(); return; }
      txt.textContent = T('fm_uploading', f.name, i, list.length);
      bar.style.width = '0%';
      writeFile(join(S.path, f.name), f, false, function (fr) { bar.style.width = Math.round(fr * 100) + '%'; })
        .then(function (d) { if (d) { okN++; } next(); });
    }
    next();
  }

  /* ---------- permissions ------------------------------------------------ */
  function permDialog(items) {
    var first = items[0];
    var mode = parseInt(first.m, 8) || 0;
    var box = el('div', 'fm-perm-dlg');
    if (items.length === 1) { box.appendChild(el('div', 'fm-meta', join(S.path, first.n) + ' — ' + T('fm_mode_cur', first.p + ' ' + first.m))); }
    else { box.appendChild(el('div', 'fm-meta', T('fm_selected', items.length))); }

    var grid = el('div', 'fm-pgrid');
    grid.appendChild(el('span'));
    ['fm_r', 'fm_w', 'fm_x'].forEach(function (k) { grid.appendChild(el('span', 'fm-ph', T(k))); });
    var cbs = [];
    [['fm_user', 6], ['fm_group', 3], ['fm_other', 0]].forEach(function (w) {
      grid.appendChild(el('span', 'fm-ph', T(w[0])));
      [4, 2, 1].forEach(function (bit) {
        var c = el('input'); c.type = 'checkbox'; c.dataset.bit = bit << w[1];
        c.checked = !!(mode & (bit << w[1]));
        cbs.push(c); grid.appendChild(c);
      });
    });
    grid.appendChild(el('span', 'fm-ph', T('fm_special')));
    [['fm_setuid', 2048], ['fm_setgid', 1024], ['fm_sticky', 512]].forEach(function (s) {
      var l = el('label', 'fm-spec');
      var c = el('input'); c.type = 'checkbox'; c.dataset.bit = s[1]; c.checked = !!(mode & s[1]);
      cbs.push(c); l.appendChild(c); l.appendChild(document.createTextNode(' ' + T(s[0])));
      grid.appendChild(l);
    });
    box.appendChild(grid);

    var oct = el('input'); oct.type = 'text'; oct.inputMode = 'numeric'; oct.maxLength = 4;
    var ol = el('label', 'field'); ol.appendChild(el('span', '', T('fm_octal'))); ol.appendChild(oct);
    box.appendChild(ol);
    function fromBits() {
      var v = 0; cbs.forEach(function (c) { if (c.checked) { v |= +c.dataset.bit; } });
      oct.value = v.toString(8).padStart(3, '0');
    }
    function fromOct() {
      if (!/^[0-7]{3,4}$/.test(oct.value)) { return; }
      var v = parseInt(oct.value, 8);
      cbs.forEach(function (c) { c.checked = !!(v & +c.dataset.bit); });
    }
    cbs.forEach(function (c) { c.onchange = fromBits; });
    oct.oninput = fromOct;
    fromBits();

    var own = el('input'); own.type = 'text'; own.spellcheck = false;
    own.value = items.length === 1 ? first.u + ':' + first.g : '';
    var owl = el('label', 'field'); owl.appendChild(el('span', '', T('fm_owner'))); owl.appendChild(own);
    box.appendChild(owl);

    var anyDir = items.some(function (e) { return e.t === 'd'; });
    var rec = el('input'); rec.type = 'checkbox';
    if (anyDir) {
      var rl = el('label', 'fm-spec'); rl.appendChild(rec); rl.appendChild(document.createTextNode(' ' + T('fm_recursive')));
      box.appendChild(rl);
    }

    dialog(T('fm_perms'), box, T('fm_apply')).then(function (ok) {
      if (!ok) { return; }
      var m = oct.value.replace(/^0(?=[0-7]{3}$)/, '');
      if (!/^[0-7]{3,4}$/.test(m)) { toast(T('fm_err', oct.value), 'bad'); return; }
      var origOwn = items.length === 1 ? first.u + ':' + first.g : '';
      var o = own.value.trim();
      var chain = Promise.resolve(), errs = 0;
      items.forEach(function (e) {
        var p = join(S.path, e.n), r = rec.checked && e.t === 'd' ? 1 : undefined;
        if (m !== e.m || r) {
          chain = chain.then(function () {
            return post({ action: 'chmod', path: p, mode: m, rec: r }).then(function (d) {
              if (!d.ok) { errs++; toast(errText(d), 'bad', 6000); }
            });
          });
        }
        if (o && (o !== origOwn || r)) {
          chain = chain.then(function () {
            return post({ action: 'chown', path: p, owner: o, rec: r }).then(function (d) {
              if (!d.ok) { errs++; toast(errText(d), 'bad', 6000); }
            });
          });
        }
      });
      chain.then(function () { if (!errs) { toast(T('fm_done'), 'ok'); } load(null, true); });
    });
  }

  /* ---------- wiring ----------------------------------------------------- */
  function init() {
    dlg = $('fm-dlg');
    $('fm-dlg-form').addEventListener('submit', function (ev) { ev.preventDefault(); closeDlg(true); });
    $('fm-dlg-cancel').onclick = function () { closeDlg(false); };
    dlg.addEventListener('cancel', function (ev) { ev.preventDefault(); closeDlg(false); });

    $('fm-pathform').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = $('fm-path').value.trim() || '/';
      if (v.charAt(0) !== '/') { v = join(S.path, v); }
      load(v.replace(/\/+$/, '') || '/');
    });
    $('fm-up').onclick = function () { load(parent(S.path)); };
    $('fm-refresh').onclick = function () { load(null, true); };
    $('fm-mkdir').onclick = mkdir;
    $('fm-newfile').onclick = newFile;
    $('fm-upload-btn').onclick = function () { $('fm-upload').click(); };
    $('fm-upload').onchange = function () { uploadFiles(this.files); this.value = ''; };
    $('fm-filter').oninput = function () { S.filter = this.value; render(); };
    $('fm-sort').onchange = function () { S.sort = this.value; render(); };
    $('fm-paste').onclick = paste;
    $('fm-clipclear').onclick = function () { S.clip = null; renderClip(); };
    document.querySelectorAll('[data-bulk]').forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-bulk'), items = selList();
        if (k === 'none') { S.sel = {}; render(); return; }
        if (!items.length) { return; }
        if (k === 'copy') { setClip('cp', items); }
        else if (k === 'cut') { setClip('mv', items); }
        else if (k === 'chmod') { permDialog(items); }
        else if (k === 'rm') { removeItems(items); }
      };
    });

    var q = $('fm-quick');
    QUICK.forEach(function (p) {
      var b = el('button', 'chip chip-grp', p); b.type = 'button';
      b.onclick = function () { load(p); };
      q.appendChild(b);
    });

    // drag & drop upload
    var card = document.querySelector('.fm-card'), depth = 0;
    card.addEventListener('dragenter', function (ev) { ev.preventDefault(); depth++; card.classList.add('dragging'); });
    card.addEventListener('dragleave', function () { if (--depth <= 0) { depth = 0; card.classList.remove('dragging'); } });
    card.addEventListener('dragover', function (ev) { ev.preventDefault(); });
    card.addEventListener('drop', function (ev) {
      ev.preventDefault(); depth = 0; card.classList.remove('dragging');
      if (ev.dataTransfer && ev.dataTransfer.files.length) { uploadFiles(ev.dataTransfer.files); }
    });

    window.OC_onLangChange = function () { if (S.data) { render(); } };
    load();
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }
})();

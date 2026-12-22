/* ==========================================================================
   OpenCCA - notification log (notifications.html). Reads view=events from
   api.cgi. Opening the page marks everything as read for the bell (app.js),
   per browser.
   ========================================================================== */
(function () {
  'use strict';

  var API = '/cgi-bin/api.cgi';
  var POLL = 30000;
  var ICONS = {
    ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    info: '<path d="M12 11v6M12 7.2v.1"/>',
    warn: '<path d="M12 6v7.5M12 17.3v.1"/>',
    error: '<path d="M7 7l10 10M17 7L7 17"/>'
  };
  // Codes with a translated title; anything else shows its own code.
  var CODES = ['boot', 'updated', 'update_failed', 'update_available', 'backup_ok', 'backup_error',
    'usb_mounted', 'usb_removed', 'usb_bad', 'revert', 'action'];
  var S = { list: null, filter: 'all', seen: 0 };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }
  function locale() { return window.OC_LANG || 'en'; }
  function dayKey(d) { return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }

  function dayTitle(ts) {
    if (!ts) { return t('nt_no_time'); }
    var d = new Date(ts * 1000), y = new Date();
    if (dayKey(d) === dayKey(y)) { return t('nt_today'); }
    y.setDate(y.getDate() - 1);
    if (dayKey(d) === dayKey(y)) { return t('nt_yesterday'); }
    return d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function title(e) {
    if (e.code === 'action') { return t(e.level === 'error' ? 'nt_action_error' : 'nt_action'); }
    return CODES.indexOf(e.code) < 0 ? e.code : t('nt_' + e.code);
  }
  function detail(e) {
    if (e.code === 'usb_bad') { return t(e.detail === 'failed' ? 'nt_usb_unreadable' : 'nt_usb_format', String(e.detail).toUpperCase()); }
    if (e.code === 'updated') { return e.detail ? 'OpenCCA ' + e.detail : ''; }
    if (e.code === 'update_available') { return 'OpenCCA ' + e.detail; }
    return e.detail || '';
  }

  function row(e) {
    var level = ICONS[e.level] ? e.level : 'info';
    var li = el('li', 'nt-row nt-' + level + (S.seen && e.ts > S.seen ? ' is-new' : ''));
    var ic = el('span', 'nt-ic');
    ic.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[level] + '</svg>';
    var body = el('div', 'nt-body'), txt = detail(e);
    body.appendChild(el('b', '', title(e)));
    if (txt) { body.appendChild(el('span', 'nt-det', txt)); }
    li.appendChild(ic); li.appendChild(body);
    if (e.ts) {
      var d = new Date(e.ts * 1000);
      var tm = el('time', 'nt-time', d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }));
      tm.dateTime = d.toISOString(); tm.title = d.toLocaleString(locale());
      li.appendChild(tm);
    }
    return li;
  }

  function render() {
    var root = $('nt-list'), all = S.list || [];
    var list = all.filter(function (e) { return S.filter === 'all' || e.level === 'warn' || e.level === 'error'; });
    root.innerHTML = '';
    document.querySelectorAll('#nt-filter button').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-f') === S.filter ? 'true' : 'false');
    });
    $('nt-clear').hidden = !all.length;
    if (!list.length) {
      root.appendChild(el('p', 'nt-empty', t(all.length ? 'nt_no_problems' : 'nt_empty')));
      return;
    }
    var last = null, ul = null;
    list.forEach(function (e) {
      var day = dayTitle(e.ts);
      if (day !== last) {
        root.appendChild(el('h3', 'nt-day', day));
        ul = el('ul', 'nt-day-list'); root.appendChild(ul); last = day;
      }
      ul.appendChild(row(e));
    });
  }

  function load() {
    return window.OpenCCA.api('events').then(function (d) {
      S.list = (d.events || []).slice().reverse();
      window.OpenCCA.eventsSeen(S.list.length ? S.list[0].ts : 0);
      render();
      window.OpenCCA.loaded();
    }, function () { if (window.OpenCCA.loadFailed()) { setTimeout(load, 5000); } });
  }

  function clearAll() {
    if (!window.confirm(t('nt_clear_confirm'))) { return; }
    fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'action=events_clear&confirm=YES' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.ok) { throw new Error(d.message); }
        window.OpenCCA.toast(t('nt_cleared'), 'ok');
        return load();
      })
      .catch(function (e) { window.OpenCCA.toast(e.message || t('request_failed'), 'bad'); });
  }

  function init() {
    // What was new when the page was opened stays marked until it is left.
    S.seen = window.OpenCCA.eventsSeen();
    document.querySelectorAll('#nt-filter button').forEach(function (b) {
      b.onclick = function () { S.filter = b.getAttribute('data-f'); render(); };
    });
    $('nt-clear').onclick = clearAll;
    window.OC_onLangChange = function () { if (S.list) { render(); } };
    load();
    window.OpenCCA.every(load, POLL);
  }
  // After app.js, whose boot runs on the same event and was registered first.
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }
})();

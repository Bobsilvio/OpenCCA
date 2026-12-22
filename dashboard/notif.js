/* ==========================================================================
   OpenCCA - notification log (notifications.html). Reads view=events from
   api.cgi. Opening the page marks everything as read for the bell (app.js),
   per browser.
   ========================================================================== */
(function () {
  'use strict';

  var API = '/cgi-bin/api.cgi';
  var POLL = 30000;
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
      ul.appendChild(window.OpenCCA.eventRow(e, S.seen && e.ts > S.seen));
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

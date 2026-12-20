/* OpenCCA first-run setup wizard.
 * Mandatory on first run: it blocks the dashboard until the user has stepped
 * through every option (no close button, no silent skip, no dismiss by clicking
 * outside). Each step is a real on/off toggle — a recommended option is tagged
 * as such but can still be turned off, and a discouraged one can still be turned
 * on. setup_done is marked only after the last step. Every change is a reversible
 * api.cgi action; nothing here ships a Tigo file.
 * The status check uses the lightweight view=wizard gate and fires as the page's
 * first request, so the wizard appears without waiting for the dashboard data.
 * Self-contained: no dependency on app.js internals. */
(function () {
  'use strict';
  var API = '/cgi-bin/api.cgi';
  // Follow the dashboard language (English by default, set in lang.js); show the
  // Italian text only when Italian is selected. Read live so a change re-renders.
  function T(it, en) { return (window.OC_LANG === 'it') ? it : en; }

  function post(action) {
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'action=' + action + '&confirm=YES'
    }).then(function (r) { return r.json(); });
  }

  // Step definitions. state(s) -> 'on' | 'off' | 'na'.
  var STEPS = [
    {
      key: 'ota', apply: 'ota_block', off: 'ota_unblock', recommended: true,
      title: function () { return T('Blocca gli aggiornamenti Tigo', 'Block Tigo updates'); },
      desc: function () { return T('Impedisce a Tigo di reinstallare il suo firmware e togliere il root e OpenCCA. Consigliato: lascialo attivo.',
              'Stops Tigo from reinstalling its firmware and removing root and OpenCCA. Recommended: keep it on.'); },
      state: function (s) { return s.opencca.ota_blocked ? 'on' : 'off'; }
    },
    {
      key: 'lan', apply: 'lan_on', off: 'lan_off', recommended: false,
      title: function () { return T('Accesso LAN alle pagine Tigo', 'LAN access to the Tigo pages'); },
      desc: function () { return T('Apre le pagine originali Tigo dagli IP privati della rete locale (192.168.x.x, 10.x.x.x, 172.16-31.x.x, più loopback e Tailscale), non solo da VPN. Modifica reversibile della libreria del dispositivo.',
              'Opens the original Tigo pages from your LAN private IPs (192.168.x.x, 10.x.x.x, 172.16-31.x.x, plus loopback and Tailscale), not only over VPN. A reversible change to the device library.'); },
      state: function (s) { var v = s.opencca.lan_access; return v === 'on' ? 'on' : (v === 'off' ? 'off' : 'na'); }
    },
    {
      key: 'telnet', apply: 'telnet', off: 'telnet_stop', recommended: false, discouraged: true,
      title: function () { return T('Telnet all’avvio', 'Telnet at boot'); },
      desc: function () { return T('Shell senza cifratura sulla porta 2323. Utile per debug, ma insicura: attivala solo se sai cosa fai.',
              'An unencrypted shell on port 2323. Handy for debugging but insecure: enable it only if you know what you are doing.'); },
      state: function (s) { return (s.services && s.services.telnet && s.services.telnet.boot) ? 'on' : 'off'; }
    }
  ];

  var idx = 0, status = null, root = null;

  function css() {
    if (document.getElementById('ocw-style')) return;
    var st = document.createElement('style');
    st.id = 'ocw-style';
    st.textContent =
      '#ocw-back{position:fixed;inset:0;z-index:9000;background:rgba(3,6,14,.75);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:18px}' +
      '#ocw{width:100%;max-width:460px;background:linear-gradient(180deg,#141c30,#0d1220);border:1px solid rgba(255,255,255,.1);border-radius:20px;box-shadow:0 30px 80px rgba(0,0,0,.6);overflow:hidden;font-family:var(--font,system-ui,-apple-system,sans-serif);color:var(--text,#eef2fb)}' +
      '.ocw-h{display:flex;align-items:center;justify-content:space-between;padding:18px 20px;border-bottom:1px solid rgba(255,255,255,.08)}' +
      '.ocw-h h3{margin:0;font-size:15px;font-weight:700;letter-spacing:.2px}' +
      '.ocw-prog{font-size:12px;font-weight:600;color:#8b95ae;background:rgba(255,255,255,.06);padding:4px 11px;border-radius:999px}' +
      '.ocw-h-r{display:flex;align-items:center;gap:10px}' +
      '.ocw-lang{background:rgba(255,255,255,.06);color:#d4dbec;border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:4px 9px;font-size:12px;font-weight:600;cursor:pointer;outline:none}' +
      '.ocw-lang option{background:#141c30;color:#eef2fb}' +
      '.ocw-body{padding:22px 20px 4px}' +
      '.ocw-tag{display:inline-block;font-size:11px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;padding:4px 11px;border-radius:999px;margin-bottom:12px}' +
      '.ocw-tag.rec{background:rgba(0,230,118,.14);color:#2fe38f}' +
      '.ocw-tag.opt{background:rgba(68,138,255,.16);color:#5b9bff}' +
      '.ocw-tag.dis{background:rgba(255,82,82,.16);color:#ff6b6b}' +
      '.ocw-body h4{margin:0 0 10px;font-size:20px;font-weight:800;letter-spacing:-.2px;line-height:1.25}' +
      '.ocw-body p{margin:0 0 18px;font-size:14px;line-height:1.55;color:#9aa5c0}' +
      '.ocw-badge{display:inline-flex;align-items:center;gap:9px;font-size:14px;font-weight:700;padding:9px 15px;border-radius:14px;border:1px solid transparent}' +
      '.ocw-badge .dot{width:11px;height:11px;border-radius:50%;flex:none}' +
      '.ocw-badge.on{background:rgba(0,230,118,.14);border-color:rgba(0,230,118,.38);color:#4ff3a6}' +
      '.ocw-badge.on .dot{background:#00e676;box-shadow:0 0 10px 1px rgba(0,230,118,.75)}' +
      '.ocw-badge.off{background:rgba(148,163,184,.12);border-color:rgba(148,163,184,.3);color:#aab4cc}' +
      '.ocw-badge.off .dot{background:#8b95ae}' +
      '.ocw-badge.na{background:rgba(255,171,64,.12);border-color:rgba(255,171,64,.32);color:#ffc277}' +
      '.ocw-badge.na .dot{background:#ffab40}' +
      '.ocw-msg{font-size:12.5px;color:#9aa5c0;padding:12px 20px 0;min-height:0}' +
      '.ocw-f{display:flex;gap:11px;padding:18px 20px 20px}' +
      '.ocw-btn{flex:1;padding:13px 12px;border-radius:13px;font-size:14px;font-weight:700;cursor:pointer;border:1.5px solid transparent;transition:transform .08s ease,filter .15s ease,background .15s ease}' +
      '.ocw-btn:active{transform:scale(.97)}' +
      '.ocw-btn[disabled]{opacity:.55;cursor:default}' +
      '.ocw-primary{background:#00e676;color:#06231a;box-shadow:0 6px 18px rgba(0,230,118,.25)}' +
      '.ocw-primary:hover{filter:brightness(1.07)}' +
      '.ocw-primary.warn{background:#ffab40;color:#241a00;box-shadow:0 6px 18px rgba(255,171,64,.22)}' +
      '.ocw-secondary{background:rgba(255,255,255,.05);color:#d4dbec;border-color:rgba(255,255,255,.2)}' +
      '.ocw-secondary:hover{background:rgba(255,255,255,.1)}' +
      '.ocw-danger{background:transparent;color:#ff7a7a;border-color:rgba(255,82,82,.5)}' +
      '.ocw-danger:hover{background:rgba(255,82,82,.12)}';
    document.head.appendChild(st);
  }

  function close(markDone) {
    if (root) { root.remove(); root = null; }
    if (markDone) {
      post('setup_done').catch(function () {});
      // setup_done kicks off the first golden backup; show its progress on the
      // dashboard. Small delay so the CCA has written the "running" state first.
      if (window.openccaWatchBackup) { setTimeout(window.openccaWatchBackup, 1500); }
    }
  }

  function render() {
    if (idx >= STEPS.length) { close(true); flash(T('Configurazione completata.', 'Setup complete.')); return; }
    var step = STEPS[idx], state = step.state(status);
    var tagCls = step.discouraged ? 'dis' : (step.recommended ? 'rec' : 'opt');
    var tagTxt = step.discouraged ? T('Sconsigliato', 'Not recommended')
               : (step.recommended ? T('Consigliato', 'Recommended') : T('Opzionale', 'Optional'));
    var stTxt = state === 'on' ? T('Attivo', 'On')
              : state === 'na' ? T('Non disponibile su questo dispositivo', 'Not available on this device')
              : T('Non attivo', 'Off');
    // The primary (filled) button is always the suggested next move, so "Avanti"
    // never looks disabled. On: keep (primary) or turn off (danger). Off: enable
    // (primary; amber when discouraged) or leave it off (secondary).
    var footer;
    if (state === 'na') {
      footer = '<button class="ocw-btn ocw-primary" data-r="next">' + T('Avanti', 'Next') + '</button>';
    } else if (state === 'on') {
      footer = '<button class="ocw-btn ocw-danger" data-r="off">' + T('Disattiva', 'Turn off') + '</button>' +
               '<button class="ocw-btn ocw-primary" data-r="next">' + T('Avanti', 'Next') + '</button>';
    } else {
      footer = '<button class="ocw-btn ocw-secondary" data-r="next">' + T('Lascia disattivato', 'Leave off') + '</button>' +
               '<button class="ocw-btn ocw-primary' + (step.discouraged ? ' warn' : '') + '" data-r="on">' + T('Attiva', 'Enable') + '</button>';
    }
    root.querySelector('#ocw').innerHTML =
      '<div class="ocw-h"><h3>' + T('Configurazione OpenCCA', 'OpenCCA setup') + '</h3>' +
        '<div class="ocw-h-r"><select class="ocw-lang" aria-label="Language"></select>' +
        '<span class="ocw-prog">' + (idx + 1) + ' / ' + STEPS.length + '</span></div></div>' +
      '<div class="ocw-body">' +
        '<span class="ocw-tag ' + tagCls + '">' + tagTxt + '</span>' +
        '<h4>' + step.title() + '</h4><p>' + step.desc() + '</p>' +
        '<div class="ocw-badge ' + state + '"><span class="dot"></span>' + stTxt + '</div></div>' +
      '<div class="ocw-msg" id="ocw-msg"></div>' +
      '<div class="ocw-f">' + footer + '</div>';
    // Language picker: switches the whole OpenCCA dashboard and re-renders the wizard.
    var lsel = root.querySelector('.ocw-lang');
    if (lsel && window.OC_LANGS) {
      var langs = window.OC_LANGS;
      Object.keys(langs).forEach(function (code) {
        var o = document.createElement('option');
        o.value = code; o.textContent = langs[code]._name || code;
        lsel.appendChild(o);
      });
      lsel.value = window.OC_LANG || 'en';
      lsel.onchange = function () { if (window.setLang) { window.setLang(lsel.value); } render(); };
    }
    Array.prototype.forEach.call(root.querySelectorAll('.ocw-f .ocw-btn'), function (b) {
      var r = b.getAttribute('data-r');
      b.onclick = r === 'next' ? function () { idx++; render(); }
                : r === 'on'   ? function () { doAction(step, b, step.apply, 'on'); }
                :                function () { doAction(step, b, step.off, 'off'); };
    });
  }

  function doAction(step, btn, action, newState) {
    if (!action) { idx++; render(); return; }
    btn.disabled = true;
    var on = newState === 'on';
    var msg = root.querySelector('#ocw-msg');
    msg.className = 'ocw-msg';
    msg.textContent = T('Applico…', 'Applying…');
    post(action).then(function (d) {
      if (!d || d.ok) {
        // Reflect the new state locally and re-render the SAME step so the user
        // sees the badge flip (on/off) as confirmation. Do NOT auto-advance:
        // the user presses Avanti when ready.
        if (step.key === 'ota') status.opencca.ota_blocked = on;
        else if (step.key === 'lan') status.opencca.lan_access = on ? 'on' : 'off';
        else if (step.key === 'telnet' && status.services && status.services.telnet) status.services.telnet.boot = on;
        var okTxt = (d && d.message) ? d.message
          : (on ? T('Attivato.', 'Enabled.') : T('Disattivato.', 'Disabled.'));
        render();
        var m2 = root.querySelector('#ocw-msg');
        if (m2) { m2.className = 'ocw-msg ok'; m2.textContent = '✓ ' + okTxt; }
        flash('✓ ' + okTxt, true);
      } else {
        msg.className = 'ocw-msg err';
        msg.textContent = '⚠ ' + ((d && d.message) || T('Operazione non riuscita.', 'Action failed.'));
        btn.disabled = false;
      }
    }).catch(function () {
      msg.className = 'ocw-msg err';
      msg.textContent = '⚠ ' + T('Errore di rete.', 'Network error.');
      btn.disabled = false;
    });
  }

  function flash(txt, ok) {
    var f = document.createElement('div');
    f.textContent = txt;
    f.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9100;background:' +
      (ok ? '#102a1f' : '#141c30') + ';border:1px solid ' +
      (ok ? 'rgba(52,211,153,.55)' : 'rgba(255,255,255,.12)') +
      ';color:#eef2fb;padding:11px 18px;border-radius:12px;font:14px var(--font,system-ui,sans-serif);box-shadow:0 10px 30px rgba(0,0,0,.4)';
    document.body.appendChild(f);
    setTimeout(function () { f.remove(); }, 2600);
  }

  function start(s) {
    status = s; idx = 0;
    css();
    root = document.createElement('div');
    root.id = 'ocw-back';
    root.innerHTML = '<div id="ocw"></div>';
    document.body.appendChild(root);
    render();
  }

  // Auto-run the first-run gate only on the dashboard pages, never on the
  // Advanced / Diagnostics / Panels sub-pages (there the wizard is reached only
  // on demand, via reopen() from the "Reopen setup wizard" button).
  var AUTORUN = !/\/(advanced|diagnostics|panels)\.html$/i.test(location.pathname);

  // On an auto-run page fire the gate check now, at script-eval time, so it is the
  // FIRST request to the device's (serialized) CGI — before app.js asks for all
  // the dashboard data. This script is loaded before app.js for the effect to hold.
  var statusP = AUTORUN
    ? fetch(API + '?view=wizard', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .catch(function () { return null; })
    : null;

  function init() {
    if (!statusP) return;
    statusP.then(function (s) {
      if (s && s.opencca && !s.opencca.setup_done) start(s);
    });
  }

  // Re-open the wizard on demand (e.g. from Advanced), regardless of setup_done.
  function reopen() {
    fetch(API + '?view=wizard', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (s) { start(s && s.opencca ? s : { opencca: {}, services: {} }); })
      .catch(function () { start({ opencca: {}, services: {} }); });
  }

  // Expose for testing and for the Advanced "Reopen" button.
  window.__ocWizard = { init: init, start: start, reopen: reopen, STEPS: STEPS };
  if (AUTORUN) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})();

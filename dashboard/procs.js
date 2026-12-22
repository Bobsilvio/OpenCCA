/* ==========================================================================
   OpenCCA - process monitor (processes.html). Talks to cgi-bin/procs.cgi.
   CPU % is computed in the page from two samples (process ticks over total
   CPU ticks). Signals are sent only after an explicit confirmation.
   ========================================================================== */
(function () {
  'use strict';

  var API = '/cgi-bin/procs.cgi';
  var POLL = 3000;

  // ps_e_CODE = the errors of procs.cgi, by their stable code.
  var STR = {
    en: {
      ps_title: 'Processes', fm_filter: 'Filter', fm_go_adv: 'Open Advanced', fm_refresh: 'Reload', fm_cancel: 'Cancel',
      ps_kthreads: 'Kernel threads', ps_pause: 'Pause', ps_resume: 'Resume', ps_all: 'All', ps_system: 'System',
      ps_proc: 'Process', ps_user: 'User', ps_all_users: 'All users', ps_none: 'No matching process', ps_mem: 'Mem',
      ps_cpu: 'CPU', ps_ram: 'Memory', ps_count: 'Processes', ps_uptime: 'Uptime',
      ps_used: '{0} used of {1}', ps_nrun: '{0} running', ps_nzombie: '{0} zombie', ps_menu: 'Details of {0}',
      ps_noauth: 'The process monitor runs as root, so it works only when the panel is protected by a password. Set one in Advanced → Panel password.',
      ps_pid: 'PID', ps_ppid: 'Parent', ps_state: 'State', ps_threads: 'Threads', ps_vsz: 'Virtual', ps_rss: 'Resident', ps_origin: 'Part of',
      ps_cmd: 'Command line', ps_protected: 'Protected: init, kernel threads and the panel itself cannot be signalled.',
      ps_zombie: 'This process has already ended. It uses no CPU or memory, and goes away when its parent collects it: there is nothing to stop.',
      ps_term: 'Terminate (TERM)', ps_kill: 'Force kill (KILL)', ps_more: 'Other signal', ps_send: 'Send',
      ps_close: 'Close', ps_confirm_title: 'Confirm',
      ps_confirm: 'Send SIG{0} to {1} (PID {2})?',
      ps_confirm_term: 'The process is asked to quit; it can save its state first.',
      ps_confirm_kill: 'The process is stopped at once, without saving anything.',
      ps_confirm_stop: 'The process is frozen until it receives CONT.',
      ps_confirm_other: 'The effect depends on the program.',
      ps_tigo_warn: 'This is a Tigo system process: stopping it can interrupt monitoring or the cloud link until the CCA restarts it or reboots.',
      ps_ours_warn: 'This is an OpenCCA process: stopping it can switch off one of its functions, such as recovery, remote access or MQTT, until the next reboot.',
      ps_sent: 'SIG{0} sent to {1}',
      ps_err: 'Error: {0}', ps_updated: 'every {0} s', ps_paused: 'paused',
      ps_st_R: 'running', ps_st_S: 'sleeping', ps_st_D: 'waiting for the disk', ps_st_Z: 'zombie', ps_st_T: 'stopped', ps_st_I: 'idle',
      ps_e_net: 'the CCA does not answer.', ps_e_badreq: 'invalid request.', ps_e_gone: 'the process has already ended.',
      ps_e_zombie: 'the process has already ended and waits for its parent.', ps_e_protected: 'this process is protected.',
      ps_e_killfail: 'the CCA could not send the signal.', ps_e_cross: 'request refused: open this page from the CCA address.'
    },
    it: {
      ps_title: 'Processi', fm_filter: 'Filtra', fm_go_adv: 'Apri Avanzate', fm_refresh: 'Ricarica', fm_cancel: 'Annulla',
      ps_kthreads: 'Thread del kernel', ps_pause: 'Pausa', ps_resume: 'Riprendi', ps_all: 'Tutti', ps_system: 'Sistema',
      ps_proc: 'Processo', ps_user: 'Utente', ps_all_users: 'Tutti gli utenti', ps_none: 'Nessun processo corrisponde', ps_mem: 'Mem',
      ps_cpu: 'CPU', ps_ram: 'Memoria', ps_count: 'Processi', ps_uptime: 'Acceso da',
      ps_used: '{0} usati su {1}', ps_nrun: '{0} in esecuzione', ps_nzombie: '{0} zombie', ps_menu: 'Dettagli di {0}',
      ps_noauth: 'Il monitor processi gira come root, quindi funziona solo se il pannello è protetto da password. Impostala in Avanzate → Password pannello.',
      ps_pid: 'PID', ps_ppid: 'Padre', ps_state: 'Stato', ps_threads: 'Thread', ps_vsz: 'Virtuale', ps_rss: 'Residente', ps_origin: 'Fa parte di',
      ps_cmd: 'Riga di comando', ps_protected: 'Protetto: init, thread del kernel e il pannello stesso non si possono terminare.',
      ps_zombie: 'Questo processo è già terminato. Non usa CPU né memoria e sparisce quando il processo padre lo raccoglie: non c\'è nulla da fermare.',
      ps_term: 'Termina (TERM)', ps_kill: 'Forza chiusura (KILL)', ps_more: 'Altro segnale', ps_send: 'Invia',
      ps_close: 'Chiudi', ps_confirm_title: 'Conferma',
      ps_confirm: 'Inviare SIG{0} a {1} (PID {2})?',
      ps_confirm_term: 'Al processo viene chiesto di chiudersi; può prima salvare il suo stato.',
      ps_confirm_kill: 'Il processo viene fermato subito, senza salvare nulla.',
      ps_confirm_stop: 'Il processo resta congelato finché non riceve CONT.',
      ps_confirm_other: 'L\'effetto dipende dal programma.',
      ps_tigo_warn: 'È un processo di sistema Tigo: fermarlo può interrompere il monitoraggio o il collegamento al cloud finché il CCA non lo riavvia o non si riavvia.',
      ps_ours_warn: 'È un processo di OpenCCA: fermarlo può spegnere una sua funzione, come recovery, accesso remoto o MQTT, fino al prossimo riavvio.',
      ps_sent: 'SIG{0} inviato a {1}',
      ps_err: 'Errore: {0}', ps_updated: 'ogni {0} s', ps_paused: 'in pausa',
      ps_st_R: 'in esecuzione', ps_st_S: 'in attesa', ps_st_D: 'in attesa del disco', ps_st_Z: 'zombie', ps_st_T: 'fermo', ps_st_I: 'inattivo',
      ps_e_net: 'il CCA non risponde.', ps_e_badreq: 'richiesta non valida.', ps_e_gone: 'il processo è già terminato.',
      ps_e_zombie: 'il processo è già terminato e attende il processo padre.', ps_e_protected: 'questo processo è protetto.',
      ps_e_killfail: 'il CCA non è riuscito a inviare il segnale.', ps_e_cross: 'richiesta rifiutata: apri questa pagina dall\'indirizzo del CCA.'
    },
    de: {
      ps_title: 'Prozesse', fm_filter: 'Filtern', fm_go_adv: 'Erweitert öffnen', fm_refresh: 'Neu laden', fm_cancel: 'Abbrechen',
      ps_kthreads: 'Kernel-Threads', ps_pause: 'Pause', ps_resume: 'Fortsetzen', ps_all: 'Alle', ps_system: 'System',
      ps_proc: 'Prozess', ps_user: 'Benutzer', ps_all_users: 'Alle Benutzer', ps_none: 'Kein passender Prozess', ps_mem: 'RAM',
      ps_cpu: 'CPU', ps_ram: 'Speicher', ps_count: 'Prozesse', ps_uptime: 'Laufzeit',
      ps_used: '{0} von {1} belegt', ps_nrun: '{0} aktiv', ps_nzombie: '{0} Zombie', ps_menu: 'Details zu {0}',
      ps_noauth: 'Der Prozessmonitor läuft als Root und funktioniert deshalb nur, wenn das Panel mit einem Passwort geschützt ist. Festlegen unter Erweitert → Panel-Passwort.',
      ps_pid: 'PID', ps_ppid: 'Elternprozess', ps_state: 'Zustand', ps_threads: 'Threads', ps_vsz: 'Virtuell', ps_rss: 'Resident', ps_origin: 'Gehört zu',
      ps_cmd: 'Befehlszeile', ps_protected: 'Geschützt: init, Kernel-Threads und das Panel selbst können nicht beendet werden.',
      ps_zombie: 'Dieser Prozess ist bereits beendet. Er braucht weder CPU noch Speicher und verschwindet, sobald sein Elternprozess ihn abholt: Es gibt nichts zu beenden.',
      ps_term: 'Beenden (TERM)', ps_kill: 'Sofort beenden (KILL)', ps_more: 'Anderes Signal', ps_send: 'Senden',
      ps_close: 'Schließen', ps_confirm_title: 'Bestätigen',
      ps_confirm: 'SIG{0} an {1} (PID {2}) senden?',
      ps_confirm_term: 'Der Prozess wird gebeten, sich zu beenden; er kann vorher seinen Zustand sichern.',
      ps_confirm_kill: 'Der Prozess wird sofort beendet, ohne etwas zu sichern.',
      ps_confirm_stop: 'Der Prozess wird angehalten, bis er CONT erhält.',
      ps_confirm_other: 'Die Wirkung hängt vom Programm ab.',
      ps_tigo_warn: 'Das ist ein Systemprozess von Tigo: Wird er beendet, können Überwachung oder Cloud-Verbindung ausfallen, bis das CCA ihn neu startet oder selbst neu startet.',
      ps_ours_warn: 'Das ist ein Prozess von OpenCCA: Wird er beendet, kann eine Funktion wie Recovery, Fernzugriff oder MQTT bis zum nächsten Neustart ausfallen.',
      ps_sent: 'SIG{0} an {1} gesendet',
      ps_err: 'Fehler: {0}', ps_updated: 'alle {0} s', ps_paused: 'angehalten',
      ps_st_R: 'aktiv', ps_st_S: 'schlafend', ps_st_D: 'wartet auf Datenträger', ps_st_Z: 'Zombie', ps_st_T: 'angehalten', ps_st_I: 'untätig',
      ps_e_net: 'das CCA antwortet nicht.', ps_e_badreq: 'ungültige Anfrage.', ps_e_gone: 'der Prozess ist bereits beendet.',
      ps_e_zombie: 'der Prozess ist bereits beendet und wartet auf seinen Elternprozess.', ps_e_protected: 'dieser Prozess ist geschützt.',
      ps_e_killfail: 'das CCA konnte das Signal nicht senden.', ps_e_cross: 'Anfrage abgelehnt: Diese Seite über die Adresse des CCA öffnen.'
    },
    fr: {
      ps_title: 'Processus', fm_filter: 'Filtrer', fm_go_adv: 'Ouvrir Avancé', fm_refresh: 'Recharger', fm_cancel: 'Annuler',
      ps_kthreads: 'Threads du noyau', ps_pause: 'Pause', ps_resume: 'Reprendre', ps_all: 'Tous', ps_system: 'Système',
      ps_proc: 'Processus', ps_user: 'Utilisateur', ps_all_users: 'Tous les utilisateurs', ps_none: 'Aucun processus correspondant', ps_mem: 'Mém.',
      ps_cpu: 'CPU', ps_ram: 'Mémoire', ps_count: 'Processus', ps_uptime: 'Allumé depuis',
      ps_used: '{0} utilisés sur {1}', ps_nrun: '{0} en cours', ps_nzombie: '{0} zombie(s)', ps_menu: 'Détails de {0}',
      ps_noauth: 'Le moniteur de processus tourne en root : il ne fonctionne donc que si le panneau est protégé par un mot de passe. À définir dans Avancé → Mot de passe du panneau.',
      ps_pid: 'PID', ps_ppid: 'Parent', ps_state: 'État', ps_threads: 'Threads', ps_vsz: 'Virtuelle', ps_rss: 'Résidente', ps_origin: 'Fait partie de',
      ps_cmd: 'Ligne de commande', ps_protected: 'Protégé : init, les threads du noyau et le panneau lui-même ne peuvent pas être arrêtés.',
      ps_zombie: 'Ce processus est déjà terminé. Il n\'utilise ni CPU ni mémoire et disparaît quand son parent le récupère : il n\'y a rien à arrêter.',
      ps_term: 'Terminer (TERM)', ps_kill: 'Forcer l\'arrêt (KILL)', ps_more: 'Autre signal', ps_send: 'Envoyer',
      ps_close: 'Fermer', ps_confirm_title: 'Confirmer',
      ps_confirm: 'Envoyer SIG{0} à {1} (PID {2}) ?',
      ps_confirm_term: 'Le processus est invité à se terminer ; il peut d\'abord enregistrer son état.',
      ps_confirm_kill: 'Le processus est arrêté immédiatement, sans rien enregistrer.',
      ps_confirm_stop: 'Le processus est gelé jusqu\'à ce qu\'il reçoive CONT.',
      ps_confirm_other: 'L\'effet dépend du programme.',
      ps_tigo_warn: 'C\'est un processus système de Tigo : l\'arrêter peut interrompre la surveillance ou la liaison avec le cloud jusqu\'à ce que le CCA le relance ou redémarre.',
      ps_ours_warn: 'C\'est un processus d\'OpenCCA : l\'arrêter peut couper une de ses fonctions, comme la page de secours, l\'accès à distance ou MQTT, jusqu\'au prochain redémarrage.',
      ps_sent: 'SIG{0} envoyé à {1}',
      ps_err: 'Erreur : {0}', ps_updated: 'toutes les {0} s', ps_paused: 'en pause',
      ps_st_R: 'en cours', ps_st_S: 'en veille', ps_st_D: 'attend le disque', ps_st_Z: 'zombie', ps_st_T: 'arrêté', ps_st_I: 'inactif',
      ps_e_net: 'le CCA ne répond pas.', ps_e_badreq: 'requête non valide.', ps_e_gone: 'le processus est déjà terminé.',
      ps_e_zombie: 'le processus est déjà terminé et attend son parent.', ps_e_protected: 'ce processus est protégé.',
      ps_e_killfail: 'le CCA n\'a pas pu envoyer le signal.', ps_e_cross: 'requête refusée : ouvrir cette page depuis l\'adresse du CCA.'
    },
    es: {
      ps_title: 'Procesos', fm_filter: 'Filtrar', fm_go_adv: 'Abrir Avanzado', fm_refresh: 'Recargar', fm_cancel: 'Cancelar',
      ps_kthreads: 'Hilos del kernel', ps_pause: 'Pausa', ps_resume: 'Reanudar', ps_all: 'Todos', ps_system: 'Sistema',
      ps_proc: 'Proceso', ps_user: 'Usuario', ps_all_users: 'Todos los usuarios', ps_none: 'Ningún proceso coincide', ps_mem: 'Mem',
      ps_cpu: 'CPU', ps_ram: 'Memoria', ps_count: 'Procesos', ps_uptime: 'Encendido desde hace',
      ps_used: '{0} usados de {1}', ps_nrun: '{0} en ejecución', ps_nzombie: '{0} zombi', ps_menu: 'Detalles de {0}',
      ps_noauth: 'El monitor de procesos se ejecuta como root, por eso solo funciona si el panel está protegido con contraseña. Se define en Avanzado → Contraseña del panel.',
      ps_pid: 'PID', ps_ppid: 'Padre', ps_state: 'Estado', ps_threads: 'Hilos', ps_vsz: 'Virtual', ps_rss: 'Residente', ps_origin: 'Forma parte de',
      ps_cmd: 'Línea de comandos', ps_protected: 'Protegido: init, los hilos del kernel y el propio panel no se pueden detener.',
      ps_zombie: 'Este proceso ya ha terminado. No usa CPU ni memoria y desaparece cuando su proceso padre lo recoge: no hay nada que detener.',
      ps_term: 'Terminar (TERM)', ps_kill: 'Forzar cierre (KILL)', ps_more: 'Otra señal', ps_send: 'Enviar',
      ps_close: 'Cerrar', ps_confirm_title: 'Confirmar',
      ps_confirm: '¿Enviar SIG{0} a {1} (PID {2})?',
      ps_confirm_term: 'Se pide al proceso que termine; antes puede guardar su estado.',
      ps_confirm_kill: 'El proceso se detiene de inmediato, sin guardar nada.',
      ps_confirm_stop: 'El proceso queda congelado hasta que recibe CONT.',
      ps_confirm_other: 'El efecto depende del programa.',
      ps_tigo_warn: 'Es un proceso del sistema de Tigo: detenerlo puede interrumpir la supervisión o la conexión con la nube hasta que el CCA lo reinicie o se reinicie.',
      ps_ours_warn: 'Es un proceso de OpenCCA: detenerlo puede apagar una de sus funciones, como la recuperación, el acceso remoto o MQTT, hasta el próximo reinicio.',
      ps_sent: 'SIG{0} enviado a {1}',
      ps_err: 'Error: {0}', ps_updated: 'cada {0} s', ps_paused: 'en pausa',
      ps_st_R: 'en ejecución', ps_st_S: 'en espera', ps_st_D: 'espera el disco', ps_st_Z: 'zombi', ps_st_T: 'detenido', ps_st_I: 'inactivo',
      ps_e_net: 'el CCA no responde.', ps_e_badreq: 'solicitud no válida.', ps_e_gone: 'el proceso ya ha terminado.',
      ps_e_zombie: 'el proceso ya ha terminado y espera a su proceso padre.', ps_e_protected: 'este proceso está protegido.',
      ps_e_killfail: 'el CCA no pudo enviar la señal.', ps_e_cross: 'solicitud rechazada: abra esta página desde la dirección del CCA.'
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
  var S = { data: null, prev: null, cpu: {}, totalCpu: null, sort: 'cpu', desc: true, filter: '', user: '', kthreads: false, paused: false, timer: null, origin: '', from: {}, period: 0, last: 0 };

  /* Who a process belongs to: 'ours' (OpenCCA and its add-ons), 'tigo' or 'sys'.
     A helper such as "sleep" or "sh" belongs to whoever started it. */
  var OURS = /opencca|\/mnt\/ffs\/sbin\/cca_|recovery-www|telnetd .*-p 2323|tailscale|mosquitto|ecopush/;
  var TIGO = /\/mnt\/ffs\/(mgmtu|bin|sbin)\/|\/bin\/(watch\.sh|hold)( |$)|rc\.application|-h \/mnt\/ffs\/www( |$)|^(ledSystemStatus|portpowerguard|gpioaction)( |$)/;
  function origins(procs) {
    var by = {}, out = {};
    procs.forEach(function (p) { by[p.pid] = p; });
    function of(p, depth) {
      var s = p.c || p.n;
      if (p.k) { return 'sys'; }
      if (OURS.test(s)) { return 'ours'; }
      if (TIGO.test(s)) { return 'tigo'; }
      return p.ppid > 1 && by[p.ppid] && depth < 8 ? of(by[p.ppid], depth + 1) : 'sys';
    }
    procs.forEach(function (p) { out[p.pid] = of(p, 0); });
    return out;
  }
  function originName(o) { return o === 'ours' ? 'OpenCCA' : o === 'tigo' ? 'Tigo' : T('ps_system'); }

  // procs.cgi answers with a stable code: say it in the page language.
  function errText(d) {
    var key = 'ps_e_' + ((d && d.code) || ''), s = T(key);
    return T('ps_err', s === key ? (d && d.message) || '?' : s);
  }
  function netErr() { return { ok: false, code: 'net' }; }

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
        if (!window.OpenCCA.loadFailed()) { toast(errText(d), 'bad'); }
      } else {
        $('ps-locked').hidden = true; $('ps-ui').hidden = false;
        // the real time between two readings, not the wait alone
        var now = Date.now(), gap = now - S.last; S.last = now;
        if (gap < POLL * 5 && gap >= POLL) { S.period = gap; }
        sample(d); render();
        window.OpenCCA.loaded();
      }
      schedule();
    }).catch(function () { if (!window.OpenCCA.loadFailed()) { toast(errText(netErr()), 'bad'); } schedule(); });
  }
  function schedule() {
    clearTimeout(S.timer);
    if (!S.paused && !document.hidden) { S.timer = setTimeout(load, POLL); }
    $('ps-age').textContent = S.paused ? T('ps_paused') : T('ps_updated', Math.round((S.period || POLL) / 1000));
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
    S.cpu = cpu; S.prev = d; S.data = d; S.from = origins(d.procs);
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
  // Rows and tiles are kept and updated in place: rebuilding them at every
  // refresh would lose a tap in progress, the focus and the scroll position.
  var tiles = {}, rows = {};
  function stat(id, label, val, sub, pct) {
    var t = tiles[id];
    if (!t) {
      t = tiles[id] = { box: el('div', 'ps-stat'), l: el('span', 'ps-sl'), v: el('b'), s: el('span', 'ps-ss') };
      t.box.appendChild(t.l); t.box.appendChild(t.v);
      if (pct !== undefined) { t.bar = el('span', 'ps-meter'); t.fill = el('i'); t.bar.appendChild(t.fill); t.box.appendChild(t.bar); }
      t.box.appendChild(t.s); $('ps-sum').appendChild(t.box);
    }
    t.l.textContent = label; t.v.textContent = val; t.s.textContent = sub || '';
    if (t.fill) {
      t.fill.style.width = Math.max(0, Math.min(100, pct || 0)) + '%';
      t.fill.className = pct >= 90 ? 'crit' : pct >= 70 ? 'high' : '';
    }
  }

  function renderOrigins(base) {
    var n = { '': base.length, tigo: 0, ours: 0, sys: 0 };
    base.forEach(function (p) { n[S.from[p.pid]]++; });
    document.querySelectorAll('#ps-from [data-from]').forEach(function (b) {
      var o = b.getAttribute('data-from');
      b.querySelector('span').textContent = (o ? originName(o) : T('ps_all')) + ' ' + n[o];
      b.classList.toggle('on', S.origin === o);
      b.setAttribute('aria-pressed', S.origin === o ? 'true' : 'false');
    });
  }

  function render() {
    var d = S.data; if (!d) { return; }
    var user = d.procs.filter(function (p) { return !p.k; });
    var used = d.mem_total - d.mem_avail, memPct = d.mem_total ? used * 100 / d.mem_total : 0;
    var zombies = user.filter(function (p) { return p.st === 'Z'; }).length;
    var running = user.filter(function (p) { return p.st === 'R'; }).length;
    stat('cpu', T('ps_cpu'), S.totalCpu === null ? '…' : S.totalCpu.toFixed(0) + ' %', '', S.totalCpu || 0);
    stat('ram', T('ps_ram'), d.mem_total ? Math.round(memPct) + ' %' : '--', T('ps_used', fmtKB(used), fmtKB(d.mem_total)), memPct);
    stat('count', T('ps_count'), String(user.length), zombies ? T('ps_nzombie', zombies) : T('ps_nrun', running));
    stat('up', T('ps_uptime'), fmtUp(d.uptime));

    renderUsers();
    var f = S.filter.toLowerCase();
    var base = d.procs.filter(function (p) {
      if (p.k && !S.kthreads) { return false; }
      if (S.user && p.u !== S.user) { return false; }
      return !f || (p.n + ' ' + p.c + ' ' + p.pid + ' ' + p.u).toLowerCase().indexOf(f) >= 0;
    });
    renderOrigins(base);
    var list = base.filter(function (p) { return !S.origin || S.from[p.pid] === S.origin; });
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

    var box = $('ps-list'), keep = {}, at = box.firstChild;
    list.forEach(function (p) {
      var k = p.pid + ':' + p.start, r = rows[k] || newRow();
      keep[k] = r; fill(r, p);
      if (r.el === at) { at = at.nextSibling; } else { box.insertBefore(r.el, at); }
    });
    while (at) { var gone = at; at = at.nextSibling; box.removeChild(gone); }
    rows = keep;
    $('ps-none').hidden = !!list.length;
  }

  function newRow() {
    var r = { el: el('div', 'ps-row'), pid: el('span', 'ps-pid'), n: el('b'), st: el('span', 'ps-st'), tag: el('span', 'fm-tag'),
      lock: el('span', 'ps-lock'), c: el('div', 'ps-c'), u: el('span', 'ps-u'), cpu: el('span', 'ps-cpu'), cv: el('span'), bar: el('i'),
      rss: el('span', 'ps-rss'), more: el('button', 'btn fm-sm fm-more', '⋯') };
    var nm = el('div', 'ps-name'), top = el('div', 'ps-n');
    r.lock.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
    [r.n, r.tag, r.st, r.lock].forEach(function (x) { top.appendChild(x); });
    nm.appendChild(top); nm.appendChild(r.c);
    r.cpu.appendChild(r.cv); r.cpu.appendChild(r.bar);
    r.more.type = 'button';
    [r.pid, nm, r.u, r.cpu, r.rss, r.more].forEach(function (x) { r.el.appendChild(x); });
    // the name is the keyboard target: narrow screens have no room for the button
    r.n.tabIndex = 0; r.n.setAttribute('role', 'button');
    r.n.onkeydown = function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); details(r.p); } };
    r.el.onclick = function () { details(r.p); };
    return r;
  }
  function fill(r, p) {
    var o = S.from[p.pid], c = cpuOf(p), known = c !== null && c !== undefined;
    r.p = p;
    r.el.className = 'ps-row o-' + o + (p.k ? ' kt' : '') + (p.st === 'Z' ? ' zombie' : '');
    r.pid.textContent = p.pid; r.n.textContent = p.n; r.u.textContent = p.u;
    r.st.textContent = p.st; r.st.className = 'ps-st st-' + p.st; r.st.title = stateName(p.st);
    r.tag.textContent = originName(o); r.tag.className = 'fm-tag ' + o; r.tag.hidden = o === 'sys';
    r.lock.hidden = !p.p; r.lock.title = T('ps_protected');
    r.c.textContent = p.c; r.c.hidden = !p.c || p.c === p.n;
    r.cv.textContent = known ? c.toFixed(1) : '·';
    r.bar.style.width = known && c >= 1 ? Math.min(100, c) + '%' : '0';
    r.cpu.classList.toggle('hot', known && c >= 20);
    r.rss.textContent = p.rss ? fmtKB(p.rss) : '';
    r.more.setAttribute('aria-label', T('ps_menu', p.n));
  }
  function stateName(st) { var k = 'ps_st_' + st, s = T(k); return s === k ? st : s; }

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
    [[T('ps_pid'), p.pid], [T('ps_ppid'), p.ppid], [T('ps_user'), p.u], [T('ps_origin'), originName(S.from[p.pid])], [T('ps_state'), p.st + ' · ' + stateName(p.st)],
      [T('ps_threads'), p.th], [T('ps_rss'), fmtKB(p.rss)], [T('ps_vsz'), fmtKB(p.vsz)]].forEach(function (kv) {
      dl.appendChild(el('dt', '', kv[0])); dl.appendChild(el('dd', '', String(kv[1])));
    });
    box.appendChild(dl);
    if (p.c) { box.appendChild(el('div', 'fm-meta', T('ps_cmd'))); box.appendChild(el('pre', 'ps-cmd', p.c)); }
    var sel = null;
    var buttons = [{ text: T('ps_close'), value: null }];
    if (p.st === 'Z') {
      box.appendChild(el('p', 'card-note', T('ps_zombie')));
    } else if (p.p) {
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
    var from = S.from[p.pid];
    if (from !== 'sys') { box.appendChild(el('p', 'card-note ps-prot', T(from === 'tigo' ? 'ps_tigo_warn' : 'ps_ours_warn'))); }
    if (p.c) { box.appendChild(el('pre', 'ps-cmd', p.c)); }
    return dialog(T('ps_confirm_title'), box, [
      { text: T('fm_cancel'), value: false },
      { text: 'SIG' + sig, value: true, cls: sig === 'KILL' || sig === 'TERM' ? 'danger' : 'accent' }
    ]).then(function (ok) {
      if (!ok) { return; }
      return fetch(API + '?action=kill&pid=' + p.pid + '&start=' + p.start + '&sig=' + sig, {
        method: 'POST', credentials: 'same-origin', headers: { 'X-Confirm': '1' }
      }).then(function (r) { return r.json().catch(function () { return { ok: false, message: 'HTTP ' + r.status }; }); }, netErr)
        .then(function (d) {
          if (d.ok) { toast(T('ps_sent', sig, p.n), 'ok'); }
          else { toast(errText(d), d.code === 'gone' || d.code === 'zombie' ? 'info' : 'bad', 6000); }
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
    document.querySelectorAll('#ps-from [data-from]').forEach(function (b) {
      b.onclick = function () { S.origin = b.getAttribute('data-from'); render(); };
    });
    $('ps-kthreads').onchange = function () { S.kthreads = this.checked; render(); };
    $('ps-refresh').onclick = function () { load(); };
    $('ps-pause').onclick = function () {
      S.paused = !S.paused;
      this.textContent = T(S.paused ? 'ps_resume' : 'ps_pause');
      if (S.paused) { schedule(); } else { load(); }
    };
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !S.paused && !dlgResolve) { load(); } });
    window.OC_onLangChange = function () { userSig = null; render(); $('ps-pause').textContent = T(S.paused ? 'ps_resume' : 'ps_pause'); schedule(); };
    load();
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }
})();

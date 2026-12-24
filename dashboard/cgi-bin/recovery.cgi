#!/bin/sh
# OpenCCA Recovery CGI — standalone rescue tool
# Independent from api.cgi. If main site breaks, this still works.
# Access: http://<CCA_IP>:8080/cgi-bin/recovery.cgi
PATH=/usr/bin:/bin:/usr/sbin:/sbin:/mnt/ffs/bin:/mnt/ffs/mgmtu/bin
LC_ALL=C
export PATH LC_ALL
set -f

OPENCCA_DIR="/mnt/ffs/www/opencca"
INIT_SCRIPT="/mnt/ffs/etc/rc.d/S008_OpenCCA"
HTTPD_CONF="/mnt/ffs/etc/opencca-httpd.conf"

reply() {
    printf 'Status: %s\r\nContent-Type: application/json\r\nCache-Control: no-store\r\n\r\n' "$1"
    printf '{"ok":%s,"message":"%s"}\n' "$2" "$3"
    exit 0
}

# --- GET: serve self-contained HTML page ---
if [ "$REQUEST_METHOD" = "GET" ]; then

    # Check action in query string
    QS_ACTION=$(printf '%s' "${QUERY_STRING:-}" | sed -n 's/.*action=\([a-z_]*\).*/\1/p')

    if [ "$QS_ACTION" = "status" ]; then
        printf 'Content-Type: application/json\r\nCache-Control: no-store\r\n\r\n'
        INIT_OK="false"; [ -f "$INIT_SCRIPT" ] && INIT_OK="true"
        HTTPD_OK="false"; [ -f "$HTTPD_CONF" ] && HTTPD_OK="true"
        API_OK="false"; [ -f "$OPENCCA_DIR/cgi-bin/api.cgi" ] && API_OK="true"
        INDEX_OK="false"; [ -f "$OPENCCA_DIR/index.html" ] && INDEX_OK="true"
        CSS_OK="false"; [ -f "$OPENCCA_DIR/style.css" ] && CSS_OK="true"
        JS_OK="false"; [ -f "$OPENCCA_DIR/app.js" ] && JS_OK="true"
        SSH_RUN="false"; pidof dropbear >/dev/null 2>&1 && SSH_RUN="true"
        OTA_BLOCKED="true"; [ "$(sed -n 's/^MODE=//p' /mnt/ffs/etc/opencca-ota.conf 2>/dev/null | head -n 1)" = "allow" ] && OTA_BLOCKED="false"
        OTA_CAPTURE="false"; grep -q "OPENCCA_SWUD" /mnt/ffs/etc/rc.swud 2>/dev/null && OTA_CAPTURE="true"
        HTTPD_RUN="false"; pidof httpd >/dev/null 2>&1 && HTTPD_RUN="true"
        printf '{"init":%s,"httpd_conf":%s,"api":%s,"index":%s,"css":%s,"js":%s,"ssh":%s,"ota_capture":%s,"ota_blocked":%s,"httpd":%s}\n' \
            "$INIT_OK" "$HTTPD_OK" "$API_OK" "$INDEX_OK" "$CSS_OK" "$JS_OK" "$SSH_RUN" "$OTA_CAPTURE" "$OTA_BLOCKED" "$HTTPD_RUN"
        exit 0
    fi

    # Serve the recovery HTML page (fully self-contained)
    printf 'Content-Type: text/html; charset=utf-8\r\n\r\n'
    cat << 'ENDHTML'
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>OpenCCA Recovery</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,system-ui,sans-serif;background:#070b14;color:#e9edf7;padding:16px;max-width:600px;margin:0 auto}
h1{font-size:1.3rem;margin-bottom:4px;display:flex;align-items:center;gap:8px}
h1 svg{width:24px;height:24px;color:#ff5252}
.sub{color:#8b95ae;font-size:.85rem;margin-bottom:20px}
.card{background:#0f1424;border:1px solid rgba(255,255,255,.07);border-radius:12px;padding:16px;margin-bottom:12px}
.card h2{font-size:1rem;margin-bottom:12px;color:#ffb300}
.row{display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.05)}
.row:last-child{border:none}
.k{color:#8b95ae;font-size:.85rem}
.v{font-size:.85rem;font-family:monospace}
.ok{color:#00e676}.bad{color:#ff5252}.warn{color:#ffab40}
.btn{display:inline-block;padding:10px 20px;border:none;border-radius:8px;font-size:.9rem;cursor:pointer;font-weight:600;width:100%;margin-top:8px;transition:opacity .2s}
.btn:active{opacity:.7}
.btn-green{background:#00e676;color:#070b14}
.btn-blue{background:#448aff;color:#fff}
.btn-red{background:#ff5252;color:#fff}
.btn-dim{background:#1d2542;color:#8b95ae}
.btn:disabled{opacity:.4;cursor:default}
.warn-box{background:rgba(255,82,82,.1);border:1px solid rgba(255,82,82,.25);border-radius:8px;padding:10px 12px;color:#ff5252;font-size:.82rem;margin:8px 0;line-height:1.4}
.upload-zone{border:2px dashed rgba(255,255,255,.13);border-radius:8px;padding:20px;text-align:center;color:#8b95ae;cursor:pointer;font-size:.85rem;margin:8px 0;transition:border-color .2s}
.upload-zone:hover,.upload-zone.over{border-color:#00e676;color:#00e676}
.upload-name{font-size:.82rem;color:#e9edf7;font-family:monospace;margin:8px 0}
.progress{height:4px;background:#1d2542;border-radius:2px;overflow:hidden;margin:8px 0}
.progress i{display:block;height:100%;width:0;background:#00e676;transition:width .3s}
.toast{position:fixed;bottom:80px;left:50%;transform:translateX(-50%);padding:10px 20px;border-radius:8px;font-size:.85rem;opacity:0;transition:opacity .3s;pointer-events:none;z-index:99}
.toast.show{opacity:1}.toast.ok{background:#00e676;color:#070b14}.toast.error{background:#ff5252;color:#fff}.toast.info{background:#448aff;color:#fff}
#log{background:#0a0e18;border:1px solid rgba(255,255,255,.07);border-radius:8px;padding:12px;font-family:monospace;font-size:.78rem;color:#8b95ae;max-height:200px;overflow-y:auto;margin:8px 0;white-space:pre-wrap;display:none}
</style>
</head>
<body>
<h1>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>
  OpenCCA Recovery
</h1>
<p class="sub">Standalone rescue tool. Works even if the main site is broken.</p>

<div class="card">
  <h2>System Status</h2>
  <div id="status">Loading...</div>
</div>

<div class="card">
  <h2>Restore Base System</h2>
  <p class="k" style="margin-bottom:6px">Repairs the OpenCCA system parts without touching your data or web files. It:</p>
  <ul class="k" style="margin:0 0 10px 18px;line-height:1.6">
    <li>recreates the OpenCCA boot script (starts the dashboard httpd on port 8080);</li>
    <li>rewrites the OpenCCA httpd config;</li>
    <li>starts SSH now and enables it on every boot (root via terminal);</li>
    <li>re-arms the Tigo OTA block, so a Tigo update can't overwrite OpenCCA.</li>
  </ul>
  <p class="k" style="margin-bottom:8px">Use it if the dashboard, SSH or the OTA block stopped working (e.g. after the nightly integrity check). It does NOT reinstall OpenCCA and does NOT change the web files.</p>
  <button class="btn btn-green" onclick="doAction('restore_base')">Restore base system</button>
</div>

<div class="card">
  <h2>Firmware Update</h2>
  <p class="k" style="margin-bottom:8px">Checks GitHub for the latest signed OpenCCA release. Flashing happens in the guided update portal (makes a backup, then installs and reboots).</p>
  <div id="fwInfo"></div>
  <button class="btn btn-blue" id="fwCheckBtn" onclick="checkFirmware()">Check latest version</button>
  <a class="btn btn-green" id="fwOpenBtn" hidden>Open update portal</a>
</div>

<pre id="log"></pre>
<div class="toast" id="toast"></div>

<script>
var API = location.pathname;
var UPDATE_API = location.pathname.replace(/recovery\.cgi$/, 'update.cgi');
var UPDATE_PAGE = location.pathname.replace(/cgi-bin\/recovery\.cgi$/, 'update.html');

function $(id) { return document.getElementById(id); }

function esc(s) { return String(s == null ? '' : s).replace(/[&<>]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c]; }); }

function toast(msg, cls) {
  var t = $('toast');
  t.textContent = msg; t.className = 'toast show ' + (cls||'');
  setTimeout(function(){ t.className = 'toast'; }, 3000);
}

function log(msg) {
  var el = $('log');
  el.style.display = 'block';
  el.textContent += msg + '\n';
  el.scrollTop = el.scrollHeight;
}

function loadStatus() {
  fetch(API + '?action=status').then(function(r){ return r.json(); }).then(function(d) {
    var rows = [
      ['Init script (S008)', d.init],
      ['httpd config', d.httpd_conf],
      ['api.cgi', d.api],
      ['index.html', d['index']],
      ['style.css', d.css],
      ['app.js', d.js],
      ['SSH running', d.ssh],
      ['OpenCCA update guard', d.ota_capture, 'capture'],
      ['Vendor OTA blocked', d.ota_blocked, 'optional'],
      ['httpd running', d.httpd]
    ];
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var on = rows[i][1], mode = rows[i][2], cls, txt;
      if (mode === 'capture') { cls = on ? 'ok' : 'bad'; txt = on ? 'Active' : 'INACTIVE'; }
      else if (mode === 'optional') { cls = on ? 'ok' : 'k'; txt = on ? 'On' : 'Off'; }
      else { cls = on ? 'ok' : 'bad'; txt = on ? 'OK' : 'MISSING'; }
      html += '<div class="row"><span class="k">' + rows[i][0] + '</span><span class="v ' + cls + '">' + txt + '</span></div>';
    }
    $('status').innerHTML = html;
  }).catch(function() {
    $('status').innerHTML = '<span class="bad">Cannot reach recovery API</span>';
  });
}

function doAction(action) {
  var msgs = {
    restore_base: 'Restore base system? This recreates init script, httpd config, SSH, OTA block.'
  };
  if (!confirm(msgs[action] || 'Proceed?')) return;
  toast('Working...', 'info');
  log('> ' + action);
  fetch(API, {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: 'action=' + action + '&confirm=YES'
  }).then(function(r){ return r.json(); }).then(function(d) {
    log(d.message || JSON.stringify(d));
    toast(d.message || 'Done', d.ok ? 'ok' : 'error');
    loadStatus();
  }).catch(function(e) {
    log('ERROR: ' + e);
    toast('Request failed', 'error');
  });
}

// Firmware update: check the latest signed release, then hand off to the portal.
function checkFirmware() {
  var info = $('fwInfo'), btn = $('fwCheckBtn'), open = $('fwOpenBtn');
  btn.disabled = true;
  info.innerHTML = '<p class="k">Checking GitHub...</p>';
  open.hidden = true;
  fetch(UPDATE_API + '?view=check', { cache: 'no-store' }).then(function(r){
    if (r.status === 501) throw new Error('This firmware has no update portal (needs OpenCCA 4.0.8-ct-1 or newer).');
    return r.json();
  }).then(function(d) {
    btn.disabled = false;
    if (!d || !d.ok) throw new Error((d && d.message) || 'Check failed.');
    var rel = null, i;
    for (i = 0; d.releases && i < d.releases.length; i++) {
      if (d.releases[i].installable) { rel = d.releases[i]; break; }
    }
    if (!rel) rel = (d.releases && d.releases[0]) || null;
    var html = '<div class="row"><span class="k">Installed</span><span class="v">' + esc(d.current || '?') + '</span></div>';
    if (rel) {
      html += '<div class="row"><span class="k">Latest</span><span class="v ' + (rel.newer ? 'warn' : 'ok') + '">' + esc(rel.tag || rel.build || '?') + '</span></div>';
    } else {
      html += '<div class="row"><span class="k">Latest</span><span class="v k">none found</span></div>';
    }
    info.innerHTML = html;
    if (rel && rel.newer && rel.installable) {
      open.textContent = 'Flash ' + (rel.tag || rel.build);
      open.href = UPDATE_PAGE; open.hidden = false;
      toast('Update available: ' + (rel.tag || rel.build), 'info');
    } else {
      toast('Already up to date', 'ok');
    }
  }).catch(function(e) {
    btn.disabled = false;
    info.innerHTML = '<p class="bad">' + esc(e.message || 'Check failed.') + '</p>';
    toast('Check failed', 'error');
  });
}

loadStatus();
</script>
</body>
</html>
ENDHTML
    exit 0
fi

# --- POST actions ---
[ "$REQUEST_METHOD" = "POST" ] || reply '405 Method Not Allowed' false 'GET or POST only.'
# Same-origin guard (CSRF). Old BusyBox httpd (<=1.21) drops Origin and
# Sec-Fetch-Site but forwards Host and Referer; newer versions forward all.
# Trust the first signal present; refuse when none can be verified.
if [ -n "${HTTP_ORIGIN:-}" ]; then
    case "$HTTP_ORIGIN" in "http://$HTTP_HOST"|"https://$HTTP_HOST") ;; *) reply '403 Forbidden' false 'Cross-site request refused.' ;; esac
elif [ -n "${HTTP_SEC_FETCH_SITE:-}" ]; then
    case "$HTTP_SEC_FETCH_SITE" in same-origin|none) ;; *) reply '403 Forbidden' false 'Cross-site request refused.' ;; esac
else
    case "${HTTP_REFERER:-}" in "http://$HTTP_HOST"|"https://$HTTP_HOST"|"http://$HTTP_HOST/"*|"https://$HTTP_HOST/"*) ;; *) reply '403 Forbidden' false 'Cross-site request refused.' ;; esac
fi

# Handle url-encoded POST
case "$CONTENT_TYPE" in application/x-www-form-urlencoded*) ;; *) reply '415 Unsupported' false 'Bad content type.' ;; esac
case "$CONTENT_LENGTH" in ''|*[!0-9]*) reply '400 Bad Request' false 'No length.' ;; esac
[ "$CONTENT_LENGTH" -gt 0 ] && [ "$CONTENT_LENGTH" -le 2048 ] || reply '413 Payload Too Large' false 'Too large.'

body=$(dd bs=1 count="$CONTENT_LENGTH" 2>/dev/null)
action= confirmation=
IFS='&'
for pair in $body; do
    key=${pair%%=*}
    value=${pair#*=}
    case "$key" in
        action) action=$value ;;
        confirm) confirmation=$value ;;
    esac
done
unset IFS

[ "$confirmation" = YES ] || reply '400 Bad Request' false 'Missing confirmation.'

case "$action" in

restore_base)
    mount -o remount,rw /mnt/ffs 2>/dev/null

    # Init script
    cat > "$INIT_SCRIPT" << 'INITEOF'
#!/bin/sh
# OpenCCA — start/stop dedicated httpd on port 8080
CONF="/mnt/ffs/etc/opencca-httpd.conf"
ROOT="/mnt/ffs/www/opencca"
PID="/var/run/opencca-httpd.pid"
case "$1" in
start)
    [ -f "$CONF" ] || { echo "A:*" > "$CONF"; }
    start-stop-daemon -S -b -m -p "$PID" -x /usr/sbin/httpd -- -f -h "$ROOT" -c "$CONF" -p 8080
    ;;
stop)
    start-stop-daemon -K -p "$PID" 2>/dev/null
    rm -f "$PID"
    ;;
restart)
    $0 stop; sleep 1; $0 start
    ;;
esac
INITEOF
    chmod 755 "$INIT_SCRIPT"

    # httpd conf
    printf 'A:*\n' > "$HTTPD_CONF"

    # Ensure web directory exists
    mkdir -p "$OPENCCA_DIR/cgi-bin"
    chmod 755 "$OPENCCA_DIR/cgi-bin/"*.cgi 2>/dev/null

    # SSH (via Tigo's rc.ssh: host keys on /mnt/id, persistent; -R fails on ro rootfs)
    pidof dropbear >/dev/null 2>&1 || /etc/rc.ssh >/dev/null 2>&1
    sed -i 's/START_SSH=n/START_SSH=y/' /mnt/ffs/etc/system.conf 2>/dev/null
    grep -q 'START_SSH=y' /mnt/ffs/etc/system.conf 2>/dev/null || echo 'START_SSH=y' >> /mnt/ffs/etc/system.conf

    # OTA block: set the dispatcher to block mode (vendor OTA will not install)
    printf 'MODE=block\n' > /mnt/ffs/etc/opencca-ota.conf 2>/dev/null
    sync
    # Restart httpd in background after response is sent
    ( sleep 2; "$INIT_SCRIPT" restart ) >/dev/null 2>&1 &
    reply '200 OK' true 'Base system restored: init script, httpd config, SSH enabled, OTA blocked. httpd restarting in 2s.'
    ;;

*)
    reply '400 Bad Request' false 'Unknown action. Use: restore_base.'
    ;;
esac

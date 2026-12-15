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
  <p class="k" style="margin-bottom:8px">Recreates init script, httpd config, enables SSH, blocks OTA. Does NOT touch web files.</p>
  <button class="btn btn-green" onclick="doAction('restore_base')">Restore base system</button>
</div>

<div class="card">
  <h2>Upload Update</h2>
  <p class="k" style="margin-bottom:8px">Upload a .tar.gz to replace web files.</p>
  <div class="upload-zone" id="dropZone" onclick="document.getElementById('fileIn').click()">
    Drop .tar.gz here or click to select
  </div>
  <input type="file" id="fileIn" accept=".tar.gz,.tgz" hidden>
  <div class="upload-name" id="fileName" hidden></div>
  <div class="progress" id="prog" hidden><i id="progBar"></i></div>
  <button class="btn btn-green" id="uploadBtn" onclick="doUpload()" hidden>Apply update</button>
</div>

<pre id="log"></pre>
<div class="toast" id="toast"></div>

<script>
var API = location.pathname;
var uploadFile = null;

function $(id) { return document.getElementById(id); }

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

// Upload
var zone = $('dropZone');
zone.addEventListener('dragover', function(e){ e.preventDefault(); zone.classList.add('over'); });
zone.addEventListener('dragleave', function(){ zone.classList.remove('over'); });
zone.addEventListener('drop', function(e){
  e.preventDefault(); zone.classList.remove('over');
  if (e.dataTransfer.files.length) pickFile(e.dataTransfer.files[0]);
});
$('fileIn').addEventListener('change', function(){
  if (this.files.length) pickFile(this.files[0]);
});

function pickFile(f) {
  if (!/\.(tar\.gz|tgz)$/i.test(f.name)) { toast('Must be .tar.gz', 'error'); return; }
  if (f.size > 1048576) { toast('Max 1 MB', 'error'); return; }
  uploadFile = f;
  $('fileName').textContent = f.name + ' (' + (f.size/1024).toFixed(1) + ' KB)';
  $('fileName').hidden = false;
  $('uploadBtn').hidden = false;
}

function doUpload() {
  if (!uploadFile || !confirm('Apply update from ' + uploadFile.name + '?')) return;
  var prog = $('prog'), bar = $('progBar');
  prog.hidden = false;
  var xhr = new XMLHttpRequest();
  xhr.open('POST', API + '?action=update', true);
  xhr.setRequestHeader('Content-Type', 'application/octet-stream');
  xhr.upload.onprogress = function(e) { if (e.lengthComputable) bar.style.width = (e.loaded/e.total*100)+'%'; };
  xhr.onload = function() {
    bar.style.width = '100%';
    try {
      var d = JSON.parse(xhr.responseText);
      log(d.message || JSON.stringify(d));
      toast(d.message || 'Done', d.ok ? 'ok' : 'error');
    } catch(e) { toast('Failed', 'error'); }
    uploadFile = null; $('uploadBtn').hidden = true; $('fileName').hidden = true;
    setTimeout(function(){ prog.hidden = true; }, 2000);
    loadStatus();
  };
  xhr.onerror = function() { toast('Upload failed', 'error'); };
  xhr.send(uploadFile);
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
# Refuse cross-site POSTs (CSRF): browsers send Origin / Sec-Fetch-Site.
CROSS=
case "${HTTP_SEC_FETCH_SITE:-same-origin}" in same-origin|none) ;; *) CROSS=1 ;; esac
case "${HTTP_ORIGIN:-}" in ''|"http://$HTTP_HOST"|"https://$HTTP_HOST") ;; *) CROSS=1 ;; esac
[ -z "$CROSS" ] || reply '403 Forbidden' false 'Richiesta da un altro sito rifiutata.'

# Handle binary upload (tar.gz)
POST_ACTION=$(printf '%s' "${QUERY_STRING:-}" | sed -n 's/.*action=\([a-z_]*\).*/\1/p')

if [ "$POST_ACTION" = "update" ]; then
    case "$CONTENT_LENGTH" in ''|*[!0-9]*) reply '400 Bad Request' false 'No data.' ;; esac
    [ "$CONTENT_LENGTH" -gt 0 ] && [ "$CONTENT_LENGTH" -le 1048576 ] || reply '413 Payload Too Large' false 'Max 1 MB.'
    TMPTAR="/tmp/opencca-recovery-update.$$.tar.gz"
    cat > "$TMPTAR"
    FCOUNT=$(tar tzf "$TMPTAR" 2>/dev/null | grep -c '[^/]$')
    if [ "$FCOUNT" -eq 0 ]; then
        rm -f "$TMPTAR"
        reply '400 Bad Request' false 'Invalid or empty tar.gz.'
    fi
    mount -o remount,rw /mnt/ffs 2>/dev/null
    tar xzf "$TMPTAR" -C "$OPENCCA_DIR/" 2>/dev/null
    RC=$?
    rm -f "$TMPTAR"
    [ $RC -ne 0 ] && reply '500 Internal Server Error' false 'Extraction failed.'
    chmod 755 "$OPENCCA_DIR/cgi-bin/"*.cgi 2>/dev/null
    sync
    reply '200 OK' true "Updated $FCOUNT files."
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

    # SSH
    pidof dropbear >/dev/null 2>&1 || dropbear -R 2>/dev/null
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

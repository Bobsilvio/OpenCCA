#!/bin/sh
# Add-ons manager CGI — downloads optional packages to USB
PATH=/usr/bin:/bin:/usr/sbin:/sbin:/mnt/ffs/bin:/mnt/ffs/mgmtu/bin
LC_ALL=C; export PATH LC_ALL; umask 077; set -f

USB=/mnt/usb
ADDONS_DIR=$USB/addons
STATUS_DIR=/tmp/addon-status
mkdir -p "$STATUS_DIR"
TS_BIN=/mnt/usb/tailscale/tailscale

json_header() {
    printf 'Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n'
}

# Results of actions also go to the notification log (LOG_ACTION is set once a
# request has been accepted).
LOG_ACTION=
event() { [ -x /mnt/ffs/sbin/opencca_event.sh ] && /mnt/ffs/sbin/opencca_event.sh "$1" action "$2" >/dev/null 2>&1 </dev/null; }
json_ok()   { [ -z "$LOG_ACTION" ] || event ok "$1"; json_header; printf '{"ok":true,"message":"%s"}\n' "$1"; exit 0; }
json_fail() { [ -z "$LOG_ACTION" ] || event error "$2"; printf 'Status: %s\r\n' "$1"; json_header; printf '{"ok":false,"message":"%s"}\n' "$2"; exit 0; }

usb_mounted() { grep -q " $USB " /proc/mounts; }

usb_info() {
    # Mounts the stick if it is not mounted yet, and says why when it cannot.
    STATE=$(/mnt/ffs/sbin/opencca_usb.sh 2>/dev/null | tr -cd 'a-z')
    printf '"state":"%s",' "${STATE:-failed}"
    if usb_mounted; then
        TOTAL=$(df "$USB" 2>/dev/null | awk 'NR==2{print $2}')
        AVAIL=$(df "$USB" 2>/dev/null | awk 'NR==2{print $4}')
        printf '"mounted":true,"total_kb":%s,"avail_kb":%s' "${TOTAL:-0}" "${AVAIL:-0}"
    else
        printf '"mounted":false,"total_kb":0,"avail_kb":0'
    fi
}

addon_status() {
    # $1 = addon id
    DIR="$USB/$1"
    if [ -d "$DIR" ]; then
        VER=""
        if [ -x "$DIR/$1" ]; then
            VER=$("$DIR/$1" version 2>/dev/null | head -1)
        elif [ -x "$DIR/${1}d" ]; then
            VER=$("$DIR/${1}d" --version 2>/dev/null | head -1)
        fi
        BYTES=$(du -sk "$DIR" 2>/dev/null | cut -f1)
        printf '"installed":true,"version":"%s","size_kb":%s' "$VER" "${BYTES:-0}"
    else
        printf '"installed":false,"version":"","size_kb":0'
    fi
}

addon_autostart() {
    # $1 = boot script name (e.g. S084_Tailscale)
    if [ -x "/mnt/ffs/etc/rc.d/$1" ]; then
        printf '"autostart":true'
    else
        printf '"autostart":false'
    fi
}

addon_running() {
    # $1 = daemon name
    PID=$(pidof "$1" 2>/dev/null)
    if [ -n "$PID" ]; then
        printf '"running":true,"pid":%s' "$PID"
    else
        printf '"running":false,"pid":0'
    fi
}

ftp_running() {
    PIDF=/tmp/ftp-tcpsvd.pid
    if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF" 2>/dev/null)" 2>/dev/null; then
        printf '"running":true,"pid":%s' "$(cat "$PIDF")"
    else
        printf '"running":false,"pid":0'
    fi
}

ftp_status() {
    json_header
    RUN=false; PID=0
    PIDF=/tmp/ftp-tcpsvd.pid
    if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF" 2>/dev/null)" 2>/dev/null; then
        RUN=true; PID=$(cat "$PIDF")
    fi
    AUTO=false
    [ -x /mnt/ffs/etc/rc.d/S085_FTP ] && AUTO=true
    printf '{"ok":true,"running":%s,"pid":%s,"autostart":%s}\n' "$RUN" "$PID" "$AUTO"
}

urldec() {
    # percent-decode; client must encodeURIComponent each value (no stray backslashes)
    d=$(printf '%s' "$1" | sed 's/+/ /g; s/%/\\x/g')
    printf '%b' "$d"
}

mqtt_status() {
    json_header
    CONF=/mnt/ffs/etc/opencca-mqtt.conf
    PIDF=/tmp/opencca-mqtt.pid
    RUN=false; PID=0
    if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF" 2>/dev/null)" 2>/dev/null; then RUN=true; PID=$(cat "$PIDF"); fi
    AUTO=false
    [ -x /mnt/ffs/etc/rc.d/S086_MQTT ] && AUTO=true
    gc()  { sed -n "s/^$1=//p" "$CONF" 2>/dev/null | head -1; }
    esc() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
    BR=$(gc MQTT_BROKER); PT=$(gc MQTT_PORT); US=$(gc MQTT_USER)
    PX=$(gc MQTT_PREFIX); IN=$(gc MQTT_INTERVAL); MD=$(gc MQTT_MODE)
    HASPW=false; [ -n "$(gc MQTT_PASS)" ] && HASPW=true
    printf '{"ok":true,"running":%s,"pid":%s,"autostart":%s,"config":{"broker":"%s","port":"%s","user":"%s","prefix":"%s","interval":"%s","mode":"%s","has_pass":%s}}\n' \
        "$RUN" "$PID" "$AUTO" "$(esc "$BR")" "${PT:-1883}" "$(esc "$US")" "$(esc "${PX:-opencca}")" "${IN:-30}" "${MD:-agg}" "$HASPW"
}

save_mqtt_config() {
    CONF=/mnt/ffs/etc/opencca-mqtt.conf
    getf()  { printf '%s' "$BODY" | tr '&' '\n' | sed -n "s/^$1=//p" | head -1; }
    clean() { printf '%s' "$1" | tr -d '\r\n'; }
    BR=$(clean "$(urldec "$(getf broker)")")
    PT=$(getf port | tr -cd '0-9'); [ -n "$PT" ] || PT=1883
    US=$(clean "$(urldec "$(getf user)")")
    PW=$(clean "$(urldec "$(getf pass)")")
    PX=$(clean "$(urldec "$(getf prefix)")"); [ -n "$PX" ] || PX=opencca
    IN=$(getf interval | tr -cd '0-9'); [ -n "$IN" ] || IN=30
    MD=$(getf mode | tr -cd 'a-z'); case "$MD" in agg|full) ;; *) MD=agg ;; esac
    [ -n "$BR" ] || json_fail "400 Bad Request" "Broker mancante."
    # Keep the stored password when the field is left empty.
    if [ -z "$PW" ] && [ -f "$CONF" ]; then PW=$(sed -n 's/^MQTT_PASS=//p' "$CONF" | head -1); fi
    umask 077
    { printf 'MQTT_BROKER=%s\n' "$BR"
      printf 'MQTT_PORT=%s\n' "$PT"
      printf 'MQTT_USER=%s\n' "$US"
      printf 'MQTT_PASS=%s\n' "$PW"
      printf 'MQTT_PREFIX=%s\n' "$PX"
      printf 'MQTT_INTERVAL=%s\n' "$IN"
      printf 'MQTT_MODE=%s\n' "$MD"
    } > "$CONF.tmp" && mv "$CONF.tmp" "$CONF"
    chmod 600 "$CONF" 2>/dev/null
    # Apply immediately if the publisher is running.
    PIDF=/tmp/opencca-mqtt.pid
    if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF" 2>/dev/null)" 2>/dev/null; then
        S=/mnt/ffs/etc/rc.d/S086_MQTT; [ -f "$S" ] || S=/mnt/ffs/etc/rc.d/disabled/S086_MQTT
        sh "$S" stop >/dev/null 2>&1; sleep 1; sh "$S" >/dev/null 2>&1
    fi
    json_ok "Configurazione MQTT salvata."
}

download_progress() {
    # $1 = addon id
    F="$STATUS_DIR/$1"
    if [ -f "$F.pid" ]; then
        PID=$(cat "$F.pid")
        if kill -0 "$PID" 2>/dev/null; then
            MSG=$(tail -1 "$F.log" 2>/dev/null)
            printf '"downloading":true,"progress":"%s"' "$MSG"
            return
        fi
        # finished
        rm -f "$F.pid"
        if [ -f "$F.ok" ]; then
            printf '"downloading":false,"progress":"done"'
            rm -f "$F.ok" "$F.log"
            return
        fi
        ERR=$(cat "$F.log" 2>/dev/null | tail -1)
        printf '"downloading":false,"progress":"error: %s"' "$ERR"
        rm -f "$F.log"
        return
    fi
    printf '"downloading":false,"progress":""'
}

ts_status() {
    json_header
    if [ ! -x "$TS_BIN" ]; then
        printf '{"ok":true,"installed":false,"daemon":false,"backend":"","ip":"","auth_url":""}\n'
        exit 0
    fi
    if ! pidof tailscaled >/dev/null 2>&1; then
        printf '{"ok":true,"installed":true,"daemon":false,"backend":"","ip":"","auth_url":""}\n'
        exit 0
    fi
    J=$("$TS_BIN" status --json 2>/dev/null)
    BE=$(printf '%s' "$J" | tr ',{}' '\n\n\n' | grep '"BackendState"' | head -1 | sed 's/.*"BackendState"[^"]*"\([^"]*\)".*/\1/')
    AURL=$(printf '%s' "$J" | tr ',{}' '\n\n\n' | grep '"AuthURL"' | head -1 | sed 's/.*"AuthURL"[^"]*"\([^"]*\)".*/\1/')
    IP=$(printf '%s' "$J" | grep -o '100\.[0-9][0-9.]*' | head -1)
    printf '{"ok":true,"installed":true,"daemon":true,"backend":"%s","ip":"%s","auth_url":"%s"}\n' "$BE" "$IP" "$AURL"
}

list_addons() {
    json_header
    printf '{"ok":true,"usb":{%s},"addons":[\n' "$(usb_info)"

    # Tailscale
    printf '{"id":"tailscale","name":"Tailscale","description":"VPN mesh per accesso remoto sicuro",'
    printf '"url":"https://github.com/Bobsilvio/OpenCCA/releases",'
    printf '%s,' "$(addon_status tailscale)"
    printf '%s,' "$(addon_running tailscaled)"
    printf '%s,' "$(addon_autostart S084_Tailscale)"
    printf '"boot_script":"S084_Tailscale",'
    printf '%s' "$(download_progress tailscale)"
    printf '}'

    printf '\n]}\n'
}

do_download() {
    # $1 = addon id; runs in background
    case "$1" in
        tailscale)
            REPO="Bobsilvio/OpenCCA"
            F="$STATUS_DIR/$1"
            echo "Checking GitHub release..." > "$F.log"
            # Find tailscale_*_arm.tgz asset in the latest addons release
            API="https://api.github.com/repos/$REPO/releases"
            RELEASES=$(wget -q -O - "$API" 2>>"$F.log")
            if [ -z "$RELEASES" ]; then
                echo "Cannot reach GitHub API" >> "$F.log"
                exit 1
            fi
            # Parse: find first release with tag starting "addons-", extract asset URL for tailscale ARM
            URL=$(printf '%s' "$RELEASES" | awk -F'"' '
                /\"tag_name\"/{tag=$4}
                /browser_download_url.*tailscale_.*_arm\.tgz/{if(tag~/^addons-/){print $4;exit}}
            ')
            if [ -z "$URL" ]; then
                echo "No tailscale ARM asset found in releases" >> "$F.log"
                exit 1
            fi
            TGZ=$(basename "$URL")
            VER=$(echo "$TGZ" | sed 's/tailscale_\(.*\)_arm\.tgz/\1/')
            echo "Downloading tailscale $VER from $REPO..." >> "$F.log"
            TMPD=$(mktemp -d /tmp/addon-dl-XXXXXX)
            wget -q -O "$TMPD/$TGZ" "$URL" 2>>"$F.log"
            if [ $? -ne 0 ]; then
                echo "Download failed" >> "$F.log"
                rm -rf "$TMPD"
                exit 1
            fi
            echo "Extracting..." >> "$F.log"
            cd "$TMPD"
            tar xzf "$TGZ" 2>>"$F.log"
            if [ $? -ne 0 ]; then
                echo "Extraction failed" >> "$F.log"
                rm -rf "$TMPD"
                exit 1
            fi
            DIR=$(ls -d tailscale_*_arm 2>/dev/null | head -1)
            if [ -z "$DIR" ] || [ ! -f "$DIR/tailscale" ]; then
                echo "Archive structure unexpected" >> "$F.log"
                rm -rf "$TMPD"
                exit 1
            fi
            # Stop running tailscaled before replacing
            OLDPID=$(pidof tailscaled)
            if [ -n "$OLDPID" ]; then
                echo "Stopping tailscaled..." >> "$F.log"
                kill "$OLDPID" 2>/dev/null
                sleep 2
            fi
            # Install
            mkdir -p "$USB/tailscale"
            cp "$DIR/tailscale" "$DIR/tailscaled" "$USB/tailscale/"
            chmod 755 "$USB/tailscale/tailscale" "$USB/tailscale/tailscaled"
            rm -rf "$TMPD"
            # Restart if it was running
            if [ -n "$OLDPID" ] && [ -x /mnt/ffs/etc/rc.d/S084_Tailscale ]; then
                echo "Restarting tailscaled..." >> "$F.log"
                /mnt/ffs/etc/rc.d/S084_Tailscale
            fi
            NEWVER=$("$USB/tailscale/tailscale" version 2>/dev/null | head -1)
            echo "Installed tailscale $NEWVER" >> "$F.log"
            touch "$F.ok"
            ;;
        *)
            echo "Unknown addon: $1" > "$STATUS_DIR/$1.log"
            exit 1
            ;;
    esac
}

start_download() {
    ID="$1"
    F="$STATUS_DIR/$ID"
    # Already running?
    if [ -f "$F.pid" ]; then
        PID=$(cat "$F.pid")
        if kill -0 "$PID" 2>/dev/null; then
            json_fail "409 Conflict" "Download già in corso."
        fi
    fi
    if ! usb_mounted; then
        json_fail "400 Bad Request" "USB non montata."
    fi
    AVAIL=$(df "$USB" | awk 'NR==2{print $4}')
    if [ "$AVAIL" -lt 102400 ] 2>/dev/null; then
        json_fail "400 Bad Request" "Spazio insufficiente su USB (meno di 100 MB liberi)."
    fi
    # Launch in background
    ( if (do_download "$ID"); then L=ok; else L=error; fi
      event "$L" "$(tail -n 1 "$F.log" 2>/dev/null)" ) &
    echo $! > "$F.pid"
    json_ok "Download avviato."
}

do_service() {
    ID="$1"; ACTION="$2"
    case "$ID" in
        tailscale)
            case "$ACTION" in
                login)
                    [ -x "$TS_BIN" ] || json_fail "404 Not Found" "Tailscale non installato."
                    pidof tailscaled >/dev/null 2>&1 || json_fail "400 Bad Request" "Avvia prima il servizio Tailscale."
                    LOG=$STATUS_DIR/tailscale-login.log
                    : > "$LOG"
                    ( "$TS_BIN" up --timeout=300s --accept-dns=false >>"$LOG" 2>&1 ) &
                    echo $! > "$STATUS_DIR/tailscale-login.pid"
                    i=0; URL=""
                    while [ $i -lt 20 ]; do
                        URL=$(grep -oE 'https://[A-Za-z0-9./?_=-]+' "$LOG" 2>/dev/null | head -1)
                        [ -n "$URL" ] && break
                        sleep 1; i=$((i+1))
                    done
                    if [ -n "$URL" ]; then
                        json_header; printf '{"ok":true,"auth_url":"%s"}\n' "$URL"; exit 0
                    fi
                    grep -qiE 'already|success' "$LOG" 2>/dev/null && json_ok "Login gia attivo."
                    json_ok "Login avviato; aggiorna lo stato."
                    ;;
                logout)
                    [ -x "$TS_BIN" ] || json_fail "404 Not Found" "Tailscale non installato."
                    "$TS_BIN" logout >/dev/null 2>&1
                    json_ok "Disconnesso da Tailscale."
                    ;;
                start|stop|restart)
                    SCRIPT=/mnt/ffs/etc/rc.d/S084_Tailscale
                    [ -f "$SCRIPT" ] || SCRIPT=/mnt/ffs/etc/rc.d/disabled/S084_Tailscale
                    [ -f "$SCRIPT" ] || json_fail "404 Not Found" "Script di avvio non trovato."
                    SCRIPT="sh $SCRIPT"
                    case "$ACTION" in
                        start)   $SCRIPT; json_ok "Tailscale avviato." ;;
                        stop)    $SCRIPT stop; json_ok "Tailscale fermato." ;;
                        restart) $SCRIPT stop; sleep 1; $SCRIPT; json_ok "Tailscale riavviato." ;;
                    esac
                    ;;
            esac
            ;;
        ftp)
            SCRIPT=/mnt/ffs/etc/rc.d/S085_FTP
            [ -f "$SCRIPT" ] || SCRIPT=/mnt/ffs/etc/rc.d/disabled/S085_FTP
            [ -f "$SCRIPT" ] || json_fail "404 Not Found" "Script di avvio non trovato."
            SCRIPT="sh $SCRIPT"
            case "$ACTION" in
                start)   $SCRIPT; json_ok "FTP avviato." ;;
                stop)    $SCRIPT stop; json_ok "FTP fermato." ;;
                restart) $SCRIPT stop; sleep 1; $SCRIPT; json_ok "FTP riavviato." ;;
            esac
            ;;
        mqtt)
            SCRIPT=/mnt/ffs/etc/rc.d/S086_MQTT
            [ -f "$SCRIPT" ] || SCRIPT=/mnt/ffs/etc/rc.d/disabled/S086_MQTT
            [ -f "$SCRIPT" ] || json_fail "404 Not Found" "Script di avvio non trovato."
            SCRIPT="sh $SCRIPT"
            case "$ACTION" in
                start)   $SCRIPT; json_ok "MQTT avviato." ;;
                stop)    $SCRIPT stop; json_ok "MQTT fermato." ;;
                restart) $SCRIPT stop; sleep 1; $SCRIPT; json_ok "MQTT riavviato." ;;
            esac
            ;;
    esac
    json_fail "400 Bad Request" "Azione non valida."
}

do_remove() {
    ID="$1"
    if ! usb_mounted; then
        json_fail "400 Bad Request" "USB non montata."
    fi
    case "$ID" in
        tailscale)
            # Stop if running
            OLDPID=$(pidof tailscaled)
            if [ -n "$OLDPID" ]; then
                kill "$OLDPID" 2>/dev/null
                sleep 2
            fi
            DIR="$USB/tailscale"
            if [ -d "$DIR" ]; then
                rm -rf "$DIR"
                json_ok "Tailscale rimosso dalla USB."
            else
                json_fail "404 Not Found" "Tailscale non trovato su USB."
            fi
            ;;
        *)  json_fail "400 Bad Request" "Add-on sconosciuto." ;;
    esac
}

do_autostart() {
    ID="$1"; ENABLED="$2"
    case "$ID" in
        tailscale) SCRIPT="S084_Tailscale" ;;
        ftp)       SCRIPT="S085_FTP" ;;
        mqtt)      SCRIPT="S086_MQTT" ;;
        *) json_fail "400 Bad Request" "Add-on sconosciuto." ;;
    esac
    RCD="/mnt/ffs/etc/rc.d"
    mkdir -p "$RCD/disabled"
    if [ "$ENABLED" = "1" ]; then
        if [ -f "$RCD/disabled/$SCRIPT" ]; then
            mv "$RCD/disabled/$SCRIPT" "$RCD/$SCRIPT"
            chmod 755 "$RCD/$SCRIPT"
        fi
        json_ok "Autostart attivato."
    else
        if [ -f "$RCD/$SCRIPT" ]; then
            mv "$RCD/$SCRIPT" "$RCD/disabled/$SCRIPT"
        fi
        json_ok "Autostart disattivato."
    fi
}

# --- Routing ---

case "$REQUEST_METHOD" in
    GET)
        case "${QUERY_STRING:-}" in
            view=addons)        list_addons ;;
            view=tsstatus)      ts_status ;;
            view=ftpstatus)     ftp_status ;;
            view=mqttstatus)    mqtt_status ;;
            view=progress\&id=*)
                ID=${QUERY_STRING#view=progress\&id=}
                ID=$(printf '%s' "$ID" | tr -cd 'a-z0-9_-')
                json_header
                printf '{%s}\n' "$(download_progress "$ID")"
                ;;
            '')
                # Serve the HTML page
                printf 'Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nX-Frame-Options: DENY\r\nX-Content-Type-Options: nosniff\r\n\r\n'
                cat /mnt/ffs/recovery-www/addons.html
                ;;
            *)  json_fail '400 Bad Request' 'Vista non valida.' ;;
        esac
        ;;
    POST)
        # Same-origin guard (CSRF). Old BusyBox httpd (<=1.21) drops Origin and
        # Sec-Fetch-Site but forwards Host and Referer; newer versions forward
        # all. Trust the first signal present; refuse when none can be verified.
        if [ -n "${HTTP_ORIGIN:-}" ]; then
            case "$HTTP_ORIGIN" in "http://$HTTP_HOST"|"https://$HTTP_HOST") ;; *) json_fail '403 Forbidden' 'Cross-site request refused.' ;; esac
        elif [ -n "${HTTP_SEC_FETCH_SITE:-}" ]; then
            case "$HTTP_SEC_FETCH_SITE" in same-origin|none) ;; *) json_fail '403 Forbidden' 'Cross-site request refused.' ;; esac
        else
            case "${HTTP_REFERER:-}" in "http://$HTTP_HOST"|"https://$HTTP_HOST"|"http://$HTTP_HOST/"*|"https://$HTTP_HOST/"*) ;; *) json_fail '403 Forbidden' 'Cross-site request refused.' ;; esac
        fi
        # Read body
        BODY=""
        if [ "${CONTENT_LENGTH:-0}" -gt 0 ] 2>/dev/null && [ "${CONTENT_LENGTH:-0}" -lt 2048 ]; then
            BODY=$(head -c "$CONTENT_LENGTH")
        fi
        LOG_ACTION=1

        case "${QUERY_STRING:-}" in
            action=download\&id=*)
                ID=${QUERY_STRING#action=download\&id=}
                ID=$(printf '%s' "$ID" | tr -cd 'a-z0-9_-')
                start_download "$ID"
                ;;
            action=service\&id=*\&do=*)
                REST=${QUERY_STRING#action=service\&id=}
                ID=$(printf '%s' "${REST%%\&*}" | tr -cd 'a-z0-9_-')
                ACTION=$(printf '%s' "${REST#*\&do=}" | tr -cd 'a-z')
                do_service "$ID" "$ACTION"
                ;;
            action=remove\&id=*)
                ID=${QUERY_STRING#action=remove\&id=}
                ID=$(printf '%s' "$ID" | tr -cd 'a-z0-9_-')
                do_remove "$ID"
                ;;
            action=autostart\&id=*\&enabled=*)
                REST=${QUERY_STRING#action=autostart\&id=}
                ID=$(printf '%s' "${REST%%\&*}" | tr -cd 'a-z0-9_-')
                ENABLED=$(printf '%s' "${REST#*\&enabled=}" | tr -cd '01')
                do_autostart "$ID" "$ENABLED"
                ;;
            action=config\&id=mqtt)
                save_mqtt_config
                ;;
            *)  json_fail '400 Bad Request' 'Azione non valida.' ;;
        esac
        ;;
    *)  json_fail '405 Method Not Allowed' 'Metodo non supportato.' ;;
esac

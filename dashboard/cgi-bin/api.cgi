#!/bin/sh
# OpenCCA — unified CGI API
# Diagnostics, solar panel data, and device management actions.
# Runs on CCA at /mnt/ffs/www/cgi-bin/opencca/api.cgi
PATH=/usr/bin:/bin:/usr/sbin:/sbin:/mnt/ffs/bin:/mnt/ffs/mgmtu/bin
LC_ALL=C
export PATH LC_ALL
umask 077
set -f

# Default credentials: the hashes of the public default password ($olar), shared with
# the recovery page on port 8088. Password changes go through the same helper as that
# page, so /etc and /mnt/ffs stay in step and a backup of the old files is kept.
RECOVERY_DEFAULTS=/mnt/ffs/mgmtu/res/recovery-defaults.conf
RECOVERY_APPLY=/mnt/ffs/sbin/cca_recovery_apply.sh

# OpenCCA Test (opencca_test.sh) runs this script from RAM, on a CCA where OpenCCA
# is not installed: our own files are in its folder, and nothing can be changed.
OC_ETC=/mnt/ffs/etc
OC_DATA=/mnt/ffs/data/opencca
TEST=false
if [ -n "${OPENCCA_TEST:-}" ]; then
    OC_ETC=$OPENCCA_TEST/etc
    OC_DATA=$OPENCCA_TEST/data
    TEST=true
fi

# History index. The per-minute files in daqs_avg can add up to 10 MB: reading them
# all for every page took minutes on the older CCAs, and the browser gave up and
# asked again. Now one background job reads only what was added since the last time
# and keeps the totals in RAM; the pages never wait for it more than a few seconds.
#   idx        F,file,bytes read   D,day,sum of W,first time,last time   S,panel,last output
#   last_seen  "PANEL YYYY-MM-DD HH:MM"      daily  "YYYY-MM-DD WH"      done  finished once
HC=/tmp/opencca-hist
$TEST && HC=$OC_DATA/hist

file_age() { # seconds since $1 changed
    [ -e "$1" ] || { echo 999999; return; }
    echo $(( $(date +%s) - $(date -r "$1" +%s 2>/dev/null || echo 0) ))
}

# last_seen and daily from the index. With $1 = the day the last file read starts on
# (first run, still going back in time): only the days after it, which are complete,
# and the saved copy for the rest.
hist_publish() {
    LSEEN=$OC_DATA/last_seen.cache; DSAVED=$OC_DATA/daily_wh.cache
    { [ -n "$1" ] && [ -f "$LSEEN" ]; } || LSEEN=/dev/null
    { [ -n "$1" ] && [ -f "$DSAVED" ]; } || DSAVED=/dev/null
    awk -v I="$HC/idx" '
        FILENAME == I { split($0, a, ","); if (a[1] == "S" && a[3] > s[a[2]]) s[a[2]] = a[3]; next }
        NF == 3 { if ($2 " " $3 > s[$1]) s[$1] = $2 " " $3 }
        END { for (l in s) print l " " s[l] }' "$LSEEN" "$HC/idx" > "$HC/last_seen.new" && mv "$HC/last_seen.new" "$HC/last_seen" || return 1
    # Merged with the per-day file kept by sbin/opencca_history.sh, which survives the
    # datacleaner and a wipe of /mnt/ffs. Per day the larger value wins.
    DAILYF=$OC_DATA/daily_panels.txt
    [ -f "$DAILYF" ] || DAILYF=/dev/null
    awk -F',' -v I="$HC/idx" -v from="$1" '
        FILENAME != I { n = split($0, a, " "); if (n == 3) sv[a[1]] += a[3]; else if (n == 2 && a[2] + 0 > sv[a[1]] + 0) sv[a[1]] = a[2] + 0; next }
        $1 == "D" && $2 > from { w = int($3 / 60); if (!($2 in sv) || w > sv[$2]) sv[$2] = w }
        END { for (d in sv) printf "%s %d\n", d, sv[d] }' "$DAILYF" "$DSAVED" "$HC/idx" > "$HC/daily.new" && mv "$HC/daily.new" "$HC/daily" || return 1
}

hist_build() {
    [ -f "$HC/idx" ] || : > "$HC/idx"
    NICE=; nice -n 10 true 2>/dev/null && NICE='nice -n 10'
    TC=0; [ "$(printf abc | tail -c +3 2>/dev/null)" = c ] && TC=1
    set +f
    # Newest file first, so today and the last days are ready long before the rest.
    # Per file: bytes already read, size, day and time it starts, and the start of the
    # file after it ("9999" = none), which is later than every row of this one.
    ls -ln /mnt/ffs/data/daqs_avg/*.csv 2>/dev/null | awk -v I="$HC/idx" '
        BEGIN { while ((getline l < I) > 0) { split(l, a, ","); if (a[1] == "F") o[a[2]] = a[3] } }
        { n = $NF; sub(/.*\//, "", n); f[++c] = $NF; sz[c] = $5; of[c] = o[n] + 0
          st[c] = n ~ /^daqs\.[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]_[0-9][0-9]-[0-9][0-9]-/ ? substr(n, 6, 10) " " substr(n, 17, 2) ":" substr(n, 20, 2) : "9999 -" }
        END { nx = "9999 -"; for (i = c; i > 0; i--) { if (sz[i] > of[i]) print of[i], sz[i], st[i], nx, f[i]; nx = st[i] } }' > "$HC/todo"
    set -f
    PUB=0
    while read -r OFF SIZE DAY0 _t NXD NXT F; do
        # the lock is gone when the test was ended
        [ -d "$HC/lock" ] || return 1
        # The panel columns, written out as a sum and as one test per panel: a loop over
        # the panels in every row took four times as long. A panel already seen after
        # this file ends needs no test.
        COLS=$(head -n 1 "$F" 2>/dev/null | awk -F',' -v I="$HC/idx" -v nx="$NXD $NXT" '
            BEGIN { while ((getline l < I) > 0) { split(l, a, ","); if (a[1] == "S") seen[a[2]] = a[3] } }
            { sub(/\r$/, "")
              for (i = 1; i <= NF; i++) if ($i ~ /_Pin$/) {
                  lb = $i; sub(/_Pin$/, "", lb); sub(/^LMU_/, "", lb)
                  sep = "+"; if (++n % 16 == 0) sep = ";t+="
                  p = p sep "$" i
                  if (seen[lb] < nx) q = q "if($" i ">=5)L[" i "]=$1;"
              }
              if (q != "") q = "if(t>=5){" q "}"
              print "t=0" p ";" q }')
        [ -n "$COLS" ] || continue
        { head -n 1 "$F"; if [ $TC = 1 ]; then tail -c +$((OFF + 1)) "$F"; else cat "$F"; fi; } 2>/dev/null |
        $NICE awk -F',' -v I="$HC/idx" -v n="${F##*/}" -v off="$OFF" -v size="$SIZE" -v tc=$TC '
            function day(k) { return substr(k, 1, 4) "-" substr(k, 6, 2) "-" substr(k, 9, 2) }
            BEGIN {
                off += 0; size += 0; end = off; got = tc ? off : 0
                while ((getline l < I) > 0) {
                    split(l, a, ",")
                    if (a[1] == "F") { if (a[2] != n) fl[a[2]] = a[3] }
                    else if (a[1] == "D") { sum[a[2]] = a[3]; t0[a[2]] = a[4]; t1[a[2]] = a[5] }
                    else if (a[1] == "S") seen[a[2]] = a[3]
                }
            }
            NR == 1 { for (i = 1; i <= NF; i++) if ($i ~ /_Pin$/) { lb = $i; sub(/_Pin$/, "", lb); sub(/^LMU_/, "", lb); pn[i] = lb }; next }
            {
                got += length($0) + 1
                if (got > size) exit        # written after we looked, or half a line
                if (got <= off) next
                end = got
                if ($1 !~ /^[0-9][0-9][0-9][0-9]\/[0-9][0-9]\/[0-9][0-9] /) next
                '"$COLS"'
                k = substr($1, 1, 10)
                S[k] += t; m = substr($1, 12, 5)
                if (!(k in A) || m < A[k]) A[k] = m
                if (m > Z[k]) Z[k] = m
            }
            END {
                for (k in S) {
                    d = day(k); sum[d] += S[k]
                    if (t0[d] == "" || A[k] < t0[d]) t0[d] = A[k]
                    if (Z[k] > t1[d]) t1[d] = Z[k]
                }
                for (i in L) { v = day(L[i]) " " substr(L[i], 12, 5); if (v > seen[pn[i]]) seen[pn[i]] = v }
                for (f in fl) print "F," f "," fl[f]
                printf "F,%s,%d\n", n, end
                for (d in sum) printf "D,%s,%.3f,%s,%s\n", d, sum[d], t0[d], t1[d]
                for (l in seen) if (seen[l] != "") print "S," l "," seen[l]
            }' > "$HC/idx.new" && [ -s "$HC/idx.new" ] && mv "$HC/idx.new" "$HC/idx" || return 1
        # first run: show what is complete so far, every few seconds
        [ -f "$HC/done" ] || [ $(($(date +%s) - PUB)) -lt 4 ] || { hist_publish "$DAY0" || return 1; PUB=$(date +%s); }
    done < "$HC/todo"

    hist_publish || return 1
    : > "$HC/done"
    # A copy that survives a reboot, shown while the index is built again.
    if [ "$(file_age "$OC_DATA/daily_wh.cache")" -ge 1800 ] || [ "$(file_age "$OC_DATA/last_seen.cache")" -ge 1800 ]; then
        cp "$HC/daily" "$OC_DATA/daily_wh.cache.tmp" && mv "$OC_DATA/daily_wh.cache.tmp" "$OC_DATA/daily_wh.cache"
        cp "$HC/last_seen" "$OC_DATA/last_seen.cache.tmp" && mv "$OC_DATA/last_seen.cache.tmp" "$OC_DATA/last_seen.cache"
    fi
}

# Bring the index up to date in the background, one job at a time.
hist_start() {
    [ "$(file_age "$HC/done")" -ge 60 ] || return 0
    mkdir -p "$HC" "$OC_DATA" 2>/dev/null
    if ! mkdir "$HC/lock" 2>/dev/null; then
        _p=$(cat "$HC/lock/pid" 2>/dev/null); _a=$(file_age "$HC/lock")
        [ "$_a" -lt 5 ] && return 0
        [ -n "$_p" ] && kill -0 "$_p" 2>/dev/null && [ "$_a" -lt 3600 ] && return 0
        rm -rf "$HC/lock"; mkdir "$HC/lock" 2>/dev/null || return 0
    fi
    ( hist_build; rm -rf "$HC/lock" ) >/dev/null 2>&1 </dev/null &
    echo $! > "$HC/lock/pid"
}

hist_fresh() { [ "$(file_age "$HC/done")" -lt 300 ]; }
hist_wait() { _n=0; until hist_fresh; do [ $_n -lt 3 ] || return 1; sleep 1; _n=$((_n + 1)); done; }
# First and last time with data today: "HH:MM HH:MM".
hist_sun() { [ -f "$HC/done" ] && awk -F',' -v d="$(date '+%Y-%m-%d')" '$1 == "D" && $2 == d { print $4 " " $5 }' "$HC/idx" 2>/dev/null; }

default_hash() {
    awk -F: -v k="$1" '$1 == k { print $2; exit }' "$RECOVERY_DEFAULTS" 2>/dev/null
}

# Succeeds when the crypt(3) hash $1 is a hash of the default password.
is_default_password() {
    _h=$1
    case "$_h" in
        '$1$'*) _m=md5 ;;
        '$5$'*) _m=sha256 ;;
        '$6$'*) _m=sha512 ;;
        ?????????????) _m=des ;;
        *) return 1 ;;
    esac
    if [ "$_m" = des ]; then
        _s=$(printf '%s' "$_h" | cut -c1-2)
    else
        _s=$(printf '%s' "$_h" | cut -d'$' -f3)
    fi
    case "$_s" in ''|rounds=*) return 1 ;; esac
    [ "$(cryptpw -m "$_m" -S "$_s" '$olar' 2>/dev/null)" = "$_h" ]
}

root_hash_now() { awk -F: '$1 == "root" { print $2; exit }' /etc/shadow 2>/dev/null; }
web_hash_now() { sed -n 's#^/:Tigo:##p' /etc/httpd.conf 2>/dev/null | head -n 1; }

# Golden backup refresh. After a change that must survive a Tigo revert (a
# password, or the LAN patch), rebuild the revert image so it carries the new
# state. It compresses the whole firmware (~10 MB), so it runs detached in the
# background and the dashboard polls GET view=backup for progress. No-op unless
# a golden backup already exists (image-stock.tar.bz2 present).
MAKE_BACKUP=/mnt/ffs/sbin/opencca_make_backup.sh
# Launch the (slow) golden-backup build detached, unless one is already running.
backup_run_async() {  # mode: build|refresh
    [ -x "$MAKE_BACKUP" ] || return 0
    grep -q '"state":"running"' /mnt/ffs/data/opencca-backup.state 2>/dev/null && return 0
    nohup sh "$MAKE_BACKUP" "${1:-refresh}" >/dev/null 2>&1 </dev/null &
}
# Maintenance after a firmware-tree change (the LAN .so patch): only keep an
# EXISTING golden backup in step; never create one implicitly.
backup_refresh_async() {
    [ -f /mnt/backup/opencca-golden ] || return 0
    backup_run_async refresh
}

# Where the CCA stores the readings of the external meters and of the battery.
# They exist only with something on the RS485 port or with the Tigo CCA Bridge for
# Home Assistant, and the folder name ends with a code that Tigo gives to each
# meter, so it is read from modbus.ini. Sets HOME_DIR, GRID_DIR and INV_DIR.
#
# What a meter measures is not written anywhere. The bridge uses address 1 for the
# grid and 2 for the house; a meter wired by hand could be on either side, so it is
# left out rather than shown under the wrong name.
MODBUS_INI=/mnt/ffs/mgmtu/conf/modbus.ini
find_meters() {
    HOME_DIR= GRID_DIR= INV_DIR=
    while read -r _role _dir; do
        case "$_role" in home) HOME_DIR=$_dir ;; grid) GRID_DIR=$_dir ;; inv) INV_DIR=$_dir ;; esac
    done <<EOF
$(awk '
    function flush() {
        if (path ~ /^\/mnt\/ffs\/data\/modbus\/[A-Za-z0-9_.-]+$/) {
            if (vars ~ /^Tigo/) role = "inv"
            else if (bridge && vars ~ /^EastronSDM630/) role = slave == 1 ? "grid" : slave == 2 ? "home" : ""
            else role = ""
            if (role != "" && !(role in seen)) { seen[role] = 1; print role, path }
        }
        path = vars = slave = ""
    }
    { sub(/\r$/, "") }
    /^#.*Tigo CCA Bridge/ { bridge = 1 }
    /^\[/ { flush() }
    /^DataPath=/ { path = substr($0, 10) }
    /^Variables=/ { vars = substr($0, 11) }
    /^SlaveID=/ { slave = substr($0, 9) + 0 }
    END { flush() }' "$MODBUS_INI" 2>/dev/null)
EOF
    [ -n "$INV_DIR" ] || INV_DIR=/mnt/ffs/data/modbus/TigoEI
}

json_ok() {
    printf 'Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\n\r\n'
}

# Results of dashboard actions go to the notification log too. LOG_ACTION is set
# once a request has been accepted as a real action.
EVENT=/mnt/ffs/sbin/opencca_event.sh
EVLOG=$OC_DATA/events.log
LOG_ACTION=
json_reply() {
    if [ -n "$LOG_ACTION" ] && [ -x "$EVENT" ]; then
        _lv=error; [ "$2" = true ] && _lv=ok
        "$EVENT" "$_lv" action "$3" >/dev/null 2>&1 </dev/null
    fi
    printf 'Status: %s\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\n\r\n' "$1"
    printf '{"ok":%s,"message":"%s"}\n' "$2" "$3"
    exit 0
}

# --- GET requests ---
case "$REQUEST_METHOD" in
GET)
    ACTION=$(printf '%s' "${QUERY_STRING:-}" | sed -n 's/.*view=\([a-z]*\).*/\1/p')
    [ -z "$ACTION" ] && ACTION=$(printf '%s' "${QUERY_STRING:-}" | sed -n 's/.*action=\([a-z]*\).*/\1/p')

    json_ok

    case "$ACTION" in

    wizard)
        # Lightweight gate for the first-run wizard: only the few fields it needs,
        # none of the heavy work in status (no sunrise awk, mem/flash, service scan),
        # so the wizard can appear immediately on page load.
        OTA_BLOCKED="true"
        [ "$(sed -n 's/^MODE=//p' /mnt/ffs/etc/opencca-ota.conf 2>/dev/null | head -n 1)" = "allow" ] && OTA_BLOCKED="false"
        LAN_ACCESS="na"
        if [ -x /mnt/ffs/sbin/opencca_lan_snat.sh ]; then
            _ls=$(sh /mnt/ffs/sbin/opencca_lan_snat.sh status 2>/dev/null | sed -n 's/^snat=\([a-z]*\).*/\1/p')
            [ -n "$_ls" ] && LAN_ACCESS="$_ls"
        fi
        SETUP_DONE="false"; { $TEST || [ -f /mnt/ffs/etc/opencca-setup-done ]; } && SETUP_DONE="true"
        TELNET_BOOT="false"
        grep -q '@reboot.*telnetd' /mnt/ffs/etc/crontabs/root 2>/dev/null && TELNET_BOOT="true"
        printf '{"opencca":{"setup_done":%s,"ota_blocked":%s,"lan_access":"%s"},"services":{"telnet":{"boot":%s}}}\n' \
            "$SETUP_DONE" "$OTA_BLOCKED" "$LAN_ACCESS" "$TELNET_BOOT"
        ;;

    events)
        # Notification log, oldest first. "after" keeps the bell's request small.
        # Firmware reverts come from Tigo's own nightly logs: a revert formats
        # /mnt/ffs, so nothing written there could tell about it.
        AFTER=$(printf '%s' "$QUERY_STRING" | sed -n 's/.*after=\([0-9]*\).*/\1/p')
        CLEARED=$(cat "$EVLOG.cleared" 2>/dev/null | tr -cd '0-9')
        set +f
        {
            cat "$EVLOG" 2>/dev/null
            for F in /mnt/config/ffs_check_revert.log*; do
                grep -q 'Starting firmware revert' "$F" 2>/dev/null || continue
                TS=$(date -r "$F" +%s 2>/dev/null)
                [ "${TS:-0}" -gt 1600000000 ] && [ "$TS" -gt "${CLEARED:-0}" ] || continue
                printf '%s\terror\trevert\t%s\n' "$TS" "$(sed -n '2s/ *Starting firmware revert.*//p' "$F" | tr '\t' ' ')"
            done
        } | sort -s -n -k1,1 | awk -F '\t' -v after="${AFTER:-0}" '
            function q(s) { gsub(/\\/, "\\\\", s); gsub(/"/, "\\\"", s); gsub(/[\001-\037]/, " ", s); return "\"" s "\"" }
            BEGIN { printf "{\"events\":[" }
            $1 !~ /^[0-9]+$/ || NF < 3 || (after > 0 && $1 + 0 <= after + 0) { next }
            { printf "%s{\"ts\":%s,\"level\":%s,\"code\":%s,\"detail\":%s}", (n++ ? "," : ""), $1, q($2), q($3), q($4) }
            END { print "]}" }'
        set -f
        ;;

    sysbackup)
        # Progress of the golden (system) backup rebuild, polled after a save.
        # Distinct from update.cgi's view=backup (the OTA config-backup download).
        if [ -f /mnt/ffs/data/opencca-backup.state ]; then
            cat /mnt/ffs/data/opencca-backup.state
        else
            GOLD=false; [ -f /mnt/backup/opencca-golden ] && GOLD=true
            printf '{"state":"idle","golden":%s}\n' "$GOLD"
        fi
        ;;

    status)
        hist_start
        WORK=$(mktemp -d /tmp/opencca-diag.XXXXXX) || { printf '{"error":"tmpdir"}\n'; exit 1; }
        trap "rm -rf '$WORK'" EXIT

        FW=$(cat /mnt/ffs/mgmtu/res/version 2>/dev/null | sed -n 's/^export TIGO_BUILD=//p' | head -1 | tr -cd 'A-Za-z0-9._-')
        # Firmware gate: is this build one OpenCCA is verified on? (etc/opencca-supported, prefix match)
        FW_SUPPORTED=false
        if [ -f "$OC_ETC/opencca-supported" ]; then
            while IFS= read -r _pref; do
                [ -n "$_pref" ] || continue
                case "$FW" in "$_pref"*) FW_SUPPORTED=true; break;; esac
            done < "$OC_ETC/opencca-supported"
        else
            case "$FW" in 4.0.[0-8]-ct*|4.0.[0-8]) FW_SUPPORTED=true;; esac
        fi
        SERIAL=$(head -1 /mnt/id/unit_id 2>/dev/null | tr -d '\r\n')
        KERN=$(uname -r)
        UP=$(awk '{d=int($1/86400);h=int(($1%86400)/3600);m=int(($1%3600)/60);if(d>0)printf "%dd %dh %dm",d,h,m;else if(h>0)printf "%dh %dm",h,m;else printf "%dm",m}' /proc/uptime)
        CLOCK=$(date -u '+%Y-%m-%d %H:%M:%S UTC')

        # CCA temperature in whole degrees. The CCA2 has a thermal zone (1/1000 C), the
        # TigoBCC an ADC channel (1/10 C); the model without Wi-Fi has no sensor.
        cpu_temp() {
            t=$(cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null)
            case "${t#-}" in ''|*[!0-9]*) ;; *) echo $((t / 1000)); return ;; esac
            t=$(cat /sys/devices/ahb.0/apb.1/f804c000.adc/iio:device0/in_voltage0_raw 2>/dev/null)
            case "${t#-}" in ''|*[!0-9]*) return ;; esac
            [ "$(/mnt/ffs/bin/gpioaction --id 2>/dev/null)" = CCANOWIFI ] || echo $((t / 10))
        }
        TEMP=$(cpu_temp)

        MEM_TOT=$(awk '/MemTotal/{printf "%.0f",$2/1024}' /proc/meminfo)
        MEM_FREE=$(awk '/MemAvailable/{printf "%.0f",$2/1024}' /proc/meminfo 2>/dev/null)
        [ -z "$MEM_FREE" ] && MEM_FREE=$(awk '/MemFree/{printf "%.0f",$2/1024}' /proc/meminfo)
        MEM_USED=$((MEM_TOT - MEM_FREE))

        FLASH_INFO=$(df /mnt/ffs 2>/dev/null | awk 'NR==2{printf "%.0f %.0f",$3/1024,$2/1024}')
        FLASH_USED=$(echo "$FLASH_INFO" | awk '{print $1}')
        FLASH_TOT=$(echo "$FLASH_INFO" | awk '{print $2}')

        WLAN=$(ifconfig wlan0 2>/dev/null | grep 'inet addr' | awk -F: '{print $2}' | awk '{print $1}')
        ETH=$(ifconfig eth0 2>/dev/null | grep 'inet addr' | awk -F: '{print $2}' | awk '{print $1}')
        GW=$(route -n 2>/dev/null | awk '/^0.0.0.0/{print $2;exit}')
        DNS=$(awk '/^nameserver/{print $2;exit}' /etc/resolv.conf 2>/dev/null)

        ssh_pid=$(pidof dropbear 2>/dev/null)
        telnet_pid=$(pidof telnetd 2>/dev/null)
        bt_pid=$(pidof btserver 2>/dev/null)
        mesh_pid=$(pidof meshdcd 2>/dev/null)
        cloud_pid=$(pidof dcid 2>/dev/null)
        web_pid=$(pidof httpd 2>/dev/null)
        cron_pid=$(pidof crond 2>/dev/null)
        # OpenCCA additions and the Tigo daemons behind them
        pidf() { [ -f "$1" ] && kill -0 "$(cat "$1" 2>/dev/null)" 2>/dev/null && cat "$1"; }
        svc_json() { printf ',"%s":{"running":%s,"pid":"%s"%s}' "$1" "$([ -n "$2" ] && echo true || echo false)" "$2" "$3"; }
        TS_INST=false
        { [ -x /mnt/usb/tailscale/tailscaled ] || pidof tailscaled >/dev/null 2>&1; } && TS_INST=true
        OC_PID=$(netstat -tlnp 2>/dev/null | grep ':8080 ' | awk '{print $NF}' | cut -d/ -f1 | head -1)
        EXTRA_SVC="$(svc_json opencca "$OC_PID")$(svc_json recovery "$(pidf /tmp/cca-recovery-http.pid)")$(svc_json ftp "$(pidf /tmp/ftp-tcpsvd.pid)")$(svc_json mqtt "$(pidf /tmp/opencca-mqtt.pid)")$(svc_json tailscale "$(pidof tailscaled 2>/dev/null)" ",\"installed\":$TS_INST")$(svc_json modbus "$(pidof modbusd 2>/dev/null)")$(svc_json lda "$(pidof localdataserverd 2>/dev/null)")$(svc_json tigocloud "$(pidof tigocloudd 2>/dev/null)")$(svc_json datasync "$(pidof datasyncd 2>/dev/null)")"
        PANEL_USER=$(head -n 1 /mnt/ffs/etc/opencca-auth 2>/dev/null | sed -n 's/^\([A-Za-z0-9._-]*\):.*/\1/p')
        DEFAULT_ROOT=false; is_default_password "$(root_hash_now)" && DEFAULT_ROOT=true
        DEFAULT_WEB=false; is_default_password "$(web_hash_now)" && DEFAULT_WEB=true

        # Vendor OTA is blocked unless the dispatcher mode is explicitly "allow".
        OTA_BLOCKED="true"
        [ "$(sed -n 's/^MODE=//p' /mnt/ffs/etc/opencca-ota.conf 2>/dev/null | head -n 1)" = "allow" ] && OTA_BLOCKED="false"

        # Optional LAN-access (nat SNAT) state and first-run setup flag.
        LAN_ACCESS="na"
        if [ -x /mnt/ffs/sbin/opencca_lan_snat.sh ]; then
            _ls=$(sh /mnt/ffs/sbin/opencca_lan_snat.sh status 2>/dev/null | sed -n 's/^snat=\([a-z]*\).*/\1/p')
            [ -n "$_ls" ] && LAN_ACCESS="$_ls"
        fi
        SETUP_DONE="false"; { $TEST || [ -f /mnt/ffs/etc/opencca-setup-done ]; } && SETUP_DONE="true"

        # Installed OpenCCA build (e.g. 4.0.8-ct-15), distinct from the Tigo firmware.
        OCCA_BUILD=$(sed -n 's/^opencca_build=//p' "$OC_ETC/opencca-version" 2>/dev/null | head -n 1)

        SSH_BOOT="false"
        grep -q 'START_SSH=y' /mnt/ffs/etc/system.conf 2>/dev/null && SSH_BOOT="true"

        TELNET_BOOT="false"
        grep -q '@reboot.*telnetd' /mnt/ffs/etc/crontabs/root 2>/dev/null && TELNET_BOOT="true"

        SUNRISE="" ; SUNSET=""
        hist_wait
        SUNDATA=$(hist_sun)
        if [ -n "$SUNDATA" ]; then
            SUNRISE=$(echo "$SUNDATA" | awk '{print $1}')
            SUNSET=$(echo "$SUNDATA" | awk '{print $2}')
        fi

        cat <<EOF
{"device":{"firmware":"$FW","firmware_supported":$FW_SUPPORTED,"serial":"$SERIAL","kernel":"$KERN","uptime":"$UP","clock":"$CLOCK","cpu_temp":"$TEMP","mem_used":"$MEM_USED","mem_total":"$MEM_TOT","flash_used":"$FLASH_USED","flash_total":"$FLASH_TOT"},"network":{"wlan0":"$WLAN","eth0":"$ETH","gateway":"$GW","dns":"$DNS"},"services":{"ssh":{"running":$([ -n "$ssh_pid" ] && echo true || echo false),"boot":$SSH_BOOT,"pid":"$ssh_pid"},"telnet":{"running":$([ -n "$telnet_pid" ] && echo true || echo false),"boot":$TELNET_BOOT,"pid":"$telnet_pid"},"bluetooth":{"running":$([ -n "$bt_pid" ] && echo true || echo false),"pid":"$bt_pid"},"mesh":{"running":$([ -n "$mesh_pid" ] && echo true || echo false),"pid":"$mesh_pid"},"cloud":{"running":$([ -n "$cloud_pid" ] && echo true || echo false),"pid":"$cloud_pid"},"web":{"running":$([ -n "$web_pid" ] && echo true || echo false),"pid":"$web_pid"},"cron":{"running":$([ -n "$cron_pid" ] && echo true || echo false),"pid":"$cron_pid"}$EXTRA_SVC},"opencca":{"build":"$OCCA_BUILD","ota_blocked":$OTA_BLOCKED,"lan_access":"$LAN_ACCESS","setup_done":$SETUP_DONE,"panel_user":"$PANEL_USER","default_root":$DEFAULT_ROOT,"default_web":$DEFAULT_WEB,"version":"0.2"},"sun":{"rise":"$SUNRISE","set":"$SUNSET"}}
EOF
        ;;

    panels)
        DAQDIR="/mnt/ffs/data/daqs"
        set +f
        LATEST=$(ls "$DAQDIR"/daqs.*.csv 2>/dev/null | tail -1)
        set -f
        if [ -z "$LATEST" ]; then
            printf '{"panels":[]}\n'
        else
            # Last minute each panel produced (Pin >= 5 W), from the history index.
            # Lets the dashboard tell a panel that died days ago from ones that
            # are only asleep for the night. No waiting: at worst it is a bit old.
            hist_start
            SEEN="$HC/last_seen"
            [ -f "$SEEN" ] || SEEN="$OC_DATA/last_seen.cache"
            [ -f "$SEEN" ] || SEEN=/dev/null
            # Every optimizer in the site layout. The CCA drops an optimizer
            # from the CSV header once it stops answering, so without this a
            # dead panel would vanish from the dashboard instead of showing.
            SYSCFG=/mnt/ffs/mgmtu/conf/sysconfig.xml
            [ -f "$SYSCFG" ] || SYSCFG=/dev/null
            # Header and last line only: the file grows to 500 KB.
            { head -n 1 "$LATEST"; tail -n 1 "$LATEST"; } | awk -F',' -v SEENF="$SEEN" -v CFGF="$SYSCFG" '
            FILENAME == SEENF { k = $0; sub(/ .*/, "", k); v = $0; sub(/^[^ ]* /, "", v); seen[k] = v; next }
            FILENAME == CFGF {
                if ($0 ~ /<Module / && match($0, /Data="[^"]*"/)) {
                    lb = substr($0, RSTART + 6, RLENGTH - 7); sub(/^LMU_/, "", lb)
                    if (lb != "" && !(lb in cfg)) { cfg[lb] = 1; corder[++nc] = lb }
                    # optimizer serial (the code printed on its label)
                    if (lb != "" && match($0, / ID="[0-9A-Fa-f]+"/)) ser[lb] = toupper(substr($0, RSTART + 5, RLENGTH - 6))
                }
                next
            }
            !hdr {
                hdr=1
                for(i=1;i<=NF;i++) {
                    h[i]=$i
                    if($i ~ /_Pin$/) pin[++np]=i
                    if($i ~ /_Vin$/) vin[$i]=i
                    if($i ~ /_Vout$/) vout[$i]=i
                    if($i ~ /_Temp$/) temp[$i]=i
                    if($i ~ /_RSSI$/) rssi[$i]=i
                    if($i ~ /_Iin$/) iin[$i]=i
                    if($i ~ /_Pwm$/) pwm[$i]=i
                    if($i ~ /_Status$/) sta[$i]=i
                    if($i ~ /_Flags$/) flg[$i]=i
                    if($i ~ /_BRSSI$/) brs[$i]=i
                    if($i ~ /_ID$/) idn[$i]=i
                    if($i ~ /_PLC RSSI$/) plc[$i]=i
                }
                next
            }
            END {
                ts=$1; gsub(/\//,"-",ts); sub(/\.[0-9]*$/,"",ts)
                printf "{\"timestamp\":\"%s\",\"panels\":[",ts
                for(p=1;p<=np;p++) {
                    pi=pin[p]
                    name=h[pi]; sub(/_Pin$/,"",name); sub(/^LMU_/,"",name)
                    base="LMU_" name
                    vi=vin[base "_Vin"]+0
                    vo=vout[base "_Vout"]+0
                    ti=temp[base "_Temp"]+0
                    ri=rssi[base "_RSSI"]+0
                    ii=iin[base "_Iin"]+0
                    pw=pwm[base "_Pwm"]+0
                    st=sta[base "_Status"]+0
                    fl=flg[base "_Flags"]+0
                    br=brs[base "_BRSSI"]+0
                    id=idn[base "_ID"]+0
                    pl=plc[base "_PLC RSSI"]+0
                    done[name]=1
                    if(p>1) printf ","
                    printf "{\"label\":\"%s\",\"power\":%s,\"vin\":%s,\"vout\":%s,\"temp\":%s,\"rssi\":%s,\"iin\":%s,\"pwm\":%s,\"status\":%s,\"flags\":%s,\"brssi\":%s,\"id\":%s,\"plcrssi\":%s,\"last_seen\":\"%s\",\"serial\":\"%s\"}",name,$pi+0,$vi+0,$vo+0,$ti+0,$ri+0,$ii+0,$pw+0,$st+0,$fl+0,$br+0,$id+0,$pl+0,seen[name],ser[name]
                }
                # configured but absent from the CSV: not reporting
                sep = np ? "," : ""
                for(c=1;c<=nc;c++) {
                    name=corder[c]
                    if(name in done) continue
                    printf "%s{\"label\":\"%s\",\"power\":null,\"online\":false,\"last_seen\":\"%s\",\"serial\":\"%s\"}",sep,name,seen[name],ser[name]
                    sep=","
                }
                printf "]}\n"
            }' "$SEEN" "$SYSCFG" -
        fi
        ;;

    chart)
        hist_start
        PENDING=; hist_wait || PENDING=',"pending":true'
        CACHE="$HC/daily"
        [ -f "$CACHE" ] || CACHE="$OC_DATA/daily_wh.cache"
        NOW=$(date +%s)
        printf '{"labels":['
        FIRST=1
        for I in 6 5 4 3 2 1 0; do
            DAY=$(date -d @$((NOW - I * 86400)) '+%Y-%m-%d')
            [ $FIRST -eq 0 ] && printf ','
            printf '"%s"' "$DAY"
            FIRST=0
        done
        printf '],"values":['
        FIRST=1
        for I in 6 5 4 3 2 1 0; do
            DAY=$(date -d @$((NOW - I * 86400)) '+%Y-%m-%d')
            WH=$(grep "^$DAY " "$CACHE" 2>/dev/null | awk '{print $2}')
            # no data for that day (before the history starts): null, not 0
            [ -z "$WH" ] && WH=null
            [ $I -eq 0 ] && [ "$WH" = null ] && [ -z "$PENDING" ] && WH=0
            [ $FIRST -eq 0 ] && printf ','
            printf '%s' "$WH"
            FIRST=0
        done
        printf '],"period":"Last 7 days"%s}\n' "$PENDING"
        ;;

    services)
        printf '{"services":['
        SEP=""
        for SVC in dropbear telnetd httpd crond ntpd meshdcd btserver dcid datasyncd; do
            RUN="false"
            pidof "$SVC" >/dev/null 2>&1 && RUN="true"
            printf '%s{"name":"%s","running":%s}' "$SEP" "$SVC" "$RUN"
            SEP=","
        done
        printf ']}\n'
        ;;

    topology)
        TOPO_FILE="/mnt/ffs/data/topology.json"
        if [ -f "$TOPO_FILE" ]; then
            cat "$TOPO_FILE"
        else
            printf '{"panels":[]}\n'
        fi
        ;;

    storage)
        printf '{"mounts":['
        SEP=""
        for path in / /tmp /mnt/ffs /mnt/backup /mnt/config; do
            info=$(df -k "$path" 2>/dev/null | awk 'NR==2{printf "{\"path\":\"%s\",\"total\":%d,\"used\":%d,\"free\":%d,\"percent\":\"%s\"}",$6,$2,$3,$4,$5}')
            [ -n "$info" ] && { printf '%s%s' "$SEP" "$info"; SEP=","; }
        done
        printf ']}\n'
        ;;

    history)
        AVGDIR="/mnt/ffs/data/daqs_avg"
        DATE=$(printf '%s' "${QUERY_STRING:-}" | sed -n 's/.*date=\([0-9-]*\).*/\1/p')
        TIME=$(printf '%s' "${QUERY_STRING:-}" | sed -n 's/.*time=\([0-9:]*\).*/\1/p')

        if [ -z "$DATE" ]; then
            hist_start
            PENDING=; hist_wait || PENDING=',"pending":true'
            # still building for the first time: the days of the saved copy
            if [ -f "$HC/done" ]; then DATES=$(awk -F',' '$1 == "D" { print $2 }' "$HC/idx" | sort)
            else DATES=$(cut -d' ' -f1 "$OC_DATA/daily_wh.cache" 2>/dev/null | sort); fi
            printf '{"dates":['
            FIRST=1
            for D in $DATES; do
                [ $FIRST -eq 0 ] && printf ','
                printf '"%s"' "$D"
                FIRST=0
            done
            printf ']%s}\n' "$PENDING"
        elif [ -z "$TIME" ]; then
            DATESL=$(echo "$DATE" | sed 's/-/\//g')
            set +f
            TIMES=$(awk -F',' -v d="$DATESL" 'FNR==1{next}substr($1,1,10)==d{t=substr($1,12,2)":00";a[t]=1}END{for(t in a)print t}' "$AVGDIR"/*.csv 2>/dev/null | sort -u)
            set -f
            printf '{"date":"%s","times":[' "$DATE"
            FIRST=1
            for T in $TIMES; do
                [ $FIRST -eq 0 ] && printf ','
                printf '"%s"' "$T"
                FIRST=0
            done
            printf ']}\n'
        else
            DATESL=$(echo "$DATE" | sed 's/-/\//g')
            HH=$(echo "$TIME" | cut -d: -f1)
            set +f
            awk -F',' -v d="$DATESL" -v hh="$HH" '
            FNR==1 {
                split("",pci); npc=0
                for(i=1;i<=NF;i++) {
                    hdr[i]=$i
                    if($i ~ /_Pin$/) pci[++npc]=i
                    if($i ~ /_Vin$/) vini[$i]=i
                    if($i ~ /_Vout$/) vouti[$i]=i
                    if($i ~ /_Temp$/) tempi[$i]=i
                    if($i ~ /_RSSI$/) rssii[$i]=i
                }
                next
            }
            substr($1,1,10)==d && substr($1,12,2)==hh {
                for(i=1;i<=NF;i++) L[i]=$i
                found=1
            }
            END {
                printf "{\"panels\":["
                if(found) {
                    for(p=1;p<=npc;p++) {
                        pi=pci[p]
                        name=hdr[pi]; sub(/_Pin$/,"",name); sub(/^LMU_/,"",name)
                        base="LMU_" name
                        vi=vini[base "_Vin"]+0
                        vo=vouti[base "_Vout"]+0
                        ti=tempi[base "_Temp"]+0
                        ri=rssii[base "_RSSI"]+0
                        if(p>1) printf ","
                        printf "{\"label\":\"%s\",\"power\":%s,\"vin\":%s,\"vout\":%s,\"temp\":%s,\"rssi\":%s}",name,L[pi]+0,L[vi]+0,L[vo]+0,L[ti]+0,L[ri]+0
                    }
                }
                printf "]}\n"
            }' "$AVGDIR"/*.csv 2>/dev/null
            set -f
        fi
        ;;

    meter)
        # Home consumption (TotalSysPowW and phases) and, from its own meter, the
        # grid: GridW, negative when the house buys (same sign as the inverter).
        find_meters
        set +f
        MHOME= MGRID=
        [ -n "$HOME_DIR" ] && MHOME=$(ls "$HOME_DIR"/MODBUS.*.csv 2>/dev/null | tail -1)
        [ -n "$GRID_DIR" ] && MGRID=$(ls "$GRID_DIR"/MODBUS.*.csv 2>/dev/null | tail -1)
        set -f
        if [ -z "$MHOME$MGRID" ]; then
            printf '{"error":"no meter data"}\n'
        else
            for _m in "home $MHOME" "grid $MGRID"; do
                [ -n "${_m#* }" ] || continue
                echo "K,${_m%% *}"; { head -1 "${_m#* }"; tail -1 "${_m#* }"; } | tr -d '\r'
            done | awk -F',' '
            $1=="K"{kind=$2;hdr=1;next}
            hdr{split("",h);for(i=1;i<=NF;i++)h[$i]=i;hdr=0;next}
            {
                if(ts==""){ts=$1;gsub(/\//,"-",ts);sub(/\.[0-9]*$/,"",ts)}
                if(kind=="grid"){if("TotalSysPowW" in h)o=o sprintf(",\"GridW\":%s",$(h["TotalSysPowW"])+0);next}
                n=split("TotalSysPowW Phase1PowW Phase2PowW Phase3PowW Phase1ToN Phase2ToN Phase3ToN Phase1Curr Phase2Curr Phase3Curr Frequency ImportKWh ExportKWh TotalSysPowFact TotalSysVA NeutralCurr",fa," ")
                for(j=1;j<=n;j++){f=fa[j];if(f in h)o=o sprintf(",\"%s\":%s",f,$(h[f])+0)}
            }
            END{printf "{\"timestamp\":\"%s\"%s}\n",ts,o}'
        fi
        ;;

    system)
        find_meters
        SDIR=$INV_DIR
        set +f
        SLATEST=$(ls "$SDIR"/MODBUS.*.csv 2>/dev/null | tail -1)
        set -f
        if [ -z "$SLATEST" ]; then
            printf '{"error":"no inverter data"}\n'
        else
            { head -1 "$SLATEST"; tail -1 "$SLATEST"; } | awk -F',' '
            NR==1{for(i=1;i<=NF;i++)h[$i]=i;next}
            {for(i=1;i<=NF;i++)L[i]=$i}
            END{
                ts=L[1];gsub(/\//,"-",ts);sub(/\.[0-9]*$/,"",ts)
                printf "{\"timestamp\":\"%s\"",ts
                n=split("Bat1_SOC Bat1_ChargePower Bat1_Voltage Bat1_Current Bat1_TempA Bat1_ConnectState Bat1_SOH Grid_Frequency Grid_ImportPower Grid_ImportEnergyTotal Inv_Power Inv_Temp Inv_Status Inv_Voltage Inv_BatteryMode PV_Power1 PV_Power2 PV_Voltage1 PV_Voltage2 FeedinPower_Rphase_X3 FeedinPower_Sphase_X3 FeedinPower_Tphase_X3 Bat1_MaxCellTemp Bat1_MinCellTemp Bat1_MaxCellVoltage Bat1_MinCellVoltage Fault_Bat1 Fault_Inverter",fa," ")
                for(j=1;j<=n;j++){f=fa[j];if(f in h)printf ",\"%s\":%s",f,L[h[f]]+0}
                printf "}\n"
            }'
        fi
        ;;

    series)
        # One day of minute-level data. src=sys: solar/home/grid/battery; src=panels: one field for every panel.
        Q="${QUERY_STRING:-}"
        DATE=$(printf '%s' "$Q" | sed -n 's/.*date=\([0-9]\{4\}-[0-9][0-9]-[0-9][0-9]\).*/\1/p')
        TODAY=$(date '+%Y-%m-%d')
        [ -z "$DATE" ] && DATE="$TODAY"
        SRC=$(printf '%s' "$Q" | sed -n 's/.*src=\([a-z]*\).*/\1/p')
        [ "$SRC" = panels ] || SRC=sys
        FIELD=$(printf '%s' "$Q" | sed -n 's/.*field=\([A-Za-z]*\).*/\1/p')
        case "$FIELD" in Pin|Vin|Vout|Temp|RSSI|PWM) ;; *) FIELD=Pin ;; esac
        [ "$SRC" = sys ] && FIELD=all
        D=$(printf '%s' "$DATE" | tr - /)

        # past days never change: cache them for good (RAM, gone at reboot); today for 60 s
        SC=/tmp/opencca-series
        mkdir -p "$SC"
        CF="$SC/$DATE-$SRC-$FIELD.json"
        if [ "$DATE" = "$TODAY" ]; then
            CF="$CF.live"
            if [ -f "$CF" ] && [ $(( $(date +%s) - $(date -r "$CF" +%s) )) -lt 60 ]; then cat "$CF"; exit 0; fi
        elif [ -f "$CF" ]; then
            cat "$CF"; exit 0
        fi

        # emit "H,<header>" then that file's rows for the day, for every file holding the day
        series_rows() {
            set +f
            for f in $1; do
                grep -q "^$2 " "$f" 2>/dev/null || continue
                printf 'H,'; head -1 "$f"
                grep "^$2 " "$f"
            done
            set -f
        }

        AWK_LIB='
            function minute(s) { return substr(s,12,2)*60 + substr(s,15,2) }
            function isnum(v) { return v ~ /^-?[0-9]+(\.[0-9]+)?$/ }
            function out(name, A, N, k,   m, f) {
                printf ",\"%s\":{\"t\":[", name; f = 1
                for (m = 0; m < 1440; m++) if (m in N) { printf "%s%d", (f ? "" : ","), m; f = 0 }
                printf "],\"v\":["; f = 1
                for (m = 0; m < 1440; m++) if (m in N) { printf "%s%.1f", (f ? "" : ","), k * A[m] / N[m]; f = 0 }
                printf "]}"
            }'

        if [ "$SRC" = sys ]; then
            find_meters
            {
                printf '{"date":"%s"' "$DATE"
                series_rows "/mnt/ffs/data/daqs_avg/*.csv" "$D" | awk -F',' "$AWK_LIB"'
                    { sub(/\r$/, "") }
                    $1 == "H" { n = 0; for (i = 2; i <= NF; i++) if ($i ~ /_Pin$/) p[++n] = i - 1; next }
                    { m = minute($1); t = 0; for (j = 1; j <= n; j++) { v = $(p[j]) + 0; if (v > 0) t += v }
                      A[m] = t; N[m] = 1 }
                    END { out("pv", A, N, 1) }'
                [ -n "$HOME_DIR" ] && series_rows "$HOME_DIR/MODBUS.*.csv" "$D" | awk -F',' "$AWK_LIB"'
                    { sub(/\r$/, "") }
                    $1 == "H" { c = 0; for (i = 2; i <= NF; i++) if ($i == "TotalSysPowW") c = i - 1; next }
                    c && isnum($c) { m = minute($1); A[m] += $c; N[m]++ }
                    END { out("home", A, N, 1) }'
                [ -n "$GRID_DIR" ] && series_rows "$GRID_DIR/MODBUS.*.csv" "$D" | awk -F',' "$AWK_LIB"'
                    { sub(/\r$/, "") }
                    $1 == "H" { c = 0; for (i = 2; i <= NF; i++) if ($i == "TotalSysPowW") c = i - 1; next }
                    c && isnum($c) { m = minute($1); A[m] += $c; N[m]++ }
                    END { out("grid", A, N, -1) }'
                series_rows "$INV_DIR/MODBUS.*.csv" "$D" | awk -F',' -v own="$GRID_DIR" "$AWK_LIB"'
                    { sub(/\r$/, "") }
                    $1 == "H" { g = b = s = 0
                        for (i = 2; i <= NF; i++) {
                            if ($i == "Grid_ImportPower") g = i - 1
                            if ($i == "Bat1_ChargePower") b = i - 1
                            if ($i == "Bat1_SOC") s = i - 1
                        }
                        next }
                    { m = minute($1)
                      if (g && isnum($g)) { G[m] += $g; GN[m]++ }
                      if (b && isnum($b)) { B[m] += $b; BN[m]++ }
                      if (s && isnum($s)) { S[m] += $s; SN[m]++ } }
                    END { if (own == "") out("grid", G, GN, -1); out("bat", B, BN, 1); out("soc", S, SN, 1) }'
                printf '}\n'
            } > "$CF.tmp"
        else
            series_rows "/mnt/ffs/data/daqs_avg/*.csv" "$D" | awk -F',' -v d="$DATE" -v F="$FIELD" '
                function minute(s) { return substr(s,12,2)*60 + substr(s,15,2) }
                { sub(/\r$/, "") }
                $1 == "H" {
                    n = 0; split("", c); split("", L)
                    for (i = 2; i <= NF; i++) if ($i ~ ("_" F "$")) {
                        lb = $i; sub(/^LMU_/, "", lb); sub("_" F "$", "", lb)
                        c[++n] = i - 1; L[n] = lb
                        if (!(lb in seen)) { seen[lb] = 1; ord[++nl] = lb }
                    }
                    next }
                { m = minute($1); T[m] = 1
                  for (j = 1; j <= n; j++) { v = $(c[j]); if (v ~ /^-?[0-9]+(\.[0-9]+)?$/) V[L[j], m] = v } }
                END {
                    printf "{\"date\":\"%s\",\"field\":\"%s\",\"t\":[", d, F; f = 1
                    for (m = 0; m < 1440; m++) if (m in T) { printf "%s%d", (f ? "" : ","), m; f = 0 }
                    printf "],\"panels\":{"
                    for (k = 1; k <= nl; k++) {
                        printf "%s\"%s\":[", (k > 1 ? "," : ""), ord[k]; f = 1
                        for (m = 0; m < 1440; m++) if (m in T) {
                            printf "%s%s", (f ? "" : ","), (((ord[k], m) in V) ? V[ord[k], m] + 0 : "null"); f = 0
                        }
                        printf "]"
                    }
                    printf "}}\n"
                }' > "$CF.tmp"
        fi
        mv "$CF.tmp" "$CF"
        cat "$CF"
        ;;

    lda)
        LDA_AUTH=$(awk -F= '/^Authorized/{print $2}' /mnt/ffs/mgmtu/conf/localdataserverd.ini 2>/dev/null)
        LDA_RUN="false"
        pidof localdataserverd >/dev/null 2>&1 && LDA_RUN="true"
        printf '{"enabled":%s,"running":%s}\n' \
            "$([ "$LDA_AUTH" = "1" ] && echo true || echo false)" \
            "$LDA_RUN"
        ;;

    timing)
        CLOUD=$(awk -F= '/^LogUploadFreq/{print $2}' /mnt/ffs/mgmtu/conf/dcid.ini 2>/dev/null)
        EP_CONF="/mnt/ffs/www/opencca/ecopush.conf"
        if [ -f "$EP_CONF" ]; then
            _ep_on=0; _ep_day=
            . "$EP_CONF"
            _ep_on=$enabled; _ep_day=$day_freq
            if [ "$_ep_on" = "1" ] && [ -n "$_ep_day" ]; then
                CLOUD="$_ep_day"
            fi
        fi
        MODBUS=$(awk -F= '/^Interval/{print $2}' /mnt/ffs/mgmtu/conf/modbus.ini 2>/dev/null)
        AGGR=$(awk -F= '/^AggregateInterval/{print $2}' /mnt/ffs/mgmtu/conf/shdatalogd.ini 2>/dev/null)
        printf '{"cloud_upload":%s,"modbus_poll":%s,"aggregate":%s}\n' \
            "${CLOUD:-2400}" "${MODBUS:-30}" "${AGGR:-1}"
        ;;

    ecopush)
        EP_CONF="/mnt/ffs/www/opencca/ecopush.conf"
        _ep_enabled=0; _ep_day=2400; _ep_night=7200
        if [ -f "$EP_CONF" ]; then
            . "$EP_CONF"
            _ep_enabled=${enabled:-0}; _ep_day=${day_freq:-2400}; _ep_night=${night_freq:-7200}
        fi
        _ep_mode=$(cat /tmp/ecopush.mode 2>/dev/null)
        [ -z "$_ep_mode" ] && _ep_mode="unknown"
        hist_start; hist_wait
        _EP_SUN=$(hist_sun)
        _EP_RISE=$(echo "$_EP_SUN" | awk '{print $1}')
        _EP_SET=$(echo "$_EP_SUN" | awk '{print $2}')
        printf '{"enabled":%s,"day_freq":%s,"night_freq":%s,"mode":"%s","sunrise":"%s","sunset":"%s"}\n' \
            "$([ "$_ep_enabled" = "1" ] && echo true || echo false)" \
            "$_ep_day" "$_ep_night" "$_ep_mode" "$_EP_RISE" "$_EP_SET"
        ;;

    histstore)
        # Panel history kept by sbin/opencca_history.sh, and the optional USB copy.
        DAILYF=$OC_DATA/daily_panels.txt
        DAYS=0; FIRST=""
        if [ -s "$DAILYF" ]; then
            DAYS=$(cut -d' ' -f1 "$DAILYF" | sort -u | wc -l)
            FIRST=$(head -n 1 "$DAILYF" | cut -d' ' -f1)
        fi
        CFGOK=false; [ -s /mnt/config/opencca-daily.txt ] && CFGOK=true
        USBM=false; USBW=false; FREE=0; ARCH=0; LAST=""
        USBS=$(/mnt/ffs/sbin/opencca_usb.sh 2>/dev/null | tr -cd 'a-z')
        if grep -q " /mnt/usb " /proc/mounts 2>/dev/null; then
            USBM=true
            grep " /mnt/usb " /proc/mounts | grep -q "[ ,]rw[ ,]" && USBW=true
            FREE=$(df -k /mnt/usb 2>/dev/null | awk 'NR==2{print int($4/1024)}')
            if [ -d /mnt/usb/opencca-history ]; then
                ARCH=$(du -sk /mnt/usb/opencca-history 2>/dev/null | awk '{print int($1/1024)}')
                LAST=$(date -r /mnt/usb/opencca-history/daily_panels.txt '+%Y-%m-%d %H:%M' 2>/dev/null)
            fi
        fi
        EN=false; grep -q '^USB_ARCHIVE=1' /mnt/ffs/etc/opencca-history.conf 2>/dev/null && EN=true
        printf '{"days":%s,"first":"%s","config_copy":%s,"usb":%s,"usb_state":"%s","usb_writable":%s,"usb_enabled":%s,"usb_free_mb":%s,"usb_archive_mb":%s,"usb_last":"%s"}\n' \
            "${DAYS:-0}" "$FIRST" "$CFGOK" "$USBM" "${USBS:-failed}" "$USBW" "$EN" "${FREE:-0}" "${ARCH:-0}" "$LAST"
        ;;

    pwcheck)
        DEFAULT_ROOT=false; is_default_password "$(root_hash_now)" && DEFAULT_ROOT=true
        DEFAULT_WEB=false; is_default_password "$(web_hash_now)" && DEFAULT_WEB=true
        printf '{"default_root":%s,"default_web":%s}\n' "$DEFAULT_ROOT" "$DEFAULT_WEB"
        ;;

    *)
        printf '{"error":"unknown view","views":["status","panels","chart","services","storage","history","topology","meter","system","series","lda","timing","ecopush","pwcheck","histstore"]}\n'
        ;;
    esac
    exit 0
    ;;

POST) ;;
*) json_reply '405 Method Not Allowed' false 'Method not allowed.' ;;
esac
$TEST && json_reply '403 Forbidden' false 'Not available in OpenCCA Test: nothing can be changed.'
# Same-origin guard (CSRF). Old BusyBox httpd (<=1.21) drops Origin and
# Sec-Fetch-Site but forwards Host and Referer; newer versions forward all.
# Trust the first signal present; refuse when none can be verified.
if [ -n "${HTTP_ORIGIN:-}" ]; then
    case "$HTTP_ORIGIN" in "http://$HTTP_HOST"|"https://$HTTP_HOST") ;; *) json_reply '403 Forbidden' false 'Cross-site request refused.' ;; esac
elif [ -n "${HTTP_SEC_FETCH_SITE:-}" ]; then
    case "$HTTP_SEC_FETCH_SITE" in same-origin|none) ;; *) json_reply '403 Forbidden' false 'Cross-site request refused.' ;; esac
else
    case "${HTTP_REFERER:-}" in "http://$HTTP_HOST"|"https://$HTTP_HOST"|"http://$HTTP_HOST/"*|"https://$HTTP_HOST/"*) ;; *) json_reply '403 Forbidden' false 'Cross-site request refused.' ;; esac
fi

# --- Binary upload: tar.gz update ---

POST_ACTION=$(printf '%s' "${QUERY_STRING:-}" | sed -n 's/.*action=\([a-z_]*\).*/\1/p')

if [ "$POST_ACTION" = "update" ]; then
    case "$CONTENT_LENGTH" in ''|*[!0-9]*) json_reply '400 Bad Request' false 'No data.' ;; esac
    [ "$CONTENT_LENGTH" -gt 0 ] && [ "$CONTENT_LENGTH" -le 1048576 ] || json_reply '413 Payload Too Large' false 'Max 1 MB.'
    TMPTAR="/tmp/opencca-update.$$.tar.gz"
    cat > "$TMPTAR"
    # Only plain files and folders inside the dashboard: no links, absolute paths or "..".
    FLIST=$(tar tvzf "$TMPTAR" 2>"$TMPTAR.err") || { rm -f "$TMPTAR" "$TMPTAR.err"; json_reply '400 Bad Request' false 'Invalid tar.gz.'; }
    # BusyBox tar silently rewrites "../x" and "/x" ("removing leading ..."): refuse those archives.
    if grep -q 'removing leading' "$TMPTAR.err"; then
        rm -f "$TMPTAR" "$TMPTAR.err"
        json_reply '400 Bad Request' false 'Archive refused: links, absolute paths or .. are not allowed.'
    fi
    rm -f "$TMPTAR.err"
    FCOUNT=$(printf '%s\n' "$FLIST" | awk '
        NF == 0 { next }
        { t = substr($1, 1, 1); p = $6
          if (NF != 6 || (t != "-" && t != "d") || p ~ /^\// || p ~ /(^|\/)\.\.(\/|$)/) { bad = 1; exit }
          if (t == "-") n++ }
        END { if (bad) print "bad"; else print n + 0 }')
    if [ "$FCOUNT" = bad ]; then
        rm -f "$TMPTAR"
        json_reply '400 Bad Request' false 'Archive refused: links, absolute paths or .. are not allowed.'
    fi
    if [ "$FCOUNT" -eq 0 ]; then
        rm -f "$TMPTAR"
        json_reply '400 Bad Request' false 'Invalid or empty tar.gz.'
    fi
    mount -o remount,rw /mnt/ffs 2>/dev/null
    tar xzf "$TMPTAR" -C /mnt/ffs/www/opencca/ 2>/dev/null
    RC=$?
    rm -f "$TMPTAR"
    if [ $RC -ne 0 ]; then
        json_reply '500 Internal Server Error' false 'Extraction failed.'
    fi
    chmod 755 /mnt/ffs/www/opencca/cgi-bin/*.cgi 2>/dev/null
    sync
    json_reply '200 OK' true "Updated $FCOUNT files."
fi

# --- POST actions: SSH, password, reboot ---

case "$CONTENT_TYPE" in application/x-www-form-urlencoded*) ;; *) json_reply '415 Unsupported Media Type' false 'Unsupported format.' ;; esac
case "$CONTENT_LENGTH" in ''|*[!0-9]*) json_reply '400 Bad Request' false 'Invalid content length.' ;; esac
[ "$CONTENT_LENGTH" -gt 0 ] && [ "$CONTENT_LENGTH" -le 2048 ] || json_reply '413 Payload Too Large' false 'Request too large.'

body=$(dd bs=1 count="$CONTENT_LENGTH" 2>/dev/null)
[ "${#body}" -eq "$CONTENT_LENGTH" ] || json_reply '400 Bad Request' false 'Incomplete request.'

action= password= confirmation= user=
IFS='&'
for pair in $body; do
    key=${pair%%=*}
    value=${pair#*=}
    value=$(printf '%s' "$value" | tr '+' ' ')
    value=$(httpd -d "$value" 2>/dev/null || printf '%s' "$value")
    case "$key" in
        action) action=$value ;;
        confirm) confirmation=$value ;;
        password) password=$value ;;
        user) user=$value ;;
        cloud_upload) cloud_upload=$value ;;
        modbus_poll) modbus_poll=$value ;;
        aggregate) aggregate=$value ;;
        eco_enabled) eco_enabled=$value ;;
        eco_night) eco_night=$value ;;
        eco_night_start) eco_night_start=$value ;;
        eco_night_end) eco_night_end=$value ;;
    esac
done
unset IFS

[ "$confirmation" = YES ] || json_reply '400 Bad Request' false 'Missing confirmation.'

if [ "$action" = events_clear ]; then
    rm -f "$EVLOG" && mkdir -p "${EVLOG%/*}" && date +%s > "$EVLOG.cleared" ||
        json_reply '500 Internal Server Error' false 'Could not clear the notifications.'
    json_reply '200 OK' true 'Notifications cleared.'
fi
LOG_ACTION=1

case "$action" in
    ssh)
        # Start SSH via Tigo's rc.ssh: host keys live on /mnt/id (persistent,
        # writable). Bare "dropbear -R" fails because /etc/dropbear is on the
        # read-only rootfs, so it cannot generate/store a host key.
        pidof dropbear >/dev/null 2>&1 || /etc/rc.ssh >/dev/null 2>&1
        mount -o remount,rw /mnt/ffs 2>/dev/null
        sed -i 's/START_SSH=n/START_SSH=y/' /mnt/ffs/etc/system.conf 2>/dev/null
        if ! grep -q 'START_SSH=y' /mnt/ffs/etc/system.conf 2>/dev/null; then
            echo 'START_SSH=y' >> /mnt/ffs/etc/system.conf
        fi
        sync
        json_reply '200 OK' true 'SSH enabled and persistent.'
        ;;
    ssh_restart)
        killall dropbear 2>/dev/null
        sleep 1
        /etc/rc.ssh >/dev/null 2>&1
        json_reply '200 OK' true 'SSH restarted.'
        ;;
    ssh_stop)
        killall dropbear 2>/dev/null
        mount -o remount,rw /mnt/ffs 2>/dev/null
        sed -i 's/START_SSH=y/START_SSH=n/' /mnt/ffs/etc/system.conf 2>/dev/null
        sync
        json_reply '200 OK' true 'SSH stopped and disabled at boot.'
        ;;
    telnet)
        pidof telnetd >/dev/null 2>&1 || telnetd -l /bin/sh -p 2323 2>/dev/null
        json_reply '200 OK' true 'Telnet started on port 2323.'
        ;;
    telnet_restart)
        killall telnetd 2>/dev/null
        sleep 1
        telnetd -l /bin/sh -p 2323 2>/dev/null
        json_reply '200 OK' true 'Telnet restarted.'
        ;;
    telnet_stop)
        killall telnetd 2>/dev/null
        json_reply '200 OK' true 'Telnet stopped.'
        ;;
    hist_usb_on)
        grep " /mnt/usb " /proc/mounts 2>/dev/null | grep -q "[ ,]rw[ ,]" \
            || json_reply '409 Conflict' false 'No writable USB stick found.'
        mount -o remount,rw /mnt/ffs 2>/dev/null
        echo 'USB_ARCHIVE=1' > /mnt/ffs/etc/opencca-history.conf || json_reply '500 Internal Server Error' false 'Could not save the setting.'
        sync
        [ -x /mnt/ffs/sbin/opencca_history.sh ] && /mnt/ffs/sbin/opencca_history.sh </dev/null >/dev/null 2>&1 &
        json_reply '200 OK' true 'USB copy enabled.'
        ;;
    hist_usb_off)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        rm -f /mnt/ffs/etc/opencca-history.conf
        sync
        json_reply '200 OK' true 'USB copy disabled. Files already on the stick are kept.'
        ;;
    ssh_boot_on)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        if grep -q 'START_SSH' /mnt/ffs/etc/system.conf 2>/dev/null; then
            sed -i 's/.*START_SSH=.*/START_SSH=y/' /mnt/ffs/etc/system.conf
        else
            echo 'START_SSH=y' >> /mnt/ffs/etc/system.conf
        fi
        sync
        json_reply '200 OK' true 'SSH autostart enabled.'
        ;;
    ssh_boot_off)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        sed -i 's/.*START_SSH=.*/START_SSH=n/' /mnt/ffs/etc/system.conf 2>/dev/null
        sync
        json_reply '200 OK' true 'SSH autostart disabled.'
        ;;
    telnet_boot_on)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        CRONTAB="/mnt/ffs/etc/crontabs/root"
        [ -d "$(dirname "$CRONTAB")" ] || mkdir -p "$(dirname "$CRONTAB")"
        grep -q '@reboot.*telnetd' "$CRONTAB" 2>/dev/null || echo '@reboot sleep 5 && telnetd -l /bin/sh -p 2323' >> "$CRONTAB"
        pidof crond >/dev/null 2>&1 || crond -c /mnt/ffs/etc/crontabs 2>/dev/null
        sync
        json_reply '200 OK' true 'Telnet autostart enabled.'
        ;;
    telnet_boot_off)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        CRONTAB="/mnt/ffs/etc/crontabs/root"
        [ -f "$CRONTAB" ] && sed -i '/@reboot.*telnetd/d' "$CRONTAB" 2>/dev/null
        sync
        json_reply '200 OK' true 'Telnet autostart disabled.'
        ;;
    root|web)
        if [ -n "$password" ]; then
            [ "${#password}" -le 128 ] || json_reply '400 Bad Request' false 'Password too long.'
            [ "$(printf '%s' "$password" | tr -d '\r\n' | wc -c)" -eq "$(printf '%s' "$password" | wc -c)" ] ||
                json_reply '400 Bad Request' false 'Password must be one line.'
            hash=$(printf '%s\n' "$password" | openssl passwd -1 -stdin 2>/dev/null)
        else
            hash=$(default_hash "$action")
        fi
        password=
        case "$hash" in '$'[156]'$'*) ;; *) json_reply '500 Internal Server Error' false 'Hash failed.' ;; esac
        printf '%s\n' "$hash" | "$RECOVERY_APPLY" "$action" >/tmp/opencca-password.log 2>&1 ||
            json_reply '500 Internal Server Error' false 'Password not changed. Details: /tmp/opencca-password.log on the CCA.'
        if [ "$action" = root ]; then
            json_reply '200 OK' true 'Root password updated.'
        fi
        json_reply '200 OK' true 'Web password updated.'
        ;;
    panel_auth_set)
        case "$user" in ''|*[!A-Za-z0-9._-]*) json_reply '400 Bad Request' false 'Username: letters, digits, . _ - only.' ;; esac
        [ "${#user}" -le 32 ] || json_reply '400 Bad Request' false 'Username too long.'
        [ "${#password}" -ge 8 ] && [ "${#password}" -le 64 ] || json_reply '400 Bad Request' false 'Password: 8 to 64 characters.'
        [ "$(printf '%s' "$password" | tr -d '\r\n' | wc -c)" -eq "$(printf '%s' "$password" | wc -c)" ] ||
            json_reply '400 Bad Request' false 'Password must be one line.'
        hash=$(printf '%s\n' "$password" | cryptpw -m md5 2>/dev/null)
        case "$hash" in '$1$'*) ;; *) json_reply '500 Internal Server Error' false 'Hash failed.' ;; esac
        mount -o remount,rw /mnt/ffs 2>/dev/null
        ( umask 077; printf '%s:%s\n' "$user" "$hash" > /mnt/ffs/etc/opencca-auth.new ) &&
            mv /mnt/ffs/etc/opencca-auth.new /mnt/ffs/etc/opencca-auth || json_reply '500 Internal Server Error' false 'Write failed.'
        sync
        sh /mnt/ffs/etc/rc.d/S083_OpenCCA reload >/dev/null 2>&1
        json_reply '200 OK' true 'Panel password set. Log in again.'
        ;;
    panel_auth_off)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        rm -f /mnt/ffs/etc/opencca-auth
        sync
        sh /mnt/ffs/etc/rc.d/S083_OpenCCA reload >/dev/null 2>&1
        json_reply '200 OK' true 'Panel password removed: port 8080 is open to the whole network.'
        ;;
    all)
        root_default=$(default_hash root)
        web_default=$(default_hash web)
        [ -n "$root_default" ] && [ -n "$web_default" ] ||
            json_reply '500 Internal Server Error' false 'Default credentials file missing.'
        printf '%s\n%s\n' "$root_default" "$web_default" | "$RECOVERY_APPLY" all >/tmp/opencca-password.log 2>&1 ||
            json_reply '500 Internal Server Error' false 'Access not restored. Details: /tmp/opencca-password.log on the CCA.'
        pidof telnetd >/dev/null 2>&1 || telnetd -l /bin/sh -p 2323 2>/dev/null
        json_reply '200 OK' true 'All access restored: SSH+Telnet enabled, passwords set to default.'
        ;;
    ota_block)
        printf 'MODE=block\n' > /mnt/ffs/etc/opencca-ota.conf 2>/dev/null ||
            json_reply '500 Internal Server Error' false 'Could not write the OTA mode file.'
        sync
        json_reply '200 OK' true 'Vendor OTA blocked: the original Tigo firmware will not install.'
        ;;
    ota_unblock)
        printf 'MODE=allow\n' > /mnt/ffs/etc/opencca-ota.conf 2>/dev/null ||
            json_reply '500 Internal Server Error' false 'Could not write the OTA mode file.'
        sync
        json_reply '200 OK' true 'Vendor OTA allowed: the next original Tigo firmware will install and remove OpenCCA.'
        ;;
    lan_on|lan_off)
        # LAN access to the stock Tigo pages via a nat SNAT (native port 80, no
        # binary patch, version-agnostic). The enabled marker rides into the
        # golden backup so a Tigo revert keeps the user's choice; S083 re-applies
        # the rule at boot when the marker is present.
        [ -x /mnt/ffs/sbin/opencca_lan_snat.sh ] || json_reply '501 Not Implemented' false 'LAN access is not available on this build.'
        if [ "$action" = lan_on ]; then
            mount -o remount,rw /mnt/ffs 2>/dev/null
            : > /mnt/ffs/etc/opencca-lan-enabled 2>/dev/null
            _out=$(sh /mnt/ffs/sbin/opencca_lan_snat.sh apply 2>&1)
            if sh /mnt/ffs/sbin/opencca_lan_snat.sh status 2>/dev/null | grep -q '^snat=on'; then
                sh /mnt/ffs/sbin/opencca_lan_snat.sh web
                sync; backup_refresh_async
                json_reply '200 OK' true 'LAN access enabled.'
            else
                rm -f /mnt/ffs/etc/opencca-lan-enabled 2>/dev/null; sync
                json_reply '500 Internal Server Error' false "LAN access could not start: $_out"
            fi
        else
            sh /mnt/ffs/sbin/opencca_lan_snat.sh remove >/dev/null 2>&1
            mount -o remount,rw /mnt/ffs 2>/dev/null
            rm -f /mnt/ffs/etc/opencca-lan-enabled 2>/dev/null
            sync; backup_refresh_async
            json_reply '200 OK' true 'LAN access disabled.'
        fi
        ;;
    setup_done)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        : > /mnt/ffs/etc/opencca-setup-done 2>/dev/null || json_reply '500 Internal Server Error' false 'Could not write the setup flag.'
        sync
        # First golden backup: capture the fully-configured baseline (OpenCCA
        # files + the LAN .so state) so a Tigo revert can restore OpenCCA.
        # Passwords and Tigo settings ride on the vendor's backup_conf, so they
        # are not our concern here. Runs in the background; UI polls view=backup.
        backup_run_async build
        json_reply '200 OK' true 'Setup marked complete.'
        ;;
    rescan)
        TOPO_FILE="/mnt/ffs/data/topology.json"
        RAW=$(LD_LIBRARY_PATH=/mnt/ffs/lib REQUEST_METHOD=GET QUERY_STRING="" /mnt/ffs/www/cgi-bin/summary_config 2>/dev/null | tr -d '\r' | sed '1,/^$/d')
        if [ -z "$RAW" ]; then
            json_reply '500 Internal Server Error' false 'summary_config returned empty.'
        fi
        mount -o remount,rw /mnt/ffs 2>/dev/null
        printf '%s\n' "$RAW" > "$TOPO_FILE"
        sync
        COUNT=$(printf '%s' "$RAW" | grep -c '"type":2')
        json_reply '200 OK' true "Topology updated: $COUNT panels found."
        ;;
    reboot)
        # Started first, because json_reply ends the script.
        (sleep 3; sync; /sbin/reboot) >/dev/null 2>&1 </dev/null &
        json_reply '200 OK' true 'Rebooting...'
        ;;
    lda_enable)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        sed -i 's/^Authorized=.*/Authorized=1/' /mnt/ffs/mgmtu/conf/localdataserverd.ini
        /mnt/ffs/etc/rc.d/S081_LocalDataServer start >/dev/null 2>&1
        sync
        json_reply '200 OK' true 'Local Data Access enabled.'
        ;;
    lda_disable)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        sed -i 's/^Authorized=.*/Authorized=0/' /mnt/ffs/mgmtu/conf/localdataserverd.ini
        /mnt/ffs/etc/rc.d/S081_LocalDataServer stop >/dev/null 2>&1
        sync
        json_reply '200 OK' true 'Local Data Access disabled.'
        ;;
    ecopush_set)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        EP_CONF="/mnt/ffs/www/opencca/ecopush.conf"
        EP_SCRIPT="/mnt/ffs/www/opencca/cgi-bin/ecopush.sh"
        CRONTAB="/mnt/ffs/etc/crontabs/root"

        _ep_e=0; _ep_d=2400; _ep_n=7200
        if [ -f "$EP_CONF" ]; then
            . "$EP_CONF"
            _ep_e=${enabled:-0}; _ep_d=${day_freq:-2400}; _ep_n=${night_freq:-7200}
        fi

        [ -n "$eco_enabled" ] && _ep_e="$eco_enabled"
        if [ -n "$eco_night" ]; then
            case "$eco_night" in *[!0-9]*) json_reply '400 Bad Request' false 'Invalid night frequency.' ;; esac
            [ "$eco_night" -ge 600 ] && [ "$eco_night" -le 86400 ] || json_reply '400 Bad Request' false 'Night freq must be 600-86400.'
            _ep_n="$eco_night"
        fi

        CUR_FREQ=$(awk -F= '/^LogUploadFreq/{print $2}' /mnt/ffs/mgmtu/conf/dcid.ini 2>/dev/null)
        CUR_MODE=$(cat /tmp/ecopush.mode 2>/dev/null)
        [ "$CUR_MODE" != "night" ] && [ -n "$CUR_FREQ" ] && _ep_d="$CUR_FREQ"

        printf 'enabled=%s\nday_freq=%s\nnight_freq=%s\n' "$_ep_e" "$_ep_d" "$_ep_n" > "$EP_CONF"

        if [ "$_ep_e" = "1" ]; then
            [ -d "$(dirname "$CRONTAB")" ] || mkdir -p "$(dirname "$CRONTAB")"
            grep -q 'ecopush' "$CRONTAB" 2>/dev/null || echo "*/5 * * * * $EP_SCRIPT" >> "$CRONTAB"
            pidof crond >/dev/null 2>&1 || crond -c /mnt/ffs/etc/crontabs 2>/dev/null
        else
            [ -f "$CRONTAB" ] && sed -i '/ecopush/d' "$CRONTAB" 2>/dev/null
            if [ "$CUR_MODE" = "night" ]; then
                sed -i "s/^LogUploadFreq=.*/LogUploadFreq=$_ep_d/" /mnt/ffs/mgmtu/conf/dcid.ini
                killall dcid 2>/dev/null
            fi
            rm -f /tmp/ecopush.mode
        fi
        sync
        json_reply '200 OK' true 'Eco push settings saved.'
        ;;
    timing_set)
        mount -o remount,rw /mnt/ffs 2>/dev/null
        CHANGED=""
        if [ -n "$cloud_upload" ]; then
            case "$cloud_upload" in *[!0-9]*) json_reply '400 Bad Request' false 'Invalid cloud_upload value.' ;; esac
            [ "$cloud_upload" -ge 60 ] && [ "$cloud_upload" -le 86400 ] || json_reply '400 Bad Request' false 'cloud_upload must be 60-86400.'
            EP_CONF="/mnt/ffs/www/opencca/ecopush.conf"
            _ep_active=0
            if [ -f "$EP_CONF" ]; then
                . "$EP_CONF"
                _ep_active=$enabled
            fi
            if [ "$_ep_active" = "1" ]; then
                sed -i "s/^day_freq=.*/day_freq=$cloud_upload/" "$EP_CONF"
                _ep_mode=$(cat /tmp/ecopush.mode 2>/dev/null)
                [ "$_ep_mode" != "night" ] && sed -i "s/^LogUploadFreq=.*/LogUploadFreq=$cloud_upload/" /mnt/ffs/mgmtu/conf/dcid.ini
            else
                sed -i "s/^LogUploadFreq=.*/LogUploadFreq=$cloud_upload/" /mnt/ffs/mgmtu/conf/dcid.ini
            fi
            CHANGED="cloud"
        fi
        if [ -n "$modbus_poll" ]; then
            case "$modbus_poll" in *[!0-9]*) json_reply '400 Bad Request' false 'Invalid modbus_poll value.' ;; esac
            [ "$modbus_poll" -ge 5 ] && [ "$modbus_poll" -le 300 ] || json_reply '400 Bad Request' false 'modbus_poll must be 5-300.'
            sed -i "s/^Interval=.*/Interval=$modbus_poll/" /mnt/ffs/mgmtu/conf/modbus.ini
            CHANGED="${CHANGED:+$CHANGED+}modbus"
        fi
        if [ -n "$aggregate" ]; then
            case "$aggregate" in *[!0-9]*) json_reply '400 Bad Request' false 'Invalid aggregate value.' ;; esac
            [ "$aggregate" -ge 1 ] && [ "$aggregate" -le 30 ] || json_reply '400 Bad Request' false 'aggregate must be 1-30.'
            sed -i "s/^AggregateInterval=.*/AggregateInterval=$aggregate/" /mnt/ffs/mgmtu/conf/shdatalogd.ini
            CHANGED="${CHANGED:+$CHANGED+}aggregate"
        fi
        sync
        json_reply '200 OK' true "Timing updated ($CHANGED). Reboot to apply."
        ;;
    *)
        json_reply '400 Bad Request' false 'Unknown action.'
        ;;
esac
